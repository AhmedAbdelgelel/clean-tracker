-- Dashboard live feed: publish scans (admin RLS select policy applies to subscribers).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'scans'
     ) then
    alter publication supabase_realtime add table public.scans;
  end if;
end;
$$;
