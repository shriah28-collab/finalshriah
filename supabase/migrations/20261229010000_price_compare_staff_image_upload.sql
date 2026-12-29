-- Staff with Price Compare create/edit rights can add NEW product photos / memo files
-- to shop-product-images (camera, gallery, cleaned, rotated, found images).
-- Insert only, top-level file names made by the app; no update or delete.
create policy pc_staff_image_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'shop-product-images'
  and name ~ '^((clean|rot|web)-)?[0-9]{10,}-[a-z0-9]{1,12}\.(jpg|jpeg|png|webp|pdf)$'
  and public.pc_can_access((select auth.uid()))
  and (
    not public.rba_controlled((select auth.uid()))
    or public.rba_has((select auth.uid()), 'price_compare.create')
    or public.rba_has((select auth.uid()), 'price_compare.edit')
  )
);
