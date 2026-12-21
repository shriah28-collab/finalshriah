-- Ahsan Account attachments: private bucket, admins only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ahsan-account-files', 'ahsan-account-files', false, 20971520,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 20971520;

create policy "ahsan files admin select" on storage.objects for select to authenticated using (
  bucket_id = 'ahsan-account-files'
  and (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')));

create policy "ahsan files admin insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'ahsan-account-files'
  and (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')));

create policy "ahsan files admin delete" on storage.objects for delete to authenticated using (
  bucket_id = 'ahsan-account-files'
  and (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')));
