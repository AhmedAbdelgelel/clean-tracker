-- Room QR token format: CT-F{floor}-XXXX-XXXX-XXXX (12 random Crockford base32 chars, CSPRNG).
-- my_rooms_today() additionally returns qr_hash = sha256(qr_token) hex, so the mobile app can
-- identify a scanned room offline without ever receiving the token itself.

create or replace function public.gen_qr_token(p_floor int)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  c_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; -- Crockford base32 (no I L O U)
  v_bytes bytea := extensions.gen_random_bytes(12);
  v_chars text := '';
  i int;
begin
  -- 256 is a multiple of 32, so (byte % 32) is unbiased.
  for i in 0..11 loop
    v_chars := v_chars || substr(c_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return 'CT-F' || p_floor::text || '-' || substr(v_chars, 1, 4) || '-' || substr(v_chars, 5, 4) || '-' || substr(v_chars, 9, 4);
end;
$$;

revoke execute on function public.gen_qr_token(int) from public, anon, authenticated;

-- Default can't see the floor column, so a BEFORE INSERT trigger fills the token.
alter table public.rooms alter column qr_token drop default;
drop function public.gen_qr_token();

create or replace function public.rooms_set_qr_token()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.qr_token is null or btrim(new.qr_token) = '' then
    new.qr_token := public.gen_qr_token(new.floor);
  end if;
  return new;
end;
$$;

revoke execute on function public.rooms_set_qr_token() from public, anon, authenticated;

create trigger rooms_set_qr_token
  before insert on public.rooms
  for each row execute function public.rooms_set_qr_token();

-- Re-create my_rooms_today with the extra qr_hash column (return type changed).
drop function public.my_rooms_today(text);

create function public.my_rooms_today(p_tz text default 'Africa/Cairo')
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

revoke execute on function public.my_rooms_today(text) from public, anon;
grant execute on function public.my_rooms_today(text) to authenticated;
