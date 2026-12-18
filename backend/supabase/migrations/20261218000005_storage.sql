-- Private bucket for scan photos. Object path: {user_id}/{scan_id}.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('scan-photos', 'scan-photos', false, 4194304, array['image/jpeg', 'image/png'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Staff upload only into their own folder.
create policy scan_photos_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'scan-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Owner may re-upload (upsert) their own photo.
create policy scan_photos_update_own on storage.objects
  for update to authenticated
  using (
    bucket_id = 'scan-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'scan-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Owner and admin read (needed to mint signed URLs).
create policy scan_photos_select_owner_or_admin on storage.objects
  for select to authenticated
  using (
    bucket_id = 'scan-photos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.jwt_role()) = 'admin'
    )
  );
