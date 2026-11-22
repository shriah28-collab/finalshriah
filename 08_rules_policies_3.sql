SET check_function_bodies = false;
SET client_min_messages = warning;
SELECT pg_catalog.set_config('search_path', '', false);

CREATE POLICY "shop_ad_popup public read" ON public.shop_ad_popup FOR SELECT TO authenticated, anon USING (true);

ALTER TABLE public.shop_ads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop_ads admin all" ON public.shop_ads TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "shop_ads public read" ON public.shop_ads FOR SELECT TO authenticated, anon USING (((is_active = true) AND ((start_date IS NULL) OR (start_date <= now())) AND ((end_date IS NULL) OR (end_date >= now()))));

ALTER TABLE public.shop_banners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop_banners admin all" ON public.shop_banners TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "shop_banners public read" ON public.shop_banners FOR SELECT TO authenticated, anon USING ((is_active = true));

ALTER TABLE public.shop_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop_categories admin all" ON public.shop_categories TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "shop_categories public read" ON public.shop_categories FOR SELECT TO authenticated, anon USING ((is_active = true));

ALTER TABLE public.shop_entries ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.shop_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop_notifications admin all" ON public.shop_notifications TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "shop_notifications public read" ON public.shop_notifications FOR SELECT TO authenticated, anon USING (((is_active = true) AND ((expires_at IS NULL) OR (expires_at > now()))));

ALTER TABLE public.shop_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop_orders admin delete" ON public.shop_orders FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "shop_orders admin insert" ON public.shop_orders FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "shop_orders admin read" ON public.shop_orders FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'staff'::public.app_role)));

CREATE POLICY "shop_orders admin update" ON public.shop_orders FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "shop_orders public insert" ON public.shop_orders FOR INSERT TO anon WITH CHECK (public.is_valid_public_shop_order(customer_name, customer_mobile, customer_address, items, total, status, notes, admin_notes, is_deleted));

ALTER TABLE public.shop_popup_ads ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.shop_products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop_products admin all" ON public.shop_products TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "shop_products anon public read" ON public.shop_products FOR SELECT TO anon USING (((is_visible = true) AND (COALESCE(is_deleted, false) = false)));

CREATE POLICY "shop_products auth read" ON public.shop_products FOR SELECT TO authenticated USING (public.can_view_cost());

ALTER TABLE public.shop_purchases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop_purchases admin all" ON public.shop_purchases TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "shop_purchases sales_delivery insert" ON public.shop_purchases FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'sales_delivery'::public.app_role));

CREATE POLICY "shop_purchases sales_delivery select" ON public.shop_purchases FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'sales_delivery'::public.app_role));

CREATE POLICY "shop_purchases sales_delivery update" ON public.shop_purchases FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'sales_delivery'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'sales_delivery'::public.app_role));

CREATE POLICY "shop_purchases staff read" ON public.shop_purchases FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'staff'::public.app_role) OR public.has_role(auth.uid(), 'accountant'::public.app_role)));

ALTER TABLE public.shop_sales ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop_sales admin all" ON public.shop_sales TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "shop_sales sales_delivery insert" ON public.shop_sales FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'sales_delivery'::public.app_role));

CREATE POLICY "shop_sales sales_delivery select" ON public.shop_sales FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'sales_delivery'::public.app_role));

CREATE POLICY "shop_sales sales_delivery update" ON public.shop_sales FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'sales_delivery'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'sales_delivery'::public.app_role));

CREATE POLICY "shop_sales staff read" ON public.shop_sales FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'staff'::public.app_role) OR public.has_role(auth.uid(), 'accountant'::public.app_role)));

ALTER TABLE public.shop_visit_v2_records ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.shop_visits ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sm drafts owner" ON public.salesman_sale_drafts TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "sm items visible" ON public.salesman_sale_items FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "sm items writable" ON public.salesman_sale_items TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "sm payments visible" ON public.salesman_payments FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "sm payments writable" ON public.salesman_payments TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY snapshots_delete_admin ON public.cash_in_hand_snapshots FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY snapshots_insert_own ON public.cash_in_hand_snapshots FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY snapshots_select_auth ON public.cash_in_hand_snapshots FOR SELECT TO authenticated USING (((created_by = auth.uid()) OR public.selected_module_read('summary'::text, ARRAY['summary.view'::text])));

CREATE POLICY spp_admin_read ON public.salesman_personal_products FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY spp_admin_write ON public.salesman_personal_products TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY spp_owner_all ON public.salesman_personal_products TO authenticated USING ((salesman_id = auth.uid())) WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY spsl_admin_read ON public.salesman_personal_sale_lines FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY spsl_owner_all ON public.salesman_personal_sale_lines TO authenticated USING ((salesman_id = auth.uid())) WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY spsm_admin_read ON public.salesman_personal_stock_movements FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY spsm_owner_all ON public.salesman_personal_stock_movements TO authenticated USING ((salesman_id = auth.uid())) WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY "sr insert admin" ON public.sales_returns FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "sr read" ON public.sales_returns FOR SELECT TO authenticated USING ((public.selected_module_read('store-admin'::text, ARRAY['wholesale.sale_return.view'::text]) AND (EXISTS ( SELECT 1
   FROM public.shop_sales s
  WHERE ((s.id = sales_returns.sale_id) AND public.rba_read_ok('wholesale.sale'::text, s.created_by))))));

CREATE POLICY "sri insert admin" ON public.sales_return_items FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "sri read" ON public.sales_return_items FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.sales_returns r
  WHERE (r.id = sales_return_items.return_id))));

ALTER TABLE public.stock_count_adjustments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stock_count_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stock_count_sessions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stock_transfer_audit ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stock_transfer_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.sub_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sv2 admin manage" ON public.shop_visit_v2_records TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "sv2 admin select all" ON public.shop_visit_v2_records FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "sv2 salesman insert own" ON public.shop_visit_v2_records FOR INSERT TO authenticated WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY "sv2 salesman select own" ON public.shop_visit_v2_records FOR SELECT TO authenticated USING ((salesman_id = auth.uid()));

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "upa admin manage" ON public.user_page_access TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "upa self or admin read" ON public.user_page_access FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "update wh expenses" ON public.wholesale_expenses FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

ALTER TABLE public.user_page_access ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_shop_access ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vault act read" ON public.vault_actions FOR SELECT TO authenticated USING (public.vault_doc_visible(document_id));

CREATE POLICY "vault act write" ON public.vault_actions TO authenticated USING ((public.vault_doc_visible(document_id) AND public.vault_can('edit_documents'::text))) WITH CHECK ((public.vault_doc_visible(document_id) AND public.vault_can('edit_documents'::text)));

CREATE POLICY "vault cat read" ON public.vault_categories FOR SELECT TO authenticated USING (public.vault_can('view'::text));

CREATE POLICY "vault cat write" ON public.vault_categories TO authenticated USING (public.vault_can('manage_categories'::text)) WITH CHECK (public.vault_can('manage_categories'::text));

CREATE POLICY "vault doc delete" ON public.vault_documents FOR DELETE TO authenticated USING (public.vault_is_admin());

CREATE POLICY "vault doc insert" ON public.vault_documents FOR INSERT TO authenticated WITH CHECK (public.vault_can('add_documents'::text));

CREATE POLICY "vault doc read" ON public.vault_documents FOR SELECT TO authenticated USING (public.vault_row_visible(is_sensitive, created_by, allowed_users, allowed_roles));

CREATE POLICY "vault doc update" ON public.vault_documents FOR UPDATE TO authenticated USING ((public.vault_row_visible(is_sensitive, created_by, allowed_users, allowed_roles) AND (public.vault_can('edit_documents'::text) OR public.vault_can('delete_documents'::text)))) WITH CHECK ((public.vault_row_visible(is_sensitive, created_by, allowed_users, allowed_roles) AND (public.vault_can('edit_documents'::text) OR public.vault_can('delete_documents'::text)) AND (public.vault_rba_doc_ok('important_papers.documents.edit'::text, shop_id, created_by, true) OR public.vault_rba_doc_ok('important_papers.documents.delete'::text, shop_id, created_by, true) OR public.vault_rba_doc_ok('important_papers.attachment.replace'::text, shop_id, created_by) OR public.vault_rba_doc_ok('important_papers.attachment.upload'::text, shop_id, created_by))));

CREATE POLICY "vault fav own" ON public.vault_favorites TO authenticated USING ((user_id = auth.uid())) WITH CHECK (((user_id = auth.uid()) AND public.vault_doc_visible(document_id)));

CREATE POLICY "vault folder read" ON public.vault_folders FOR SELECT TO authenticated USING (public.vault_can('view'::text));

CREATE POLICY "vault folder write" ON public.vault_folders TO authenticated USING (public.vault_can('manage_folders'::text)) WITH CHECK (public.vault_can('manage_folders'::text));

CREATE POLICY "vault txn delete" ON public.vault_transactions FOR DELETE TO authenticated USING (public.vault_is_admin());

CREATE POLICY "vault txn insert" ON public.vault_transactions FOR INSERT TO authenticated WITH CHECK (public.vault_can('add_transactions'::text));

CREATE POLICY "vault txn read" ON public.vault_transactions FOR SELECT TO authenticated USING ((public.vault_can('view_transactions'::text) AND ((document_id IS NULL) OR public.vault_doc_visible(document_id))));

CREATE POLICY "vault txn update" ON public.vault_transactions FOR UPDATE TO authenticated USING (public.vault_can('edit_transactions'::text)) WITH CHECK ((public.vault_can('edit_transactions'::text) AND ((document_id IS NULL) OR public.vault_doc_visible(document_id)) AND public.vault_rba_doc_ok('important_papers.transactions_edit'::text, shop_id, created_by)));

CREATE POLICY "vault ver insert" ON public.vault_document_versions FOR INSERT TO authenticated WITH CHECK ((public.vault_doc_visible(document_id) AND (public.vault_can('add_documents'::text) OR public.vault_can('edit_documents'::text))));

CREATE POLICY "vault ver read" ON public.vault_document_versions FOR SELECT TO authenticated USING (public.vault_doc_visible(document_id));

CREATE POLICY "vault ver update" ON public.vault_document_versions FOR UPDATE TO authenticated USING ((public.vault_doc_visible(document_id) AND public.vault_can('edit_documents'::text)));

ALTER TABLE public.vault_actions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.vault_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.vault_document_versions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.vault_documents ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.vault_favorites ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.vault_folders ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.vault_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wallet read own or admin" ON public.employee_wallets FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR (EXISTS ( SELECT 1
   FROM public.employees e
  WHERE ((e.id = employee_wallets.employee_id) AND (e.user_id = auth.uid()))))));

ALTER TABLE public.warehouse_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.warehouse_ledger ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.warehouse_stock_adjustments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.website_activity_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "website_activity_logs insert" ON public.website_activity_logs FOR INSERT TO authenticated WITH CHECK ((created_by = auth.uid()));

CREATE POLICY "website_activity_logs read" ON public.website_activity_logs FOR SELECT TO authenticated USING (((created_by = auth.uid()) OR public.selected_module_read('store-admin'::text, ARRAY['wholesale.website.view'::text])));

ALTER TABLE public.website_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "website_categories admin all" ON public.website_categories TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "website_categories read" ON public.website_categories FOR SELECT TO authenticated USING (true);

ALTER TABLE public.website_customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "website_customers admin all" ON public.website_customers TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "website_customers read" ON public.website_customers FOR SELECT TO authenticated USING ((public.rba_can_manage() OR (public.user_has_any_shop(auth.uid()) AND public.selected_module_read('store-admin'::text, ARRAY['wholesale.customers.view'::text]))));

ALTER TABLE public.website_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "website_orders admin all" ON public.website_orders TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "website_orders read" ON public.website_orders FOR SELECT TO authenticated USING ((public.user_has_any_shop(auth.uid()) OR public.rba_can_manage() OR public.has_role(auth.uid(), 'admin'::public.app_role)));

ALTER TABLE public.website_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "website_payments admin all" ON public.website_payments TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "website_payments read" ON public.website_payments FOR SELECT TO authenticated USING ((public.rba_can_manage() OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.user_has_any_shop(auth.uid())));

ALTER TABLE public.website_products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "website_products admin all" ON public.website_products TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "website_products read" ON public.website_products FOR SELECT TO authenticated USING (true);

ALTER TABLE public.website_purchases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "website_purchases admin all" ON public.website_purchases TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "website_purchases read" ON public.website_purchases FOR SELECT TO authenticated USING ((public.selected_module_read('store-admin'::text, ARRAY['wholesale.purchase.view'::text]) AND public.rba_read_ok('wholesale.purchase'::text, created_by)));

ALTER TABLE public.website_sales ENABLE ROW LEVEL SECURITY;

CREATE POLICY "website_sales admin all" ON public.website_sales TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "website_sales read" ON public.website_sales FOR SELECT TO authenticated USING ((public.selected_module_read('store-admin'::text, ARRAY['wholesale.sale.view'::text]) AND public.rba_read_ok('wholesale.sale'::text, created_by)));

ALTER TABLE public.website_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.wholesale_expense_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.wholesale_expenses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.wholesale_stock_checks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.zatca_egs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.zatca_egs_secrets ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.zatca_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.zatca_invoices ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.zatca_seller_profile ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ze insert" ON public.zatca_events FOR INSERT TO authenticated WITH CHECK ((created_by = auth.uid()));

CREATE POLICY "ze read" ON public.zatca_events FOR SELECT TO authenticated USING ((public.rba_can_manage() OR (EXISTS ( SELECT 1
   FROM public.zatca_invoices i
  WHERE (i.id = zatca_events.invoice_id)))));

CREATE POLICY "zi insert" ON public.zatca_invoices FOR INSERT TO authenticated WITH CHECK ((created_by = auth.uid()));

CREATE POLICY "zi read" ON public.zatca_invoices FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR (EXISTS ( SELECT 1
   FROM public.shop_sales s
  WHERE (s.id = zatca_invoices.sale_id)))));

COMMENT ON POLICY "zi read" ON public.zatca_invoices IS 'Authorized staff inherit access through their existing source-sale RLS; unlinked historical documents require administrator access.';

CREATE POLICY "zsp manage write" ON public.zatca_seller_profile FOR UPDATE TO authenticated USING (public.can_manage_invoice_settings(auth.uid())) WITH CHECK (public.can_manage_invoice_settings(auth.uid()));

CREATE POLICY "zsp read" ON public.zatca_seller_profile FOR SELECT TO authenticated USING ((public.can_manage_invoice_settings(auth.uid()) OR (public.rba_controlled(auth.uid()) AND (public.rba_has(auth.uid(), 'wholesale.invoice.print'::text) OR public.rba_has(auth.uid(), 'wholesale.invoice.share'::text) OR public.rba_has(auth.uid(), 'wholesale.sale.print'::text) OR public.rba_has(auth.uid(), 'wholesale.sale.share'::text))) OR ((NOT public.rba_controlled(auth.uid())) AND (public.has_role(auth.uid(), 'manager'::public.app_role) OR (EXISTS ( SELECT 1
   FROM public.user_page_access p
  WHERE ((p.user_id = auth.uid()) AND (p.page_key = ANY (ARRAY['store-admin'::text, 'zatca'::text, 'purchase-tax'::text])))))))));
