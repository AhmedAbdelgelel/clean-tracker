-- Demo seed (pure SQL, re-runnable). Run it with the project owner role (SQL editor / `supabase db query`
-- / MCP execute_sql). Not part of migrations: it creates demo auth users.
--
-- Credentials: admin@cleanplan.test / Admin123!   staff@cleanplan.test / Staff123!
--              staff2@cleanplan.test / Staff123!  staff3@cleanplan.test / Staff123!
--
-- Re-runnability: operational data is wiped first. audit_log is append-only (triggers block
-- UPDATE/DELETE/TRUNCATE), so this script - and ONLY this script, run as the table owner inside one
-- transaction - truncates with `session_replication_role = replica` (user triggers do not fire),
-- then switches back to `origin` so the audit chain is rebuilt by the normal triggers.

begin;

set local session_replication_role = replica;
truncate table public.audit_log, public.overdue_notifications, public.scans,
  public.cleaning_schedules, public.rooms restart identity;
set local session_replication_role = origin;

-- ------------------------------------------------------------------ auth users
do $$
declare
  u record;
begin
  for u in
    select * from (values
      ('a0000000-0000-4000-8000-000000000001'::uuid, 'admin@cleanplan.test',  'Admin123!', 'Nadia Mansour',  'admin'),
      ('a0000000-0000-4000-8000-000000000002'::uuid, 'staff@cleanplan.test',  'Staff123!', 'Ahmed Hassan',   'staff'),
      ('a0000000-0000-4000-8000-000000000003'::uuid, 'staff2@cleanplan.test', 'Staff123!', 'Sara El-Sayed',   'staff'),
      ('a0000000-0000-4000-8000-000000000004'::uuid, 'staff3@cleanplan.test', 'Staff123!', 'Omar Tarek', 'staff')
    ) as t(id, email, pw, name, role)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt(u.pw, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('name', u.name), now(), now(),
      '', '', '', '', '', '', '', ''
    )
    on conflict (id) do update
      set encrypted_password = excluded.encrypted_password,
          email_confirmed_at = coalesce(auth.users.email_confirmed_at, now()),
          raw_user_meta_data = excluded.raw_user_meta_data,
          updated_at = now();

    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), u.id, u.id::text, 'email',
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true, 'phone_verified', false),
      now(), now(), now()
    )
    on conflict (provider_id, provider) do update
      set identity_data = excluded.identity_data, updated_at = now();

    -- profile row comes from the auth.users trigger; set name + role (role sync trigger updates the JWT claim source).
    update public.profiles set name = u.name, role = u.role where id = u.id;
  end loop;
end;
$$;

-- ------------------------------------------------------------ rooms + schedules
create temp table seed_plan (
  no int, name text, floor int, assignee uuid, frequency text, w_start time, w_end time
) on commit drop;

insert into seed_plan values
  ( 1, 'Main Lobby', 1, 'a0000000-0000-4000-8000-000000000002', 'daily', '07:30', '08:30'),
  ( 2, 'Reception Desk', 1, 'a0000000-0000-4000-8000-000000000002', 'daily', '08:00', '09:00'),
  ( 3, 'Conference Room A', 1, 'a0000000-0000-4000-8000-000000000002', 'weekdays', '09:00', '10:00'),
  ( 4, 'Break Lounge', 1, 'a0000000-0000-4000-8000-000000000002', 'daily', '11:00', '12:00'),
  ( 5, 'Restroom East', 1, 'a0000000-0000-4000-8000-000000000002', 'daily', '11:30', '12:30'),
  ( 6, 'Pantry', 1, 'a0000000-0000-4000-8000-000000000002', 'weekends', '08:30', '09:30'),
  ( 7, 'Executive Suite', 2, 'a0000000-0000-4000-8000-000000000002', 'daily', '09:30', '10:30'),
  ( 8, 'Open Workspace', 2, 'a0000000-0000-4000-8000-000000000002', 'daily', '12:00', '13:00'),
  ( 9, 'Restroom West', 2, 'a0000000-0000-4000-8000-000000000003', 'daily', '13:00', '14:00'),
  (10, 'Meeting Room B', 2, 'a0000000-0000-4000-8000-000000000003', 'daily', '14:00', '15:00'),
  (11, 'Copy & Print Room', 2, 'a0000000-0000-4000-8000-000000000004', 'daily', '15:00', '16:00'),
  (12, 'Server Room Corridor', 2, 'a0000000-0000-4000-8000-000000000004', 'daily', '16:00', '17:00');

insert into public.rooms (id, name, floor, created_at)
select ('b0000000-0000-4000-8000-0000000000' || lpad(no::text, 2, '0'))::uuid, name, floor, now() - interval '10 days'
from seed_plan order by no;

insert into public.cleaning_schedules (id, room_id, assigned_to, frequency, window_start, window_end, created_at)
select ('c0000000-0000-4000-8000-0000000000' || lpad(no::text, 2, '0'))::uuid,
       ('b0000000-0000-4000-8000-0000000000' || lpad(no::text, 2, '0'))::uuid,
       assignee, frequency, w_start, w_end, now() - interval '10 days'
from seed_plan order by no;

-- ----------------------------------------------------------------------- scans
-- Past 6 days: every applicable window has a scan inside it, except deliberate misses:
-- Restroom East (2 days ago), Executive Suite (4 days ago), Copy & Print Room (yesterday).
-- Today: only windows that already ENDED (Cairo time) are scanned, except the earliest-ended one, which
-- stays unscanned so today shows an overdue room; open/upcoming windows stay unscanned (due).
-- Rows are inserted in chronological order, so the audit chain follows scan time.
do $$
declare
  v_tz constant text := 'Africa/Cairo';
  v_now timestamp := now() at time zone v_tz;
  v_today date := (now() at time zone v_tz)::date;
  v_dow int := extract(dow from (now() at time zone v_tz)::date)::int;
  v_skip uuid;
begin
  select s.id into v_skip
  from public.cleaning_schedules s
  where s.window_end <= v_now::time
    and (s.frequency = 'daily'
      or (s.frequency = 'weekdays' and v_dow between 0 and 4)
      or (s.frequency = 'weekends' and v_dow in (5, 6)))
  order by s.window_end, s.id
  limit 1;

  insert into public.scans (id, room_id, user_id, scanned_at, synced_at, checklist)
  select
    gen_random_uuid(), s.room_id, s.assigned_to, x.scanned_at, x.scanned_at + interval '40 seconds',
    case when x.h % 2 = 0 then jsonb_build_array(
      jsonb_build_object('label', 'Floor mopped', 'done', true),
      jsonb_build_object('label', 'Trash emptied', 'done', true),
      jsonb_build_object('label', 'Surfaces disinfected', 'done', x.h % 5 <> 0)
    ) end
  from (
    select
      s.id as schedule_id, (v_today - 6 + d.n) as day,
      ((v_today - 6 + d.n) + s.window_start
        + make_interval(mins => (abs(hashtext(s.id::text || (v_today - 6 + d.n)::text)::bigint)
            % greatest((extract(epoch from (s.window_end - s.window_start)) / 60)::int - 1, 1))::int)
      ) as local_ts,
      (abs(hashtext(s.id::text || (v_today - 6 + d.n)::text)::bigint) % 1000000)::int as h
    from public.cleaning_schedules s
    cross join generate_series(0, 6) as d(n)
  ) q
  join public.cleaning_schedules s on s.id = q.schedule_id
  cross join lateral (select (q.local_ts at time zone v_tz) as scanned_at, q.h as h) x
  where
    (s.frequency = 'daily'
      or (s.frequency = 'weekdays' and extract(dow from q.day) between 0 and 4)
      or (s.frequency = 'weekends' and extract(dow from q.day) in (5, 6)))
    and not (s.id = 'c0000000-0000-4000-8000-000000000005' and q.day = v_today - 2)
    and not (s.id = 'c0000000-0000-4000-8000-000000000007' and q.day = v_today - 4)
    and not (s.id = 'c0000000-0000-4000-8000-000000000011' and q.day = v_today - 1)
    and (
      q.day < v_today
      or (q.day = v_today and s.window_end <= v_now::time and s.id is distinct from v_skip)
    )
  order by x.scanned_at, s.id;
end;
$$;

commit;
