-- Put role=staff into the app_metadata of the row Auth inserts, so the very first access token
-- (returned by signUp) already carries app_metadata.role. Always 'staff': never from client input.
create or replace function public.set_new_user_role_claim()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'staff');
  return new;
end;
$$;

revoke execute on function public.set_new_user_role_claim() from public, anon, authenticated;

create trigger on_auth_user_before_create
  before insert on auth.users
  for each row execute function public.set_new_user_role_claim();
