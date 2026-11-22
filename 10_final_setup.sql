SET check_function_bodies = false;
SET client_min_messages = warning;
SELECT pg_catalog.set_config('search_path', '', false);

INSERT INTO storage.buckets (id, name, public) VALUES
  ('attachments', 'attachments', false),
  ('owner-snapshots', 'owner-snapshots', false),
  ('notification-attachments', 'notification-attachments', false),
  ('salesman-gallery', 'salesman-gallery', false),
  ('purchaser-invoices', 'purchaser-invoices', false),
  ('purchase-tax-verification', 'purchase-tax-verification', false),
  ('pt-invoice-attachments', 'pt-invoice-attachments', false),
  ('shop-product-images', 'shop-product-images', true),
  ('shop-visits', 'shop-visits', false),
  ('shop-visits-v2', 'shop-visits-v2', false),
  ('company-vault', 'company-vault', false),
  ('purchaser-verification', 'purchaser-verification', false),
  ('pt-company-documents', 'pt-company-documents', false),
  ('shop-logos', 'shop-logos', false)
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.rba_role_permissions;

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.rba_roles;

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.rba_user_role_shops;

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.rba_user_roles;

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.rba_user_settings;

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.rba_user_shops;

CREATE POLICY "Admins can delete owner snapshots" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'owner-snapshots'::text) AND public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "Admins delete notification attachments" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'notification-attachments'::text) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))));

CREATE POLICY "Admins read all visit photos" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'shop-visits'::text) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))));

CREATE POLICY "Admins upload notification attachments" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'notification-attachments'::text) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))));

CREATE POLICY "Authenticated can read owner snapshots" ON storage.objects FOR SELECT TO authenticated USING ((bucket_id = 'owner-snapshots'::text));

CREATE POLICY "Authenticated can upload owner snapshots" ON storage.objects FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'owner-snapshots'::text));

CREATE POLICY "Authenticated read notification attachments" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'notification-attachments'::text) AND (auth.uid() IS NOT NULL) AND ((owner_id = (auth.uid())::text) OR public.rba_can_manage() OR (EXISTS ( SELECT 1
   FROM public.salesman_notifications n
  WHERE ((n.user_id = auth.uid()) AND public.selected_attachment_matches(n.attachment_url, 'notification-attachments'::text, objects.name)))))));

CREATE POLICY "Salesman reads own visit photos" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'shop-visits'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "Salesman uploads own visit photos" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'shop-visits'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "admin delete attachments" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'attachments'::text) AND public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth delete own attachments" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'attachments'::text) AND (owner = auth.uid())));

CREATE POLICY "auth read attachments" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'attachments'::text) AND (auth.uid() IS NOT NULL) AND ((owner_id = (auth.uid())::text) OR public.rba_can_manage() OR public.selected_attachment_parent_read(name))));

CREATE POLICY "auth update own attachments" ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'attachments'::text) AND ((auth.uid() = owner) OR public.has_role(auth.uid(), 'admin'::public.app_role))));

CREATE POLICY "auth upload attachments" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'attachments'::text) AND (auth.uid() = owner)));

CREATE POLICY "pm invoices read" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'purchaser-invoices'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR (EXISTS ( SELECT 1
   FROM public.purchaser_purchase_entries e
  WHERE ((e.invoice_path = objects.name) AND public.pm_can_view_ledger(auth.uid(), e.purchaser_user_id, e.shop_id)))))));

CREATE POLICY "pm invoices upload own" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'purchaser-invoices'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "pm verification read" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'purchaser-verification'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR (EXISTS ( SELECT 1
   FROM public.purchaser_day_verifications d
  WHERE ((d.image_path = objects.name) AND (public.pm_day_ok(auth.uid(), d.shop_id, 'verification.view_image'::text) OR public.pm_day_ok(auth.uid(), d.shop_id, 'verification.final_verify'::text))))))));

CREATE POLICY "pm verification upload own" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'purchaser-verification'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY pt_company_docs_delete ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'pt-company-documents'::text) AND public.pt_is_admin()));

CREATE POLICY pt_company_docs_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'pt-company-documents'::text) AND public.pt_is_admin()));

CREATE POLICY pt_company_docs_select ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'pt-company-documents'::text) AND public.pt_is_admin()));

CREATE POLICY pt_invoice_att_delete ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'pt-invoice-attachments'::text) AND public.pt_is_admin()));

CREATE POLICY pt_invoice_att_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'pt-invoice-attachments'::text) AND public.pt_is_admin()));

CREATE POLICY pt_invoice_att_select ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'pt-invoice-attachments'::text) AND public.pt_is_admin()));

CREATE POLICY pt_verification_evidence_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'purchase-tax-verification'::text) AND public.pt_is_admin()));

CREATE POLICY pt_verification_evidence_select ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'purchase-tax-verification'::text) AND public.pt_is_admin()));

CREATE POLICY "rba vault files read" ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING (((bucket_id <> 'company-vault'::text) OR (NOT public.rba_controlled(auth.uid())) OR (EXISTS ( SELECT 1
   FROM public.vault_document_versions v
  WHERE ((v.file_path = objects.name) AND public.vault_doc_visible(v.document_id)))) OR (EXISTS ( SELECT 1
   FROM public.vault_transactions t
  WHERE ((t.receipt_path = objects.name) AND public.vault_can('view_transactions'::text) AND ((t.document_id IS NULL) OR public.vault_doc_visible(t.document_id)))))));

CREATE POLICY retired_purchaser_storage_quarantine ON storage.objects AS RESTRICTIVE TO authenticated, anon USING ((bucket_id <> ALL (ARRAY['purchaser-invoices'::text, 'purchaser-verification'::text]))) WITH CHECK ((bucket_id <> ALL (ARRAY['purchaser-invoices'::text, 'purchaser-verification'::text])));

CREATE POLICY sgal_admin_delete ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'salesman-gallery'::text) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))));

CREATE POLICY sgal_own_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'salesman-gallery'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY sgal_own_read ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'salesman-gallery'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))));

CREATE POLICY sgal_own_update ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'salesman-gallery'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))) WITH CHECK (((bucket_id = 'salesman-gallery'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "shop logos admin delete" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'shop-logos'::text) AND public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "shop logos admin update" ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'shop-logos'::text) AND public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "shop logos admin write" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'shop-logos'::text) AND public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "shop logos read" ON storage.objects FOR SELECT TO authenticated USING ((bucket_id = 'shop-logos'::text));

CREATE POLICY "shop_product_images admin delete" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'shop-product-images'::text) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))));

CREATE POLICY "shop_product_images admin insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'shop-product-images'::text) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))));

CREATE POLICY "shop_product_images admin update" ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'shop-product-images'::text) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))));

CREATE POLICY "shop_product_images public read" ON storage.objects FOR SELECT USING ((bucket_id = 'shop-product-images'::text));

CREATE POLICY "sv2 photos read admin" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'shop-visits-v2'::text) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))));

CREATE POLICY "sv2 photos read own" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'shop-visits-v2'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "sv2 photos upload own" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'shop-visits-v2'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "vault files read" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'company-vault'::text) AND public.vault_can('view'::text)));

CREATE POLICY "vault files upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'company-vault'::text) AND (public.vault_can('add_documents'::text) OR public.vault_can('edit_documents'::text) OR public.vault_can('add_transactions'::text) OR public.vault_can('edit_transactions'::text))));

SELECT public.ensure_app_settings();

INSERT INTO public.rba_permissions (id, permission_key, module, section, feature, action, description) VALUES
	('ffd76977-5e9d-43bf-a315-dda6526f92d3', 'shop.sale.view', 'shop', 'sale', 'Sale', 'view', 'Shop Page · Sale · View'),
	('688436d6-746d-4442-9c4b-8c7c43037041', 'shop.purchase.view_all', 'shop', 'purchase', 'Purchase', 'view_all', 'Shop Page · Purchase · All View'),
	('c139769e-34ea-44ed-8d17-9b96c70349f0', 'shop.purchase.view', 'shop', 'purchase', 'Purchase', 'view', 'Shop Page · Purchase · View'),
	('6b6f709a-c229-423f-b9d1-3e6fb8d64ba7', 'shop.purchase.view_own', 'shop', 'purchase', 'Purchase', 'view_own', 'Shop Page · Purchase · View Own'),
	('4f4bbeb3-6fa6-4bec-a4bd-56eb6a29c6ed', 'shop.purchase.view_assigned', 'shop', 'purchase', 'Purchase', 'view_assigned', 'Shop Page · Purchase · View Assigned Cashiers'),
	('004e1a88-0e82-4d0f-9990-4174a55907d7', 'shop.purchase.create', 'shop', 'purchase', 'Purchase', 'create', 'Shop Page · Purchase · Create'),
	('fe8b9319-a7c6-4f27-97bf-d570a51cd689', 'shop.purchase.edit_own', 'shop', 'purchase', 'Purchase', 'edit_own', 'Shop Page · Purchase · Edit Own'),
	('6b93687b-c72f-46d7-b9bf-ac4a6fe10140', 'shop.purchase.edit_assigned', 'shop', 'purchase', 'Purchase', 'edit_assigned', 'Shop Page · Purchase · Edit Assigned Cashiers'),
	('ae24add1-1d0b-4f16-9847-2d30e7964549', 'shop.purchase.edit_all', 'shop', 'purchase', 'Purchase', 'edit_all', 'Shop Page · Purchase · Edit All Shop Entries'),
	('2da78dea-fb2d-4589-9f9b-d1a410dae479', 'shop.purchase.delete_own', 'shop', 'purchase', 'Purchase', 'delete_own', 'Shop Page · Purchase · Delete Own'),
	('0a6119df-8abb-44b2-aa12-f2b169bcb590', 'shop.purchase.delete_assigned', 'shop', 'purchase', 'Purchase', 'delete_assigned', 'Shop Page · Purchase · Delete Assigned Cashiers'),
	('e83054db-aeec-4a60-a12f-5459add3ab2f', 'shop.purchase.delete_all', 'shop', 'purchase', 'Purchase', 'delete_all', 'Shop Page · Purchase · Delete All Shop Entries'),
	('e5858532-dfea-4ec5-acee-6a9cc604363a', 'shop.purchase.share', 'shop', 'purchase', 'Purchase', 'share', 'Shop Page · Purchase · Share'),
	('a6b08a89-2554-4e6b-ad28-22f32d2cd88c', 'shop.purchase.print', 'shop', 'purchase', 'Purchase', 'print', 'Shop Page · Purchase · Print'),
	('f63b576c-613a-459c-9732-3e36f69525be', 'shop.expense.view_all', 'shop', 'expense', 'Expense', 'view_all', 'Shop Page · Expense · All View'),
	('8131a4d5-b7d9-44f5-ac53-7c36dc94accb', 'shop.expense.view', 'shop', 'expense', 'Expense', 'view', 'Shop Page · Expense · View'),
	('98758ed7-f0f1-4378-983e-fc36bbd07c79', 'shop.expense.view_own', 'shop', 'expense', 'Expense', 'view_own', 'Shop Page · Expense · View Own'),
	('8fb2a393-9c9e-4260-a675-a82386a71f3b', 'shop.expense.view_assigned', 'shop', 'expense', 'Expense', 'view_assigned', 'Shop Page · Expense · View Assigned Cashiers'),
	('984e72a6-eebf-4476-9056-6d87db84784a', 'shop.expense.edit_own', 'shop', 'expense', 'Expense', 'edit_own', 'Shop Page · Expense · Edit Own'),
	('ec4ed0a1-c480-4ee0-94bb-0c33b0fc02e1', 'shop.expense.edit_assigned', 'shop', 'expense', 'Expense', 'edit_assigned', 'Shop Page · Expense · Edit Assigned Cashiers'),
	('e08dfd4b-1492-4a77-b9d3-71f11ed6883b', 'shop.expense.edit_all', 'shop', 'expense', 'Expense', 'edit_all', 'Shop Page · Expense · Edit All Shop Entries'),
	('7e0c2dc6-a0fd-42fd-9629-0612ee68c8d1', 'shop.expense.delete_own', 'shop', 'expense', 'Expense', 'delete_own', 'Shop Page · Expense · Delete Own'),
	('0a4e1b52-5611-488e-9023-e6488a1ca386', 'shop.expense.delete_assigned', 'shop', 'expense', 'Expense', 'delete_assigned', 'Shop Page · Expense · Delete Assigned Cashiers'),
	('0b9850b3-312e-4e42-8853-a989beb1815d', 'shop.expense.delete_all', 'shop', 'expense', 'Expense', 'delete_all', 'Shop Page · Expense · Delete All Shop Entries'),
	('69692eeb-9d3d-45c7-b410-4b3ddbfd98b0', 'shop.expense.share', 'shop', 'expense', 'Expense', 'share', 'Shop Page · Expense · Share'),
	('161482d4-bbee-4af2-a542-ceef72ead317', 'shop.expense.print', 'shop', 'expense', 'Expense', 'print', 'Shop Page · Expense · Print'),
	('abdef0e9-8bc8-434a-8291-d5957c953675', 'wholesale.view', 'wholesale', NULL, NULL, 'view', 'Wholesale · View page'),
	('a65139aa-62a2-46b9-979a-d508aa8b277a', 'wholesale.purchase.delete', 'wholesale', 'purchase', 'Purchase', 'delete', 'Wholesale · Purchase · Delete'),
	('0080d159-76fa-4168-aa65-42dfce38f742', 'wholesale.purchase.share', 'wholesale', 'purchase', 'Purchase', 'share', 'Wholesale · Purchase · Share'),
	('058bc43e-d315-4b98-9f11-0dab620ea2b1', 'wholesale.purchase.print', 'wholesale', 'purchase', 'Purchase', 'print', 'Wholesale · Purchase · Print'),
	('d0884cc3-1b67-4d83-8910-8d40fb6b8c30', 'wholesale.purchase.export', 'wholesale', 'purchase', 'Purchase', 'export', 'Wholesale · Purchase · Export'),
	('bb31cfa3-20c0-4b9b-b213-241839f3347a', 'wholesale.sale_return.view', 'wholesale', 'sale_return', 'Sale Return', 'view', 'Wholesale · Sale Return · View'),
	('18cb1984-f8df-4f90-b69d-a9057975081b', 'wholesale.sale_return.create', 'wholesale', 'sale_return', 'Sale Return', 'create', 'Wholesale · Sale Return · Create'),
	('e375ab30-02f7-445d-ad9a-6694da88956a', 'wholesale.sale_return.edit', 'wholesale', 'sale_return', 'Sale Return', 'edit', 'Wholesale · Sale Return · Edit'),
	('25c38391-a9c2-4c0f-92ba-6c472a688c1d', 'wholesale.sale_return.delete', 'wholesale', 'sale_return', 'Sale Return', 'delete', 'Wholesale · Sale Return · Delete'),
	('914ef8ff-a82f-43c5-83ad-46f192f59b1c', 'wholesale.sale_return.print', 'wholesale', 'sale_return', 'Sale Return', 'print', 'Wholesale · Sale Return · Print'),
	('e398f5d7-1b8e-47a7-8c56-589b35d4e36a', 'wholesale.sale_return.share', 'wholesale', 'sale_return', 'Sale Return', 'share', 'Wholesale · Sale Return · Share'),
	('13251b6f-b87a-492a-884a-52493f3ac88b', 'wholesale.customers.view', 'wholesale', 'customers', 'Customers', 'view', 'Wholesale · Customers · View'),
	('d3870ba1-ab8e-42df-bad3-df4b2619dde2', 'wholesale.customers.edit', 'wholesale', 'customers', 'Customers', 'edit', 'Wholesale · Customers · Edit'),
	('10c1716d-f8c6-4c47-ab6a-807a15bf4266', 'wholesale.customers.delete', 'wholesale', 'customers', 'Customers', 'delete', 'Wholesale · Customers · Delete'),
	('f7a4bf2b-f608-488a-b963-7d16b213cf83', 'wholesale.customers.share', 'wholesale', 'customers', 'Customers', 'share', 'Wholesale · Customers · Share'),
	('a6c6de2e-e300-47c3-a970-53143408a006', 'wholesale.customers.export', 'wholesale', 'customers', 'Customers', 'export', 'Wholesale · Customers · Export'),
	('4b4914b7-6f02-43d7-9920-8c87db275990', 'wholesale.orders.view', 'wholesale', 'orders', 'Orders', 'view', 'Wholesale · Orders · View'),
	('65558da8-278b-428a-9383-da330d90b449', 'wholesale.orders.edit', 'wholesale', 'orders', 'Orders', 'edit', 'Wholesale · Orders · Edit'),
	('850d77a3-737d-44dd-a0fa-456c1866b493', 'wholesale.orders.delete', 'wholesale', 'orders', 'Orders', 'delete', 'Wholesale · Orders · Delete'),
	('8535899f-d5f9-4fa9-b6a5-5938a03762e5', 'wholesale.orders.share', 'wholesale', 'orders', 'Orders', 'share', 'Wholesale · Orders · Share'),
	('c4cab5f3-aa25-49cc-8e91-69ba474788ec', 'wholesale.expense.view_all', 'wholesale', 'expense', 'W. Expense', 'view_all', 'Wholesale · W. Expense · All View'),
	('99c814c8-6504-422c-9f33-5e13944fc328', 'wholesale.expense.create', 'wholesale', 'expense', 'W. Expense', 'create', 'Wholesale · W. Expense · Create'),
	('eed20c90-7d3f-4b69-b53a-ce8a7f64ef8f', 'wholesale.expense.edit', 'wholesale', 'expense', 'W. Expense', 'edit', 'Wholesale · W. Expense · Edit'),
	('38d66514-1f0a-4878-b10f-9c16f1119430', 'wholesale.expense.delete', 'wholesale', 'expense', 'W. Expense', 'delete', 'Wholesale · W. Expense · Delete');
INSERT INTO public.rba_permissions (id, permission_key, module, section, feature, action, description) VALUES
	('77632835-38d4-4952-90fd-1fb645da0ad3', 'wholesale.expense.share', 'wholesale', 'expense', 'W. Expense', 'share', 'Wholesale · W. Expense · Share'),
	('cff7d9de-6e8e-4d87-9ce0-21a61b71558c', 'wholesale.expense.print', 'wholesale', 'expense', 'W. Expense', 'print', 'Wholesale · W. Expense · Print'),
	('1d6ec02c-030d-4718-a0f4-c26232c7ebc8', 'wholesale.payment.view', 'wholesale', 'payment', 'Payment', 'view', 'Wholesale · Payment · View'),
	('fd8d2957-3b55-464a-9504-3d5ec13a3c79', 'wholesale.payment.create', 'wholesale', 'payment', 'Payment', 'create', 'Wholesale · Payment · Create'),
	('68e4fa7c-7be5-4ee3-9c5e-55d5c8524166', 'wholesale.payment.edit', 'wholesale', 'payment', 'Payment', 'edit', 'Wholesale · Payment · Edit'),
	('b5efa0a1-ee10-4b34-afc8-c06b53e6c22f', 'wholesale.payment.delete', 'wholesale', 'payment', 'Payment', 'delete', 'Wholesale · Payment · Delete'),
	('448fe5d8-35d3-493a-be40-143e6a42e5d9', 'shop.sale.view_own', 'shop', 'sale', 'Sale', 'view_own', 'Shop Page · Sale · View Own'),
	('9d5fb152-0545-47aa-84d0-d14e5733ac97', 'wholesale.website.view', 'wholesale', 'website', 'Website', 'view', 'Wholesale · Website · View'),
	('adfc65e3-c603-49a4-8738-92023753b548', 'wholesale.website.banners_manage', 'wholesale', 'website', 'Website', 'banners_manage', 'Wholesale · Website · Manage Banners'),
	('aa36bfb1-61bb-4272-91da-071be367bc62', 'wholesale.website.ads_manage', 'wholesale', 'website', 'Website', 'ads_manage', 'Wholesale · Website · Manage Ads'),
	('395e33c9-ee7f-41c2-a7fd-03daaf2d5527', 'wholesale.website.popups_manage', 'wholesale', 'website', 'Website', 'popups_manage', 'Wholesale · Website · Manage Popup Ads'),
	('b5d8cf97-5e94-412c-95bf-9b58a38b3b72', 'wholesale.website.notifications_manage', 'wholesale', 'website', 'Website', 'notifications_manage', 'Wholesale · Website · Manage Notifications'),
	('d4267752-653c-4569-89b1-c41ce88231b1', 'wholesale.products.view', 'wholesale', 'products', 'Products', 'view', 'Wholesale · Products · View'),
	('edef131f-1107-4d9f-a1a6-802552e593b2', 'wholesale.products.create', 'wholesale', 'products', 'Products', 'create', 'Wholesale · Products · Create'),
	('67abd356-7775-40a9-a6ca-5cb13ff4d1bd', 'wholesale.products.delete', 'wholesale', 'products', 'Products', 'delete', 'Wholesale · Products · Delete'),
	('23928d4d-749c-4534-8e10-d0eaea293abc', 'wholesale.products.view_cost', 'wholesale', 'products', 'Products', 'view_cost', 'Wholesale · Products · View Cost'),
	('4968b7e6-26a6-4c9a-b750-42c78820e98e', 'wholesale.suppliers.view', 'wholesale', 'suppliers', 'Suppliers', 'view', 'Wholesale · Suppliers · View'),
	('e71e70a0-8b3a-4933-a9f6-d1c0954d2af0', 'wholesale.suppliers.create', 'wholesale', 'suppliers', 'Suppliers', 'create', 'Wholesale · Suppliers · Create'),
	('eee67f7e-49ee-40d6-a351-1ffa17e6787e', 'wholesale.suppliers.edit', 'wholesale', 'suppliers', 'Suppliers', 'edit', 'Wholesale · Suppliers · Edit'),
	('0196e93a-3e96-43d6-b6ae-005168692dad', 'wholesale.suppliers.delete', 'wholesale', 'suppliers', 'Suppliers', 'delete', 'Wholesale · Suppliers · Delete'),
	('5fbe17c0-8489-4ed1-8256-e252472e2e57', 'wholesale.invoice.print', 'wholesale', 'invoice', 'Invoice', 'print', 'Wholesale · Invoice · Print'),
	('a08217ec-c61a-4a4d-869d-3a18e9ad315c', 'wholesale.invoice.share', 'wholesale', 'invoice', 'Invoice', 'share', 'Wholesale · Invoice · Share'),
	('43fc315f-1744-463b-9c89-82aa75b40f71', 'wholesale.reports.view', 'wholesale', 'reports', 'Reports', 'view', 'Wholesale · Reports · View'),
	('838ffceb-2172-4d34-bf05-02c851d9c45d', 'wholesale.reports.export', 'wholesale', 'reports', 'Reports', 'export', 'Wholesale · Reports · Export'),
	('5cf35d34-6788-4316-ae06-6d29f51cad78', 'wholesale.reports.view_cost', 'wholesale', 'reports', 'Reports', 'view_cost', 'Wholesale · Reports · View Cost'),
	('a3d9b80a-d49f-4945-a17b-b0bef8cbd6c8', 'wholesale.reports.view_profit', 'wholesale', 'reports', 'Reports', 'view_profit', 'Wholesale · Reports · View Profit'),
	('69e3a5ea-1b03-4490-8bbb-589e0b7a8ded', 'wholesale.more_menu.view', 'wholesale', 'more_menu', '3-Dot Menu', 'view', 'Wholesale · 3-Dot Menu · View'),
	('e88fa5e7-7f74-45cc-984a-4952f6eb473f', 'wholesale.more_menu.categories', 'wholesale', 'more_menu', '3-Dot Menu', 'categories', 'Wholesale · 3-Dot Menu · Category'),
	('ab7c5499-1db7-4685-8340-2d9736dcc2de', 'wholesale.more_menu.customer_ledger', 'wholesale', 'more_menu', '3-Dot Menu', 'customer_ledger', 'Wholesale · 3-Dot Menu · Customer Ledger'),
	('9cadd04a-6500-43f7-b49d-a73cb032e19b', 'wholesale.more_menu.alerts', 'wholesale', 'more_menu', '3-Dot Menu', 'alerts', 'Wholesale · 3-Dot Menu · Alert'),
	('5f90fb65-a1b0-4361-8cbc-5f42390ddaf1', 'wholesale.more_menu.banner_ads', 'wholesale', 'more_menu', '3-Dot Menu', 'banner_ads', 'Wholesale · 3-Dot Menu · Banner Ads'),
	('c6cb984c-e04c-45ea-b586-52d788f023f3', 'wholesale.more_menu.website_banners', 'wholesale', 'more_menu', '3-Dot Menu', 'website_banners', 'Wholesale · 3-Dot Menu · Website Banners'),
	('0aa0cc55-8050-484a-8d78-e8ef723fab99', 'wholesale.more_menu.website_settings', 'wholesale', 'more_menu', '3-Dot Menu', 'website_settings', 'Wholesale · 3-Dot Menu · Website Settings'),
	('4ca8ecaf-dcc5-4f09-8b05-9f3e664e3b12', 'wholesale.more_menu.invoice_settings', 'wholesale', 'more_menu', '3-Dot Menu', 'invoice_settings', 'Wholesale · 3-Dot Menu · Invoice Settings'),
	('88d63da8-47dd-4d40-a26c-f1ef88b6d799', 'wholesale.more_menu.suppliers_menu', 'wholesale', 'more_menu', '3-Dot Menu', 'suppliers_menu', 'Wholesale · 3-Dot Menu · Suppliers'),
	('f9960536-9c0b-46a1-8123-e4fbd1dca410', 'wholesale.more_menu.stock_count', 'wholesale', 'more_menu', '3-Dot Menu', 'stock_count', 'Wholesale · 3-Dot Menu · Stock Count'),
	('71439feb-74bf-4dcd-a4c0-6dc5a829fff5', 'wholesale.more_menu.import_vyapar', 'wholesale', 'more_menu', '3-Dot Menu', 'import_vyapar', 'Wholesale · 3-Dot Menu · Import (Vyapar)'),
	('5710a279-50f5-44fb-b451-e6af5b9f162e', 'wholesale.more_menu.report_export', 'wholesale', 'more_menu', '3-Dot Menu', 'report_export', 'Wholesale · 3-Dot Menu · Export Wholesale Report'),
	('8d1e812c-37be-49f1-be93-a79079083277', 'wholesale.more_menu.customize_tabs', 'wholesale', 'more_menu', '3-Dot Menu', 'customize_tabs', 'Wholesale · 3-Dot Menu · Customize Tabs'),
	('f629b072-535f-4d8e-828e-862403c99022', 'important_papers.documents.view', 'important_papers', 'documents', 'Documents', 'view', 'Important Papers · Documents · View'),
	('8b0b4f36-0a6b-4bfa-9d41-49018b30eff0', 'important_papers.documents.view_own', 'important_papers', 'documents', 'Documents', 'view_own', 'Important Papers · Documents · View Own'),
	('28428e5f-7b66-47ff-9c4f-c6e0d94ef593', 'important_papers.documents.create', 'important_papers', 'documents', 'Documents', 'create', 'Important Papers · Documents · Create'),
	('42d2a067-3a8f-47de-b3f3-7c80b9d3105c', 'important_papers.documents.edit', 'important_papers', 'documents', 'Documents', 'edit', 'Important Papers · Documents · Edit'),
	('3042574f-2c0c-4e65-94d4-7080d90ad9c3', 'important_papers.documents.edit_own', 'important_papers', 'documents', 'Documents', 'edit_own', 'Important Papers · Documents · Edit Own'),
	('e5c3a23c-711a-4d24-b11b-425a1a803206', 'important_papers.documents.delete', 'important_papers', 'documents', 'Documents', 'delete', 'Important Papers · Documents · Delete'),
	('e0e7b21c-e3a6-4a89-9dab-b6a29522750e', 'important_papers.documents.delete_own', 'important_papers', 'documents', 'Documents', 'delete_own', 'Important Papers · Documents · Delete Own'),
	('4d096c45-a371-42a8-8c49-6371ef38d46b', 'important_papers.documents.share', 'important_papers', 'documents', 'Documents', 'share', 'Important Papers · Documents · Share'),
	('5d82efa9-d1e6-4e88-9fdb-203a524c66bd', 'important_papers.documents.download', 'important_papers', 'documents', 'Documents', 'download', 'Important Papers · Documents · Download'),
	('27a586d2-32d6-498f-910d-6e8dc6227d14', 'important_papers.attachment.upload', 'important_papers', 'attachment', 'File / Attachment', 'upload', 'Important Papers · File / Attachment · Upload'),
	('7f6a11d3-e904-48bc-939c-d992df71a138', 'important_papers.attachment.replace', 'important_papers', 'attachment', 'File / Attachment', 'replace', 'Important Papers · File / Attachment · Replace');
INSERT INTO public.rba_permissions (id, permission_key, module, section, feature, action, description) VALUES
	('d89b755c-d450-49a2-bd48-304663c666db', 'important_papers.view_sensitive', 'important_papers', NULL, 'Sensitive, transactions & setup', 'view_sensitive', 'Important Papers · Sensitive, transactions & setup · View Sensitive Data'),
	('b4c3cd9e-56a0-4b54-b025-4bf47c50777f', 'important_papers.transactions_view', 'important_papers', NULL, 'Sensitive, transactions & setup', 'transactions_view', 'Important Papers · Sensitive, transactions & setup · View Transactions'),
	('b987c551-a8f2-456f-8f43-40ba22a04e9b', 'important_papers.transactions_create', 'important_papers', NULL, 'Sensitive, transactions & setup', 'transactions_create', 'Important Papers · Sensitive, transactions & setup · Add Transactions'),
	('acdea9cc-e10d-4e15-9174-4666825c6bf7', 'price_compare.edit', 'price_compare', NULL, 'Products & prices', 'edit', 'Price Compare · Products & prices · Edit'),
	('25eb4cce-aa93-4691-b393-186e75752659', 'price_compare.delete', 'price_compare', NULL, 'Products & prices', 'delete', 'Price Compare · Products & prices · Delete'),
	('4eadfc14-4c22-49b1-9d13-3435dc382da2', 'price_compare.export', 'price_compare', NULL, 'Products & prices', 'export', 'Price Compare · Products & prices · Export'),
	('7c7493a2-a029-43e5-8163-5dbd585690e8', 'important_papers.transactions_edit', 'important_papers', NULL, 'Sensitive, transactions & setup', 'transactions_edit', 'Important Papers · Sensitive, transactions & setup · Edit Transactions'),
	('c9575a7c-333d-4cfd-ae4b-0653900a1a7d', 'important_papers.categories_manage', 'important_papers', NULL, 'Sensitive, transactions & setup', 'categories_manage', 'Important Papers · Sensitive, transactions & setup · Manage Categories'),
	('3e3e7057-fb38-485d-abc4-2cce9f17bbce', 'important_papers.folders_manage', 'important_papers', NULL, 'Sensitive, transactions & setup', 'folders_manage', 'Important Papers · Sensitive, transactions & setup · Manage Shops'),
	('f97dd535-37fb-49f2-9053-af617cbee908', 'price_compare.create', 'price_compare', NULL, 'Products & prices', 'create', 'Price Compare · Products & prices · Create'),
	('49fe5e45-827a-45cd-aa94-5ab903debab4', 'my_wallet.view', 'my_wallet', NULL, NULL, 'view', 'My Wallet · View page'),
	('ee96a6c2-17ce-49bd-b27f-3c3d7ea1db0d', 'my_wallet.entry.create', 'my_wallet', 'entry', 'Expense Entries', 'create', 'My Wallet · Expense Entries · Create'),
	('8e85b7e7-539d-4f54-89d9-88592ed1336d', 'my_wallet.entry.edit', 'my_wallet', 'entry', 'Expense Entries', 'edit', 'My Wallet · Expense Entries · Edit'),
	('dd5e0413-0cb7-456c-8611-4c389bf121db', 'my_wallet.entry.delete', 'my_wallet', 'entry', 'Expense Entries', 'delete', 'My Wallet · Expense Entries · Delete'),
	('b9dce03f-f725-497c-beb8-dc0c19653f7d', 'my_wallet.entry.export', 'my_wallet', 'entry', 'Expense Entries', 'export', 'My Wallet · Expense Entries · Export'),
	('e9de95d6-34ee-4d29-9d43-87cce1d5fabc', 'reports.view', 'reports', NULL, NULL, 'view', 'Reports · View page'),
	('418950b0-535f-4ac8-98d5-e46f62659c9d', 'finance_workflow.view', 'finance_workflow', NULL, NULL, 'view', 'Finance Workflow · View page'),
	('1e7a8346-42a1-4806-9f7a-89fb1410a1a5', 'finance_workflow.cash_in.create', 'finance_workflow', 'cash_in', 'Cash In', 'create', 'Finance Workflow · Cash In · Create'),
	('694a2a1c-ddd6-4e07-a4f6-eb507820ff00', 'finance_workflow.cash_in.edit', 'finance_workflow', 'cash_in', 'Cash In', 'edit', 'Finance Workflow · Cash In · Edit'),
	('ab260d44-2683-4782-9a3d-57067ad353d7', 'finance_workflow.cash_in.delete', 'finance_workflow', 'cash_in', 'Cash In', 'delete', 'Finance Workflow · Cash In · Delete'),
	('6a2e7b0e-cdf0-4d9b-84ec-98db8dafa6cf', 'finance_workflow.purchases.create', 'finance_workflow', 'purchases', 'Purchases', 'create', 'Finance Workflow · Purchases · Create'),
	('4ae7f907-9cd8-4dac-b0c1-3adf67cc4621', 'finance_workflow.purchases.edit', 'finance_workflow', 'purchases', 'Purchases', 'edit', 'Finance Workflow · Purchases · Edit'),
	('cf053cdb-b249-4778-93c0-f6515b35f18c', 'finance_workflow.purchases.delete', 'finance_workflow', 'purchases', 'Purchases', 'delete', 'Finance Workflow · Purchases · Delete'),
	('fbce5ecc-71be-4bda-af90-d5f5a6131ada', 'finance_workflow.attachments.create', 'finance_workflow', 'attachments', 'Purchase Attachments', 'create', 'Finance Workflow · Purchase Attachments · Create'),
	('043ab446-b268-42d7-a9bd-2efd1a962ac8', 'finance_workflow.attachments.delete', 'finance_workflow', 'attachments', 'Purchase Attachments', 'delete', 'Finance Workflow · Purchase Attachments · Delete'),
	('08189ed4-6aaf-4a80-84a2-cdf6db9ba5e5', 'finance_workflow.day_lock.create', 'finance_workflow', 'day_lock', 'Day Lock', 'create', 'Finance Workflow · Day Lock · Create'),
	('cc74a438-a158-4044-911c-ed631a89b99a', 'finance_workflow.day_lock.edit', 'finance_workflow', 'day_lock', 'Day Lock', 'edit', 'Finance Workflow · Day Lock · Edit'),
	('d0231a1a-1367-44b5-8821-5f628e192d8f', 'finance_workflow.custody.create', 'finance_workflow', 'custody', 'Cash Handovers', 'create', 'Finance Workflow · Cash Handovers · Create'),
	('74568b91-c517-4263-81c1-954a6cb8bef0', 'finance_workflow.custody.edit', 'finance_workflow', 'custody', 'Cash Handovers', 'edit', 'Finance Workflow · Cash Handovers · Edit'),
	('9e075677-75d0-4fe7-af8c-2ba84c0eb4d2', 'finance_workflow.cash_returns.create', 'finance_workflow', 'cash_returns', 'Cash Returns', 'create', 'Finance Workflow · Cash Returns · Create'),
	('7057fd9b-1b0c-4ef1-9e9f-c64e81dc666d', 'finance_workflow.closing_proof.create', 'finance_workflow', 'closing_proof', 'Closing Proof', 'create', 'Finance Workflow · Closing Proof · Create'),
	('c65f6140-0132-446a-86d3-d5511f5d8775', 'finance_workflow.closing_proof.delete', 'finance_workflow', 'closing_proof', 'Closing Proof', 'delete', 'Finance Workflow · Closing Proof · Delete'),
	('c4dff273-d80a-429a-925e-4898f1c5476d', 'shop.sale.create', 'shop', 'sale', 'Sale', 'create', 'Shop Page · Sale · Create'),
	('bd6dee0c-82d4-430c-b492-c47e309e504e', 'shop.withdraw.edit_all', 'shop', 'withdraw', 'Withdraw', 'edit_all', 'Shop Page · Withdraw · Edit All Shop Entries'),
	('a877b46e-106e-4285-bc1e-3298342d2348', 'shop.withdraw.share', 'shop', 'withdraw', 'Withdraw', 'share', 'Shop Page · Withdraw · Share'),
	('d0b75288-20d3-4f18-9fce-989f0d68948c', 'purchaser_mgmt.view', 'purchaser_mgmt', NULL, NULL, 'view', 'Purchaser Management · View page'),
	('43983ec3-824c-41af-ad71-a6825d5aad76', 'purchaser_mgmt.view_all', 'purchaser_mgmt', NULL, 'View All', 'view_all', 'Purchaser Management · View All · All View'),
	('387a88f8-3c5b-4297-9a0d-d0a990c15ed2', 'purchaser_mgmt.overview.view', 'purchaser_mgmt', 'overview', 'Overview', 'view', 'Purchaser Management · Overview · View'),
	('45a87194-a7ce-4818-9e77-bec34daaf5bd', 'purchaser_mgmt.overview.view_financial', 'purchaser_mgmt', 'overview', 'Overview', 'view_financial', 'Purchaser Management · Overview · view_financial'),
	('699c20a4-03c1-4025-b91f-872ac7579280', 'purchaser_mgmt.overview.view_cash_received', 'purchaser_mgmt', 'overview', 'Overview', 'view_cash_received', 'Purchaser Management · Overview · view_cash_received'),
	('03684e93-b72f-4aad-913b-b5c647c1fbd6', 'shop.withdraw.print', 'shop', 'withdraw', 'Withdraw', 'print', 'Shop Page · Withdraw · Print'),
	('d9c0c36d-4e21-4c24-811c-fef75e68eb60', 'purchaser_mgmt.daily.upload_invoice', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'upload_invoice', 'Purchaser Management · Daily Entries · Page · upload_invoice'),
	('2becc1a8-7764-4d9e-89f6-2eecabf02fcb', 'purchaser_mgmt.purchases.create_due', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'create_due', 'Purchaser Management · Daily Entries · Purchases · create_due'),
	('041a2b47-f1c2-4b8d-9dd4-7368fc53caab', 'purchaser_mgmt.purchases.create', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'create', 'Purchaser Management · Daily Entries · Purchases · Create'),
	('e0c9a496-a1ad-40c6-8d1a-522d93e30e3d', 'purchaser_mgmt.purchases.edit', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'edit', 'Purchaser Management · Daily Entries · Purchases · Edit'),
	('718b8a73-a92e-40fd-88ae-c5e2e01a5820', 'purchaser_mgmt.purchases.edit_others', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'edit_others', 'Purchaser Management · Daily Entries · Purchases · edit_others'),
	('5ee21115-c1e8-45bc-804e-c9c385180741', 'purchaser_mgmt.purchases.change_payment', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'change_payment', 'Purchaser Management · Daily Entries · Purchases · change_payment'),
	('ad8fc786-b931-4865-a412-28be57012ee9', 'purchaser_mgmt.purchases.edit_amount', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'edit_amount', 'Purchaser Management · Daily Entries · Purchases · edit_amount'),
	('4c0e7aa5-568a-45cd-b7ac-2db57df30d31', 'purchaser_mgmt.purchases.edit_date', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'edit_date', 'Purchaser Management · Daily Entries · Purchases · edit_date'),
	('1a64aa7f-1921-4c46-8111-59a0a2d91216', 'purchaser_mgmt.purchases.void', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'void', 'Purchaser Management · Daily Entries · Purchases · void');
INSERT INTO public.rba_permissions (id, permission_key, module, section, feature, action, description) VALUES
	('edd94ef3-d0f8-42a1-85c1-85bc9fbaf5be', 'purchaser_mgmt.purchases.void_others', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'void_others', 'Purchaser Management · Daily Entries · Purchases · void_others'),
	('48441a5e-1f7b-4497-8223-9290c967f62a', 'purchaser_mgmt.cash.view', 'purchaser_mgmt', 'cash', 'Daily Entries · Money Received', 'view', 'Purchaser Management · Daily Entries · Money Received · View'),
	('ed6c58c5-1457-4a37-968f-fc75ff4a5c1d', 'shop.withdraw.delete_own', 'shop', 'withdraw', 'Withdraw', 'delete_own', 'Shop Page · Withdraw · Delete Own'),
	('8044638c-b942-4980-a843-17ef9a660a0f', 'purchaser_mgmt.returns.view', 'purchaser_mgmt', 'returns', 'Daily Entries · Cash Return', 'view', 'Purchaser Management · Daily Entries · Cash Return · View'),
	('f052fd10-cb93-4977-9f7f-929a98b61d33', 'purchaser_mgmt.returns.create', 'purchaser_mgmt', 'returns', 'Daily Entries · Cash Return', 'create', 'Purchaser Management · Daily Entries · Cash Return · Create'),
	('818c44f6-f67d-4cf0-8201-2d7a4d70fa7c', 'purchaser_mgmt.returns.confirm', 'purchaser_mgmt', 'returns', 'Daily Entries · Cash Return', 'confirm', 'Purchaser Management · Daily Entries · Cash Return · confirm'),
	('554f202b-9aeb-4692-9c06-5723b050fd9f', 'purchaser_mgmt.returns.dispute', 'purchaser_mgmt', 'returns', 'Daily Entries · Cash Return', 'dispute', 'Purchaser Management · Daily Entries · Cash Return · dispute'),
	('4117e586-670d-4ceb-ad9a-56564385bf22', 'purchaser_mgmt.verification.view', 'purchaser_mgmt', 'verification', 'Verification', 'view', 'Purchaser Management · Verification · View'),
	('7a46d097-6bda-491a-8140-abde97e6696d', 'purchaser_mgmt.verification.view_queue', 'purchaser_mgmt', 'verification', 'Verification', 'view_queue', 'Purchaser Management · Verification · view_queue'),
	('ca5f9228-64d9-429d-8e9a-eeb186877572', 'purchaser_mgmt.verification.view_reconciliation', 'purchaser_mgmt', 'verification', 'Verification', 'view_reconciliation', 'Purchaser Management · Verification · view_reconciliation'),
	('a4904be6-4e8c-4e6e-947c-01da0cb2a14d', 'purchaser_mgmt.verification.verify_purchase', 'purchaser_mgmt', 'verification', 'Verification', 'verify_purchase', 'Purchaser Management · Verification · verify_purchase'),
	('23a0eb06-0dbb-4b06-95c2-17299839977a', 'purchaser_mgmt.verification.verify_cash', 'purchaser_mgmt', 'verification', 'Verification', 'verify_cash', 'Purchaser Management · Verification · verify_cash'),
	('cddbb8c1-fa04-4588-b741-057436112b95', 'purchaser_mgmt.verification.verify_return', 'purchaser_mgmt', 'verification', 'Verification', 'verify_return', 'Purchaser Management · Verification · verify_return'),
	('81e39ccd-2532-415e-80a4-7581d21f408a', 'purchaser_mgmt.verification.verify', 'purchaser_mgmt', 'verification', 'Verification', 'verify', 'Purchaser Management · Verification · verify'),
	('c8d0f31d-0144-40ad-9f21-f1a1bf2d1628', 'purchaser_mgmt.closing.view_status', 'purchaser_mgmt', 'closing', 'Verification · Closing', 'view_status', 'Purchaser Management · Verification · Closing · view_status'),
	('13aa5b09-8497-4482-bde3-ab30e16b8ff3', 'purchaser_mgmt.closing.review', 'purchaser_mgmt', 'closing', 'Verification · Closing', 'review', 'Purchaser Management · Verification · Closing · review'),
	('d9b5f922-bb98-4e65-8ebb-56cdea01a85c', 'purchaser_mgmt.closing.close', 'purchaser_mgmt', 'closing', 'Verification · Closing', 'close', 'Purchaser Management · Verification · Closing · close'),
	('c7aaf936-aca4-4439-8d22-266ec69d3e1f', 'wholesale.expense.view', 'wholesale', 'expense', 'W. Expense', 'view', 'Wholesale · W. Expense · View'),
	('5c7322eb-ac52-4867-959e-3ee30adad25c', 'shop.expense.create', 'shop', 'expense', 'Expense', 'create', 'Shop Page · Expense · Create'),
	('7a93ccbf-4891-4981-b1c5-c5549bde2c02', 'wholesale.products.edit', 'wholesale', 'products', 'Products', 'edit', 'Wholesale · Products · Edit'),
	('1098be0a-0bd5-4fe9-adfa-367adba4c815', 'wholesale.customers.create', 'wholesale', 'customers', 'Customers', 'create', 'Wholesale · Customers · Create'),
	('11ec072b-6585-405b-8ca9-616f9e7db65f', 'reports.export', 'reports', NULL, 'Report output', 'export', 'Reports · Report output · Export'),
	('4f0d5663-4f38-4acc-9b51-04a2d7b457f9', 'reports.print', 'reports', NULL, 'Report output', 'print', 'Reports · Report output · Print'),
	('cdf781c7-893d-488e-b69f-6c77bb09321f', 'reports.share', 'reports', NULL, 'Report output', 'share', 'Reports · Report output · Share'),
	('8c74bb7d-7ac7-4798-97dc-40462ea28cdc', 'summary.view', 'summary', NULL, NULL, 'view', 'Home / Summary · View page'),
	('0fd3f63b-083a-468d-b6a2-166bf3abbac6', 'summary.cash_snapshot.create', 'summary', 'cash_snapshot', 'Cash in Hand Snapshot', 'create', 'Home / Summary · Cash in Hand Snapshot · Create'),
	('8438f611-3219-4c5c-bb92-0470170b7c85', 'summary.cash_snapshot.delete', 'summary', 'cash_snapshot', 'Cash in Hand Snapshot', 'delete', 'Home / Summary · Cash in Hand Snapshot · Delete'),
	('347e5b2a-a959-4639-8dee-dfbe98f7b2dc', 'daily_closing.view', 'daily_closing', NULL, NULL, 'view', 'Daily Closing · View page'),
	('7637d5ec-7eb3-4e13-9174-89df32a0de8a', 'daily_closing.edit', 'daily_closing', NULL, 'Closings', 'edit', 'Daily Closing · Closings · Edit'),
	('d1d95555-12ea-4112-8f22-495444b9db44', 'daily_closing.export', 'daily_closing', NULL, 'Closings', 'export', 'Daily Closing · Closings · Export'),
	('5581a85e-bcbe-4e2a-91b6-9aac75e363fe', 'daily_closing.share', 'daily_closing', NULL, 'Closings', 'share', 'Daily Closing · Closings · Share'),
	('d9cad4c8-3a91-4de5-8db0-6fff74ea8609', 'employees.view', 'employees', NULL, NULL, 'view', 'Employees · View page'),
	('69192620-237a-4a21-b87c-69d54f4010d8', 'employees.records.create', 'employees', 'records', 'Employee Records', 'create', 'Employees · Employee Records · Create'),
	('6e864e6d-2e61-4e36-b3eb-220153e6f57b', 'employees.records.edit', 'employees', 'records', 'Employee Records', 'edit', 'Employees · Employee Records · Edit'),
	('41507940-a0f3-44ce-a06f-107c678a8aec', 'employees.records.export', 'employees', 'records', 'Employee Records', 'export', 'Employees · Employee Records · Export'),
	('10f5ebc7-cbf1-454f-b252-e007f86aecba', 'employees.entries.create', 'employees', 'entries', 'Salary & Payment Entries', 'create', 'Employees · Salary & Payment Entries · Create'),
	('9d3a34e1-cd8b-410e-a45e-0c646cfa0857', 'employees.entries.edit', 'employees', 'entries', 'Salary & Payment Entries', 'edit', 'Employees · Salary & Payment Entries · Edit'),
	('5c384f24-a1ff-4060-a80a-384b62739c74', 'employees.expenses.create', 'employees', 'expenses', 'Employee Expenses', 'create', 'Employees · Employee Expenses · Create'),
	('4310f03e-9e95-4fde-9b7c-e5a86a5b1656', 'salesman_management.cash_deposits.edit', 'salesman_management', 'cash_deposits', 'Cash Deposits', 'edit', 'Salesman Management · Cash Deposits · Edit'),
	('76840dc1-9568-4a71-9ea1-a28456df43c0', 'salesman_management.stock_requests.edit', 'salesman_management', 'stock_requests', 'Stock Requests', 'edit', 'Salesman Management · Stock Requests · Edit'),
	('68a4478a-bf23-451e-8e11-0c7116a36aba', 'important_papers.documents.view_details', 'important_papers', 'documents', 'Documents', 'view_details', 'Important Papers · Documents · View Full Details'),
	('58f69edf-43d7-4770-bdf5-8228a233a2e5', 'price_compare.view', 'price_compare', NULL, NULL, 'view', 'Price Compare · View page'),
	('308ba7ea-9e12-49b7-99dd-fb372fde775d', 'salesman_management.cash_deposits.delete', 'salesman_management', 'cash_deposits', 'Cash Deposits', 'delete', 'Salesman Management · Cash Deposits · Delete'),
	('dafbfd76-b55b-452b-b6b9-f030637044fe', 'salesman_management.customer_assign.create', 'salesman_management', 'customer_assign', 'Customer Assignment', 'create', 'Salesman Management · Customer Assignment · Create'),
	('1d1100c9-0be4-4665-a678-d2885aefb9fe', 'salesman_management.customer_assign.delete', 'salesman_management', 'customer_assign', 'Customer Assignment', 'delete', 'Salesman Management · Customer Assignment · Delete'),
	('faca60e2-ef6d-40ca-b41e-5e38f3143ca2', 'salesman_management.stock.create', 'salesman_management', 'stock', 'Salesman Stock', 'create', 'Salesman Management · Salesman Stock · Create'),
	('4e0fd848-3333-4ee8-8914-8d0848c24a89', 'salesman_management.stock.edit', 'salesman_management', 'stock', 'Salesman Stock', 'edit', 'Salesman Management · Salesman Stock · Edit'),
	('3c4ee7e4-2c0b-4dfc-b5c6-95c703bb8aa5', 'salesman_management.templates.create', 'salesman_management', 'templates', 'Notification Templates', 'create', 'Salesman Management · Notification Templates · Create'),
	('d403a78e-96a2-457d-8a25-01e61218ae92', 'salesman_management.templates.edit', 'salesman_management', 'templates', 'Notification Templates', 'edit', 'Salesman Management · Notification Templates · Edit'),
	('5967db04-86a1-4103-a9d0-ec40a7c17528', 'salesman_management.templates.delete', 'salesman_management', 'templates', 'Notification Templates', 'delete', 'Salesman Management · Notification Templates · Delete');
INSERT INTO public.rba_permissions (id, permission_key, module, section, feature, action, description) VALUES
	('bad4c123-fa09-4e6f-87a7-753668a9f72b', 'shop.withdraw.delete_assigned', 'shop', 'withdraw', 'Withdraw', 'delete_assigned', 'Shop Page · Withdraw · Delete Assigned Cashiers'),
	('128ae16b-25b4-4b5b-bc9c-5de9b6168752', 'shop.withdraw.delete_all', 'shop', 'withdraw', 'Withdraw', 'delete_all', 'Shop Page · Withdraw · Delete All Shop Entries'),
	('7da7c318-f023-4fa3-9961-f3c1cd5df005', 'purchaser_mgmt.overview.view_purchase', 'purchaser_mgmt', 'overview', 'Overview', 'view_purchase', 'Purchaser Management · Overview · view_purchase'),
	('682b0ee9-2df8-456a-b7ba-4dbe334e8cac', 'purchaser_mgmt.overview.view_remaining', 'purchaser_mgmt', 'overview', 'Overview', 'view_remaining', 'Purchaser Management · Overview · view_remaining'),
	('300a1b89-a66c-4f23-8028-6821ab2d4c13', 'purchaser_mgmt.overview.view_company', 'purchaser_mgmt', 'overview', 'Overview', 'view_company', 'Purchaser Management · Overview · view_company'),
	('f61d869d-aa13-4b9a-9173-aa28fff80bfb', 'purchaser_mgmt.overview.view_closing', 'purchaser_mgmt', 'overview', 'Overview', 'view_closing', 'Purchaser Management · Overview · view_closing'),
	('e9a2cc13-72e9-4a8e-8104-4d7be8c4f4e7', 'purchaser_mgmt.daily.view', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'view', 'Purchaser Management · Daily Entries · Page · View'),
	('8af3131b-dab4-4e34-8fe9-4ac97d12e635', 'purchaser_mgmt.daily.view_same_shop_entries', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'view_same_shop_entries', 'Purchaser Management · Daily Entries · Page · view_same_shop_entries'),
	('896ddb00-8fb1-41dc-a616-e7b122322367', 'important_papers.create', 'important_papers', NULL, 'Documents', 'create', 'Important Papers · Documents · Create'),
	('8ddc67e0-f3cc-403d-af25-9c379fe44e3e', 'important_papers.edit', 'important_papers', NULL, 'Documents', 'edit', 'Important Papers · Documents · Edit'),
	('6bab0e13-f851-4016-96c3-3a52a8a7f58a', 'important_papers.delete', 'important_papers', NULL, 'Documents', 'delete', 'Important Papers · Documents · Delete'),
	('a9757836-d3aa-4718-93e5-ff0e193f0f95', 'important_papers.share', 'important_papers', NULL, 'Documents', 'share', 'Important Papers · Documents · Share'),
	('3fbf8d24-4a26-4ccf-9f6b-996025dbf561', 'important_papers.download', 'important_papers', NULL, 'Documents', 'download', 'Important Papers · Documents · Download'),
	('13187848-b91e-41df-8e9e-93209734a8ee', 'purchaser_mgmt.daily.view_same_shop_balance', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'view_same_shop_balance', 'Purchaser Management · Daily Entries · Page · view_same_shop_balance'),
	('f9f46019-8312-4eb5-8f80-4d0f8ace581d', 'purchaser_mgmt.daily_export.export_pdf', 'purchaser_mgmt', 'daily_export', 'Daily Entries · Export & Sharing', 'export_pdf', 'Purchaser Management · Daily Entries · Export & Sharing · export_pdf'),
	('cc1c1690-94b0-4a97-aec8-ebde392067f9', 'purchaser_mgmt.daily_export.export_images', 'purchaser_mgmt', 'daily_export', 'Daily Entries · Export & Sharing', 'export_images', 'Purchaser Management · Daily Entries · Export & Sharing · export_images'),
	('3d8e7e6b-6c00-4b1f-b29b-55eb5c8b6147', 'purchaser_mgmt.daily_export.share_statement', 'purchaser_mgmt', 'daily_export', 'Daily Entries · Export & Sharing', 'share_statement', 'Purchaser Management · Daily Entries · Export & Sharing · share_statement'),
	('e91f8cdc-6632-4859-918d-fa741d89448d', 'purchaser_mgmt.purchases.create_cash', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'create_cash', 'Purchaser Management · Daily Entries · Purchases · create_cash'),
	('665c239c-7fc3-42d8-a056-be0f68f7d3cb', 'purchaser_mgmt.purchases.create_bank', 'purchaser_mgmt', 'purchases', 'Daily Entries · Purchases', 'create_bank', 'Purchaser Management · Daily Entries · Purchases · create_bank'),
	('61b6dd56-af9b-4033-87b2-7d491c89dd3d', 'shop.sale.view_assigned', 'shop', 'sale', 'Sale', 'view_assigned', 'Shop Page · Sale · View Assigned Cashiers'),
	('2340031e-d569-420c-b8c9-fa65c7cce944', 'shop.sale.edit_own', 'shop', 'sale', 'Sale', 'edit_own', 'Shop Page · Sale · Edit Own'),
	('33ce4a07-7f8f-4c7b-9392-b62bdebf38e3', 'shop.sale.edit_assigned', 'shop', 'sale', 'Sale', 'edit_assigned', 'Shop Page · Sale · Edit Assigned Cashiers'),
	('a841a8ff-af9e-4224-a128-0593947bba04', 'shop.sale.edit_all', 'shop', 'sale', 'Sale', 'edit_all', 'Shop Page · Sale · Edit All Shop Entries'),
	('3a687baa-7717-40c0-8d68-7313dd9b7632', 'shop.sale.delete_own', 'shop', 'sale', 'Sale', 'delete_own', 'Shop Page · Sale · Delete Own'),
	('8477daca-680b-482e-96c8-73214c49cae4', 'shop.sale.delete_assigned', 'shop', 'sale', 'Sale', 'delete_assigned', 'Shop Page · Sale · Delete Assigned Cashiers'),
	('b120f5ee-35cf-45b6-82db-0246828263e5', 'shop.sale.delete_all', 'shop', 'sale', 'Sale', 'delete_all', 'Shop Page · Sale · Delete All Shop Entries'),
	('ce2ccbbc-f925-4af0-a111-c68d299d4083', 'shop.sale.share', 'shop', 'sale', 'Sale', 'share', 'Shop Page · Sale · Share'),
	('99d3380d-67fa-49fe-8098-eb48a2675424', 'shop.sale.print', 'shop', 'sale', 'Sale', 'print', 'Shop Page · Sale · Print'),
	('a1b4f24d-71c5-4886-934d-aaaf6a37fa21', 'shop.withdraw.view_all', 'shop', 'withdraw', 'Withdraw', 'view_all', 'Shop Page · Withdraw · All View'),
	('e37725a4-d083-4d25-899e-47731901d3a5', 'shop.withdraw.view', 'shop', 'withdraw', 'Withdraw', 'view', 'Shop Page · Withdraw · View'),
	('c4791aa1-9d82-4efd-a3c7-2fd0e9295459', 'shop.withdraw.view_own', 'shop', 'withdraw', 'Withdraw', 'view_own', 'Shop Page · Withdraw · View Own'),
	('cef6da20-1e9b-4356-b0d8-f151f22ab8ae', 'shop.withdraw.view_assigned', 'shop', 'withdraw', 'Withdraw', 'view_assigned', 'Shop Page · Withdraw · View Assigned Cashiers'),
	('5f42609f-fa91-42bc-b3ca-db50d3bc5035', 'shop.withdraw.create', 'shop', 'withdraw', 'Withdraw', 'create', 'Shop Page · Withdraw · Create'),
	('9223b08c-62f5-4d00-a447-fced9bfbbb7b', 'shop.withdraw.edit_own', 'shop', 'withdraw', 'Withdraw', 'edit_own', 'Shop Page · Withdraw · Edit Own'),
	('921045e1-9682-40ef-8a93-b1362f3c4b8a', 'shop.withdraw.edit_assigned', 'shop', 'withdraw', 'Withdraw', 'edit_assigned', 'Shop Page · Withdraw · Edit Assigned Cashiers'),
	('524fe11f-951a-4e31-961a-b803eeaac59c', 'wholesale.dashboard.view', 'wholesale', 'dashboard', 'Dashboard', 'view', 'Wholesale · Dashboard · View'),
	('b913f530-f796-4f8b-b2f3-58c90912089d', 'wholesale.sale.view', 'wholesale', 'sale', 'Sale', 'view', 'Wholesale · Sale · View'),
	('67032373-6797-43f6-ae4f-d75765794549', 'wholesale.sale.view_all', 'wholesale', 'sale', 'Sale', 'view_all', 'Wholesale · Sale · All View'),
	('c41c6561-7a4a-4699-9ea6-91958f4e6692', 'wholesale.sale.create', 'wholesale', 'sale', 'Sale', 'create', 'Wholesale · Sale · Create'),
	('db62d5c9-1fcb-4635-b920-3723236af9de', 'wholesale.sale.edit', 'wholesale', 'sale', 'Sale', 'edit', 'Wholesale · Sale · Edit'),
	('d0178575-ae96-49c4-90ce-6d0d392052cf', 'wholesale.sale.delete', 'wholesale', 'sale', 'Sale', 'delete', 'Wholesale · Sale · Delete'),
	('a91c198a-27fe-4379-8337-0a1d21030846', 'wholesale.sale.share', 'wholesale', 'sale', 'Sale', 'share', 'Wholesale · Sale · Share'),
	('874ebeee-a7ae-4370-8479-295d57090c02', 'wholesale.sale.print', 'wholesale', 'sale', 'Sale', 'print', 'Wholesale · Sale · Print'),
	('f867afb7-b799-4ed5-870e-e3226a9833f7', 'wholesale.sale.export', 'wholesale', 'sale', 'Sale', 'export', 'Wholesale · Sale · Export'),
	('540ed0ae-a3a6-4761-9477-19db483fb2e9', 'wholesale.purchase.view', 'wholesale', 'purchase', 'Purchase', 'view', 'Wholesale · Purchase · View'),
	('69562903-7607-467e-b398-86889b0f222a', 'wholesale.purchase.view_all', 'wholesale', 'purchase', 'Purchase', 'view_all', 'Wholesale · Purchase · All View'),
	('b6e5a6e1-9343-4cdd-bec5-7d13f21cdbd0', 'wholesale.purchase.create', 'wholesale', 'purchase', 'Purchase', 'create', 'Wholesale · Purchase · Create'),
	('27a41f6a-34bf-42d7-bf7c-3ed77821c1e2', 'wholesale.purchase.edit', 'wholesale', 'purchase', 'Purchase', 'edit', 'Wholesale · Purchase · Edit'),
	('87d17993-98f5-4791-ab72-94de6c11f110', 'employees.expenses.edit', 'employees', 'expenses', 'Employee Expenses', 'edit', 'Employees · Employee Expenses · Edit'),
	('aa631cf4-b2c5-4021-bfb1-bf0ffb79cbff', 'employees.expenses.delete', 'employees', 'expenses', 'Employee Expenses', 'delete', 'Employees · Employee Expenses · Delete');
INSERT INTO public.rba_permissions (id, permission_key, module, section, feature, action, description) VALUES
	('550c4bb8-0365-49c5-9a4d-5240ca24e86a', 'employees.expense_categories.create', 'employees', 'expense_categories', 'Expense Categories', 'create', 'Employees · Expense Categories · Create'),
	('f006c768-3a18-4c2b-b08f-97c2f741b78e', 'employees.expense_categories.edit', 'employees', 'expense_categories', 'Expense Categories', 'edit', 'Employees · Expense Categories · Edit'),
	('bcab482a-d74d-4c03-9f16-5438cf9f1bac', 'employees.expense_categories.delete', 'employees', 'expense_categories', 'Expense Categories', 'delete', 'Employees · Expense Categories · Delete'),
	('92dc1dd7-64ba-4fa4-bf14-1e66e7832879', 'company_transactions.view', 'company_transactions', NULL, NULL, 'view', 'Company Transactions · View page'),
	('6bcd1e97-83ec-4791-b861-de5b5090a5f3', 'company_transactions.export', 'company_transactions', NULL, 'Transactions', 'export', 'Company Transactions · Transactions · Export'),
	('4824b9db-f9db-47f5-a22c-c1c37b1b49b7', 'sales_return.view', 'sales_return', NULL, NULL, 'view', 'Sales Returns · View page'),
	('d2776f53-65cd-406b-a9e7-2bc82ed55620', 'sales_return.create', 'sales_return', NULL, 'Returns', 'create', 'Sales Returns · Returns · Create'),
	('d1c29f20-a654-4b45-8b79-113a5984afc8', 'sales_return.edit', 'sales_return', NULL, 'Returns', 'edit', 'Sales Returns · Returns · Edit'),
	('c0bcc9f4-621a-40b5-a68c-160ebcfe6c85', 'sales_return.delete', 'sales_return', NULL, 'Returns', 'delete', 'Sales Returns · Returns · Delete'),
	('5ed62608-6e61-4960-8e54-cbc205ac675b', 'sales_return.share', 'sales_return', NULL, 'Returns', 'share', 'Sales Returns · Returns · Share'),
	('e41bbf5f-aa08-4ed3-9c0d-89e384ea709a', 'sales_return.export', 'sales_return', NULL, 'Returns', 'export', 'Sales Returns · Returns · Export'),
	('3d634368-3200-48c8-83ea-bccde72337ee', 'salesman.view', 'salesman', NULL, NULL, 'view', 'Salesman · View page'),
	('fe22d8b1-db4f-4594-8616-cf5722409146', 'salesman.expenses.create', 'salesman', 'expenses', 'Expenses', 'create', 'Salesman · Expenses · Create'),
	('e7f58a28-86d9-4f3d-96cd-8b34e2eb0104', 'salesman.expenses.edit', 'salesman', 'expenses', 'Expenses', 'edit', 'Salesman · Expenses · Edit'),
	('80e0804a-a20f-4c16-b105-6a0c6fa1d2c2', 'salesman.expenses.delete', 'salesman', 'expenses', 'Expenses', 'delete', 'Salesman · Expenses · Delete'),
	('b30c35e6-0fde-4e85-845d-a24037b42cad', 'salesman.cash_deposit.create', 'salesman', 'cash_deposit', 'Cash Deposit', 'create', 'Salesman · Cash Deposit · Create'),
	('0fdbc0dd-e291-4f40-abb7-f0be512c20e5', 'salesman.collections.create', 'salesman', 'collections', 'Collections', 'create', 'Salesman · Collections · Create'),
	('1b45329c-7b0c-4c82-accf-4e33377275fb', 'salesman.stock_request.create', 'salesman', 'stock_request', 'Stock Request', 'create', 'Salesman · Stock Request · Create'),
	('9280ff1b-f6dd-4d53-b8e2-9856ccc79da4', 'salesman.stock_return.create', 'salesman', 'stock_return', 'Stock Return', 'create', 'Salesman · Stock Return · Create'),
	('b5608474-59dc-43f5-a5b8-6145d6fe343f', 'salesman_management.view', 'salesman_management', NULL, NULL, 'view', 'Salesman Management · View page'),
	('e776e7f3-0f0f-4c78-a52f-0fa45116b21a', 'salesman_management.expenses.create', 'salesman_management', 'expenses', 'Salesman Expenses', 'create', 'Salesman Management · Salesman Expenses · Create'),
	('5a203ad5-975c-4be5-a288-80c5f392ba38', 'salesman_management.expenses.edit', 'salesman_management', 'expenses', 'Salesman Expenses', 'edit', 'Salesman Management · Salesman Expenses · Edit'),
	('5dcdfcf3-4cfc-4761-9ff0-9420df89bd25', 'salesman_management.expenses.delete', 'salesman_management', 'expenses', 'Salesman Expenses', 'delete', 'Salesman Management · Salesman Expenses · Delete'),
	('670204f1-17ba-43b7-85fc-c66ed29020c6', 'salesman_management.cash_deposits.create', 'salesman_management', 'cash_deposits', 'Cash Deposits', 'create', 'Salesman Management · Cash Deposits · Create'),
	('70d2905d-08c6-4506-abe7-e1ab832f2827', 'purchaser_mgmt.daily.view_details', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'view_details', 'Purchaser Management · Daily Entries · Page · View Full Details'),
	('ba897ce4-b452-44a6-a738-55af5a54a199', 'purchaser_mgmt.daily.view_payment_type', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'view_payment_type', 'Purchaser Management · Daily Entries · Page · view_payment_type'),
	('65da1606-c93f-4172-b34c-40d701b16fa8', 'purchaser_mgmt.daily.view_edit_history', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'view_edit_history', 'Purchaser Management · Daily Entries · Page · view_edit_history'),
	('9386ba5c-7840-45de-9482-99b61f3d0127', 'purchaser_mgmt.daily.share_entry', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'share_entry', 'Purchaser Management · Daily Entries · Page · share_entry'),
	('d5701601-84ab-4717-9446-b5d5cfa7ff06', 'purchaser_mgmt.daily.export_entry', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'export_entry', 'Purchaser Management · Daily Entries · Page · export_entry'),
	('90d585d1-57fb-4dc2-8472-bf7c7e7711ac', 'purchaser_mgmt.daily.view_invoice', 'purchaser_mgmt', 'daily', 'Daily Entries · Page', 'view_invoice', 'Purchaser Management · Daily Entries · Page · view_invoice'),
	('3a2607b8-afa5-4ef2-a8ed-89664e73b4f4', 'purchaser_mgmt.closing.view_locked', 'purchaser_mgmt', 'closing', 'Verification · Closing', 'view_locked', 'Purchaser Management · Verification · Closing · view_locked'),
	('a8bb5070-62c3-4b24-9ad6-efdf5f784a95', 'purchaser_mgmt.closing.reopen', 'purchaser_mgmt', 'closing', 'Verification · Closing', 'reopen', 'Purchaser Management · Verification · Closing · reopen'),
	('e0ba18ec-24f8-4e33-8624-6401fb0fd2f4', 'purchaser_mgmt.history.view', 'purchaser_mgmt', 'history', 'History', 'view', 'Purchaser Management · History · View'),
	('8f5d8c46-04b0-4ef7-abde-8cbd29a83325', 'purchaser_mgmt.history.view_transactions', 'purchaser_mgmt', 'history', 'History', 'view_transactions', 'Purchaser Management · History · view_transactions'),
	('4762da92-81b9-411b-a201-5b80e2fcf258', 'purchaser_mgmt.history.view_own', 'purchaser_mgmt', 'history', 'History', 'view_own', 'Purchaser Management · History · View Own'),
	('3bff2975-fad0-49c6-9810-99a9c4736e5c', 'purchaser_mgmt.history.view_edit', 'purchaser_mgmt', 'history', 'History', 'view_edit', 'Purchaser Management · History · view_edit'),
	('05a11ee8-4332-4000-b482-40d70b4a5cd7', 'purchaser_mgmt.cash.create_own', 'purchaser_mgmt', 'cash', 'Daily Entries · Money Received', 'create_own', 'Purchaser Management · Daily Entries · Money Received · create_own'),
	('9d1e9cca-2a0a-46fd-bb7f-87fd7d0d9fe5', 'purchaser_mgmt.cash.request', 'purchaser_mgmt', 'cash', 'Daily Entries · Money Received', 'request', 'Purchaser Management · Daily Entries · Money Received · request'),
	('633077b1-9195-4a7d-a2ed-3a5716037703', 'purchaser_mgmt.cash.give', 'purchaser_mgmt', 'cash', 'Daily Entries · Money Received', 'give', 'Purchaser Management · Daily Entries · Money Received · give'),
	('7bc02c8f-7b34-4a50-967b-7b1f4b712418', 'purchaser_mgmt.cash.confirm', 'purchaser_mgmt', 'cash', 'Daily Entries · Money Received', 'confirm', 'Purchaser Management · Daily Entries · Money Received · confirm'),
	('177c0504-2652-484c-9c4b-859657c19f07', 'purchaser_mgmt.cash.dispute', 'purchaser_mgmt', 'cash', 'Daily Entries · Money Received', 'dispute', 'Purchaser Management · Daily Entries · Money Received · dispute'),
	('180dcce5-507c-4617-b2d3-43c139e3f2b6', 'purchaser_mgmt.history.view_verification', 'purchaser_mgmt', 'history', 'History', 'view_verification', 'Purchaser Management · History · view_verification'),
	('53dbd86e-6544-48a3-9350-987d245400fc', 'purchaser_mgmt.history.view_closing', 'purchaser_mgmt', 'history', 'History', 'view_closing', 'Purchaser Management · History · view_closing'),
	('f8984bbe-bc4a-4aaa-8ba0-f012cbf33ba9', 'purchaser_mgmt.history.export_pdf', 'purchaser_mgmt', 'history', 'History', 'export_pdf', 'Purchaser Management · History · export_pdf'),
	('008afb05-76b5-4f78-b6bb-74263884e75f', 'purchaser_mgmt.history.export_images', 'purchaser_mgmt', 'history', 'History', 'export_images', 'Purchaser Management · History · export_images'),
	('9307b8b8-00db-4705-a33d-9c98686f82bf', 'purchaser_mgmt.history.share_transaction', 'purchaser_mgmt', 'history', 'History', 'share_transaction', 'Purchaser Management · History · share_transaction'),
	('6dbfa8f5-1d91-4dd5-b4de-578faab4a4a9', 'purchaser_mgmt.history.share_statement', 'purchaser_mgmt', 'history', 'History', 'share_statement', 'Purchaser Management · History · share_statement'),
	('87cec5d4-9ce1-4d30-ab72-50fec5b4df19', 'purchaser_mgmt.history.print', 'purchaser_mgmt', 'history', 'History', 'print', 'Purchaser Management · History · Print'),
	('9d076ed2-7f70-4c6a-9a17-9e53f040e6b9', 'purchaser_mgmt.audit.view', 'purchaser_mgmt', 'audit', 'History · Audit', 'view', 'Purchaser Management · History · Audit · View'),
	('031f11db-7f96-4da2-a368-d973f6efff32', 'purchaser_mgmt.management.view', 'purchaser_mgmt', 'management', 'Management', 'view', 'Purchaser Management · Management · View');
INSERT INTO public.rba_permissions (id, permission_key, module, section, feature, action, description) VALUES
	('260de866-0416-401f-bcfe-8ba343191a94', 'purchaser_mgmt.verification.bulk', 'purchaser_mgmt', 'verification', 'Verification', 'bulk', 'Purchaser Management · Verification · bulk'),
	('0cf58c71-dc2b-4398-9a99-8198ecbc4bb6', 'purchaser_mgmt.verification.reject', 'purchaser_mgmt', 'verification', 'Verification', 'reject', 'Purchaser Management · Verification · Reject'),
	('6748934f-c1a5-44ea-9a7d-36be07d34525', 'purchaser_mgmt.verification.request_correction', 'purchaser_mgmt', 'verification', 'Verification', 'request_correction', 'Purchaser Management · Verification · request_correction'),
	('4092211d-08cf-424d-8453-29bb83e0245b', 'purchaser_mgmt.verification.override', 'purchaser_mgmt', 'verification', 'Verification', 'override', 'Purchaser Management · Verification · override'),
	('96fec551-08cc-47d4-8bdf-d1fb9862c6c7', 'purchaser_mgmt.verification.assigned_only', 'purchaser_mgmt', 'verification', 'Verification', 'assigned_only', 'Purchaser Management · Verification · assigned_only'),
	('0d7114e6-9e57-4f8b-a3fc-c0859bc42ad5', 'shop.view', 'shop', NULL, NULL, 'view', 'Shop Page · View page'),
	('b1d53f15-a65c-45a3-8b49-a11a957c9fd3', 'shop.sale.view_all', 'shop', 'sale', 'Sale', 'view_all', 'Shop Page · Sale · All View'),
	('d572defe-e510-4942-bdb7-f1c636f508c6', 'purchaser_mgmt.history.view_others', 'purchaser_mgmt', 'history', 'History', 'view_others', 'Purchaser Management · History · view_others'),
	('66d5e374-2b68-475e-8600-5d65e210e2fe', 'purchaser_mgmt.assignments.assign_manager', 'purchaser_mgmt', 'assignments', 'Management · Assignments', 'assign_manager', 'Purchaser Management · Management · Assignments · assign_manager'),
	('68eee245-6586-4892-90ed-da3a13ac51e0', 'purchaser_mgmt.assignments.assign_verifier', 'purchaser_mgmt', 'assignments', 'Management · Assignments', 'assign_verifier', 'Purchaser Management · Management · Assignments · assign_verifier'),
	('71948306-b712-4f8d-90a0-972b8a9d4d3c', 'purchaser_mgmt.assignments.create', 'purchaser_mgmt', 'assignments', 'Management · Assignments', 'create', 'Purchaser Management · Management · Assignments · Create'),
	('9ae054d3-ebcf-40ee-8f49-1d98ee9b3c54', 'purchaser_mgmt.assignments.edit', 'purchaser_mgmt', 'assignments', 'Management · Assignments', 'edit', 'Purchaser Management · Management · Assignments · Edit'),
	('9c6b64dd-2270-44f8-a60a-16d5cf10adaf', 'purchaser_mgmt.shop_scope.manage', 'purchaser_mgmt', 'shop_scope', 'Management · Shop Assignments', 'manage', 'Purchaser Management · Management · Shop Assignments · Manage'),
	('c68f34dc-df4b-48ce-b769-8922c896f528', 'purchaser_mgmt.settings.view', 'purchaser_mgmt', 'settings', 'Management · Settings', 'view', 'Purchaser Management · Management · Settings · View'),
	('c1344412-c86f-4acb-ad92-90a134f36be0', 'purchaser_mgmt.settings.manage', 'purchaser_mgmt', 'settings', 'Management · Settings', 'manage', 'Purchaser Management · Management · Settings · Manage'),
	('5e0c0712-d774-46a8-a35a-6f9be14d34cd', 'purchaser_mgmt.profile.view_own', 'purchaser_mgmt', 'profile', 'Management · Own Profile', 'view_own', 'Purchaser Management · Management · Own Profile · View Own'),
	('9063c7ae-a0a9-4cfa-9f23-2baed234f00b', 'purchaser_mgmt.purchasers.view_assigned_purchasers', 'purchaser_mgmt', 'purchasers', 'Management · Purchasers', 'view_assigned_purchasers', 'Purchaser Management · Management · Purchasers · View Assigned Purchasers'),
	('41341dd6-3c90-44bf-a89e-091d8503a61d', 'purchaser_mgmt.purchasers.view_all_purchasers', 'purchaser_mgmt', 'purchasers', 'Management · Purchasers', 'view_all_purchasers', 'Purchaser Management · Management · Purchasers · View All Authorized Purchasers'),
	('c27f5938-94e0-43a6-a495-020840feb67b', 'purchaser_mgmt.ledger.view_all', 'purchaser_mgmt', 'ledger', 'Management · Ledgers', 'view_all', 'Purchaser Management · Management · Ledgers · All View'),
	('437cc7af-df7a-4430-bb65-269fd2441fcd', 'ai_insights.view', 'ai_insights', NULL, NULL, 'view', 'Ask AI · View page'),
	('89a6fc8d-17cb-46af-8d97-0e45ba0576d1', 'settings.view', 'settings', NULL, NULL, 'view', 'Settings · View page'),
	('9cd3388d-b4d1-4131-8b28-ccd3f7695756', 'important_papers.view', 'important_papers', NULL, NULL, 'view', 'Important Papers · View page'),
	('fb456cf6-5829-4656-91ab-3def10944cf6', 'daily_closing.create', 'daily_closing', NULL, 'Closings', 'create', 'Daily Closing · Closings · Create'),
	('6fdb8040-e79e-41e1-abe2-26b9aaa8699c', 'purchaser_mgmt.verification.view_assigned_shops', 'purchaser_mgmt', 'verification', 'Verification', 'view_assigned_shops', 'Purchaser Management · Verification · view_assigned_shops'),
	('f8f0b0b9-a0d8-4e0c-a1ff-bdd4dc932b69', 'purchaser_mgmt.verification.upload_evidence', 'purchaser_mgmt', 'verification', 'Verification', 'upload_evidence', 'Purchaser Management · Verification · upload_evidence'),
	('17352738-e3f8-49d6-96e1-f8476d26647e', 'purchaser_mgmt.verification.final_verify', 'purchaser_mgmt', 'verification', 'Verification', 'final_verify', 'Purchaser Management · Verification · final_verify'),
	('ca259534-88d4-4626-a89c-71b6938d81c1', 'purchaser_mgmt.verification.view_image', 'purchaser_mgmt', 'verification', 'Verification', 'view_image', 'Purchaser Management · Verification · view_image'),
	('b23f553a-9242-4c76-b9bb-cef1c89d2d6c', 'purchaser_mgmt.verification.reopen_final', 'purchaser_mgmt', 'verification', 'Verification', 'reopen_final', 'Purchaser Management · Verification · reopen_final'),
	('56061930-31b9-4213-8ef8-7eb760ccaa52', 'purchaser_mgmt.verification.manage_verifiers', 'purchaser_mgmt', 'verification', 'Verification', 'manage_verifiers', 'Purchaser Management · Verification · manage_verifiers'),
	('5b5ac498-1016-4f6d-a9a4-090f064ed367', 'purchaser_mgmt.companies.view', 'purchaser_mgmt', 'companies', 'Management · Companies', 'view', 'Purchaser Management · Management · Companies · View'),
	('5e67e7c4-f7be-4923-b045-a86ede23ebff', 'purchaser_mgmt.companies.create', 'purchaser_mgmt', 'companies', 'Management · Companies', 'create', 'Purchaser Management · Management · Companies · Create'),
	('a9638808-1b14-41e8-9ebe-64b67bd00243', 'purchaser_mgmt.companies.edit', 'purchaser_mgmt', 'companies', 'Management · Companies', 'edit', 'Purchaser Management · Management · Companies · Edit'),
	('9e40df32-e044-44d6-8ac9-93a59453c90b', 'purchaser_mgmt.companies.status', 'purchaser_mgmt', 'companies', 'Management · Companies', 'status', 'Purchaser Management · Management · Companies · Activate / Deactivate'),
	('8a155f83-f635-4177-bf98-46e1c62a7e0c', 'purchaser_mgmt.assignments.view', 'purchaser_mgmt', 'assignments', 'Management · Assignments', 'view', 'Purchaser Management · Management · Assignments · View'),
	('3a424c07-f6f5-4728-82eb-e5b0a66473d8', 'purchaser_mgmt.assignments.assign_purchaser', 'purchaser_mgmt', 'assignments', 'Management · Assignments', 'assign_purchaser', 'Purchaser Management · Management · Assignments · assign_purchaser'),
	('2110f504-bde9-46bf-a6a8-b83ed541a0d0', 'purchaser_mgmt.assignments.deactivate', 'purchaser_mgmt', 'assignments', 'Management · Assignments', 'deactivate', 'Purchaser Management · Management · Assignments · Deactivate'),
	('bb350a3e-4b67-46f9-a692-0050fb0c68ec', 'purchaser_mgmt.shop_scope.view', 'purchaser_mgmt', 'shop_scope', 'Management · Shop Assignments', 'view', 'Purchaser Management · Management · Shop Assignments · View');
