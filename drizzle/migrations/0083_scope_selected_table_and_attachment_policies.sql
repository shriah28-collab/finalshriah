-- Read-only adapter for existing page grants and legacy page defaults; dynamic roles remain authoritative.
CREATE FUNCTION public.selected_module_read(_page text, _keys text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT auth.uid() IS NOT NULL AND (
 public.rba_can_manage() OR CASE WHEN public.rba_controlled(auth.uid()) THEN EXISTS(SELECT 1 FROM unnest(_keys) k WHERE public.rba_has(auth.uid(),k)) ELSE
 public.has_role(auth.uid(),'manager') OR EXISTS(SELECT 1 FROM public.user_page_access p WHERE p.user_id=auth.uid() AND p.page_key=_page) OR EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=auth.uid() AND (
 (_page IN ('summary','reports') AND u.role IN ('staff','accountant')) OR
 (_page='daily-closing' AND u.role='accountant') OR
 (_page='store-admin' AND u.role IN ('deliveryman','sales_delivery')) OR
 (_page='shop' AND u.role IN ('cashier','staff')) OR
 (_page='salesman' AND u.role='salesman')
 )) END
); $$;
REVOKE ALL ON FUNCTION public.selected_module_read(text,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.selected_module_read(text,text[]) TO authenticated;
COMMENT ON FUNCTION public.selected_module_read(text,text[]) IS 'Caller-only read adapter over existing dynamic permissions and legacy page grants/defaults; creates no permission assignments.';

ALTER POLICY "auth read stock checks" ON public.wholesale_stock_checks USING (public.selected_module_read('store-admin',ARRAY['wholesale.products.view','wholesale.reports.view']));
ALTER POLICY "auth mark stock checks" ON public.wholesale_stock_checks WITH CHECK (checked_by=auth.uid() AND public.selected_module_read('store-admin',ARRAY['wholesale.products.edit']));
ALTER POLICY "auth update stock checks" ON public.wholesale_stock_checks USING ((checked_by=auth.uid() OR public.rba_can_manage() OR public.has_role(auth.uid(),'manager')) AND public.selected_module_read('store-admin',ARRAY['wholesale.products.edit'])) WITH CHECK (checked_by=auth.uid() AND public.selected_module_read('store-admin',ARRAY['wholesale.products.edit']));
ALTER POLICY "auth delete stock checks" ON public.wholesale_stock_checks USING ((checked_by=auth.uid() OR public.rba_can_manage() OR public.has_role(auth.uid(),'manager')) AND public.selected_module_read('store-admin',ARRAY['wholesale.products.edit']));
ALTER POLICY "opening_stock_history read" ON public.pos_opening_stock_history USING (public.selected_module_read('store-admin',ARRAY['wholesale.products.view','wholesale.reports.view']));
ALTER POLICY "website_purchases read" ON public.website_purchases USING (public.selected_module_read('store-admin',ARRAY['wholesale.purchase.view']) AND public.rba_read_ok('wholesale.purchase',created_by));
ALTER POLICY "pos_sale_edits read" ON public.pos_sale_edits USING (public.selected_module_read('store-admin',ARRAY['wholesale.sale.view']) AND EXISTS(SELECT 1 FROM public.shop_sales s WHERE s.id=pos_sale_edits.sale_id AND public.rba_read_ok('wholesale.sale',s.created_by)));
ALTER POLICY "Authenticated can view closings" ON public.monthly_closings USING (public.selected_module_read('reports',ARRAY['reports.view']));
ALTER POLICY "pm ledger modes read" ON public.purchaser_shop_ledger_modes USING (false);
COMMENT ON POLICY "pm ledger modes read" ON public.purchaser_shop_ledger_modes IS 'Retired module: no application access; retain historical rows until verified recovery.';
ALTER POLICY "auth read wh" ON public.warehouse_items USING (public.can_view_cost() AND public.selected_module_read('reports',ARRAY['reports.view']));
ALTER POLICY "sri read" ON public.sales_return_items USING (EXISTS(SELECT 1 FROM public.sales_returns r WHERE r.id=sales_return_items.return_id));
ALTER POLICY "rba read perms" ON public.rba_permissions USING (public.rba_can_manage());
ALTER POLICY "website_sales read" ON public.website_sales USING (public.selected_module_read('store-admin',ARRAY['wholesale.sale.view']) AND public.rba_read_ok('wholesale.sale',created_by));
ALTER POLICY "monthly_snapshots read auth" ON public.monthly_snapshots USING (public.selected_module_read('reports',ARRAY['reports.view']));
ALTER POLICY "opening_edits read auth" ON public.pos_customer_opening_edits USING (EXISTS(SELECT 1 FROM public.pos_customers c WHERE c.id=pos_customer_opening_edits.customer_id));
ALTER POLICY "fifo movements read" ON public.inventory_movements USING (public.can_view_cost() AND ((owner_type='salesman' AND owner_id=auth.uid() AND public.selected_module_read('salesman',ARRAY['salesman.view'])) OR public.selected_module_read('store-admin',ARRAY['wholesale.products.view_cost','wholesale.reports.view_cost']) OR public.selected_module_read('reports',ARRAY['reports.view'])));
ALTER POLICY "vault doc update" ON public.vault_documents WITH CHECK (public.vault_row_visible(is_sensitive,created_by,allowed_users,allowed_roles) AND (public.vault_can('edit_documents') OR public.vault_can('delete_documents')) AND (public.vault_rba_doc_ok('important_papers.documents.edit',shop_id,created_by,true) OR public.vault_rba_doc_ok('important_papers.documents.delete',shop_id,created_by,true) OR public.vault_rba_doc_ok('important_papers.attachment.replace',shop_id,created_by) OR public.vault_rba_doc_ok('important_papers.attachment.upload',shop_id,created_by)));
ALTER POLICY "Authenticated insert audit" ON public.stock_transfer_audit WITH CHECK (actor=auth.uid() AND EXISTS(SELECT 1 FROM public.stock_transfers t WHERE t.id=stock_transfer_audit.transfer_id AND (t.salesman_id=auth.uid() OR public.rba_can_manage() OR public.selected_module_read('salesman-management',ARRAY['salesman_management.stock.create','salesman_management.stock.edit']))));
ALTER POLICY "ze read" ON public.zatca_events USING (public.rba_can_manage() OR EXISTS(SELECT 1 FROM public.zatca_invoices i WHERE i.id=zatca_events.invoice_id));
ALTER POLICY "auth read opening balances" ON public.company_opening_balances USING (public.selected_module_read('company-transactions',ARRAY['company_transactions.view']) OR public.selected_module_read('reports',ARRAY['reports.view']));
ALTER POLICY "pos_customers staff read" ON public.pos_customers USING (public.rba_can_manage() OR (public.user_has_any_shop(auth.uid()) AND (public.selected_module_read('store-admin',ARRAY['wholesale.customers.view']) OR public.selected_module_read('shop',ARRAY['shop.view']))));
ALTER POLICY "Authenticated can view overview entries" ON public.overview_entries USING (created_by=auth.uid() OR public.selected_module_read('summary',ARRAY['summary.view']));
ALTER POLICY "website_customers read" ON public.website_customers USING (public.rba_can_manage() OR (public.user_has_any_shop(auth.uid()) AND public.selected_module_read('store-admin',ARRAY['wholesale.customers.view'])));
ALTER POLICY "website_activity_logs read" ON public.website_activity_logs USING (created_by=auth.uid() OR public.selected_module_read('store-admin',ARRAY['wholesale.website.view']));
ALTER POLICY "cfpa select all auth" ON public.cf_purchase_attachments USING (false);
COMMENT ON POLICY "cfpa select all auth" ON public.cf_purchase_attachments IS 'Retired Finance Workflow attachments remain quarantined; no application reads.';
ALTER POLICY "zsp read" ON public.zatca_seller_profile USING (public.can_manage_invoice_settings(auth.uid()) OR (public.rba_controlled(auth.uid()) AND (public.rba_has(auth.uid(),'wholesale.invoice.print') OR public.rba_has(auth.uid(),'wholesale.invoice.share') OR public.rba_has(auth.uid(),'wholesale.sale.print') OR public.rba_has(auth.uid(),'wholesale.sale.share'))) OR (NOT public.rba_controlled(auth.uid()) AND (public.has_role(auth.uid(),'manager') OR EXISTS(SELECT 1 FROM public.user_page_access p WHERE p.user_id=auth.uid() AND p.page_key IN ('store-admin','zatca','purchase-tax')))));
ALTER POLICY "snapshots_select_auth" ON public.cash_in_hand_snapshots USING (created_by=auth.uid() OR public.selected_module_read('summary',ARRAY['summary.view']));
ALTER POLICY "fifo snapshots read" ON public.sale_line_costs USING (public.can_view_cost() AND ((sale_table='shop_sales' AND public.selected_module_read('store-admin',ARRAY['wholesale.reports.view_cost','wholesale.products.view_cost']) AND EXISTS(SELECT 1 FROM public.shop_sales s WHERE s.id=sale_line_costs.sale_id AND public.rba_read_ok('wholesale.sale',s.created_by))) OR (sale_table='salesman_sales' AND EXISTS(SELECT 1 FROM public.salesman_sales s WHERE s.id=sale_line_costs.sale_id)) OR public.selected_module_read('reports',ARRAY['reports.view'])));
ALTER POLICY "cf_locks_select" ON public.cash_flow_day_locks USING (false);
COMMENT ON POLICY "cf_locks_select" ON public.cash_flow_day_locks IS 'Retired Finance Workflow: no blanket application reads; existing administrator management policy retained.';
ALTER POLICY "sr read" ON public.sales_returns USING (public.selected_module_read('store-admin',ARRAY['wholesale.sale_return.view']) AND EXISTS(SELECT 1 FROM public.shop_sales s WHERE s.id=sales_returns.sale_id AND public.rba_read_ok('wholesale.sale',s.created_by)));
ALTER POLICY "vault txn update" ON public.vault_transactions WITH CHECK (public.vault_can('edit_transactions') AND (document_id IS NULL OR public.vault_doc_visible(document_id)) AND public.vault_rba_doc_ok('important_papers.transactions_edit',shop_id,created_by));
ALTER POLICY "auth read daily_closings" ON public.daily_closings USING (created_by=auth.uid() OR public.selected_module_read('daily-closing',ARRAY['daily_closing.view']));
ALTER POLICY "auth read settings" ON public.app_settings USING (auth.uid() IS NOT NULL AND (EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=auth.uid()) OR EXISTS(SELECT 1 FROM public.rba_user_roles u WHERE u.user_id=auth.uid() AND u.status='active')));
COMMENT ON POLICY "auth read settings" ON public.app_settings IS 'Shared presentation and module preferences require an assigned application account; no roleless signed-in customer access.';

-- Private files inherit the linked record's existing row protection, or belong to the caller.
CREATE FUNCTION public.selected_attachment_matches(_url text,_bucket text,_name text) RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=public AS $$
SELECT _url=_name OR split_part(split_part(_url,'/object/public/'||_bucket||'/',2),'?',1)=_name OR split_part(split_part(_url,'/object/sign/'||_bucket||'/',2),'?',1)=_name;
$$;
REVOKE ALL ON FUNCTION public.selected_attachment_matches(text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.selected_attachment_matches(text,text,text) TO authenticated;
CREATE FUNCTION public.selected_attachment_parent_read(_name text) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
SELECT auth.uid() IS NOT NULL AND (
 EXISTS(SELECT 1 FROM public.shop_entries e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name) AND public.user_can_access_shop(auth.uid(),e.shop_id)) OR
 EXISTS(SELECT 1 FROM public.employees e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.employee_entries e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.employee_expenses e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.overview_entries e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.ai_scans e WHERE public.selected_attachment_matches(e.file_url,'attachments',_name) AND e.created_by=auth.uid()) OR
 EXISTS(SELECT 1 FROM public.salesman_expenses e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.salesman_cash_deposits e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.shop_purchases e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name) AND public.selected_module_read('store-admin',ARRAY['wholesale.purchase.view']) AND public.rba_read_ok('wholesale.purchase',e.created_by)) OR
 EXISTS(SELECT 1 FROM public.website_purchases e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name))
); $$;
REVOKE ALL ON FUNCTION public.selected_attachment_parent_read(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.selected_attachment_parent_read(text) TO authenticated;
ALTER POLICY "auth read attachments" ON storage.objects USING (bucket_id='attachments' AND auth.uid() IS NOT NULL AND (owner_id=auth.uid()::text OR public.rba_can_manage() OR public.selected_attachment_parent_read(name)));
ALTER POLICY "Authenticated read notification attachments" ON storage.objects USING (bucket_id='notification-attachments' AND auth.uid() IS NOT NULL AND (owner_id=auth.uid()::text OR public.rba_can_manage() OR EXISTS(SELECT 1 FROM public.salesman_notifications n WHERE n.user_id=auth.uid() AND public.selected_attachment_matches(n.attachment_url,'notification-attachments',name))));
