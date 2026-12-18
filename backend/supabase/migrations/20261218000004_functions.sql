-- Security definer RPCs. Staff never read rooms/scans directly beyond RLS:
-- they go through these functions, which never expose qr_token.
-- Custom SQLSTATEs (mapped to HTTP codes by the API):
--   CS001 room not found / inactive (404)     CS002 not assigned to room (403)
--   CS003 scanned_at out of range (422)       CS004 scan id owned by another user (409)
--   CS005 scan not found (404)                CS006 not authenticated (401)
--   CS007 invalid checklist / path (400)

-- Internal helper: ScanView json for one scan (photo_url is the storage path).
create or replace function public.scan_view_json(p_scan_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'room', jsonb_build_object('id', r.id, 'name', r.name, 'floor', r.floor),
    'user', jsonb_build_object('id', p.id, 'name', p.name),
    'scanned_at', s.scanned_at,
    'synced_at', s.synced_at,
    'checklist', s.checklist,
    'photo_url', s.photo_url
  )
  from public.scans s
  join public.rooms r on r.id = s.room_id
  join public.profiles p on p.id = s.user_id
  where s.id = p_scan_id;
$$;

revoke execute on function public.scan_view_json(uuid) from public, anon, authenticated;

-- Today's schedules for the caller, with status. p_tz = APP_TIMEZONE.
create or replace function public.my_rooms_today(p_tz text default 'Africa/Cairo')
returns table (
  schedule_id uuid,
  room_id uuid,
  name text,
  floor int,
  window_start time,
  window_end time,
  frequency text,
  status text,
  last_scan_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamp := now() at time zone p_tz;
  v_today date := (now() at time zone p_tz)::date;
  v_dow int := extract(dow from (now() at time zone p_tz)::date)::int; -- 0 = Sunday
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = 'CS006';
  end if;

  return query
  select
    s.id,
    r.id,
    r.name,
    r.floor,
    s.window_start,
    s.window_end,
    s.frequency,
    case
      when exists (
        select 1 from public.scans sc
        where sc.room_id = r.id
          and (sc.scanned_at at time zone p_tz) >= (v_today + s.window_start)
          and (sc.scanned_at at time zone p_tz) <= (v_today + s.window_end)
      ) then 'done'
      when v_now::time > s.window_end then 'overdue'
      else 'due'
    end,
    (select max(sc.scanned_at) from public.scans sc where sc.room_id = r.id and sc.user_id = v_uid)
  from public.cleaning_schedules s
  join public.rooms r on r.id = s.room_id
  where s.assigned_to = v_uid
    and s.is_active
    and r.is_active
    and (
      s.frequency = 'daily'
      or (s.frequency = 'weekdays' and v_dow between 0 and 4)   -- Sun-Thu
      or (s.frequency = 'weekends' and v_dow in (5, 6))         -- Fri, Sat
    )
  order by s.window_start, r.floor, r.name;
end;
$$;

-- Idempotent scan confirmation.
create or replace function public.confirm_scan(
  p_id uuid,
  p_qr_token text,
  p_scanned_at timestamptz,
  p_checklist jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_existing public.scans%rowtype;
  v_room_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = 'CS006';
  end if;

  -- Idempotency first, so a retried sync still succeeds after e.g. a QR regeneration.
  select * into v_existing from public.scans where id = p_id;
  if found then
    if v_existing.user_id <> v_uid then
      raise exception 'scan id already used' using errcode = 'CS004';
    end if;
    return jsonb_build_object('duplicate', true, 'scan', public.scan_view_json(p_id));
  end if;

  if p_checklist is not null and jsonb_typeof(p_checklist) <> 'array' then
    raise exception 'checklist must be an array' using errcode = 'CS007';
  end if;

  select r.id into v_room_id
  from public.rooms r
  where r.qr_token = p_qr_token and r.is_active;
  if v_room_id is null then
    raise exception 'room not found' using errcode = 'CS001';
  end if;

  if not exists (
    select 1 from public.cleaning_schedules s
    where s.room_id = v_room_id and s.assigned_to = v_uid and s.is_active
  ) then
    raise exception 'you are not assigned to this room' using errcode = 'CS002';
  end if;

  if p_scanned_at > now() + interval '5 minutes' then
    raise exception 'scanned_at is in the future' using errcode = 'CS003';
  end if;
  if p_scanned_at < now() - interval '7 days' then
    raise exception 'scanned_at is older than 7 days' using errcode = 'CS003';
  end if;

  begin
    insert into public.scans (id, room_id, user_id, scanned_at, checklist)
    values (p_id, v_room_id, v_uid, p_scanned_at, p_checklist);
  exception when unique_violation then
    -- Concurrent retry with the same id.
    select * into v_existing from public.scans where id = p_id;
    if v_existing.user_id <> v_uid then
      raise exception 'scan id already used' using errcode = 'CS004';
    end if;
    return jsonb_build_object('duplicate', true, 'scan', public.scan_view_json(p_id));
  end;

  return jsonb_build_object('duplicate', false, 'scan', public.scan_view_json(p_id));
end;
$$;

-- Records the storage path of an uploaded photo (owner only).
create or replace function public.attach_scan_photo(p_scan_id uuid, p_path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_scan public.scans%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = 'CS006';
  end if;

  select * into v_scan from public.scans where id = p_scan_id and user_id = v_uid;
  if not found then
    raise exception 'scan not found' using errcode = 'CS005';
  end if;

  if p_path is distinct from (v_uid::text || '/' || p_scan_id::text || '.jpg') then
    raise exception 'invalid photo path' using errcode = 'CS007';
  end if;

  update public.scans set photo_url = p_path where id = p_scan_id;
  return public.scan_view_json(p_scan_id);
end;
$$;

-- Paginated own scans (staff cannot read rooms directly).
create or replace function public.my_scans(p_limit int default 20, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = 'CS006';
  end if;

  return jsonb_build_object(
    'total', (select count(*) from public.scans s where s.user_id = v_uid),
    'items', coalesce(
      (
        select jsonb_agg(public.scan_view_json(x.id) order by x.scanned_at desc, x.id)
        from (
          select s.id, s.scanned_at
          from public.scans s
          where s.user_id = v_uid
          order by s.scanned_at desc, s.id
          limit greatest(p_limit, 1) offset greatest(p_offset, 0)
        ) x
      ),
      '[]'::jsonb
    )
  );
end;
$$;

-- Execute grants: authenticated only, never anon/public.
revoke execute on function public.my_rooms_today(text) from public, anon;
revoke execute on function public.confirm_scan(uuid, text, timestamptz, jsonb) from public, anon;
revoke execute on function public.attach_scan_photo(uuid, text) from public, anon;
revoke execute on function public.my_scans(int, int) from public, anon;
grant execute on function public.my_rooms_today(text) to authenticated;
grant execute on function public.confirm_scan(uuid, text, timestamptz, jsonb) to authenticated;
grant execute on function public.attach_scan_photo(uuid, text) to authenticated;
grant execute on function public.my_scans(int, int) to authenticated;

-- Push bonus: the caller stores their Expo push token (the only profile column a client can change).
create or replace function public.set_my_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = 'CS006';
  end if;
  update public.profiles set expo_push_token = nullif(btrim(p_token), '') where id = v_uid;
end;
$$;

revoke execute on function public.set_my_push_token(text) from public, anon;
grant execute on function public.set_my_push_token(text) to authenticated;
