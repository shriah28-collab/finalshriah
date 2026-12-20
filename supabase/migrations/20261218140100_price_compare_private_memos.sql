-- Store paths, never expiring tokens. Existing public product images are unaffected.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('pc-memos','pc-memos', false, 20971520, array['image/jpeg','application/pdf'])
on conflict (id) do update set public=false;

create policy pc_memo_upload on storage.objects for insert to authenticated
with check (bucket_id='pc-memos' and public.pc_can_access(auth.uid())
  and split_part(name,'/',1)=auth.uid()::text);

-- Referenced rows are also subject to the caller's normal row-level security.
create policy pc_memo_read on storage.objects for select to authenticated using (
  bucket_id='pc-memos' and public.pc_can_access(auth.uid()) and (
    split_part(name,'/',1)=auth.uid()::text or
    exists (select 1 from public.price_compare_records r where r.image_url='pc-memos/' || storage.objects.name) or
    exists (select 1 from public.price_compare_imports i where i.attachment_url='pc-memos/' || storage.objects.name) or
    exists (select 1 from public.price_compare_invoice_rules s where s.sample_url='pc-memos/' || storage.objects.name)
  )
);
