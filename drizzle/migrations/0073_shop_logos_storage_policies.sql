-- Shop logos: any signed-in staff member can view logos; only admins manage them.
CREATE POLICY "shop logos read" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'shop-logos');

CREATE POLICY "shop logos admin write" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'shop-logos' AND public.has_role(auth.uid(), 'admin'));

CREATE POLICY "shop logos admin update" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'shop-logos' AND public.has_role(auth.uid(), 'admin'));

CREATE POLICY "shop logos admin delete" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'shop-logos' AND public.has_role(auth.uid(), 'admin'));