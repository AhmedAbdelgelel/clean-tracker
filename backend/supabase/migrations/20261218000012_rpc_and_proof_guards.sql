-- Align directly callable Supabase RPCs and storage policies with REST authorization.
-- Existing installations must apply this migration before using the updated backend.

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
  last_scan_at timestamptz,
  qr_hash text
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
  if (select public.jwt_role()) <> 'staff' then
    raise exception 'staff role required' using errcode = '42501';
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
    (select max(sc.scanned_at) from public.scans sc where sc.room_id = r.id and sc.user_id = v_uid),
    encode(extensions.digest(r.qr_token, 'sha256'), 'hex')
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
  if (select public.jwt_role()) <> 'staff' then
    raise exception 'staff role required' using errcode = '42501';
  end if;

  -- Idempotency first, so a retried sync still succeeds after e.g. a QR regeneration.
  select * into v_existing from public.scans where id = p_id;
  if found then
    if v_existing.user_id <> v_uid then
      raise exception 'scan id already used' using errcode = 'CS004';
    end if;
    return jsonb_build_object('duplicate', true, 'scan', public.scan_view_json(p_id));
  end if;

  if p_id is null or p_scanned_at is null or p_qr_token is null
     or length(btrim(p_qr_token)) not between 1 and 200 then
    raise exception 'invalid scan input' using errcode = 'CS007';
  end if;
  if p_checklist is not null then
    if jsonb_typeof(p_checklist) <> 'array' then
      raise exception 'invalid checklist' using errcode = 'CS007';
    end if;
    if jsonb_array_length(p_checklist) > 50 or exists (
      select 1 from jsonb_array_elements(p_checklist) as item
      where jsonb_typeof(item) is distinct from 'object'
         or jsonb_typeof(item->'label') is distinct from 'string'
         or length(btrim(item->>'label')) not between 1 and 200
         or jsonb_typeof(item->'done') is distinct from 'boolean'
    ) then
      raise exception 'invalid checklist' using errcode = 'CS007';
    end if;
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
  if (select public.jwt_role()) <> 'staff' then
    raise exception 'staff role required' using errcode = '42501';
  end if;

  select * into v_scan from public.scans where id = p_scan_id and user_id = v_uid;
  if not found then
    raise exception 'scan not found' using errcode = 'CS005';
  end if;

  if p_path is distinct from (v_uid::text || '/' || p_scan_id::text || '.jpg') then
    raise exception 'invalid photo path' using errcode = 'CS007';
  end if;

  if not exists (select 1 from storage.objects where bucket_id = 'scan-photos' and name = p_path) then
    raise exception 'photo object not found' using errcode = 'CS007';
  end if;
  update public.scans set photo_url = p_path where id = p_scan_id;
  return public.scan_view_json(p_scan_id);
end;
$$;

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
  if (select public.jwt_role()) <> 'staff' then
    raise exception 'staff role required' using errcode = '42501';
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
          limit least(greatest(coalesce(p_limit, 20), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
        ) x
      ),
      '[]'::jsonb
    )
  );
end;
$$;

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
  if (select public.jwt_role()) <> 'staff' then
    raise exception 'staff role required' using errcode = '42501';
  end if;
  if p_token is null or length(btrim(p_token)) not between 1 and 300 then
    raise exception 'invalid push token' using errcode = 'CS007';
  end if;
  update public.profiles set expo_push_token = nullif(btrim(p_token), '') where id = v_uid;
end;
$$;

-- A proof photo can only be inserted for an existing scan owned by the caller.
-- Disallow updates so an attached proof cannot silently be overwritten.
drop policy if exists scan_photos_insert_own on storage.objects;
drop policy if exists scan_photos_update_own on storage.objects;
create policy scan_photos_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'scan-photos'
    and (select public.jwt_role()) = 'staff'
    and exists (
      select 1 from public.scans s
      where s.user_id = (select auth.uid())
        and name = s.user_id::text || '/' || s.id::text || '.jpg'
    )
  );
