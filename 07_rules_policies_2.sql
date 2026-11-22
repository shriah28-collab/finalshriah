SET check_function_bodies = false;
SET client_min_messages = warning;
SELECT pg_catalog.set_config('search_path', '', false);

CREATE TRIGGER trg_sd_perm_employee_expenses BEFORE INSERT OR UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();

CREATE TRIGGER trg_sd_perm_pos_customers BEFORE INSERT OR UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();

CREATE TRIGGER trg_sd_perm_pos_payments BEFORE INSERT ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();

CREATE TRIGGER trg_sd_perm_sales_returns BEFORE INSERT ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();

CREATE TRIGGER trg_sd_perm_shop_sales BEFORE INSERT OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();

CREATE TRIGGER trg_sdr_updated BEFORE UPDATE ON public.salesman_daily_routes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_set_salesman_invoice_number BEFORE INSERT ON public.salesman_sales FOR EACH ROW EXECUTE FUNCTION public.set_salesman_invoice_number();

CREATE TRIGGER trg_shop_banners_updated BEFORE UPDATE ON public.shop_banners FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_shop_purchases_sync_supplier AFTER INSERT OR UPDATE OF supplier_name, supplier_mobile ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.shop_purchases_sync_supplier();

CREATE TRIGGER trg_sm_drafts_updated BEFORE UPDATE ON public.salesman_sale_drafts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_spp_seed_opening AFTER INSERT ON public.salesman_personal_products FOR EACH ROW EXECUTE FUNCTION public.spp_seed_opening_stock();

CREATE TRIGGER trg_spp_updated_at BEFORE UPDATE ON public.salesman_personal_products FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_stock_transfers_updated BEFORE UPDATE ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_sync_shop_to_txn AFTER INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION public.sync_shop_to_transactions();

CREATE TRIGGER trg_sync_wh_to_txn AFTER INSERT OR DELETE OR UPDATE ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION public.sync_warehouse_to_transactions();

CREATE TRIGGER trg_vault_doc_log_ins AFTER INSERT ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION public.vault_log_insert();

CREATE TRIGGER trg_vault_doc_touch BEFORE UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION public.vault_touch();

CREATE TRIGGER trg_vault_txn_log_ins AFTER INSERT ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION public.vault_log_insert();

CREATE TRIGGER trg_vault_txn_touch BEFORE UPDATE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION public.vault_touch();

CREATE TRIGGER trg_website_categories_updated BEFORE UPDATE ON public.website_categories FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_website_customers_updated BEFORE UPDATE ON public.website_customers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_website_orders_updated BEFORE UPDATE ON public.website_orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_website_products_updated BEFORE UPDATE ON public.website_products FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_website_purchase_stock AFTER INSERT OR DELETE OR UPDATE ON public.website_purchases FOR EACH ROW EXECUTE FUNCTION public.apply_website_purchase_stock();

CREATE TRIGGER trg_website_purchases_updated BEFORE UPDATE ON public.website_purchases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_website_sale_stock AFTER INSERT OR DELETE OR UPDATE ON public.website_sales FOR EACH ROW EXECUTE FUNCTION public.apply_website_sale_stock();

CREATE TRIGGER trg_website_sales_updated BEFORE UPDATE ON public.website_sales FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_wh_expense_guard BEFORE INSERT OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION public.wh_expense_guard();

CREATE TRIGGER trg_wh_expense_log AFTER INSERT OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION public.log_wh_expense();

CREATE TRIGGER trg_wh_expense_sync AFTER INSERT OR DELETE OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION public.sync_wh_expense_to_transactions();

CREATE TRIGGER update_ai_scans_updated_at BEFORE UPDATE ON public.ai_scans FOR EACH ROW EXECUTE FUNCTION public.set_ai_scans_updated_at();

CREATE TRIGGER website_settings_touch BEFORE UPDATE ON public.website_settings FOR EACH ROW EXECUTE FUNCTION public.website_settings_touch();

CREATE TRIGGER zatca_invoice_before_insert BEFORE INSERT ON public.zatca_invoices FOR EACH ROW EXECUTE FUNCTION public.zatca_invoice_before_insert();

CREATE TRIGGER zatca_invoice_guard BEFORE DELETE OR UPDATE ON public.zatca_invoices FOR EACH ROW EXECUTE FUNCTION public.zatca_invoice_guard();

ALTER TABLE ONLY public.cash_flow_purchases
    ADD CONSTRAINT cash_flow_purchases_cash_in_ref_fkey FOREIGN KEY (cash_in_ref) REFERENCES public.cash_flow_cash_in(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.cash_handovers
    ADD CONSTRAINT cash_handovers_parent_handover_id_fkey FOREIGN KEY (parent_handover_id) REFERENCES public.cash_handovers(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.cash_in_hand_snapshots
    ADD CONSTRAINT cash_in_hand_snapshots_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.cash_returns
    ADD CONSTRAINT cash_returns_related_handover_id_fkey FOREIGN KEY (related_handover_id) REFERENCES public.cash_handovers(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.cashiers
    ADD CONSTRAINT cashiers_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.cf_closing_proofs
    ADD CONSTRAINT cf_closing_proofs_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.employee_entries
    ADD CONSTRAINT employee_entries_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.employee_expense_categories
    ADD CONSTRAINT employee_expense_categories_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.employee_expenses
    ADD CONSTRAINT employee_expenses_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.employee_expenses
    ADD CONSTRAINT employee_expenses_linked_entry_id_fkey FOREIGN KEY (linked_entry_id) REFERENCES public.employee_entries(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.employee_expenses
    ADD CONSTRAINT employee_expenses_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.employee_wallets
    ADD CONSTRAINT employee_wallets_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.gs_sync_jobs
    ADD CONSTRAINT gs_sync_jobs_source_table_fkey FOREIGN KEY (source_table) REFERENCES public.gs_sync_sources(table_name);

ALTER TABLE ONLY public.gs_sync_jobs
    ADD CONSTRAINT gs_sync_jobs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.gs_sync_targets(user_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_layer_id_fkey FOREIGN KEY (layer_id) REFERENCES public.inventory_layers(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.invoice_v3_templates
    ADD CONSTRAINT invoice_v3_templates_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.overview_entries
    ADD CONSTRAINT overview_entries_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.pos_payments
    ADD CONSTRAINT pos_payments_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.pos_customers(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.pos_payments
    ADD CONSTRAINT pos_payments_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.shop_sales(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.pos_payments
    ADD CONSTRAINT pos_payments_wh_expense_id_fkey FOREIGN KEY (wh_expense_id) REFERENCES public.wholesale_expenses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.pos_sale_edits
    ADD CONSTRAINT pos_sale_edits_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.shop_sales(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.price_compare_products
    ADD CONSTRAINT price_compare_products_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.price_compare_records
    ADD CONSTRAINT price_compare_records_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.price_compare_products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.price_compare_records
    ADD CONSTRAINT price_compare_records_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.pt_company_documents
    ADD CONSTRAINT pt_company_documents_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.purchaser_companies(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.pt_entries
    ADD CONSTRAINT pt_entries_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.purchaser_companies(id);

ALTER TABLE ONLY public.pt_entries
    ADD CONSTRAINT pt_entries_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES public.pt_daily_ledgers(id);

ALTER TABLE ONLY public.pt_entry_attachments
    ADD CONSTRAINT pt_entry_attachments_entry_id_fkey FOREIGN KEY (entry_id) REFERENCES public.pt_entries(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.pt_ledger_closings
    ADD CONSTRAINT pt_ledger_closings_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES public.pt_daily_ledgers(id);

ALTER TABLE ONLY public.purchaser_assignment_shops
    ADD CONSTRAINT purchaser_assignment_shops_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.purchaser_assignments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.purchaser_assignment_shops
    ADD CONSTRAINT purchaser_assignment_shops_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.purchaser_assignments
    ADD CONSTRAINT purchaser_assignments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.purchaser_cash_requests
    ADD CONSTRAINT purchaser_cash_requests_manager_user_id_fkey FOREIGN KEY (manager_user_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.purchaser_cash_requests
    ADD CONSTRAINT purchaser_cash_requests_purchaser_user_id_fkey FOREIGN KEY (purchaser_user_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.purchaser_cash_requests
    ADD CONSTRAINT purchaser_cash_requests_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id);

ALTER TABLE ONLY public.purchaser_cash_returns
    ADD CONSTRAINT purchaser_cash_returns_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES public.purchaser_daily_ledgers(id);

ALTER TABLE ONLY public.purchaser_cash_returns
    ADD CONSTRAINT purchaser_cash_returns_manager_user_id_fkey FOREIGN KEY (manager_user_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.purchaser_cash_returns
    ADD CONSTRAINT purchaser_cash_returns_purchaser_user_id_fkey FOREIGN KEY (purchaser_user_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.purchaser_cash_returns
    ADD CONSTRAINT purchaser_cash_returns_replaces_return_id_fkey FOREIGN KEY (replaces_return_id) REFERENCES public.purchaser_cash_returns(id);

ALTER TABLE ONLY public.purchaser_cash_returns
    ADD CONSTRAINT purchaser_cash_returns_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id);

ALTER TABLE ONLY public.purchaser_cash_transfers
    ADD CONSTRAINT purchaser_cash_transfers_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES public.purchaser_daily_ledgers(id);

ALTER TABLE ONLY public.purchaser_cash_transfers
    ADD CONSTRAINT purchaser_cash_transfers_manager_user_id_fkey FOREIGN KEY (manager_user_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.purchaser_cash_transfers
    ADD CONSTRAINT purchaser_cash_transfers_purchaser_user_id_fkey FOREIGN KEY (purchaser_user_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.purchaser_cash_transfers
    ADD CONSTRAINT purchaser_cash_transfers_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id);

ALTER TABLE ONLY public.purchaser_daily_ledgers
    ADD CONSTRAINT purchaser_daily_ledgers_purchaser_user_id_fkey FOREIGN KEY (purchaser_user_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.purchaser_daily_ledgers
    ADD CONSTRAINT purchaser_daily_ledgers_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id);

ALTER TABLE ONLY public.purchaser_day_verifications
    ADD CONSTRAINT purchaser_day_verifications_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id);

ALTER TABLE ONLY public.purchaser_ledger_closings
    ADD CONSTRAINT purchaser_ledger_closings_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES public.purchaser_daily_ledgers(id);

ALTER TABLE ONLY public.purchaser_manager_mappings
    ADD CONSTRAINT purchaser_manager_mappings_manager_user_id_fkey FOREIGN KEY (manager_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.purchaser_manager_mappings
    ADD CONSTRAINT purchaser_manager_mappings_purchaser_user_id_fkey FOREIGN KEY (purchaser_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.purchaser_purchase_entries
    ADD CONSTRAINT purchaser_purchase_entries_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.purchaser_companies(id);

ALTER TABLE ONLY public.purchaser_purchase_entries
    ADD CONSTRAINT purchaser_purchase_entries_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES public.purchaser_daily_ledgers(id);

ALTER TABLE ONLY public.purchaser_purchase_entries
    ADD CONSTRAINT purchaser_purchase_entries_purchaser_user_id_fkey FOREIGN KEY (purchaser_user_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.purchaser_purchase_entries
    ADD CONSTRAINT purchaser_purchase_entries_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id);

ALTER TABLE ONLY public.purchaser_shop_ledger_modes
    ADD CONSTRAINT purchaser_shop_ledger_modes_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id);

ALTER TABLE ONLY public.purchaser_shop_verifiers
    ADD CONSTRAINT purchaser_shop_verifiers_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id);

ALTER TABLE ONLY public.purchaser_shop_verifiers
    ADD CONSTRAINT purchaser_shop_verifiers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.purchaser_verifier_mappings
    ADD CONSTRAINT purchaser_verifier_mappings_purchaser_user_id_fkey FOREIGN KEY (purchaser_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.purchaser_verifier_mappings
    ADD CONSTRAINT purchaser_verifier_mappings_verifier_user_id_fkey FOREIGN KEY (verifier_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_role_cashier_scope
    ADD CONSTRAINT rba_role_cashier_scope_cashier_id_fkey FOREIGN KEY (cashier_id) REFERENCES public.cashiers(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_role_cashier_scope
    ADD CONSTRAINT rba_role_cashier_scope_user_role_id_fkey FOREIGN KEY (user_role_id) REFERENCES public.rba_user_roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_role_permissions
    ADD CONSTRAINT rba_role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.rba_roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_role_pm_shops
    ADD CONSTRAINT rba_role_pm_shops_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.rba_roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_role_pm_shops
    ADD CONSTRAINT rba_role_pm_shops_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_role_shop_scope
    ADD CONSTRAINT rba_role_shop_scope_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_role_shop_scope
    ADD CONSTRAINT rba_role_shop_scope_user_role_id_fkey FOREIGN KEY (user_role_id) REFERENCES public.rba_user_roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_user_role_shops
    ADD CONSTRAINT rba_user_role_shops_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.rba_roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_user_role_shops
    ADD CONSTRAINT rba_user_role_shops_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_user_roles
    ADD CONSTRAINT rba_user_roles_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.rba_roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rba_user_shops
    ADD CONSTRAINT rba_user_shops_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.sales_return_items
    ADD CONSTRAINT sales_return_items_return_id_fkey FOREIGN KEY (return_id) REFERENCES public.sales_returns(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.sales_returns
    ADD CONSTRAINT sales_returns_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.sales_returns
    ADD CONSTRAINT sales_returns_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.shop_sales(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.salesman_customer_assignments
    ADD CONSTRAINT salesman_customer_assignments_party_id_fkey FOREIGN KEY (party_id) REFERENCES public.parties(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_customer_assignments
    ADD CONSTRAINT salesman_customer_assignments_salesman_id_fkey FOREIGN KEY (salesman_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_payments
    ADD CONSTRAINT salesman_payments_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.parties(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.salesman_payments
    ADD CONSTRAINT salesman_payments_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.salesman_sales(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.salesman_payments
    ADD CONSTRAINT salesman_payments_salesman_id_fkey FOREIGN KEY (salesman_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_personal_products
    ADD CONSTRAINT salesman_personal_products_salesman_id_fkey FOREIGN KEY (salesman_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_personal_sale_lines
    ADD CONSTRAINT salesman_personal_sale_lines_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.salesman_personal_products(id);

ALTER TABLE ONLY public.salesman_personal_sale_lines
    ADD CONSTRAINT salesman_personal_sale_lines_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.salesman_sales(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_personal_stock_movements
    ADD CONSTRAINT salesman_personal_stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.salesman_personal_products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_personal_stock_movements
    ADD CONSTRAINT salesman_personal_stock_movements_salesman_id_fkey FOREIGN KEY (salesman_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_sale_drafts
    ADD CONSTRAINT salesman_sale_drafts_salesman_id_fkey FOREIGN KEY (salesman_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_sale_items
    ADD CONSTRAINT salesman_sale_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.shop_products(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.salesman_sale_items
    ADD CONSTRAINT salesman_sale_items_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.salesman_sales(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_sales
    ADD CONSTRAINT salesman_sales_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.parties(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.salesman_sales
    ADD CONSTRAINT salesman_sales_salesman_id_fkey FOREIGN KEY (salesman_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_stock_movements
    ADD CONSTRAINT salesman_stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.shop_products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_stock
    ADD CONSTRAINT salesman_stock_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.shop_products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_stock_requests
    ADD CONSTRAINT salesman_stock_requests_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.shop_products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.salesman_stock_returns
    ADD CONSTRAINT salesman_stock_returns_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.shop_products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.shop_entries
    ADD CONSTRAINT shop_entries_cashier_id_fkey FOREIGN KEY (cashier_id) REFERENCES public.cashiers(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.shop_entries
    ADD CONSTRAINT shop_entries_ocr_scan_id_fkey FOREIGN KEY (ocr_scan_id) REFERENCES public.ai_scans(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.shop_entries
    ADD CONSTRAINT shop_entries_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.shop_products
    ADD CONSTRAINT shop_products_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.shop_categories(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.shop_products
    ADD CONSTRAINT shop_products_warehouse_item_id_fkey FOREIGN KEY (warehouse_item_id) REFERENCES public.warehouse_items(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.shop_sales
    ADD CONSTRAINT shop_sales_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.pos_customers(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.shop_visits
    ADD CONSTRAINT shop_visits_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.parties(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.shop_visits
    ADD CONSTRAINT shop_visits_salesman_id_fkey FOREIGN KEY (salesman_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.shops
    ADD CONSTRAINT shops_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.stock_count_adjustments
    ADD CONSTRAINT stock_count_adjustments_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.shop_products(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.stock_count_adjustments
    ADD CONSTRAINT stock_count_adjustments_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.stock_count_sessions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_count_items
    ADD CONSTRAINT stock_count_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.shop_products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_count_items
    ADD CONSTRAINT stock_count_items_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.stock_count_sessions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_count_sessions
    ADD CONSTRAINT stock_count_sessions_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.stock_transfer_audit
    ADD CONSTRAINT stock_transfer_audit_actor_fkey FOREIGN KEY (actor) REFERENCES auth.users(id);

ALTER TABLE ONLY public.stock_transfer_audit
    ADD CONSTRAINT stock_transfer_audit_transfer_id_fkey FOREIGN KEY (transfer_id) REFERENCES public.stock_transfers(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT stock_transfer_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.shop_products(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT stock_transfer_items_transfer_id_fkey FOREIGN KEY (transfer_id) REFERENCES public.stock_transfers(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_cancelled_by_fkey FOREIGN KEY (cancelled_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_rejected_by_fkey FOREIGN KEY (rejected_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_salesman_id_fkey FOREIGN KEY (salesman_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_sent_by_fkey FOREIGN KEY (sent_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.sub_categories
    ADD CONSTRAINT sub_categories_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_shop_access
    ADD CONSTRAINT user_shop_access_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_shop_access
    ADD CONSTRAINT user_shop_access_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.vault_actions
    ADD CONSTRAINT vault_actions_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.vault_documents(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.vault_categories
    ADD CONSTRAINT vault_categories_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.vault_categories(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.vault_document_versions
    ADD CONSTRAINT vault_document_versions_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.vault_documents(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.vault_documents
    ADD CONSTRAINT vault_documents_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.vault_categories(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.vault_documents
    ADD CONSTRAINT vault_documents_folder_id_fkey FOREIGN KEY (folder_id) REFERENCES public.vault_folders(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.vault_documents
    ADD CONSTRAINT vault_documents_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.vault_favorites
    ADD CONSTRAINT vault_favorites_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.vault_documents(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.vault_transactions
    ADD CONSTRAINT vault_transactions_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.vault_categories(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.vault_transactions
    ADD CONSTRAINT vault_transactions_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.vault_documents(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.vault_transactions
    ADD CONSTRAINT vault_transactions_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES public.shops(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.vault_transactions
    ADD CONSTRAINT vault_transactions_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.vault_document_versions(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.warehouse_items
    ADD CONSTRAINT warehouse_items_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.warehouse_ledger
    ADD CONSTRAINT warehouse_ledger_party_id_fkey FOREIGN KEY (party_id) REFERENCES public.parties(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.website_settings
    ADD CONSTRAINT website_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);

ALTER TABLE ONLY public.wholesale_expenses
    ADD CONSTRAINT wholesale_expenses_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.wholesale_expense_categories(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.wholesale_expenses
    ADD CONSTRAINT wholesale_expenses_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.pos_customers(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.wholesale_stock_checks
    ADD CONSTRAINT wholesale_stock_checks_checked_by_fkey FOREIGN KEY (checked_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.wholesale_stock_checks
    ADD CONSTRAINT wholesale_stock_checks_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.shop_products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.zatca_events
    ADD CONSTRAINT zatca_events_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.zatca_invoices(id);

ALTER TABLE ONLY public.zatca_invoices
    ADD CONSTRAINT zatca_invoices_original_invoice_id_fkey FOREIGN KEY (original_invoice_id) REFERENCES public.zatca_invoices(id);

ALTER TABLE ONLY public.zatca_invoices
    ADD CONSTRAINT zatca_invoices_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.shop_sales(id) ON DELETE RESTRICT;

CREATE POLICY "Admin can broadcast notifications" ON public.salesman_notifications FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admin can manage targets" ON public.salesman_targets TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admin can soft delete snapshots" ON public.owner_report_snapshots FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admin read operation audit" ON public.app_operation_audit FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admins & managers manage transfer items" ON public.stock_transfer_items TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins & managers manage transfers" ON public.stock_transfers TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins can delete closings" ON public.monthly_closings FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can insert closings" ON public.monthly_closings FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can insert website settings" ON public.website_settings FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can update closings" ON public.monthly_closings FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can update website settings" ON public.website_settings FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins delete visits" ON public.shop_visits FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admins insert audit" ON public.salesman_settings_audit FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admins manage all daily routes" ON public.salesman_daily_routes TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins manage assignments" ON public.salesman_customer_assignments TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admins manage categories - delete" ON public.employee_expense_categories FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins manage categories - insert" ON public.employee_expense_categories FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins manage categories - update" ON public.employee_expense_categories FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins manage notification recipients" ON public.notification_recipients TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins manage templates - delete" ON public.notification_templates FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admins manage templates - insert" ON public.notification_templates FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admins manage templates - update" ON public.notification_templates FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admins read all assignments" ON public.salesman_customer_assignments FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admins read all locations" ON public.salesman_locations FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins read all status" ON public.salesman_location_status FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins read all visits" ON public.shop_visits FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins read audit" ON public.salesman_settings_audit FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Admins update visits" ON public.shop_visits FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins view all audit" ON public.stock_transfer_audit FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "Admins view all tokens" ON public.notification_tokens FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins view email log" ON public.notification_email_log FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "All authenticated can read categories" ON public.employee_expense_categories FOR SELECT TO authenticated USING (true);

CREATE POLICY "Anyone signed in can read templates" ON public.notification_templates FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated can create snapshots" ON public.owner_report_snapshots FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "Authenticated can insert overview categories" ON public.overview_categories FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "Authenticated can insert own overview entries" ON public.overview_entries FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "Authenticated can insert warehouse stock adjustments" ON public.warehouse_stock_adjustments FOR INSERT TO authenticated WITH CHECK ((auth.uid() IS NOT NULL));

CREATE POLICY "Authenticated can read warehouse stock adjustments" ON public.warehouse_stock_adjustments FOR SELECT TO authenticated USING ((public.rba_can_manage() OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.user_has_any_shop(auth.uid())));

CREATE POLICY "Authenticated can view closings" ON public.monthly_closings FOR SELECT TO authenticated USING (public.selected_module_read('reports'::text, ARRAY['reports.view'::text]));

CREATE POLICY "Authenticated can view overview categories" ON public.overview_categories FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated can view overview entries" ON public.overview_entries FOR SELECT TO authenticated USING (((created_by = auth.uid()) OR public.selected_module_read('summary'::text, ARRAY['summary.view'::text])));

CREATE POLICY "Authenticated can view snapshots" ON public.owner_report_snapshots FOR SELECT TO authenticated USING ((COALESCE(is_deleted, false) = false));

CREATE POLICY "Authenticated insert audit" ON public.stock_transfer_audit FOR INSERT TO authenticated WITH CHECK (((actor = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.stock_transfers t
  WHERE ((t.id = stock_transfer_audit.transfer_id) AND ((t.salesman_id = auth.uid()) OR public.rba_can_manage() OR public.selected_module_read('salesman-management'::text, ARRAY['salesman_management.stock.create'::text, 'salesman_management.stock.edit'::text])))))));

CREATE POLICY "Insert own display preferences" ON public.app_user_preferences FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "Owner or admin can delete overview categories" ON public.overview_categories FOR DELETE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "Owner or admin can delete overview entries" ON public.overview_entries FOR DELETE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "Owner or admin can update overview categories" ON public.overview_categories FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "Owner or admin can update overview entries" ON public.overview_entries FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "Public can read website settings" ON public.website_settings FOR SELECT USING (true);

CREATE POLICY "Read own display preferences" ON public.app_user_preferences FOR SELECT TO authenticated USING ((user_id = auth.uid()));

CREATE POLICY "Salesman can view own targets" ON public.salesman_targets FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Salesman inserts own assignments" ON public.salesman_customer_assignments FOR INSERT TO authenticated WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY "Salesman inserts own location" ON public.salesman_locations FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Salesman inserts own visits" ON public.shop_visits FOR INSERT TO authenticated WITH CHECK ((auth.uid() = salesman_id));

CREATE POLICY "Salesman reads own assignments" ON public.salesman_customer_assignments FOR SELECT TO authenticated USING ((salesman_id = auth.uid()));

CREATE POLICY "Salesman reads own location" ON public.salesman_locations FOR SELECT TO authenticated USING ((auth.uid() = user_id));

CREATE POLICY "Salesman reads own status" ON public.salesman_location_status FOR SELECT TO authenticated USING ((auth.uid() = user_id));

CREATE POLICY "Salesman reads own visits" ON public.shop_visits FOR SELECT TO authenticated USING ((auth.uid() = salesman_id));

CREATE POLICY "Salesman updates own assignments" ON public.salesman_customer_assignments FOR UPDATE TO authenticated USING ((salesman_id = auth.uid())) WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY "Salesman updates own pending transfers" ON public.stock_transfers FOR UPDATE TO authenticated USING (((salesman_id = auth.uid()) AND (status = 'pending'::text))) WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY "Salesman upsert own status - insert" ON public.salesman_location_status FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Salesman upsert own status - update" ON public.salesman_location_status FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Salesman views own transfer audit" ON public.stock_transfer_audit FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.stock_transfers t
  WHERE ((t.id = stock_transfer_audit.transfer_id) AND (t.salesman_id = auth.uid())))));

CREATE POLICY "Salesman views own transfer items" ON public.stock_transfer_items FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.stock_transfers t
  WHERE ((t.id = stock_transfer_items.transfer_id) AND (t.salesman_id = auth.uid())))));

CREATE POLICY "Salesman views own transfers" ON public.stock_transfers FOR SELECT TO authenticated USING ((salesman_id = auth.uid()));

CREATE POLICY "Salesmen view own daily routes" ON public.salesman_daily_routes FOR SELECT TO authenticated USING ((user_id = auth.uid()));

CREATE POLICY "Update own display preferences" ON public.app_user_preferences FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "Users delete own notifications" ON public.salesman_notifications FOR DELETE TO authenticated USING (((user_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Users delete own tokens" ON public.notification_tokens FOR DELETE TO authenticated USING ((auth.uid() = user_id));

CREATE POLICY "Users insert own scans" ON public.ai_scans FOR INSERT WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "Users insert own tokens" ON public.notification_tokens FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Users manage own tokens" ON public.notification_tokens TO authenticated USING (((auth.uid() = user_id) OR public.has_role(auth.uid(), 'admin'::public.app_role))) WITH CHECK (((auth.uid() = user_id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "Users update own notifications" ON public.salesman_notifications FOR UPDATE TO authenticated USING (((user_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Users update own scans" ON public.ai_scans FOR UPDATE USING ((auth.uid() = created_by));

CREATE POLICY "Users update own tokens" ON public.notification_tokens FOR UPDATE TO authenticated USING ((auth.uid() = user_id));

CREATE POLICY "Users view own notifications" ON public.salesman_notifications FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "Users view own scans" ON public.ai_scans FOR SELECT USING ((auth.uid() = created_by));

CREATE POLICY "Users view own tokens" ON public.notification_tokens FOR SELECT TO authenticated USING ((auth.uid() = user_id));

CREATE POLICY "admin delete ai_scans" ON public.ai_scans FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete cashiers" ON public.cashiers FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete categories" ON public.categories FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete company_transactions" ON public.company_transactions FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete daily_closings" ON public.daily_closings FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete employee_entries" ON public.employee_entries FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete employees" ON public.employees FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete opening balances" ON public.company_opening_balances FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete parties" ON public.parties FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete shop_entries" ON public.shop_entries FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete shops" ON public.shops FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete sub_categories" ON public.sub_categories FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete transactions" ON public.transactions FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete warehouse_items" ON public.warehouse_items FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin delete warehouse_ledger" ON public.warehouse_ledger FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin insert opening balances" ON public.company_opening_balances FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin manage profiles" ON public.profiles TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin manage roles" ON public.user_roles TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin manage user_shop_access" ON public.user_shop_access TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin manage wh expense categories" ON public.wholesale_expense_categories TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "admin manages categories del" ON public.salesman_expense_categories FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "admin manages categories ins" ON public.salesman_expense_categories FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "admin manages categories upd" ON public.salesman_expense_categories FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "admin manages salesman stock" ON public.salesman_stock TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "admin update opening balances" ON public.company_opening_balances FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin update settings" ON public.app_settings FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "admin updates requests" ON public.salesman_stock_requests FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "admin updates returns" ON public.salesman_stock_returns FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "admin writes movements" ON public.salesman_stock_movements FOR INSERT TO authenticated WITH CHECK (((created_by = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

ALTER TABLE public.ai_scans ENABLE ROW LEVEL SECURITY;

CREATE POLICY allocation_parent_read ON public.pos_payment_allocations FOR SELECT TO authenticated USING (((EXISTS ( SELECT 1
   FROM public.pos_payments p
  WHERE (p.id = pos_payment_allocations.payment_id))) AND (EXISTS ( SELECT 1
   FROM public.shop_sales s
  WHERE (s.id = pos_payment_allocations.sale_id)))));

ALTER TABLE public.app_admin_operation_attempts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_operation_audit ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_user_connections ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_user_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth delete aliases" ON public.company_aliases FOR DELETE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth delete stock checks" ON public.wholesale_stock_checks FOR DELETE TO authenticated USING ((((checked_by = auth.uid()) OR public.rba_can_manage() OR public.has_role(auth.uid(), 'manager'::public.app_role)) AND public.selected_module_read('store-admin'::text, ARRAY['wholesale.products.edit'::text])));

CREATE POLICY "auth delete subcat" ON public.sub_categories FOR DELETE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth delete wh" ON public.warehouse_items FOR DELETE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth delete wh_ledger" ON public.warehouse_ledger FOR DELETE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth insert aliases" ON public.company_aliases FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "auth insert categories" ON public.categories FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "auth insert company_transactions" ON public.company_transactions FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "auth insert daily_closings" ON public.daily_closings FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "auth insert employee_entries" ON public.employee_entries FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "auth insert own warning log" ON public.entry_warning_log FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "auth insert parties" ON public.parties FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "auth insert subcat" ON public.sub_categories FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "auth insert wh_ledger" ON public.warehouse_ledger FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "auth mark stock checks" ON public.wholesale_stock_checks FOR INSERT TO authenticated WITH CHECK (((checked_by = auth.uid()) AND public.selected_module_read('store-admin'::text, ARRAY['wholesale.products.edit'::text])));

CREATE POLICY "auth read" ON public.shop_products FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "auth read aliases" ON public.company_aliases FOR SELECT TO authenticated USING (((created_by = auth.uid()) OR public.user_has_any_shop(auth.uid())));

CREATE POLICY "auth read categories" ON public.categories FOR SELECT TO authenticated USING (true);

CREATE POLICY "auth read daily_closings" ON public.daily_closings FOR SELECT TO authenticated USING (((created_by = auth.uid()) OR public.selected_module_read('daily-closing'::text, ARRAY['daily_closing.view'::text])));

CREATE POLICY "auth read employee_entries" ON public.employee_entries FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR (created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.employees e
  WHERE ((e.id = employee_entries.employee_id) AND ((e.user_id = auth.uid()) OR ((e.shop_id IS NOT NULL) AND public.user_can_access_shop(auth.uid(), e.shop_id))))))));

CREATE POLICY "auth read opening balances" ON public.company_opening_balances FOR SELECT TO authenticated USING ((public.selected_module_read('company-transactions'::text, ARRAY['company_transactions.view'::text]) OR public.selected_module_read('reports'::text, ARRAY['reports.view'::text])));

CREATE POLICY "auth read parties" ON public.parties FOR SELECT TO authenticated USING ((public.rba_can_manage() OR (auth.uid() = created_by) OR public.user_has_any_shop(auth.uid())));

CREATE POLICY "auth read settings" ON public.app_settings FOR SELECT TO authenticated USING (((auth.uid() IS NOT NULL) AND ((EXISTS ( SELECT 1
   FROM public.user_roles u
  WHERE (u.user_id = auth.uid()))) OR (EXISTS ( SELECT 1
   FROM public.rba_user_roles u
  WHERE ((u.user_id = auth.uid()) AND (u.status = 'active'::text)))))));

COMMENT ON POLICY "auth read settings" ON public.app_settings IS 'Shared presentation and module preferences require an assigned application account; no roleless signed-in customer access.';

CREATE POLICY "auth read stock checks" ON public.wholesale_stock_checks FOR SELECT TO authenticated USING (public.selected_module_read('store-admin'::text, ARRAY['wholesale.products.view'::text, 'wholesale.reports.view'::text]));

CREATE POLICY "auth read subcat" ON public.sub_categories FOR SELECT TO authenticated USING ((public.user_has_any_shop(auth.uid()) OR public.rba_can_manage() OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth read warning log" ON public.entry_warning_log FOR SELECT TO authenticated USING (((auth.uid() = user_id) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "auth read wh" ON public.warehouse_items FOR SELECT TO authenticated USING ((public.can_view_cost() AND public.selected_module_read('reports'::text, ARRAY['reports.view'::text])));

CREATE POLICY "auth read wh_ledger" ON public.warehouse_ledger FOR SELECT TO authenticated USING (((created_by = auth.uid()) OR public.user_has_any_shop(auth.uid())));

CREATE POLICY "auth update aliases" ON public.company_aliases FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth update categories" ON public.categories FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth update company_transactions" ON public.company_transactions FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth update daily_closings" ON public.daily_closings FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth update employee_entries" ON public.employee_entries FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth update parties" ON public.parties FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth update shops" ON public.shops FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth update stock checks" ON public.wholesale_stock_checks FOR UPDATE TO authenticated USING ((((checked_by = auth.uid()) OR public.rba_can_manage() OR public.has_role(auth.uid(), 'manager'::public.app_role)) AND public.selected_module_read('store-admin'::text, ARRAY['wholesale.products.edit'::text]))) WITH CHECK (((checked_by = auth.uid()) AND public.selected_module_read('store-admin'::text, ARRAY['wholesale.products.edit'::text])));

CREATE POLICY "auth update subcat" ON public.sub_categories FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth update wh" ON public.warehouse_items FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "auth update wh_ledger" ON public.warehouse_ledger FOR UPDATE TO authenticated USING (((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "auth write shops" ON public.shops FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

CREATE POLICY "auth write wh" ON public.warehouse_items FOR INSERT TO authenticated WITH CHECK ((auth.uid() = created_by));

ALTER TABLE public.cash_flow_cash_in ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cash_flow_day_locks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cash_flow_purchases ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cash_handovers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cash_in_hand_snapshots ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cash_returns ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cashiers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cf_activity_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY cf_cashin_delete ON public.cash_flow_cash_in FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY cf_cashin_insert ON public.cash_flow_cash_in FOR INSERT TO authenticated WITH CHECK (((auth.uid() = created_by) AND (NOT public.cf_is_locked(shop_id, day_date)) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY cf_cashin_select ON public.cash_flow_cash_in FOR SELECT TO authenticated USING (public.user_can_access_shop(auth.uid(), shop_id));

CREATE POLICY cf_cashin_update ON public.cash_flow_cash_in FOR UPDATE TO authenticated USING ((((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)) AND ((NOT public.cf_is_locked(shop_id, day_date)) OR public.has_role(auth.uid(), 'admin'::public.app_role)) AND public.user_can_access_shop(auth.uid(), shop_id)));

ALTER TABLE public.cf_closing_proofs ENABLE ROW LEVEL SECURITY;

CREATE POLICY cf_closing_proofs_delete ON public.cf_closing_proofs FOR DELETE TO authenticated USING (((uploaded_by = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY cf_closing_proofs_insert ON public.cf_closing_proofs FOR INSERT TO authenticated WITH CHECK ((uploaded_by = auth.uid()));

CREATE POLICY cf_closing_proofs_select ON public.cf_closing_proofs FOR SELECT TO authenticated USING (false);

COMMENT ON POLICY cf_closing_proofs_select ON public.cf_closing_proofs IS 'Retired Finance Workflow remains quarantined; retained historical proofs cannot be read through application roles.';

CREATE POLICY cf_locks_admin_all ON public.cash_flow_day_locks TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY cf_locks_select ON public.cash_flow_day_locks FOR SELECT TO authenticated USING (false);

COMMENT ON POLICY cf_locks_select ON public.cash_flow_day_locks IS 'Retired Finance Workflow: no blanket application reads; existing administrator management policy retained.';

ALTER TABLE public.cf_purchase_attachments ENABLE ROW LEVEL SECURITY;

CREATE POLICY cf_purchase_delete ON public.cash_flow_purchases FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY cf_purchase_insert ON public.cash_flow_purchases FOR INSERT TO authenticated WITH CHECK (((auth.uid() = created_by) AND (NOT public.cf_is_locked(shop_id, day_date)) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY cf_purchase_select ON public.cash_flow_purchases FOR SELECT TO authenticated USING (public.user_can_access_shop(auth.uid(), shop_id));

CREATE POLICY cf_purchase_update ON public.cash_flow_purchases FOR UPDATE TO authenticated USING ((((NOT public.cf_is_locked(shop_id, day_date)) OR public.has_role(auth.uid(), 'admin'::public.app_role)) AND ((auth.uid() = created_by) OR public.cf_can_verify(auth.uid())) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "cflog insert auth" ON public.cf_activity_log FOR INSERT TO authenticated WITH CHECK ((actor = auth.uid()));

CREATE POLICY "cflog select privileged" ON public.cf_activity_log FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'accountant'::public.app_role)));

CREATE POLICY "cfpa delete by owner or admin" ON public.cf_purchase_attachments FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR ((uploaded_by = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.cash_flow_purchases p
  WHERE ((p.id = cf_purchase_attachments.purchase_id) AND (NOT public.cf_is_locked(p.shop_id, p.day_date))))))));

CREATE POLICY "cfpa insert by owner or admin" ON public.cf_purchase_attachments FOR INSERT TO authenticated WITH CHECK (((uploaded_by = auth.uid()) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR (EXISTS ( SELECT 1
   FROM public.cash_flow_purchases p
  WHERE ((p.id = cf_purchase_attachments.purchase_id) AND ((p.created_by = auth.uid()) OR public.cf_can_verify(auth.uid())) AND ((NOT public.cf_is_locked(p.shop_id, p.day_date)) OR public.has_role(auth.uid(), 'admin'::public.app_role))))))));

CREATE POLICY "cfpa select all auth" ON public.cf_purchase_attachments FOR SELECT TO authenticated USING (false);

COMMENT ON POLICY "cfpa select all auth" ON public.cf_purchase_attachments IS 'Retired Finance Workflow attachments remain quarantined; no application reads.';

ALTER TABLE public.company_aliases ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.company_opening_balances ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.company_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cost privacy" ON public.inventory_layers AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.inventory_movements AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.price_compare_records AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.sale_line_costs AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.salesman_personal_products AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.salesman_personal_sale_lines AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.salesman_personal_stock_movements AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.salesman_sale_items AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.shop_purchases AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.stock_count_items AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.stock_transfer_items AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.warehouse_items AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.warehouse_ledger AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "cost privacy" ON public.website_products AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost());

ALTER TABLE public.daily_closings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "egs read managers" ON public.zatca_egs FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.can_manage_invoice_settings(auth.uid())));

ALTER TABLE public.employee_entries ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.employee_expense_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.employee_expenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "employee_expenses admin all" ON public.employee_expenses TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "employee_expenses delete own 24h" ON public.employee_expenses FOR DELETE TO authenticated USING (((created_by = auth.uid()) AND (created_at > (now() - '24:00:00'::interval))));

CREATE POLICY "employee_expenses insert own" ON public.employee_expenses FOR INSERT TO authenticated WITH CHECK (((created_by = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.employees e
  WHERE ((e.id = employee_expenses.employee_id) AND (e.user_id = auth.uid())))) AND (((kind = 'expense'::text) AND (status = 'verified'::text)) OR ((kind = 'deposit'::text) AND (status = 'pending'::text)))));

CREATE POLICY "employee_expenses select own" ON public.employee_expenses FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.employees e
  WHERE ((e.id = employee_expenses.employee_id) AND (e.user_id = auth.uid()))))));

CREATE POLICY "employee_expenses update own 24h" ON public.employee_expenses FOR UPDATE TO authenticated USING (((created_by = auth.uid()) AND (created_at > (now() - '24:00:00'::interval)) AND (COALESCE(is_deleted, false) = false))) WITH CHECK ((created_by = auth.uid()));

ALTER TABLE public.employee_wallets ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.entity_history ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.entry_warning_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.erp_user_credentials ENABLE ROW LEVEL SECURITY;

CREATE POLICY "fifo layers read" ON public.inventory_layers FOR SELECT TO authenticated USING (public.can_view_cost());

CREATE POLICY "fifo movements read" ON public.inventory_movements FOR SELECT TO authenticated USING ((public.can_view_cost() AND (((owner_type = 'salesman'::text) AND (owner_id = auth.uid()) AND public.selected_module_read('salesman'::text, ARRAY['salesman.view'::text])) OR public.selected_module_read('store-admin'::text, ARRAY['wholesale.products.view_cost'::text, 'wholesale.reports.view_cost'::text]) OR public.selected_module_read('reports'::text, ARRAY['reports.view'::text]))));

CREATE POLICY "fifo snapshots read" ON public.sale_line_costs FOR SELECT TO authenticated USING ((public.can_view_cost() AND (((sale_table = 'shop_sales'::text) AND public.selected_module_read('store-admin'::text, ARRAY['wholesale.reports.view_cost'::text, 'wholesale.products.view_cost'::text]) AND (EXISTS ( SELECT 1
   FROM public.shop_sales s
  WHERE ((s.id = sale_line_costs.sale_id) AND public.rba_read_ok('wholesale.sale'::text, s.created_by))))) OR ((sale_table = 'salesman_sales'::text) AND (EXISTS ( SELECT 1
   FROM public.salesman_sales s
  WHERE (s.id = sale_line_costs.sale_id)))) OR public.selected_module_read('reports'::text, ARRAY['reports.view'::text]))));

CREATE POLICY gs_job_owner_admin ON public.gs_sync_jobs FOR SELECT TO authenticated USING (((user_id = auth.uid()) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))));

ALTER TABLE public.gs_oauth_pending ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.gs_report_delivery_tickets ENABLE ROW LEVEL SECURITY;

CREATE POLICY gs_sources_admin ON public.gs_sync_sources FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

ALTER TABLE public.gs_sync_jobs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.gs_sync_sources ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.gs_sync_targets ENABLE ROW LEVEL SECURITY;

CREATE POLICY gs_target_owner_admin ON public.gs_sync_targets FOR SELECT TO authenticated USING (((user_id = auth.uid()) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))));

CREATE POLICY handovers_delete_admin ON public.cash_handovers FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY handovers_insert ON public.cash_handovers FOR INSERT TO authenticated WITH CHECK (((auth.uid() = created_by) AND (auth.uid() = from_user)));

CREATE POLICY handovers_select ON public.cash_handovers FOR SELECT TO authenticated USING ((public.user_can_access_shop(auth.uid(), shop_id) AND ((auth.uid() = from_user) OR (auth.uid() = to_user) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'accountant'::public.app_role))));

CREATE POLICY handovers_update ON public.cash_handovers FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR ((auth.uid() = from_user) AND (status = 'pending'::public.cash_handover_status)) OR (auth.uid() = to_user)));

CREATE POLICY "insert wh expenses" ON public.wholesale_expenses FOR INSERT TO authenticated WITH CHECK (((created_by = auth.uid()) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR (public.has_sales_delivery_role(auth.uid()) AND public.sd_can('allow_expense'::text)))));

ALTER TABLE public.inventory_layers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invoice_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invoice_v3_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "is manage write" ON public.invoice_settings FOR UPDATE TO authenticated USING (public.can_manage_invoice_settings(auth.uid())) WITH CHECK (public.can_manage_invoice_settings(auth.uid()));

CREATE POLICY "is read" ON public.invoice_settings FOR SELECT TO authenticated USING ((public.can_manage_invoice_settings(auth.uid()) OR (public.rba_controlled(auth.uid()) AND (public.rba_has(auth.uid(), 'wholesale.invoice.print'::text) OR public.rba_has(auth.uid(), 'wholesale.invoice.share'::text) OR public.rba_has(auth.uid(), 'wholesale.sale.print'::text) OR public.rba_has(auth.uid(), 'wholesale.sale.share'::text))) OR ((NOT public.rba_controlled(auth.uid())) AND (public.has_role(auth.uid(), 'manager'::public.app_role) OR (EXISTS ( SELECT 1
   FROM public.user_page_access p
  WHERE ((p.user_id = auth.uid()) AND (p.page_key = ANY (ARRAY['store-admin'::text, 'zatca'::text, 'purchase-tax'::text])))))))));

ALTER TABLE public.monthly_closings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.monthly_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "monthly_snapshots admin delete" ON public.monthly_snapshots FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "monthly_snapshots admin insert" ON public.monthly_snapshots FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) AND (created_by = auth.uid())));

CREATE POLICY "monthly_snapshots admin update" ON public.monthly_snapshots FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "monthly_snapshots read auth" ON public.monthly_snapshots FOR SELECT TO authenticated USING (public.selected_module_read('reports'::text, ARRAY['reports.view'::text]));

ALTER TABLE public.notification_email_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notification_recipients ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notification_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "opening_edits insert admin" ON public.pos_customer_opening_edits FOR INSERT TO authenticated WITH CHECK (((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)) AND (changed_by = auth.uid())));

CREATE POLICY "opening_edits read auth" ON public.pos_customer_opening_edits FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.pos_customers c
  WHERE (c.id = pos_customer_opening_edits.customer_id))));

CREATE POLICY "opening_stock_history admin write" ON public.pos_opening_stock_history FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "opening_stock_history read" ON public.pos_opening_stock_history FOR SELECT TO authenticated USING (public.selected_module_read('store-admin'::text, ARRAY['wholesale.products.view'::text, 'wholesale.reports.view'::text]));

ALTER TABLE public.overview_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.overview_entries ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.owner_report_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owners manage own templates" ON public.invoice_v3_templates TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));

ALTER TABLE public.parties ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pc products delete" ON public.price_compare_products FOR DELETE TO authenticated USING (((auth.uid() = user_id) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "pc products insert" ON public.price_compare_products FOR INSERT TO authenticated WITH CHECK ((public.pc_can_access(auth.uid()) AND (auth.uid() = user_id)));

CREATE POLICY "pc products read" ON public.price_compare_products FOR SELECT TO authenticated USING (public.pc_can_access(auth.uid()));

CREATE POLICY "pc products update" ON public.price_compare_products FOR UPDATE TO authenticated USING (public.pc_can_access(auth.uid())) WITH CHECK (public.pc_can_access(auth.uid()));

CREATE POLICY "pc records delete" ON public.price_compare_records FOR DELETE TO authenticated USING (((auth.uid() = user_id) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "pc records insert" ON public.price_compare_records FOR INSERT TO authenticated WITH CHECK ((public.pc_can_access(auth.uid()) AND (auth.uid() = user_id)));

CREATE POLICY "pc records read" ON public.price_compare_records FOR SELECT TO authenticated USING (public.pc_can_access(auth.uid()));

CREATE POLICY "pc records update" ON public.price_compare_records FOR UPDATE TO authenticated USING (public.pc_can_access(auth.uid())) WITH CHECK (public.pc_can_access(auth.uid()));

CREATE POLICY "pm audit read" ON public.purchaser_transaction_audit_logs FOR SELECT TO authenticated USING ((public.pm_has(auth.uid(), 'audit.view'::text) OR ((purchaser_user_id IS NOT NULL) AND public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id))));

CREATE POLICY "pm closings view" ON public.purchaser_ledger_closings FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));

CREATE POLICY "pm day verifications read" ON public.purchaser_day_verifications FOR SELECT TO authenticated USING ((public.pm_day_ok(auth.uid(), shop_id, 'verification.view'::text) OR public.pm_shared_member(auth.uid(), shop_id)));

CREATE POLICY "pm ledger modes read" ON public.purchaser_shop_ledger_modes FOR SELECT TO authenticated USING (false);

COMMENT ON POLICY "pm ledger modes read" ON public.purchaser_shop_ledger_modes IS 'Retired module: no application access; retain historical rows until verified recovery.';

CREATE POLICY "pm ledgers read" ON public.purchaser_daily_ledgers FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));

CREATE POLICY "pm purchases read" ON public.purchaser_purchase_entries FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));

CREATE POLICY "pm requests read" ON public.purchaser_cash_requests FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));

CREATE POLICY "pm returns read" ON public.purchaser_cash_returns FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));

CREATE POLICY "pm shared closings read" ON public.purchaser_ledger_closings FOR SELECT TO authenticated USING (public.pm_shared_ledger_visible(auth.uid(), ledger_id));

CREATE POLICY "pm shared ledgers read" ON public.purchaser_daily_ledgers FOR SELECT TO authenticated USING (((ledger_mode = 'shared'::text) AND public.pm_shared_member(auth.uid(), shop_id)));

CREATE POLICY "pm shared purchases read" ON public.purchaser_purchase_entries FOR SELECT TO authenticated USING (public.pm_shared_ledger_visible(auth.uid(), ledger_id));

CREATE POLICY "pm shared returns read" ON public.purchaser_cash_returns FOR SELECT TO authenticated USING (public.pm_shared_ledger_visible(auth.uid(), ledger_id));

CREATE POLICY "pm shared transfers read" ON public.purchaser_cash_transfers FOR SELECT TO authenticated USING (public.pm_shared_ledger_visible(auth.uid(), ledger_id));

CREATE POLICY "pm shop verifiers read" ON public.purchaser_shop_verifiers FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.pm_is_admin(auth.uid()) OR public.pm_has(auth.uid(), 'verification.manage_verifiers'::text) OR public.pm_has(auth.uid(), 'verification.view'::text)));

CREATE POLICY "pm transfers read" ON public.purchaser_cash_transfers FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));

CREATE POLICY pm_ashops_delete ON public.purchaser_assignment_shops FOR DELETE TO authenticated USING ((public.pm_has(auth.uid(), 'shop_scope.manage'::text) AND (public.pm_is_admin(auth.uid()) OR public.user_can_access_shop(auth.uid(), shop_id))));

CREATE POLICY pm_ashops_insert ON public.purchaser_assignment_shops FOR INSERT TO authenticated WITH CHECK (public.pm_has(auth.uid(), 'shop_scope.manage'::text));

CREATE POLICY pm_ashops_select ON public.purchaser_assignment_shops FOR SELECT TO authenticated USING (((EXISTS ( SELECT 1
   FROM public.purchaser_assignments a
  WHERE ((a.id = purchaser_assignment_shops.assignment_id) AND public.pm_can_see_user(auth.uid(), a.user_id)))) AND (public.pm_is_admin(auth.uid()) OR public.user_can_access_shop(auth.uid(), shop_id))));

CREATE POLICY pm_assign_insert ON public.purchaser_assignments FOR INSERT TO authenticated WITH CHECK (public.pm_has(auth.uid(), 'assignments.create'::text));

CREATE POLICY pm_assign_select ON public.purchaser_assignments FOR SELECT TO authenticated USING (public.pm_can_see_user(auth.uid(), user_id));

CREATE POLICY pm_assign_update ON public.purchaser_assignments FOR UPDATE TO authenticated USING ((public.pm_has(auth.uid(), 'assignments.edit'::text) OR public.pm_has(auth.uid(), 'assignments.deactivate'::text))) WITH CHECK ((public.pm_has(auth.uid(), 'assignments.edit'::text) OR public.pm_has(auth.uid(), 'assignments.deactivate'::text)));

CREATE POLICY pm_mgr_insert ON public.purchaser_manager_mappings FOR INSERT TO authenticated WITH CHECK ((public.pm_has(auth.uid(), 'assignments.edit'::text) OR public.pm_has(auth.uid(), 'assignments.create'::text)));

CREATE POLICY pm_mgr_select ON public.purchaser_manager_mappings FOR SELECT TO authenticated USING (public.pm_can_see_user(auth.uid(), purchaser_user_id));

CREATE POLICY pm_mgr_update ON public.purchaser_manager_mappings FOR UPDATE TO authenticated USING (public.pm_has(auth.uid(), 'assignments.edit'::text)) WITH CHECK (public.pm_has(auth.uid(), 'assignments.edit'::text));

CREATE POLICY pm_settings_select ON public.purchaser_module_settings FOR SELECT TO authenticated USING (public.pm_has(auth.uid(), 'view'::text));

CREATE POLICY pm_settings_update ON public.purchaser_module_settings FOR UPDATE TO authenticated USING (public.pm_has(auth.uid(), 'settings.manage'::text)) WITH CHECK (public.pm_has(auth.uid(), 'settings.manage'::text));

CREATE POLICY pm_ver_insert ON public.purchaser_verifier_mappings FOR INSERT TO authenticated WITH CHECK ((public.pm_has(auth.uid(), 'assignments.edit'::text) OR public.pm_has(auth.uid(), 'assignments.create'::text)));

CREATE POLICY pm_ver_select ON public.purchaser_verifier_mappings FOR SELECT TO authenticated USING (public.pm_can_see_user(auth.uid(), purchaser_user_id));

CREATE POLICY pm_ver_update ON public.purchaser_verifier_mappings FOR UPDATE TO authenticated USING (public.pm_has(auth.uid(), 'assignments.edit'::text)) WITH CHECK (public.pm_has(auth.uid(), 'assignments.edit'::text));

CREATE POLICY "popup admin all" ON public.shop_popup_ads TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "popup public read" ON public.shop_popup_ads FOR SELECT TO authenticated, anon USING (((is_active = true) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

ALTER TABLE public.pos_customer_opening_edits ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.pos_customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pos_customers admin all" ON public.pos_customers TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "pos_customers staff read" ON public.pos_customers FOR SELECT TO authenticated USING ((public.rba_can_manage() OR (public.user_has_any_shop(auth.uid()) AND (public.selected_module_read('store-admin'::text, ARRAY['wholesale.customers.view'::text]) OR public.selected_module_read('shop'::text, ARRAY['shop.view'::text])))));

ALTER TABLE public.pos_opening_stock_history ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.pos_payment_allocations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.pos_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pos_payments admin all" ON public.pos_payments TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "pos_payments sales_delivery insert" ON public.pos_payments FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'sales_delivery'::public.app_role));

CREATE POLICY "pos_payments sales_delivery update" ON public.pos_payments FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'sales_delivery'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'sales_delivery'::public.app_role));

CREATE POLICY "pos_payments staff read" ON public.pos_payments FOR SELECT TO authenticated USING ((public.rba_can_manage() OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.user_has_any_shop(auth.uid())));

ALTER TABLE public.pos_sale_edits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pos_sale_edits admin write" ON public.pos_sale_edits FOR INSERT TO authenticated WITH CHECK (((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)) AND (changed_by = auth.uid())));

CREATE POLICY "pos_sale_edits read" ON public.pos_sale_edits FOR SELECT TO authenticated USING ((public.selected_module_read('store-admin'::text, ARRAY['wholesale.sale.view'::text]) AND (EXISTS ( SELECT 1
   FROM public.shop_sales s
  WHERE ((s.id = pos_sale_edits.sale_id) AND public.rba_read_ok('wholesale.sale'::text, s.created_by))))));

ALTER TABLE public.price_compare_products ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.price_compare_records ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profit_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profit_snapshots admin delete" ON public.profit_snapshots FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR (created_by = auth.uid())));

CREATE POLICY "profit_snapshots insert own" ON public.profit_snapshots FOR INSERT TO authenticated WITH CHECK ((created_by = auth.uid()));

CREATE POLICY "profit_snapshots read own or admin" ON public.profit_snapshots FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR (created_by = auth.uid())));

CREATE POLICY pt_att_del ON public.pt_entry_attachments FOR DELETE TO authenticated USING (public.pt_is_admin());

CREATE POLICY pt_att_ins ON public.pt_entry_attachments FOR INSERT TO authenticated WITH CHECK ((public.pt_is_admin() AND (created_by = auth.uid())));

CREATE POLICY pt_att_sel ON public.pt_entry_attachments FOR SELECT TO authenticated USING (public.pt_is_admin());

ALTER TABLE public.pt_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY pt_audit_admin_sel ON public.pt_audit FOR SELECT TO authenticated USING (public.pt_is_admin());

CREATE POLICY pt_closings_admin_sel ON public.pt_ledger_closings FOR SELECT TO authenticated USING (public.pt_is_admin());

ALTER TABLE public.pt_company_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY pt_company_documents_admin_all ON public.pt_company_documents TO authenticated USING (public.pt_is_admin()) WITH CHECK (public.pt_is_admin());

ALTER TABLE public.pt_daily_ledgers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.pt_day_verifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY pt_day_verifications_admin_insert ON public.pt_day_verifications FOR INSERT TO authenticated WITH CHECK (public.pt_is_admin());

CREATE POLICY pt_day_verifications_admin_select ON public.pt_day_verifications FOR SELECT TO authenticated USING (public.pt_is_admin());

CREATE POLICY pt_day_verifications_admin_update ON public.pt_day_verifications FOR UPDATE TO authenticated USING (public.pt_is_admin());

ALTER TABLE public.pt_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY pt_entries_admin_ins ON public.pt_entries FOR INSERT TO authenticated WITH CHECK (public.pt_is_admin());

CREATE POLICY pt_entries_admin_sel ON public.pt_entries FOR SELECT TO authenticated USING (public.pt_is_admin());

CREATE POLICY pt_entries_admin_upd ON public.pt_entries FOR UPDATE TO authenticated USING (public.pt_is_admin()) WITH CHECK (public.pt_is_admin());

ALTER TABLE public.pt_entry_attachments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.pt_ledger_closings ENABLE ROW LEVEL SECURITY;

CREATE POLICY pt_ledgers_admin_sel ON public.pt_daily_ledgers FOR SELECT TO authenticated USING (public.pt_is_admin());

ALTER TABLE public.pt_report_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY pt_report_templates_owner ON public.pt_report_templates TO authenticated USING (((user_id = auth.uid()) AND public.pt_is_admin())) WITH CHECK (((user_id = auth.uid()) AND public.pt_is_admin()));

ALTER TABLE public.pt_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY pt_settings_admin_sel ON public.pt_settings FOR SELECT TO authenticated USING (public.pt_is_admin());

CREATE POLICY pt_settings_admin_upd ON public.pt_settings FOR UPDATE TO authenticated USING (public.pt_is_admin()) WITH CHECK (public.pt_is_admin());

CREATE POLICY pt_supplier_insert ON public.purchaser_companies FOR INSERT TO authenticated WITH CHECK (public.rba_can_manage());

CREATE POLICY pt_supplier_read ON public.purchaser_companies FOR SELECT TO authenticated USING (public.rba_can_manage());

CREATE POLICY pt_supplier_update ON public.purchaser_companies FOR UPDATE TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

ALTER TABLE public.purchaser_assignment_shops ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_assignments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_cash_requests ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_cash_returns ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_cash_transfers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_companies ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_daily_ledgers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_day_verifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_ledger_closings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_manager_mappings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_module_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_purchase_entries ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_shop_ledger_modes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_shop_verifiers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_transaction_audit_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.purchaser_verifier_mappings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rba gate read sales_returns" ON public.sales_returns AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rba_allows(auth.uid(), 'wholesale.sale_return.view'::text));

CREATE POLICY "rba gate read shop_orders" ON public.shop_orders AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rba_allows(auth.uid(), 'wholesale.orders.view'::text));

CREATE POLICY "rba gate read shop_purchases" ON public.shop_purchases AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rba_read_ok('wholesale.purchase'::text, created_by));

CREATE POLICY "rba gate read shop_sales" ON public.shop_sales AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rba_read_ok('wholesale.sale'::text, created_by));

CREATE POLICY "rba gate read wholesale_expenses" ON public.wholesale_expenses AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rba_read_ok('wholesale.expense'::text, created_by));

CREATE POLICY "rba manage perms" ON public.rba_permissions TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba manage role perms" ON public.rba_role_permissions TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba manage role shops" ON public.rba_user_role_shops TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba manage roles" ON public.rba_roles TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba manage settings" ON public.rba_user_settings TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba manage shops" ON public.rba_user_shops TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba manage user perms" ON public.rba_user_permissions TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba manage user roles" ON public.rba_user_roles TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba pm shops manage" ON public.rba_role_pm_shops TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba pm shops read" ON public.rba_role_pm_shops FOR SELECT TO authenticated USING ((public.rba_can_manage() OR (public.user_can_access_shop(auth.uid(), shop_id) AND (EXISTS ( SELECT 1
   FROM (public.rba_user_roles ur
     JOIN public.rba_roles r ON ((r.id = ur.role_id)))
  WHERE ((ur.role_id = rba_role_pm_shops.role_id) AND (ur.user_id = auth.uid()) AND (ur.status = 'active'::text) AND (r.status = 'active'::text)))))));

CREATE POLICY "rba read logs" ON public.rba_audit_logs FOR SELECT TO authenticated USING (public.rba_can_manage());

CREATE POLICY "rba read own or manage perms" ON public.rba_user_permissions FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.rba_can_manage()));

CREATE POLICY "rba read own or manage role shops" ON public.rba_user_role_shops FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.rba_can_manage()));

CREATE POLICY "rba read own or manage settings" ON public.rba_user_settings FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.rba_can_manage()));

CREATE POLICY "rba read own or manage shops" ON public.rba_user_shops FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.rba_can_manage()));

CREATE POLICY "rba read own or manage user roles" ON public.rba_user_roles FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.rba_can_manage()));

CREATE POLICY "rba read perms" ON public.rba_permissions FOR SELECT TO authenticated USING (public.rba_can_manage());

CREATE POLICY "rba read role perms" ON public.rba_role_permissions FOR SELECT TO authenticated USING ((public.rba_can_manage() OR (EXISTS ( SELECT 1
   FROM public.rba_user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role_id = rba_role_permissions.role_id))))));

CREATE POLICY "rba scope cashier manage" ON public.rba_role_cashier_scope TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba scope cashier read" ON public.rba_role_cashier_scope FOR SELECT TO authenticated USING ((public.rba_can_manage() OR (EXISTS ( SELECT 1
   FROM public.rba_user_roles ur
  WHERE ((ur.id = rba_role_cashier_scope.user_role_id) AND (ur.user_id = auth.uid()))))));

CREATE POLICY "rba scope shop manage" ON public.rba_role_shop_scope TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE POLICY "rba scope shop read" ON public.rba_role_shop_scope FOR SELECT TO authenticated USING ((public.rba_can_manage() OR (EXISTS ( SELECT 1
   FROM public.rba_user_roles ur
  WHERE ((ur.id = rba_role_shop_scope.user_role_id) AND (ur.user_id = auth.uid()))))));

CREATE POLICY "rba scoped read shop_entries" ON public.shop_entries AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rba_can_read_entry2(auth.uid(), entry_type, shop_id, cashier_id, created_by));

CREATE POLICY "rba update shop_entries" ON public.shop_entries FOR UPDATE TO authenticated USING ((public.rba_controlled(auth.uid()) AND public.rba_shop_ok(auth.uid(), shop_id))) WITH CHECK ((public.rba_controlled(auth.uid()) AND public.rba_shop_ok(auth.uid(), shop_id)));

CREATE POLICY "rba vault doc insert" ON public.vault_documents AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.vault_rba_doc_ok('important_papers.documents.create'::text, shop_id, auth.uid()));

CREATE POLICY "rba vault doc read" ON public.vault_documents AS RESTRICTIVE FOR SELECT TO authenticated USING (public.vault_rba_doc_ok('important_papers.documents.view'::text, shop_id, created_by, true));

CREATE POLICY "rba vault doc update" ON public.vault_documents AS RESTRICTIVE FOR UPDATE TO authenticated USING ((public.vault_rba_doc_ok('important_papers.documents.edit'::text, shop_id, created_by, true) OR public.vault_rba_doc_ok('important_papers.documents.delete'::text, shop_id, created_by, true) OR public.vault_rba_doc_ok('important_papers.attachment.replace'::text, shop_id, created_by) OR public.vault_rba_doc_ok('important_papers.attachment.upload'::text, shop_id, created_by)));

CREATE POLICY "rba write logs" ON public.rba_audit_logs FOR INSERT TO authenticated WITH CHECK (public.rba_can_manage());

ALTER TABLE public.rba_audit_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_permissions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_role_cashier_scope ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_role_permissions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_role_pm_shops ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_role_shop_scope ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_roles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_user_permissions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_user_role_shops ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_user_roles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_user_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rba_user_shops ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read categories staff" ON public.salesman_expense_categories FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.user_has_any_shop(auth.uid()) OR public.rba_controlled(auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.user_roles r
  WHERE (r.user_id = auth.uid())))));

CREATE POLICY "read own employee" ON public.employees FOR SELECT TO authenticated USING ((user_id = auth.uid()));

CREATE POLICY "read wh expense categories" ON public.wholesale_expense_categories FOR SELECT TO authenticated USING (true);

CREATE POLICY "read wh expenses" ON public.wholesale_expenses FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'accountant'::public.app_role) OR ((created_by = auth.uid()) AND ((NOT public.sd_is_restricted(auth.uid())) OR public.sd_can('allow_expense'::text)))));

CREATE POLICY returns_delete_admin ON public.cash_returns FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY returns_insert ON public.cash_returns FOR INSERT TO authenticated WITH CHECK (((auth.uid() = created_by) AND (auth.uid() = from_user)));

CREATE POLICY returns_select ON public.cash_returns FOR SELECT TO authenticated USING ((public.user_can_access_shop(auth.uid(), shop_id) AND ((auth.uid() = from_user) OR (auth.uid() = to_user) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'accountant'::public.app_role))));

CREATE POLICY returns_update ON public.cash_returns FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR (auth.uid() = created_by)));

ALTER TABLE public.sale_line_costs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.sales_return_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.sales_returns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "salesman creates own deposits" ON public.salesman_cash_deposits FOR INSERT TO authenticated WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY "salesman creates own expenses" ON public.salesman_expenses FOR INSERT TO authenticated WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY "salesman creates own requests" ON public.salesman_stock_requests FOR INSERT TO authenticated WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY "salesman creates own returns" ON public.salesman_stock_returns FOR INSERT TO authenticated WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY "salesman deletes own pending deposits" ON public.salesman_cash_deposits FOR DELETE TO authenticated USING ((((salesman_id = auth.uid()) AND (status = 'pending'::text)) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman deletes own pending expenses" ON public.salesman_expenses FOR DELETE TO authenticated USING ((((salesman_id = auth.uid()) AND (status = 'pending'::text)) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman deletes own sales" ON public.salesman_sales FOR DELETE TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman edits own pending deposits" ON public.salesman_cash_deposits FOR UPDATE TO authenticated USING ((((salesman_id = auth.uid()) AND (status = 'pending'::text)) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((((salesman_id = auth.uid()) AND (status = 'pending'::text)) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman edits own pending expenses" ON public.salesman_expenses FOR UPDATE TO authenticated USING ((((salesman_id = auth.uid()) AND (status = 'pending'::text)) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK ((((salesman_id = auth.uid()) AND (status = 'pending'::text)) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman inserts own sales" ON public.salesman_sales FOR INSERT TO authenticated WITH CHECK (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "salesman reads own deposits" ON public.salesman_cash_deposits FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman reads own expenses" ON public.salesman_expenses FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman reads own movements" ON public.salesman_stock_movements FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman reads own requests" ON public.salesman_stock_requests FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman reads own returns" ON public.salesman_stock_returns FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman reads own stock" ON public.salesman_stock FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY "salesman sees own sales" ON public.salesman_sales FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "salesman updates own sales" ON public.salesman_sales FOR UPDATE TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

ALTER TABLE public.salesman_cash_deposits ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_customer_assignments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_daily_routes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_expense_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_expenses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_gallery_permissions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_gallery_photos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_location_status ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_locations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_payments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_personal_products ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_personal_sale_lines ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_personal_stock_movements ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_sale_drafts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_sale_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_sales ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_settings_audit ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_stock ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_stock_movements ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_stock_requests ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_stock_returns ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.salesman_targets ENABLE ROW LEVEL SECURITY;

CREATE POLICY sc_adj_insert_admin ON public.stock_count_adjustments FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY sc_adj_select ON public.stock_count_adjustments FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.stock_count_sessions s
  WHERE ((s.id = stock_count_adjustments.session_id) AND public.user_can_access_shop(auth.uid(), s.shop_id)))));

CREATE POLICY sc_items_all ON public.stock_count_items TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.stock_count_sessions s
  WHERE ((s.id = stock_count_items.session_id) AND public.user_can_access_shop(auth.uid(), s.shop_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.stock_count_sessions s
  WHERE ((s.id = stock_count_items.session_id) AND public.user_can_access_shop(auth.uid(), s.shop_id)))));

CREATE POLICY sc_sessions_delete ON public.stock_count_sessions FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY sc_sessions_insert ON public.stock_count_sessions FOR INSERT TO authenticated WITH CHECK (public.user_can_access_shop(auth.uid(), shop_id));

CREATE POLICY sc_sessions_select ON public.stock_count_sessions FOR SELECT TO authenticated USING (public.user_can_access_shop(auth.uid(), shop_id));

CREATE POLICY sc_sessions_update ON public.stock_count_sessions FOR UPDATE TO authenticated USING (public.user_can_access_shop(auth.uid(), shop_id)) WITH CHECK (public.user_can_access_shop(auth.uid(), shop_id));

CREATE POLICY "scoped delete txn" ON public.transactions FOR DELETE TO authenticated USING ((((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "scoped insert cashiers" ON public.cashiers FOR INSERT TO authenticated WITH CHECK (((auth.uid() = created_by) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "scoped insert employees" ON public.employees FOR INSERT TO authenticated WITH CHECK (((auth.uid() = created_by) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "scoped insert shop_entries" ON public.shop_entries FOR INSERT TO authenticated WITH CHECK (((auth.uid() = created_by) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "scoped insert txn" ON public.transactions FOR INSERT TO authenticated WITH CHECK (((auth.uid() = created_by) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "scoped read cashiers" ON public.cashiers FOR SELECT TO authenticated USING (public.user_can_access_shop(auth.uid(), shop_id));

CREATE POLICY "scoped read company_transactions" ON public.company_transactions FOR SELECT TO authenticated USING (((created_by = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.rba_can_manage() OR public.user_has_any_shop(auth.uid())));

CREATE POLICY "scoped read employees" ON public.employees FOR SELECT TO authenticated USING (public.user_can_access_shop(auth.uid(), shop_id));

CREATE POLICY "scoped read entity_history" ON public.entity_history FOR SELECT TO authenticated USING (((changed_by = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.rba_can_manage()));

CREATE POLICY "scoped read rba_roles" ON public.rba_roles FOR SELECT TO authenticated USING ((public.rba_can_manage() OR public.has_role(auth.uid(), 'admin'::public.app_role) OR (EXISTS ( SELECT 1
   FROM public.rba_user_roles ur
  WHERE ((ur.role_id = rba_roles.id) AND (ur.user_id = auth.uid()) AND (ur.status = 'active'::text))))));

CREATE POLICY "scoped read shop_entries" ON public.shop_entries FOR SELECT TO authenticated USING (public.user_can_access_shop(auth.uid(), shop_id));

CREATE POLICY "scoped read shops" ON public.shops FOR SELECT TO authenticated USING (public.user_can_access_shop(auth.uid(), id));

CREATE POLICY "scoped read txn" ON public.transactions FOR SELECT TO authenticated USING (public.user_can_access_shop(auth.uid(), shop_id));

CREATE POLICY "scoped update cashiers" ON public.cashiers FOR UPDATE TO authenticated USING ((((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "scoped update employees" ON public.employees FOR UPDATE TO authenticated USING ((((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "scoped update shop_entries" ON public.shop_entries FOR UPDATE TO authenticated USING ((((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "scoped update txn" ON public.transactions FOR UPDATE TO authenticated USING ((((auth.uid() = created_by) OR public.has_role(auth.uid(), 'admin'::public.app_role)) AND public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY "sd restrict other sales" ON public.shop_sales AS RESTRICTIVE FOR SELECT TO authenticated USING (((NOT public.sd_is_restricted(auth.uid())) OR (created_by = auth.uid()) OR public.sd_can('view_other_sales'::text)));

CREATE POLICY "self insert profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((auth.uid() = id));

CREATE POLICY "self or admin read profiles" ON public.profiles FOR SELECT TO authenticated USING (((auth.uid() = id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "self or admin read roles" ON public.user_roles FOR SELECT TO authenticated USING (((auth.uid() = user_id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "self or admin read user_shop_access" ON public.user_shop_access FOR SELECT TO authenticated USING (((auth.uid() = user_id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));

CREATE POLICY "self update profile" ON public.profiles FOR UPDATE TO authenticated USING ((auth.uid() = id));

CREATE POLICY sgp_admin_delete ON public.salesman_gallery_permissions FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY sgp_own_insert ON public.salesman_gallery_permissions FOR INSERT TO authenticated WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY sgp_own_select ON public.salesman_gallery_permissions FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY sgp_own_update ON public.salesman_gallery_permissions FOR UPDATE TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role))) WITH CHECK (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY sgph_delete ON public.salesman_gallery_photos FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

CREATE POLICY sgph_own_insert ON public.salesman_gallery_photos FOR INSERT TO authenticated WITH CHECK ((salesman_id = auth.uid()));

CREATE POLICY sgph_select ON public.salesman_gallery_photos FOR SELECT TO authenticated USING (((salesman_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'super_admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

ALTER TABLE public.shop_ad_popup ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop_ad_popup admin insert" ON public.shop_ad_popup FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));

CREATE POLICY "shop_ad_popup admin update" ON public.shop_ad_popup FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role))) WITH CHECK ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)));
