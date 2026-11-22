-- Removes the Salesman module (tables, functions, permission rows). Run once on a database built from 01-12.
DROP POLICY "Authenticated read notification attachments" ON storage.objects;
CREATE POLICY "Authenticated read notification attachments" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'notification-attachments' AND auth.uid() IS NOT NULL AND (owner_id = auth.uid()::text OR rba_can_manage()));
DROP POLICY "fifo snapshots read" ON public.sale_line_costs;
CREATE POLICY "fifo snapshots read" ON public.sale_line_costs FOR SELECT TO authenticated
USING (can_view_cost() AND (
  ((sale_table = 'shop_sales') AND selected_module_read('store-admin', ARRAY['wholesale.reports.view_cost','wholesale.products.view_cost'])
     AND EXISTS (SELECT 1 FROM shop_sales s WHERE s.id = sale_line_costs.sale_id AND rba_read_ok('wholesale.sale', s.created_by)))
  OR selected_module_read('reports', ARRAY['reports.view'])));
-- selected_attachment_parent_read(): the two salesman_* EXISTS lines were removed (see live function).
DROP FUNCTION public.archive_all_previous_day() CASCADE;
DROP FUNCTION public.archive_salesman_day(uuid,date) CASCADE;
DROP FUNCTION public.cleanup_salesman_daily_routes(uuid,integer) CASCADE;
DROP FUNCTION public.accept_stock_transfer(uuid) CASCADE;
DROP FUNCTION public.cancel_stock_transfer(uuid) CASCADE;
DROP FUNCTION public.reject_stock_transfer(uuid,text) CASCADE;
DROP FUNCTION public.send_stock_transfer(uuid) CASCADE;
DROP FUNCTION public.next_stock_transfer_no() CASCADE;
DROP FUNCTION public.next_salesman_invoice_number(uuid) CASCADE;
DROP FUNCTION public.set_salesman_invoice_number() CASCADE;
DROP FUNCTION public.apply_personal_sale_stock() CASCADE;
DROP FUNCTION public.apply_salesman_sale_stock() CASCADE;
DROP FUNCTION public.fifo_salesman_sales_trg() CASCADE;
DROP FUNCTION public.fifo_salesman_stock_return_trg() CASCADE;
DROP FUNCTION public.fifo_stock_transfer_trg() CASCADE;
DROP FUNCTION public.spp_seed_opening_stock() CASCADE;
DROP VIEW IF EXISTS public.salesman_personal_stock_view;
DROP TABLE public.salesman_cash_deposits, public.salesman_customer_assignments, public.salesman_daily_routes, public.salesman_expense_categories, public.salesman_expenses, public.salesman_gallery_permissions, public.salesman_gallery_photos, public.salesman_location_status, public.salesman_locations, public.salesman_notifications, public.salesman_payments, public.salesman_personal_products, public.salesman_personal_sale_lines, public.salesman_personal_stock_movements, public.salesman_sale_drafts, public.salesman_sale_items, public.salesman_sales, public.salesman_settings_audit, public.salesman_stock, public.salesman_stock_movements, public.salesman_stock_requests, public.salesman_stock_returns, public.salesman_targets, public.shop_visit_v2_records, public.shop_visits, public.notification_templates, public.stock_transfer_audit, public.stock_transfer_items, public.stock_transfers;
DELETE FROM public.rba_role_permissions WHERE permission_key ~ '^salesman';
DELETE FROM public.rba_user_permissions WHERE permission_key ~ '^salesman';
DELETE FROM public.rba_permissions WHERE permission_key ~ '^salesman' OR module in ('salesman','salesman_management');
DELETE FROM public.user_page_access WHERE page_key in ('salesman','salesman-management');
DELETE FROM public.gs_sync_sources WHERE table_name ~ '^(salesman_|shop_visit|stock_transfer|notification_templates)';
