-- Banner / ad / popup images go to the shop-product-images bucket, which only admin/manager could write.
-- Users with the RBA permission for banners / ads / popups can upload too.
DROP POLICY IF EXISTS "shop_product_images rba insert" ON storage.objects;
CREATE POLICY "shop_product_images rba insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'shop-product-images' AND (public.ws_can('wholesale.website.banners_manage') OR public.ws_can('wholesale.website.ads_manage') OR public.ws_can('wholesale.website.popups_manage')));
DROP POLICY IF EXISTS "shop_product_images rba update" ON storage.objects;
CREATE POLICY "shop_product_images rba update" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'shop-product-images' AND (public.ws_can('wholesale.website.banners_manage') OR public.ws_can('wholesale.website.ads_manage') OR public.ws_can('wholesale.website.popups_manage')));
DROP POLICY IF EXISTS "shop_product_images rba delete" ON storage.objects;
CREATE POLICY "shop_product_images rba delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'shop-product-images' AND (public.ws_can('wholesale.website.banners_manage') OR public.ws_can('wholesale.website.ads_manage') OR public.ws_can('wholesale.website.popups_manage')));
