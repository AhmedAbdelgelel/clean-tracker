-- The BEFORE INSERT trigger runs as the inserting admin, who has no EXECUTE on gen_qr_token(): run it as definer.
create or replace function public.rooms_set_qr_token()
returns trigger
language plpgsql
security definer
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
