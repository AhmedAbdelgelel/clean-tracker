-- Profile type in the API contract includes `email`; the backend cannot read auth.users
-- (no service-role key), so the address is mirrored into profiles when the user is created.
alter table public.profiles add column email text;

update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The role is NEVER read from user metadata: it always starts as 'staff'.
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1), 'User'),
    new.email
  );
  return new;
end;
$$;
