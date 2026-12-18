-- Cleaning Plan Manager: schema, profile trigger, role claim sync, helpers.

create extension if not exists pgcrypto with schema extensions;

-- Random 32-byte url-safe token (room QR payload), generated in the database.
create or replace function public.gen_qr_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
$$;

-- Role of the caller, read from the JWT claim app_metadata.role (never from profiles: no policy recursion).
create or replace function public.jwt_role()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '');
$$;

-- ---------------------------------------------------------------- tables

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  role text not null default 'staff' check (role in ('staff', 'admin')),
  expo_push_token text,
  created_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  floor int not null,
  qr_token text not null unique default public.gen_qr_token(),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.cleaning_schedules (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  assigned_to uuid not null references public.profiles (id) on delete cascade,
  frequency text not null check (frequency in ('daily', 'weekdays', 'weekends')),
  window_start time not null,
  window_end time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint cleaning_schedules_window_check check (window_end > window_start)
);

create index cleaning_schedules_room_idx on public.cleaning_schedules (room_id);
create index cleaning_schedules_assigned_idx on public.cleaning_schedules (assigned_to) where is_active;

-- id is the client generated scan_id (idempotency key), so no default.
create table public.scans (
  id uuid primary key,
  room_id uuid not null references public.rooms (id),
  user_id uuid not null references public.profiles (id),
  scanned_at timestamptz not null,
  synced_at timestamptz not null default now(),
  checklist jsonb check (checklist is null or jsonb_typeof(checklist) = 'array'),
  photo_url text
);

create index scans_room_scanned_idx on public.scans (room_id, scanned_at desc);
create index scans_user_scanned_idx on public.scans (user_id, scanned_at desc);

create table public.audit_log (
  id bigint generated always as identity primary key,
  scan_id uuid not null references public.scans (id),
  actor_id uuid not null references public.profiles (id),
  action text not null check (action in ('scan_confirmed', 'photo_attached')),
  created_at timestamptz not null default now(),
  prev_hash text not null,
  hash text not null unique
);

create index audit_log_scan_idx on public.audit_log (scan_id);

-- Bonus (push notifications): one notification per schedule per day.
create table public.overdue_notifications (
  schedule_id uuid not null references public.cleaning_schedules (id) on delete cascade,
  date date not null,
  created_at timestamptz not null default now(),
  primary key (schedule_id, date)
);

-- ------------------------------------------------- profile on user signup

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The role is NEVER read from user metadata: it always starts as 'staff'.
  insert into public.profiles (id, name)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1), 'User')
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------- role claim sync
-- profiles.role is the source of truth; it is copied into auth.users.raw_app_meta_data,
-- which Supabase Auth puts into every access token as app_metadata (users cannot edit it).
create or replace function public.sync_role_to_app_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update auth.users u
     set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', new.role)
   where u.id = new.id;
  return new;
end;
$$;

revoke execute on function public.sync_role_to_app_metadata() from public, anon, authenticated;

create trigger profiles_sync_role
  after insert or update of role on public.profiles
  for each row execute function public.sync_role_to_app_metadata();
