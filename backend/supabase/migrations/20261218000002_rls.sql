-- Row level security + table privileges.
-- The caller's role is read from the JWT claim app_metadata.role via public.jwt_role()
-- (never by querying profiles, which would recurse inside a profiles policy).

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.cleaning_schedules enable row level security;
alter table public.scans enable row level security;
alter table public.audit_log enable row level security;
alter table public.overdue_notifications enable row level security;

-- ------------------------------------------------------------ privileges
revoke all on public.profiles, public.rooms, public.cleaning_schedules,
  public.scans, public.audit_log, public.overdue_notifications
  from anon, authenticated;

-- No UPDATE grant on profiles: role can never be changed by a client;
-- the push token is written through set_my_push_token().
grant select on public.profiles to authenticated;
grant select, insert, update on public.rooms to authenticated;
grant select, insert, update on public.cleaning_schedules to authenticated;
grant select on public.scans to authenticated;
grant select on public.audit_log to authenticated;

-- -------------------------------------------------------------- profiles
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_select_admin on public.profiles
  for select to authenticated
  using ((select public.jwt_role()) = 'admin');

-- ----------------------------------------------------------------- rooms
-- Staff have NO direct access (qr_token must never leak); they use my_rooms_today().
create policy rooms_admin_all on public.rooms
  for all to authenticated
  using ((select public.jwt_role()) = 'admin')
  with check ((select public.jwt_role()) = 'admin');

create policy cleaning_schedules_admin_all on public.cleaning_schedules
  for all to authenticated
  using ((select public.jwt_role()) = 'admin')
  with check ((select public.jwt_role()) = 'admin');

-- ----------------------------------------------------------------- scans
-- No insert/update policy and no insert/update grant: writes go through
-- confirm_scan() / attach_scan_photo().
create policy scans_select_own on public.scans
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy scans_select_admin on public.scans
  for select to authenticated
  using ((select public.jwt_role()) = 'admin');

-- ------------------------------------------------------------- audit_log
create policy audit_log_select_admin on public.audit_log
  for select to authenticated
  using ((select public.jwt_role()) = 'admin');

-- overdue_notifications: RLS enabled, no policies => only the table owner (notify_overdue) touches it.
