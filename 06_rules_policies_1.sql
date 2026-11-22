SET check_function_bodies = false;
SET client_min_messages = warning;
SELECT pg_catalog.set_config('search_path', '', false);

COMMENT ON FUNCTION public.cash_handover_log() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.cf_can_verify(_user uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.cf_is_locked(_shop_id uuid, _day date) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.cf_touch_updated() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.cleanup_recycle_bin(_days integer) IS 'Server-only legacy cleanup. Direct application-user execution is revoked; generic permanent purge remains unavailable pending verified recovery and dependency testing.';

COMMENT ON FUNCTION public.inspect_module_deletion_scope(_tables text[]) IS 'Read-only administrator diagnostics; catalog inspection is not a successful isolated restore or deletion test. No deletion execution is provided.';

COMMENT ON FUNCTION public.pm_add_purchase(_shop uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_add_purchase_for(_purchaser uuid, _shop uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_add_purchase_v2(_purchaser uuid, _shop uuid, _date date, _company uuid, _amount bigint, _payment text, _bank_ref text, _invoice_number text, _invoice_path text, _notes text, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_admin_confirm_transfer(_id uuid, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_admin_own_fund(_shop uuid, _amount bigint, _source text, _reference text, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_admin_own_ledger(_shop uuid, _date date, _create boolean) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_admin_own_return(_shop uuid, _date date, _amount bigint, _destination text, _reference text, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_admin_record_return(_purchaser uuid, _shop uuid, _date date, _amount bigint, _reason text, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_admin_resolve_return(_id uuid, _action text, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_all_keys() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_assign_guard() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_audit(_entity text, _id uuid, _action text, _p uuid, _shop uuid, _old jsonb, _new jsonb, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_balance(_purchaser uuid, _shop uuid, _date date) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_bulk_verify(_ids uuid[], _override_reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_can_see_user(_viewer uuid, _subject uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_can_verify(_uid uuid, _p uuid, _shop uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_can_view_ledger(_uid uuid, _p uuid, _shop uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_can_view_ledger_base(_uid uuid, _p uuid, _shop uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_cancel_return(_id uuid, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_cancel_transfer(_id uuid, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_cash_own_shops() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_check_overdue(_p uuid, _shop uuid, _ledger uuid, _entity text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_close_day(_ledger uuid, _note text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_close_request(_id uuid, _status text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_company_guard() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_day_counts(_shop uuid, _date date) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_day_ok(_uid uuid, _shop uuid, _key text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_day_verification(_shop uuid, _date date) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_edit_purchase(_id uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_edit_purchase_v2(_id uuid, _company uuid, _amount bigint, _payment text, _bank_ref text, _invoice_number text, _invoice_path text, _notes text, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_final_verify_day(_shop uuid, _date date, _image text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_give_cash(_purchaser uuid, _shop uuid, _amount bigint, _note text, _reference text, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_has(_uid uuid, _key text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_has_resp(_uid uuid, _resp text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_is_admin(_uid uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_ledger_close_check(_ledger uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_ledger_has_movements(_ledger uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_ledger_lock_guard() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_ledger_status(_ledger uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_ledger_totals(_ledger uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_list_shops() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_list_users() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_lock_ledger(_p uuid, _shop uuid, _date date, _create boolean) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_mapping_guard() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_my_access() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_overdue_date(_p uuid, _shop uuid, _date date) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_purchaser_shop_ok(_p uuid, _shop uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_reopen_day(_ledger uuid, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_reopen_day_verification(_shop uuid, _date date, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_request_cash(_shop uuid, _manager uuid, _amount bigint, _note text, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_respond_transfer(_id uuid, _action text, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_review_return(_id uuid, _counted bigint, _note text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_role_shop_ok(_uid uuid, _key text, _shop uuid, _kind text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_role_shops(_uid uuid, _key text, _kind text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_self_receive(_purchaser uuid, _shop uuid, _date date, _source text, _from_user uuid, _source_note text, _amount bigint, _reference text, _notes text, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_set_shop_ledger_mode(_shop uuid, _shared boolean) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_set_shop_verifier(_shop uuid, _user uuid, _on boolean) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_shared_ledger_visible(_uid uuid, _ledger uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_shared_member(_uid uuid, _shop uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_shop_guard() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_shop_shared(_shop uuid, _date date) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_shop_verifier(_uid uuid, _shop uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_submit_return(_shop uuid, _date date, _manager uuid, _amount bigint, _note text, _reference text, _replaces uuid, _idem uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_today() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_touch() IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_typed_create(_uid uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_user_shop_ok(_user uuid, _shop uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_verify_cash(_id uuid, _approve boolean, _note text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_verify_one(_id uuid, _action text, _reason text, _override boolean) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_verify_scope(_uid uuid, _shop uuid) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pm_void_purchase(_id uuid, _reason text) IS 'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.';

COMMENT ON FUNCTION public.pt_close_day(_ledger uuid, _note text) IS 'Closing preserves actual remaining cash as historical information, never carries it forward or creates settlement entries.';

COMMENT ON COLUMN public.pt_entries.cash_paid_halalas IS 'Explicit split cash funded from PT shop/date cash. NULL uses legacy payment mapping; historical rows are not backfilled.';

COMMENT ON COLUMN public.pt_entries.bank_paid_halalas IS 'PT bank-paid tender accounting only; no duplicate posting to unrelated banking modules.';

COMMENT ON COLUMN public.pt_entries.outstanding_due_halalas IS 'Supplier invoice payable, not VAT payable. No settlement workflow is introduced.';

COMMENT ON FUNCTION public.selected_module_read(_page text, _keys text[]) IS 'Caller-only read adapter over existing dynamic permissions and legacy page grants/defaults; creates no permission assignments.';

COMMENT ON TABLE public.app_admin_operation_attempts IS 'Private durable rate limits for future verified recovery/deletion operations; not browser-readable.';

COMMENT ON COLUMN public.app_settings.cf_require_attachment IS 'DEPRECATED: retired Finance Workflow setting; retained pending verified backup.';

COMMENT ON COLUMN public.app_settings.presentation_preferences IS 'Presentation-only global defaults; never changes stored currency, business dates or accounting.';

COMMENT ON TABLE public.cash_flow_cash_in IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.cash_flow_day_locks IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.cash_flow_purchases IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.cash_handovers IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.cash_returns IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.cf_activity_log IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.cf_closing_proofs IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.cf_purchase_attachments IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.pos_payment_allocations IS 'Immutable receipt allocation history; plain record UUIDs intentionally retain evidence after source deletion. Historical allocations are not inferred.';

COMMENT ON TABLE public.purchaser_assignment_shops IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_assignments IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_cash_requests IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_cash_returns IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_cash_transfers IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_companies IS 'ACTIVE: Purchase Tax supplier master; supplier identities and documents must be preserved.';

COMMENT ON TABLE public.purchaser_daily_ledgers IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_day_verifications IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_ledger_closings IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_manager_mappings IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_module_settings IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_purchase_entries IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_shop_ledger_modes IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_shop_verifiers IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_transaction_audit_logs IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.purchaser_verifier_mappings IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.rba_permissions IS 'Rules By Ahsan permission registry (synced from the app registry).';

COMMENT ON TABLE public.rba_role_permissions IS 'Rules By Ahsan: permission keys granted to a role.';

COMMENT ON TABLE public.rba_role_pm_shops IS 'DEPRECATED: retired module; historical data retained pending verified restorable backup.';

COMMENT ON TABLE public.rba_roles IS 'Rules By Ahsan dynamic roles (names never drive logic).';

COMMENT ON TABLE public.rba_user_permissions IS 'DEPRECATED: replaced by role permissions (rba_role_permissions).';

COMMENT ON TABLE public.rba_user_role_shops IS 'DEPRECATED: replaced by rba_role_shop_scope.';

COMMENT ON TABLE public.rba_user_roles IS 'Rules By Ahsan: role assignment; scope in rba_role_shop_scope / rba_role_cashier_scope.';

COMMENT ON TABLE public.rba_user_shops IS 'DEPRECATED: replaced by rba_role_shop_scope.';

ALTER SEQUENCE public.shop_orders_order_number_seq OWNED BY public.shop_orders.order_number;

COMMENT ON COLUMN public.shops.name_en IS 'Optional English shop name; stored separately from the Arabic name.';

COMMENT ON COLUMN public.shops.name_ar IS 'Optional Arabic shop name (RTL); never auto-overwritten from the English name.';

COMMENT ON COLUMN public.shops.invoice_name_en IS 'Optional invoice display override; falls back to shop identity when empty.';

COMMENT ON COLUMN public.shops.internal_notes IS 'Internal-only notes; never shown on invoices or customer-facing screens.';

COMMENT ON VIEW public.v_cash_holders IS 'DEPRECATED: retired module; data/schema retained pending verified restorable backup.';

COMMENT ON VIEW public.v_cash_reconciliation IS 'DEPRECATED: retired module; data/schema retained pending verified restorable backup.';

ALTER TABLE ONLY public.ai_scans
    ADD CONSTRAINT ai_scans_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.app_admin_operation_attempts
    ADD CONSTRAINT app_admin_operation_attempts_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.app_operation_audit
    ADD CONSTRAINT app_operation_audit_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.app_user_connections
    ADD CONSTRAINT app_user_connections_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.app_user_connections
    ADD CONSTRAINT app_user_connections_user_id_connector_id_key UNIQUE (user_id, connector_id);

ALTER TABLE ONLY public.app_user_preferences
    ADD CONSTRAINT app_user_preferences_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.cash_flow_cash_in
    ADD CONSTRAINT cash_flow_cash_in_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cash_flow_day_locks
    ADD CONSTRAINT cash_flow_day_locks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cash_flow_day_locks
    ADD CONSTRAINT cash_flow_day_locks_shop_id_day_date_key UNIQUE (shop_id, day_date);

ALTER TABLE ONLY public.cash_flow_purchases
    ADD CONSTRAINT cash_flow_purchases_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cash_handovers
    ADD CONSTRAINT cash_handovers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cash_in_hand_snapshots
    ADD CONSTRAINT cash_in_hand_snapshots_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cash_returns
    ADD CONSTRAINT cash_returns_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cashiers
    ADD CONSTRAINT cashiers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_name_txn_type_key UNIQUE (name, txn_type);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cf_activity_log
    ADD CONSTRAINT cf_activity_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cf_closing_proofs
    ADD CONSTRAINT cf_closing_proofs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cf_purchase_attachments
    ADD CONSTRAINT cf_purchase_attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.company_aliases
    ADD CONSTRAINT company_aliases_alias_normalized_canonical_key UNIQUE (alias_normalized, canonical);

ALTER TABLE ONLY public.company_aliases
    ADD CONSTRAINT company_aliases_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.company_opening_balances
    ADD CONSTRAINT company_opening_balances_month_key UNIQUE (month);

ALTER TABLE ONLY public.company_opening_balances
    ADD CONSTRAINT company_opening_balances_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.company_transactions
    ADD CONSTRAINT company_transactions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.daily_closings
    ADD CONSTRAINT daily_closings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.employee_entries
    ADD CONSTRAINT employee_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.employee_expense_categories
    ADD CONSTRAINT employee_expense_categories_name_key UNIQUE (name);

ALTER TABLE ONLY public.employee_expense_categories
    ADD CONSTRAINT employee_expense_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.employee_expenses
    ADD CONSTRAINT employee_expenses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.employee_wallets
    ADD CONSTRAINT employee_wallets_employee_id_key UNIQUE (employee_id);

ALTER TABLE ONLY public.employee_wallets
    ADD CONSTRAINT employee_wallets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_user_id_key UNIQUE (user_id);

ALTER TABLE ONLY public.entity_history
    ADD CONSTRAINT entity_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.entry_warning_log
    ADD CONSTRAINT entry_warning_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.erp_user_credentials
    ADD CONSTRAINT erp_user_credentials_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.gs_oauth_pending
    ADD CONSTRAINT gs_oauth_pending_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.gs_report_delivery_tickets
    ADD CONSTRAINT gs_report_delivery_tickets_pkey PRIMARY KEY (token_hash);

ALTER TABLE ONLY public.gs_sync_jobs
    ADD CONSTRAINT gs_sync_jobs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gs_sync_sources
    ADD CONSTRAINT gs_sync_sources_pkey PRIMARY KEY (table_name);

ALTER TABLE ONLY public.gs_sync_sources
    ADD CONSTRAINT gs_sync_sources_title_key UNIQUE (title);

ALTER TABLE ONLY public.gs_sync_targets
    ADD CONSTRAINT gs_sync_targets_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.gs_sync_targets
    ADD CONSTRAINT gs_sync_targets_spreadsheet_id_key UNIQUE (spreadsheet_id);

ALTER TABLE ONLY public.inventory_layers
    ADD CONSTRAINT inventory_layers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.invoice_settings
    ADD CONSTRAINT invoice_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.invoice_v3_templates
    ADD CONSTRAINT invoice_v3_templates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.monthly_closings
    ADD CONSTRAINT monthly_closings_month_key UNIQUE (month);

ALTER TABLE ONLY public.monthly_closings
    ADD CONSTRAINT monthly_closings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.monthly_snapshots
    ADD CONSTRAINT monthly_snapshots_month_unique UNIQUE (month);

ALTER TABLE ONLY public.monthly_snapshots
    ADD CONSTRAINT monthly_snapshots_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notification_email_log
    ADD CONSTRAINT notification_email_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notification_recipients
    ADD CONSTRAINT notification_recipients_email_key UNIQUE (email);

ALTER TABLE ONLY public.notification_recipients
    ADD CONSTRAINT notification_recipients_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notification_templates
    ADD CONSTRAINT notification_templates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notification_tokens
    ADD CONSTRAINT notification_tokens_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notification_tokens
    ADD CONSTRAINT notification_tokens_token_key UNIQUE (token);

ALTER TABLE ONLY public.overview_categories
    ADD CONSTRAINT overview_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.overview_entries
    ADD CONSTRAINT overview_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.owner_report_snapshots
    ADD CONSTRAINT owner_report_snapshots_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.parties
    ADD CONSTRAINT parties_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pos_customer_opening_edits
    ADD CONSTRAINT pos_customer_opening_edits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pos_customers
    ADD CONSTRAINT pos_customers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pos_opening_stock_history
    ADD CONSTRAINT pos_opening_stock_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pos_payment_allocations
    ADD CONSTRAINT pos_payment_allocations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pos_payments
    ADD CONSTRAINT pos_payments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pos_sale_edits
    ADD CONSTRAINT pos_sale_edits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.price_compare_products
    ADD CONSTRAINT price_compare_products_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.price_compare_records
    ADD CONSTRAINT price_compare_records_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profit_snapshots
    ADD CONSTRAINT profit_snapshots_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pt_audit
    ADD CONSTRAINT pt_audit_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pt_company_documents
    ADD CONSTRAINT pt_company_documents_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pt_daily_ledgers
    ADD CONSTRAINT pt_daily_ledgers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pt_daily_ledgers
    ADD CONSTRAINT pt_daily_ledgers_shop_id_business_date_key UNIQUE (shop_id, business_date);

ALTER TABLE ONLY public.pt_day_verifications
    ADD CONSTRAINT pt_day_verifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pt_entries
    ADD CONSTRAINT pt_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pt_entry_attachments
    ADD CONSTRAINT pt_entry_attachments_path_key UNIQUE (path);

ALTER TABLE ONLY public.pt_entry_attachments
    ADD CONSTRAINT pt_entry_attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pt_ledger_closings
    ADD CONSTRAINT pt_ledger_closings_ledger_id_version_key UNIQUE (ledger_id, version);

ALTER TABLE ONLY public.pt_ledger_closings
    ADD CONSTRAINT pt_ledger_closings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pt_report_templates
    ADD CONSTRAINT pt_report_templates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pt_settings
    ADD CONSTRAINT pt_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_assignment_shops
    ADD CONSTRAINT purchaser_assignment_shops_pkey PRIMARY KEY (assignment_id, shop_id);

ALTER TABLE ONLY public.purchaser_assignments
    ADD CONSTRAINT purchaser_assignments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_cash_requests
    ADD CONSTRAINT purchaser_cash_requests_idempotency_key_key UNIQUE (idempotency_key);

ALTER TABLE ONLY public.purchaser_cash_requests
    ADD CONSTRAINT purchaser_cash_requests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_cash_returns
    ADD CONSTRAINT purchaser_cash_returns_idempotency_key_key UNIQUE (idempotency_key);

ALTER TABLE ONLY public.purchaser_cash_returns
    ADD CONSTRAINT purchaser_cash_returns_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_cash_transfers
    ADD CONSTRAINT purchaser_cash_transfers_idempotency_key_key UNIQUE (idempotency_key);

ALTER TABLE ONLY public.purchaser_cash_transfers
    ADD CONSTRAINT purchaser_cash_transfers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_companies
    ADD CONSTRAINT purchaser_companies_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_daily_ledgers
    ADD CONSTRAINT purchaser_daily_ledgers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_daily_ledgers
    ADD CONSTRAINT purchaser_daily_ledgers_purchaser_user_id_shop_id_business__key UNIQUE (purchaser_user_id, shop_id, business_date);

ALTER TABLE ONLY public.purchaser_day_verifications
    ADD CONSTRAINT purchaser_day_verifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_day_verifications
    ADD CONSTRAINT purchaser_day_verifications_shop_id_business_date_revision_key UNIQUE (shop_id, business_date, revision);

ALTER TABLE ONLY public.purchaser_ledger_closings
    ADD CONSTRAINT purchaser_ledger_closings_ledger_id_version_key UNIQUE (ledger_id, version);

ALTER TABLE ONLY public.purchaser_ledger_closings
    ADD CONSTRAINT purchaser_ledger_closings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_manager_mappings
    ADD CONSTRAINT purchaser_manager_mappings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_module_settings
    ADD CONSTRAINT purchaser_module_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_purchase_entries
    ADD CONSTRAINT purchaser_purchase_entries_idempotency_key_key UNIQUE (idempotency_key);

ALTER TABLE ONLY public.purchaser_purchase_entries
    ADD CONSTRAINT purchaser_purchase_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_shop_ledger_modes
    ADD CONSTRAINT purchaser_shop_ledger_modes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_shop_verifiers
    ADD CONSTRAINT purchaser_shop_verifiers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_shop_verifiers
    ADD CONSTRAINT purchaser_shop_verifiers_shop_id_user_id_key UNIQUE (shop_id, user_id);

ALTER TABLE ONLY public.purchaser_transaction_audit_logs
    ADD CONSTRAINT purchaser_transaction_audit_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchaser_verifier_mappings
    ADD CONSTRAINT purchaser_verifier_mappings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_audit_logs
    ADD CONSTRAINT rba_audit_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_permissions
    ADD CONSTRAINT rba_permissions_permission_key_key UNIQUE (permission_key);

ALTER TABLE ONLY public.rba_permissions
    ADD CONSTRAINT rba_permissions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_role_cashier_scope
    ADD CONSTRAINT rba_role_cashier_scope_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_role_cashier_scope
    ADD CONSTRAINT rba_role_cashier_scope_user_role_id_cashier_id_key UNIQUE (user_role_id, cashier_id);

ALTER TABLE ONLY public.rba_role_permissions
    ADD CONSTRAINT rba_role_permissions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_role_permissions
    ADD CONSTRAINT rba_role_permissions_role_id_permission_key_key UNIQUE (role_id, permission_key);

ALTER TABLE ONLY public.rba_role_pm_shops
    ADD CONSTRAINT rba_role_pm_shops_pkey PRIMARY KEY (role_id, shop_id, kind);

ALTER TABLE ONLY public.rba_role_shop_scope
    ADD CONSTRAINT rba_role_shop_scope_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_role_shop_scope
    ADD CONSTRAINT rba_role_shop_scope_user_role_id_shop_id_key UNIQUE (user_role_id, shop_id);

ALTER TABLE ONLY public.rba_roles
    ADD CONSTRAINT rba_roles_name_key UNIQUE (name);

ALTER TABLE ONLY public.rba_roles
    ADD CONSTRAINT rba_roles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_user_permissions
    ADD CONSTRAINT rba_user_permissions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_user_permissions
    ADD CONSTRAINT rba_user_permissions_user_id_permission_key_key UNIQUE (user_id, permission_key);

ALTER TABLE ONLY public.rba_user_role_shops
    ADD CONSTRAINT rba_user_role_shops_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_user_role_shops
    ADD CONSTRAINT rba_user_role_shops_user_id_role_id_shop_id_key UNIQUE (user_id, role_id, shop_id);

ALTER TABLE ONLY public.rba_user_roles
    ADD CONSTRAINT rba_user_roles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_user_roles
    ADD CONSTRAINT rba_user_roles_user_id_role_id_key UNIQUE (user_id, role_id);

ALTER TABLE ONLY public.rba_user_settings
    ADD CONSTRAINT rba_user_settings_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.rba_user_shops
    ADD CONSTRAINT rba_user_shops_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rba_user_shops
    ADD CONSTRAINT rba_user_shops_user_id_shop_id_key UNIQUE (user_id, shop_id);

ALTER TABLE ONLY public.sale_line_costs
    ADD CONSTRAINT sale_line_costs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sale_line_costs
    ADD CONSTRAINT sale_line_costs_sale_table_sale_id_line_key_key UNIQUE (sale_table, sale_id, line_key);

ALTER TABLE ONLY public.sales_return_items
    ADD CONSTRAINT sales_return_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sales_returns
    ADD CONSTRAINT sales_returns_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_cash_deposits
    ADD CONSTRAINT salesman_cash_deposits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_customer_assignments
    ADD CONSTRAINT salesman_customer_assignments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_customer_assignments
    ADD CONSTRAINT salesman_customer_assignments_salesman_id_party_id_key UNIQUE (salesman_id, party_id);

ALTER TABLE ONLY public.salesman_daily_routes
    ADD CONSTRAINT salesman_daily_routes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_daily_routes
    ADD CONSTRAINT salesman_daily_routes_user_id_route_date_key UNIQUE (user_id, route_date);

ALTER TABLE ONLY public.salesman_expense_categories
    ADD CONSTRAINT salesman_expense_categories_key_key UNIQUE (key);

ALTER TABLE ONLY public.salesman_expense_categories
    ADD CONSTRAINT salesman_expense_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_expenses
    ADD CONSTRAINT salesman_expenses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_gallery_permissions
    ADD CONSTRAINT salesman_gallery_permissions_pkey PRIMARY KEY (salesman_id);

ALTER TABLE ONLY public.salesman_gallery_photos
    ADD CONSTRAINT salesman_gallery_photos_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_location_status
    ADD CONSTRAINT salesman_location_status_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.salesman_locations
    ADD CONSTRAINT salesman_locations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_notifications
    ADD CONSTRAINT salesman_notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_payments
    ADD CONSTRAINT salesman_payments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_personal_products
    ADD CONSTRAINT salesman_personal_products_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_personal_sale_lines
    ADD CONSTRAINT salesman_personal_sale_lines_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_personal_stock_movements
    ADD CONSTRAINT salesman_personal_stock_movements_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_sale_drafts
    ADD CONSTRAINT salesman_sale_drafts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_sale_items
    ADD CONSTRAINT salesman_sale_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_sales
    ADD CONSTRAINT salesman_sales_invoice_number_key UNIQUE (invoice_number);

ALTER TABLE ONLY public.salesman_sales
    ADD CONSTRAINT salesman_sales_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_settings_audit
    ADD CONSTRAINT salesman_settings_audit_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_stock_movements
    ADD CONSTRAINT salesman_stock_movements_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_stock
    ADD CONSTRAINT salesman_stock_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_stock_requests
    ADD CONSTRAINT salesman_stock_requests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_stock_returns
    ADD CONSTRAINT salesman_stock_returns_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_stock
    ADD CONSTRAINT salesman_stock_salesman_id_product_id_key UNIQUE (salesman_id, product_id);

ALTER TABLE ONLY public.salesman_stock
    ADD CONSTRAINT salesman_stock_unique_product UNIQUE (salesman_id, product_id);

ALTER TABLE ONLY public.salesman_targets
    ADD CONSTRAINT salesman_targets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.salesman_targets
    ADD CONSTRAINT salesman_targets_salesman_id_month_key UNIQUE (salesman_id, month);

ALTER TABLE ONLY public.shop_ad_popup
    ADD CONSTRAINT shop_ad_popup_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_ads
    ADD CONSTRAINT shop_ads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_banners
    ADD CONSTRAINT shop_banners_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_categories
    ADD CONSTRAINT shop_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_entries
    ADD CONSTRAINT shop_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_notifications
    ADD CONSTRAINT shop_notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_orders
    ADD CONSTRAINT shop_orders_order_number_key UNIQUE (order_number);

ALTER TABLE ONLY public.shop_orders
    ADD CONSTRAINT shop_orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_popup_ads
    ADD CONSTRAINT shop_popup_ads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_products
    ADD CONSTRAINT shop_products_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_purchases
    ADD CONSTRAINT shop_purchases_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_sales
    ADD CONSTRAINT shop_sales_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_visit_v2_records
    ADD CONSTRAINT shop_visit_v2_records_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shop_visits
    ADD CONSTRAINT shop_visits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shops
    ADD CONSTRAINT shops_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_count_adjustments
    ADD CONSTRAINT stock_count_adjustments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_count_items
    ADD CONSTRAINT stock_count_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_count_items
    ADD CONSTRAINT stock_count_items_session_id_product_id_key UNIQUE (session_id, product_id);

ALTER TABLE ONLY public.stock_count_sessions
    ADD CONSTRAINT stock_count_sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_transfer_audit
    ADD CONSTRAINT stock_transfer_audit_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT stock_transfer_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_transfer_no_key UNIQUE (transfer_no);

ALTER TABLE ONLY public.sub_categories
    ADD CONSTRAINT sub_categories_category_id_name_key UNIQUE (category_id, name);

ALTER TABLE ONLY public.sub_categories
    ADD CONSTRAINT sub_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_page_access
    ADD CONSTRAINT user_page_access_pkey PRIMARY KEY (user_id, page_key);

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);

ALTER TABLE ONLY public.user_shop_access
    ADD CONSTRAINT user_shop_access_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_shop_access
    ADD CONSTRAINT user_shop_access_user_id_shop_id_key UNIQUE (user_id, shop_id);

ALTER TABLE ONLY public.vault_actions
    ADD CONSTRAINT vault_actions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.vault_categories
    ADD CONSTRAINT vault_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.vault_document_versions
    ADD CONSTRAINT vault_document_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.vault_documents
    ADD CONSTRAINT vault_documents_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.vault_favorites
    ADD CONSTRAINT vault_favorites_pkey PRIMARY KEY (user_id, document_id);

ALTER TABLE ONLY public.vault_folders
    ADD CONSTRAINT vault_folders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.vault_transactions
    ADD CONSTRAINT vault_transactions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.warehouse_items
    ADD CONSTRAINT warehouse_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.warehouse_ledger
    ADD CONSTRAINT warehouse_ledger_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.warehouse_stock_adjustments
    ADD CONSTRAINT warehouse_stock_adjustments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.website_activity_logs
    ADD CONSTRAINT website_activity_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.website_categories
    ADD CONSTRAINT website_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.website_customers
    ADD CONSTRAINT website_customers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.website_orders
    ADD CONSTRAINT website_orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.website_payments
    ADD CONSTRAINT website_payments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.website_products
    ADD CONSTRAINT website_products_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.website_purchases
    ADD CONSTRAINT website_purchases_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.website_sales
    ADD CONSTRAINT website_sales_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.website_settings
    ADD CONSTRAINT website_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.wholesale_expense_categories
    ADD CONSTRAINT wholesale_expense_categories_name_key UNIQUE (name);

ALTER TABLE ONLY public.wholesale_expense_categories
    ADD CONSTRAINT wholesale_expense_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.wholesale_expenses
    ADD CONSTRAINT wholesale_expenses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.wholesale_stock_checks
    ADD CONSTRAINT wholesale_stock_checks_pkey PRIMARY KEY (product_id);

ALTER TABLE ONLY public.zatca_egs
    ADD CONSTRAINT zatca_egs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.zatca_egs_secrets
    ADD CONSTRAINT zatca_egs_secrets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.zatca_events
    ADD CONSTRAINT zatca_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.zatca_invoices
    ADD CONSTRAINT zatca_invoices_icv_key UNIQUE (icv);

ALTER TABLE ONLY public.zatca_invoices
    ADD CONSTRAINT zatca_invoices_invoice_number_key UNIQUE (invoice_number);

ALTER TABLE ONLY public.zatca_invoices
    ADD CONSTRAINT zatca_invoices_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.zatca_invoices
    ADD CONSTRAINT zatca_invoices_uuid_key UNIQUE (uuid);

ALTER TABLE ONLY public.zatca_seller_profile
    ADD CONSTRAINT zatca_seller_profile_pkey PRIMARY KEY (id);

CREATE INDEX ai_scans_active_idx ON public.ai_scans USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX ai_scans_trash_idx ON public.ai_scans USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE INDEX cashiers_active_idx ON public.cashiers USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX cashiers_trash_idx ON public.cashiers USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE INDEX categories_active_idx ON public.categories USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX categories_trash_idx ON public.categories USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE INDEX cf_cashin_shop_day_idx ON public.cash_flow_cash_in USING btree (shop_id, day_date) WHERE (NOT is_deleted);

CREATE INDEX cf_closing_proofs_day_idx ON public.cf_closing_proofs USING btree (day_date, shop_id);

CREATE INDEX cf_log_at_idx ON public.cf_activity_log USING btree (at DESC);

CREATE INDEX cf_pa_purchase_idx ON public.cf_purchase_attachments USING btree (purchase_id);

CREATE INDEX cf_purchase_company_idx ON public.cash_flow_purchases USING btree (lower(company)) WHERE (is_deleted = false);

CREATE INDEX cf_purchase_created_status_day_idx ON public.cash_flow_purchases USING btree (created_by, verify_status, day_date DESC) WHERE (is_deleted = false);

CREATE INDEX cf_purchase_shop_day_idx ON public.cash_flow_purchases USING btree (shop_id, day_date) WHERE (NOT is_deleted);

CREATE INDEX cf_purchase_status_idx ON public.cash_flow_purchases USING btree (verify_status) WHERE (NOT is_deleted);

CREATE INDEX company_transactions_active_date_idx ON public.company_transactions USING btree (txn_date DESC) WHERE (is_deleted = false);

CREATE UNIQUE INDEX daily_closings_date_unique ON public.daily_closings USING btree (closing_date) WHERE (is_deleted = false);

CREATE INDEX employee_entries_active_date_idx ON public.employee_entries USING btree (txn_date DESC) WHERE (is_deleted = false);

CREATE INDEX employee_expenses_date_idx ON public.employee_expenses USING btree (txn_date DESC);

CREATE INDEX employee_expenses_employee_idx ON public.employee_expenses USING btree (employee_id);

CREATE INDEX employee_expenses_user_idx ON public.employee_expenses USING btree (user_id);

CREATE INDEX employees_user_id_idx ON public.employees USING btree (user_id);

CREATE UNIQUE INDEX employees_user_id_unique ON public.employees USING btree (user_id) WHERE (user_id IS NOT NULL);

CREATE INDEX entity_history_entity_idx ON public.entity_history USING btree (entity_type, entity_id, changed_at DESC);

CREATE INDEX gs_jobs_history ON public.gs_sync_jobs USING btree (user_id, created_at DESC);

CREATE INDEX gs_jobs_pending ON public.gs_sync_jobs USING btree (user_id, status, next_attempt_at, id);

CREATE INDEX gs_jobs_record ON public.gs_sync_jobs USING btree (user_id, source_table, record_id);

CREATE INDEX gs_report_delivery_tickets_owner ON public.gs_report_delivery_tickets USING btree (user_id, expires_at);

CREATE INDEX handovers_shop_day_idx ON public.cash_handovers USING btree (shop_id, day_date DESC) WHERE (is_deleted = false);

CREATE INDEX handovers_to_status_idx ON public.cash_handovers USING btree (to_user, status, day_date DESC) WHERE (is_deleted = false);

CREATE INDEX idx_cash_snapshots_date ON public.cash_in_hand_snapshots USING btree (snapshot_date DESC);

CREATE INDEX idx_cashiers_shop ON public.cashiers USING btree (shop_id);

CREATE INDEX idx_company_aliases_canonical ON public.company_aliases USING btree (canonical);

CREATE INDEX idx_company_aliases_norm ON public.company_aliases USING btree (alias_normalized);

CREATE INDEX idx_company_transactions_date ON public.company_transactions USING btree (txn_date) WHERE (is_deleted = false);

CREATE INDEX idx_employee_entries_date ON public.employee_entries USING btree (txn_date DESC);

CREATE INDEX idx_employee_entries_employee ON public.employee_entries USING btree (employee_id) WHERE (NOT is_deleted);

CREATE INDEX idx_employees_active ON public.employees USING btree (is_deleted);

CREATE INDEX idx_employees_shop ON public.employees USING btree (shop_id) WHERE (NOT is_deleted);

CREATE INDEX idx_entry_warning_log_created_at ON public.entry_warning_log USING btree (created_at DESC);

CREATE INDEX idx_entry_warning_log_user ON public.entry_warning_log USING btree (user_id);

CREATE INDEX idx_handovers_day ON public.cash_handovers USING btree (day_date);

CREATE INDEX idx_handovers_from ON public.cash_handovers USING btree (from_user);

CREATE INDEX idx_handovers_status ON public.cash_handovers USING btree (status);

CREATE INDEX idx_handovers_to ON public.cash_handovers USING btree (to_user);

CREATE INDEX idx_invoice_v3_templates_owner ON public.invoice_v3_templates USING btree (owner_id);

CREATE INDEX idx_monthly_snapshots_month ON public.monthly_snapshots USING btree (month DESC);

CREATE INDEX idx_notif_email_log_module ON public.notification_email_log USING btree (module, sent_at DESC);

CREATE INDEX idx_notif_email_log_sent_at ON public.notification_email_log USING btree (sent_at DESC);

CREATE INDEX idx_notification_templates_active ON public.notification_templates USING btree (is_active);

CREATE INDEX idx_notification_templates_category ON public.notification_templates USING btree (category);

CREATE INDEX idx_notification_tokens_role ON public.notification_tokens USING btree (role);

CREATE INDEX idx_notification_tokens_user ON public.notification_tokens USING btree (user_id);

CREATE INDEX idx_overview_entries_category ON public.overview_entries USING btree (category);

CREATE INDEX idx_owner_report_snapshots_created_at ON public.owner_report_snapshots USING btree (created_at DESC);

CREATE INDEX idx_parties_name ON public.parties USING btree (lower(name));

CREATE INDEX idx_pos_customer_opening_edits_cust ON public.pos_customer_opening_edits USING btree (customer_id, changed_at DESC);

CREATE INDEX idx_pos_customers_active ON public.pos_customers USING btree (name) WHERE (is_deleted = false);

CREATE INDEX idx_pos_customers_name_lower ON public.pos_customers USING btree (lower(name));

CREATE INDEX idx_pos_customers_phone ON public.pos_customers USING btree (phone);

CREATE INDEX idx_pos_opening_stock_history_changed_at ON public.pos_opening_stock_history USING btree (changed_at DESC);

CREATE INDEX idx_pos_payments_customer ON public.pos_payments USING btree (customer_id);

CREATE INDEX idx_pos_payments_sale ON public.pos_payments USING btree (sale_id);

CREATE INDEX idx_pos_sale_edits_sale ON public.pos_sale_edits USING btree (sale_id, changed_at DESC);

CREATE INDEX idx_profit_snapshots_period ON public.profit_snapshots USING btree (period_from DESC);

CREATE INDEX idx_returns_day ON public.cash_returns USING btree (day_date);

CREATE INDEX idx_returns_from ON public.cash_returns USING btree (from_user);

CREATE INDEX idx_salesman_deposits_salesman ON public.salesman_cash_deposits USING btree (salesman_id, deposit_date DESC);

CREATE INDEX idx_salesman_expenses_salesman ON public.salesman_expenses USING btree (salesman_id, expense_date DESC);

CREATE INDEX idx_salesman_notifications_batch ON public.salesman_notifications USING btree (batch_id);

CREATE INDEX idx_salesman_notifications_scheduled ON public.salesman_notifications USING btree (scheduled_at) WHERE (scheduled_at IS NOT NULL);

CREATE INDEX idx_salesman_notifications_user ON public.salesman_notifications USING btree (user_id, created_at DESC);

CREATE INDEX idx_salesman_sales_customer ON public.salesman_sales USING btree (customer_id);

CREATE INDEX idx_salesman_sales_salesman ON public.salesman_sales USING btree (salesman_id, created_at DESC);

CREATE INDEX idx_salesman_stock_movements_salesman ON public.salesman_stock_movements USING btree (salesman_id, created_at DESC);

CREATE INDEX idx_salesman_stock_requests_salesman ON public.salesman_stock_requests USING btree (salesman_id, status);

CREATE INDEX idx_salesman_stock_returns_salesman ON public.salesman_stock_returns USING btree (salesman_id, status);

CREATE INDEX idx_salesman_stock_salesman ON public.salesman_stock USING btree (salesman_id);

CREATE INDEX idx_salesman_targets_month ON public.salesman_targets USING btree (month);

CREATE INDEX idx_sc_adj_product ON public.stock_count_adjustments USING btree (product_id);

CREATE INDEX idx_sc_adj_session ON public.stock_count_adjustments USING btree (session_id);

CREATE INDEX idx_sc_items_barcode ON public.stock_count_items USING btree (session_id, barcode);

CREATE INDEX idx_sc_items_product ON public.stock_count_items USING btree (product_id);

CREATE INDEX idx_sc_items_session ON public.stock_count_items USING btree (session_id);

CREATE INDEX idx_sc_sessions_created ON public.stock_count_sessions USING btree (created_at DESC);

CREATE INDEX idx_sc_sessions_status ON public.stock_count_sessions USING btree (status) WHERE (is_deleted = false);

CREATE INDEX idx_sca_party ON public.salesman_customer_assignments USING btree (party_id);

CREATE INDEX idx_sca_salesman ON public.salesman_customer_assignments USING btree (salesman_id);

CREATE INDEX idx_sdr_date ON public.salesman_daily_routes USING btree (route_date DESC);

CREATE INDEX idx_sdr_user_date ON public.salesman_daily_routes USING btree (user_id, route_date DESC);

CREATE INDEX idx_shop_entries_ocr_scan_id ON public.shop_entries USING btree (ocr_scan_id);

CREATE INDEX idx_shop_orders_active ON public.shop_orders USING btree (created_at DESC) WHERE (is_deleted = false);

CREATE INDEX idx_shop_orders_created ON public.shop_orders USING btree (created_at DESC);

CREATE INDEX idx_shop_orders_status ON public.shop_orders USING btree (status);

CREATE INDEX idx_shop_products_active ON public.shop_products USING btree (sort_order) WHERE (is_deleted = false);

CREATE INDEX idx_shop_products_barcode ON public.shop_products USING btree (barcode) WHERE (barcode IS NOT NULL);

CREATE INDEX idx_shop_products_category ON public.shop_products USING btree (category_id);

CREATE INDEX idx_shop_products_category_ids ON public.shop_products USING gin (category_ids);

CREATE INDEX idx_shop_products_visible ON public.shop_products USING btree (is_visible) WHERE (is_visible = true);

CREATE INDEX idx_shop_purchases_active ON public.shop_purchases USING btree (created_at DESC) WHERE (is_deleted = false);

CREATE INDEX idx_shop_sales_active ON public.shop_sales USING btree (created_at DESC) WHERE (is_deleted = false);

CREATE INDEX idx_shop_sales_customer_id ON public.shop_sales USING btree (customer_id);

CREATE INDEX idx_sm_payments_sale ON public.salesman_payments USING btree (sale_id);

CREATE INDEX idx_sm_payments_salesman ON public.salesman_payments USING btree (salesman_id, created_at DESC);

CREATE INDEX idx_sm_sale_items_sale ON public.salesman_sale_items USING btree (sale_id);

CREATE INDEX idx_sm_sale_items_salesman ON public.salesman_sale_items USING btree (salesman_id);

CREATE INDEX idx_spp_salesman ON public.salesman_personal_products USING btree (salesman_id) WHERE (is_deleted = false);

CREATE INDEX idx_spsl_product ON public.salesman_personal_sale_lines USING btree (product_id);

CREATE INDEX idx_spsl_sale ON public.salesman_personal_sale_lines USING btree (sale_id);

CREATE INDEX idx_spsl_salesman ON public.salesman_personal_sale_lines USING btree (salesman_id);

CREATE INDEX idx_spsm_product ON public.salesman_personal_stock_movements USING btree (product_id);

CREATE INDEX idx_spsm_ref ON public.salesman_personal_stock_movements USING btree (ref_type, ref_id);

CREATE INDEX idx_spsm_salesman ON public.salesman_personal_stock_movements USING btree (salesman_id);

CREATE INDEX idx_stock_transfer_audit_transfer ON public.stock_transfer_audit USING btree (transfer_id, created_at DESC);

CREATE INDEX idx_stock_transfer_items_transfer ON public.stock_transfer_items USING btree (transfer_id);

CREATE INDEX idx_stock_transfers_salesman ON public.stock_transfers USING btree (salesman_id, status);

CREATE INDEX idx_stock_transfers_status ON public.stock_transfers USING btree (status, transfer_date DESC);

CREATE INDEX idx_subcat_category ON public.sub_categories USING btree (category_id);

CREATE INDEX idx_transactions_source_ref ON public.transactions USING btree (source, source_ref_id);

CREATE INDEX idx_txn_date ON public.transactions USING btree (txn_date DESC);

CREATE INDEX idx_txn_shop ON public.transactions USING btree (shop_id);

CREATE INDEX idx_user_shop_access_shop ON public.user_shop_access USING btree (shop_id);

CREATE INDEX idx_user_shop_access_user ON public.user_shop_access USING btree (user_id);

CREATE INDEX idx_website_activity_logs_created ON public.website_activity_logs USING btree (created_at DESC);

CREATE INDEX idx_website_sales_active ON public.website_sales USING btree (created_at DESC) WHERE (is_deleted = false);

CREATE INDEX idx_wh_ledger_date ON public.warehouse_ledger USING btree (txn_date DESC);

CREATE INDEX idx_wh_ledger_party ON public.warehouse_ledger USING btree (party_name);

CREATE INDEX idx_wh_ledger_party_id ON public.warehouse_ledger USING btree (party_id);

CREATE INDEX idx_wh_ledger_type ON public.warehouse_ledger USING btree (entry_type);

CREATE INDEX idx_wsa_product ON public.warehouse_stock_adjustments USING btree (product_id, created_at DESC);

CREATE INDEX inventory_layers_pick_idx ON public.inventory_layers USING btree (product_id, owner_type, owner_id, purchase_date, id) WHERE (available_qty > (0)::numeric);

CREATE INDEX inventory_layers_source_idx ON public.inventory_layers USING btree (source_type, source_ref_id);

CREATE INDEX inventory_movements_layer_idx ON public.inventory_movements USING btree (layer_id);

CREATE INDEX inventory_movements_product_idx ON public.inventory_movements USING btree (product_id, owner_type, owner_id, created_at DESC);

CREATE INDEX inventory_movements_ref_idx ON public.inventory_movements USING btree (ref_type, ref_id);

CREATE UNIQUE INDEX notification_verified_delivery_once ON public.notification_email_log USING btree (record_id, recipient_email, event_type) WHERE (event_type ~~ 'verified:%'::text);

COMMENT ON INDEX public.notification_verified_delivery_once IS 'Claims each trusted audit event and recipient once before external delivery; unverified legacy events unaffected.';

CREATE INDEX overview_entries_date_idx ON public.overview_entries USING btree (txn_date DESC) WHERE (is_deleted = false);

CREATE INDEX overview_entries_type_idx ON public.overview_entries USING btree (entry_type) WHERE (is_deleted = false);

CREATE INDEX parties_active_idx ON public.parties USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX parties_trash_idx ON public.parties USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE INDEX pcr_ledger_idx ON public.purchaser_cash_returns USING btree (ledger_id);

CREATE INDEX pct_ledger_idx ON public.purchaser_cash_transfers USING btree (ledger_id);

CREATE INDEX pos_alloc_payment_active ON public.pos_payment_allocations USING btree (payment_id) WHERE (reversed_at IS NULL);

CREATE INDEX pos_alloc_sale_active ON public.pos_payment_allocations USING btree (sale_id) WHERE (reversed_at IS NULL);

CREATE UNIQUE INDEX pos_payments_wh_expense_uidx ON public.pos_payments USING btree (wh_expense_id) WHERE (wh_expense_id IS NOT NULL);

CREATE INDEX ppe_ledger_idx ON public.purchaser_purchase_entries USING btree (ledger_id);

CREATE INDEX price_compare_products_barcode_idx ON public.price_compare_products USING btree (user_id, barcode);

CREATE INDEX price_compare_products_user_idx ON public.price_compare_products USING btree (user_id);

CREATE INDEX price_compare_records_product_idx ON public.price_compare_records USING btree (product_id, record_date DESC);

CREATE INDEX price_compare_records_user_idx ON public.price_compare_records USING btree (user_id);

CREATE UNIQUE INDEX profiles_employee_id_unique_idx ON public.profiles USING btree (lower(employee_id)) WHERE (employee_id IS NOT NULL);

CREATE UNIQUE INDEX profiles_mobile_unique ON public.profiles USING btree (mobile) WHERE (mobile IS NOT NULL);

CREATE UNIQUE INDEX profiles_username_unique ON public.profiles USING btree (lower(username)) WHERE (username IS NOT NULL);

CREATE INDEX pt_entries_shop_date ON public.pt_entries USING btree (shop_id, entry_date);

CREATE UNIQUE INDEX pt_entries_unique_invoice ON public.pt_entries USING btree (company_id, lower(btrim(invoice_no))) WHERE ((entry_type = 'purchase'::text) AND (NOT is_deleted) AND (invoice_no IS NOT NULL) AND (btrim(invoice_no) <> ''::text));

CREATE INDEX pt_entry_attachments_entry ON public.pt_entry_attachments USING btree (entry_id);

CREATE UNIQUE INDEX pt_report_templates_one_default ON public.pt_report_templates USING btree (user_id) WHERE is_default;

CREATE INDEX ptal_entity_idx ON public.purchaser_transaction_audit_logs USING btree (entity_id);

CREATE INDEX purchaser_assignment_shops_shop_idx ON public.purchaser_assignment_shops USING btree (shop_id);

CREATE UNIQUE INDEX purchaser_assignments_active_uq ON public.purchaser_assignments USING btree (user_id, responsibility) WHERE is_active;

CREATE INDEX purchaser_assignments_user_idx ON public.purchaser_assignments USING btree (user_id);

CREATE INDEX purchaser_companies_active_idx ON public.purchaser_companies USING btree (is_active, name_norm);

CREATE UNIQUE INDEX purchaser_companies_code_uq ON public.purchaser_companies USING btree (code_norm) WHERE (code_norm IS NOT NULL);

CREATE INDEX purchaser_companies_cr_idx ON public.purchaser_companies USING btree (cr_number) WHERE (cr_number IS NOT NULL);

CREATE UNIQUE INDEX purchaser_companies_name_uq ON public.purchaser_companies USING btree (name_norm);

CREATE INDEX purchaser_companies_vat_idx ON public.purchaser_companies USING btree (vat_number) WHERE (vat_number IS NOT NULL);

CREATE UNIQUE INDEX purchaser_daily_ledgers_shared_uniq ON public.purchaser_daily_ledgers USING btree (shop_id, business_date) WHERE (ledger_mode = 'shared'::text);

CREATE UNIQUE INDEX purchaser_day_verifications_one_final ON public.purchaser_day_verifications USING btree (shop_id, business_date) WHERE (status = 'final_verified'::text);

CREATE UNIQUE INDEX purchaser_manager_mappings_active_uq ON public.purchaser_manager_mappings USING btree (purchaser_user_id, manager_user_id) WHERE is_active;

CREATE INDEX purchaser_shop_ledger_modes_shop_id_effective_from_created__idx ON public.purchaser_shop_ledger_modes USING btree (shop_id, effective_from DESC, created_at DESC);

CREATE UNIQUE INDEX purchaser_verifier_mappings_active_uq ON public.purchaser_verifier_mappings USING btree (purchaser_user_id, verifier_user_id) WHERE is_active;

CREATE INDEX sale_line_costs_sale_idx ON public.sale_line_costs USING btree (sale_table, sale_id);

CREATE INDEX sales_return_items_product_id_idx ON public.sales_return_items USING btree (product_id);

CREATE INDEX sales_return_items_return_id_idx ON public.sales_return_items USING btree (return_id);

CREATE INDEX sales_returns_created_at_idx ON public.sales_returns USING btree (created_at DESC);

CREATE INDEX sales_returns_customer_id_idx ON public.sales_returns USING btree (customer_id);

CREATE UNIQUE INDEX sales_returns_return_number_uidx ON public.sales_returns USING btree (return_number);

CREATE INDEX sales_returns_sale_id_idx ON public.sales_returns USING btree (sale_id);

CREATE UNIQUE INDEX salesman_customer_assignments_vat_unique ON public.salesman_customer_assignments USING btree (vat_number) WHERE (vat_number IS NOT NULL);

CREATE INDEX salesman_locations_user_captured_idx ON public.salesman_locations USING btree (user_id, captured_at DESC);

CREATE INDEX salesman_settings_audit_salesman_idx ON public.salesman_settings_audit USING btree (salesman_id, created_at DESC);

CREATE INDEX sgph_salesman_taken ON public.salesman_gallery_photos USING btree (salesman_id, taken_at DESC);

CREATE UNIQUE INDEX sgph_unique_device ON public.salesman_gallery_photos USING btree (salesman_id, device_id) WHERE (device_id IS NOT NULL);

CREATE INDEX shop_ads_placement_idx ON public.shop_ads USING btree (placement, priority DESC, is_active);

CREATE INDEX shop_ads_sort_idx ON public.shop_ads USING btree (sort_order, created_at DESC);

CREATE INDEX shop_banners_active_sort_idx ON public.shop_banners USING btree (is_active, sort_order) WHERE (is_active = true);

CREATE UNIQUE INDEX shop_categories_slug_unique ON public.shop_categories USING btree (lower(slug)) WHERE (slug IS NOT NULL);

CREATE INDEX shop_entries_active_date_idx ON public.shop_entries USING btree (txn_date DESC, created_at DESC) WHERE (is_deleted = false);

CREATE INDEX shop_entries_active_idx ON public.shop_entries USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX shop_entries_active_shop_date_idx ON public.shop_entries USING btree (shop_id, txn_date DESC) WHERE (is_deleted = false);

CREATE INDEX shop_entries_cashier_idx ON public.shop_entries USING btree (cashier_id);

CREATE INDEX shop_entries_shop_date_idx ON public.shop_entries USING btree (shop_id, txn_date DESC);

CREATE INDEX shop_entries_trash_idx ON public.shop_entries USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE UNIQUE INDEX shop_products_item_code_unique ON public.shop_products USING btree (lower(item_code)) WHERE ((item_code IS NOT NULL) AND (length(TRIM(BOTH FROM item_code)) > 0));

CREATE INDEX shop_products_search_keywords_gin ON public.shop_products USING gin (search_keywords);

CREATE INDEX shop_sales_active_date_idx ON public.shop_sales USING btree (txn_date DESC, created_at DESC) WHERE (is_deleted = false);

CREATE INDEX shop_sales_active_due_idx ON public.shop_sales USING btree (created_at DESC) WHERE ((is_deleted = false) AND (due_amount > (0)::numeric));

CREATE INDEX shop_visit_v2_salesman_day_idx ON public.shop_visit_v2_records USING btree (salesman_id, photo_captured_at DESC);

CREATE INDEX shop_visits_customer_idx ON public.shop_visits USING btree (customer_id, visited_at DESC);

CREATE INDEX shop_visits_salesman_idx ON public.shop_visits USING btree (salesman_id, visited_at DESC);

CREATE INDEX shop_visits_visited_at_idx ON public.shop_visits USING btree (visited_at DESC);

CREATE INDEX shops_active_idx ON public.shops USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX shops_cr_number_idx ON public.shops USING btree (cr_number) WHERE (cr_number IS NOT NULL);

CREATE UNIQUE INDEX shops_shop_code_key ON public.shops USING btree (shop_code);

CREATE INDEX shops_trash_idx ON public.shops USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE INDEX shops_vat_number_idx ON public.shops USING btree (vat_number) WHERE (vat_number IS NOT NULL);

CREATE INDEX sub_categories_active_idx ON public.sub_categories USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX sub_categories_trash_idx ON public.sub_categories USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE INDEX transactions_active_date_idx ON public.transactions USING btree (txn_date DESC, created_at DESC) WHERE (is_deleted = false);

CREATE INDEX transactions_active_idx ON public.transactions USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX transactions_active_shop_date_idx ON public.transactions USING btree (shop_id, txn_date DESC) WHERE ((is_deleted = false) AND (shop_id IS NOT NULL));

CREATE INDEX transactions_trash_idx ON public.transactions USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE INDEX txn_created_by_date_idx ON public.transactions USING btree (created_by, txn_date DESC) WHERE (is_deleted = false);

CREATE INDEX txn_shop_type_date_idx ON public.transactions USING btree (shop_id, type, txn_date DESC) WHERE (is_deleted = false);

CREATE INDEX txn_source_date_idx ON public.transactions USING btree (source, txn_date DESC) WHERE (is_deleted = false);

CREATE INDEX vault_document_versions_document_id_idx ON public.vault_document_versions USING btree (document_id);

CREATE INDEX vault_documents_shop_idx ON public.vault_documents USING btree (shop_id);

CREATE INDEX vault_transactions_shop_idx ON public.vault_transactions USING btree (shop_id);

CREATE INDEX warehouse_items_active_idx ON public.warehouse_items USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX warehouse_items_trash_idx ON public.warehouse_items USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE INDEX warehouse_ledger_active_date_idx ON public.warehouse_ledger USING btree (txn_date DESC, created_at DESC) WHERE (is_deleted = false);

CREATE INDEX warehouse_ledger_active_idx ON public.warehouse_ledger USING btree (is_deleted) WHERE (is_deleted = false);

CREATE INDEX warehouse_ledger_trash_idx ON public.warehouse_ledger USING btree (deleted_at DESC) WHERE (is_deleted = true);

CREATE INDEX wh_ledger_active_date_idx ON public.warehouse_ledger USING btree (txn_date DESC) WHERE (is_deleted = false);

CREATE INDEX wholesale_expenses_date_idx ON public.wholesale_expenses USING btree (expense_date DESC) WHERE (is_deleted = false);

CREATE INDEX zatca_events_inv_idx ON public.zatca_events USING btree (invoice_id, created_at);

CREATE UNIQUE INDEX zatca_invoices_one_per_sale ON public.zatca_invoices USING btree (sale_id) WHERE (doc_type = 'invoice'::text);

CREATE INDEX zatca_invoices_original_idx ON public.zatca_invoices USING btree (original_invoice_id);

CREATE TRIGGER a0_strip_sale_item_cost BEFORE INSERT OR UPDATE OF items ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.strip_sale_item_cost();

CREATE TRIGGER app_general_preferences_audit BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.audit_app_preference_change();

CREATE TRIGGER app_user_preferences_audit BEFORE INSERT OR UPDATE ON public.app_user_preferences FOR EACH ROW EXECUTE FUNCTION public.audit_app_preference_change();

CREATE TRIGGER cash_handover_log_trg AFTER INSERT OR UPDATE ON public.cash_handovers FOR EACH ROW EXECUTE FUNCTION public.cash_handover_log();

CREATE TRIGGER cash_handovers_touch_updated BEFORE UPDATE ON public.cash_handovers FOR EACH ROW EXECUTE FUNCTION public.cf_touch_updated();

CREATE TRIGGER cf_cashin_history AFTER UPDATE ON public.cash_flow_cash_in FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER cf_cashin_touch BEFORE UPDATE ON public.cash_flow_cash_in FOR EACH ROW EXECUTE FUNCTION public.cf_touch_updated();

CREATE TRIGGER cf_locks_history AFTER UPDATE ON public.cash_flow_day_locks FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER cf_purchase_history AFTER UPDATE ON public.cash_flow_purchases FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER cf_purchase_touch BEFORE UPDATE ON public.cash_flow_purchases FOR EACH ROW EXECUTE FUNCTION public.cf_touch_updated();

CREATE TRIGGER egs_audit AFTER UPDATE ON public.zatca_egs FOR EACH ROW WHEN (((old.environment IS DISTINCT FROM new.environment) OR (old.onboarding_status IS DISTINCT FROM new.onboarding_status))) EXECUTE FUNCTION public.invoice_settings_audit();

CREATE TRIGGER employee_expenses_touch_updated BEFORE UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER enforce_admin_soft_delete_pos_customers BEFORE UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER enforce_admin_soft_delete_shop_orders BEFORE UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER enforce_admin_soft_delete_shop_products BEFORE UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER enforce_admin_soft_delete_shop_purchases BEFORE UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER enforce_admin_soft_delete_shop_sales BEFORE UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER fifo_sales_return_items_ai AFTER INSERT ON public.sales_return_items FOR EACH ROW EXECUTE FUNCTION public.fifo_sales_return_items_trg();

CREATE TRIGGER fifo_salesman_sales_aiud AFTER INSERT OR DELETE OR UPDATE ON public.salesman_sales FOR EACH ROW EXECUTE FUNCTION public.fifo_salesman_sales_trg();

CREATE TRIGGER fifo_salesman_stock_return_au AFTER UPDATE ON public.salesman_stock_returns FOR EACH ROW EXECUTE FUNCTION public.fifo_salesman_stock_return_trg();

CREATE TRIGGER fifo_shop_purchases_aiud AFTER INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.fifo_shop_purchases_trg();

CREATE TRIGGER fifo_shop_sales_aiud AFTER INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.fifo_shop_sales_trg();

CREATE TRIGGER fifo_stock_transfer_au AFTER UPDATE ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION public.fifo_stock_transfer_trg();

CREATE TRIGGER gs_report_event_wakeup AFTER INSERT OR UPDATE OF status, next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION public.gs_report_job_wakeup();

CREATE TRIGGER gs_stock_inventory_event_wakeup AFTER INSERT OR UPDATE OF status, next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION public.gs_stock_inventory_wakeup();

CREATE TRIGGER gs_stock_inventory_layer AFTER INSERT OR DELETE OR UPDATE ON public.inventory_layers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_stock_inventory();

CREATE TRIGGER gs_stock_inventory_product AFTER INSERT OR DELETE OR UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION public.gs_capture_stock_inventory();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.cash_handovers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.cash_in_hand_snapshots FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.cash_returns FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.cashiers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.company_aliases FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.company_opening_balances FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.company_transactions FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employee_expense_categories FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employee_wallets FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.inventory_layers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.monthly_closings FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.monthly_snapshots FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.overview_categories FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.overview_entries FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.owner_report_snapshots FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.parties FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_customer_opening_edits FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_opening_stock_history FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_sale_edits FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.price_compare_records FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.profit_snapshots FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_audit FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_company_documents FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_daily_ledgers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_day_verifications FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_entry_attachments FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_ledger_closings FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.sale_line_costs FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.sales_return_items FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_cash_deposits FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_customer_assignments FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_daily_routes FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_expense_categories FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_expenses FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_gallery_permissions FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_gallery_photos FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_location_status FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_locations FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_notifications FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_payments FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_personal_products FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_personal_sale_lines FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_personal_stock_movements FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_sale_drafts FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_sale_items FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_sales FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_stock FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_stock_movements FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_stock_requests FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_stock_returns FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.salesman_targets FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_ad_popup FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_ads FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_banners FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_categories FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_notifications FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_popup_ads FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_visit_v2_records FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_visits FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.stock_count_adjustments FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.stock_count_items FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.stock_count_sessions FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.stock_transfer_audit FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.stock_transfer_items FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.sub_categories FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_actions FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_categories FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_document_versions FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_folders FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.warehouse_items FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.warehouse_stock_adjustments FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.website_activity_logs FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.website_categories FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.website_customers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.website_orders FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.website_payments FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.website_products FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.website_purchases FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.website_sales FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.wholesale_expense_categories FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.wholesale_stock_checks FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.zatca_events FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.zatca_invoices FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change();

CREATE TRIGGER gs_wholesale_event_wakeup AFTER INSERT OR UPDATE OF status, next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION public.gs_wholesale_job_wakeup();

CREATE TRIGGER gs_wholesale_summary_allocation AFTER INSERT OR UPDATE ON public.pos_payment_allocations FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();

CREATE TRIGGER gs_wholesale_summary_change AFTER INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();

CREATE TRIGGER gs_wholesale_summary_creator AFTER UPDATE OF full_name ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();

CREATE TRIGGER gs_wholesale_summary_customer AFTER INSERT OR DELETE OR UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();

CREATE TRIGGER gs_wholesale_summary_payment AFTER INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();

CREATE TRIGGER invoice_settings_audit AFTER UPDATE ON public.invoice_settings FOR EACH ROW EXECUTE FUNCTION public.invoice_settings_audit();

CREATE TRIGGER notification_tokens_updated_at BEFORE UPDATE ON public.notification_tokens FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER pc_products_creator BEFORE INSERT OR UPDATE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION public.pc_products_creator_trg();

CREATE TRIGGER pc_products_updated_at BEFORE UPDATE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER pc_records_updated_at BEFORE UPDATE ON public.price_compare_records FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER pm_assign_guard BEFORE UPDATE ON public.purchaser_assignments FOR EACH ROW EXECUTE FUNCTION public.pm_assign_guard();

CREATE TRIGGER pm_assign_touch BEFORE INSERT OR UPDATE ON public.purchaser_assignments FOR EACH ROW EXECUTE FUNCTION public.pm_touch();

CREATE TRIGGER pm_lock_guard_purchases BEFORE INSERT OR UPDATE ON public.purchaser_purchase_entries FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();

CREATE TRIGGER pm_lock_guard_purchases_del BEFORE DELETE ON public.purchaser_purchase_entries FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();

CREATE TRIGGER pm_lock_guard_returns BEFORE INSERT OR UPDATE ON public.purchaser_cash_returns FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();

CREATE TRIGGER pm_lock_guard_returns_del BEFORE DELETE ON public.purchaser_cash_returns FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();

CREATE TRIGGER pm_lock_guard_transfers BEFORE INSERT OR UPDATE ON public.purchaser_cash_transfers FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();

CREATE TRIGGER pm_lock_guard_transfers_del BEFORE DELETE ON public.purchaser_cash_transfers FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();

CREATE TRIGGER pm_mgr_guard BEFORE INSERT OR UPDATE ON public.purchaser_manager_mappings FOR EACH ROW EXECUTE FUNCTION public.pm_mapping_guard();

CREATE TRIGGER pm_mgr_touch BEFORE INSERT OR UPDATE ON public.purchaser_manager_mappings FOR EACH ROW EXECUTE FUNCTION public.pm_touch();

CREATE TRIGGER pm_shop_guard BEFORE INSERT ON public.purchaser_assignment_shops FOR EACH ROW EXECUTE FUNCTION public.pm_shop_guard();

CREATE TRIGGER pm_ver_guard BEFORE INSERT OR UPDATE ON public.purchaser_verifier_mappings FOR EACH ROW EXECUTE FUNCTION public.pm_mapping_guard();

CREATE TRIGGER pm_ver_touch BEFORE INSERT OR UPDATE ON public.purchaser_verifier_mappings FOR EACH ROW EXECUTE FUNCTION public.pm_touch();

CREATE TRIGGER pos_advance_payment_guard BEFORE INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.pos_allocation_payment_guard();

CREATE TRIGGER pos_advance_sale_guard BEFORE DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.pos_allocation_sale_guard();

CREATE TRIGGER pt_entries_audit_trg AFTER INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_audit();

CREATE CONSTRAINT TRIGGER pt_entries_cash_trg AFTER INSERT OR UPDATE ON public.pt_entries DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION public.pt_entries_cash_check();

CREATE TRIGGER pt_entries_compute_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_compute();

CREATE TRIGGER pt_entries_ledger_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_ledger_link();

CREATE TRIGGER pt_entries_lock_trg BEFORE DELETE OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_lock_guard();

CREATE TRIGGER pt_entries_partial_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_partial();

CREATE TRIGGER pt_entries_require_invoice_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_require_invoice();

CREATE TRIGGER pt_entries_supplier_vat BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_supplier_vat();

CREATE TRIGGER pt_supplier_guard BEFORE UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION public.pt_supplier_guard();

CREATE TRIGGER pt_supplier_touch BEFORE INSERT OR UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION public.pt_supplier_touch();

CREATE TRIGGER rba_enforce_shop_entries BEFORE INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION public.rba_shop_entries_trg();

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_flow_cash_in FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('finance_workflow.cash_in');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_flow_day_locks FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('finance_workflow.day_lock');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_flow_purchases FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('finance_workflow.purchases');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_handovers FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('finance_workflow.custody');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_in_hand_snapshots FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('summary.cash_snapshot');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_returns FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('finance_workflow.cash_returns');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cf_closing_proofs FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('finance_workflow.closing_proof');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cf_purchase_attachments FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('finance_workflow.attachments');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('daily_closing');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('employees.entries');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.employee_expense_categories FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('employees.expense_categories');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('my_wallet.entry', 'employees.expenses');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('employees.records');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.notification_templates FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('salesman_management.templates');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.salesman_cash_deposits FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('salesman.cash_deposit', 'salesman_management.cash_deposits');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.salesman_customer_assignments FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('salesman_management.customer_assign');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.salesman_expenses FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('salesman.expenses', 'salesman_management.expenses');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.salesman_payments FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('salesman.collections');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.salesman_stock FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('salesman_management.stock');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.salesman_stock_requests FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('salesman.stock_request', 'salesman_management.stock_requests');

CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.salesman_stock_returns FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('salesman.stock_return');

CREATE TRIGGER rba_gate_pc_products BEFORE INSERT OR DELETE OR UPDATE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('price_compare');

CREATE TRIGGER rba_gate_pc_records BEFORE INSERT OR DELETE OR UPDATE ON public.price_compare_records FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('price_compare');

CREATE TRIGGER rba_gate_ws_customers BEFORE INSERT OR DELETE OR UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.customers');

CREATE TRIGGER rba_gate_ws_expenses BEFORE INSERT OR DELETE OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.expense');

CREATE TRIGGER rba_gate_ws_orders BEFORE DELETE OR UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.orders');

CREATE TRIGGER rba_gate_ws_payments BEFORE INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.payment');

CREATE TRIGGER rba_gate_ws_purchases BEFORE INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.purchase');

CREATE TRIGGER rba_gate_ws_returns BEFORE INSERT OR DELETE OR UPDATE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('wholesale.sale_return', 'sales_return');

CREATE TRIGGER rba_gate_ws_sales BEFORE INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.sale');

CREATE TRIGGER rba_role_shop_scope_log_trg AFTER INSERT OR DELETE ON public.rba_role_shop_scope FOR EACH ROW EXECUTE FUNCTION public.rba_role_shop_scope_log();

CREATE TRIGGER rba_user_roles_log_trg AFTER INSERT OR DELETE OR UPDATE OF status, shop_scope ON public.rba_user_roles FOR EACH ROW EXECUTE FUNCTION public.rba_user_roles_log();

CREATE TRIGGER rba_user_roles_scope_sync_trg BEFORE INSERT OR UPDATE ON public.rba_user_roles FOR EACH ROW EXECUTE FUNCTION public.rba_user_roles_scope_sync();

CREATE TRIGGER seller_profile_audit AFTER UPDATE ON public.zatca_seller_profile FOR EACH ROW EXECUTE FUNCTION public.invoice_settings_audit();

CREATE TRIGGER set_overview_entries_updated_at BEFORE UPDATE ON public.overview_entries FOR EACH ROW EXECUTE FUNCTION public.set_ai_scans_updated_at();

CREATE TRIGGER sgp_touch_updated BEFORE UPDATE ON public.salesman_gallery_permissions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER shop_ads_set_updated_at BEFORE UPDATE ON public.shop_ads FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER shop_categories_updated_at BEFORE UPDATE ON public.shop_categories FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER shop_orders_updated_at BEFORE UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER shop_products_updated_at BEFORE UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER shop_purchase_stock AFTER INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.apply_shop_purchase_stock();

CREATE TRIGGER shop_purchases_updated BEFORE UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER shop_sale_stock AFTER INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.apply_shop_sale_stock();

CREATE TRIGGER shop_sales_updated BEFORE UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER shop_visit_v2_touch BEFORE UPDATE ON public.shop_visit_v2_records FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER shop_visits_set_updated BEFORE UPDATE ON public.shop_visits FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER shops_touch BEFORE UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION public.shops_touch_updated();

CREATE TRIGGER sr_no_delete BEFORE DELETE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION public._block_sales_return_mutation();

CREATE TRIGGER sr_no_update BEFORE UPDATE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION public._block_sales_return_mutation();

CREATE TRIGGER sri_no_update BEFORE UPDATE ON public.sales_return_items FOR EACH ROW EXECUTE FUNCTION public._block_sales_return_mutation();

CREATE TRIGGER sv2_validate_record_trg BEFORE INSERT OR UPDATE ON public.shop_visit_v2_records FOR EACH ROW EXECUTE FUNCTION public.sv2_validate_record();

CREATE TRIGGER trg_apply_personal_sale_stock AFTER INSERT OR UPDATE ON public.salesman_sales FOR EACH ROW EXECUTE FUNCTION public.apply_personal_sale_stock();

CREATE TRIGGER trg_apply_salesman_sale_stock AFTER INSERT OR DELETE OR UPDATE ON public.salesman_sales FOR EACH ROW EXECUTE FUNCTION public.apply_salesman_sale_stock();

CREATE TRIGGER trg_block_sd_delete_pos_customers BEFORE DELETE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.block_sales_delivery_delete();

CREATE TRIGGER trg_block_sd_delete_pos_payments BEFORE DELETE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.block_sales_delivery_delete();

CREATE TRIGGER trg_block_sd_delete_shop_orders BEFORE DELETE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION public.block_sales_delivery_delete();

CREATE TRIGGER trg_block_sd_delete_shop_products BEFORE DELETE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION public.block_sales_delivery_delete();

CREATE TRIGGER trg_block_sd_delete_shop_purchases BEFORE DELETE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.block_sales_delivery_delete();

CREATE TRIGGER trg_block_sd_delete_shop_sales BEFORE DELETE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.block_sales_delivery_delete();

CREATE TRIGGER trg_company_aliases_updated_at BEFORE UPDATE ON public.company_aliases FOR EACH ROW EXECUTE FUNCTION public.set_company_aliases_updated_at();

CREATE TRIGGER trg_eec_updated_at BEFORE UPDATE ON public.employee_expense_categories FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_employee_entries_admin_delete BEFORE UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_employee_entries_history AFTER UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_employee_entries_sync AFTER INSERT OR DELETE OR UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION public.sync_employee_to_transactions();

CREATE TRIGGER trg_employee_wallet AFTER INSERT ON public.employees FOR EACH ROW EXECUTE FUNCTION public.ensure_employee_wallet();

CREATE TRIGGER trg_employees_admin_delete BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_employees_history AFTER UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_employees_updated_at BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.set_ai_scans_updated_at();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.ai_scans FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.cashiers FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.parties FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.sub_categories FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.warehouse_items FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_soft_delete();

CREATE TRIGGER trg_invoice_v3_templates_updated BEFORE UPDATE ON public.invoice_v3_templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_log_ai_scans AFTER UPDATE ON public.ai_scans FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_cashiers AFTER UPDATE ON public.cashiers FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_categories AFTER UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_create_company_transactions AFTER INSERT ON public.company_transactions FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_daily_closings AFTER INSERT ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_employee_entries AFTER INSERT ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_monthly_closings AFTER INSERT ON public.monthly_closings FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_pos_payments AFTER INSERT ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_shop_entries AFTER INSERT ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_shop_products AFTER INSERT ON public.shop_products FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_shop_purchases AFTER INSERT ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_shop_sales AFTER INSERT ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_transactions AFTER INSERT ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_create_warehouse_ledger AFTER INSERT ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION public.log_entity_creation();

CREATE TRIGGER trg_log_daily_closings_changes AFTER UPDATE ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_parties AFTER UPDATE ON public.parties FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_pos_customers AFTER UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_pos_payments AFTER UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_shop_entries AFTER UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_shop_orders AFTER UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_shop_products AFTER UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_shop_purchases AFTER UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_shop_sales AFTER UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_shops AFTER UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_sub_categories AFTER UPDATE ON public.sub_categories FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_transactions AFTER UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_vault_documents AFTER UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_vault_transactions AFTER UPDATE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_warehouse_items AFTER UPDATE ON public.warehouse_items FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_log_warehouse_ledger AFTER UPDATE ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE TRIGGER trg_month_lock_company_transactions BEFORE DELETE OR UPDATE ON public.company_transactions FOR EACH ROW EXECUTE FUNCTION public.enforce_month_lock();

CREATE TRIGGER trg_month_lock_shop_entries BEFORE DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION public.enforce_month_lock();

CREATE TRIGGER trg_month_lock_transactions BEFORE DELETE OR UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.enforce_month_lock();

CREATE TRIGGER trg_monthly_closings_updated BEFORE UPDATE ON public.monthly_closings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_notification_recipients_updated BEFORE UPDATE ON public.notification_recipients FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_notification_templates_updated_at BEFORE UPDATE ON public.notification_templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_notification_tokens_updated BEFORE UPDATE ON public.notification_tokens FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_pos_customers_updated BEFORE UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_pos_log_sale_payment AFTER INSERT ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.pos_log_sale_payment();

CREATE TRIGGER trg_prevent_customer_history_soft_delete BEFORE UPDATE OF is_deleted ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.prevent_customer_history_soft_delete();

CREATE TRIGGER trg_salesman_deposits_updated BEFORE UPDATE ON public.salesman_cash_deposits FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_salesman_expense_categories_updated BEFORE UPDATE ON public.salesman_expense_categories FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_salesman_expenses_updated BEFORE UPDATE ON public.salesman_expenses FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_salesman_location_status_updated BEFORE UPDATE ON public.salesman_location_status FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_salesman_sales_updated BEFORE UPDATE ON public.salesman_sales FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_salesman_stock_requests_updated BEFORE UPDATE ON public.salesman_stock_requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_salesman_stock_returns_updated BEFORE UPDATE ON public.salesman_stock_returns FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_salesman_stock_updated BEFORE UPDATE ON public.salesman_stock FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_sc_items_freeze BEFORE UPDATE ON public.stock_count_items FOR EACH ROW EXECUTE FUNCTION public.sc_items_freeze_guard();

CREATE TRIGGER trg_sc_items_updated BEFORE UPDATE ON public.stock_count_items FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_sc_sessions_updated BEFORE UPDATE ON public.stock_count_sessions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_sca_updated_at BEFORE UPDATE ON public.salesman_customer_assignments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_sd_limit_pos_payments BEFORE INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.enforce_sales_delivery_limits();

CREATE TRIGGER trg_sd_limit_shop_entries BEFORE INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION public.enforce_sales_delivery_limits();

CREATE TRIGGER trg_sd_limit_shop_purchases BEFORE INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.enforce_sales_delivery_limits();

CREATE TRIGGER trg_sd_limit_shop_sales BEFORE INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.enforce_sales_delivery_limits();

CREATE TRIGGER trg_sd_log_settings AFTER UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.sd_log_settings_change();
