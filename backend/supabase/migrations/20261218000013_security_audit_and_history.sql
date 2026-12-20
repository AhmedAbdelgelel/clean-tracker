-- Security, audit payload binding, schedule/room deactivation history,
-- stricter scan validation (24h window + schedule day/time check), and immutable photos.

-- 1. Deactivation timestamps for historical accuracy in reports.
alter table public.rooms add column if not exists deactivated_at timestamptz;
alter table public.cleaning_schedules add column if not exists deactivated_at timestamptz;

create or replace function public.sync_deactivated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.is_active and not new.is_active then
    new.deactivated_at := coalesce(new.deactivated_at, now());
  elsif not old.is_active and new.is_active then
    new.deactivated_at := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.sync_deactivated_at() from public, anon, authenticated;

drop trigger if exists rooms_sync_deactivated_at on public.rooms;
create trigger rooms_sync_deactivated_at
  before update on public.rooms
  for each row execute function public.sync_deactivated_at();

drop trigger if exists cleaning_schedules_sync_deactivated_at on public.cleaning_schedules;
create trigger cleaning_schedules_sync_deactivated_at
  before update on public.cleaning_schedules
  for each row execute function public.sync_deactivated_at();

-- 2. Bind audit_log hashes to scan content (room_id, scanned_at, checklist, photo_url).
alter table public.audit_log add column if not exists payload_hash text not null default '';

create or replace function public.audit_scan_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text;
  v_prev text;
  v_ts timestamptz := clock_timestamp();
  v_payload_hash text;
  v_photo text;
begin
  if tg_op = 'INSERT' then
    v_action := 'scan_confirmed';
    v_photo := '';
  else
    v_action := 'photo_attached';
    v_photo := coalesce(new.photo_url, '');
  end if;

  v_payload_hash := encode(
    extensions.digest(
      new.room_id::text || '|' ||
      to_char(new.scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' ||
      coalesce(new.checklist::text, 'null') || '|' ||
      v_photo,
      'sha256'
    ),
    'hex'
  );

  -- Serialize chain writers so prev_hash always points at the true last row.
  perform pg_advisory_xact_lock(hashtextextended('public.audit_log', 0));

  select a.hash into v_prev from public.audit_log a order by a.id desc limit 1;
  v_prev := coalesce(v_prev, 'GENESIS');

  insert into public.audit_log (scan_id, actor_id, action, created_at, prev_hash, payload_hash, hash)
  values (
    new.id,
    new.user_id,
    v_action,
    v_ts,
    v_prev,
    v_payload_hash,
    encode(
      extensions.digest(
        v_prev || '|' || new.id::text || '|' || new.user_id::text || '|' || v_action || '|' ||
        to_char(v_ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' ||
        v_payload_hash,
        'sha256'
      ),
      'hex'
    )
  );
  return null;
end;
$$;

revoke execute on function public.audit_scan_change() from public, anon, authenticated;

create or replace function public.verify_audit_chain()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_checked bigint;
  v_first bigint;
begin
  if (select public.jwt_role()) <> 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with ordered as (
    select
      a.id, a.scan_id, a.actor_id, a.action, a.created_at, a.prev_hash, a.payload_hash, a.hash,
      lag(a.hash) over (order by a.id) as expected_prev,
      s.room_id, s.scanned_at, s.checklist, s.photo_url
    from public.audit_log a
    left join public.scans s on s.id = a.scan_id
  ), checked as (
    select
      o.id,
      (
        o.prev_hash = coalesce(o.expected_prev, 'GENESIS')
        and (
          (
            o.payload_hash = ''
            and o.hash = encode(
              extensions.digest(
                o.prev_hash || '|' || o.scan_id::text || '|' || o.actor_id::text || '|' || o.action || '|' ||
                to_char(o.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                'sha256'
              ),
              'hex'
            )
          )
          or (
            o.payload_hash <> ''
            and o.room_id is not null
            and o.payload_hash = encode(
              extensions.digest(
                o.room_id::text || '|' ||
                to_char(o.scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' ||
                coalesce(o.checklist::text, 'null') || '|' ||
                case when o.action = 'photo_attached' then coalesce(o.photo_url, '') else '' end,
                'sha256'
              ),
              'hex'
            )
            and o.hash = encode(
              extensions.digest(
                o.prev_hash || '|' || o.scan_id::text || '|' || o.actor_id::text || '|' || o.action || '|' ||
                to_char(o.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' ||
                o.payload_hash,
                'sha256'
              ),
              'hex'
            )
          )
        )
      ) as ok
    from ordered o
  )
  select count(*), min(c.id) filter (where not c.ok)
    into v_checked, v_first
  from checked c;

  return jsonb_build_object(
    'valid', v_first is null,
    'checked', v_checked,
    'first_broken_id', v_first
  );
end;
$$;

revoke execute on function public.verify_audit_chain() from public, anon;
grant execute on function public.verify_audit_chain() to authenticated;

-- 3. Tighten confirm_scan: 24h backdate limit + active schedule day & early grace window check.
drop function if exists public.confirm_scan(uuid, text, timestamptz, jsonb);

create or replace function public.confirm_scan(
  p_id uuid,
  p_qr_token text,
  p_scanned_at timestamptz,
  p_checklist jsonb default null,
  p_tz text default 'Africa/Cairo'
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
  v_local_ts timestamp;
  v_dow int;
  v_local_time time;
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
  if p_scanned_at < now() - interval '24 hours' then
    raise exception 'scanned_at is older than 24 hours' using errcode = 'CS003';
  end if;

  v_local_ts := p_scanned_at at time zone coalesce(nullif(btrim(p_tz), ''), 'Africa/Cairo');
  v_dow := extract(dow from v_local_ts::date)::int;
  v_local_time := v_local_ts::time;

  if not exists (
    select 1 from public.cleaning_schedules s
    where s.room_id = v_room_id
      and s.assigned_to = v_uid
      and s.is_active
      and (
        s.frequency = 'daily'
        or (s.frequency = 'weekdays' and v_dow between 0 and 4)
        or (s.frequency = 'weekends' and v_dow in (5, 6))
      )
      and v_local_time >= greatest(s.window_start - interval '30 minutes', time '00:00')
  ) then
    raise exception 'scan outside scheduled day or window' using errcode = 'CS008';
  end if;

  begin
    insert into public.scans (id, room_id, user_id, scanned_at, checklist)
    values (p_id, v_room_id, v_uid, p_scanned_at, p_checklist);
  exception when unique_violation then
    select * into v_existing from public.scans where id = p_id;
    if v_existing.user_id <> v_uid then
      raise exception 'scan id already used' using errcode = 'CS004';
    end if;
    return jsonb_build_object('duplicate', true, 'scan', public.scan_view_json(p_id));
  end;

  return jsonb_build_object('duplicate', false, 'scan', public.scan_view_json(p_id));
end;
$$;

revoke execute on function public.confirm_scan(uuid, text, timestamptz, jsonb, text) from public, anon;
grant execute on function public.confirm_scan(uuid, text, timestamptz, jsonb, text) to authenticated;

-- 4. Make attached proof photos immutable (reject second attach with CS009) and allow .png/.jpg.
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

  if v_scan.photo_url is not null then
    raise exception 'photo already attached' using errcode = 'CS009';
  end if;

  if p_path is distinct from (v_uid::text || '/' || p_scan_id::text || '.jpg')
     and p_path is distinct from (v_uid::text || '/' || p_scan_id::text || '.png') then
    raise exception 'invalid photo path' using errcode = 'CS007';
  end if;

  if not exists (select 1 from storage.objects where bucket_id = 'scan-photos' and name = p_path) then
    raise exception 'photo object not found' using errcode = 'CS007';
  end if;

  update public.scans set photo_url = p_path where id = p_scan_id;
  return public.scan_view_json(p_scan_id);
end;
$$;

revoke execute on function public.attach_scan_photo(uuid, text) from public, anon;
grant execute on function public.attach_scan_photo(uuid, text) to authenticated;

drop policy if exists scan_photos_insert_own on storage.objects;
create policy scan_photos_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'scan-photos'
    and (select public.jwt_role()) = 'staff'
    and exists (
      select 1 from public.scans s
      where s.user_id = (select auth.uid())
        and s.photo_url is null
        and (
          name = s.user_id::text || '/' || s.id::text || '.jpg'
          or name = s.user_id::text || '/' || s.id::text || '.png'
        )
    )
  );
