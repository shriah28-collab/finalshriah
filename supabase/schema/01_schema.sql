-- ShRiAh ERP — full database schema (public schema + storage policies + realtime publication)
-- Generated from the live Supabase project on 2026-12-12 (read-only catalog export).
-- Objects: 143 tables, 306 functions, 5 views, 368 policies, 395 indexes, 311 triggers.
-- Apply on a fresh Supabase project in this order: 01_schema.sql, 02_grants.sql, 03_storage_and_jobs.sql
-- Then restore data from a backup file. See README.md.
SET check_function_bodies = off;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;


-- ===== Types =====
CREATE TYPE public.app_role AS ENUM ('admin', 'manager', 'staff', 'viewer', 'accountant', 'purchaser', 'verifier', 'super_admin', 'cashier', 'deliveryman', 'sales_delivery', 'salesman');
CREATE TYPE public.cash_handover_status AS ENUM ('pending', 'accepted', 'rejected', 'returned', 'closed');
CREATE TYPE public.cf_verify_status AS ENUM ('pending', 'verified', 'rejected');
CREATE TYPE public.employee_entry_type AS ENUM ('given', 'received');
CREATE TYPE public.overview_entry_type AS ENUM ('income', 'cost');
CREATE TYPE public.party_type AS ENUM ('customer', 'supplier', 'mixed');
CREATE TYPE public.pay_method AS ENUM ('cash', 'bank', 'card', 'other');
CREATE TYPE public.shop_notification_type AS ENUM ('offer', 'stock', 'new_product', 'important');
CREATE TYPE public.shop_order_status AS ENUM ('pending', 'confirmed', 'preparing', 'delivered', 'cancelled', 'backorder');
CREATE TYPE public.shop_type AS ENUM ('full_erp', 'simple_cash');
CREATE TYPE public.txn_type AS ENUM ('cash_in', 'cash_out', 'bank_withdraw', 'purchase', 'expense', 'supervisor_payment', 'adjustment');
CREATE TYPE public.wh_entry_type AS ENUM ('warehouse_sale', 'warehouse_purchase', 'payment_received', 'supplier_payment', 'adjustment');
CREATE TYPE public.wh_pay_status AS ENUM ('cash', 'credit', 'partial');

-- ===== Sequences =====
CREATE SEQUENCE IF NOT EXISTS public.emp_locations_id_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.gs_change_log_id_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.gs_sync_jobs_id_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.push_outbox_id_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.push_subscriptions_id_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.shop_code_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.shop_orders_order_number_seq AS integer START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 2147483647;
CREATE SEQUENCE IF NOT EXISTS public.shop_purchase_number_seq AS bigint START 1000 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.shop_sale_number_seq AS bigint START 1000 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.website_order_number_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.website_purchase_number_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.website_sale_number_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.zatca_cn_no_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.zatca_dn_no_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.zatca_icv_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;
CREATE SEQUENCE IF NOT EXISTS public.zatca_inv_no_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807;

-- ===== Tables =====
CREATE TABLE public._rls_policy_backup_20261123 (schemaname text, tablename text, policyname text, cmd text, qual text, with_check text, saved_at timestamp with time zone);
CREATE TABLE public.activity_retention (id integer, days integer, updated_at timestamp with time zone, updated_by uuid);
CREATE TABLE public.ai_config (id integer, credit_loaded_usd numeric(12,2), credit_since timestamp with time zone, monthly_limit_usd numeric(12,2), hard_stop boolean, usd_to_sar numeric(8,4), updated_at timestamp with time zone);
CREATE TABLE public.ai_memory (id uuid, note text, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.ai_usage_log (id uuid, user_id uuid, feature text, model text, input_tokens integer, output_tokens integer, cost_usd numeric(12,6), ok boolean, error text, created_at timestamp with time zone);
CREATE TABLE public.app_operation_audit (id uuid, user_id uuid, module text, action text, status text, details jsonb, created_at timestamp with time zone);
CREATE TABLE public.app_settings (id integer, currency text, opening_warehouse_balance numeric, opening_stock_value numeric, opening_cash_received numeric, opening_due_receivable numeric, opening_supplier_payable numeric, opening_bank_balance numeric, opening_company_balance numeric, cf_require_attachment boolean, store_whatsapp text, stock_validation_mode text, salesman_request_show_oos boolean, sales_delivery_permissions jsonb, vault_permissions jsonb, presentation_preferences jsonb);
CREATE TABLE public.app_user_connections (id uuid, user_id uuid, connector_id text, connection_key_ciphertext text, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.app_user_preferences (user_id uuid, preferences jsonb, updated_at timestamp with time zone);
CREATE TABLE public.backup_runs (id uuid, run_at timestamp with time zone, status text, file_name text, bytes bigint, tables_count integer, rows_count bigint, error text);
CREATE TABLE public.cash_flow_cash_in (id uuid, shop_id uuid, day_date date, amount numeric, source text, notes text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, recipient_user_id uuid);
CREATE TABLE public.cash_flow_day_locks (id uuid, shop_id uuid, day_date date, is_locked boolean, locked_by uuid, locked_at timestamp with time zone, unlocked_by uuid, unlocked_at timestamp with time zone, notes text);
CREATE TABLE public.cash_flow_purchases (id uuid, shop_id uuid, day_date date, company text, cash_amount numeric, due_amount numeric, credit_amount numeric, notes text, attachment_url text, verify_status cf_verify_status, verified_by uuid, verified_at timestamp with time zone, reject_reason text, cash_in_ref uuid, purchaser uuid, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, ocr_confidence text, ocr_meta jsonb);
CREATE TABLE public.cash_handovers (id uuid, from_user uuid, to_user uuid, shop_id uuid, amount numeric, purpose text, notes text, attachment_url text, status cash_handover_status, parent_handover_id uuid, day_date date, reject_reason text, accepted_at timestamp with time zone, rejected_at timestamp with time zone, closed_at timestamp with time zone, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean);
CREATE TABLE public.cash_in_hand_snapshots (id uuid, snapshot_date date, cash_in_hand numeric, cash_in_app numeric, difference numeric, holders jsonb, notes text, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.cash_returns (id uuid, from_user uuid, to_user uuid, related_handover_id uuid, shop_id uuid, amount numeric, notes text, attachment_url text, day_date date, created_by uuid, created_at timestamp with time zone, is_deleted boolean);
CREATE TABLE public.cashiers (id uuid, shop_id uuid, name text, created_by uuid, created_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.categories (id uuid, name text, txn_type text, icon text, created_by uuid, created_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.cf_activity_log (id uuid, action text, target_table text, target_id uuid, meta jsonb, actor uuid, at timestamp with time zone);
CREATE TABLE public.company_aliases (id uuid, alias text, alias_normalized text, canonical text, usage_count integer, source text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.company_opening (id integer, amount numeric(16,2), pin_hash text, failed_attempts integer, locked_until timestamp with time zone, updated_by uuid, updated_at timestamp with time zone);
CREATE TABLE public.company_opening_balances (id uuid, month date, amount numeric, notes text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.company_opening_history (id uuid, old_amount numeric(16,2), new_amount numeric(16,2), note text, changed_by uuid, changed_at timestamp with time zone);
CREATE TABLE public.company_transactions (id uuid, txn_date date, txn_type text, category text, amount numeric, notes text, attachment_url text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.daily_closings (id uuid, closing_date date, opening_cash numeric, cash_sale numeric, withdraw numeric, purchase numeric, expense numeric, expected_cash numeric, counted_cash numeric, difference numeric, status text, notes text, holders jsonb, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, distribution jsonb, distribution_total numeric);
CREATE TABLE public.emp_locations (id bigint GENERATED ALWAYS AS IDENTITY, user_id uuid, lat double precision, lng double precision, accuracy real, speed real, heading real, recorded_at timestamp with time zone, created_at timestamp with time zone);
CREATE TABLE public.emp_tracking (user_id uuid, tracking_enabled boolean, last_lat double precision, last_lng double precision, last_accuracy real, last_speed real, last_heading real, last_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.employee_entries (id uuid, employee_id uuid, entry_type employee_entry_type, amount numeric, txn_date date, notes text, attachment_url text, created_by uuid, created_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, kind text);
CREATE TABLE public.employee_expense_categories (id uuid, name text, is_active boolean, sort_order integer, created_at timestamp with time zone, updated_at timestamp with time zone, created_by uuid);
CREATE TABLE public.employee_expenses (id uuid, employee_id uuid, user_id uuid, amount numeric, category text, note text, attachment_url text, txn_date date, linked_entry_id uuid, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, kind text, status text, verified_by uuid, verified_at timestamp with time zone);
CREATE TABLE public.employee_wallets (id uuid, employee_id uuid, status text, created_at timestamp with time zone);
CREATE TABLE public.employees (id uuid, name text, shop_id uuid, shop_name text, mobile text, iqama text, notes text, attachment_url text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, monthly_salary numeric, user_id uuid, status text);
CREATE TABLE public.entity_history (id uuid, entity_type text, entity_id uuid, action text, changes jsonb, changed_by uuid, changed_at timestamp with time zone);
CREATE TABLE public.entry_approvals (id uuid, requested_by uuid, action text, entry_id uuid, entry_type text, amount numeric, reason text, status text, decided_by uuid, decided_at timestamp with time zone, expires_at timestamp with time zone, created_at timestamp with time zone, changes jsonb);
CREATE TABLE public.entry_rules (id uuid, user_id uuid, rules jsonb, updated_by uuid, updated_at timestamp with time zone);
CREATE TABLE public.entry_warning_log (id uuid, user_id uuid, user_name text, shop_id uuid, shop_name text, transaction_type text, warning_type text, action_taken text, existing_entry_id uuid, new_entry_id uuid, txn_date date, cashier_id uuid, amount numeric, meta jsonb, created_at timestamp with time zone);
CREATE TABLE public.er_delete_reasons (id uuid, user_id uuid, table_name text, row_id uuid, reason text, created_at timestamp with time zone);
CREATE TABLE public.erp_password_copies (user_id uuid, secret bytea, set_at timestamp with time zone, set_by uuid);
CREATE TABLE public.erp_user_credentials (user_id uuid, password_hash text, updated_at timestamp with time zone, updated_by uuid);
CREATE TABLE public.gs_change_log (id bigint, changed_at timestamp with time zone, table_name text, record_id text, action text, changed_by uuid, old_data jsonb, new_data jsonb);
CREATE TABLE public.gs_month_files (id uuid, user_id uuid, month text, spreadsheet_id text, title text, created_at timestamp with time zone);
CREATE TABLE public.gs_oauth_pending (user_id uuid, nonce_hash text, expires_at timestamp with time zone);
CREATE TABLE public.gs_report_delivery_tickets (token_hash text, user_id uuid, expires_at timestamp with time zone, consumed_at timestamp with time zone);
CREATE TABLE public.gs_sync_jobs (id bigint GENERATED ALWAYS AS IDENTITY, user_id uuid, source_table text, record_id text, transaction_number text, operation text, status text, attempts integer, auto_retry boolean, next_attempt_at timestamp with time zone, lease_id uuid, error text, created_at timestamp with time zone, completed_at timestamp with time zone, error_status integer, error_code text, spreadsheet_id text, worksheet_name text, first_failed_at timestamp with time zone, last_attempt_at timestamp with time zone);
CREATE TABLE public.gs_sync_sources (table_name text, title text, columns text[], key_column text);
CREATE TABLE public.gs_sync_targets (user_id uuid, spreadsheet_id text, spreadsheet_title text, account_email text, enabled boolean, paused boolean, reconnect_required boolean, last_success_at timestamp with time zone, last_attempt_at timestamp with time zone, next_attempt_at timestamp with time zone, lease_id uuid, lease_until timestamp with time zone, initial_requested boolean, initial_completed boolean, initial_source integer, initial_cursor text, created_at timestamp with time zone, sync_create boolean, sync_update boolean, sync_delete boolean, sync_immediate boolean, report_only boolean, report_revision bigint, wholesale_summary_enabled boolean, stock_inventory_enabled boolean, extra_reports text[], month_filter text, prev_spreadsheet_id text, prev_spreadsheet_title text, prev_month_filter text);
CREATE TABLE public.image_library (id uuid, query_key text, title text, url text, created_at timestamp with time zone);
CREATE TABLE public.image_search_cache (query_key text, provider text, results jsonb, created_at timestamp with time zone);
CREATE TABLE public.image_search_providers (provider text, enabled boolean, api_key text, priority integer, credit_limit integer, used_month text, used_count integer, balance integer, balance_at timestamp with time zone, last_error text, updated_at timestamp with time zone);
CREATE TABLE public.image_search_settings (id integer, auto_fallback boolean, cache_days integer, results_per_search integer);
CREATE TABLE public.inventory_layers (id uuid, product_id uuid, owner_type text, owner_id uuid, purchase_date timestamp with time zone, unit_cost numeric, original_qty numeric, available_qty numeric, source_type text, source_ref_id uuid, created_at timestamp with time zone);
CREATE TABLE public.inventory_movements (id uuid, layer_id uuid, product_id uuid, owner_type text, owner_id uuid, qty numeric, unit_cost numeric, running_available numeric, ref_type text, ref_id uuid, ref_line_key text, shortage boolean, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.invoice_settings (id integer, inv_prefix text, cn_prefix text, dn_prefix text, number_digits integer, year_in_number boolean, a4 jsonb, payment_terms_days integer, payment_instructions text, bank_name text, bank_account_name text, iban text, default_note text, default_terms text, credit_reasons text[], debit_reasons text[], allow_partial_credit boolean, auto_submit boolean, failure_alert boolean, cert_expiry_warning boolean, updated_at timestamp with time zone, updated_by uuid, default_format text, show_footer boolean, footer_text text, footer_show_phone boolean, footer_show_email boolean, footer_show_website boolean, footer_show_bank boolean, footer_show_terms boolean, footer_show_instructions boolean, footer_show_signature boolean, footer_show_stamp boolean, show_old_balance boolean, show_total_outstanding boolean, old_balance_label text, outstanding_label text, a4_columns jsonb, am80_fields jsonb);
CREATE TABLE public.invoice_v3_templates (id uuid, owner_id uuid, name text, blocks jsonb, settings jsonb, is_default boolean, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.manual_payslip_batches (id uuid, month text, title text, rows jsonb, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.monthly_closings (id uuid, month date, status text, closed_at timestamp with time zone, closed_by uuid, reopened_at timestamp with time zone, reopened_by uuid, snapshot jsonb, total_shop_income numeric, total_shop_expense numeric, total_shop_profit numeric, company_income numeric, company_expense numeric, final_business_profit numeric, bank_balance numeric, total_shop_cash_position numeric, notes text, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.monthly_snapshots (id uuid, month date, label text, payload jsonb, is_hard_close boolean, notes text, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.name_translations (src text, lang text, "out" text, by text, created_at timestamp with time zone);
CREATE TABLE public.notification_email_log (id uuid, order_id uuid, recipient_email text, subject text, status text, error text, sent_at timestamp with time zone, event_type text, module text, action text, record_id text, payload jsonb);
CREATE TABLE public.notification_recipients (id uuid, email text, label text, is_active boolean, created_at timestamp with time zone, updated_at timestamp with time zone, created_by uuid, event_flags jsonb);
CREATE TABLE public.notification_tokens (id uuid, user_id uuid, token text, role text, platform text, user_agent text, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.overview_categories (id uuid, name text, entry_type overview_entry_type, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.overview_entries (id uuid, entry_type overview_entry_type, amount numeric, txn_date date, notes text, attachment_url text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, category text);
CREATE TABLE public.owner_report_snapshots (id uuid, period_label text, from_date date, to_date date, storage_path text, created_by uuid, created_by_name text, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, created_at timestamp with time zone);
CREATE TABLE public.parties (id uuid, name text, party_type party_type, phone text, address text, opening_due numeric, opening_advance numeric, opening_payable numeric, opening_notes text, created_by uuid, created_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.payslips (id uuid, employee_id uuid, employee_name text, iqama text, shop_id uuid, shop_name text, month date, basic numeric(12,2), absent_days numeric(5,1), absence_deduction numeric(12,2), overtime_hours numeric(6,1), overtime_amount numeric(12,2), bonus numeric(12,2), advance_deduction numeric(12,2), penalty numeric(12,2), net numeric(12,2), status text, paid_at timestamp with time zone, paid_by uuid, pay_method text, wallet_entry_id uuid, notes text, created_by uuid, created_at timestamp with time zone, advance_due_after numeric);
CREATE TABLE public.pos_customer_opening_edits (id uuid, customer_id uuid, old_value numeric, new_value numeric, note text, changed_by uuid, changed_at timestamp with time zone);
CREATE TABLE public.pos_customers (id uuid, name text, phone text, alias text, opening_due numeric, notes text, is_active boolean, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, address text, credit_limit numeric, customer_type text, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, vat_number text, tags text[], name_ar text, is_business boolean, cr_number text, building_no text, street text, district text, city text, postal_code text, country text);
CREATE TABLE public.pos_opening_stock_history (id uuid, old_value numeric, new_value numeric, note text, changed_by uuid, changed_at timestamp with time zone);
CREATE TABLE public.pos_payment_allocations (id uuid, payment_id uuid, sale_id uuid, customer_id uuid, amount numeric(18,2), receipt_amount numeric, receipt_date date, created_by uuid, created_at timestamp with time zone, note text, reversed_at timestamp with time zone, reversed_by uuid, reversal_note text);
CREATE TABLE public.pos_payments (id uuid, customer_id uuid, amount numeric, method text, txn_date date, notes text, sale_id uuid, kind text, created_by uuid, created_at timestamp with time zone, wh_expense_id uuid, allocated_amount numeric(18,2));
CREATE TABLE public.pos_sale_edits (id uuid, sale_id uuid, changed_by uuid, changed_at timestamp with time zone, diff jsonb, note text);
CREATE TABLE public.price_compare_products (id uuid, user_id uuid, name text, barcode text, category text, brand text, unit text, notes text, image_url text, created_at timestamp with time zone, updated_at timestamp with time zone, sale_price numeric, created_by_name text, created_by_role text);
CREATE TABLE public.price_compare_records (id uuid, user_id uuid, product_id uuid, record_date date, market_name text, supplier_name text, purchase_price numeric, selling_price numeric, offer_price numeric, notes text, image_url text, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.profiles (id uuid, full_name text, email text, created_at timestamp with time zone, is_disabled boolean, username text, mobile text, failed_login_count integer, last_failed_at timestamp with time zone, landing_page text, avatar_url text, assigned_area text, employee_id text, can_credit_sales boolean, can_create_customers boolean, max_discount_pct numeric, salesman_settings jsonb, last_active_at timestamp with time zone);
CREATE TABLE public.profit_snapshots (id uuid, name text, period_from date, period_to date, scope text, shop_id uuid, shop_name text, cash_position numeric, total_expense numeric, net_profit numeric, payload jsonb, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.pt_audit (id uuid, entry_id uuid, action text, old_data jsonb, new_data jsonb, actor uuid, created_at timestamp with time zone);
CREATE TABLE public.pt_company_documents (id uuid, company_id uuid, doc_type text, file_path text, file_name text, file_size integer, mime_type text, uploaded_by uuid, created_at timestamp with time zone);
CREATE TABLE public.pt_daily_ledgers (id uuid, shop_id uuid, business_date date, status text, locked_by uuid, locked_at timestamp with time zone, reopened_by uuid, reopened_at timestamp with time zone, reopen_reason text, lock_count integer, created_at timestamp with time zone);
CREATE TABLE public.pt_day_verifications (id uuid, shop_id uuid, business_date date, revision integer, status text, image_path text, image_uploaded_at timestamp with time zone, final_by uuid, final_at timestamp with time zone, total_entries integer, snapshot jsonb, reopened_by uuid, reopened_at timestamp with time zone, reopen_reason text);
CREATE TABLE public.pt_entries (id uuid, shop_id uuid, entry_date date, entry_type text, company_id uuid, supplier_vat_no text, invoice_no text, invoice_date date, amount_mode text, vat_treatment text, classification text, recoverable boolean, vat_rate_bp integer, entered_halalas bigint, net_halalas bigint, vat_halalas bigint, gross_halalas bigint, payment_type text, attachment_path text, notes text, status text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, ledger_id uuid, void_reason text, paid_halalas bigint, cash_paid_halalas bigint, bank_paid_halalas bigint, original_due_halalas bigint, outstanding_due_halalas bigint, payment_status text, bank_payment_method text, bank_account text, bank_reference text);
CREATE TABLE public.pt_entry_attachments (id uuid, entry_id uuid, path text, file_name text, content_type text, size_bytes integer, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.pt_ledger_closings (id uuid, ledger_id uuid, version integer, shop_id uuid, business_date date, final_balance_halalas bigint, totals jsonb, verification_snapshot jsonb, note text, closed_by uuid, closed_at timestamp with time zone);
CREATE TABLE public.pt_report_templates (id uuid, user_id uuid, name text, configuration jsonb, is_default boolean, created_at timestamp with time zone);
CREATE TABLE public.pt_settings (id integer, standard_rate_bp integer, updated_at timestamp with time zone, updated_by uuid);
CREATE TABLE public.purchaser_companies (id uuid, name text, name_norm text GENERATED ALWAYS AS (lower(regexp_replace(btrim(name), '\s+'::text, ' '::text, 'g'::text))) STORED, code text, code_norm text GENERATED ALWAYS AS (NULLIF(lower(btrim(COALESCE(code, ''::text))), ''::text)) STORED, phone text, description text, is_active boolean, created_by uuid, updated_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, vat_number text, legal_name text, arabic_name text, supplier_type text, vat_status text, cr_number text, country text, building_number text, street_name text, district text, city text, postal_code text, additional_number text, full_address text, contact_person text, mobile_number text, whatsapp_number text, email text, website text, verification_status text, verified_by uuid, verified_at timestamp with time zone, verification_notes text, review_status text, reviewed_by uuid, reviewed_at timestamp with time zone, review_note text, review_reason text);
CREATE TABLE public.push_outbox (id bigint, created_at timestamp with time zone, module text, action text, title text, body text, url text, actor uuid, sent_at timestamp with time zone, target uuid);
CREATE TABLE public.push_settings (id integer, enabled boolean, rules jsonb, notify_self boolean, updated_at timestamp with time zone, alert_times jsonb, alert_last jsonb);
CREATE TABLE public.push_subscriptions (id bigint, user_id uuid, endpoint text, p256dh text, auth text, user_agent text, created_at timestamp with time zone);
CREATE TABLE public.push_tickets (token_hash text, expires_at timestamp with time zone, consumed_at timestamp with time zone);
CREATE TABLE public.push_user_access (user_id uuid, access jsonb, prefs jsonb, updated_at timestamp with time zone);
CREATE TABLE public.push_vapid (id integer, public_key text, private_key text, created_at timestamp with time zone);
CREATE TABLE public.rba_audit_logs (id uuid, actor_user_id uuid, target_user_id uuid, role_id uuid, role_name text, action_type text, old_value jsonb, new_value jsonb, created_at timestamp with time zone);
CREATE TABLE public.rba_permissions (id uuid, permission_key text, module text, section text, feature text, action text, description text);
CREATE TABLE public.rba_role_cashier_scope (id uuid, user_role_id uuid, cashier_id uuid);
CREATE TABLE public.rba_role_permissions (id uuid, role_id uuid, permission_key text);
CREATE TABLE public.rba_role_shop_scope (id uuid, user_role_id uuid, shop_id uuid);
CREATE TABLE public.rba_roles (id uuid, name text, description text, icon text, color text, status text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.rba_user_roles (id uuid, user_id uuid, role_id uuid, assigned_by uuid, assigned_at timestamp with time zone, status text, all_shops boolean, shop_scope text);
CREATE TABLE public.review_requests (id uuid, kind text, ref_id uuid, title text, detail text, requested_by uuid, status text, decided_by uuid, decided_at timestamp with time zone, note text, created_at timestamp with time zone, action text, reason text, changes jsonb);
CREATE TABLE public.sale_line_costs (id uuid, sale_table text, sale_id uuid, line_key text, product_id uuid, qty numeric, selling_price numeric, fifo_cost numeric, profit numeric, layers_used jsonb, created_at timestamp with time zone);
CREATE TABLE public.sales_return_items (id uuid, return_id uuid, product_id uuid, name text, qty numeric, price numeric, line_value numeric, reason text, created_at timestamp with time zone);
CREATE TABLE public.sales_returns (id uuid, sale_id uuid, invoice_number bigint, customer_id uuid, customer_name text, customer_mobile text, total_qty numeric, return_value numeric, refund_type text, refund_amount numeric, notes text, created_by uuid, created_at timestamp with time zone, return_number text, reason text, processed_by_name text);
CREATE TABLE public.shop_ad_popup (id integer, title text, message text, image_url text, button_text text, button_link text, is_active boolean, updated_at timestamp with time zone);
CREATE TABLE public.shop_ads (id uuid, title text, subtitle text, image_url text, button_text text, button_link text, placement text, is_active boolean, start_date timestamp with time zone, end_date timestamp with time zone, priority integer, view_count integer, click_count integer, created_at timestamp with time zone, updated_at timestamp with time zone, created_by uuid, link_type text, link_value text, sort_order integer);
CREATE TABLE public.shop_banners (id uuid, image_url text, link_url text, title text, title_bn text, title_ar text, message text, message_bn text, message_ar text, sort_order integer, is_active boolean, created_at timestamp with time zone, updated_at timestamp with time zone, created_by uuid, description text, start_date timestamp with time zone, end_date timestamp with time zone, link_type text, link_value text);
CREATE TABLE public.shop_categories (id uuid, name text, name_bn text, icon text, sort_order integer, is_active boolean, created_at timestamp with time zone, updated_at timestamp with time zone, created_by uuid, name_ar text, slug text);
CREATE TABLE public.shop_deliveries (id uuid, shop_id uuid, entry_date date, lines jsonb, total_count integer, total_amount numeric(14,2), created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, notes text, attachment_url text);
CREATE TABLE public.shop_delivery_men (id uuid, shop_id uuid, name text, active boolean, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.shop_entries (id uuid, txn_date date, shop_id uuid, cashier_id uuid, entry_type text, pos_sale numeric, cash_sale numeric, bank_sale numeric, credit_sale numeric, difference numeric, purchase_amount numeric, withdraw_amount numeric, notes text, attachment_url text, created_by uuid, created_at timestamp with time zone, ocr_scan_id uuid, ocr_original_amount numeric, ocr_confidence text, expense_amount numeric, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, due_receivable numeric, delete_reason text);
CREATE TABLE public.shop_notifications (id uuid, title text, message text, type shop_notification_type, is_active boolean, is_pinned boolean, expires_at timestamp with time zone, created_at timestamp with time zone, created_by uuid);
CREATE TABLE public.shop_orders (id uuid, order_number integer, customer_name text, customer_mobile text, customer_address text, items jsonb, total numeric, status shop_order_status, notes text, admin_notes text, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.shop_popup_ads (id uuid, title text, subtitle text, image_url text, button_text text, button_link text, is_active boolean, sort_order integer, auto_minimize_seconds integer, created_at timestamp with time zone, updated_at timestamp with time zone, link_type text, link_value text);
CREATE TABLE public.shop_products (id uuid, name text, name_bn text, description text, image_url text, price numeric, stock numeric, category_id uuid, warehouse_item_id uuid, is_visible boolean, is_featured boolean, show_stock boolean, sort_order integer, created_at timestamp with time zone, updated_at timestamp with time zone, created_by uuid, item_code text, min_stock numeric, location text, search_keywords text[], purchase_price numeric, barcode text, tax_rate numeric, tax_inclusive boolean, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, gallery_image_urls text[], name_ar text, category_ids uuid[], compare_price numeric, is_active boolean);
CREATE TABLE public.shop_purchases (id uuid, invoice_number integer, supplier_name text, supplier_mobile text, txn_date date, items jsonb, subtotal numeric, tax numeric, total numeric, notes text, attachment_url text, status text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, memo_date date);
CREATE TABLE public.shop_sales (id uuid, invoice_number integer, customer_name text, customer_mobile text, txn_date date, items jsonb, subtotal numeric, discount numeric, tax numeric, total numeric, payment_method text, notes text, status text, order_id uuid, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, customer_id uuid, paid_amount numeric, due_amount numeric, payment_breakdown jsonb, edit_count integer, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.shops (id uuid, name text, opening_cash numeric(14,2), created_by uuid, created_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, shop_type shop_type, shop_code text, display_name text, logo_url text, status text, vat_number text, cr_number text, license_number text, legal_name text, mobile text, alt_mobile text, whatsapp text, email text, country text, city text, region text, district text, postal_code text, address text, description text, updated_at timestamp with time zone, name_en text, name_ar text, legal_name_ar text, unified_number text, reg_identifier text, reg_expiry date, landline text, website text, street_en text, street_ar text, building_number text, additional_number text, short_address text, address_ar text, invoice_name_en text, invoice_name_ar text, invoice_contact text, invoice_address_en text, invoice_address_ar text, invoice_notes text, internal_notes text, opening_credit numeric);
CREATE TABLE public.stock_count_adjustments (id uuid, session_id uuid, product_id uuid, product_name text, system_qty numeric, physical_qty numeric, diff_qty numeric, diff_value numeric, reason text, note text, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.stock_count_items (id uuid, session_id uuid, product_id uuid, barcode text, name text, category text, purchase_price numeric, frozen_qty numeric, physical_qty numeric, counted_at timestamp with time zone, counted_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.stock_count_sessions (id uuid, name text, count_date date, shop_id uuid, status text, blind_count boolean, scan_mode text, total_products integer, counted_products integer, diff_qty numeric, diff_value numeric, created_by uuid, approved_by uuid, approved_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, stock_applied boolean, stock_applied_at timestamp with time zone, stock_applied_by uuid);
CREATE TABLE public.sub_categories (id uuid, category_id uuid, name text, created_by uuid, created_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.transactions (id uuid, type txn_type, shop_id uuid, amount numeric(14,2), payment_method pay_method, notes text, attachment_url text, txn_date date, created_by uuid, created_at timestamp with time zone, category text, subcategory text, cashier text, source text, source_ref_id uuid, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.user_page_access (user_id uuid, page_key text, created_at timestamp with time zone);
CREATE TABLE public.user_roles (id uuid, user_id uuid, role app_role);
CREATE TABLE public.user_shop_access (id uuid, user_id uuid, shop_id uuid, created_at timestamp with time zone);
CREATE TABLE public.vault_actions (id uuid, document_id uuid, action_type text, due_date date, responsible_user_id uuid, notes text, is_done boolean, done_at timestamp with time zone, done_by uuid, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.vault_categories (id uuid, name text, parent_id uuid, kind text, sort_order integer, is_active boolean, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.vault_document_versions (id uuid, document_id uuid, version_label text, file_path text, file_name text, mime text, issue_date date, expiry_date date, renewal_cost numeric, notes text, is_current boolean, kind text, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.vault_documents (id uuid, name text, category_id uuid, folder_id uuid, doc_number text, issued_by text, issue_date date, expiry_date date, renewal_date date, responsible_user_id uuid, tags text[], notes text, reminder_days integer[], custom_reminders date[], is_sensitive boolean, allowed_roles text[], allowed_users uuid[], renewal_fee_pending boolean, is_archived boolean, archived_at timestamp with time zone, archived_by uuid, created_by uuid, updated_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, shop_id uuid);
CREATE TABLE public.vault_favorites (user_id uuid, document_id uuid, created_at timestamp with time zone);
CREATE TABLE public.vault_folders (id uuid, name text, sort_order integer, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.vault_transactions (id uuid, title text, txn_type text, category_id uuid, amount numeric, txn_date date, party text, payment_method text, reference text, document_id uuid, version_id uuid, notes text, receipt_path text, receipt_mime text, created_by uuid, updated_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, shop_id uuid);
CREATE TABLE public.warehouse_items (id uuid, product_name text, quantity numeric(14,2), purchase_price numeric(14,2), created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.warehouse_ledger (id uuid, party_name text, entry_type wh_entry_type, payment_status wh_pay_status, amount numeric, paid_amount numeric, remaining_due numeric, txn_date date, notes text, attachment_url text, created_by uuid, created_at timestamp with time zone, party_id uuid, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid);
CREATE TABLE public.website_settings (id integer, settings jsonb, updated_at timestamp with time zone, updated_by uuid);
CREATE TABLE public.wholesale_expense_categories (id uuid, name text, sort_order integer, is_active boolean, created_at timestamp with time zone);
CREATE TABLE public.wholesale_expenses (id uuid, expense_date date, category_id uuid, category text, amount numeric(14,2), payment_method pay_method, notes text, reference_no text, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, is_deleted boolean, deleted_at timestamp with time zone, deleted_by uuid, paid_from text, customer_id uuid, bank_account text);
CREATE TABLE public.wholesale_stock_checks (product_id uuid, checked_at timestamp with time zone, checked_by uuid);
CREATE TABLE public.zatca_egs (id integer, environment text, egs_name text, egs_serial text, branch_name text, industry text, invoice_types text, onboarding_status text, csr_generated_at timestamp with time zone, compliance_csid_at timestamp with time zone, compliance_checks jsonb, production_csid_at timestamp with time zone, certificate_expires_at timestamp with time zone, last_test_at timestamp with time zone, last_test_ok boolean, last_error text, updated_at timestamp with time zone);
CREATE TABLE public.zatca_egs_secrets (id integer, private_key_hex text, public_key_der_b64 text, csr_b64 text, compliance_token text, compliance_secret text, compliance_request_id text, production_token text, production_secret text, updated_at timestamp with time zone);
CREATE TABLE public.zatca_events (id uuid, invoice_id uuid, event text, status text, detail jsonb, created_by uuid, created_at timestamp with time zone);
CREATE TABLE public.zatca_invoices (id uuid, uuid uuid, icv bigint, invoice_number text, sale_id uuid, invoice_type text, doc_type text, original_invoice_id uuid, issued_at timestamp with time zone, supply_date date, currency text, payment_means text, seller jsonb, buyer jsonb, lines jsonb, totals jsonb, qr_tlv text, zatca_status text, zatca_response jsonb, invoice_hash text, previous_hash text, signed_xml text, created_by uuid, created_at timestamp with time zone, note_reason text, note_reason_code text, environment text, submitted_at timestamp with time zone, validation jsonb, display jsonb);
CREATE TABLE public.zatca_seller_profile (id integer, legal_name text, legal_name_ar text, vat_number text, cr_number text, building_no text, street text, district text, city text, postal_code text, country_subdivision text, country text, additional_address text, phone text, email text, logo_url text, updated_at timestamp with time zone, updated_by uuid, website text);

-- ===== NOT NULL =====
ALTER TABLE public.activity_retention ALTER COLUMN days SET NOT NULL;
ALTER TABLE public.activity_retention ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.activity_retention ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.ai_config ALTER COLUMN credit_loaded_usd SET NOT NULL;
ALTER TABLE public.ai_config ALTER COLUMN credit_since SET NOT NULL;
ALTER TABLE public.ai_config ALTER COLUMN hard_stop SET NOT NULL;
ALTER TABLE public.ai_config ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.ai_config ALTER COLUMN monthly_limit_usd SET NOT NULL;
ALTER TABLE public.ai_config ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.ai_config ALTER COLUMN usd_to_sar SET NOT NULL;
ALTER TABLE public.ai_memory ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.ai_memory ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.ai_memory ALTER COLUMN note SET NOT NULL;
ALTER TABLE public.ai_usage_log ALTER COLUMN cost_usd SET NOT NULL;
ALTER TABLE public.ai_usage_log ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.ai_usage_log ALTER COLUMN feature SET NOT NULL;
ALTER TABLE public.ai_usage_log ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.ai_usage_log ALTER COLUMN input_tokens SET NOT NULL;
ALTER TABLE public.ai_usage_log ALTER COLUMN ok SET NOT NULL;
ALTER TABLE public.ai_usage_log ALTER COLUMN output_tokens SET NOT NULL;
ALTER TABLE public.app_operation_audit ALTER COLUMN action SET NOT NULL;
ALTER TABLE public.app_operation_audit ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.app_operation_audit ALTER COLUMN details SET NOT NULL;
ALTER TABLE public.app_operation_audit ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.app_operation_audit ALTER COLUMN module SET NOT NULL;
ALTER TABLE public.app_operation_audit ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.app_operation_audit ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN cf_require_attachment SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN currency SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN opening_bank_balance SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN opening_cash_received SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN opening_company_balance SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN opening_due_receivable SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN opening_stock_value SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN opening_supplier_payable SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN opening_warehouse_balance SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN presentation_preferences SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN sales_delivery_permissions SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN salesman_request_show_oos SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN stock_validation_mode SET NOT NULL;
ALTER TABLE public.app_settings ALTER COLUMN vault_permissions SET NOT NULL;
ALTER TABLE public.app_user_connections ALTER COLUMN connection_key_ciphertext SET NOT NULL;
ALTER TABLE public.app_user_connections ALTER COLUMN connector_id SET NOT NULL;
ALTER TABLE public.app_user_connections ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.app_user_connections ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.app_user_connections ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.app_user_connections ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.app_user_preferences ALTER COLUMN preferences SET NOT NULL;
ALTER TABLE public.app_user_preferences ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.app_user_preferences ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.backup_runs ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.backup_runs ALTER COLUMN run_at SET NOT NULL;
ALTER TABLE public.backup_runs ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN day_date SET NOT NULL;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.cash_flow_day_locks ALTER COLUMN day_date SET NOT NULL;
ALTER TABLE public.cash_flow_day_locks ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.cash_flow_day_locks ALTER COLUMN is_locked SET NOT NULL;
ALTER TABLE public.cash_flow_day_locks ALTER COLUMN locked_at SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN cash_amount SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN company SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN credit_amount SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN day_date SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN due_amount SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN verify_status SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN day_date SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN from_user SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN to_user SET NOT NULL;
ALTER TABLE public.cash_handovers ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN cash_in_app SET NOT NULL;
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN cash_in_hand SET NOT NULL;
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN difference SET NOT NULL;
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN snapshot_date SET NOT NULL;
ALTER TABLE public.cash_returns ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.cash_returns ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.cash_returns ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.cash_returns ALTER COLUMN day_date SET NOT NULL;
ALTER TABLE public.cash_returns ALTER COLUMN from_user SET NOT NULL;
ALTER TABLE public.cash_returns ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.cash_returns ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.cashiers ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.cashiers ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.cashiers ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.cashiers ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.cashiers ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.categories ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.categories ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.categories ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.categories ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.categories ALTER COLUMN txn_type SET NOT NULL;
ALTER TABLE public.cf_activity_log ALTER COLUMN action SET NOT NULL;
ALTER TABLE public.cf_activity_log ALTER COLUMN actor SET NOT NULL;
ALTER TABLE public.cf_activity_log ALTER COLUMN at SET NOT NULL;
ALTER TABLE public.cf_activity_log ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.cf_activity_log ALTER COLUMN meta SET NOT NULL;
ALTER TABLE public.company_aliases ALTER COLUMN alias SET NOT NULL;
ALTER TABLE public.company_aliases ALTER COLUMN alias_normalized SET NOT NULL;
ALTER TABLE public.company_aliases ALTER COLUMN canonical SET NOT NULL;
ALTER TABLE public.company_aliases ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.company_aliases ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.company_aliases ALTER COLUMN source SET NOT NULL;
ALTER TABLE public.company_aliases ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.company_aliases ALTER COLUMN usage_count SET NOT NULL;
ALTER TABLE public.company_opening ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.company_opening ALTER COLUMN failed_attempts SET NOT NULL;
ALTER TABLE public.company_opening ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.company_opening ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.company_opening_balances ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.company_opening_balances ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.company_opening_balances ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.company_opening_balances ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.company_opening_balances ALTER COLUMN month SET NOT NULL;
ALTER TABLE public.company_opening_balances ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.company_opening_history ALTER COLUMN changed_at SET NOT NULL;
ALTER TABLE public.company_opening_history ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.company_opening_history ALTER COLUMN new_amount SET NOT NULL;
ALTER TABLE public.company_opening_history ALTER COLUMN old_amount SET NOT NULL;
ALTER TABLE public.company_transactions ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.company_transactions ALTER COLUMN category SET NOT NULL;
ALTER TABLE public.company_transactions ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.company_transactions ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.company_transactions ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.company_transactions ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.company_transactions ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.company_transactions ALTER COLUMN txn_type SET NOT NULL;
ALTER TABLE public.company_transactions ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN cash_sale SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN closing_date SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN counted_cash SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN difference SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN distribution SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN distribution_total SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN expected_cash SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN expense SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN holders SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN opening_cash SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN purchase SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.daily_closings ALTER COLUMN withdraw SET NOT NULL;
ALTER TABLE public.emp_locations ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.emp_locations ALTER COLUMN lat SET NOT NULL;
ALTER TABLE public.emp_locations ALTER COLUMN lng SET NOT NULL;
ALTER TABLE public.emp_locations ALTER COLUMN recorded_at SET NOT NULL;
ALTER TABLE public.emp_locations ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.emp_tracking ALTER COLUMN tracking_enabled SET NOT NULL;
ALTER TABLE public.emp_tracking ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.emp_tracking ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.employee_entries ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.employee_entries ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.employee_entries ALTER COLUMN employee_id SET NOT NULL;
ALTER TABLE public.employee_entries ALTER COLUMN entry_type SET NOT NULL;
ALTER TABLE public.employee_entries ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.employee_entries ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.employee_entries ALTER COLUMN kind SET NOT NULL;
ALTER TABLE public.employee_entries ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.employee_expense_categories ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.employee_expense_categories ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.employee_expense_categories ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.employee_expense_categories ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.employee_expense_categories ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE public.employee_expense_categories ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN employee_id SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN kind SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN note SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.employee_expenses ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.employee_wallets ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.employee_wallets ALTER COLUMN employee_id SET NOT NULL;
ALTER TABLE public.employee_wallets ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.employee_wallets ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.employees ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.employees ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.employees ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.employees ALTER COLUMN monthly_salary SET NOT NULL;
ALTER TABLE public.employees ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.employees ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.employees ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.entity_history ALTER COLUMN action SET NOT NULL;
ALTER TABLE public.entity_history ALTER COLUMN changed_at SET NOT NULL;
ALTER TABLE public.entity_history ALTER COLUMN changes SET NOT NULL;
ALTER TABLE public.entity_history ALTER COLUMN entity_id SET NOT NULL;
ALTER TABLE public.entity_history ALTER COLUMN entity_type SET NOT NULL;
ALTER TABLE public.entity_history ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.entry_approvals ALTER COLUMN action SET NOT NULL;
ALTER TABLE public.entry_approvals ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.entry_approvals ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.entry_approvals ALTER COLUMN requested_by SET NOT NULL;
ALTER TABLE public.entry_approvals ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.entry_rules ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.entry_rules ALTER COLUMN rules SET NOT NULL;
ALTER TABLE public.entry_rules ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.entry_warning_log ALTER COLUMN action_taken SET NOT NULL;
ALTER TABLE public.entry_warning_log ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.entry_warning_log ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.entry_warning_log ALTER COLUMN meta SET NOT NULL;
ALTER TABLE public.entry_warning_log ALTER COLUMN transaction_type SET NOT NULL;
ALTER TABLE public.entry_warning_log ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.entry_warning_log ALTER COLUMN warning_type SET NOT NULL;
ALTER TABLE public.er_delete_reasons ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.er_delete_reasons ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.er_delete_reasons ALTER COLUMN reason SET NOT NULL;
ALTER TABLE public.er_delete_reasons ALTER COLUMN row_id SET NOT NULL;
ALTER TABLE public.er_delete_reasons ALTER COLUMN table_name SET NOT NULL;
ALTER TABLE public.er_delete_reasons ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.erp_password_copies ALTER COLUMN secret SET NOT NULL;
ALTER TABLE public.erp_password_copies ALTER COLUMN set_at SET NOT NULL;
ALTER TABLE public.erp_password_copies ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.erp_user_credentials ALTER COLUMN password_hash SET NOT NULL;
ALTER TABLE public.erp_user_credentials ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.erp_user_credentials ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.gs_change_log ALTER COLUMN action SET NOT NULL;
ALTER TABLE public.gs_change_log ALTER COLUMN changed_at SET NOT NULL;
ALTER TABLE public.gs_change_log ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.gs_change_log ALTER COLUMN table_name SET NOT NULL;
ALTER TABLE public.gs_month_files ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.gs_month_files ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.gs_month_files ALTER COLUMN spreadsheet_id SET NOT NULL;
ALTER TABLE public.gs_month_files ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.gs_oauth_pending ALTER COLUMN expires_at SET NOT NULL;
ALTER TABLE public.gs_oauth_pending ALTER COLUMN nonce_hash SET NOT NULL;
ALTER TABLE public.gs_oauth_pending ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.gs_report_delivery_tickets ALTER COLUMN expires_at SET NOT NULL;
ALTER TABLE public.gs_report_delivery_tickets ALTER COLUMN token_hash SET NOT NULL;
ALTER TABLE public.gs_report_delivery_tickets ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN attempts SET NOT NULL;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN auto_retry SET NOT NULL;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN next_attempt_at SET NOT NULL;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN operation SET NOT NULL;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN record_id SET NOT NULL;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN source_table SET NOT NULL;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.gs_sync_sources ALTER COLUMN columns SET NOT NULL;
ALTER TABLE public.gs_sync_sources ALTER COLUMN key_column SET NOT NULL;
ALTER TABLE public.gs_sync_sources ALTER COLUMN table_name SET NOT NULL;
ALTER TABLE public.gs_sync_sources ALTER COLUMN title SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN enabled SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN extra_reports SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN initial_completed SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN initial_requested SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN initial_source SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN next_attempt_at SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN paused SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN reconnect_required SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN report_only SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN report_revision SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN stock_inventory_enabled SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN sync_create SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN sync_delete SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN sync_immediate SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN sync_update SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.gs_sync_targets ALTER COLUMN wholesale_summary_enabled SET NOT NULL;
ALTER TABLE public.image_library ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.image_library ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.image_library ALTER COLUMN query_key SET NOT NULL;
ALTER TABLE public.image_library ALTER COLUMN url SET NOT NULL;
ALTER TABLE public.image_search_cache ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.image_search_cache ALTER COLUMN query_key SET NOT NULL;
ALTER TABLE public.image_search_cache ALTER COLUMN results SET NOT NULL;
ALTER TABLE public.image_search_providers ALTER COLUMN enabled SET NOT NULL;
ALTER TABLE public.image_search_providers ALTER COLUMN priority SET NOT NULL;
ALTER TABLE public.image_search_providers ALTER COLUMN provider SET NOT NULL;
ALTER TABLE public.image_search_providers ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.image_search_providers ALTER COLUMN used_count SET NOT NULL;
ALTER TABLE public.image_search_settings ALTER COLUMN auto_fallback SET NOT NULL;
ALTER TABLE public.image_search_settings ALTER COLUMN cache_days SET NOT NULL;
ALTER TABLE public.image_search_settings ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.image_search_settings ALTER COLUMN results_per_search SET NOT NULL;
ALTER TABLE public.inventory_layers ALTER COLUMN available_qty SET NOT NULL;
ALTER TABLE public.inventory_layers ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.inventory_layers ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.inventory_layers ALTER COLUMN original_qty SET NOT NULL;
ALTER TABLE public.inventory_layers ALTER COLUMN owner_type SET NOT NULL;
ALTER TABLE public.inventory_layers ALTER COLUMN product_id SET NOT NULL;
ALTER TABLE public.inventory_layers ALTER COLUMN purchase_date SET NOT NULL;
ALTER TABLE public.inventory_layers ALTER COLUMN source_type SET NOT NULL;
ALTER TABLE public.inventory_layers ALTER COLUMN unit_cost SET NOT NULL;
ALTER TABLE public.inventory_movements ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.inventory_movements ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.inventory_movements ALTER COLUMN owner_type SET NOT NULL;
ALTER TABLE public.inventory_movements ALTER COLUMN product_id SET NOT NULL;
ALTER TABLE public.inventory_movements ALTER COLUMN qty SET NOT NULL;
ALTER TABLE public.inventory_movements ALTER COLUMN ref_type SET NOT NULL;
ALTER TABLE public.inventory_movements ALTER COLUMN shortage SET NOT NULL;
ALTER TABLE public.inventory_movements ALTER COLUMN unit_cost SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN a4 SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN a4_columns SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN allow_partial_credit SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN am80_fields SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN auto_submit SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN cert_expiry_warning SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN cn_prefix SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN credit_reasons SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN debit_reasons SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN default_format SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN dn_prefix SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN failure_alert SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_bank SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_email SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_instructions SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_phone SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_signature SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_stamp SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_terms SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_website SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN inv_prefix SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN number_digits SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN old_balance_label SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN outstanding_label SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN payment_terms_days SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN show_footer SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN show_old_balance SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN show_total_outstanding SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.invoice_settings ALTER COLUMN year_in_number SET NOT NULL;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN blocks SET NOT NULL;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN is_default SET NOT NULL;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN owner_id SET NOT NULL;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN settings SET NOT NULL;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.manual_payslip_batches ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.manual_payslip_batches ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.manual_payslip_batches ALTER COLUMN month SET NOT NULL;
ALTER TABLE public.manual_payslip_batches ALTER COLUMN rows SET NOT NULL;
ALTER TABLE public.manual_payslip_batches ALTER COLUMN title SET NOT NULL;
ALTER TABLE public.manual_payslip_batches ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN bank_balance SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN closed_at SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN company_expense SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN company_income SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN final_business_profit SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN month SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN snapshot SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN total_shop_cash_position SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN total_shop_expense SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN total_shop_income SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN total_shop_profit SET NOT NULL;
ALTER TABLE public.monthly_closings ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.monthly_snapshots ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.monthly_snapshots ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.monthly_snapshots ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.monthly_snapshots ALTER COLUMN is_hard_close SET NOT NULL;
ALTER TABLE public.monthly_snapshots ALTER COLUMN label SET NOT NULL;
ALTER TABLE public.monthly_snapshots ALTER COLUMN month SET NOT NULL;
ALTER TABLE public.monthly_snapshots ALTER COLUMN payload SET NOT NULL;
ALTER TABLE public.name_translations ALTER COLUMN "out" SET NOT NULL;
ALTER TABLE public.name_translations ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.name_translations ALTER COLUMN lang SET NOT NULL;
ALTER TABLE public.name_translations ALTER COLUMN src SET NOT NULL;
ALTER TABLE public.notification_email_log ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.notification_email_log ALTER COLUMN recipient_email SET NOT NULL;
ALTER TABLE public.notification_email_log ALTER COLUMN sent_at SET NOT NULL;
ALTER TABLE public.notification_email_log ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.notification_recipients ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.notification_recipients ALTER COLUMN email SET NOT NULL;
ALTER TABLE public.notification_recipients ALTER COLUMN event_flags SET NOT NULL;
ALTER TABLE public.notification_recipients ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.notification_recipients ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.notification_recipients ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.notification_tokens ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.notification_tokens ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.notification_tokens ALTER COLUMN token SET NOT NULL;
ALTER TABLE public.notification_tokens ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.notification_tokens ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.overview_categories ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.overview_categories ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.overview_categories ALTER COLUMN entry_type SET NOT NULL;
ALTER TABLE public.overview_categories ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.overview_categories ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.overview_categories ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.overview_categories ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.overview_entries ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.overview_entries ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.overview_entries ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.overview_entries ALTER COLUMN entry_type SET NOT NULL;
ALTER TABLE public.overview_entries ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.overview_entries ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.overview_entries ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.overview_entries ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.owner_report_snapshots ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.owner_report_snapshots ALTER COLUMN from_date SET NOT NULL;
ALTER TABLE public.owner_report_snapshots ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.owner_report_snapshots ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.owner_report_snapshots ALTER COLUMN period_label SET NOT NULL;
ALTER TABLE public.owner_report_snapshots ALTER COLUMN storage_path SET NOT NULL;
ALTER TABLE public.owner_report_snapshots ALTER COLUMN to_date SET NOT NULL;
ALTER TABLE public.parties ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.parties ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.parties ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.parties ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.parties ALTER COLUMN opening_advance SET NOT NULL;
ALTER TABLE public.parties ALTER COLUMN opening_due SET NOT NULL;
ALTER TABLE public.parties ALTER COLUMN opening_payable SET NOT NULL;
ALTER TABLE public.parties ALTER COLUMN party_type SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN absence_deduction SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN absent_days SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN advance_deduction SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN basic SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN bonus SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN employee_id SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN employee_name SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN month SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN net SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN overtime_amount SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN overtime_hours SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN penalty SET NOT NULL;
ALTER TABLE public.payslips ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN changed_at SET NOT NULL;
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN customer_id SET NOT NULL;
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN new_value SET NOT NULL;
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN old_value SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN country SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN credit_limit SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN customer_type SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN is_business SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN opening_due SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN tags SET NOT NULL;
ALTER TABLE public.pos_customers ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.pos_opening_stock_history ALTER COLUMN changed_at SET NOT NULL;
ALTER TABLE public.pos_opening_stock_history ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pos_opening_stock_history ALTER COLUMN new_value SET NOT NULL;
ALTER TABLE public.pos_opening_stock_history ALTER COLUMN old_value SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN customer_id SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN note SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN payment_id SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN receipt_amount SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN receipt_date SET NOT NULL;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN sale_id SET NOT NULL;
ALTER TABLE public.pos_payments ALTER COLUMN allocated_amount SET NOT NULL;
ALTER TABLE public.pos_payments ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.pos_payments ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.pos_payments ALTER COLUMN customer_id SET NOT NULL;
ALTER TABLE public.pos_payments ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pos_payments ALTER COLUMN kind SET NOT NULL;
ALTER TABLE public.pos_payments ALTER COLUMN method SET NOT NULL;
ALTER TABLE public.pos_payments ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.pos_sale_edits ALTER COLUMN changed_at SET NOT NULL;
ALTER TABLE public.pos_sale_edits ALTER COLUMN diff SET NOT NULL;
ALTER TABLE public.pos_sale_edits ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pos_sale_edits ALTER COLUMN sale_id SET NOT NULL;
ALTER TABLE public.price_compare_products ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.price_compare_products ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.price_compare_products ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.price_compare_products ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.price_compare_products ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.price_compare_records ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.price_compare_records ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.price_compare_records ALTER COLUMN product_id SET NOT NULL;
ALTER TABLE public.price_compare_records ALTER COLUMN purchase_price SET NOT NULL;
ALTER TABLE public.price_compare_records ALTER COLUMN record_date SET NOT NULL;
ALTER TABLE public.price_compare_records ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.price_compare_records ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN can_create_customers SET NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN can_credit_sales SET NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN failed_login_count SET NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN is_disabled SET NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN max_discount_pct SET NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN salesman_settings SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN cash_position SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN net_profit SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN payload SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN period_from SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN period_to SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN scope SET NOT NULL;
ALTER TABLE public.profit_snapshots ALTER COLUMN total_expense SET NOT NULL;
ALTER TABLE public.pt_audit ALTER COLUMN action SET NOT NULL;
ALTER TABLE public.pt_audit ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.pt_audit ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pt_company_documents ALTER COLUMN company_id SET NOT NULL;
ALTER TABLE public.pt_company_documents ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.pt_company_documents ALTER COLUMN doc_type SET NOT NULL;
ALTER TABLE public.pt_company_documents ALTER COLUMN file_name SET NOT NULL;
ALTER TABLE public.pt_company_documents ALTER COLUMN file_path SET NOT NULL;
ALTER TABLE public.pt_company_documents ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN business_date SET NOT NULL;
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN lock_count SET NOT NULL;
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN business_date SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN final_at SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN final_by SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN image_path SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN revision SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN snapshot SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.pt_day_verifications ALTER COLUMN total_entries SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN amount_mode SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN classification SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN entered_halalas SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN entry_date SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN entry_type SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN gross_halalas SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN net_halalas SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN recoverable SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN vat_halalas SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN vat_rate_bp SET NOT NULL;
ALTER TABLE public.pt_entries ALTER COLUMN vat_treatment SET NOT NULL;
ALTER TABLE public.pt_entry_attachments ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.pt_entry_attachments ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.pt_entry_attachments ALTER COLUMN entry_id SET NOT NULL;
ALTER TABLE public.pt_entry_attachments ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pt_entry_attachments ALTER COLUMN path SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN business_date SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN closed_at SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN closed_by SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN final_balance_halalas SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN ledger_id SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN totals SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN verification_snapshot SET NOT NULL;
ALTER TABLE public.pt_ledger_closings ALTER COLUMN version SET NOT NULL;
ALTER TABLE public.pt_report_templates ALTER COLUMN configuration SET NOT NULL;
ALTER TABLE public.pt_report_templates ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.pt_report_templates ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pt_report_templates ALTER COLUMN is_default SET NOT NULL;
ALTER TABLE public.pt_report_templates ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.pt_report_templates ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.pt_settings ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.pt_settings ALTER COLUMN standard_rate_bp SET NOT NULL;
ALTER TABLE public.pt_settings ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.purchaser_companies ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.purchaser_companies ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.purchaser_companies ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.purchaser_companies ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.purchaser_companies ALTER COLUMN review_status SET NOT NULL;
ALTER TABLE public.purchaser_companies ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.purchaser_companies ALTER COLUMN verification_status SET NOT NULL;
ALTER TABLE public.push_outbox ALTER COLUMN action SET NOT NULL;
ALTER TABLE public.push_outbox ALTER COLUMN body SET NOT NULL;
ALTER TABLE public.push_outbox ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.push_outbox ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.push_outbox ALTER COLUMN module SET NOT NULL;
ALTER TABLE public.push_outbox ALTER COLUMN title SET NOT NULL;
ALTER TABLE public.push_outbox ALTER COLUMN url SET NOT NULL;
ALTER TABLE public.push_settings ALTER COLUMN alert_last SET NOT NULL;
ALTER TABLE public.push_settings ALTER COLUMN alert_times SET NOT NULL;
ALTER TABLE public.push_settings ALTER COLUMN enabled SET NOT NULL;
ALTER TABLE public.push_settings ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.push_settings ALTER COLUMN notify_self SET NOT NULL;
ALTER TABLE public.push_settings ALTER COLUMN rules SET NOT NULL;
ALTER TABLE public.push_settings ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.push_subscriptions ALTER COLUMN auth SET NOT NULL;
ALTER TABLE public.push_subscriptions ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.push_subscriptions ALTER COLUMN endpoint SET NOT NULL;
ALTER TABLE public.push_subscriptions ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.push_subscriptions ALTER COLUMN p256dh SET NOT NULL;
ALTER TABLE public.push_subscriptions ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.push_tickets ALTER COLUMN expires_at SET NOT NULL;
ALTER TABLE public.push_tickets ALTER COLUMN token_hash SET NOT NULL;
ALTER TABLE public.push_user_access ALTER COLUMN access SET NOT NULL;
ALTER TABLE public.push_user_access ALTER COLUMN prefs SET NOT NULL;
ALTER TABLE public.push_user_access ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.push_user_access ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.push_vapid ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.push_vapid ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.push_vapid ALTER COLUMN private_key SET NOT NULL;
ALTER TABLE public.push_vapid ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE public.rba_audit_logs ALTER COLUMN action_type SET NOT NULL;
ALTER TABLE public.rba_audit_logs ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.rba_audit_logs ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.rba_permissions ALTER COLUMN action SET NOT NULL;
ALTER TABLE public.rba_permissions ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.rba_permissions ALTER COLUMN module SET NOT NULL;
ALTER TABLE public.rba_permissions ALTER COLUMN permission_key SET NOT NULL;
ALTER TABLE public.rba_role_cashier_scope ALTER COLUMN cashier_id SET NOT NULL;
ALTER TABLE public.rba_role_cashier_scope ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.rba_role_cashier_scope ALTER COLUMN user_role_id SET NOT NULL;
ALTER TABLE public.rba_role_permissions ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.rba_role_permissions ALTER COLUMN permission_key SET NOT NULL;
ALTER TABLE public.rba_role_permissions ALTER COLUMN role_id SET NOT NULL;
ALTER TABLE public.rba_role_shop_scope ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.rba_role_shop_scope ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.rba_role_shop_scope ALTER COLUMN user_role_id SET NOT NULL;
ALTER TABLE public.rba_roles ALTER COLUMN color SET NOT NULL;
ALTER TABLE public.rba_roles ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.rba_roles ALTER COLUMN icon SET NOT NULL;
ALTER TABLE public.rba_roles ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.rba_roles ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.rba_roles ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.rba_roles ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.rba_user_roles ALTER COLUMN all_shops SET NOT NULL;
ALTER TABLE public.rba_user_roles ALTER COLUMN assigned_at SET NOT NULL;
ALTER TABLE public.rba_user_roles ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.rba_user_roles ALTER COLUMN role_id SET NOT NULL;
ALTER TABLE public.rba_user_roles ALTER COLUMN shop_scope SET NOT NULL;
ALTER TABLE public.rba_user_roles ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.rba_user_roles ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.review_requests ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.review_requests ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.review_requests ALTER COLUMN kind SET NOT NULL;
ALTER TABLE public.review_requests ALTER COLUMN ref_id SET NOT NULL;
ALTER TABLE public.review_requests ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.review_requests ALTER COLUMN title SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN fifo_cost SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN layers_used SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN line_key SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN profit SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN qty SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN sale_id SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN sale_table SET NOT NULL;
ALTER TABLE public.sale_line_costs ALTER COLUMN selling_price SET NOT NULL;
ALTER TABLE public.sales_return_items ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.sales_return_items ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.sales_return_items ALTER COLUMN line_value SET NOT NULL;
ALTER TABLE public.sales_return_items ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.sales_return_items ALTER COLUMN price SET NOT NULL;
ALTER TABLE public.sales_return_items ALTER COLUMN qty SET NOT NULL;
ALTER TABLE public.sales_return_items ALTER COLUMN return_id SET NOT NULL;
ALTER TABLE public.sales_returns ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.sales_returns ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.sales_returns ALTER COLUMN refund_amount SET NOT NULL;
ALTER TABLE public.sales_returns ALTER COLUMN refund_type SET NOT NULL;
ALTER TABLE public.sales_returns ALTER COLUMN return_value SET NOT NULL;
ALTER TABLE public.sales_returns ALTER COLUMN sale_id SET NOT NULL;
ALTER TABLE public.sales_returns ALTER COLUMN total_qty SET NOT NULL;
ALTER TABLE public.shop_ad_popup ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_ad_popup ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.shop_ad_popup ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN click_count SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN link_type SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN placement SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN priority SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shop_ads ALTER COLUMN view_count SET NOT NULL;
ALTER TABLE public.shop_banners ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_banners ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_banners ALTER COLUMN image_url SET NOT NULL;
ALTER TABLE public.shop_banners ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.shop_banners ALTER COLUMN link_type SET NOT NULL;
ALTER TABLE public.shop_banners ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE public.shop_banners ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shop_categories ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_categories ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_categories ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.shop_categories ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.shop_categories ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE public.shop_categories ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shop_deliveries ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_deliveries ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE public.shop_deliveries ALTER COLUMN entry_date SET NOT NULL;
ALTER TABLE public.shop_deliveries ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_deliveries ALTER COLUMN lines SET NOT NULL;
ALTER TABLE public.shop_deliveries ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.shop_deliveries ALTER COLUMN total_amount SET NOT NULL;
ALTER TABLE public.shop_deliveries ALTER COLUMN total_count SET NOT NULL;
ALTER TABLE public.shop_deliveries ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shop_delivery_men ALTER COLUMN active SET NOT NULL;
ALTER TABLE public.shop_delivery_men ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_delivery_men ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_delivery_men ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.shop_delivery_men ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN bank_sale SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN cash_sale SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN credit_sale SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN difference SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN due_receivable SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN entry_type SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN expense_amount SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN pos_sale SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN purchase_amount SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.shop_entries ALTER COLUMN withdraw_amount SET NOT NULL;
ALTER TABLE public.shop_notifications ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_notifications ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_notifications ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.shop_notifications ALTER COLUMN is_pinned SET NOT NULL;
ALTER TABLE public.shop_notifications ALTER COLUMN title SET NOT NULL;
ALTER TABLE public.shop_notifications ALTER COLUMN type SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN customer_mobile SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN customer_name SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN items SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN order_number SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN total SET NOT NULL;
ALTER TABLE public.shop_orders ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shop_popup_ads ALTER COLUMN auto_minimize_seconds SET NOT NULL;
ALTER TABLE public.shop_popup_ads ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_popup_ads ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_popup_ads ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.shop_popup_ads ALTER COLUMN link_type SET NOT NULL;
ALTER TABLE public.shop_popup_ads ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE public.shop_popup_ads ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN category_ids SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN gallery_image_urls SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN is_featured SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN is_visible SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN min_stock SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN price SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN purchase_price SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN search_keywords SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN show_stock SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN stock SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN tax_inclusive SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN tax_rate SET NOT NULL;
ALTER TABLE public.shop_products ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN invoice_number SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN items SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN subtotal SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN supplier_name SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN tax SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN total SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.shop_purchases ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN customer_name SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN discount SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN due_amount SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN edit_count SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN invoice_number SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN items SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN paid_amount SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN payment_breakdown SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN payment_method SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN subtotal SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN tax SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN total SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.shop_sales ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN opening_cash SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN opening_credit SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN shop_code SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN shop_type SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.shops ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN diff_qty SET NOT NULL;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN diff_value SET NOT NULL;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN physical_qty SET NOT NULL;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN product_id SET NOT NULL;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN product_name SET NOT NULL;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN session_id SET NOT NULL;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN system_qty SET NOT NULL;
ALTER TABLE public.stock_count_items ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.stock_count_items ALTER COLUMN frozen_qty SET NOT NULL;
ALTER TABLE public.stock_count_items ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.stock_count_items ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.stock_count_items ALTER COLUMN product_id SET NOT NULL;
ALTER TABLE public.stock_count_items ALTER COLUMN purchase_price SET NOT NULL;
ALTER TABLE public.stock_count_items ALTER COLUMN session_id SET NOT NULL;
ALTER TABLE public.stock_count_items ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN blind_count SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN count_date SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN counted_products SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN diff_qty SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN diff_value SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN scan_mode SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN stock_applied SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN total_products SET NOT NULL;
ALTER TABLE public.stock_count_sessions ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.sub_categories ALTER COLUMN category_id SET NOT NULL;
ALTER TABLE public.sub_categories ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.sub_categories ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.sub_categories ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.sub_categories ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.transactions ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.transactions ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.transactions ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.transactions ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.transactions ALTER COLUMN payment_method SET NOT NULL;
ALTER TABLE public.transactions ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.transactions ALTER COLUMN type SET NOT NULL;
ALTER TABLE public.user_page_access ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.user_page_access ALTER COLUMN page_key SET NOT NULL;
ALTER TABLE public.user_page_access ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.user_roles ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.user_roles ALTER COLUMN role SET NOT NULL;
ALTER TABLE public.user_roles ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.user_shop_access ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.user_shop_access ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.user_shop_access ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.user_shop_access ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.vault_actions ALTER COLUMN action_type SET NOT NULL;
ALTER TABLE public.vault_actions ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.vault_actions ALTER COLUMN document_id SET NOT NULL;
ALTER TABLE public.vault_actions ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.vault_actions ALTER COLUMN is_done SET NOT NULL;
ALTER TABLE public.vault_categories ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.vault_categories ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.vault_categories ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.vault_categories ALTER COLUMN kind SET NOT NULL;
ALTER TABLE public.vault_categories ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.vault_categories ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE public.vault_document_versions ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.vault_document_versions ALTER COLUMN document_id SET NOT NULL;
ALTER TABLE public.vault_document_versions ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.vault_document_versions ALTER COLUMN is_current SET NOT NULL;
ALTER TABLE public.vault_document_versions ALTER COLUMN kind SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN allowed_roles SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN allowed_users SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN custom_reminders SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN is_archived SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN is_sensitive SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN reminder_days SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN renewal_fee_pending SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN tags SET NOT NULL;
ALTER TABLE public.vault_documents ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.vault_favorites ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.vault_favorites ALTER COLUMN document_id SET NOT NULL;
ALTER TABLE public.vault_favorites ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.vault_folders ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.vault_folders ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.vault_folders ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.vault_folders ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE public.vault_transactions ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.vault_transactions ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.vault_transactions ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.vault_transactions ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.vault_transactions ALTER COLUMN payment_method SET NOT NULL;
ALTER TABLE public.vault_transactions ALTER COLUMN title SET NOT NULL;
ALTER TABLE public.vault_transactions ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.vault_transactions ALTER COLUMN txn_type SET NOT NULL;
ALTER TABLE public.vault_transactions ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.warehouse_items ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.warehouse_items ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.warehouse_items ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.warehouse_items ALTER COLUMN product_name SET NOT NULL;
ALTER TABLE public.warehouse_items ALTER COLUMN purchase_price SET NOT NULL;
ALTER TABLE public.warehouse_items ALTER COLUMN quantity SET NOT NULL;
ALTER TABLE public.warehouse_items ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN entry_type SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN paid_amount SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN party_name SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN payment_status SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN remaining_due SET NOT NULL;
ALTER TABLE public.warehouse_ledger ALTER COLUMN txn_date SET NOT NULL;
ALTER TABLE public.website_settings ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.website_settings ALTER COLUMN settings SET NOT NULL;
ALTER TABLE public.website_settings ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.wholesale_expense_categories ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.wholesale_expense_categories ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.wholesale_expense_categories ALTER COLUMN is_active SET NOT NULL;
ALTER TABLE public.wholesale_expense_categories ALTER COLUMN name SET NOT NULL;
ALTER TABLE public.wholesale_expense_categories ALTER COLUMN sort_order SET NOT NULL;
ALTER TABLE public.wholesale_expenses ALTER COLUMN amount SET NOT NULL;
ALTER TABLE public.wholesale_expenses ALTER COLUMN category SET NOT NULL;
ALTER TABLE public.wholesale_expenses ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.wholesale_expenses ALTER COLUMN expense_date SET NOT NULL;
ALTER TABLE public.wholesale_expenses ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.wholesale_expenses ALTER COLUMN is_deleted SET NOT NULL;
ALTER TABLE public.wholesale_expenses ALTER COLUMN paid_from SET NOT NULL;
ALTER TABLE public.wholesale_expenses ALTER COLUMN payment_method SET NOT NULL;
ALTER TABLE public.wholesale_expenses ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.wholesale_stock_checks ALTER COLUMN checked_at SET NOT NULL;
ALTER TABLE public.wholesale_stock_checks ALTER COLUMN product_id SET NOT NULL;
ALTER TABLE public.zatca_egs ALTER COLUMN branch_name SET NOT NULL;
ALTER TABLE public.zatca_egs ALTER COLUMN egs_name SET NOT NULL;
ALTER TABLE public.zatca_egs ALTER COLUMN egs_serial SET NOT NULL;
ALTER TABLE public.zatca_egs ALTER COLUMN environment SET NOT NULL;
ALTER TABLE public.zatca_egs ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.zatca_egs ALTER COLUMN industry SET NOT NULL;
ALTER TABLE public.zatca_egs ALTER COLUMN invoice_types SET NOT NULL;
ALTER TABLE public.zatca_egs ALTER COLUMN onboarding_status SET NOT NULL;
ALTER TABLE public.zatca_egs ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.zatca_egs_secrets ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.zatca_egs_secrets ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.zatca_events ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.zatca_events ALTER COLUMN event SET NOT NULL;
ALTER TABLE public.zatca_events ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN buyer SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN currency SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN doc_type SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN icv SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN invoice_type SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN issued_at SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN lines SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN seller SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN totals SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN uuid SET NOT NULL;
ALTER TABLE public.zatca_invoices ALTER COLUMN zatca_status SET NOT NULL;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN country SET NOT NULL;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN id SET NOT NULL;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN legal_name SET NOT NULL;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN legal_name_ar SET NOT NULL;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN vat_number SET NOT NULL;

-- ===== Functions =====
CREATE OR REPLACE FUNCTION public._block_sales_return_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'sales_returns records are immutable';
END; $function$
;
CREATE OR REPLACE FUNCTION public._payslip_calc(p payslips)
 RETURNS payslips
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  p.absence_deduction := round(p.basic / 30 * p.absent_days, 2);
  p.net := p.basic + p.overtime_amount + p.bonus - p.absence_deduction - p.advance_deduction - p.penalty;
  RETURN p;
END $function$
;
CREATE OR REPLACE FUNCTION public.activity_purge_preview(_days integer)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins' USING ERRCODE='42501'; END IF;
  IF _days IS NULL OR _days <= 0 THEN RETURN 0; END IF;
  RETURN (SELECT count(*) FROM public.entity_history WHERE changed_at < now() - make_interval(days => _days));
END $function$
;
CREATE OR REPLACE FUNCTION public.apply_shop_purchase_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item jsonb; pid uuid; q numeric;
  old_active boolean;
  new_active boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products
             SET stock = COALESCE(stock,0) + q,
                 purchase_price = COALESCE(NULLIF((item->>'price')::numeric,0), purchase_price)
           WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    old_active := (OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false);
    new_active := (NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false);
    -- Reverse old items if previously active
    IF old_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
    -- Apply new items if currently active
    IF new_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products
             SET stock = COALESCE(stock,0) + q,
                 purchase_price = COALESCE(NULLIF((item->>'price')::numeric,0), purchase_price)
           WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.apply_shop_sale_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item jsonb; pid uuid; q numeric;
  -- Same rule as FIFO: a sale holds stock unless it is cancelled or deleted (returns are handled by process_sales_return).
  old_active boolean := (TG_OP <> 'INSERT' AND COALESCE(OLD.status,'') <> 'cancelled' AND COALESCE(OLD.is_deleted,false) = false);
  new_active boolean := (TG_OP <> 'DELETE' AND COALESCE(NEW.status,'') <> 'cancelled' AND COALESCE(NEW.is_deleted,false) = false);
  items_changed boolean := (TG_OP = 'UPDATE' AND OLD.items::text <> NEW.items::text);
BEGIN
  -- Put back the old items (sale cancelled, deleted, or its items edited).
  IF old_active AND (TG_OP = 'DELETE' OR NOT new_active OR items_changed) THEN
    FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
      pid := NULLIF(item->>'product_id','')::uuid;
      q := COALESCE((item->>'qty')::numeric, 0);
      IF pid IS NOT NULL AND q > 0 THEN
        UPDATE public.shop_products SET stock = COALESCE(stock,0) + q WHERE id = pid;
      END IF;
    END LOOP;
  END IF;
  -- Take out the current items (new sale, restored sale, or edited items).
  IF new_active AND (TG_OP = 'INSERT' OR NOT old_active OR items_changed) THEN
    FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      pid := NULLIF(item->>'product_id','')::uuid;
      q := COALESCE((item->>'qty')::numeric, 0);
      IF pid IS NOT NULL AND q > 0 THEN
        UPDATE public.shop_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
      END IF;
    END LOOP;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.approve_stock_count(_session_id uuid, _reason_map jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
  v_shop uuid;
  v_uid uuid := auth.uid();
  v_uncounted integer;
  v_total_diff_qty numeric := 0;
  v_total_diff_val numeric := 0;
  v_rows integer := 0;
  r record;
  v_reason text;
  v_note text;
  v_default_reason text;
  v_default_note text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(v_uid, 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;

  SELECT status, shop_id INTO v_status, v_shop FROM public.stock_count_sessions
    WHERE id = _session_id AND COALESCE(is_deleted,false) = false FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_status = 'approved' THEN RAISE EXCEPTION 'Session already approved'; END IF;
  IF NOT public.user_can_access_shop(v_uid, v_shop) THEN RAISE EXCEPTION 'Not authorized'; END IF;

  SELECT COUNT(*) INTO v_uncounted
  FROM public.stock_count_items
  WHERE session_id = _session_id AND physical_qty IS NULL;
  IF COALESCE(v_uncounted, 0) > 0 THEN
    RAISE EXCEPTION 'Cannot approve: % products are not counted', v_uncounted;
  END IF;

  v_default_reason := NULLIF(_reason_map->'_default'->>'reason', '');
  v_default_note   := NULLIF(_reason_map->'_default'->>'note', '');
  IF v_default_reason IS NULL THEN RAISE EXCEPTION 'Approval reason is required'; END IF;

  DELETE FROM public.stock_count_adjustments WHERE session_id = _session_id;

  FOR r IN
    SELECT i.product_id, i.name, i.purchase_price, i.frozen_qty, i.physical_qty,
           (i.physical_qty - i.frozen_qty) AS diff
    FROM public.stock_count_items i
    WHERE i.session_id = _session_id
      AND i.physical_qty IS NOT NULL
      AND i.physical_qty <> i.frozen_qty
  LOOP
    v_reason := COALESCE(NULLIF(_reason_map->r.product_id::text->>'reason', ''), v_default_reason);
    v_note   := COALESCE(NULLIF(_reason_map->r.product_id::text->>'note', ''),   v_default_note);

    INSERT INTO public.stock_count_adjustments
      (session_id, product_id, product_name, system_qty, physical_qty, diff_qty, diff_value, reason, note, created_by)
    VALUES
      (_session_id, r.product_id, r.name, r.frozen_qty, r.physical_qty, r.diff,
       r.diff * COALESCE(r.purchase_price,0), v_reason, v_note, v_uid);

    UPDATE public.shop_products
      SET stock = r.physical_qty,
          updated_at = now()
      WHERE id = r.product_id;

    v_total_diff_qty := v_total_diff_qty + r.diff;
    v_total_diff_val := v_total_diff_val + (r.diff * COALESCE(r.purchase_price,0));
    v_rows := v_rows + 1;
  END LOOP;

  UPDATE public.stock_count_sessions
    SET status = 'approved',
        approved_by = v_uid,
        approved_at = now(),
        counted_products = total_products,
        diff_qty = v_total_diff_qty,
        diff_value = v_total_diff_val,
        stock_applied = true,
        stock_applied_at = now(),
        stock_applied_by = v_uid,
        updated_at = now()
  WHERE id = _session_id;

  RETURN jsonb_build_object('adjustments', v_rows, 'diff_qty', v_total_diff_qty, 'diff_value', v_total_diff_val);
END $function$
;
CREATE OR REPLACE FUNCTION public.audit_app_preference_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN
IF TG_TABLE_NAME='app_settings' THEN
IF OLD.presentation_preferences IS DISTINCT FROM NEW.presentation_preferences THEN
INSERT INTO public.app_operation_audit(user_id,module,action,details) VALUES(auth.uid(),'General Settings','settings_changed',jsonb_build_object('fields',(SELECT jsonb_agg(key) FROM jsonb_object_keys(NEW.presentation_preferences) key)));
END IF;
ELSE
NEW.updated_at:=now();
INSERT INTO public.app_operation_audit(user_id,module,action,details) VALUES(NEW.user_id,'Appearance & Notifications','preferences_saved',jsonb_build_object('fields',(SELECT jsonb_agg(key) FROM jsonb_object_keys(NEW.preferences) key)));
END IF;
RETURN NEW; END $function$
;
CREATE OR REPLACE FUNCTION public.auto_cleanup(_bin_days integer DEFAULT 90, _history_days integer DEFAULT 365)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tables text[] := ARRAY['transactions','shop_entries','warehouse_ledger','warehouse_items','categories','sub_categories','parties','cashiers','shops','employees','employee_entries','shop_sales','shop_purchases','shop_orders','shop_products','pos_customers'];
  t text; c int; bin_total int := 0; hist int;
BEGIN
  IF _bin_days < 30 OR _history_days < 90 THEN RAISE EXCEPTION 'Retention too short'; END IF;
  FOREACH t IN ARRAY v_tables LOOP
    EXECUTE format('DELETE FROM public.%I WHERE is_deleted = true AND deleted_at IS NOT NULL AND deleted_at < now() - ($1 || '' days'')::interval', t) USING _bin_days;
    GET DIAGNOSTICS c = ROW_COUNT; bin_total := bin_total + c;
  END LOOP;
  DELETE FROM public.entity_history WHERE changed_at < now() - (_history_days || ' days')::interval;
  GET DIAGNOSTICS hist = ROW_COUNT;
  RETURN jsonb_build_object('recycle_bin_deleted', bin_total, 'history_deleted', hist);
END $function$
;
CREATE OR REPLACE FUNCTION public.backup_auth_users()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'email',email,'created_at',created_at,'last_sign_in_at',last_sign_in_at,'banned_until',banned_until,'raw_user_meta_data',raw_user_meta_data)), '[]'::jsonb) FROM auth.users
$function$
;
CREATE OR REPLACE FUNCTION public.backup_dispatch()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE token text;
BEGIN
  token := gen_random_uuid()::text || gen_random_uuid()::text;
  INSERT INTO push_tickets(token_hash, expires_at) VALUES (encode(sha256(convert_to(token,'UTF8')),'hex'), now() + interval '60 seconds');
  PERFORM net.http_post(url := 'https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/backup-run', body := jsonb_build_object('ticket', token), headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 55000);
END $function$
;
CREATE OR REPLACE FUNCTION public.backup_page(_table text, _offset integer, _limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE res jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND c.relname=_table) THEN
    RAISE EXCEPTION 'Unknown table';
  END IF;
  EXECUTE format('select coalesce(jsonb_agg(to_jsonb(q)), ''[]''::jsonb) from (select * from public.%I order by ctid offset %s limit %s) q', _table, greatest(_offset,0), least(greatest(_limit,1),5000)) INTO res;
  RETURN res;
END $function$
;
CREATE OR REPLACE FUNCTION public.backup_run_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid; t text; b text; manual boolean := coalesce(NEW.file_name,'') LIKE '%manual-%';
BEGIN
  IF NEW.status = 'ok' AND manual THEN RETURN NEW; END IF;
  IF NEW.status = 'ok' THEN
    t := 'Backup done ✅';
    b := format('%s records · %s KB · %s (Riyadh)', coalesce(NEW.rows_count,0), round(coalesce(NEW.bytes,0)/1024.0), to_char(NEW.run_at AT TIME ZONE 'Asia/Riyadh','DD Mon HH24:MI'));
  ELSE
    t := 'Backup FAILED ❌';
    b := 'Automatic backup failed: ' || left(coalesce(NEW.error,'unknown error'), 200);
  END IF;
  FOR u IN SELECT DISTINCT user_id FROM user_roles WHERE role IN ('admin','super_admin') LOOP
    PERFORM push_enqueue_to(u, t, b, '/settings', NULL);
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.backup_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; res jsonb := '{}'::jsonb; part jsonb;
begin
  for r in select c.relname from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relname not like '\_%' order by 1 loop
    execute format('select coalesce(jsonb_agg(to_jsonb(q)), ''[]''::jsonb) from (select * from public.%I) q', r.relname) into part;
    if jsonb_array_length(part) > 0 then res := res || jsonb_build_object(r.relname, part); end if;
  end loop;
  return res;
end $function$
;
CREATE OR REPLACE FUNCTION public.backup_table_list()
 RETURNS TABLE(table_name text, row_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; n bigint;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' ORDER BY 1 LOOP
    EXECUTE format('select count(*) from public.%I', r.relname) INTO n;
    table_name := r.relname; row_count := n; RETURN NEXT;
  END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.backup_watchdog()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM backup_runs WHERE status = 'ok' AND run_at > now() - interval '14 hours') THEN RETURN; END IF;
  FOR u IN SELECT DISTINCT user_id FROM user_roles WHERE role IN ('admin','super_admin') LOOP
    PERFORM push_enqueue_to(u, 'Backup problem ⚠️', 'No successful database backup in the last 14 hours. Open Settings → Backup and press "Backup now".', '/settings', NULL);
  END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.block_sales_delivery_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND public.has_sales_delivery_role(auth.uid()) THEN
    RAISE EXCEPTION 'Sales & Delivery role cannot delete records. Records can only be soft-deleted by an administrator.';
  END IF;
  RETURN OLD;
END $function$
;
CREATE OR REPLACE FUNCTION public.bump_failed_login(_identifier text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  UPDATE public.profiles
    SET failed_login_count = COALESCE(failed_login_count,0) + 1,
        last_failed_at = now()
  WHERE _identifier IS NOT NULL AND length(trim(_identifier)) > 0
    AND (
      lower(email) = lower(trim(_identifier))
      OR lower(username) = lower(trim(_identifier))
      OR mobile = trim(_identifier)
      OR (
        length(regexp_replace(trim(_identifier), '\D', '', 'g')) > 0
        AND regexp_replace(coalesce(mobile,''), '\D', '', 'g') = regexp_replace(trim(_identifier), '\D', '', 'g')
      )
    );
$function$
;
CREATE OR REPLACE FUNCTION public.can_manage_invoice_settings(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(_uid,'admin'::app_role) OR public.has_role(_uid,'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.user_page_access WHERE user_id = _uid AND page_key = 'invoice-settings')
$function$
;
CREATE OR REPLACE FUNCTION public.can_view_cost()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND (NOT public.sd_is_restricted(auth.uid()) OR public.sd_can('view_purchase_rate'))
$function$
;
CREATE OR REPLACE FUNCTION public.cancel_public_shop_order(_order_id uuid, _customer_mobile text)
 RETURNS shop_order_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status public.shop_order_status;
  v_mobile text;
BEGIN
  IF _order_id IS NULL OR _customer_mobile IS NULL OR length(trim(_customer_mobile)) = 0 THEN
    RAISE EXCEPTION 'Invalid request';
  END IF;

  SELECT status, customer_mobile INTO v_status, v_mobile
  FROM public.shop_orders
  WHERE id = _order_id AND COALESCE(is_deleted,false) = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF regexp_replace(coalesce(v_mobile,''), '\D', '', 'g')
     <> regexp_replace(trim(_customer_mobile), '\D', '', 'g')
     OR length(regexp_replace(trim(_customer_mobile), '\D', '', 'g')) = 0 THEN
    RAISE EXCEPTION 'Mobile number does not match';
  END IF;

  IF v_status <> 'pending'::public.shop_order_status THEN
    RAISE EXCEPTION 'This order can no longer be cancelled';
  END IF;

  UPDATE public.shop_orders
    SET status = 'cancelled'::public.shop_order_status,
        updated_at = now()
  WHERE id = _order_id;

  RETURN 'cancelled'::public.shop_order_status;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.cash_handover_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.cf_activity_log(action, target_table, target_id, meta, actor)
    VALUES ('handover_create','cash_handovers', NEW.id,
            jsonb_build_object('from',NEW.from_user,'to',NEW.to_user,'amount',NEW.amount),
            COALESCE(auth.uid(), NEW.created_by));
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.cf_activity_log(action, target_table, target_id, meta, actor)
    VALUES ('handover_' || NEW.status::text, 'cash_handovers', NEW.id,
            jsonb_build_object('from_status',OLD.status,'to_status',NEW.status,'amount',NEW.amount,
                               'reason',NEW.reject_reason),
            COALESCE(auth.uid(), NEW.created_by));
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.cf_can_verify(_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(_user,'admin'::public.app_role)
      OR public.has_role(_user,'manager'::public.app_role)
      OR public.has_role(_user,'accountant'::public.app_role)
      OR public.has_role(_user,'verifier'::public.app_role);
$function$
;
CREATE OR REPLACE FUNCTION public.cf_is_locked(_shop_id uuid, _day date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((SELECT is_locked FROM public.cash_flow_day_locks
                    WHERE day_date=_day AND shop_id IS NOT DISTINCT FROM _shop_id
                    LIMIT 1), false);
$function$
;
CREATE OR REPLACE FUNCTION public.cf_touch_updated()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END $function$
;
CREATE OR REPLACE FUNCTION public.cleanup_entity_history(_days integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admins only';
  END IF;

  IF _days IS NULL OR _days <= 0 THEN
    DELETE FROM public.entity_history
    WHERE id IS NOT NULL;
  ELSE
    DELETE FROM public.entity_history
    WHERE id IS NOT NULL
      AND changed_at < now() - (_days || ' days')::interval;
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.cleanup_recycle_bin(_days integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tables text[] := ARRAY[
    'transactions','shop_entries','warehouse_ledger','warehouse_items',
    'categories','sub_categories','parties','cashiers','shops',
    'employees','employee_entries',
    'shop_sales','shop_purchases','shop_orders','shop_products','pos_customers'
  ];
  v_table text;
  v_total integer := 0;
  v_count integer;
  v_cutoff timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF _days IS NULL OR _days <= 0 THEN
    FOREACH v_table IN ARRAY v_tables LOOP
      EXECUTE format('DELETE FROM public.%I WHERE is_deleted = true', v_table);
      GET DIAGNOSTICS v_count = ROW_COUNT;
      v_total := v_total + v_count;
    END LOOP;
  ELSE
    v_cutoff := now() - (_days || ' days')::interval;
    FOREACH v_table IN ARRAY v_tables LOOP
      EXECUTE format('DELETE FROM public.%I WHERE is_deleted = true AND deleted_at IS NOT NULL AND deleted_at < $1', v_table) USING v_cutoff;
      GET DIAGNOSTICS v_count = ROW_COUNT;
      v_total := v_total + v_count;
    END LOOP;
  END IF;
  RETURN v_total;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.company_directory(_q text DEFAULT NULL::text, _field text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, code text, name text, arabic_name text, is_active boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select c.id, c.code, c.name, c.arabic_name, coalesce(c.is_active, true)
  from purchaser_companies c
  where auth.uid() is not null
    and (coalesce(_q,'') = '' or case coalesce(_field,'')
      when 'code' then c.code ilike '%'||_q||'%'
      when 'name' then c.name ilike '%'||_q||'%' or c.legal_name ilike '%'||_q||'%'
      when 'arabic_name' then c.arabic_name ilike '%'||_q||'%'
      else c.code ilike '%'||_q||'%' or c.name ilike '%'||_q||'%' or c.arabic_name ilike '%'||_q||'%' end)
  order by coalesce(nullif(c.code,''), c.name)
  limit case when coalesce(_q,'') = '' then 2000 else 12 end;
$function$
;
CREATE OR REPLACE FUNCTION public.company_opening_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.company_opening%rowtype;
begin
  if not public.has_role(auth.uid(), 'super_admin') then raise exception 'Only Super Admin'; end if;
  select * into r from public.company_opening where id = 1;
  return jsonb_build_object('pin_set', r.pin_hash is not null, 'locked_until', r.locked_until, 'amount', r.amount);
end $function$
;
CREATE OR REPLACE FUNCTION public.create_public_shop_order(_customer_name text, _customer_mobile text, _customer_address text, _notes text, _items jsonb, _total numeric)
 RETURNS TABLE(id uuid, order_number integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  inserted_order public.shop_orders%ROWTYPE;
  order_status text := 'pending';
BEGIN
  IF public.is_public_shop_order_backorder(_items) THEN
    order_status := 'backorder';
  END IF;

  IF NOT public.is_valid_public_shop_order(
    _customer_name,
    _customer_mobile,
    _customer_address,
    _items,
    _total,
    order_status::public.shop_order_status,
    _notes,
    NULL,
    false
  ) THEN
    RAISE EXCEPTION 'Invalid order details';
  END IF;

  INSERT INTO public.shop_orders (
    customer_name,
    customer_mobile,
    customer_address,
    notes,
    items,
    total,
    status,
    admin_notes,
    is_deleted
  )
  VALUES (
    trim(_customer_name),
    trim(_customer_mobile),
    NULLIF(trim(coalesce(_customer_address, '')), ''),
    NULLIF(trim(coalesce(_notes, '')), ''),
    _items,
    _total,
    order_status::public.shop_order_status,
    NULL,
    false
  )
  RETURNING * INTO inserted_order;

  id := inserted_order.id;
  order_number := inserted_order.order_number;
  RETURN NEXT;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.delete_activity_entries(_ids uuid[])
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n bigint;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can delete history' USING ERRCODE='42501'; END IF;
  DELETE FROM public.entity_history WHERE id = ANY(_ids);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$
;
CREATE OR REPLACE FUNCTION public.delete_all_activity()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n bigint;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can delete history' USING ERRCODE='42501'; END IF;
  DELETE FROM public.entity_history WHERE true;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$
;
CREATE OR REPLACE FUNCTION public.delete_entity_history(_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admins only';
  END IF;

  IF _ids IS NULL OR array_length(_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  DELETE FROM public.entity_history
  WHERE id = ANY(_ids);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.emp_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select public.has_role(auth.uid(),'admin'::app_role) or public.has_role(auth.uid(),'super_admin'::app_role) $function$
;
CREATE OR REPLACE FUNCTION public.emp_push_locations(_points jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); n int := 0; p jsonb; last_p jsonb;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from emp_tracking where user_id=uid and tracking_enabled) then return -1; end if;
  for p in select * from jsonb_array_elements(_points) order by (value->>'t')::timestamptz loop
    insert into emp_locations(user_id,lat,lng,accuracy,speed,heading,recorded_at)
    values (uid,(p->>'lat')::float8,(p->>'lng')::float8,nullif(p->>'acc','')::real,nullif(p->>'speed','')::real,nullif(p->>'heading','')::real,(p->>'t')::timestamptz);
    n := n+1; last_p := p;
  end loop;
  if last_p is not null then
    update emp_tracking set last_lat=(last_p->>'lat')::float8,last_lng=(last_p->>'lng')::float8,
      last_accuracy=nullif(last_p->>'acc','')::real,last_speed=nullif(last_p->>'speed','')::real,
      last_heading=nullif(last_p->>'heading','')::real,last_at=(last_p->>'t')::timestamptz,updated_at=now()
    where user_id=uid;
  end if;
  return n;
end $function$
;
CREATE OR REPLACE FUNCTION public.emp_track_people()
 RETURNS TABLE(user_id uuid, name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.emp_is_admin() then raise exception 'admin only'; end if;
  return query
    select p.id,
           coalesce(nullif((select e.name from employees e where e.user_id=p.id and not e.is_deleted limit 1),''), nullif(p.full_name,''), nullif(p.username,''), p.email, 'User')::text
    from profiles p
    where coalesce(p.is_disabled,false)=false
    order by 2;
end $function$
;
CREATE OR REPLACE FUNCTION public.employee_advance_balance(_ids uuid[])
 RETURNS TABLE(employee_id uuid, balance numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select e.employee_id, coalesce(sum(case when e.entry_type = 'given' then e.amount else -e.amount end),0)
  from employee_entries e
  where e.employee_id = any(_ids) and not e.is_deleted and public.has_role(auth.uid(), 'admin'::app_role)
  group by e.employee_id;
$function$
;
CREATE OR REPLACE FUNCTION public.end_stock_count_session(_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
  v_shop uuid;
  v_uid uuid := auth.uid();
  v_total_diff_qty numeric := 0;
  v_total_diff_val numeric := 0;
  v_rows integer := 0;
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT status, shop_id INTO v_status, v_shop
    FROM public.stock_count_sessions
   WHERE id = _session_id AND COALESCE(is_deleted,false) = false FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_status = 'approved' THEN RAISE EXCEPTION 'Session already ended'; END IF;
  IF NOT public.user_can_access_shop(v_uid, v_shop) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  DELETE FROM public.stock_count_adjustments WHERE session_id = _session_id;

  FOR r IN
    SELECT i.product_id, i.name, i.purchase_price, i.frozen_qty, i.physical_qty,
           (i.physical_qty - i.frozen_qty) AS diff
      FROM public.stock_count_items i
     WHERE i.session_id = _session_id
       AND i.physical_qty IS NOT NULL
       AND i.physical_qty <> i.frozen_qty
  LOOP
    INSERT INTO public.stock_count_adjustments
      (session_id, product_id, product_name, system_qty, physical_qty,
       diff_qty, diff_value, reason, note, created_by)
    VALUES
      (_session_id, r.product_id, r.name, r.frozen_qty, r.physical_qty, r.diff,
       r.diff * COALESCE(r.purchase_price,0),
       'Stock Count End', NULL, v_uid);

    UPDATE public.shop_products
       SET stock = COALESCE(stock,0) + r.diff,
           updated_at = now()
     WHERE id = r.product_id;

    v_total_diff_qty := v_total_diff_qty + r.diff;
    v_total_diff_val := v_total_diff_val + (r.diff * COALESCE(r.purchase_price,0));
    v_rows := v_rows + 1;
  END LOOP;

  UPDATE public.stock_count_sessions
     SET status = 'approved',
         approved_by = v_uid,
         approved_at = now(),
         diff_qty = v_total_diff_qty,
         diff_value = v_total_diff_val,
         updated_at = now()
   WHERE id = _session_id;

  RETURN jsonb_build_object(
    'adjustments', v_rows,
    'diff_qty', v_total_diff_qty,
    'diff_value', v_total_diff_val
  );
END $function$
;
CREATE OR REPLACE FUNCTION public.enforce_admin_soft_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(OLD.is_deleted,false) IS DISTINCT FROM COALESCE(NEW.is_deleted,false) THEN
    IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
      IF TG_TABLE_NAME = 'shop_entries' AND NEW.is_deleted IS TRUE AND public.rba_controlled(auth.uid())
         AND public.rba_entry_ok(auth.uid(), public.rba_entry_section(to_jsonb(OLD)->>'entry_type'), 'delete',
              (to_jsonb(OLD)->>'shop_id')::uuid, (to_jsonb(OLD)->>'cashier_id')::uuid, (to_jsonb(OLD)->>'created_by')::uuid) THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Only admins can delete or restore records';
    END IF;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.enforce_month_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_date DATE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_date := OLD.txn_date;
  ELSE
    v_date := COALESCE(NEW.txn_date, OLD.txn_date);
    -- also block moving a row INTO a closed month
    IF OLD.txn_date IS DISTINCT FROM NEW.txn_date
       AND public.is_month_closed(NEW.txn_date) THEN
      RAISE EXCEPTION 'MONTH_CLOSED: cannot move record into a closed month (%).', to_char(NEW.txn_date,'YYYY-MM');
    END IF;
  END IF;

  IF v_date IS NOT NULL AND public.is_month_closed(v_date) THEN
    RAISE EXCEPTION 'MONTH_CLOSED: % is inside a closed month (%). Reopen the month to make changes.',
      TG_TABLE_NAME, to_char(v_date,'YYYY-MM');
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.enforce_sales_delivery_limits()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _u uuid := auth.uid();
BEGIN
  IF _u IS NULL OR NOT public.has_sales_delivery_role(_u) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_TABLE_NAME = 'shop_entries' THEN
    IF COALESCE(NEW.entry_type, OLD.entry_type) = 'withdraw' THEN
      RAISE EXCEPTION 'Sales & Delivery role cannot manage withdraw entries';
    END IF;
  END IF;
  IF TG_OP IN ('UPDATE','DELETE') THEN
    IF OLD.txn_date < (timezone('Asia/Riyadh', now()))::date THEN
      RAISE EXCEPTION 'Sales & Delivery role cannot modify transactions older than today';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.ensure_app_settings()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  INSERT INTO public.app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
$function$
;
CREATE OR REPLACE FUNCTION public.ensure_employee_wallet()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.employee_wallets(employee_id) VALUES (NEW.id) ON CONFLICT (employee_id) DO NOTHING;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_decide_approval(_id uuid, _approve boolean, _hours integer DEFAULT 24)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r entry_approvals; l pt_daily_ledgers;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can decide'; END IF;
  UPDATE public.entry_approvals SET status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
    decided_by=auth.uid(), decided_at=now(), expires_at=CASE WHEN _approve THEN now()+make_interval(hours=>GREATEST(1,LEAST(_hours,168))) END
  WHERE id=_id AND status='pending' RETURNING * INTO r;
  IF FOUND THEN
    IF r.action = 'reopen' AND r.entry_type = 'purchase_tax_day' THEN
      IF _approve THEN
        SELECT * INTO l FROM pt_daily_ledgers WHERE id = r.entry_id FOR UPDATE;
        IF l.id IS NOT NULL AND l.status = 'locked' THEN
          UPDATE pt_daily_ledgers SET status='open', reopened_by=auth.uid(), reopened_at=now(), reopen_reason='Approved request: ' || coalesce(r.reason,'') WHERE id = l.id;
          INSERT INTO pt_audit (entry_id, action, old_data, new_data)
          VALUES (NULL, 'reopen', jsonb_build_object('ledger', l.id, 'status', 'locked'), jsonb_build_object('ledger', l.id, 'status', 'open', 'reason', r.reason, 'requested_by', r.requested_by));
        END IF;
        UPDATE entry_approvals SET status='used' WHERE id = r.id;
      END IF;
      PERFORM public.push_enqueue_to(r.requested_by,
        CASE WHEN _approve THEN 'Day reopened ✅' ELSE 'Reopen rejected ❌' END,
        CASE WHEN _approve THEN 'Admin reopened the closed day — you can edit it now.' ELSE 'Admin did not reopen the closed day.' END,
        '/purchase-tax', auth.uid());
    ELSE
      PERFORM public.push_enqueue_to(r.requested_by,
        CASE WHEN _approve THEN 'Approved ✅' ELSE 'Rejected ❌' END,
        CASE WHEN _approve THEN 'Admin approved your ' ELSE 'Admin rejected your ' END || coalesce(r.action,'request') || ' request' ||
          CASE WHEN _approve THEN ' — you can do it now.' ELSE '.' END,
        '/', auth.uid());
    END IF;
  END IF;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_diff(_o jsonb, _n jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_object_agg(k, jsonb_build_object('old', _o->k, 'new', _n->k)), '{}'::jsonb)
  FROM jsonb_object_keys(_n) k
  WHERE k NOT IN ('id','updated_at','created_at','created_by','ledger_id','updated_by','search_text','embedding')
    AND (_o->k) IS DISTINCT FROM (_n->k)
$function$
;
CREATE OR REPLACE FUNCTION public.er_enforce_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _u uuid := auth.uid(); r jsonb; t text; act text; amt numeric; oldamt numeric; lim numeric;
  today date := (timezone('Asia/Riyadh', now()))::date; nowt time := (timezone('Asia/Riyadh', now()))::time;
  d date; wf time; wt time;
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN COALESCE(NEW, OLD); END IF;
  r := public.er_rules(_u);
  t := COALESCE(NEW.entry_type, OLD.entry_type);
  IF TG_OP = 'DELETE' OR (TG_OP='UPDATE' AND NEW.is_deleted IS TRUE AND COALESCE(OLD.is_deleted,false) IS NOT TRUE) THEN act := 'delete';
  ELSIF TG_OP = 'UPDATE' THEN act := 'edit'; ELSE act := 'create'; END IF;
  IF TG_OP='UPDATE' AND act='edit' AND COALESCE(OLD.is_deleted,false) IS TRUE THEN RETURN NEW; END IF;

  IF NULLIF(r->>'work_from','') IS NOT NULL AND NULLIF(r->>'work_to','') IS NOT NULL THEN
    wf := (r->>'work_from')::time; wt := (r->>'work_to')::time;
    IF (wf <= wt AND NOT (nowt >= wf AND nowt <= wt)) OR (wf > wt AND NOT (nowt >= wf OR nowt <= wt)) THEN
      RAISE EXCEPTION 'ER_BLOCKED: Entries are allowed only between % and % (Saudi time)', to_char(wf,'HH24:MI'), to_char(wt,'HH24:MI') USING ERRCODE='42501';
    END IF;
  END IF;

  IF act='create' AND COALESCE((r->'types'->>t),'true') = 'false' THEN
    RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to add % entries', t USING ERRCODE='42501';
  END IF;

  d := COALESCE(OLD.txn_date, NEW.txn_date);
  IF COALESCE((r->>'lock_after_closing')::boolean,false) AND EXISTS (SELECT 1 FROM public.daily_closings WHERE closing_date=d AND COALESCE(is_deleted,false)=false) THEN
    RAISE EXCEPTION 'ER_BLOCKED: Daily closing for % is done. This date is locked', d USING ERRCODE='42501';
  END IF;

  IF act IN ('edit','delete') THEN
    IF COALESCE((r->>'own_only')::boolean,false) AND OLD.created_by IS DISTINCT FROM _u THEN
      RAISE EXCEPTION 'ER_BLOCKED: You can change only your own entries' USING ERRCODE='42501';
    END IF;
    lim := NULLIF(r->>(CASE WHEN act='delete' THEN 'delete_days' ELSE 'edit_days' END),'')::numeric;
    IF lim IS NOT NULL AND (today - OLD.txn_date) > lim THEN
      IF NOT public.er_use_approval(_u, act, OLD.id, OLD.entry_type, NULL) THEN
        RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%||This entry is older than % day(s). Admin approval needed', act, OLD.id, OLD.entry_type, lim::int USING ERRCODE='42501';
      END IF;
    END IF;
    IF act='delete' AND COALESCE((r->>'delete_reason')::boolean,false) AND length(trim(COALESCE(NEW.delete_reason,''))) < 3 THEN
      RAISE EXCEPTION 'ER_BLOCKED: Please write a reason for deleting' USING ERRCODE='42501';
    END IF;
  END IF;

  IF act IN ('create','edit') AND NULLIF(r->>'max_amount','') IS NOT NULL THEN
    amt := GREATEST(COALESCE(NEW.pos_sale,0), COALESCE(NEW.cash_sale,0)+COALESCE(NEW.bank_sale,0)+COALESCE(NEW.credit_sale,0),
                    COALESCE(NEW.purchase_amount,0), COALESCE(NEW.withdraw_amount,0), COALESCE(NEW.expense_amount,0));
    IF act='edit' THEN
      oldamt := GREATEST(COALESCE(OLD.pos_sale,0), COALESCE(OLD.cash_sale,0)+COALESCE(OLD.bank_sale,0)+COALESCE(OLD.credit_sale,0),
                    COALESCE(OLD.purchase_amount,0), COALESCE(OLD.withdraw_amount,0), COALESCE(OLD.expense_amount,0));
    END IF;
    IF amt > (r->>'max_amount')::numeric AND (act='create' OR amt > oldamt) THEN
      IF NOT public.er_use_approval(_u, act, CASE WHEN act='create' THEN NULL ELSE OLD.id END, t, amt) THEN
        RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%|%|Amount % is above your limit (%). Admin approval needed', act, CASE WHEN act='create' THEN '' ELSE OLD.id::text END, t, amt, amt, (r->>'max_amount') USING ERRCODE='42501';
      END IF;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.er_is_admin(_u uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT public.has_role(_u,'admin') OR public.has_role(_u,'super_admin') $function$
;
CREATE OR REPLACE FUNCTION public.er_log_delete_reason(_table text, _row uuid, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF length(trim(COALESCE(_reason,''))) < 3 THEN RAISE EXCEPTION 'Please write a reason (at least 3 letters)'; END IF;
  INSERT INTO public.er_delete_reasons(user_id, table_name, row_id, reason) VALUES (auth.uid(), _table, _row, left(trim(_reason), 300));
END $function$
;
CREATE OR REPLACE FUNCTION public.er_module_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _u uuid := auth.uid(); m text := TG_ARGV[0]; dcol text := NULLIF(TG_ARGV[1],''); acol text := NULLIF(TG_ARGV[2],'');
  adiv numeric := COALESCE(NULLIF(TG_ARGV[3],'')::numeric,1);
  r jsonb; o jsonb; n jsonb; act text; rid uuid; lim numeric; amt numeric; oldamt numeric; d date;
  today date := (timezone('Asia/Riyadh', now()))::date; needs boolean := false; why text := ''; ch text := '';
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN COALESCE(NEW, OLD); END IF;
  r := COALESCE(public.er_rules(_u)->'modules'->m, '{}'::jsonb);
  o := CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  n := CASE WHEN TG_OP='DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND COALESCE((n->>'is_deleted')::boolean,false) AND NOT COALESCE((o->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSIF TG_OP='UPDATE' THEN act := 'edit'; ELSE act := 'create'; END IF;
  IF act='edit' AND COALESCE((o->>'is_deleted')::boolean,false) THEN RETURN NEW; END IF;
  rid := (COALESCE(o,n)->>'id')::uuid;
  IF act='edit' THEN ch := E'\n@@CH@@' || public.er_diff(o, n)::text; END IF;
  IF m = 'price_compare' AND COALESCE((r->>(CASE act WHEN 'create' THEN 'can_add' WHEN 'edit' THEN 'can_edit' ELSE 'can_delete' END))::boolean, true) = false THEN
    RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to % in Price Compare', CASE act WHEN 'create' THEN 'add' ELSE act END USING ERRCODE='42501';
  END IF;

  IF act='delete' AND COALESCE((r->>'delete_reason')::boolean,false)
     AND NOT EXISTS (SELECT 1 FROM public.er_delete_reasons WHERE user_id=_u AND table_name=TG_TABLE_NAME AND row_id=rid AND created_at > now() - interval '10 minutes') THEN
    RAISE EXCEPTION 'ER_BLOCKED: Please write a reason for deleting' USING ERRCODE='42501';
  END IF;

  IF act IN ('edit','delete') AND dcol IS NOT NULL THEN
    lim := NULLIF(r->>(CASE WHEN act='delete' THEN 'delete_days' ELSE 'edit_days' END),'')::numeric;
    d := NULLIF(o->>dcol,'')::date;
    IF lim IS NOT NULL AND d IS NOT NULL AND (today - d) > lim THEN needs := true; why := format('This entry is older than %s day(s). Admin approval needed', lim::int); END IF;
  END IF;
  IF act='delete' AND COALESCE((r->>'delete_needs_approval')::boolean,false) THEN needs := true; why := 'Deleting needs admin approval'; END IF;
  IF act='edit' AND COALESCE((r->>'edit_needs_approval')::boolean,false) THEN needs := true; why := 'Editing needs admin approval'; END IF;
  IF needs AND NOT public.er_use_approval(_u, act, rid, m, NULL) THEN
    RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%||%', act, rid, m, why || ch USING ERRCODE='42501';
  END IF;

  IF act IN ('create','edit') AND acol IS NOT NULL AND NULLIF(r->>'max_amount','') IS NOT NULL THEN
    amt := COALESCE(NULLIF(n->>acol,'')::numeric,0) / adiv;
    oldamt := CASE WHEN act='edit' THEN COALESCE(NULLIF(o->>acol,'')::numeric,0) / adiv ELSE 0 END;
    IF amt > (r->>'max_amount')::numeric AND (act='create' OR amt > oldamt) THEN
      IF NOT public.er_use_approval(_u, act, CASE WHEN act='create' THEN NULL ELSE rid END, m, amt) THEN
        RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%|%|Amount % is above your limit (%). Admin approval needed%', act, CASE WHEN act='create' THEN '' ELSE rid::text END, m, amt, amt, (r->>'max_amount'), ch USING ERRCODE='42501';
      END IF;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.er_my_rules()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT CASE WHEN auth.uid() IS NULL OR public.er_is_admin(auth.uid()) THEN '{"admin":true}'::jsonb ELSE public.er_rules(auth.uid()) END $function$
;
CREATE OR REPLACE FUNCTION public.er_page_users(_page text)
 RETURNS TABLE(id uuid, full_name text, email text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rkey text; roles text[];
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins' USING ERRCODE='42501'; END IF;
  rkey := CASE _page WHEN 'shop' THEN 'shop.view' WHEN 'price-compare' THEN 'price_compare.view' WHEN 'purchase-tax' THEN 'purchase_tax.view' WHEN 'company-vault' THEN 'important_papers.view' END;
  IF rkey IS NULL THEN RAISE EXCEPTION 'Unknown page'; END IF;
  roles := CASE _page WHEN 'shop' THEN ARRAY['manager','cashier','staff']
                      WHEN 'price-compare' THEN ARRAY['manager','accountant','cashier','purchaser','verifier','deliveryman','sales_delivery','salesman','staff']
                      ELSE ARRAY['manager'] END;
  RETURN QUERY
  SELECT p.id, p.full_name, p.email FROM public.profiles p
  WHERE NOT COALESCE(p.is_disabled,false) AND NOT public.er_is_admin(p.id)
    AND (CASE WHEN public.rba_controlled(p.id) THEN public.rba_has(p.id, rkey)
         ELSE EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p.id AND ur.role::text = ANY(roles))
           OR EXISTS (SELECT 1 FROM public.user_page_access a WHERE a.user_id=p.id AND a.page_key=_page) END)
  ORDER BY p.full_name;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_pc_delete_needs()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND public.pc_can_access(auth.uid()) AND COALESCE((public.er_rules(auth.uid())->'modules'->'price_compare'->>'delete_needs_approval')::boolean, false)
$function$
;
CREATE OR REPLACE FUNCTION public.er_pt_autoverify_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'pending' AND public.er_pt_skip_verify(NEW.created_by) THEN NEW.status := 'verified'; END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_pt_cashin_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _u uuid := auth.uid();
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN NEW; END IF;
  IF NEW.entry_type = 'cash_in'
     AND COALESCE((public.er_rules(_u)->'modules'->'purchase_tax'->>'can_cash_in')::boolean, true) = false THEN
    RAISE EXCEPTION 'ER_BLOCKED: Cash Received entries are not allowed for you' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_pt_skip_verify(_creator uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND auth.uid() = _creator AND NOT public.er_is_admin(auth.uid())
     AND COALESCE((public.er_rules(auth.uid())->'modules'->'purchase_tax'->>'needs_verify')::boolean, true) = false
$function$
;
CREATE OR REPLACE FUNCTION public.er_pt_sup(_what text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    public.er_is_admin(auth.uid())
    OR COALESCE((public.er_rules(auth.uid())->'modules'->'purchase_tax'->>('sup_' || _what))::boolean, false))
$function$
;
CREATE OR REPLACE FUNCTION public.er_request_approval(_action text, _entry uuid, _type text, _amount numeric, _reason text, _changes jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _id uuid; why text := _reason; dr text; ch jsonb := NULLIF(_changes, '{}'::jsonb);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF _entry IS NOT NULL THEN
    SELECT reason INTO dr FROM public.er_delete_reasons WHERE user_id = auth.uid() AND row_id = _entry ORDER BY created_at DESC LIMIT 1;
    IF dr IS NOT NULL AND btrim(dr) <> '' THEN why := 'Reason: ' || dr; END IF;
  END IF;
  SELECT id INTO _id FROM public.entry_approvals WHERE requested_by=auth.uid() AND action=_action AND status='pending'
    AND entry_id IS NOT DISTINCT FROM _entry AND entry_type IS NOT DISTINCT FROM _type LIMIT 1;
  IF _id IS NOT NULL THEN
    UPDATE public.entry_approvals SET amount=_amount, reason=left(why,300), changes=ch WHERE id=_id;
    RETURN _id;
  END IF;
  INSERT INTO public.entry_approvals(requested_by,action,entry_id,entry_type,amount,reason,changes)
  VALUES (auth.uid(),_action,_entry,_type,_amount,left(why,300),ch) RETURNING id INTO _id;
  RETURN _id;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_rules(_u uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH d AS (SELECT COALESCE((SELECT rules FROM public.entry_rules WHERE user_id IS NULL),'{}'::jsonb) v),
       u AS (SELECT COALESCE((SELECT rules FROM public.entry_rules WHERE user_id=_u),'{}'::jsonb) v)
  SELECT jsonb_set(d.v || u.v, '{modules}', COALESCE(d.v->'modules','{}'::jsonb) || COALESCE(u.v->'modules','{}'::jsonb))
  FROM d, u
$function$
;
CREATE OR REPLACE FUNCTION public.er_save_rules(_user uuid, _patch jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cur jsonb; newr jsonb;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can change rules' USING ERRCODE='42501'; END IF;
  SELECT rules INTO cur FROM public.entry_rules WHERE user_id IS NOT DISTINCT FROM _user;
  cur := COALESCE(cur,'{}'::jsonb);
  newr := cur || (_patch - 'modules');
  IF _patch ? 'modules' THEN
    newr := jsonb_set(newr, '{modules}', COALESCE(cur->'modules','{}'::jsonb) || (_patch->'modules'));
  END IF;
  IF EXISTS (SELECT 1 FROM public.entry_rules WHERE user_id IS NOT DISTINCT FROM _user) THEN
    UPDATE public.entry_rules SET rules=newr, updated_by=auth.uid(), updated_at=now() WHERE user_id IS NOT DISTINCT FROM _user;
  ELSE
    INSERT INTO public.entry_rules(user_id, rules, updated_by) VALUES (_user, newr, auth.uid());
  END IF;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_shop_users()
 RETURNS TABLE(id uuid, full_name text, email text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins' USING ERRCODE='42501'; END IF;
  RETURN QUERY
  SELECT p.id, p.full_name, p.email FROM public.profiles p
  WHERE NOT COALESCE(p.is_disabled,false)
    AND NOT public.er_is_admin(p.id)
    AND (
      CASE WHEN public.rba_controlled(p.id)
        THEN public.rba_has(p.id,'shop.view')
        ELSE EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p.id AND ur.role::text IN ('manager','cashier','staff'))
             OR EXISTS (SELECT 1 FROM public.user_page_access a WHERE a.user_id=p.id AND a.page_key='shop')
      END)
  ORDER BY p.full_name;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_use_approval(_u uuid, _action text, _entry uuid, _type text, _amount numeric)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _id uuid;
BEGIN
  SELECT id INTO _id FROM public.entry_approvals
   WHERE requested_by=_u AND action=_action AND status='approved' AND expires_at > now()
     AND ((_entry IS NOT NULL AND entry_id=_entry) OR (_entry IS NULL AND entry_id IS NULL AND entry_type IS NOT DISTINCT FROM _type AND COALESCE(amount,0) >= COALESCE(_amount,0)))
   ORDER BY decided_at LIMIT 1 FOR UPDATE;
  IF _id IS NULL THEN RETURN false; END IF;
  UPDATE public.entry_approvals SET status='used' WHERE id=_id;
  RETURN true;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_vault_ok(_cat uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _u uuid := auth.uid(); ids jsonb;
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN true; END IF;
  ids := public.er_rules(_u)->'modules'->'company_vault'->'visible_categories';
  IF ids IS NULL OR jsonb_typeof(ids) <> 'array' OR jsonb_array_length(ids) = 0 THEN RETURN true; END IF;
  RETURN _cat IS NOT NULL AND ids ? _cat::text;
END $function$
;
CREATE OR REPLACE FUNCTION public.er_vault_shop_ok(_shop uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _u uuid := auth.uid();
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN true; END IF;
  IF COALESCE(public.er_rules(_u)->'modules'->'company_vault'->>'shop_scope','all') <> 'own' THEN RETURN true; END IF;
  RETURN _shop IS NOT NULL AND public.user_can_access_shop(_u, _shop);
END $function$
;
CREATE OR REPLACE FUNCTION public.er_vault_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _u uuid := auth.uid(); r jsonb; act text; o jsonb; n jsonb;
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN COALESCE(NEW, OLD); END IF;
  r := COALESCE(public.er_rules(_u)->'modules'->'company_vault', '{}'::jsonb);
  o := CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  n := CASE WHEN TG_OP='DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND COALESCE((n->>'is_deleted')::boolean,false) AND NOT COALESCE((o->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSIF TG_OP='UPDATE' THEN act := 'edit'; ELSE act := 'create'; END IF;
  IF act='create' AND COALESCE((r->>'can_add')::boolean,true) = false THEN RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to add here' USING ERRCODE='42501'; END IF;
  IF act='edit' AND COALESCE((r->>'can_edit')::boolean,true) = false THEN RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to edit here' USING ERRCODE='42501'; END IF;
  IF act='delete' AND COALESCE((r->>'can_delete')::boolean,true) = false THEN RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to delete here' USING ERRCODE='42501'; END IF;
  IF COALESCE(r->>'shop_scope','all') = 'own' THEN
    IF act='create' AND NOT public.er_vault_shop_ok(NEW.shop_id) THEN RAISE EXCEPTION 'ER_BLOCKED: You can add only for your own shop' USING ERRCODE='42501'; END IF;
    IF act IN ('edit','delete') AND NOT public.er_vault_shop_ok(OLD.shop_id) THEN RAISE EXCEPTION 'ER_BLOCKED: This belongs to another shop' USING ERRCODE='42501'; END IF;
    IF act='edit' AND NOT public.er_vault_shop_ok(NEW.shop_id) THEN RAISE EXCEPTION 'ER_BLOCKED: You can use only your own shop' USING ERRCODE='42501'; END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_add_layer(_product uuid, _owner_type text, _owner_id uuid, _qty numeric, _unit_cost numeric, _source_type text, _source_ref uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF _qty IS NULL OR _qty <= 0 THEN RETURN NULL; END IF;
  INSERT INTO public.inventory_layers
    (product_id, owner_type, owner_id, purchase_date, unit_cost,
     original_qty, available_qty, source_type, source_ref_id)
  VALUES (_product, _owner_type, _owner_id, now(), COALESCE(_unit_cost,0),
          _qty, _qty, _source_type, _source_ref)
  RETURNING id INTO v_id;

  INSERT INTO public.inventory_movements
    (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
     running_available, ref_type, ref_id, created_by)
  VALUES (v_id, _product, _owner_type, _owner_id, _qty, COALESCE(_unit_cost,0),
          _qty, _source_type, _source_ref, auth.uid());

  -- Units sold earlier without stock are paid for out of new purchases first.
  IF _source_type IN ('purchase', 'shortage_cost') THEN
    PERFORM public.fifo_settle_shortages(v_id);
  END IF;
  RETURN v_id;
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_consume(_product uuid, _owner_type text, _owner_id uuid, _qty numeric, _ref_type text, _ref_id uuid, _line_key text, _allow_negative boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_remaining numeric := _qty;
  v_layers    jsonb := '[]'::jsonb;
  v_total     numeric := 0;
  r           record;
  v_take      numeric;
  v_stock     numeric;
  v_cost      numeric;
  v_layered   numeric;
BEGIN
  IF _qty IS NULL OR _qty <= 0 THEN
    RETURN jsonb_build_object('total_cost', 0, 'layers', '[]'::jsonb);
  END IF;

  -- Shop (wholesale) stock that exists on the product but has no layer yet.
  IF _owner_type = 'shop' AND _owner_id IS NULL THEN
    SELECT stock, COALESCE(purchase_price, 0) INTO v_stock, v_cost
      FROM public.shop_products WHERE id = _product;
    IF v_stock IS NOT NULL AND v_stock > 0 THEN
      SELECT COALESCE(SUM(available_qty), 0) INTO v_layered
        FROM public.inventory_layers
       WHERE product_id = _product AND owner_type = 'shop' AND owner_id IS NULL;
      IF v_stock - v_layered > 0 THEN
        PERFORM public.fifo_add_layer(_product, 'shop', NULL, v_stock - v_layered, v_cost, 'opening_stock', NULL);
      END IF;
    END IF;
  END IF;

  FOR r IN
    SELECT id, available_qty, unit_cost
    FROM public.inventory_layers
    WHERE product_id = _product
      AND owner_type = _owner_type
      AND owner_id IS NOT DISTINCT FROM _owner_id
      AND available_qty > 0
    ORDER BY purchase_date ASC, id ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_take := LEAST(r.available_qty, v_remaining);
    UPDATE public.inventory_layers
       SET available_qty = available_qty - v_take
     WHERE id = r.id;

    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       running_available, ref_type, ref_id, ref_line_key, created_by)
    VALUES (r.id, _product, _owner_type, _owner_id, -v_take, r.unit_cost,
            r.available_qty - v_take, _ref_type, _ref_id, _line_key, auth.uid());

    v_layers := v_layers || jsonb_build_object(
      'layer_id', r.id, 'qty', v_take, 'unit_cost', r.unit_cost);
    v_total := v_total + v_take * r.unit_cost;
    v_remaining := v_remaining - v_take;
  END LOOP;

  IF v_remaining > 0 THEN
    IF NOT _allow_negative THEN
      RAISE EXCEPTION 'Insufficient stock available.' USING ERRCODE='P0001';
    END IF;
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       ref_type, ref_id, ref_line_key, shortage, created_by)
    VALUES (NULL, _product, _owner_type, _owner_id, -v_remaining, 0,
            _ref_type, _ref_id, _line_key, true, auth.uid());
    v_layers := v_layers || jsonb_build_object(
      'layer_id', NULL, 'qty', v_remaining, 'unit_cost', 0, 'shortage', true);
  END IF;

  RETURN jsonb_build_object('total_cost', v_total, 'layers', v_layers);
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_reconcile_product(_product uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_stock numeric; v_cost numeric; v_open numeric; v_layered numeric; v_has boolean; v_delta numeric;
BEGIN
  SELECT COALESCE(stock,0), COALESCE(purchase_price,0) INTO v_stock, v_cost
    FROM public.shop_products WHERE id = _product FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COUNT(*) > 0 INTO v_has FROM public.inventory_layers
   WHERE product_id = _product AND owner_type = 'shop' AND owner_id IS NULL;
  IF NOT v_has THEN RETURN jsonb_build_object('skipped', 'no layers yet'); END IF;

  -- Sales still waiting for stock get today's purchase price as their cost.
  SELECT COALESCE(-SUM(qty),0) INTO v_open FROM public.inventory_movements
   WHERE product_id = _product AND owner_type = 'shop' AND owner_id IS NULL AND shortage;
  IF v_open > 0 THEN
    PERFORM public.fifo_add_layer(_product, 'shop', NULL, v_open, v_cost, 'shortage_cost', NULL);
  END IF;

  SELECT COALESCE(SUM(available_qty),0) INTO v_layered FROM public.inventory_layers
   WHERE product_id = _product AND owner_type = 'shop' AND owner_id IS NULL;
  v_delta := v_stock - v_layered;
  IF v_delta > 0 THEN
    PERFORM public.fifo_add_layer(_product, 'shop', NULL, v_delta, v_cost, 'stock_adjust', NULL);
  ELSIF v_delta < 0 THEN
    PERFORM public.fifo_consume(_product, 'shop', NULL, LEAST(-v_delta, v_layered), 'stock_adjust', NULL, NULL, true);
  END IF;
  RETURN jsonb_build_object('stock', v_stock, 'layers_before', v_layered, 'adjusted', v_delta, 'shortage_costed', v_open);
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_restore_return(_sale_table text, _sale_id uuid, _product_id uuid, _name text, _qty numeric, _ref_type text, _ref_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  snap        record;
  layer_ent   jsonb;
  new_layers  jsonb;
  v_remaining numeric := _qty;
  v_take      numeric;
  v_layer_id  uuid;
  v_layer_qty numeric;
  v_layer_cost numeric;
BEGIN
  FOR snap IN
    SELECT * FROM public.sale_line_costs
    WHERE sale_table = _sale_table
      AND sale_id = _sale_id
      AND (
        (_product_id IS NOT NULL AND product_id = _product_id)
        OR (_product_id IS NULL AND product_id IS NULL)
      )
    ORDER BY line_key
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    new_layers := '[]'::jsonb;
    FOR layer_ent IN SELECT * FROM jsonb_array_elements(snap.layers_used) LOOP
      IF v_remaining <= 0 THEN
        new_layers := new_layers || layer_ent;
        CONTINUE;
      END IF;
      v_layer_id   := NULLIF(layer_ent->>'layer_id','')::uuid;
      v_layer_qty  := COALESCE((layer_ent->>'qty')::numeric, 0);
      v_layer_cost := COALESCE((layer_ent->>'unit_cost')::numeric, 0);
      v_take       := LEAST(v_layer_qty, v_remaining);

      IF v_layer_id IS NOT NULL AND v_take > 0 THEN
        UPDATE public.inventory_layers
           SET available_qty = available_qty + v_take
         WHERE id = v_layer_id;
        INSERT INTO public.inventory_movements
          (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
           ref_type, ref_id, created_by)
        SELECT v_layer_id, il.product_id, il.owner_type, il.owner_id,
               v_take, v_layer_cost, _ref_type, _ref_id, auth.uid()
        FROM public.inventory_layers il WHERE il.id = v_layer_id;
      END IF;

      IF v_layer_qty - v_take > 0 THEN
        new_layers := new_layers || jsonb_build_object(
          'layer_id', v_layer_id,
          'qty', v_layer_qty - v_take,
          'unit_cost', v_layer_cost);
      END IF;
      v_remaining := v_remaining - v_take;
    END LOOP;

    UPDATE public.sale_line_costs
       SET layers_used = new_layers,
           fifo_cost = COALESCE((
             SELECT SUM((e->>'qty')::numeric * (e->>'unit_cost')::numeric)
             FROM jsonb_array_elements(new_layers) e
           ), 0)
     WHERE id = snap.id;
  END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_reverse_ref(_ref_type text, _ref_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m record;
BEGIN
  -- Give back only what this document still holds in each layer (earlier edits were already given back).
  FOR m IN
    SELECT layer_id, product_id, owner_type, owner_id, ref_line_key, unit_cost, -SUM(qty) AS net
      FROM public.inventory_movements
     WHERE ref_id = _ref_id AND ref_type IN (_ref_type, _ref_type || '_reverse')
       AND layer_id IS NOT NULL AND NOT shortage
     GROUP BY layer_id, product_id, owner_type, owner_id, ref_line_key, unit_cost
    HAVING SUM(qty) < 0
  LOOP
    UPDATE public.inventory_layers
       SET available_qty = available_qty + m.net
     WHERE id = m.layer_id;
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       ref_type, ref_id, ref_line_key, created_by)
    VALUES (m.layer_id, m.product_id, m.owner_type, m.owner_id,
            m.net, m.unit_cost, _ref_type || '_reverse', _ref_id, m.ref_line_key, auth.uid());
  END LOOP;

  -- Cancel any shortage this document still has open.
  FOR m IN
    SELECT product_id, owner_type, owner_id, ref_line_key, -SUM(qty) AS open_qty
      FROM public.inventory_movements
     WHERE ref_id = _ref_id AND ref_type IN (_ref_type, _ref_type || '_reverse') AND shortage
     GROUP BY product_id, owner_type, owner_id, ref_line_key
    HAVING SUM(qty) < 0
  LOOP
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       ref_type, ref_id, ref_line_key, shortage, created_by)
    VALUES (NULL, m.product_id, m.owner_type, m.owner_id, m.open_qty, 0,
            _ref_type || '_reverse', _ref_id, m.ref_line_key, true, auth.uid());
  END LOOP;

  -- Zero out layers created by this ref (purchase, transfer_in, etc.)
  UPDATE public.inventory_layers
     SET available_qty = 0
   WHERE source_ref_id = _ref_id
     AND source_type <> 'opening';

  -- Purge invoice snapshots
  DELETE FROM public.sale_line_costs WHERE sale_id = _ref_id;
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_sales_return_items_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_sale_id uuid;
BEGIN
  SELECT sale_id INTO v_sale_id
  FROM public.sales_returns WHERE id = NEW.return_id;

  IF v_sale_id IS NOT NULL AND NEW.qty > 0 THEN
    PERFORM public.fifo_restore_return(
      'shop_sales', v_sale_id, NEW.product_id, NEW.name,
      NEW.qty, 'sale_return', NEW.return_id);
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_settle_shortages(_layer uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  l record; s record; v_take numeric; v_settled numeric := 0; v_left numeric;
BEGIN
  SELECT * INTO l FROM public.inventory_layers WHERE id = _layer FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  v_left := l.available_qty;
  FOR s IN
    SELECT ref_type, ref_id, ref_line_key, -SUM(qty) AS open_qty, MIN(created_at) AS first_at
      FROM public.inventory_movements
     WHERE product_id = l.product_id AND owner_type = l.owner_type
       AND owner_id IS NOT DISTINCT FROM l.owner_id AND shortage
     GROUP BY ref_type, ref_id, ref_line_key
    HAVING SUM(qty) < 0
     ORDER BY MIN(created_at), ref_id
  LOOP
    EXIT WHEN v_left <= 0;
    v_take := LEAST(s.open_qty, v_left);
    v_left := v_left - v_take;
    UPDATE public.inventory_layers SET available_qty = v_left WHERE id = _layer;
    -- The sale takes these units from the new layer at its real cost...
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost, running_available,
       ref_type, ref_id, ref_line_key, shortage, created_by)
    VALUES (_layer, l.product_id, l.owner_type, l.owner_id, -v_take, l.unit_cost, v_left,
            s.ref_type, s.ref_id, s.ref_line_key, false, auth.uid());
    -- ...and the open shortage for that sale line is closed.
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       ref_type, ref_id, ref_line_key, shortage, created_by)
    VALUES (NULL, l.product_id, l.owner_type, l.owner_id, v_take, 0,
            s.ref_type, s.ref_id, s.ref_line_key, true, auth.uid());

    IF s.ref_type = 'shop_sale' THEN
      UPDATE public.sale_line_costs c
         SET fifo_cost = c.fifo_cost + v_take * l.unit_cost,
             profit    = c.profit - v_take * l.unit_cost,
             layers_used = COALESCE((
               SELECT jsonb_agg(e) FROM (
                 SELECT CASE WHEN COALESCE((x->>'shortage')::boolean, false)
                             THEN jsonb_set(x, '{qty}', to_jsonb((x->>'qty')::numeric - v_take))
                             ELSE x END AS e
                   FROM jsonb_array_elements(c.layers_used) x
               ) z
               WHERE NOT (COALESCE((e->>'shortage')::boolean, false) AND (e->>'qty')::numeric <= 0)
             ), '[]'::jsonb) || jsonb_build_array(jsonb_build_object('layer_id', _layer, 'qty', v_take, 'unit_cost', l.unit_cost))
       WHERE c.sale_table = 'shop_sales' AND c.sale_id = s.ref_id AND c.line_key = s.ref_line_key;
    END IF;
    v_settled := v_settled + v_take;
  END LOOP;
  RETURN v_settled;
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_shop_purchases_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item jsonb; pid uuid; q numeric; cost numeric;
  old_active boolean := (TG_OP <> 'INSERT'
                         AND OLD.status = 'completed'
                         AND COALESCE(OLD.is_deleted,false) = false);
  new_active boolean := (TG_OP <> 'DELETE'
                         AND NEW.status = 'completed'
                         AND COALESCE(NEW.is_deleted,false) = false);
  items_changed boolean := (TG_OP = 'UPDATE' AND OLD.items::text <> NEW.items::text);
BEGIN
  IF TG_OP = 'DELETE' OR (old_active AND (NOT new_active OR items_changed)) THEN
    PERFORM public.fifo_reverse_ref('shop_purchase', OLD.id);
  END IF;

  IF new_active AND (TG_OP = 'INSERT' OR NOT old_active OR items_changed) THEN
    FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      pid  := NULLIF(item->>'product_id','')::uuid;
      q    := COALESCE((item->>'qty')::numeric, 0);
      cost := COALESCE((item->>'price')::numeric, 0);
      IF pid IS NOT NULL AND q > 0 THEN
        PERFORM public.fifo_add_layer(pid, 'shop', NULL, q, cost, 'purchase', NEW.id);
      END IF;
    END LOOP;
  END IF;

  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_shop_sales_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item jsonb; pid uuid; q numeric; price numeric; nm text; lk text;
  idx int := 0; res jsonb; cost numeric;
  v_mode text;
  v_allow_negative boolean;
  old_active boolean := (TG_OP <> 'INSERT'
                         AND OLD.status <> 'cancelled'
                         AND COALESCE(OLD.is_deleted,false) = false);
  new_active boolean := (TG_OP <> 'DELETE'
                         AND NEW.status <> 'cancelled'
                         AND COALESCE(NEW.is_deleted,false) = false);
  items_changed boolean := (TG_OP = 'UPDATE' AND OLD.items::text <> NEW.items::text);
BEGIN
  SELECT stock_validation_mode INTO v_mode FROM public.app_settings WHERE id = 1;
  v_allow_negative := COALESCE(v_mode, 'allow_negative') = 'allow_negative';

  IF TG_OP = 'DELETE' OR (old_active AND (NOT new_active OR items_changed)) THEN
    PERFORM public.fifo_reverse_ref('shop_sale', OLD.id);
  END IF;

  IF new_active AND (TG_OP = 'INSERT' OR NOT old_active OR items_changed) THEN
    FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      idx   := idx + 1;
      pid   := NULLIF(item->>'product_id','')::uuid;
      q     := COALESCE((item->>'qty')::numeric, 0);
      price := COALESCE((item->>'price')::numeric, 0);
      nm    := item->>'name';
      lk    := idx::text || ':' || COALESCE(pid::text, nm, '');

      IF q > 0 THEN
        IF pid IS NOT NULL THEN
          res := public.fifo_consume(pid, 'shop', NULL, q,
                                     'shop_sale', NEW.id, lk, v_allow_negative);
        ELSE
          res := jsonb_build_object('total_cost', 0, 'layers', '[]'::jsonb);
        END IF;
        cost := COALESCE((res->>'total_cost')::numeric, 0);
        INSERT INTO public.sale_line_costs
          (sale_table, sale_id, line_key, product_id, qty,
           selling_price, fifo_cost, profit, layers_used)
        VALUES ('shop_sales', NEW.id, lk, pid, q,
                price, cost, price * q - cost, COALESCE(res->'layers','[]'::jsonb))
        ON CONFLICT (sale_table, sale_id, line_key) DO UPDATE
          SET qty = EXCLUDED.qty,
              selling_price = EXCLUDED.selling_price,
              fifo_cost = EXCLUDED.fifo_cost,
              profit = EXCLUDED.profit,
              layers_used = EXCLUDED.layers_used;
      END IF;
    END LOOP;
  END IF;

  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.fifo_sync_product_stock_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Sales, purchases and returns move FIFO themselves (they reach here from inside another trigger).
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  PERFORM public.fifo_reconcile_product(NEW.id);
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.find_login_email(_identifier text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT email FROM public.profiles
  WHERE _identifier IS NOT NULL AND length(trim(_identifier)) > 0
    AND COALESCE(is_disabled, false) = false
    AND (
      lower(email) = lower(trim(_identifier))
      OR lower(username) = lower(trim(_identifier))
      OR mobile = trim(_identifier)
      OR (
        length(regexp_replace(trim(_identifier), '\D', '', 'g')) > 0
        AND regexp_replace(coalesce(mobile,''), '\D', '', 'g') = regexp_replace(trim(_identifier), '\D', '', 'g')
      )
    )
  LIMIT 1;
$function$
;
CREATE OR REPLACE FUNCTION public.get_activity_retention()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT days FROM public.activity_retention WHERE id=1 $function$
;
CREATE OR REPLACE FUNCTION public.get_company_opening()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select amount from public.company_opening where id = 1
$function$
;
CREATE OR REPLACE FUNCTION public.get_store_public_settings()
 RETURNS TABLE(store_whatsapp text, currency text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select a.store_whatsapp, a.currency from public.app_settings a where a.id = 1;
$function$
;
CREATE OR REPLACE FUNCTION public.gs_capture_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v jsonb; k text; r text; op text; u uuid;
BEGIN
 v:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 op:=CASE TG_OP WHEN 'INSERT' THEN 'Create' WHEN 'DELETE' THEN 'Delete' ELSE 'Update' END;
 SELECT key_column INTO k FROM public.gs_sync_sources WHERE table_name=TG_TABLE_NAME;
 r:=v->>k;
 IF r IS NULL THEN RAISE EXCEPTION 'Missing registered sync identity for %',TG_TABLE_NAME; END IF;
 INSERT INTO public.gs_sync_jobs(user_id,source_table,record_id,transaction_number,operation,next_attempt_at)
 SELECT user_id,TG_TABLE_NAME,r,coalesce(v->>'invoice_number',v->>'invoice_no',v->>'transfer_no',v->>'return_number',v->>'order_number',v->>'reference_number'),op,CASE WHEN sync_immediate THEN now() ELSE date_trunc('hour',now())+interval '1 hour' END
 FROM public.gs_sync_targets WHERE enabled AND NOT report_only AND spreadsheet_id IS NOT NULL AND ((op='Create' AND sync_create) OR (op='Update' AND sync_update) OR (op='Delete' AND sync_delete)) AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin'));
 IF TG_TABLE_NAME IN ('shop_entries','shops','cashiers') THEN
 FOR u IN SELECT user_id FROM public.gs_sync_targets WHERE enabled AND report_only AND spreadsheet_id IS NOT NULL AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin')) ORDER BY user_id LOOP
 PERFORM public.gs_queue_shop_report(u);
 END LOOP;
 END IF;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_capture_extra_report()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid; k text;
BEGIN
 BEGIN
  FOREACH k IN ARRAY TG_ARGV LOOP
   FOR u IN SELECT user_id FROM gs_sync_targets WHERE enabled AND spreadsheet_id IS NOT NULL AND k=ANY(extra_reports) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) ORDER BY user_id LOOP
    PERFORM gs_queue_extra_report(u,k);
   END LOOP;
  END LOOP;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Extra report capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_capture_shop_delivery()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid;
BEGIN
 FOR u IN SELECT user_id FROM public.gs_sync_targets WHERE enabled AND report_only AND spreadsheet_id IS NOT NULL AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin')) ORDER BY user_id LOOP
  PERFORM public.gs_queue_shop_report(u);
 END LOOP;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_capture_stock_inventory()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid;
BEGIN
 FOR u IN SELECT user_id FROM gs_sync_targets WHERE enabled AND stock_inventory_enabled AND spreadsheet_id IS NOT NULL AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) ORDER BY user_id LOOP
 PERFORM gs_queue_stock_inventory(u);
 END LOOP;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_capture_wholesale_summary()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid; v jsonb; rid text;
BEGIN
 v:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 rid:=CASE WHEN TG_TABLE_NAME='shop_sales' THEN v->>'id' WHEN TG_TABLE_NAME='pos_payments' THEN coalesce(v->>'sale_id','wholesale-invoice-summary') ELSE 'wholesale-invoice-summary' END;
 FOR u IN SELECT user_id FROM gs_sync_targets WHERE enabled AND wholesale_summary_enabled AND spreadsheet_id IS NOT NULL AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) ORDER BY user_id LOOP
 PERFORM gs_queue_wholesale_summary(u,rid,CASE TG_OP WHEN 'INSERT' THEN 'Create' WHEN 'DELETE' THEN 'Delete' ELSE CASE WHEN v->>'is_deleted'='true' THEN 'Delete' ELSE 'Update' END END);
 END LOOP;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_change_log_rows(_limit integer DEFAULT 50)
 RETURNS TABLE(id bigint, day text, "time" text, action text, module text, rec_date text, amount numeric, who text, details text, record_id text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT l.id,
  to_char(l.changed_at AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD'),
  to_char(l.changed_at AT TIME ZONE 'Asia/Riyadh','HH24:MI:SS'),
  l.action,
  CASE l.table_name WHEN 'shop_entries' THEN 'Shop Entry' WHEN 'shop_deliveries' THEN 'Shop Delivery' WHEN 'pt_entries' THEN 'Purchase Tax' WHEN 'daily_closings' THEN 'Daily Closing' WHEN 'employee_entries' THEN 'Employee' WHEN 'employee_expenses' THEN 'My Wallet' WHEN 'company_transactions' THEN 'Company Transaction' WHEN 'shop_sales' THEN 'Wholesale Invoice' WHEN 'pos_payments' THEN 'Customer Payment' WHEN 'sales_returns' THEN 'Sales Return' WHEN 'wholesale_expenses' THEN 'Wholesale Expense' ELSE l.table_name END,
  coalesce(v->>'txn_date',v->>'entry_date',v->>'closing_date',v->>'expense_date',left(v->>'created_at',10),''),
  round(CASE l.table_name
   WHEN 'shop_entries' THEN coalesce(nullif(v->>'pos_sale','')::numeric,0)+coalesce(nullif(v->>'cash_sale','')::numeric,0)+coalesce(nullif(v->>'bank_sale','')::numeric,0)+coalesce(nullif(v->>'credit_sale','')::numeric,0)
   WHEN 'shop_deliveries' THEN coalesce(nullif(v->>'total_amount','')::numeric,0)
   WHEN 'pt_entries' THEN coalesce(nullif(v->>'gross_halalas','')::numeric,0)/100
   WHEN 'daily_closings' THEN coalesce(nullif(v->>'counted_cash','')::numeric,0)
   WHEN 'shop_sales' THEN coalesce(nullif(v->>'total','')::numeric,0)
   WHEN 'sales_returns' THEN coalesce(nullif(v->>'refund_amount','')::numeric,0)
   ELSE coalesce(nullif(v->>'amount','')::numeric,0) END,2),
  coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),''),CASE WHEN l.changed_by IS NULL THEN 'System' ELSE left(l.changed_by::text,6) END),
  gs_log_details(l.action,l.old_data,l.new_data),
  coalesce(l.record_id,'')
 FROM gs_change_log l
 CROSS JOIN LATERAL (SELECT CASE WHEN l.action='Edited' THEN l.new_data ELSE l.old_data END AS v) x
 LEFT JOIN profiles p ON p.id=l.changed_by
 ORDER BY l.id DESC LIMIT greatest(1,_limit)
$function$
;
CREATE OR REPLACE FUNCTION public.gs_claim(_lease uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.gs_sync_targets; src text; result jsonb;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets x WHERE enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin')) AND true AND ((initial_requested AND NOT report_only) OR EXISTS(SELECT 1 FROM public.gs_sync_jobs j WHERE j.user_id=x.user_id AND (NOT x.report_only OR (j.source_table='shops' AND j.record_id='shop-daily-report')) AND ((status='pending' AND next_attempt_at<=now()) OR (status='failed' AND auto_retry AND next_attempt_at<=now()) OR status='processing'))) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE public.gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND (NOT t.report_only OR (source_table='shops' AND record_id='shop-daily-report'));
 SELECT source_table INTO src FROM public.gs_sync_jobs WHERE user_id=t.user_id AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() AND (NOT t.report_only OR (source_table='shops' AND record_id='shop-daily-report')) ORDER BY id LIMIT 1;
 IF src IS NULL THEN RETURN jsonb_build_object('target',to_jsonb(t),'source',NULL,'jobs','[]'::jsonb,'backfill',true); END IF;
 WITH chosen AS (SELECT id FROM public.gs_sync_jobs WHERE user_id=t.user_id AND source_table=src AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() AND (NOT t.report_only OR record_id='shop-daily-report') ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE public.gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',CASE WHEN t.report_only THEN jsonb_build_object('table_name','shops','title','Shop Daily Report','columns','[]'::jsonb,'key_column','id') ELSE (SELECT to_jsonb(s) FROM public.gs_sync_sources s WHERE s.table_name=src) END,'jobs',result,'backfill',false);
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_claim_extra_report(_lease uuid, _user uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t gs_sync_targets; result jsonb; titles text[]:=gs_extra_titles(); ttl text;
BEGIN
 SELECT * INTO t FROM gs_sync_targets x WHERE (_user IS NULL OR user_id=_user) AND cardinality(extra_reports)>0 AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=x.user_id AND j.worksheet_name=ANY(titles) AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 SELECT j.worksheet_name INTO ttl FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name=ANY(titles) AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing') ORDER BY j.id LIMIT 1;
 UPDATE gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND worksheet_name=ttl;
 WITH chosen AS (SELECT id FROM gs_sync_jobs WHERE user_id=t.user_id AND worksheet_name=ttl AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 IF jsonb_array_length(result)=0 THEN UPDATE gs_sync_targets SET lease_id=NULL,lease_until=NULL WHERE user_id=t.user_id; RETURN NULL; END IF;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name',(SELECT source_table FROM gs_sync_jobs WHERE id=(result->0->>'id')::bigint),'title',ttl,'columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_claim_shop_report(_lease uuid, _user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.gs_sync_targets; result jsonb;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets x WHERE user_id=_user AND report_only AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin')) AND true FOR UPDATE SKIP LOCKED;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=_user;
 UPDATE public.gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=_user AND status='processing' AND source_table='shops' AND record_id='shop-daily-report';
 WITH chosen AS (SELECT id FROM public.gs_sync_jobs WHERE user_id=_user AND source_table='shops' AND record_id='shop-daily-report' AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE public.gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 IF jsonb_array_length(result)=0 THEN UPDATE public.gs_sync_targets SET lease_id=NULL,lease_until=NULL WHERE user_id=_user; RETURN NULL; END IF;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name','shops','title','Shop Daily Report','columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_claim_stock_inventory(_lease uuid, _user uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t gs_sync_targets; result jsonb;
BEGIN
 SELECT * INTO t FROM gs_sync_targets x WHERE (_user IS NULL OR user_id=_user) AND stock_inventory_enabled AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) AND true AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=x.user_id AND j.worksheet_name='Wholesale Stock Inventory' AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND worksheet_name='Wholesale Stock Inventory';
 WITH chosen AS (SELECT id FROM gs_sync_jobs WHERE user_id=t.user_id AND source_table='shop_products' AND worksheet_name='Wholesale Stock Inventory' AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name','shop_products','title','Wholesale Stock Inventory','columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_claim_wholesale_summary(_lease uuid, _user uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t gs_sync_targets; result jsonb;
BEGIN
 SELECT * INTO t FROM gs_sync_targets x WHERE (_user IS NULL OR user_id=_user) AND wholesale_summary_enabled AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) AND true AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=x.user_id AND j.worksheet_name='Wholesale Invoice Summary' AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND worksheet_name='Wholesale Invoice Summary';
 WITH chosen AS (SELECT id FROM gs_sync_jobs WHERE user_id=t.user_id AND source_table='shop_sales' AND worksheet_name='Wholesale Invoice Summary' AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name','shop_sales','title','Wholesale Invoice Summary','columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_consume_report_ticket(_token text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid;
BEGIN
 IF length(_token)<>72 THEN RETURN NULL; END IF;
 UPDATE public.gs_report_delivery_tickets SET consumed_at=now() WHERE token_hash=encode(sha256(convert_to(_token,'UTF8')),'hex') AND consumed_at IS NULL AND expires_at>now() RETURNING user_id INTO u;
 RETURN u;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_control(_user uuid, _action text, _job bigint DEFAULT NULL::bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.gs_sync_targets;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets WHERE user_id=_user FOR UPDATE;
 IF NOT (public.has_role(_user,'admin') OR public.has_role(_user,'super_admin')) THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
 IF t.lease_until>now() THEN RAISE EXCEPTION 'A synchronization batch is running. Try again shortly.'; END IF;
 IF _action='pause' THEN UPDATE public.gs_sync_targets SET paused=true WHERE user_id=_user;
 ELSIF _action='resume' THEN UPDATE public.gs_sync_targets SET paused=false,next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='initial' THEN
 IF t.spreadsheet_id IS NULL THEN RAISE EXCEPTION 'Choose a spreadsheet first'; END IF;
 UPDATE public.gs_sync_targets SET initial_requested=true,initial_completed=false,initial_source=0,initial_cursor=NULL,next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='retry' THEN
 UPDATE public.gs_sync_jobs SET status='pending',auto_retry=true,next_attempt_at=now() WHERE user_id=_user AND id=_job AND status='failed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Failed synchronization job not found'; END IF;
 UPDATE public.gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='retry_all' THEN
 UPDATE public.gs_sync_jobs SET status='pending',auto_retry=true,next_attempt_at=now() WHERE user_id=_user AND status='failed';
 IF NOT FOUND THEN RAISE EXCEPTION 'No failed synchronization jobs to retry'; END IF;
 UPDATE public.gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='reconnecting' THEN
 UPDATE public.gs_sync_targets SET reconnect_required=true WHERE user_id=_user;
 ELSIF _action='stop' THEN
 UPDATE public.gs_sync_targets SET enabled=false,paused=true WHERE user_id=_user;
 ELSE RAISE EXCEPTION 'Unknown synchronization control'; END IF;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_dispatch_extra_report()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid; token text; titles text[]:=gs_extra_titles();
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM gs_sync_targets t WHERE cardinality(t.extra_reports)>0 AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (has_role(t.user_id,'admin') OR has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name=ANY(titles) AND j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) AND NOT EXISTS(SELECT 1 FROM gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
  token:=gen_random_uuid()::text||gen_random_uuid()::text;
  INSERT INTO gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
  PERFORM net.http_post(url:='https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_dispatch_shop_report()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid; token text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM public.gs_sync_targets t WHERE t.report_only AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.spreadsheet_id IS NOT NULL AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (public.has_role(t.user_id,'admin') OR public.has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM public.gs_sync_jobs j WHERE j.user_id=t.user_id AND j.source_table='shops' AND j.record_id='shop-daily-report' AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) AND NOT EXISTS(SELECT 1 FROM public.gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO public.gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
 DELETE FROM public.gs_report_delivery_tickets WHERE expires_at<now()-interval '1 day';
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_dispatch_stock_inventory()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid; token text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM gs_sync_targets t WHERE t.stock_inventory_enabled AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (has_role(t.user_id,'admin') OR has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name='Wholesale Stock Inventory' AND j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) AND NOT EXISTS(SELECT 1 FROM gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_dispatch_wholesale_summary()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid; token text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM gs_sync_targets t WHERE t.wholesale_summary_enabled AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (has_role(t.user_id,'admin') OR has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name='Wholesale Invoice Summary' AND j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) AND NOT EXISTS(SELECT 1 FROM gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_extra_report_wakeup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.worksheet_name=ANY(gs_extra_titles()) AND NEW.status IN ('pending','failed','successful') THEN
  BEGIN PERFORM gs_dispatch_extra_report(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Extra report wakeup failed; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_extra_snapshot(_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb;
BEGIN
 IF _key='change_log' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(c.id::text,c.day,c."time",c.action,c.module,c.rec_date,c.amount,c.who,c.details,c.record_id) ORDER BY c.id DESC),'[]'::jsonb) INTO r FROM gs_change_log_rows(5000) c;
  RETURN r;
 END IF;
 IF _key='purchase_tax' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(
    e.id::text,
    to_char(e.entry_date,'YYYY-MM-DD'),
    coalesce(to_char(e.invoice_date,'YYYY-MM-DD'),''),
    coalesce(e.invoice_no,''),
    coalesce(e.entry_type,''),
    coalesce(c.name,''),
    coalesce(c.legal_name,''),
    coalesce(c.arabic_name,''),
    coalesce(nullif(e.supplier_vat_no,''),c.vat_number,''),
    coalesce(c.cr_number,''),
    coalesce(c.vat_status,''),
    coalesce(nullif(c.full_address,''),nullif(concat_ws(', ',nullif(c.building_number,''),nullif(c.street_name,''),nullif(c.district,''),nullif(c.city,''),nullif(c.postal_code,''),nullif(c.country,'')),''),''),
    coalesce(s.name,''),
    coalesce(e.status,''),
    coalesce(e.classification,''),
    coalesce(e.vat_treatment,''),
    coalesce(e.amount_mode,''),
    CASE WHEN e.vat_rate_bp IS NULL THEN '' ELSE trim(trailing '.' FROM trim(trailing '0' FROM round(e.vat_rate_bp/100.0,2)::text))||'%' END,
    coalesce(e.payment_type,''),
    coalesce(e.payment_status,''),
    round(coalesce(e.net_halalas,0)/100.0,2),
    round(coalesce(e.vat_halalas,0)/100.0,2),
    round(coalesce(e.gross_halalas,0)/100.0,2),
    round(greatest(coalesce(e.paid_halalas,0),coalesce(e.cash_paid_halalas,0)+coalesce(e.bank_paid_halalas,0))/100.0,2),
    round(coalesce(e.cash_paid_halalas,0)/100.0,2),
    round(coalesce(e.bank_paid_halalas,0)/100.0,2),
    round(coalesce(e.outstanding_due_halalas,0)/100.0,2),
    CASE WHEN e.recoverable THEN 'Yes' ELSE 'No' END,
    'SAR',
    coalesce(e.bank_payment_method,''),
    coalesce(e.bank_account,''),
    coalesce(e.bank_reference,''),
    CASE WHEN coalesce(e.attachment_path,'')<>'' THEN 'Yes' ELSE 'No' END,
    to_char(e.created_at AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD HH24:MI'),
    coalesce(e.notes,''),
    coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),''),left(e.created_by::text,6),'')
  ) ORDER BY coalesce(e.invoice_date,e.entry_date) DESC,e.created_at DESC,e.id),'[]'::jsonb) INTO r
  FROM pt_entries e LEFT JOIN purchaser_companies c ON c.id=e.company_id LEFT JOIN shops s ON s.id=e.shop_id LEFT JOIN profiles p ON p.id=e.created_by
  WHERE NOT coalesce(e.is_deleted,false) AND coalesce(e.status,'')<>'cancelled';
  RETURN r;
 END IF;
 IF _key='shop_delivery' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(d.id::text||'|'||x.ord,to_char(d.entry_date,'YYYY-MM-DD'),coalesce(s.name,'Unknown shop'),coalesce(x.l->>'name',''),coalesce((x.l->>'count')::numeric,0),round(CASE WHEN coalesce(d.total_count,0)>0 THEN coalesce((x.l->>'count')::numeric,0)*coalesce(d.total_amount,0)/d.total_count ELSE 0 END,2),coalesce(d.notes,'')) ORDER BY d.entry_date DESC,s.name,x.ord,d.id),'[]'::jsonb) INTO r
  FROM shop_deliveries d LEFT JOIN shops s ON s.id=d.shop_id CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.lines)='array' THEN d.lines ELSE '[]'::jsonb END) WITH ORDINALITY x(l,ord);
  RETURN r;
 END IF;
 RETURN gs_extra_snapshot_v1(_key);
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_extra_snapshot_v1(_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb;
BEGIN
 IF _key='purchase_tax' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(e.id::text,to_char(e.entry_date,'YYYY-MM-DD'),coalesce(to_char(e.invoice_date,'YYYY-MM-DD'),''),coalesce(e.invoice_no,''),coalesce(c.name,''),coalesce(e.supplier_vat_no,''),coalesce(s.name,''),coalesce(e.entry_type,''),coalesce(e.status,''),coalesce(e.payment_type,''),round(coalesce(e.net_halalas,0)/100.0,2),round(coalesce(e.vat_halalas,0)/100.0,2),round(coalesce(e.gross_halalas,0)/100.0,2),round(coalesce(e.paid_halalas,0)/100.0,2),round(coalesce(e.outstanding_due_halalas,0)/100.0,2),CASE WHEN e.recoverable THEN 'Yes' ELSE 'No' END,coalesce(e.notes,'')) ORDER BY coalesce(e.invoice_date,e.entry_date) DESC,e.created_at DESC,e.id),'[]'::jsonb) INTO r
  FROM pt_entries e LEFT JOIN purchaser_companies c ON c.id=e.company_id LEFT JOIN shops s ON s.id=e.shop_id WHERE NOT coalesce(e.is_deleted,false) AND coalesce(e.status,'')<>'cancelled';
 ELSIF _key='daily_closing' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(d.id::text,to_char(d.closing_date,'YYYY-MM-DD'),coalesce(d.opening_cash,0),coalesce(d.cash_sale,0),coalesce(d.withdraw,0),coalesce(d.purchase,0),coalesce(d.expense,0),coalesce(d.expected_cash,0),coalesce(d.counted_cash,0),coalesce(d.difference,0),coalesce(d.distribution_total,0),coalesce((SELECT string_agg((x->>'name')||': '||(x->>'amount'),' · ' ORDER BY ord) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.distribution)='array' THEN d.distribution ELSE '[]'::jsonb END) WITH ORDINALITY a(x,ord)),''),coalesce(d.status,''),coalesce(d.notes,'')) ORDER BY d.closing_date DESC,d.id),'[]'::jsonb) INTO r
  FROM daily_closings d WHERE NOT coalesce(d.is_deleted,false);
 ELSIF _key='monthly_summary' THEN
  SELECT coalesce(jsonb_agg(row_to_json(m)::jsonb->'v' ORDER BY m.month DESC,m.shop),'[]'::jsonb) INTO r FROM (
   SELECT to_char(e.txn_date,'YYYY-MM') AS month,coalesce(s.name,'Unknown shop') AS shop,
    jsonb_build_array(to_char(e.txn_date,'YYYY-MM')||'|'||e.shop_id::text,to_char(e.txn_date,'YYYY-MM'),coalesce(s.name,'Unknown shop'),
     round(sum(coalesce(e.cash_sale,0)),2),round(sum(coalesce(e.pos_sale,0)),2),round(sum(coalesce(e.bank_sale,0)),2),round(sum(coalesce(e.credit_sale,0)),2),
     round(sum(coalesce(e.cash_sale,0)+coalesce(e.pos_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)),2),
     round(sum(coalesce(e.purchase_amount,0)),2),round(sum(coalesce(e.expense_amount,0)),2),round(sum(coalesce(e.withdraw_amount,0)),2),
     round(sum(coalesce(e.cash_sale,0)+coalesce(e.pos_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)-coalesce(e.purchase_amount,0)-coalesce(e.expense_amount,0)),2)) AS v
   FROM shop_entries e LEFT JOIN shops s ON s.id=e.shop_id WHERE NOT coalesce(e.is_deleted,false) GROUP BY to_char(e.txn_date,'YYYY-MM'),e.shop_id,s.name) m;
 ELSIF _key='employee_statements' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(x.id::text,to_char(x.txn_date,'YYYY-MM-DD'),coalesce(p.name,''),coalesce(p.shop_name,''),x.entry_type::text,coalesce(x.kind,''),CASE WHEN x.entry_type::text='given' THEN coalesce(x.amount,0) ELSE 0 END,CASE WHEN x.entry_type::text='received' THEN coalesce(x.amount,0) ELSE 0 END,coalesce(x.notes,'')) ORDER BY x.txn_date DESC,x.created_at DESC,x.id),'[]'::jsonb) INTO r
  FROM employee_entries x LEFT JOIN employees p ON p.id=x.employee_id WHERE NOT coalesce(x.is_deleted,false);
 ELSIF _key='my_wallet' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(x.id::text,to_char(x.txn_date,'YYYY-MM-DD'),coalesce(p.name,''),coalesce(p.shop_name,''),coalesce(x.kind,''),coalesce(x.category,''),coalesce(x.status,''),CASE WHEN x.kind='deposit' THEN coalesce(x.amount,0) ELSE 0 END,CASE WHEN x.kind<>'deposit' THEN coalesce(x.amount,0) ELSE 0 END,coalesce(x.note,'')) ORDER BY x.txn_date DESC,x.created_at DESC,x.id),'[]'::jsonb) INTO r
  FROM employee_expenses x LEFT JOIN employees p ON p.id=x.employee_id WHERE NOT coalesce(x.is_deleted,false) AND coalesce(x.status,'')<>'rejected';
 ELSIF _key='company_txn' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(x.id::text,to_char(x.txn_date,'YYYY-MM-DD'),coalesce(x.txn_type,''),coalesce(x.category,''),CASE WHEN x.txn_type='income' THEN coalesce(x.amount,0) ELSE 0 END,CASE WHEN x.txn_type<>'income' THEN coalesce(x.amount,0) ELSE 0 END,coalesce(x.notes,'')) ORDER BY x.txn_date DESC,x.created_at DESC,x.id),'[]'::jsonb) INTO r
  FROM company_transactions x WHERE NOT coalesce(x.is_deleted,false);
 ELSE RAISE EXCEPTION 'Unknown report %',_key; END IF;
 RETURN r;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_extra_source(_key text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
SELECT CASE _key WHEN 'purchase_tax' THEN 'pt_entries' WHEN 'daily_closing' THEN 'daily_closings' WHEN 'monthly_summary' THEN 'shop_entries' WHEN 'employee_statements' THEN 'employee_entries' WHEN 'my_wallet' THEN 'employee_expenses' WHEN 'company_txn' THEN 'company_transactions' WHEN 'shop_delivery' THEN 'shops' WHEN 'change_log' THEN 'shops' END;
$function$
;
CREATE OR REPLACE FUNCTION public.gs_extra_title(_key text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
SELECT CASE _key WHEN 'purchase_tax' THEN 'Purchase Tax VAT' WHEN 'daily_closing' THEN 'Daily Closing Report' WHEN 'monthly_summary' THEN 'Monthly Summary' WHEN 'employee_statements' THEN 'Employee Statements' WHEN 'my_wallet' THEN 'Wallet Transactions' WHEN 'company_txn' THEN 'Company Transactions' WHEN 'shop_delivery' THEN 'Shop Deliveries' WHEN 'change_log' THEN 'Deleted and Changed Log' END;
$function$
;
CREATE OR REPLACE FUNCTION public.gs_extra_titles()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
SELECT ARRAY['Purchase Tax VAT','Daily Closing Report','Monthly Summary','Employee Statements','Wallet Transactions','Company Transactions','Shop Deliveries','Deleted and Changed Log'];
$function$
;
CREATE OR REPLACE FUNCTION public.gs_finish(_user uuid, _lease uuid, _ok boolean, _error text, _retry boolean, _next timestamp with time zone, _reconnect boolean, _status integer DEFAULT NULL::integer, _code text DEFAULT NULL::text, _worksheet text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE sid text;
BEGIN
 SELECT spreadsheet_id INTO sid FROM public.gs_sync_targets WHERE user_id=_user AND lease_id=_lease AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Expired sync lease'; END IF;
 UPDATE public.gs_sync_jobs SET status=CASE WHEN _ok THEN 'successful' ELSE 'failed' END,
  error=CASE WHEN _ok THEN NULL ELSE left(_error,4000) END,
  error_status=CASE WHEN _ok THEN NULL ELSE _status END,
  error_code=CASE WHEN _ok THEN NULL ELSE left(_code,200) END,
  spreadsheet_id=sid, worksheet_name=coalesce(_worksheet,worksheet_name),
  first_failed_at=CASE WHEN _ok THEN first_failed_at ELSE coalesce(first_failed_at,now()) END,
  last_attempt_at=now(),
  auto_retry=_retry,next_attempt_at=_next,completed_at=CASE WHEN _ok THEN now() ELSE NULL END,lease_id=NULL
 WHERE user_id=_user AND lease_id=_lease;
 UPDATE public.gs_sync_targets SET lease_id=NULL,lease_until=NULL,reconnect_required=_reconnect,next_attempt_at=CASE WHEN _ok THEN now() ELSE _next END,last_success_at=CASE WHEN _ok THEN now() ELSE last_success_at END WHERE user_id=_user AND lease_id=_lease;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_log_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE act text; o jsonb; n jsonb; uid uuid;
BEGIN
 BEGIN
  o:=to_jsonb(OLD);
  IF TG_OP='DELETE' THEN act:='Deleted';
  ELSE
   n:=to_jsonb(NEW);
   IF coalesce((n->>'is_deleted')::boolean,false) AND NOT coalesce((o->>'is_deleted')::boolean,false) THEN act:='Deleted';
   ELSIF coalesce((o->>'is_deleted')::boolean,false) AND NOT coalesce((n->>'is_deleted')::boolean,false) THEN act:='Restored';
   ELSIF (o-'updated_at'-'edit_count') IS DISTINCT FROM (n-'updated_at'-'edit_count') THEN act:='Edited';
   ELSE RETURN NULL;
   END IF;
  END IF;
  BEGIN uid:=auth.uid(); EXCEPTION WHEN OTHERS THEN uid:=NULL; END;
  INSERT INTO gs_change_log(table_name,record_id,action,changed_by,old_data,new_data) VALUES(TG_TABLE_NAME,coalesce(o->>'id',o->>'invoice_number'),act,uid,o,n);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Change log capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_log_details(_action text, _o jsonb, _n jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
 SELECT left(coalesce((
  CASE WHEN _action='Edited' THEN
   (SELECT string_agg(k.key||': '||coalesce(_o->>k.key,'')||' → '||coalesce(_n->>k.key,''),'; ' ORDER BY k.key) FROM jsonb_object_keys(_n) k(key) WHERE k.key NOT IN ('updated_at','edit_count') AND (_o->k.key) IS DISTINCT FROM (_n->k.key))
  ELSE
   (SELECT string_agg(e.key||': '||e.value,'; ' ORDER BY e.key) FROM jsonb_each_text(coalesce(_o,'{}'::jsonb)) e WHERE e.value<>'' AND e.key NOT IN ('id','created_at','updated_at','created_by','is_deleted','deleted_at','deleted_by','edit_count','lines','attachment_url','attachment_path') AND e.key NOT LIKE '%\_id')
  END),''),900)
$function$
;
CREATE OR REPLACE FUNCTION public.gs_month_watchdog()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cur text := to_char(now() AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM'); u uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM gs_sync_targets WHERE enabled AND month_filter IS NOT NULL AND month_filter <> cur) THEN RETURN; END IF;
  FOR u IN SELECT DISTINCT user_id FROM user_roles WHERE role IN ('admin','super_admin') LOOP
    PERFORM push_enqueue_to(u, 'Google Sheet ⚠️', 'এই মাসের (' || cur || ') ডাটা কোনো শীটে যাচ্ছে না। Settings → Google Sheets এ নতুন মাসের শীট লিংক করো।', '/settings', NULL);
  END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_purchase_tax_meta()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object(
  'shops',(SELECT coalesce(jsonb_agg(jsonb_build_object('key',s.name,'name',coalesce(nullif(s.display_name,''),nullif(s.name_en,''),s.name,''),'name_ar',coalesce(s.name_ar,''),'legal_name',coalesce(s.legal_name,''),'legal_name_ar',coalesce(nullif(s.legal_name_ar,''),s.name_ar,''),'vat',coalesce(s.vat_number,''),'cr',coalesce(s.cr_number,''),'address',coalesce(s.address,''),'address_ar',coalesce(s.address_ar,''),'mobile',coalesce(s.mobile,'')) ORDER BY s.name),'[]'::jsonb) FROM shops s WHERE s.deleted_at IS NULL),
  'seller',(SELECT coalesce(jsonb_build_object('legal_name',z.legal_name,'legal_name_ar',z.legal_name_ar,'vat',z.vat_number,'cr',z.cr_number),'{}'::jsonb) FROM zatca_seller_profile z LIMIT 1));
$function$
;
CREATE OR REPLACE FUNCTION public.gs_push_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n jsonb; m text; amt numeric; who text; uid uuid; ttl text;
BEGIN
 BEGIN
  n:=to_jsonb(NEW);
  IF coalesce((n->>'is_deleted')::boolean,false) THEN RETURN NULL; END IF;
  m:=public.push_module_label(TG_TABLE_NAME);
  amt:=CASE TG_TABLE_NAME
   WHEN 'shop_deliveries' THEN coalesce(nullif(n->>'total_amount','')::numeric,0)
   WHEN 'pt_entries' THEN coalesce(nullif(n->>'gross_halalas','')::numeric,0)/100
   WHEN 'daily_closings' THEN coalesce(nullif(n->>'counted_cash','')::numeric,0)
   WHEN 'shop_sales' THEN coalesce(nullif(n->>'total','')::numeric,0)
   WHEN 'sales_returns' THEN coalesce(nullif(n->>'refund_amount','')::numeric,0)
   ELSE coalesce(nullif(n->>'amount','')::numeric,0) END;
  BEGIN uid:=auth.uid(); EXCEPTION WHEN OTHERS THEN uid:=NULL; END;
  IF uid IS NULL THEN BEGIN uid:=nullif(n->>'created_by','')::uuid; EXCEPTION WHEN OTHERS THEN uid:=NULL; END; END IF;
  IF uid IS NULL THEN BEGIN uid:=nullif(n->>'user_id','')::uuid; EXCEPTION WHEN OTHERS THEN uid:=NULL; END; END IF;
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=uid;
  IF TG_TABLE_NAME='shop_orders' THEN
   PERFORM public.push_enqueue_t(m,'Created','New order #'||coalesce(n->>'order_number','')||' · '||public.push_money(nullif(n->>'total','')::numeric),coalesce(nullif(n->>'customer_name',''),'Customer')||coalesce(' · '||nullif(n->>'customer_mobile',''),''),public.push_url(TG_TABLE_NAME,n->>'id','Created'),NULL);
   RETURN NULL;
  END IF;
  ttl:=public.push_title(TG_TABLE_NAME,n);
  IF ttl IS NOT NULL THEN
   PERFORM public.push_enqueue_t(m,'Created',ttl,coalesce('by '||who,''),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
  ELSE
   PERFORM public.push_enqueue(m,'Created',public.push_money(amt)||E'\n'||coalesce(who,'Someone'),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_push_from_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE who text; ttl text; d jsonb; rdate text; lbl text;
BEGIN
 BEGIN
  ttl:=public.push_title(NEW.table_name,coalesce(NEW.new_data,NEW.old_data));
  lbl:=public.push_module_label(NEW.table_name);
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=NEW.changed_by;
  IF ttl IS NOT NULL THEN
   PERFORM public.push_enqueue_t(lbl,NEW.action,ttl,NEW.action||coalesce(' by '||who,''),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  ELSE
   PERFORM public.push_enqueue(lbl,NEW.action,
    left(coalesce(public.gs_log_details(NEW.action,NEW.old_data,NEW.new_data),''),250),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  END IF;
  IF NEW.action IN ('Edited','Deleted') THEN
   d:=coalesce(NEW.new_data,NEW.old_data);
   rdate:=coalesce(d->>'txn_date',d->>'closing_date',d->>'transaction_date',d->>'entry_date',d->>'invoice_date',d->>'sale_date',d->>'payment_date',d->>'expense_date');
   IF rdate ~ '^\d{4}-\d{2}-\d{2}' AND left(rdate,10)::date < (now() AT TIME ZONE 'Asia/Riyadh')::date THEN
    PERFORM public.push_enqueue_t('Old Entry Change','Created','⚠ '||coalesce(ttl,lbl),'Old entry '||lower(NEW.action)||' ('||left(rdate,10)||')'||coalesce(' by '||who,''),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
   END IF;
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; log kept: %',SQLERRM;
 END;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_queue_extra_report(_user uuid, _key text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF gs_extra_title(_key) IS NULL THEN RAISE EXCEPTION 'Unknown report %',_key; END IF;
 PERFORM 1 FROM gs_sync_targets WHERE user_id=_user AND _key=ANY(extra_reports) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'This report is not enabled'; END IF;
 UPDATE gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name)
 SELECT _user,gs_extra_source(_key),'extra-report-'||_key,'Update',gs_extra_title(_key)
 WHERE NOT EXISTS(SELECT 1 FROM gs_sync_jobs WHERE user_id=_user AND worksheet_name=gs_extra_title(_key) AND status='pending');
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_queue_shop_report(_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 PERFORM 1 FROM public.gs_sync_targets WHERE user_id=_user AND report_only FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Shop report mode is not enabled'; END IF;
 UPDATE public.gs_sync_targets SET report_revision=report_revision+1,next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO public.gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name)
 SELECT _user,'shops','shop-daily-report','Update','Shop Daily Report'
 WHERE NOT EXISTS(SELECT 1 FROM public.gs_sync_jobs WHERE user_id=_user AND record_id='shop-daily-report' AND source_table='shops' AND status='pending');
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_queue_stock_inventory(_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 PERFORM 1 FROM gs_sync_targets WHERE user_id=_user AND stock_inventory_enabled FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Stock inventory synchronization is not enabled'; END IF;
 UPDATE gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name)
 SELECT _user,'shop_products','wholesale-stock-inventory','Update','Wholesale Stock Inventory'
 WHERE NOT EXISTS(SELECT 1 FROM gs_sync_jobs WHERE user_id=_user AND worksheet_name='Wholesale Stock Inventory' AND status='pending');
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_queue_wholesale_summary(_user uuid, _record text DEFAULT 'wholesale-invoice-summary'::text, _operation text DEFAULT 'Update'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 PERFORM 1 FROM gs_sync_targets WHERE user_id=_user AND wholesale_summary_enabled FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Wholesale summary is not enabled'; END IF;
 UPDATE gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name,transaction_number)
 SELECT _user,'shop_sales',_record,_operation,'Wholesale Invoice Summary',(SELECT invoice_number::text FROM shop_sales WHERE id::text=_record)
 WHERE NOT EXISTS(SELECT 1 FROM gs_sync_jobs WHERE user_id=_user AND source_table='shop_sales' AND record_id=_record AND worksheet_name='Wholesale Invoice Summary' AND status='pending');
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_read_records(_source text, _ids text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s public.gs_sync_sources; a jsonb; v jsonb; result jsonb:='{}'::jsonb; shopname text; creator text; supplier text; customer text; employee text; product text;
BEGIN
 SELECT * INTO s FROM public.gs_sync_sources WHERE table_name=_source;
 IF s.table_name IS NULL OR cardinality(_ids)>50 THEN RAISE EXCEPTION 'Invalid source or batch'; END IF;
 EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(q)),''[]''::jsonb) FROM public.%I q WHERE %I::text=ANY($1)',s.table_name,s.key_column) INTO a USING _ids;
 FOR v IN SELECT value FROM jsonb_array_elements(a) LOOP
 shopname:=NULL;creator:=NULL;supplier:=NULL;customer:=NULL;employee:=NULL;product:=NULL;
 SELECT name INTO shopname FROM public.shops WHERE id::text=v->>'shop_id';
 SELECT full_name INTO creator FROM public.profiles WHERE id::text=coalesce(v->>'created_by',v->>'actor',v->>'user_id',v->>'salesman_id');
 SELECT name INTO supplier FROM public.purchaser_companies WHERE id::text=v->>'company_id';
 SELECT name INTO employee FROM public.employees WHERE id::text=v->>'employee_id';
 IF _source LIKE 'salesman_%' THEN SELECT name INTO customer FROM public.parties WHERE id::text=v->>'customer_id';
 ELSE SELECT name INTO customer FROM public.pos_customers WHERE id::text=v->>'customer_id'; END IF;
 SELECT name INTO product FROM public.shop_products WHERE id::text=v->>'product_id';
 result:=result || jsonb_build_object(v->>s.key_column,v || jsonb_build_object('erp_shop_name',shopname,'erp_created_by_name',creator,'erp_supplier_name',coalesce(supplier,v->>'supplier_name'),'erp_customer_name',coalesce(customer,v->>'customer_name'),'erp_employee_name',employee,'erp_product_name',product));
 END LOOP;
 RETURN result;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_report_job_wakeup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.source_table='shops' AND NEW.record_id='shop-daily-report' AND NEW.status IN ('pending','failed','successful') AND EXISTS(SELECT 1 FROM public.gs_sync_targets WHERE user_id=NEW.user_id AND report_only) THEN
 BEGIN PERFORM public.gs_dispatch_shop_report(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Shop report wakeup could not be dispatched; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_seed_next_page(_user uuid, _lease uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.gs_sync_targets; s public.gs_sync_sources; a jsonb; v jsonb; last_id text; n integer:=0; iterations integer:=0;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets WHERE user_id=_user AND lease_id=_lease AND lease_until>now() FOR UPDATE;
 IF t.user_id IS NULL OR NOT t.initial_requested THEN RAISE EXCEPTION 'Invalid sync lease'; END IF;
 LOOP
 SELECT * INTO s FROM public.gs_sync_sources ORDER BY table_name OFFSET t.initial_source LIMIT 1;
 IF s.table_name IS NULL THEN UPDATE public.gs_sync_targets SET initial_requested=false,initial_completed=true,lease_id=NULL,lease_until=NULL WHERE user_id=_user; RETURN n; END IF;
 EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(q)),''[]''::jsonb) FROM (SELECT * FROM public.%I WHERE ($1 IS NULL OR %I::text>$1) ORDER BY %I::text LIMIT 200) q',s.table_name,s.key_column,s.key_column) INTO a USING t.initial_cursor;
 FOR v IN SELECT value FROM jsonb_array_elements(a) LOOP
 last_id:=v->>s.key_column;
 INSERT INTO public.gs_sync_jobs(user_id,source_table,record_id,transaction_number,operation) SELECT _user,s.table_name,last_id,coalesce(v->>'invoice_number',v->>'invoice_no',v->>'transfer_no',v->>'return_number',v->>'order_number'),'Initial' WHERE NOT EXISTS(SELECT 1 FROM public.gs_sync_jobs WHERE user_id=_user AND source_table=s.table_name AND record_id=last_id AND status IN ('pending','processing'));
 n:=n+1;
 END LOOP;
 IF jsonb_array_length(a)<200 THEN t.initial_source:=t.initial_source+1;t.initial_cursor:=NULL; ELSE t.initial_cursor:=last_id; END IF;
 UPDATE public.gs_sync_targets SET initial_source=t.initial_source,initial_cursor=t.initial_cursor WHERE user_id=_user;
 iterations:=iterations+1;
 EXIT WHEN n>0 OR iterations>=15;
 END LOOP;
 UPDATE public.gs_sync_targets SET lease_id=NULL,lease_until=NULL WHERE user_id=_user AND lease_id=_lease;
 RETURN n;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_shop_report_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object(
 'shops',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'is_deleted',is_deleted) ORDER BY name,id),'[]'::jsonb) FROM public.shops),
 'cashiers',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'shop_id',shop_id,'is_deleted',is_deleted) ORDER BY name,id),'[]'::jsonb) FROM public.cashiers),
 'entries',(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY txn_date,shop_id,cashier_id,id),'[]'::jsonb) FROM (SELECT id,shop_id,cashier_id,txn_date,entry_type,pos_sale,cash_sale,bank_sale,credit_sale,due_receivable,difference,purchase_amount,expense_amount,withdraw_amount FROM public.shop_entries WHERE NOT is_deleted) e),
 'deliveries',(SELECT coalesce(jsonb_agg(jsonb_build_object('shop_id',d.shop_id,'entry_date',to_char(d.entry_date,'YYYY-MM-DD'),'total_count',coalesce(d.total_count,0),'total_amount',coalesce(d.total_amount,0)) ORDER BY d.entry_date,d.shop_id,d.id),'[]'::jsonb) FROM public.shop_deliveries d));
$function$
;
CREATE OR REPLACE FUNCTION public.gs_stock_inventory_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'purchase_price',coalesce(purchase_price,0),'sale_price',coalesce(price,0),'stock',coalesce(stock,0),'stock_value',coalesce(stock,0)*coalesce(purchase_price,0)) ORDER BY name,id),'[]'::jsonb) FROM shop_products WHERE NOT coalesce(is_deleted,false);
$function$
;
CREATE OR REPLACE FUNCTION public.gs_stock_inventory_wakeup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.worksheet_name='Wholesale Stock Inventory' AND NEW.status IN ('pending','failed','successful') THEN
 BEGIN PERFORM gs_dispatch_stock_inventory(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Stock inventory wakeup failed; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_wholesale_job_wakeup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.worksheet_name='Wholesale Invoice Summary' AND NEW.status IN ('pending','failed','successful') THEN
 BEGIN PERFORM gs_dispatch_wholesale_summary(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Wholesale wakeup failed; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.gs_wholesale_summary_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object(
 'customers',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY name,id),'[]'::jsonb) FROM (SELECT c.id,c.name,c.created_at,c.opening_due,b.current_due AS erp_current_due,b.total_paid AS erp_total_paid,b.total_sales AS erp_total_sales FROM pos_customers c CROSS JOIN LATERAL pos_customer_balance(c.id)b WHERE NOT c.is_deleted)x),
 'invoices',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY created_at,id),'[]'::jsonb) FROM (SELECT s.id,s.invoice_number,s.customer_id,coalesce(c.name,nullif(s.customer_name,''),'Walk-in') customer_name,s.created_at,s.txn_date,s.subtotal,s.discount,s.tax,s.total,s.paid_amount,s.due_amount,s.payment_method,s.status,coalesce(p.full_name,'Unassigned') salesman_name FROM shop_sales s LEFT JOIN pos_customers c ON c.id=s.customer_id LEFT JOIN profiles p ON p.id=s.created_by WHERE NOT coalesce(s.is_deleted,false) AND coalesce(s.status,'')<>'cancelled')x),
 'payments',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY created_at,id),'[]'::jsonb) FROM (SELECT pp.id,pp.customer_id,coalesce(c.name,'Unknown customer') customer_name,pp.created_at,pp.notes,pp.amount,pp.allocated_amount,pp.method,pp.txn_date,pp.sale_id,pp.wh_expense_id,pp.kind FROM pos_payments pp LEFT JOIN pos_customers c ON c.id=pp.customer_id WHERE pp.kind<>'sale_partial' AND (pp.kind<>'payment_in' OR pp.sale_id IS NULL OR NOT EXISTS(SELECT 1 FROM shop_sales s WHERE s.id=pp.sale_id AND coalesce(s.is_deleted,false))))x),
 'allocations',(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.created_at,a.id),'[]'::jsonb) FROM pos_payment_allocations a JOIN pos_customers c ON c.id=a.customer_id WHERE NOT c.is_deleted));
$function$
;
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  user_count INT;
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)), NEW.email);
  SELECT count(*) INTO user_count FROM auth.users;
  IF user_count = 1 THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin');
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'staff');
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$function$
;
CREATE OR REPLACE FUNCTION public.has_sales_delivery_role(_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _user IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role::text = 'sales_delivery')
    AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role::text IN ('admin','super_admin'));
$function$
;
CREATE OR REPLACE FUNCTION public.inspect_module_deletion_scope(_tables text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE allowed text[] := ARRAY['shops','cashiers','shop_sales','shop_purchases','shop_orders','wholesale_expenses','pos_payments','pt_entries','pt_daily_ledgers','pt_ledger_closings','pt_entry_attachments','employees','employee_entries','employee_expenses','employee_wallets','company_transactions','company_opening_balances','vault_documents','vault_transactions','vault_document_versions','price_compare_products','price_compare_records']; t text; n bigint; r record; join_sql text; links bigint; records jsonb := '[]'; deps jsonb := '[]'; triggers jsonb; schema_items jsonb;
BEGIN
IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')) THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
IF coalesce(array_length(_tables,1),0)=0 OR NOT (_tables <@ allowed) OR (SELECT count(*) FROM unnest(_tables)) <> (SELECT count(DISTINCT x) FROM unnest(_tables) x) THEN RAISE EXCEPTION 'Invalid module scope'; END IF;
FOREACH t IN ARRAY _tables LOOP
EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
records := records || jsonb_build_array(jsonb_build_object('source',t,'count',n));
END LOOP;
FOR r IN SELECT c.*, child.relname child_name, child_ns.nspname child_schema, parent.relname parent_name FROM pg_constraint c JOIN pg_class child ON child.oid=c.conrelid JOIN pg_namespace child_ns ON child_ns.oid=child.relnamespace JOIN pg_class parent ON parent.oid=c.confrelid JOIN pg_namespace parent_ns ON parent_ns.oid=parent.relnamespace WHERE c.contype='f' AND parent_ns.nspname='public' AND parent.relname=ANY(_tables) LOOP
SELECT string_agg(format('ch.%I = pa.%I',ca.attname,pa.attname),' AND ' ORDER BY ck.ordinality) INTO join_sql FROM unnest(r.conkey) WITH ORDINALITY ck(attnum,ordinality) JOIN unnest(r.confkey) WITH ORDINALITY pk(attnum,ordinality) ON ck.ordinality=pk.ordinality JOIN pg_attribute ca ON ca.attrelid=r.conrelid AND ca.attnum=ck.attnum JOIN pg_attribute pa ON pa.attrelid=r.confrelid AND pa.attnum=pk.attnum;
EXECUTE format('SELECT count(*) FROM %I.%I ch JOIN public.%I pa ON %s',r.child_schema,r.child_name,r.parent_name,join_sql) INTO links;
deps := deps || jsonb_build_array(jsonb_build_object('constraint',r.conname,'child',r.child_name,'childSchema',r.child_schema,'parent',r.parent_name,'definition',pg_get_constraintdef(r.oid),'referencingRows',links,'outsideScope',r.child_schema<>'public' OR NOT(r.child_name=ANY(_tables))));
END LOOP;
SELECT coalesce(jsonb_agg(jsonb_build_object('table',cl.relname,'name',tr.tgname,'definition',pg_get_triggerdef(tr.oid)) ORDER BY cl.relname,tr.tgname),'[]') INTO triggers FROM pg_trigger tr JOIN pg_class cl ON cl.oid=tr.tgrelid JOIN pg_namespace ns ON ns.oid=cl.relnamespace WHERE ns.nspname='public' AND cl.relname=ANY(_tables) AND NOT tr.tgisinternal;
SELECT coalesce(jsonb_agg(jsonb_build_object('table',cl.relname,'name',c.conname,'definition',pg_get_constraintdef(c.oid)) ORDER BY cl.relname,c.conname),'[]') INTO schema_items FROM pg_constraint c JOIN pg_class cl ON cl.oid=c.conrelid JOIN pg_namespace ns ON ns.oid=cl.relnamespace WHERE ns.nspname='public' AND cl.relname=ANY(_tables);
RETURN jsonb_build_object('records',records,'dependencies',deps,'triggers',triggers,'schemaFingerprint',md5(schema_items::text || triggers::text || (SELECT coalesce(jsonb_agg(d - 'referencingRows' ORDER BY d->>'constraint'),'[]')::text FROM jsonb_array_elements(deps) d)),'checkedAt',clock_timestamp());
END $function$
;
CREATE OR REPLACE FUNCTION public.invoice_next_numbers()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'inv', (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM public.zatca_inv_no_seq),
    'cn',  (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM public.zatca_cn_no_seq),
    'dn',  (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM public.zatca_dn_no_seq))
$function$
;
CREATE OR REPLACE FUNCTION public.invoice_settings_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o jsonb := to_jsonb(OLD) - 'updated_at' - 'updated_by'; n jsonb := to_jsonb(NEW) - 'updated_at' - 'updated_by'; k text; s text[] := '{}'; lbl text;
BEGIN
  IF o = n THEN RETURN NEW; END IF;
  FOR k IN SELECT key FROM jsonb_each(n) LOOP
    IF o->k IS DISTINCT FROM n->k THEN
      lbl := CASE
        WHEN TG_TABLE_NAME = 'zatca_seller_profile' THEN 'Business Information Updated'
        WHEN k = 'default_format' THEN 'Default Invoice Changed: ' || CASE o->>k WHEN 'a4' THEN 'A4' ELSE '88mm by AM' END || ' → ' || CASE n->>k WHEN 'a4' THEN 'A4' ELSE '88mm by AM' END
        WHEN k = 'show_old_balance' THEN 'Old Balance Display ' || CASE WHEN (n->>k)::boolean THEN 'Enabled' ELSE 'Disabled' END
        WHEN k IN ('show_total_outstanding','old_balance_label','outstanding_label') THEN 'Customer Balance Settings Updated'
        WHEN k = 'a4_columns' THEN 'A4 Column Settings Updated'
        WHEN k = 'am80_fields' THEN '88mm by AM Field Settings Updated'
        WHEN k LIKE 'footer%' OR k = 'show_footer' THEN 'Footer Updated'
        WHEN k IN ('inv_prefix','cn_prefix','dn_prefix','number_digits','year_in_number') THEN 'Invoice Numbering Updated'
        WHEN k IN ('payment_terms_days','payment_instructions','bank_name','bank_account_name','iban','default_note','default_terms') THEN 'Payments & Terms Updated'
        WHEN k = 'a4' THEN 'A4 Design Updated'
        WHEN TG_TABLE_NAME = 'zatca_egs' THEN 'ZATCA Connection Changed'
        ELSE 'Invoice Settings Updated' END;
      IF NOT lbl = ANY(s) THEN s := s || lbl; END IF;
    END IF;
  END LOOP;
  INSERT INTO public.zatca_events(invoice_id, event, status, detail, created_by)
  VALUES (NULL, 'settings_changed', TG_TABLE_NAME, jsonb_build_object('summary', to_jsonb(s), 'old', o, 'new', n), auth.uid());
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.is_month_closed(_d date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.monthly_closings
    WHERE status = 'closed'
      AND month = date_trunc('month', _d)::date
  );
$function$
;
CREATE OR REPLACE FUNCTION public.is_public_shop_order_backorder(_items jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item jsonb;
  product_id_text text;
  product_id_value uuid;
  qty_value numeric;
  product_stock numeric;
  has_backorder boolean := false;
BEGIN
  IF jsonb_typeof(_items) <> 'array' THEN
    RETURN false;
  END IF;

  FOR item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    product_id_text := coalesce(item->>'id', item->>'product_id', '');
    IF product_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RETURN false;
    END IF;

    product_id_value := product_id_text::uuid;
    qty_value := coalesce(NULLIF(item->>'qty', '')::numeric, 0);

    SELECT coalesce(p.stock, 0)
      INTO product_stock
    FROM public.shop_products p
    WHERE p.id = product_id_value
      AND coalesce(p.is_visible, false) = true
      AND coalesce(p.is_deleted, false) = false;

    IF NOT FOUND THEN
      RETURN false;
    END IF;

    IF qty_value > greatest(product_stock, 0) THEN
      has_backorder := true;
    END IF;
  END LOOP;

  RETURN has_backorder;
EXCEPTION
  WHEN others THEN
    RETURN false;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.is_soft_deletable_table(_table_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _table_name = ANY (ARRAY[
    'transactions','shop_entries','warehouse_ledger','warehouse_items',
    'categories','sub_categories','parties','cashiers','shops',
    'employees','employee_entries','employee_expenses',
    'shop_sales','shop_purchases','shop_orders','shop_products','pos_customers',
    'vault_documents','vault_transactions'
  ]);
$function$
;
CREATE OR REPLACE FUNCTION public.is_valid_public_shop_order(_customer_name text, _customer_mobile text, _customer_address text, _items jsonb, _total numeric, _status shop_order_status, _notes text, _admin_notes text, _is_deleted boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item jsonb;
  product_id_text text;
  product_id_value uuid;
  qty_text text;
  price_text text;
  qty_value numeric;
  price_value numeric;
  product_stock numeric;
  expected_total numeric := 0;
  settings jsonb := '{}'::jsonb;
  show_out_of_stock boolean := false;
  allow_backorder boolean := false;
  backorder_unlimited boolean := false;
  backorder_max_qty numeric := 0;
  has_backorder boolean := false;
BEGIN
  SELECT coalesce(ws.settings, '{}'::jsonb)
    INTO settings
  FROM public.website_settings ws
  WHERE ws.id = 1;

  show_out_of_stock := coalesce((settings->>'showOutOfStock')::boolean, true);
  allow_backorder := coalesce((settings->>'allowBackorder')::boolean, false);
  backorder_unlimited := coalesce((settings->>'backorderUnlimited')::boolean, false);
  backorder_max_qty := greatest(1, coalesce(nullif(settings->>'backorderMaxQty', '')::numeric, 5));

  IF length(trim(coalesce(_customer_name, ''))) NOT BETWEEN 1 AND 100 THEN
    RETURN false;
  END IF;

  IF length(trim(coalesce(_customer_mobile, ''))) NOT BETWEEN 4 AND 20 THEN
    RETURN false;
  END IF;

  IF trim(coalesce(_customer_mobile, '')) !~ '^[0-9+() -]{4,20}$' THEN
    RETURN false;
  END IF;

  IF length(coalesce(_customer_address, '')) > 500 THEN
    RETURN false;
  END IF;

  IF length(coalesce(_notes, '')) > 1000 THEN
    RETURN false;
  END IF;

  IF coalesce(length(trim(coalesce(_admin_notes, ''))), 0) > 0 THEN
    RETURN false;
  END IF;

  IF _status::text NOT IN ('pending', 'backorder') THEN
    RETURN false;
  END IF;

  IF coalesce(_is_deleted, false) <> false THEN
    RETURN false;
  END IF;

  IF coalesce(_total, 0) <= 0 THEN
    RETURN false;
  END IF;

  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) NOT BETWEEN 1 AND 100 THEN
    RETURN false;
  END IF;

  FOR item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    IF jsonb_typeof(item) <> 'object' THEN
      RETURN false;
    END IF;

    product_id_text := coalesce(item->>'id', item->>'product_id', '');
    IF product_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RETURN false;
    END IF;
    product_id_value := product_id_text::uuid;

    IF length(trim(coalesce(item->>'name', ''))) NOT BETWEEN 1 AND 250 THEN
      RETURN false;
    END IF;

    qty_text := coalesce(item->>'qty', '');
    price_text := coalesce(item->>'price', '');

    IF qty_text !~ '^\d+(\.\d{1,3})?$' OR price_text !~ '^\d+(\.\d{1,2})?$' THEN
      RETURN false;
    END IF;

    qty_value := qty_text::numeric;
    price_value := price_text::numeric;

    IF qty_value <= 0 OR qty_value > 10000 OR price_value < 0 THEN
      RETURN false;
    END IF;

    SELECT coalesce(p.stock, 0)
      INTO product_stock
    FROM public.shop_products p
    WHERE p.id = product_id_value
      AND coalesce(p.is_visible, false) = true
      AND coalesce(p.is_deleted, false) = false;

    IF NOT FOUND THEN
      RETURN false;
    END IF;

    IF qty_value > greatest(product_stock, 0) THEN
      has_backorder := true;
      IF NOT (show_out_of_stock AND allow_backorder) THEN
        RETURN false;
      END IF;
      IF NOT backorder_unlimited AND qty_value > backorder_max_qty THEN
        RETURN false;
      END IF;
    END IF;

    expected_total := expected_total + (qty_value * price_value);
  END LOOP;

  IF has_backorder AND _status::text <> 'backorder' THEN
    RETURN false;
  END IF;

  IF NOT has_backorder AND _status::text <> 'pending' THEN
    RETURN false;
  END IF;

  IF abs(expected_total - _total) > 0.05 THEN
    RETURN false;
  END IF;

  RETURN true;
EXCEPTION
  WHEN others THEN
    RETURN false;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.log_entity_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_changes jsonb := '{}'::jsonb;
  v_action text := 'update';
  k text;
  v_old jsonb;
  v_new jsonb;
  v_user uuid := auth.uid();
BEGIN
  v_old := to_jsonb(OLD);
  v_new := to_jsonb(NEW);

  IF (v_old ? 'is_deleted') AND (v_new ? 'is_deleted')
     AND (v_old->>'is_deleted') IS DISTINCT FROM (v_new->>'is_deleted') THEN
    v_action := CASE WHEN (v_new->>'is_deleted')::boolean THEN 'soft_delete' ELSE 'restore' END;
  END IF;

  FOR k IN SELECT jsonb_object_keys(v_new) LOOP
    IF k IN ('updated_at','created_at','deleted_at','deleted_by') THEN
      CONTINUE;
    END IF;
    IF (v_old->k) IS DISTINCT FROM (v_new->k) THEN
      v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('from', v_old->k, 'to', v_new->k));
    END IF;
  END LOOP;

  IF v_changes = '{}'::jsonb AND v_action = 'update' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.entity_history (entity_type, entity_id, action, changes, changed_by)
  VALUES (TG_TABLE_NAME, NEW.id, v_action, v_changes, v_user);
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.log_entity_creation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_new jsonb := to_jsonb(NEW);
  v_snapshot jsonb := '{}'::jsonb;
  v_fields text[] := ARRAY[
    'amount','type','entry_type','category','subcategory','txn_date','payment_method',
    'cashier','cashier_id','shop_id','name','phone','address','party_name','party_type',
    'party_id','cash_sale','pos_sale','bank_sale','credit_sale','difference',
    'purchase_amount','withdraw_amount','expense_amount','payment_status','paid_amount',
    'remaining_due','product_name','quantity','purchase_price','status','notes',
    'employee_id','customer_id','invoice_number','total','kind','method','month','sku','barcode',
    'source','sale_id','supplier_name','customer_name','discount','tax'
  ];
  k text;
BEGIN
  -- Skip trigger-derived rows so we don't double-log a single user action
  IF TG_TABLE_NAME = 'transactions' AND (v_new->>'source') IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'pos_payments' AND (v_new->>'sale_id') IS NOT NULL THEN
    RETURN NEW;
  END IF;

  FOREACH k IN ARRAY v_fields LOOP
    IF v_new ? k AND (v_new->k) IS NOT NULL AND (v_new->>k) <> '' THEN
      v_snapshot := v_snapshot || jsonb_build_object(k, jsonb_build_object('from', null, 'to', v_new->k));
    END IF;
  END LOOP;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES (TG_TABLE_NAME, NEW.id, 'create', v_snapshot, v_user);
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.log_wh_expense()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE after_due numeric; cname text;
BEGIN
  IF NEW.customer_id IS NOT NULL THEN
    -- Exclude this expense's own adjustment so the result is independent of trigger order.
    after_due := public.wh_customer_due(NEW.customer_id, NEW.id) - CASE WHEN NEW.is_deleted THEN 0 ELSE NEW.amount END;
    SELECT name INTO cname FROM pos_customers WHERE id = NEW.customer_id;
  END IF;
  INSERT INTO public.entity_history (entity_type, entity_id, action, changes, changed_by)
  VALUES ('wholesale_expenses', NEW.id,
    CASE WHEN TG_OP = 'INSERT' THEN 'created'
         WHEN NEW.is_deleted AND NOT OLD.is_deleted THEN 'deleted'
         WHEN OLD.is_deleted AND NOT NEW.is_deleted THEN 'restored'
         ELSE 'updated' END,
    jsonb_strip_nulls(jsonb_build_object(
      'expense_ref', 'WEXP-' || upper(left(NEW.id::text, 8)),
      'amount', NEW.amount, 'category', NEW.category, 'expense_date', NEW.expense_date,
      'paid_from', NEW.paid_from, 'bank_account', NEW.bank_account, 'reference_no', NEW.reference_no,
      'customer_id', NEW.customer_id, 'customer_name', cname,
      'customer_due_before', CASE WHEN NEW.customer_id IS NOT NULL THEN public.wh_customer_due(NEW.customer_id, NEW.id) END,
      'adjustment_amount', CASE WHEN NEW.customer_id IS NOT NULL THEN NEW.amount END,
      'customer_due_after', after_due,
      'before', CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('amount', OLD.amount, 'category', OLD.category,
                  'expense_date', OLD.expense_date, 'paid_from', OLD.paid_from, 'customer_id', OLD.customer_id) END)),
    auth.uid());
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.my_access_basics()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'roles',        coalesce((select jsonb_agg(role::text) from public.user_roles where user_id = (select auth.uid())), '[]'::jsonb),
    'grants',       coalesce((select jsonb_agg(page_key) from public.user_page_access where user_id = (select auth.uid())), '[]'::jsonb),
    'shop_ids',     coalesce((select jsonb_agg(shop_id) from public.user_shop_access where user_id = (select auth.uid())), '[]'::jsonb),
    'landing_page', (select landing_page from public.profiles where id = (select auth.uid()))
  );
$function$
;
CREATE OR REPLACE FUNCTION public.payroll_delete_month_unpaid(_month date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n int;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  DELETE FROM payslips WHERE month = date_trunc('month', _month)::date AND status = 'pending';
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $function$
;
CREATE OR REPLACE FUNCTION public.payroll_generate(_month date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m date := date_trunc('month', _month)::date; n int := 0; e record; p public.payslips; adv numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  FOR e IN SELECT * FROM employees WHERE NOT is_deleted AND coalesce(status,'active') = 'active' AND coalesce(monthly_salary,0) > 0
           AND NOT EXISTS (SELECT 1 FROM payslips s WHERE s.employee_id = employees.id AND s.month = m) LOOP
    SELECT coalesce(sum(amount),0) INTO adv FROM employee_entries
      WHERE employee_id = e.id AND NOT is_deleted AND entry_type = 'given' AND txn_date >= m AND txn_date < (m + interval '1 month');
    p := NULL;
    p.employee_id := e.id; p.employee_name := e.name; p.iqama := e.iqama; p.shop_id := e.shop_id; p.shop_name := e.shop_name;
    p.month := m; p.basic := e.monthly_salary; p.absent_days := 0; p.overtime_hours := 0; p.overtime_amount := 0; p.bonus := 0;
    p.advance_deduction := adv; p.penalty := 0;
    p := public._payslip_calc(p);
    INSERT INTO payslips (employee_id, employee_name, iqama, shop_id, shop_name, month, basic, absent_days, absence_deduction, overtime_hours, overtime_amount, bonus, advance_deduction, penalty, net, created_by)
    VALUES (p.employee_id, p.employee_name, p.iqama, p.shop_id, p.shop_name, p.month, p.basic, 0, p.absence_deduction, 0, 0, 0, p.advance_deduction, 0, p.net, auth.uid());
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$
;
CREATE OR REPLACE FUNCTION public.payroll_mark_paid(_ids uuid[], _method text DEFAULT 'cash'::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p public.payslips; n int := 0; eid uuid; bal numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  FOR p IN SELECT * FROM payslips WHERE id = ANY(_ids) AND status = 'pending' FOR UPDATE LOOP
    eid := NULL;
    IF p.advance_deduction > 0 THEN
      INSERT INTO employee_entries (employee_id, entry_type, amount, txn_date, notes, created_by, kind)
      VALUES (p.employee_id, 'received', p.advance_deduction, (timezone('Asia/Riyadh', now()))::date, 'Salary deduction ' || to_char(p.month,'Mon YYYY'), auth.uid(), 'cash')
      RETURNING id INTO eid;
    END IF;
    SELECT coalesce(sum(case when entry_type = 'given' then amount else -amount end),0) INTO bal
      FROM employee_entries WHERE employee_id = p.employee_id AND NOT is_deleted;
    UPDATE payslips SET status='paid', paid_at=now(), paid_by=auth.uid(), pay_method=coalesce(_method,'cash'), wallet_entry_id=eid, advance_due_after=bal WHERE id = p.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$
;
CREATE OR REPLACE FUNCTION public.payroll_undo_paid(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p public.payslips;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  SELECT * INTO p FROM payslips WHERE id = _id AND status = 'paid' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not paid'; END IF;
  IF p.wallet_entry_id IS NOT NULL THEN UPDATE employee_entries SET is_deleted = true, deleted_at = now(), deleted_by = auth.uid() WHERE id = p.wallet_entry_id; END IF;
  UPDATE payslips SET status='pending', paid_at=NULL, paid_by=NULL, pay_method=NULL, wallet_entry_id=NULL, advance_due_after=NULL WHERE id = _id;
END $function$
;
CREATE OR REPLACE FUNCTION public.payroll_update(_id uuid, _absent numeric, _ot_hours numeric, _ot_amount numeric, _bonus numeric, _advance numeric, _penalty numeric, _notes text)
 RETURNS payslips
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p public.payslips;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  SELECT * INTO p FROM payslips WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payslip not found'; END IF;
  IF p.status = 'paid' THEN RAISE EXCEPTION 'Already paid. Undo payment first.'; END IF;
  p.absent_days := coalesce(_absent,0); p.overtime_hours := coalesce(_ot_hours,0); p.overtime_amount := coalesce(_ot_amount,0);
  p.bonus := coalesce(_bonus,0); p.advance_deduction := coalesce(_advance,0); p.penalty := coalesce(_penalty,0); p.notes := _notes;
  p := public._payslip_calc(p);
  UPDATE payslips SET absent_days=p.absent_days, absence_deduction=p.absence_deduction, overtime_hours=p.overtime_hours, overtime_amount=p.overtime_amount,
    bonus=p.bonus, advance_deduction=p.advance_deduction, penalty=p.penalty, net=p.net, notes=p.notes WHERE id=_id RETURNING * INTO p;
  RETURN p;
END $function$
;
CREATE OR REPLACE FUNCTION public.pc_can_access(_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN public.rba_controlled(_user) THEN public.rba_has(_user, 'price_compare.view')
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role <> 'viewer') END;
$function$
;
CREATE OR REPLACE FUNCTION public.pc_products_creator_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.user_id := COALESCE(auth.uid(), NEW.user_id);
    NEW.created_at := now();
    SELECT COALESCE(NULLIF(full_name,''), email) INTO NEW.created_by_name FROM public.profiles WHERE id = NEW.user_id;
    SELECT string_agg(role::text, ', ' ORDER BY role::text) INTO NEW.created_by_role FROM public.user_roles WHERE user_id = NEW.user_id;
  ELSE
    NEW.user_id := OLD.user_id;
    NEW.created_at := OLD.created_at;
    NEW.created_by_name := OLD.created_by_name;
    NEW.created_by_role := OLD.created_by_role;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pos_allocate_advance(_payment uuid, _sale uuid, _amount numeric, _request uuid, _note text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p pos_payments; s shop_sales; old pos_payment_allocations; available numeric;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to allocate a customer advance.' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM pos_payments WHERE id=_payment FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Receipt not found'; END IF;
 SELECT * INTO s FROM shop_sales WHERE id=_sale FOR UPDATE;
 IF NOT FOUND OR NOT pos_allocation_authorized(p,s) THEN RAISE EXCEPTION 'Permission denied for this invoice or receipt.' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM pos_payment_allocations WHERE id=_request;
 IF FOUND THEN
  IF old.payment_id<>_payment OR old.sale_id<>_sale OR old.amount<>_amount OR old.created_by<>auth.uid() OR old.reversed_at IS NOT NULL THEN RAISE EXCEPTION 'Allocation request already used'; END IF;
  RETURN old.id;
 END IF;
 IF _amount IS NULL OR _amount<=0 OR _amount<>round(_amount,2) OR nullif(btrim(_note),'') IS NULL THEN RAISE EXCEPTION 'Enter a positive amount with at most two decimals and an allocation reason.'; END IF;
 IF p.kind<>'payment_in' OR p.method NOT IN ('cash','bank','pos','card','other') OR p.wh_expense_id IS NOT NULL OR p.sale_id IS NOT NULL THEN RAISE EXCEPTION 'Only an unlinked customer payment receipt can be allocated; non-cash adjustments cannot be used as advances.'; END IF;
 IF s.customer_id IS DISTINCT FROM p.customer_id OR coalesce(s.is_deleted,false) OR s.status='cancelled' OR NOT EXISTS(SELECT 1 FROM pos_customers WHERE id=p.customer_id AND NOT is_deleted) THEN RAISE EXCEPTION 'Select an active invoice for the same customer.'; END IF;
 SELECT p.amount-coalesce(sum(amount),0) INTO available FROM pos_payment_allocations WHERE payment_id=p.id AND reversed_at IS NULL;
 IF _amount>available OR _amount>coalesce(s.due_amount,0) OR _amount>greatest(0,s.total-s.paid_amount) THEN RAISE EXCEPTION 'Allocation exceeds the available advance or invoice due.' USING ERRCODE='23514'; END IF;
 INSERT INTO pos_payment_allocations(id,payment_id,sale_id,customer_id,amount,receipt_amount,receipt_date,created_by,note) VALUES(_request,p.id,s.id,p.customer_id,_amount,p.amount,p.txn_date,auth.uid(),btrim(_note));
 UPDATE shop_sales SET paid_amount=coalesce(paid_amount,0)+_amount,due_amount=greatest(0,total-coalesce(paid_amount,0)-_amount),updated_at=now() WHERE id=s.id;
 UPDATE pos_payments SET allocated_amount=coalesce(allocated_amount,0)+_amount WHERE id=p.id;
 RETURN _request;
END $function$
;
CREATE OR REPLACE FUNCTION public.pos_allocation_authorized(_payment pos_payments, _sale shop_sales)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT auth.uid() IS NOT NULL AND (CASE WHEN public.rba_controlled(auth.uid()) THEN public.rba_has(auth.uid(),'wholesale.payment.edit') AND public.rba_has(auth.uid(),'wholesale.sale.edit') AND public.rba_read_ok('wholesale.payment',_payment.created_by) AND public.rba_read_ok('wholesale.sale',_sale.created_by) ELSE public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager') END);
$function$
;
CREATE OR REPLACE FUNCTION public.pos_allocation_payment_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE allocated numeric;
BEGIN
 IF TG_OP='INSERT' THEN NEW.allocated_amount:=0; RETURN NEW; END IF;
 SELECT coalesce(sum(amount),0) INTO allocated FROM pos_payment_allocations WHERE payment_id=OLD.id AND reversed_at IS NULL;
 IF TG_OP='DELETE' THEN
  IF allocated>0 THEN RAISE EXCEPTION 'Reverse advance allocations before deleting this receipt.' USING ERRCODE='23514'; END IF;
  RETURN OLD;
 END IF;
 IF allocated>0 AND (NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.sale_id IS DISTINCT FROM OLD.sale_id OR NEW.method IS DISTINCT FROM OLD.method OR NEW.wh_expense_id IS DISTINCT FROM OLD.wh_expense_id) THEN RAISE EXCEPTION 'Reverse advance allocations before changing the receipt customer or type.' USING ERRCODE='23514'; END IF;
 IF coalesce(NEW.amount,0)<allocated THEN RAISE EXCEPTION 'Receipt amount cannot be less than its allocated amount.' USING ERRCODE='23514'; END IF;
 NEW.allocated_amount:=allocated; RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pos_allocation_sale_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE allocated numeric;
BEGIN
 SELECT coalesce(sum(amount),0) INTO allocated FROM pos_payment_allocations WHERE sale_id=OLD.id AND reversed_at IS NULL;
 IF allocated>0 THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Reverse advance allocations before deleting this invoice.' USING ERRCODE='23514'; END IF;
  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id OR coalesce(NEW.is_deleted,false) OR NEW.status='cancelled' THEN RAISE EXCEPTION 'Reverse advance allocations before deleting, cancelling or moving this invoice.' USING ERRCODE='23514'; END IF;
  IF coalesce(NEW.paid_amount,0)<allocated OR coalesce(NEW.total,0)<coalesce(NEW.paid_amount,0) THEN RAISE EXCEPTION 'Invoice payment must cover its advance allocations and cannot exceed invoice total.' USING ERRCODE='23514'; END IF;
  NEW.due_amount:=greatest(0,NEW.total-NEW.paid_amount);
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pos_customer_balance(_customer_id uuid)
 RETURNS TABLE(opening numeric, total_sales numeric, total_paid numeric, current_due numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 WITH c AS (SELECT coalesce(opening_due,0) opening FROM pos_customers WHERE id=_customer_id),
 s AS (SELECT coalesce(sum(total),0) total_sales,coalesce(sum(paid_amount),0) sales_paid,coalesce(sum(due_amount),0) sales_due FROM shop_sales WHERE customer_id=_customer_id AND NOT coalesce(is_deleted,false) AND coalesce(status,'')<>'cancelled'),
 p AS (SELECT coalesce(sum(amount-allocated_amount),0) payments_in FROM pos_payments pp WHERE customer_id=_customer_id AND kind='payment_in' AND (sale_id IS NULL OR NOT EXISTS(SELECT 1 FROM shop_sales ss WHERE ss.id=pp.sale_id AND coalesce(ss.is_deleted,false))))
 SELECT c.opening,s.total_sales,s.sales_paid+p.payments_in,c.opening+s.sales_due-p.payments_in FROM c,s,p;
$function$
;
CREATE OR REPLACE FUNCTION public.pos_log_sale_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.customer_id IS NOT NULL
     AND COALESCE(NEW.paid_amount,0) > 0
     AND COALESCE(NEW.status,'completed') <> 'cancelled'
     AND COALESCE(NEW.is_deleted,false) = false THEN
    INSERT INTO public.pos_payments
      (customer_id, amount, method, txn_date, sale_id, kind, notes, created_by)
    VALUES
      (NEW.customer_id, NEW.paid_amount,
       COALESCE(NEW.payment_method,'cash'),
       NEW.txn_date, NEW.id, 'sale_partial',
       'Auto: payment received with sale #' || NEW.invoice_number,
       NEW.created_by);
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.pos_reverse_advance(_allocation uuid, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a pos_payment_allocations; p pos_payments; s shop_sales;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to reverse an allocation.' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM pos_payment_allocations WHERE id=_allocation;
 IF NOT FOUND THEN RAISE EXCEPTION 'Allocation not found'; END IF;
 SELECT * INTO p FROM pos_payments WHERE id=a.payment_id FOR UPDATE;
 SELECT * INTO s FROM shop_sales WHERE id=a.sale_id FOR UPDATE;
 IF p.id IS NULL OR s.id IS NULL OR NOT pos_allocation_authorized(p,s) THEN RAISE EXCEPTION 'Permission denied for this invoice or receipt.' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM pos_payment_allocations WHERE id=_allocation FOR UPDATE;
 IF a.reversed_at IS NOT NULL THEN RETURN; END IF;
 IF nullif(btrim(_note),'') IS NULL THEN RAISE EXCEPTION 'Enter a reversal reason'; END IF;
 IF s.paid_amount<a.amount THEN RAISE EXCEPTION 'Invoice paid amount is inconsistent with allocation history'; END IF;
 UPDATE pos_payment_allocations SET reversed_at=now(),reversed_by=auth.uid(),reversal_note=btrim(_note) WHERE id=a.id;
 UPDATE shop_sales SET paid_amount=paid_amount-a.amount,due_amount=greatest(0,total-paid_amount+a.amount),updated_at=now() WHERE id=s.id;
 UPDATE pos_payments SET allocated_amount=allocated_amount-a.amount WHERE id=p.id;
END $function$
;
CREATE OR REPLACE FUNCTION public.prevent_customer_history_soft_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(OLD.is_deleted, false) = false
     AND COALESCE(NEW.is_deleted, false) = true THEN
    IF EXISTS (SELECT 1 FROM public.shop_sales s WHERE s.customer_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.pos_payments p WHERE p.customer_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.sales_returns r WHERE r.customer_id = OLD.id) THEN
      RAISE EXCEPTION 'Cannot delete customer with existing ledger history';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.price_compare_company_names()
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select distinct trim(name) from purchaser_companies
  where auth.uid() is not null and coalesce(is_active, true) and coalesce(trim(name),'') <> ''
  order by 1;
$function$
;
CREATE OR REPLACE FUNCTION public.process_sales_return(_sale_id uuid, _items jsonb, _refund_type text DEFAULT 'due_reduction'::text, _notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sale record;
  v_return_id uuid;
  v_line jsonb;
  v_key text;
  v_sold_map jsonb := '{}'::jsonb;
  v_returned_map jsonb := '{}'::jsonb;
  v_orig_item jsonb;
  v_prev record;
  v_sold numeric;
  v_already numeric;
  v_reqqty numeric;
  v_line_value numeric;
  v_total_qty numeric := 0;
  v_return_value numeric := 0;
  v_refund_amt numeric := 0;
  v_due_reduce numeric := 0;
  v_total_sold_qty numeric := 0;
  v_total_returned_qty numeric := 0;
  v_new_status text;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_page_access
      WHERE user_id = auth.uid() AND page_key = 'sales-return'
    ) THEN
      RAISE EXCEPTION 'Not authorised to process returns';
    END IF;
  END IF;

  SELECT * INTO v_sale FROM public.shop_sales WHERE id = _sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  IF v_sale.is_deleted THEN RAISE EXCEPTION 'Sale is deleted'; END IF;

  FOR v_orig_item IN SELECT * FROM jsonb_array_elements(v_sale.items) LOOP
    v_key := COALESCE(v_orig_item->>'product_id', v_orig_item->>'name');
    v_sold_map := jsonb_set(
      v_sold_map, ARRAY[v_key],
      to_jsonb(COALESCE((v_sold_map->>v_key)::numeric, 0) + COALESCE((v_orig_item->>'qty')::numeric, 0))
    );
    v_total_sold_qty := v_total_sold_qty + COALESCE((v_orig_item->>'qty')::numeric, 0);
  END LOOP;

  FOR v_prev IN
    SELECT COALESCE(sri.product_id::text, sri.name) AS k, SUM(sri.qty) AS q
    FROM public.sales_return_items sri
    JOIN public.sales_returns sr ON sr.id = sri.return_id
    WHERE sr.sale_id = _sale_id
    GROUP BY 1
  LOOP
    v_returned_map := jsonb_set(v_returned_map, ARRAY[v_prev.k], to_jsonb(v_prev.q));
    v_total_returned_qty := v_total_returned_qty + v_prev.q;
  END LOOP;

  INSERT INTO public.sales_returns
    (sale_id, invoice_number, customer_id, customer_name, customer_mobile,
     total_qty, return_value, refund_type, refund_amount, notes, created_by)
  VALUES
    (_sale_id, v_sale.invoice_number, v_sale.customer_id, v_sale.customer_name,
     v_sale.customer_mobile, 0, 0, _refund_type, 0, _notes, auth.uid())
  RETURNING id INTO v_return_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(_items) LOOP
    v_reqqty := COALESCE((v_line->>'qty')::numeric, 0);
    IF v_reqqty <= 0 THEN CONTINUE; END IF;
    v_key := COALESCE(v_line->>'product_id', v_line->>'name');
    v_sold := COALESCE((v_sold_map->>v_key)::numeric, 0);
    v_already := COALESCE((v_returned_map->>v_key)::numeric, 0);
    IF v_reqqty > (v_sold - v_already) THEN
      RAISE EXCEPTION 'Return qty for % exceeds remaining (max %)',
        COALESCE(v_line->>'name', v_key), (v_sold - v_already);
    END IF;

    v_line_value := v_reqqty * COALESCE((v_line->>'price')::numeric, 0);

    INSERT INTO public.sales_return_items
      (return_id, product_id, name, qty, price, line_value, reason)
    VALUES
      (v_return_id,
       NULLIF(v_line->>'product_id','')::uuid,
       v_line->>'name',
       v_reqqty,
       COALESCE((v_line->>'price')::numeric, 0),
       v_line_value,
       v_line->>'reason');

    IF (v_line->>'product_id') IS NOT NULL AND (v_line->>'product_id') <> '' THEN
      UPDATE public.shop_products
      SET stock = COALESCE(stock, 0) + v_reqqty,
          updated_at = now()
      WHERE id = (v_line->>'product_id')::uuid;
    END IF;

    v_total_qty := v_total_qty + v_reqqty;
    v_return_value := v_return_value + v_line_value;
    v_total_returned_qty := v_total_returned_qty + v_reqqty;
  END LOOP;

  v_due_reduce := LEAST(COALESCE(v_sale.due_amount, 0), v_return_value);
  v_refund_amt := v_return_value - v_due_reduce;

  UPDATE public.shop_sales
  SET due_amount = COALESCE(due_amount, 0) - v_due_reduce
  WHERE id = _sale_id;

  IF v_sale.customer_id IS NOT NULL AND v_return_value > 0 THEN
    INSERT INTO public.pos_payments (customer_id, amount, kind, method, notes, created_by)
    VALUES (
      v_sale.customer_id, v_return_value, 'payment_in',
      'return_credit',
      'Sales Return credit for INV#' || v_sale.invoice_number,
      auth.uid()
    );
  END IF;

  IF _refund_type = 'cash' AND v_refund_amt > 0 THEN
    INSERT INTO public.transactions (type, amount, payment_method, notes, created_by, txn_date)
    VALUES ('cash_out', v_refund_amt, 'cash',
            'Cash refund — Sales Return INV#' || v_sale.invoice_number,
            auth.uid(), now());
  END IF;

  IF v_total_returned_qty <= 0 THEN
    v_new_status := v_sale.status;
  ELSIF v_total_returned_qty >= v_total_sold_qty THEN
    v_new_status := 'fully_returned';
  ELSE
    v_new_status := 'partially_returned';
  END IF;

  UPDATE public.shop_sales SET status = v_new_status WHERE id = _sale_id;

  ALTER TABLE public.sales_returns DISABLE TRIGGER sr_no_update;
  UPDATE public.sales_returns
  SET total_qty = v_total_qty,
      return_value = v_return_value,
      refund_amount = v_refund_amt
  WHERE id = v_return_id;
  ALTER TABLE public.sales_returns ENABLE TRIGGER sr_no_update;

  RETURN v_return_id;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.process_sales_return(_sale_id uuid, _items jsonb, _refund_type text DEFAULT 'due_reduction'::text, _notes text DEFAULT NULL::text, _reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sale record;
  v_return_id uuid;
  v_line jsonb;
  v_key text;
  v_sold_map jsonb := '{}'::jsonb;
  v_returned_map jsonb := '{}'::jsonb;
  v_orig_item jsonb;
  v_prev record;
  v_sold numeric;
  v_already numeric;
  v_reqqty numeric;
  v_line_value numeric;
  v_total_qty numeric := 0;
  v_return_value numeric := 0;
  v_refund_amt numeric := 0;
  v_due_reduce numeric := 0;
  v_total_sold_qty numeric := 0;
  v_total_returned_qty numeric := 0;
  v_new_status text;
  v_today text := to_char(now(), 'YYYYMMDD');
  v_seq integer;
  v_return_number text;
  v_processed_name text;
  v_dominant_reason text;
  v_free_map jsonb := '{}'::jsonb;
  v_price_map jsonb := '{}'::jsonb;
  v_paid_units numeric;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_page_access
      WHERE user_id = auth.uid() AND page_key = 'sales-return'
    ) THEN
      RAISE EXCEPTION 'Not authorised to process returns';
    END IF;
  END IF;

  SELECT * INTO v_sale FROM public.shop_sales WHERE id = _sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  IF v_sale.is_deleted THEN RAISE EXCEPTION 'Sale is deleted'; END IF;

  FOR v_orig_item IN SELECT * FROM jsonb_array_elements(v_sale.items) LOOP
    v_key := COALESCE(v_orig_item->>'product_id', v_orig_item->>'name');
    v_sold_map := jsonb_set(
      v_sold_map, ARRAY[v_key],
      to_jsonb(COALESCE((v_sold_map->>v_key)::numeric, 0) + COALESCE((v_orig_item->>'qty')::numeric, 0))
    );
    v_total_sold_qty := v_total_sold_qty + COALESCE((v_orig_item->>'qty')::numeric, 0);
    v_free_map := jsonb_set(v_free_map, ARRAY[v_key],
      to_jsonb(COALESCE((v_free_map->>v_key)::numeric, 0) + COALESCE((v_orig_item->>'free_qty')::numeric, 0)));
    IF v_price_map->>v_key IS NULL THEN
      v_price_map := jsonb_set(v_price_map, ARRAY[v_key], to_jsonb(COALESCE((v_orig_item->>'price')::numeric, 0)));
    END IF;
  END LOOP;

  FOR v_prev IN
    SELECT COALESCE(sri.product_id::text, sri.name) AS k, SUM(sri.qty) AS q
    FROM public.sales_return_items sri
    JOIN public.sales_returns sr ON sr.id = sri.return_id
    WHERE sr.sale_id = _sale_id
    GROUP BY 1
  LOOP
    v_returned_map := jsonb_set(v_returned_map, ARRAY[v_prev.k], to_jsonb(v_prev.q));
    v_total_returned_qty := v_total_returned_qty + v_prev.q;
  END LOOP;

  PERFORM pg_advisory_xact_lock(hashtext('sales_returns_seq:' || v_today));
  SELECT COALESCE(MAX((regexp_replace(return_number, '^SR-\d{8}-', ''))::int), 0) + 1
    INTO v_seq
    FROM public.sales_returns
   WHERE return_number LIKE 'SR-' || v_today || '-%';
  v_return_number := 'SR-' || v_today || '-' || lpad(v_seq::text, 4, '0');

  SELECT COALESCE(full_name, email) INTO v_processed_name
    FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.sales_returns
    (sale_id, invoice_number, customer_id, customer_name, customer_mobile,
     total_qty, return_value, refund_type, refund_amount, notes, created_by,
     return_number, reason, processed_by_name)
  VALUES
    (_sale_id, v_sale.invoice_number, v_sale.customer_id, v_sale.customer_name,
     v_sale.customer_mobile, 0, 0, _refund_type, 0, _notes, auth.uid(),
     v_return_number, _reason, v_processed_name)
  RETURNING id INTO v_return_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(_items) LOOP
    v_reqqty := COALESCE((v_line->>'qty')::numeric, 0);
    IF v_reqqty <= 0 THEN CONTINUE; END IF;
    v_key := COALESCE(v_line->>'product_id', v_line->>'name');
    v_sold := COALESCE((v_sold_map->>v_key)::numeric, 0);
    v_already := COALESCE((v_returned_map->>v_key)::numeric, 0);
    IF v_reqqty > (v_sold - v_already) THEN
      RAISE EXCEPTION 'Return qty for % exceeds remaining (max %)',
        COALESCE(v_line->>'name', v_key), (v_sold - v_already);
    END IF;

    -- Returned units count against paid units first; free units carry no refund value.
    v_paid_units := LEAST(v_reqqty, GREATEST(0, (v_sold - COALESCE((v_free_map->>v_key)::numeric, 0)) - v_already));
    v_line_value := v_paid_units * COALESCE((v_price_map->>v_key)::numeric, (v_line->>'price')::numeric, 0);

    INSERT INTO public.sales_return_items
      (return_id, product_id, name, qty, price, line_value, reason)
    VALUES
      (v_return_id,
       NULLIF(v_line->>'product_id','')::uuid,
       v_line->>'name',
       v_reqqty,
       COALESCE((v_line->>'price')::numeric, 0),
       v_line_value,
       v_line->>'reason');

    IF (v_line->>'product_id') IS NOT NULL AND (v_line->>'product_id') <> '' THEN
      UPDATE public.shop_products
      SET stock = COALESCE(stock, 0) + v_reqqty,
          updated_at = now()
      WHERE id = (v_line->>'product_id')::uuid;
    END IF;

    v_total_qty := v_total_qty + v_reqqty;
    v_return_value := v_return_value + v_line_value;
    v_total_returned_qty := v_total_returned_qty + v_reqqty;
  END LOOP;

  IF _reason IS NULL OR length(trim(_reason)) = 0 THEN
    SELECT reason INTO v_dominant_reason
      FROM public.sales_return_items
     WHERE return_id = v_return_id AND reason IS NOT NULL AND length(trim(reason)) > 0
     GROUP BY reason
     ORDER BY SUM(qty) DESC
     LIMIT 1;
  ELSE
    v_dominant_reason := _reason;
  END IF;

  v_due_reduce := LEAST(COALESCE(v_sale.due_amount, 0), v_return_value);
  v_refund_amt := v_return_value - v_due_reduce;

  UPDATE public.shop_sales
  SET due_amount = COALESCE(due_amount, 0) - v_due_reduce
  WHERE id = _sale_id;

  IF v_sale.customer_id IS NOT NULL AND v_return_value > 0 THEN
    INSERT INTO public.pos_payments (customer_id, amount, kind, method, notes, created_by)
    VALUES (
      v_sale.customer_id, v_return_value, 'payment_in',
      'return_credit',
      'Sales Return credit for INV#' || v_sale.invoice_number,
      auth.uid()
    );
  END IF;

  IF _refund_type = 'cash' AND v_refund_amt > 0 THEN
    INSERT INTO public.transactions (type, amount, payment_method, notes, created_by, txn_date)
    VALUES ('cash_out', v_refund_amt, 'cash',
            'Cash refund — Sales Return INV#' || v_sale.invoice_number,
            auth.uid(), now());
  END IF;

  IF v_total_returned_qty <= 0 THEN
    v_new_status := v_sale.status;
  ELSIF v_total_returned_qty >= v_total_sold_qty THEN
    v_new_status := 'fully_returned';
  ELSE
    v_new_status := 'partially_returned';
  END IF;

  UPDATE public.shop_sales SET status = v_new_status WHERE id = _sale_id;

  ALTER TABLE public.sales_returns DISABLE TRIGGER sr_no_update;
  UPDATE public.sales_returns
  SET total_qty = v_total_qty,
      return_value = v_return_value,
      refund_amount = v_refund_amt,
      reason = COALESCE(reason, v_dominant_reason)
  WHERE id = v_return_id;
  ALTER TABLE public.sales_returns ENABLE TRIGGER sr_no_update;

  RETURN v_return_id;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.pt_balance(_shop uuid, _date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; l record;
BEGIN
 IF NOT public.pt_can_shop('purchase_tax.view', _shop) THEN RAISE EXCEPTION 'No access to this shop'; END IF;
 SELECT
 COALESCE(sum(gross_halalas) FILTER(WHERE entry_type='cash_in' AND status<>'rejected'),0) received,
 COALESCE(sum(public.pt_payment_cash(e)) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) cash_purchases,
 COALESCE(sum(public.pt_payment_bank(e)) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) bank_purchases,
 COALESCE(sum(COALESCE(outstanding_due_halalas,gross_halalas-public.pt_payment_cash(e)-public.pt_payment_bank(e))) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) due_purchases,
 COALESCE(sum(gross_halalas) FILTER(WHERE entry_type='purchase' AND status<>'rejected' AND payment_type='partial'),0) partial_purchases,
 COALESCE(sum(public.pt_payment_cash(e)+public.pt_payment_bank(e)) FILTER(WHERE entry_type='purchase' AND status<>'rejected' AND payment_type='partial'),0) partial_paid,
 COALESCE(sum(gross_halalas) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) purchases,
 COALESCE(sum(vat_halalas) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) vat,
 count(*) FILTER(WHERE entry_type='purchase' AND status='pending') pending,
 count(*) FILTER(WHERE entry_type='purchase' AND status='verified') verified,
 count(*) FILTER(WHERE entry_type='purchase' AND status='rejected') rejected
 INTO r FROM public.pt_entries e WHERE shop_id=_shop AND entry_date=_date AND NOT is_deleted;
 SELECT id,status,lock_count INTO l FROM public.pt_daily_ledgers WHERE shop_id=_shop AND business_date=_date;
 RETURN to_jsonb(r)||jsonb_build_object('partial_due',r.partial_purchases-r.partial_paid,'cash_remaining',r.received-r.cash_purchases,'ledger_id',l.id,'ledger_status',l.status,'lock_count',COALESCE(l.lock_count,0),'closings',CASE WHEN l.id IS NULL THEN 0 ELSE (SELECT count(*) FROM public.pt_ledger_closings c WHERE c.ledger_id=l.id) END);
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_bulk_verify(_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE e public.pt_entries; _verified int := 0; _skipped jsonb := '[]'::jsonb; _id uuid;
BEGIN
  IF NOT public.pt_can('purchase_tax.verify.verify') THEN RAISE EXCEPTION 'permission denied'; END IF;
  FOREACH _id IN ARRAY _ids LOOP
    SELECT * INTO e FROM public.pt_entries WHERE id = _id AND NOT is_deleted;
    IF e.id IS NULL THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Entry not found');
    ELSIF NOT public.pt_can_shop('purchase_tax.verify.verify', e.shop_id) THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'No access to this shop');
    ELSIF e.entry_type <> 'purchase' THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Cash Received is verified individually');
    ELSIF e.status <> 'pending' THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Already ' || e.status);
    ELSIF EXISTS (SELECT 1 FROM public.pt_daily_ledgers l WHERE l.id = e.ledger_id AND l.status = 'locked') THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Day is locked');
    ELSE
      UPDATE public.pt_entries SET status = 'verified', updated_at = now() WHERE id = e.id;
      INSERT INTO public.pt_audit(entry_id, action, old_data, new_data) VALUES (e.id, 'verify', jsonb_build_object('status', e.status), jsonb_build_object('status', 'verified', 'bulk', true));
      _verified := _verified + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('verified', _verified, 'skipped', _skipped);
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_can(_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.pt_is_admin() OR public.rba_has(auth.uid(), _key))
$function$
;
CREATE OR REPLACE FUNCTION public.pt_can_shop(_key text, _shop uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    public.pt_is_admin() OR EXISTS (
      SELECT 1 FROM public.rba_user_roles ur
      JOIN public.rba_roles r ON r.id = ur.role_id AND r.status = 'active'
      JOIN public.rba_role_permissions rp ON rp.role_id = r.id AND rp.permission_key = _key
      WHERE ur.user_id = auth.uid() AND ur.status = 'active'
        AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)))
$function$
;
CREATE OR REPLACE FUNCTION public.pt_close_day(_ledger uuid, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); l public.pt_daily_ledgers; b jsonb; _v int; _pend int; _rej int; _self boolean;
BEGIN
  SELECT * INTO l FROM public.pt_daily_ledgers WHERE id = _ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  -- Users whose entries need no verification (Entry Rules) may close their own shop's day.
  _self := _uid IS NOT NULL AND NOT public.er_is_admin(_uid)
    AND COALESCE((public.er_rules(_uid)->'modules'->'purchase_tax'->>'needs_verify')::boolean, true) = false
    AND public.pt_can_shop('purchase_tax.entry.create', l.shop_id);
  IF NOT (public.pt_can_shop('purchase_tax.close.close', l.shop_id) OR _self) THEN RAISE EXCEPTION 'permission denied: Close & Lock'; END IF;
  IF l.status = 'locked' THEN RAISE EXCEPTION 'This day is already locked.'; END IF;
  b := public.pt_balance(l.shop_id, l.business_date);
  _pend := (b->>'pending')::int; _rej := (b->>'rejected')::int;
  IF _rej > 0 THEN RAISE EXCEPTION 'Cannot close: % rejected entries must be corrected first.', _rej; END IF;
  IF _pend > 0 THEN RAISE EXCEPTION 'Cannot close: % purchase entries are not verified.', _pend; END IF;
  _v := l.lock_count + 1;
  INSERT INTO public.pt_ledger_closings (ledger_id, version, shop_id, business_date, final_balance_halalas, totals, verification_snapshot, note, closed_by)
    VALUES (_ledger, _v, l.shop_id, l.business_date, (b->>'cash_remaining')::bigint, b,
      jsonb_build_object('pending', _pend, 'verified', (b->>'verified')::int, 'rejected', _rej), nullif(trim(_note), ''), _uid);
  UPDATE public.pt_daily_ledgers SET status = 'locked', locked_by = _uid, locked_at = now(), lock_count = _v WHERE id = _ledger;
  INSERT INTO public.pt_audit (entry_id, action, old_data, new_data)
    VALUES (NULL, CASE WHEN _v > 1 THEN 'reclose_lock' ELSE 'close_lock' END, jsonb_build_object('ledger', _ledger, 'status', 'open'),
      jsonb_build_object('ledger', _ledger, 'status', 'locked', 'version', _v) || b);
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_closing_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE who text; shop text; n int; g numeric;
BEGIN
  BEGIN
    SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id = NEW.closed_by;
    SELECT s.name INTO shop FROM shops s WHERE s.id = NEW.shop_id;
    SELECT count(*), coalesce(sum(gross_halalas),0)/100.0 INTO n, g FROM pt_entries
      WHERE shop_id = NEW.shop_id AND entry_date = NEW.business_date AND NOT is_deleted AND entry_type = 'purchase' AND status = 'verified';
    PERFORM public.push_enqueue_t('Daily Closing', 'Created',
      'Purchase Tax day closed 🔒 · ' || coalesce(shop,'Shop'),
      to_char(NEW.business_date,'DD Mon') || ' · ' || n || ' purchases · SAR ' || to_char(g,'FM999,999,990.00') || coalesce(' · by ' || who, ''),
      '/purchase-tax', NEW.closed_by);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'PT closing push failed: %', SQLERRM;
  END;
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_day_counts(_shop uuid, _date date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'total', count(*),
    'verified', count(*) FILTER (WHERE status = 'verified'),
    'pending', count(*) FILTER (WHERE status = 'pending'),
    'rejected', count(*) FILTER (WHERE status = 'rejected'),
    'last_change', coalesce(max(updated_at), now())
  ) FROM public.pt_entries
  WHERE shop_id = _shop AND entry_date = _date AND NOT is_deleted
$function$
;
CREATE OR REPLACE FUNCTION public.pt_day_verification(_shop uuid, _date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c jsonb; f public.pt_day_verifications; _st text;
BEGIN
  IF NOT public.pt_can_shop('purchase_tax.verify.view', _shop) THEN RAISE EXCEPTION 'permission denied'; END IF;
  c := public.pt_day_counts(_shop, _date);
  SELECT * INTO f FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date AND status = 'final_verified';
  _st := CASE
    WHEN f.id IS NOT NULL AND ((c->>'pending')::int > 0 OR (c->>'rejected')::int > 0 OR (c->>'total')::int <> f.total_entries OR (c->>'last_change')::timestamptz > f.final_at) THEN 'review_required'
    WHEN f.id IS NOT NULL THEN 'final_verified'
    WHEN (c->>'verified')::int > 0 THEN 'in_progress'
    ELSE 'pending' END;
  RETURN c || jsonb_build_object('status', _st, 'final', CASE WHEN f.id IS NULL THEN NULL ELSE to_jsonb(f) END,
    'can_final', public.pt_can_shop('purchase_tax.verify.final_verify', _shop),
    'can_reopen', public.pt_is_admin(),
    'can_view_image', public.pt_can_shop('purchase_tax.verify.view', _shop));
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_entries_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO pt_audit (entry_id, action, old_data, new_data)
  VALUES (NEW.id, CASE WHEN TG_OP = 'INSERT' THEN 'create' WHEN NEW.is_deleted AND NOT OLD.is_deleted THEN 'delete' ELSE 'update' END,
          CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW));
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_entries_cash_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE bal bigint; _u uuid := auth.uid();
BEGIN
 -- Entry Rules: a user who is not allowed to add "Cash Received" does not need cash in hand first.
 IF _u IS NOT NULL AND NOT public.er_is_admin(_u)
    AND COALESCE((public.er_rules(_u)->'modules'->'purchase_tax'->>'can_cash_in')::boolean, true) = false THEN
   RETURN NULL;
 END IF;
 PERFORM 1 FROM public.pt_daily_ledgers WHERE id IN (NEW.ledger_id, CASE WHEN TG_OP='UPDATE' THEN OLD.ledger_id ELSE NULL END) ORDER BY id FOR UPDATE;
 SELECT COALESCE(sum(CASE WHEN e.entry_type='cash_in' THEN e.gross_halalas ELSE -public.pt_payment_cash(e) END),0) INTO bal FROM public.pt_entries e WHERE e.shop_id=NEW.shop_id AND e.entry_date=NEW.entry_date AND NOT e.is_deleted AND e.status<>'rejected';
 IF bal<0 THEN RAISE EXCEPTION 'Not enough cash for this shop and date in Purchase Tax Management'; END IF;
 IF TG_OP='UPDATE' AND (OLD.shop_id,OLD.entry_date) IS DISTINCT FROM (NEW.shop_id,NEW.entry_date) THEN
 SELECT COALESCE(sum(CASE WHEN e.entry_type='cash_in' THEN e.gross_halalas ELSE -public.pt_payment_cash(e) END),0) INTO bal FROM public.pt_entries e WHERE e.shop_id=OLD.shop_id AND e.entry_date=OLD.entry_date AND NOT e.is_deleted AND e.status<>'rejected';
 IF bal<0 THEN RAISE EXCEPTION 'Not enough cash for the original shop and date in Purchase Tax Management'; END IF;
 END IF;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_entries_compute()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r int;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'verified' AND NEW.is_deleted = OLD.is_deleted
     AND NOT public.er_pt_skip_verify(OLD.created_by)
     AND (NEW.entered_halalas, NEW.amount_mode, NEW.vat_treatment, NEW.vat_rate_bp, NEW.company_id, NEW.invoice_no, NEW.shop_id, NEW.entry_date)
      IS DISTINCT FROM (OLD.entered_halalas, OLD.amount_mode, OLD.vat_treatment, OLD.vat_rate_bp, OLD.company_id, OLD.invoice_no, OLD.shop_id, OLD.entry_date) THEN
    RAISE EXCEPTION 'Verified entries cannot be edited; record an adjustment instead';
  END IF;
  IF NEW.entry_type = 'cash_in' THEN
    NEW.vat_rate_bp := 0; NEW.net_halalas := NEW.entered_halalas; NEW.vat_halalas := 0; NEW.gross_halalas := NEW.entered_halalas;
    NEW.payment_type := NULL; NEW.recoverable := false;
  ELSE
    IF NEW.company_id IS NULL THEN RAISE EXCEPTION 'Company is required'; END IF;
    IF NEW.payment_type IS NULL THEN RAISE EXCEPTION 'Payment type is required'; END IF;
    IF NEW.supplier_vat_no IS NOT NULL AND NEW.supplier_vat_no <> '' AND NEW.supplier_vat_no !~ '^3[0-9]{13}3$' THEN
      RAISE EXCEPTION 'Supplier VAT number must be 15 digits starting and ending with 3';
    END IF;
    IF NEW.vat_treatment = 'standard' THEN
      IF NEW.vat_rate_bp IS NULL OR NEW.vat_rate_bp <= 0 OR NEW.vat_rate_bp > 10000 THEN
        SELECT standard_rate_bp INTO r FROM pt_settings WHERE id = 1;
      ELSE r := NEW.vat_rate_bp; END IF;
    ELSE r := 0; END IF;
    NEW.vat_rate_bp := COALESCE(r, 1500);
    IF NEW.amount_mode = 'inclusive' THEN
      NEW.gross_halalas := NEW.entered_halalas;
      NEW.net_halalas := round(NEW.entered_halalas * 10000.0 / (10000 + NEW.vat_rate_bp));
      NEW.vat_halalas := NEW.gross_halalas - NEW.net_halalas;
    ELSE
      NEW.net_halalas := NEW.entered_halalas;
      NEW.vat_halalas := round(NEW.entered_halalas * NEW.vat_rate_bp / 10000.0);
      NEW.gross_halalas := NEW.net_halalas + NEW.vat_halalas;
    END IF;
    IF NEW.vat_halalas = 0 THEN NEW.recoverable := false; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_entries_ledger_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _l uuid; _st text;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.ledger_id IS NULL OR NEW.shop_id IS DISTINCT FROM OLD.shop_id OR NEW.entry_date IS DISTINCT FROM OLD.entry_date THEN
    _l := public.pt_get_ledger(NEW.shop_id, NEW.entry_date);
    SELECT status INTO _st FROM public.pt_daily_ledgers WHERE id = _l;
    IF _st = 'locked' THEN RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.'; END IF;
    NEW.ledger_id := _l;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_entries_lock_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _l uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.ledger_id ELSE NEW.ledger_id END;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'verified' AND NEW.is_deleted AND NOT OLD.is_deleted AND NOT public.er_pt_skip_verify(OLD.created_by) THEN
    RAISE EXCEPTION 'Verified entries cannot be deleted; record an adjustment instead';
  END IF;
  IF _l IS NOT NULL AND EXISTS (SELECT 1 FROM public.pt_daily_ledgers WHERE id = _l AND status = 'locked') THEN
    RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_entries_partial()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE c bigint; b bigint; d bigint;
BEGIN
 IF TG_OP='UPDATE' AND OLD.status='verified' AND NOT public.er_pt_skip_verify(OLD.created_by) AND (NEW.payment_type,NEW.paid_halalas,NEW.cash_paid_halalas,NEW.bank_paid_halalas,NEW.original_due_halalas,NEW.outstanding_due_halalas,NEW.payment_status,NEW.bank_payment_method,NEW.bank_account,NEW.bank_reference) IS DISTINCT FROM (OLD.payment_type,OLD.paid_halalas,OLD.cash_paid_halalas,OLD.bank_paid_halalas,OLD.original_due_halalas,OLD.outstanding_due_halalas,OLD.payment_status,OLD.bank_payment_method,OLD.bank_account,OLD.bank_reference) THEN RAISE EXCEPTION 'Verified purchase payments cannot be edited'; END IF;
 IF NEW.entry_type='purchase' AND (NEW.cash_paid_halalas IS NOT NULL OR NEW.bank_paid_halalas IS NOT NULL) THEN
  IF NEW.cash_paid_halalas IS NULL OR NEW.bank_paid_halalas IS NULL THEN RAISE EXCEPTION 'Both Cash Paid and Bank Paid are required'; END IF;
  c:=NEW.cash_paid_halalas; b:=NEW.bank_paid_halalas;
  IF c<0 OR b<0 THEN RAISE EXCEPTION 'Cash Paid and Bank Paid cannot be negative'; END IF;
  IF c::numeric+b::numeric>NEW.gross_halalas THEN RAISE EXCEPTION 'Total Paid cannot exceed Purchase After Tax'; END IF;
  d:=NEW.gross_halalas-c-b;
  NEW.original_due_halalas:=d; NEW.outstanding_due_halalas:=d;
  NEW.payment_status:=CASE WHEN d=0 THEN 'fully_paid' WHEN c+b=0 THEN 'fully_due' ELSE 'partially_paid' END;
  NEW.payment_type:=CASE WHEN c=NEW.gross_halalas THEN 'cash' WHEN b=NEW.gross_halalas THEN 'bank' WHEN c+b=0 THEN 'due' ELSE 'partial' END;
  NEW.paid_halalas:=CASE WHEN NEW.payment_type='partial' THEN c+b ELSE NULL END;
 ELSIF NEW.entry_type='purchase' AND NEW.payment_type='partial' THEN
  IF NEW.paid_halalas IS NULL OR NEW.paid_halalas<0 THEN RAISE EXCEPTION 'Paid amount cannot be negative'; END IF;
  IF NEW.paid_halalas>NEW.gross_halalas THEN RAISE EXCEPTION 'Paid amount cannot exceed Purchase After Tax'; END IF;
 ELSE NEW.paid_halalas:=NULL;
 END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_entries_require_invoice()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.entry_type = 'purchase' THEN
    NEW.invoice_no := nullif(btrim(NEW.invoice_no), '');
    IF NEW.invoice_no IS NULL AND (TG_OP = 'INSERT' OR OLD.invoice_no IS NOT NULL) THEN
      RAISE EXCEPTION 'Tax Invoice Number is required.';
    END IF;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_entries_supplier_vat()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.entry_type <> 'purchase' THEN RETURN NEW; END IF;
  -- Keep the historical snapshot on edits unless the supplier itself changes.
  IF TG_OP = 'UPDATE' AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id THEN
    NEW.supplier_vat_no := OLD.supplier_vat_no;
    RETURN NEW;
  END IF;
  SELECT NULLIF(btrim(c.vat_number), '') INTO NEW.supplier_vat_no
    FROM public.purchaser_companies c WHERE c.id = NEW.company_id;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_entry_supplier_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE st text;
BEGIN
  IF NEW.company_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id THEN RETURN NEW; END IF;
  SELECT review_status INTO st FROM public.purchaser_companies WHERE id = NEW.company_id;
  IF st IS NOT NULL AND st <> 'approved' THEN
    RAISE EXCEPTION 'ER_BLOCKED: This supplier is waiting for admin review. Entries can be added after approval.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_final_verify_day(_shop uuid, _date date, _image text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'storage'
AS $function$
DECLARE _uid uuid := auth.uid(); c jsonb; _id uuid; _rev int; _up timestamptz;
BEGIN
  IF NOT public.pt_can_shop('purchase_tax.verify.final_verify', _shop) THEN RAISE EXCEPTION 'permission denied: Complete Final Verification'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('pt_day_verify:' || _shop || ':' || _date));
  IF EXISTS (SELECT 1 FROM public.pt_daily_ledgers WHERE shop_id = _shop AND business_date = _date AND status = 'locked') THEN RAISE EXCEPTION 'This day is closed and locked. Reopen it first.'; END IF;
  IF EXISTS (SELECT 1 FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date AND status = 'final_verified') THEN RAISE EXCEPTION 'This shop and date are already Final Verified.'; END IF;
  IF coalesce(_image, '') = '' OR _image NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Attach a verification image first.'; END IF;
  SELECT o.created_at INTO _up FROM storage.objects o WHERE o.bucket_id = 'purchase-tax-verification' AND o.name = _image;
  IF _up IS NULL THEN RAISE EXCEPTION 'The verification image was not uploaded. Please upload it again.'; END IF;
  c := public.pt_day_counts(_shop, _date);
  IF (c->>'total')::int = 0 THEN RAISE EXCEPTION 'There are no entries to verify for this shop and date.'; END IF;
  IF (c->>'pending')::int > 0 THEN RAISE EXCEPTION 'Cannot finalize: % entries are still pending verification.', c->>'pending'; END IF;
  IF (c->>'rejected')::int > 0 THEN RAISE EXCEPTION 'Cannot finalize: % entries are rejected.', c->>'rejected'; END IF;
  SELECT coalesce(max(revision), 0) + 1 INTO _rev FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date;
  INSERT INTO public.pt_day_verifications(shop_id, business_date, revision, image_path, image_uploaded_at, final_by, total_entries, snapshot)
    VALUES (_shop, _date, _rev, _image, _up, _uid, (c->>'total')::int, c) RETURNING id INTO _id;
  INSERT INTO public.pt_audit(entry_id, action, old_data, new_data)
    VALUES (NULL, 'final_verify', NULL, c || jsonb_build_object('shop_id', _shop, 'business_date', _date, 'revision', _rev, 'image_path', _image));
  RETURN _id;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_get_ledger(_shop uuid, _date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _id uuid;
BEGIN
  INSERT INTO public.pt_daily_ledgers (shop_id, business_date) VALUES (_shop, _date)
  ON CONFLICT (shop_id, business_date) DO NOTHING RETURNING id INTO _id;
  IF _id IS NULL THEN SELECT id INTO _id FROM public.pt_daily_ledgers WHERE shop_id = _shop AND business_date = _date; END IF;
  RETURN _id;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin')
$function$
;
CREATE OR REPLACE FUNCTION public.pt_list_shops()
 RETURNS TABLE(id uuid, name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT s.id, s.name FROM public.shops s
  WHERE coalesce(s.is_deleted, false) = false AND public.pt_can_shop('purchase_tax.view', s.id)
  ORDER BY s.name
$function$
;
CREATE OR REPLACE FUNCTION public.pt_payment_bank(e pt_entries)
 RETURNS bigint
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT COALESCE(e.bank_paid_halalas, CASE e.payment_type WHEN 'bank' THEN e.gross_halalas ELSE 0 END) $function$
;
CREATE OR REPLACE FUNCTION public.pt_payment_cash(e pt_entries)
 RETURNS bigint
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT COALESCE(e.cash_paid_halalas, CASE e.payment_type WHEN 'cash' THEN e.gross_halalas WHEN 'partial' THEN COALESCE(e.paid_halalas,0) ELSE 0 END) $function$
;
CREATE OR REPLACE FUNCTION public.pt_reopen_day(_ledger uuid, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); l public.pt_daily_ledgers;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied: Reopen'; END IF;
  IF nullif(trim(_reason), '') IS NULL THEN RAISE EXCEPTION 'A reason is required to reopen a closed day.'; END IF;
  SELECT * INTO l FROM public.pt_daily_ledgers WHERE id = _ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF l.status <> 'locked' THEN RAISE EXCEPTION 'This day is not locked.'; END IF;
  UPDATE public.pt_daily_ledgers SET status = 'open', reopened_by = _uid, reopened_at = now(), reopen_reason = trim(_reason) WHERE id = _ledger;
  INSERT INTO public.pt_audit (entry_id, action, old_data, new_data)
  VALUES (NULL, 'reopen',
          jsonb_build_object('ledger', _ledger, 'status', 'locked'),
          jsonb_build_object('ledger', _ledger, 'status', 'open', 'reason', trim(_reason)));
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_reopen_day_verification(_shop uuid, _date date, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f public.pt_day_verifications;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied: Reopen Final Verification'; END IF;
  IF coalesce(trim(_reason), '') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
  SELECT * INTO f FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date AND status = 'final_verified' FOR UPDATE;
  IF f.id IS NULL THEN RAISE EXCEPTION 'This day is not Final Verified.'; END IF;
  UPDATE public.pt_day_verifications SET status = 'reopened', reopened_by = auth.uid(), reopened_at = now(), reopen_reason = trim(_reason) WHERE id = f.id;
  INSERT INTO public.pt_audit(entry_id, action, old_data, new_data)
    VALUES (NULL, 'reopen_final', jsonb_build_object('status', 'final_verified'), jsonb_build_object('status', 'reopened', 'reason', trim(_reason), 'shop_id', _shop, 'business_date', _date));
END
$function$
;
CREATE OR REPLACE FUNCTION public.pt_request_reopen(_ledger uuid, _reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l pt_daily_ledgers; _id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF char_length(btrim(coalesce(_reason,''))) < 3 THEN RAISE EXCEPTION 'A reason is required to request reopening.'; END IF;
  SELECT * INTO l FROM pt_daily_ledgers WHERE id = _ledger;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF NOT (pt_can_shop('purchase_tax.entry.view', l.shop_id) OR pt_can_shop('purchase_tax.entry.create', l.shop_id)) THEN RAISE EXCEPTION 'permission denied'; END IF;
  IF l.status <> 'locked' THEN RAISE EXCEPTION 'This day is not locked.'; END IF;
  IF EXISTS (SELECT 1 FROM entry_approvals WHERE action='reopen' AND entry_id=_ledger AND status='pending') THEN RAISE EXCEPTION 'A reopen request for this day is already waiting for the Admin.'; END IF;
  INSERT INTO entry_approvals(requested_by, action, entry_id, entry_type, reason)
  VALUES (auth.uid(), 'reopen', _ledger, 'purchase_tax_day', left(btrim(_reason), 300)) RETURNING id INTO _id;
  RETURN _id;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_set_default_report_template(template_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.pt_is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Permission denied'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 78));
 IF NOT EXISTS (SELECT 1 FROM public.pt_report_templates WHERE id = template_id AND user_id = auth.uid()) THEN RAISE EXCEPTION 'Template not found'; END IF;
 UPDATE public.pt_report_templates SET is_default = false WHERE user_id = auth.uid() AND is_default;
 UPDATE public.pt_report_templates SET is_default = true WHERE id = template_id AND user_id = auth.uid();
END;
$function$
;
CREATE OR REPLACE FUNCTION public.pt_supplier_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _u uuid := auth.uid(); act text; flag text; rev boolean;
  skip text[] := ARRAY['is_active','updated_at','updated_by','review_status','reviewed_by','reviewed_at','review_note','review_reason'];
BEGIN
  IF current_setting('app.review_bypass', true) = '1' THEN RETURN NEW; END IF;
  IF public.rba_can_manage() THEN
    IF TG_OP = 'INSERT' THEN NEW.review_status := 'approved'; NEW.review_reason := NULL; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN act := 'create'; flag := 'add';
  ELSIF COALESCE(OLD.is_active, true) AND NOT COALESCE(NEW.is_active, true) AND (to_jsonb(NEW) - skip) = (to_jsonb(OLD) - skip) THEN act := 'delete'; flag := 'delete';
  ELSE act := 'edit'; flag := 'edit'; END IF;
  IF _u IS NULL OR NOT public.er_pt_sup(flag) THEN
    RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to % suppliers', CASE act WHEN 'create' THEN 'add' ELSE act END USING ERRCODE='42501';
  END IF;
  rev := public.er_pt_sup('needs_approval');
  IF rev AND act IN ('edit','delete') AND (NEW.review_reason IS NULL OR btrim(NEW.review_reason) = '' OR NEW.review_reason IS NOT DISTINCT FROM OLD.review_reason) THEN
    RAISE EXCEPTION 'ER_BLOCKED: Please write the reason for this %', CASE act WHEN 'delete' THEN 'delete' ELSE 'edit' END USING ERRCODE='42501';
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.review_status := OLD.review_status; NEW.reviewed_by := OLD.reviewed_by; NEW.reviewed_at := OLD.reviewed_at; NEW.review_note := OLD.review_note;
    IF NOT rev THEN NEW.review_reason := OLD.review_reason; END IF;
  ELSE NEW.review_status := 'approved'; NEW.reviewed_by := NULL; NEW.reviewed_at := NULL; NEW.review_note := NULL; NEW.review_reason := NULL; END IF;
  IF rev THEN
    IF act <> 'delete' THEN NEW.review_status := 'pending'; END IF;
    PERFORM set_config('app.review_flag', act, true);
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.pt_supplier_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN NEW.updated_at := now(); NEW.updated_by := coalesce(auth.uid(), NEW.updated_by); IF TG_OP = 'UPDATE' THEN NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at; END IF; RETURN NEW; END $function$
;
CREATE OR REPLACE FUNCTION public.pt_verify_one(_id uuid, _action text, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE e public.pt_entries;
BEGIN
  SELECT * INTO e FROM public.pt_entries WHERE id = _id AND NOT is_deleted FOR UPDATE;
  IF e.id IS NULL THEN RAISE EXCEPTION 'Entry not found.'; END IF;
  IF NOT public.pt_can_shop('purchase_tax.verify.verify', e.shop_id) THEN RAISE EXCEPTION 'permission denied'; END IF;
  IF EXISTS (SELECT 1 FROM public.pt_daily_ledgers l WHERE l.id = e.ledger_id AND l.status = 'locked') THEN RAISE EXCEPTION 'This day is closed and locked. Reopen it first.'; END IF;
  IF _action = 'verify' THEN
    IF e.status <> 'pending' THEN RAISE EXCEPTION 'Only pending entries can be verified.'; END IF;
    UPDATE public.pt_entries SET status = 'verified', updated_at = now() WHERE id = e.id;
    INSERT INTO public.pt_audit(entry_id, action, old_data, new_data) VALUES (e.id, 'verify', jsonb_build_object('status', e.status), jsonb_build_object('status', 'verified'));
  ELSIF _action = 'reject' THEN
    IF coalesce(trim(_reason), '') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
    IF e.status <> 'pending' THEN RAISE EXCEPTION 'Only pending entries can be rejected.'; END IF;
    UPDATE public.pt_entries SET status = 'rejected', updated_at = now() WHERE id = e.id;
    INSERT INTO public.pt_audit(entry_id, action, old_data, new_data) VALUES (e.id, 'reject', jsonb_build_object('status', e.status), jsonb_build_object('status', 'rejected', 'reason', trim(_reason)));
  ELSE RAISE EXCEPTION 'Unknown action.'; END IF;
END $function$
;
CREATE OR REPLACE FUNCTION public.purge_activity_log()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d int; n bigint := 0;
BEGIN
  SELECT days INTO d FROM public.activity_retention WHERE id=1;
  IF d IS NULL OR d <= 0 THEN RETURN 0; END IF;
  DELETE FROM public.entity_history WHERE changed_at < now() - make_interval(days => d);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_alert_closing_pending()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM daily_closings WHERE closing_date=d AND NOT coalesce(is_deleted,false)) THEN
  PERFORM public.push_enqueue_t('Closing Pending','Created','⚠ Closing pending','Daily closing not saved for '||d,'/daily-closing',NULL);
 END IF;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_alert_daily_summary()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date; sale numeric; exp numeric; wd numeric; pur numeric; lines text; cnt int;
BEGIN
 SELECT count(*), coalesce(sum(coalesce(cash_sale,0)+coalesce(bank_sale,0)+coalesce(credit_sale,0)),0), coalesce(sum(expense_amount),0), coalesce(sum(withdraw_amount),0), coalesce(sum(purchase_amount),0)
  INTO cnt,sale,exp,wd,pur FROM shop_entries WHERE txn_date=d AND NOT coalesce(is_deleted,false);
 IF cnt=0 THEN
  PERFORM public.push_enqueue_t('Daily Summary','Created','Daily Summary','No shop entries today','/daily-report',NULL); RETURN;
 END IF;
 SELECT string_agg(x.line, E'\n' ORDER BY x.s DESC) INTO lines FROM (
  SELECT sh.name||' '||public.push_money(sum(coalesce(e.cash_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0))) AS line, sum(coalesce(e.cash_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)) AS s
  FROM shop_entries e JOIN shops sh ON sh.id=e.shop_id WHERE e.txn_date=d AND NOT coalesce(e.is_deleted,false) GROUP BY sh.name) x;
 PERFORM public.push_enqueue_t('Daily Summary','Created','Daily Summary','Sale '||public.push_money(sale)||' · Expense '||public.push_money(exp)||' · Withdraw '||public.push_money(wd)||' · Purchase '||public.push_money(pur)||coalesce(E'\n'||lines,''),'/daily-report',NULL);
END $function$
;
CREATE OR REPLACE FUNCTION public.push_alert_doc_expiry()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date; r record;
BEGIN
 FOR r IN SELECT name, expiry_date, (expiry_date - d) AS n FROM vault_documents
  WHERE NOT coalesce(is_deleted,false) AND NOT coalesce(is_archived,false) AND expiry_date IS NOT NULL AND (expiry_date - d) IN (30,14,7,3,1,0) LOOP
  PERFORM public.push_enqueue_t('Document Expiry','Created','⚠ '||r.name,CASE WHEN r.n=0 THEN 'Expires today' ELSE 'Expires in '||r.n||' days' END||' ('||r.expiry_date||')','/company-vault',NULL);
 END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_alert_new_device()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE who text; dev text;
BEGIN
 BEGIN
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=NEW.user_id;
  dev:=CASE WHEN TG_TABLE_NAME='notification_tokens' THEN coalesce(NEW.platform,'phone') ELSE 'web' END;
  PERFORM public.push_enqueue_t('New Device','Created','New device',coalesce(who,'User')||' · '||dev||' signed in','/settings?section=security',NEW.user_id);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'New device alert failed: %',SQLERRM;
 END;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_alert_no_entry()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date; names text;
BEGIN
 SELECT string_agg(sh.name, ', ' ORDER BY sh.name) INTO names FROM shops sh
  WHERE NOT coalesce(sh.is_deleted,false) AND sh.status::text='active'
   AND NOT EXISTS (SELECT 1 FROM shop_entries e WHERE e.shop_id=sh.id AND e.txn_date=d AND NOT coalesce(e.is_deleted,false));
 IF names IS NOT NULL THEN
  PERFORM public.push_enqueue_t('No Entry','Created','⚠ No entry yet',names||' · no entry today','/shop',NULL);
 END IF;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_alert_sheet_fail()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 BEGIN
  IF TG_TABLE_NAME='gs_sync_jobs' THEN
   IF NEW.status='failed' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'failed')
    AND NOT EXISTS (SELECT 1 FROM push_outbox WHERE module='Sheet Sync Failed' AND created_at>now()-interval '30 minutes') THEN
    PERFORM public.push_enqueue_t('Sheet Sync Failed','Created','⚠ Sheet sync failed',left(coalesce(NEW.error,'Google Sheet sync failed'),150)||' · '||NEW.source_table||' '||NEW.operation,'/settings?section=google-sheets',NULL);
   END IF;
  ELSIF NEW.reconnect_required IS TRUE AND OLD.reconnect_required IS DISTINCT FROM TRUE THEN
   PERFORM public.push_enqueue_t('Sheet Sync Failed','Created','⚠ Google Sheet disconnected','Reconnect your Google account','/settings?section=google-sheets',NULL);
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Sheet alert failed: %',SQLERRM;
 END;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_alert_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s push_settings; nowl timestamp := now() AT TIME ZONE 'Asia/Riyadh'; today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
 k text; fn text; tt text; ts timestamp; r record;
BEGIN
 SELECT * INTO s FROM push_settings WHERE id=1;
 IF NOT FOUND THEN RETURN; END IF;
 FOR r IN SELECT * FROM (VALUES ('Closing Pending','push_alert_closing_pending'),('Daily Summary','push_alert_daily_summary'),('Document Expiry','push_alert_doc_expiry'),('No Entry','push_alert_no_entry')) v(k,fn) LOOP
  tt := s.alert_times->>r.k;
  IF tt IS NULL OR tt !~ '^\d{2}:\d{2}$' THEN CONTINUE; END IF;
  ts := today + tt::time;
  IF nowl >= ts AND nowl < ts + interval '3 hours' AND coalesce(s.alert_last->>r.k,'') <> today::text THEN
   UPDATE push_settings SET alert_last = alert_last || jsonb_build_object(r.k, today::text) WHERE id=1;
   BEGIN EXECUTE format('select public.%I()', r.fn); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'alert % failed: %', r.k, SQLERRM; END;
  END IF;
 END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_claim_outbox(_limit integer DEFAULT 20)
 RETURNS SETOF push_outbox
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 UPDATE push_outbox o SET sent_at=now() WHERE o.id IN (SELECT id FROM push_outbox WHERE sent_at IS NULL ORDER BY id LIMIT greatest(1,_limit) FOR UPDATE SKIP LOCKED) RETURNING o.*;
$function$
;
CREATE OR REPLACE FUNCTION public.push_consume_ticket(_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n int;
BEGIN
 UPDATE push_tickets SET consumed_at=now() WHERE token_hash=encode(sha256(convert_to(_token,'UTF8')),'hex') AND consumed_at IS NULL AND expires_at>now();
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n>0;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_delivery_title(_n jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE shop text;
BEGIN
 SELECT coalesce(nullif(display_name,''),nullif(name,''),'Shop') INTO shop FROM shops WHERE id=nullif(_n->>'shop_id','')::uuid;
 RETURN coalesce(shop,'Shop')||' · Delivery · '||regexp_replace(to_char(round(coalesce(nullif(_n->>'total_amount','')::numeric,0),2),'FM999,999,999,990.00'),'\.00$','')||' SAR';
END $function$
;
CREATE OR REPLACE FUNCTION public.push_dispatch()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE token text;
BEGIN
 IF EXISTS (SELECT 1 FROM push_tickets WHERE consumed_at IS NULL AND expires_at>now()) THEN RETURN; END IF;
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO push_tickets(token_hash,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/push-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
END $function$
;
CREATE OR REPLACE FUNCTION public.push_enqueue(_module text, _action text, _body text, _url text, _actor uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT public.push_enqueue_t(_module,_action,NULL,_body,_url,_actor)
$function$
;
CREATE OR REPLACE FUNCTION public.push_enqueue_t(_module text, _action text, _title text, _body text, _url text, _actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s push_settings;
BEGIN
 BEGIN
  SELECT * INTO s FROM push_settings WHERE id=1;
  IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
  IF coalesce((s.rules->_module->>_action)::boolean,(_action='Created' AND NOT public.push_is_alert_module(_module))) IS NOT TRUE THEN RETURN; END IF;
  INSERT INTO push_outbox(module,action,title,body,url,actor) VALUES(_module,_action,coalesce(_title,_module||' · '||CASE _action WHEN 'Created' THEN 'New' ELSE _action END),left(_body,300),coalesce(_url,'/'),_actor);
  PERFORM push_dispatch();
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push enqueue failed; ERP write kept: %',SQLERRM;
 END;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_enqueue_to(_user uuid, _title text, _body text, _url text, _actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s push_settings;
BEGIN
  BEGIN
    IF _user IS NULL THEN RETURN; END IF;
    SELECT * INTO s FROM push_settings WHERE id=1;
    IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
    INSERT INTO push_outbox(module,action,title,body,url,actor,target)
    VALUES('Review Result','Decided',left(_title,80),left(_body,300),coalesce(_url,'/'),_actor,_user);
    PERFORM push_dispatch();
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push to user failed; ERP write kept: %', SQLERRM;
  END;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_is_alert_module(_m text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
 SELECT _m IN ('Old Entry Change','Closing Pending','Document Expiry','Daily Summary','No Entry','Sheet Sync Failed','New Device')
$function$
;
CREATE OR REPLACE FUNCTION public.push_module_label(_t text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
 SELECT CASE _t WHEN 'shop_entries' THEN 'Shop Entry' WHEN 'shop_deliveries' THEN 'Shop Delivery' WHEN 'pt_entries' THEN 'Purchase Tax' WHEN 'daily_closings' THEN 'Daily Closing' WHEN 'employee_entries' THEN 'Employee' WHEN 'employee_expenses' THEN 'My Wallet' WHEN 'company_transactions' THEN 'Company Transaction' WHEN 'shop_sales' THEN 'Wholesale Invoice' WHEN 'pos_payments' THEN 'Customer Payment' WHEN 'sales_returns' THEN 'Sales Return' WHEN 'wholesale_expenses' THEN 'Wholesale Expense' WHEN 'shop_orders' THEN 'Website Order' WHEN 'shop_purchases' THEN 'Wholesale Purchase' ELSE _t END
$function$
;
CREATE OR REPLACE FUNCTION public.push_money(_a numeric)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
 SELECT regexp_replace(to_char(round(coalesce(_a,0),2),'FM999,999,999,990.00'),'\.00$','')||' SAR'
$function$
;
CREATE OR REPLACE FUNCTION public.push_outbox_split_title()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE p int;
BEGIN
  p := position(' · ' in coalesce(NEW.title,''));
  IF p > 1 THEN
    NEW.body := left(trim(substr(NEW.title, p + 3)) || CASE WHEN coalesce(NEW.body,'') <> '' THEN ' · ' || NEW.body ELSE '' END, 300);
    NEW.title := left(trim(substr(NEW.title, 1, p - 1)), 120);
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_shop_entry_title(_n jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE shop text; t text; amt numeric;
BEGIN
 SELECT coalesce(nullif(display_name,''),nullif(name,''),'Shop') INTO shop FROM shops WHERE id=nullif(_n->>'shop_id','')::uuid;
 t:=lower(coalesce(_n->>'entry_type',''));
 amt:=CASE t
  WHEN 'sale' THEN coalesce(nullif(_n->>'cash_sale','')::numeric,0)+coalesce(nullif(_n->>'bank_sale','')::numeric,0)+coalesce(nullif(_n->>'credit_sale','')::numeric,0)
  WHEN 'withdraw' THEN coalesce(nullif(_n->>'withdraw_amount','')::numeric,0)
  WHEN 'expense' THEN coalesce(nullif(_n->>'expense_amount','')::numeric,0)
  WHEN 'purchase' THEN coalesce(nullif(_n->>'purchase_amount','')::numeric,0)
  ELSE coalesce(nullif(_n->>'cash_sale','')::numeric,0)+coalesce(nullif(_n->>'bank_sale','')::numeric,0)+coalesce(nullif(_n->>'credit_sale','')::numeric,0)+coalesce(nullif(_n->>'withdraw_amount','')::numeric,0)+coalesce(nullif(_n->>'expense_amount','')::numeric,0)+coalesce(nullif(_n->>'purchase_amount','')::numeric,0) END;
 RETURN coalesce(shop,'Shop')||' · '||coalesce(nullif(initcap(t),''),'Entry')||' · '||regexp_replace(to_char(round(amt,2),'FM999,999,999,990.00'),'\.00$','')||' SAR';
END $function$
;
CREATE OR REPLACE FUNCTION public.push_title(_t text, _n jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE nm text;
BEGIN
 IF _n IS NULL THEN RETURN NULL; END IF;
 IF _t='shop_entries' THEN RETURN public.push_shop_entry_title(_n);
 ELSIF _t='shop_deliveries' THEN RETURN public.push_delivery_title(_n);
 ELSIF _t='shop_sales' THEN
  SELECT coalesce(nullif(_n->>'customer_name',''),(SELECT c.name FROM pos_customers c WHERE c.id=nullif(_n->>'customer_id','')::uuid),'Customer') INTO nm;
  RETURN nm||' · Sale · '||public.push_money(nullif(_n->>'total','')::numeric);
 ELSIF _t='pos_payments' THEN
  SELECT coalesce((SELECT c.name FROM pos_customers c WHERE c.id=nullif(_n->>'customer_id','')::uuid),'Customer') INTO nm;
  RETURN nm||' · Payment · '||public.push_money(nullif(_n->>'amount','')::numeric);
 ELSIF _t='employee_entries' THEN
  SELECT coalesce((SELECT e.name FROM employees e WHERE e.id=nullif(_n->>'employee_id','')::uuid),'Employee') INTO nm;
  RETURN nm||' · '||coalesce(nullif(initcap(_n->>'entry_type'),''),'Transaction')||' · '||public.push_money(nullif(_n->>'amount','')::numeric);
 ELSIF _t='employee_expenses' THEN
  SELECT coalesce((SELECT e.name FROM employees e WHERE e.id=nullif(_n->>'employee_id','')::uuid),'Employee') INTO nm;
  RETURN nm||' · Wallet'||coalesce(' '||nullif(lower(_n->>'kind'),''),'')||' · '||public.push_money(nullif(_n->>'amount','')::numeric);
 ELSIF _t='pt_entries' THEN
  SELECT coalesce((SELECT p.name FROM purchaser_companies p WHERE p.id=nullif(_n->>'company_id','')::uuid),'Supplier') INTO nm;
  RETURN nm||' · Purchase · '||public.push_money(coalesce(nullif(_n->>'gross_halalas','')::numeric,0)/100);
 ELSIF _t='shop_purchases' THEN
  RETURN coalesce(nullif(_n->>'supplier_name',''),'Supplier')||' · Purchase · '||public.push_money(nullif(_n->>'total','')::numeric);
 END IF;
 RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.push_url(_table text, _id text, _action text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
 SELECT CASE _table
  WHEN 'shop_entries' THEN CASE WHEN _action='Deleted' OR coalesce(_id,'')='' THEN '/shop' ELSE '/shop?detail='||_id END
  WHEN 'shop_deliveries' THEN '/shop'
  WHEN 'pt_entries' THEN '/purchase-tax'
  WHEN 'daily_closings' THEN '/daily-closing'
  WHEN 'employee_entries' THEN '/employees'
  WHEN 'employee_expenses' THEN '/my-expenses'
  WHEN 'company_transactions' THEN '/company-transactions'
  WHEN 'sales_returns' THEN '/sales-return'
  WHEN 'shop_sales' THEN '/store-admin'
  WHEN 'pos_payments' THEN '/store-admin'
  WHEN 'wholesale_expenses' THEN '/store-admin'
  WHEN 'shop_orders' THEN '/store-admin'
  WHEN 'shop_purchases' THEN '/wholesale'
  ELSE '/' END
$function$
;
CREATE OR REPLACE FUNCTION public.pwcopy_reveal(_user uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare k text; s bytea;
begin
  select secret into s from erp_password_copies where user_id = _user;
  if s is null then return null; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'erp_password_copy_key';
  return extensions.pgp_sym_decrypt(s, k);
end $function$
;
CREATE OR REPLACE FUNCTION public.pwcopy_store(_user uuid, _password text, _by uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'erp_password_copy_key';
  insert into erp_password_copies(user_id, secret, set_at, set_by)
  values (_user, extensions.pgp_sym_encrypt(_password, k), now(), _by)
  on conflict (user_id) do update set secret = excluded.secret, set_at = now(), set_by = excluded.set_by;
end $function$
;
CREATE OR REPLACE FUNCTION public.rba_access_of(_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR (_uid <> auth.uid() AND NOT public.rba_can_manage()) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'controlled', public.rba_controlled(_uid),
    'assignments', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', ur.id, 'role_id', r.id, 'role_name', r.name, 'all_shops', ur.all_shops, 'shop_scope', ur.shop_scope,
        'keys', COALESCE((SELECT jsonb_agg(rp.permission_key) FROM public.rba_role_permissions rp WHERE rp.role_id=r.id), '[]'::jsonb),
        'shop_ids', CASE WHEN ur.shop_scope='specific' THEN COALESCE((SELECT jsonb_agg(s.shop_id) FROM public.rba_role_shop_scope s WHERE s.user_role_id=ur.id), '[]'::jsonb) ELSE '[]'::jsonb END,
        'cashier_ids', COALESCE((SELECT jsonb_agg(c.cashier_id) FROM public.rba_role_cashier_scope c WHERE c.user_role_id=ur.id), '[]'::jsonb)))
      FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
      WHERE ur.user_id=_uid AND ur.status='active'), '[]'::jsonb));
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_allows(_uid uuid, _key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true ELSE public.rba_has(_uid,_key) END
$function$
;
CREATE OR REPLACE FUNCTION public.rba_allows_shop(_uid uuid, _key text, _shop uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true ELSE public.rba_has_scoped(_uid,_key,_shop,NULL) END
$function$
;
CREATE OR REPLACE FUNCTION public.rba_assign_basic(_uid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _role uuid;
BEGIN
  SELECT id INTO _role FROM public.rba_roles WHERE name = 'Basic' LIMIT 1;
  IF _role IS NULL OR _uid IS NULL THEN RETURN; END IF;
  IF public.has_role(_uid, 'admin') OR public.has_role(_uid, 'super_admin') THEN RETURN; END IF;
  INSERT INTO public.rba_user_roles (user_id, role_id, status, all_shops, shop_scope)
  SELECT _uid, _role, 'active', false, 'hide'
  WHERE NOT EXISTS (SELECT 1 FROM public.rba_user_roles WHERE user_id = _uid AND role_id = _role);
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_basic_on_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN PERFORM public.rba_assign_basic(NEW.id); RETURN NEW; END $function$
;
CREATE OR REPLACE FUNCTION public.rba_can_manage()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')
$function$
;
CREATE OR REPLACE FUNCTION public.rba_can_read_entry(_uid uuid, _type text, _shop uuid, _created_by uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true
    ELSE public.rba_shop_ok(_uid,_shop) AND (public.rba_has(_uid,'shop.view') OR public.rba_has(_uid,'shop.'||public.rba_entry_section(_type)||'.view')) END
$function$
;
CREATE OR REPLACE FUNCTION public.rba_can_read_entry2(_uid uuid, _type text, _shop uuid, _cashier uuid, _created_by uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true
    ELSE public.rba_entry_ok(_uid, public.rba_entry_section(_type), 'view', _shop, _cashier, _created_by) END
$function$
;
CREATE OR REPLACE FUNCTION public.rba_controlled(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _uid IS NOT NULL
    AND NOT (public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin'))
    AND EXISTS (SELECT 1 FROM public.rba_user_roles WHERE user_id=_uid AND status='active')
$function$
;
CREATE OR REPLACE FUNCTION public.rba_enforce_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE k text; act text;
BEGIN
  act := CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'UPDATE' THEN 'edit' ELSE 'delete' END;
  k := TG_ARGV[0] || '.' || act;
  IF NOT public.rba_allows(auth.uid(), k) THEN
    RAISE EXCEPTION 'Permission denied: you are not allowed to % this record (%)', act, k USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_entry_ok(_uid uuid, _section text, _verb text, _shop uuid, _cashier uuid, _created_by uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id
    WHERE ur.user_id=_uid AND ur.status='active'
      AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)
      AND (
        rp.permission_key = 'shop.'||_section||'.'||_verb||'_all'
        OR (rp.permission_key = 'shop.'||_section||'.'||_verb||'_own' AND _created_by = _uid)
        OR (rp.permission_key = 'shop.'||_section||'.'||_verb||'_assigned' AND _cashier IS NOT NULL AND public.rba_ur_cashier_ok(ur.id, _cashier))
      ))
$function$
;
CREATE OR REPLACE FUNCTION public.rba_entry_section(_t text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE _t WHEN 'sale' THEN 'sale' WHEN 'purchase' THEN 'purchase' WHEN 'expense' THEN 'expense' WHEN 'withdraw' THEN 'withdraw' ELSE _t END
$function$
;
CREATE OR REPLACE FUNCTION public.rba_gate_any_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); act text; i int; ok boolean := false;
BEGIN
  IF uid IS NULL OR NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP='INSERT' THEN act := 'create';
  ELSIF TG_OP='DELETE' OR (COALESCE((to_jsonb(NEW)->>'is_deleted')::boolean,false) AND NOT COALESCE((to_jsonb(OLD)->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSE act := 'edit'; END IF;
  FOR i IN 0..TG_NARGS-1 LOOP
    IF public.rba_has(uid, TG_ARGV[i]||'.'||act) THEN ok := true; EXIT; END IF;
  END LOOP;
  IF NOT ok THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_gate_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); act text; p text := TG_ARGV[0];
BEGIN
  IF uid IS NULL OR NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP='INSERT' THEN act := 'create';
  ELSIF TG_OP='DELETE' OR (COALESCE((to_jsonb(NEW)->>'is_deleted')::boolean,false) AND NOT COALESCE((to_jsonb(OLD)->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSE act := 'edit'; END IF;
  IF NOT public.rba_has(uid, p||'.'||act) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_has(_uid uuid, _key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key=_key
    WHERE ur.user_id=_uid AND ur.status='active')
$function$
;
CREATE OR REPLACE FUNCTION public.rba_has_any_shop_perm(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key LIKE 'shop.%'
    WHERE ur.user_id=_uid AND ur.status='active')
$function$
;
CREATE OR REPLACE FUNCTION public.rba_has_scoped(_uid uuid, _key text, _shop uuid, _cashier uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key=_key
    WHERE ur.user_id=_uid AND ur.status='active'
      AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)
      AND public.rba_ur_cashier_ok(ur.id, _cashier))
$function$
;
CREATE OR REPLACE FUNCTION public.rba_log_account_level()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.user_roles;
BEGIN
  r := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  IF r.role::text NOT IN ('admin','super_admin') THEN RETURN NULL; END IF;
  INSERT INTO public.rba_audit_logs(actor_user_id, target_user_id, action_type, old_value, new_value)
  VALUES (auth.uid(), r.user_id, CASE TG_OP WHEN 'INSERT' THEN 'level_granted' ELSE 'level_removed' END,
    CASE WHEN TG_OP = 'DELETE' THEN jsonb_build_object('level', r.role::text) END,
    CASE WHEN TG_OP = 'INSERT' THEN jsonb_build_object('level', r.role::text) END);
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_log_role_perm_added()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.rba_audit_logs(actor_user_id, role_id, role_name, action_type, new_value)
  SELECT auth.uid(), n.role_id, ro.name, 'role_permissions_added', jsonb_build_object('count', count(*), 'keys', (array_agg(n.permission_key))[1:40])
  FROM new_rows n JOIN public.rba_roles ro ON ro.id = n.role_id WHERE ro.name <> 'Basic' GROUP BY n.role_id, ro.name;
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_log_role_perm_removed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.rba_audit_logs(actor_user_id, role_id, role_name, action_type, old_value)
  SELECT auth.uid(), o.role_id, ro.name, 'role_permissions_removed', jsonb_build_object('count', count(*), 'keys', (array_agg(o.permission_key))[1:40])
  FROM old_rows o JOIN public.rba_roles ro ON ro.id = o.role_id WHERE ro.name <> 'Basic' GROUP BY o.role_id, ro.name;
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_log_roles()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.rba_roles;
BEGIN
  r := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  IF r.name = 'Basic' THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' AND (OLD.name, OLD.status, OLD.description) IS NOT DISTINCT FROM (NEW.name, NEW.status, NEW.description) THEN RETURN NULL; END IF;
  INSERT INTO public.rba_audit_logs(actor_user_id, role_id, role_name, action_type, old_value, new_value)
  VALUES (auth.uid(), CASE WHEN TG_OP='DELETE' THEN NULL ELSE r.id END, r.name,
    CASE TG_OP WHEN 'INSERT' THEN 'role_created' WHEN 'DELETE' THEN 'role_deleted' ELSE 'role_updated' END,
    CASE WHEN TG_OP <> 'INSERT' THEN jsonb_build_object('name',OLD.name,'status',OLD.status) END,
    CASE WHEN TG_OP <> 'DELETE' THEN jsonb_build_object('name',NEW.name,'status',NEW.status) END);
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_log_user_roles()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.rba_user_roles; rn text; act text;
BEGIN
  r := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  SELECT name INTO rn FROM public.rba_roles WHERE id = r.role_id;
  IF rn = 'Basic' THEN RETURN NULL; END IF;
  act := CASE TG_OP WHEN 'INSERT' THEN 'role_assigned' WHEN 'DELETE' THEN 'role_removed' ELSE 'role_changed' END;
  IF TG_OP = 'UPDATE' AND (to_jsonb(OLD) - 'assigned_at') = (to_jsonb(NEW) - 'assigned_at') THEN RETURN NULL; END IF;
  INSERT INTO public.rba_audit_logs(actor_user_id, target_user_id, role_id, role_name, action_type, old_value, new_value)
  VALUES (auth.uid(), r.user_id, r.role_id, rn, act,
    CASE WHEN TG_OP <> 'INSERT' THEN jsonb_build_object('status',OLD.status,'all_shops',OLD.all_shops,'shop_scope',OLD.shop_scope) END,
    CASE WHEN TG_OP <> 'DELETE' THEN jsonb_build_object('status',NEW.status,'all_shops',NEW.all_shops,'shop_scope',NEW.shop_scope) END);
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_read_ok(_prefix text, _created_by uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN auth.uid() IS NULL OR NOT public.rba_controlled(auth.uid()) THEN true
    ELSE public.rba_has(auth.uid(), _prefix||'.view')
      AND (public.rba_has(auth.uid(), _prefix||'.view_all') OR _created_by = auth.uid()) END
$function$
;
CREATE OR REPLACE FUNCTION public.rba_role_shop_scope_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid; v_role text;
BEGIN
  SELECT ur.user_id, r.name INTO v_uid, v_role FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id = ur.role_id
  WHERE ur.id = COALESCE(NEW.user_role_id, OLD.user_role_id);
  IF v_uid IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('rba_user_roles', v_uid, CASE TG_OP WHEN 'INSERT' THEN 'shop_added' ELSE 'shop_removed' END,
    jsonb_build_object('role', v_role, 'shop', (SELECT name FROM public.shops WHERE id = COALESCE(NEW.shop_id, OLD.shop_id))), auth.uid());
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_shop_entries_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP='INSERT' THEN
    IF NOT public.rba_has_scoped(uid, 'shop.'||public.rba_entry_section(NEW.entry_type)||'.create', NEW.shop_id, NEW.cashier_id) THEN
      RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' OR (NEW.is_deleted IS TRUE AND OLD.is_deleted IS NOT TRUE) THEN
    IF NOT public.rba_entry_ok(uid, public.rba_entry_section(OLD.entry_type), 'delete', OLD.shop_id, OLD.cashier_id, OLD.created_by) THEN
      RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     OR (OLD.is_deleted IS TRUE AND NEW.is_deleted IS NOT TRUE)
     OR NOT public.rba_entry_ok(uid, public.rba_entry_section(OLD.entry_type), 'edit', OLD.shop_id, OLD.cashier_id, OLD.created_by)
     OR NOT public.rba_entry_ok(uid, public.rba_entry_section(NEW.entry_type), 'edit', NEW.shop_id, NEW.cashier_id, NEW.created_by)
     OR NOT public.rba_has_scoped(uid, 'shop.'||public.rba_entry_section(NEW.entry_type)||'.view', NEW.shop_id, NEW.cashier_id) AND NOT public.rba_entry_ok(uid, public.rba_entry_section(NEW.entry_type), 'edit', NEW.shop_id, NEW.cashier_id, NEW.created_by) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_shop_ok(_uid uuid, _shop uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    WHERE ur.user_id=_uid AND ur.status='active'
      AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)
      AND EXISTS (SELECT 1 FROM public.rba_role_permissions rp WHERE rp.role_id=r.id AND rp.permission_key LIKE 'shop.%'))
$function$
;
CREATE OR REPLACE FUNCTION public.rba_ur_cashier_ok(_ur uuid, _cashier uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT NOT EXISTS (SELECT 1 FROM public.rba_role_cashier_scope WHERE user_role_id=_ur)
      OR (_cashier IS NOT NULL AND EXISTS (SELECT 1 FROM public.rba_role_cashier_scope WHERE user_role_id=_ur AND cashier_id=_cashier))
$function$
;
CREATE OR REPLACE FUNCTION public.rba_ur_shop_ok(_ur uuid, _all boolean, _shop uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _shop IS NOT NULL AND (_all OR EXISTS (
    SELECT 1 FROM public.rba_role_shop_scope s JOIN public.rba_user_roles ur ON ur.id=s.user_role_id
    WHERE s.user_role_id=_ur AND s.shop_id=_shop AND ur.shop_scope='specific'))
$function$
;
CREATE OR REPLACE FUNCTION public.rba_user_roles_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_role text; v_act text; v_uid uuid := COALESCE(NEW.user_id, OLD.user_id);
BEGIN
  SELECT name INTO v_role FROM public.rba_roles WHERE id = COALESCE(NEW.role_id, OLD.role_id);
  v_act := CASE TG_OP WHEN 'INSERT' THEN 'role_assigned' WHEN 'DELETE' THEN 'role_removed'
    ELSE CASE WHEN NEW.status IS DISTINCT FROM OLD.status THEN 'role_' || NEW.status ELSE 'shop_scope_changed' END END;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('rba_user_roles', v_uid, v_act, jsonb_build_object(
    'role', v_role, 'user_id', v_uid,
    'employee', (SELECT name FROM public.employees WHERE user_id = v_uid AND NOT is_deleted LIMIT 1),
    'previous', CASE WHEN TG_OP <> 'INSERT' THEN jsonb_build_object('status', OLD.status, 'shop_scope', OLD.shop_scope) END,
    'new', CASE WHEN TG_OP <> 'DELETE' THEN jsonb_build_object('status', NEW.status, 'shop_scope', NEW.shop_scope) END), auth.uid());
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_user_roles_scope_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.all_shops := (NEW.shop_scope = 'all_view');
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.rba_vault_key(_cap text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT 'important_papers.' || CASE _cap
    WHEN 'add_documents' THEN 'documents.create' WHEN 'edit_documents' THEN 'documents.edit' WHEN 'delete_documents' THEN 'documents.delete'
    WHEN 'download' THEN 'documents.download' WHEN 'share' THEN 'documents.share'
    WHEN 'view_transactions' THEN 'transactions_view' WHEN 'add_transactions' THEN 'transactions_create'
    WHEN 'edit_transactions' THEN 'transactions_edit' WHEN 'manage_categories' THEN 'categories_manage'
    WHEN 'manage_folders' THEN 'folders_manage' ELSE _cap END
$function$
;
CREATE OR REPLACE FUNCTION public.reapply_stock_count(_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_status text;
  v_shop uuid;
  v_applied boolean;
  v_rows integer := 0;
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(v_uid, 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;

  SELECT status, shop_id, stock_applied
    INTO v_status, v_shop, v_applied
  FROM public.stock_count_sessions
  WHERE id = _session_id AND COALESCE(is_deleted,false) = false
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_status <> 'approved' THEN RAISE EXCEPTION 'Only approved sessions can be re-applied'; END IF;
  IF COALESCE(v_applied,false) THEN RAISE EXCEPTION 'Stock already applied for this session'; END IF;
  IF NOT public.user_can_access_shop(v_uid, v_shop) THEN RAISE EXCEPTION 'Not authorized'; END IF;

  FOR r IN
    SELECT i.product_id, i.physical_qty
    FROM public.stock_count_items i
    WHERE i.session_id = _session_id
      AND i.physical_qty IS NOT NULL
  LOOP
    UPDATE public.shop_products
      SET stock = r.physical_qty,
          updated_at = now()
    WHERE id = r.product_id;
    v_rows := v_rows + 1;
  END LOOP;

  UPDATE public.stock_count_sessions
    SET stock_applied = true,
        stock_applied_at = now(),
        stock_applied_by = v_uid,
        updated_at = now()
  WHERE id = _session_id;

  RETURN jsonb_build_object('applied', v_rows);
END $function$
;
CREATE OR REPLACE FUNCTION public.refresh_stock_count_progress(_session_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_counted integer;
  v_total integer;
BEGIN
  SELECT COUNT(*), COUNT(physical_qty) INTO v_total, v_counted
  FROM public.stock_count_items
  WHERE session_id = _session_id;

  UPDATE public.stock_count_sessions
     SET counted_products = COALESCE(v_counted, 0),
         total_products = COALESCE(v_total, total_products),
         status = CASE
           WHEN status = 'approved' THEN status
           WHEN COALESCE(v_total, 0) > 0 AND COALESCE(v_counted, 0) >= COALESCE(v_total, 0) THEN 'completed'
           ELSE 'in_progress'
         END,
         updated_at = now()
   WHERE id = _session_id;
END $function$
;
CREATE OR REPLACE FUNCTION public.reset_failed_login()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  UPDATE public.profiles
    SET failed_login_count = 0, last_failed_at = NULL
  WHERE id = auth.uid();
$function$
;
CREATE OR REPLACE FUNCTION public.reset_stock_count_session(_session_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
  v_shop uuid;
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT status, shop_id INTO v_status, v_shop
    FROM public.stock_count_sessions
   WHERE id = _session_id AND COALESCE(is_deleted,false)=false FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_status = 'approved' THEN RAISE EXCEPTION 'Cannot reset an ended session'; END IF;
  IF NOT public.user_can_access_shop(v_uid, v_shop) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN public.start_stock_count_session(_session_id);
END $function$
;
CREATE OR REPLACE FUNCTION public.restore_backup_table(_schema text, _table text, _rows jsonb, _clear boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer;
begin
  if not exists (select 1 from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname=_schema and c.relname=_table and c.relkind='r') then
    raise exception 'Unknown table %.%', _schema, _table;
  end if;
  -- Triggers (audit, sync outbox, permission gates) must not fire while old data is loaded back.
  execute format('alter table %I.%I disable trigger user', _schema, _table);
  begin
    if _clear then execute format('delete from %I.%I', _schema, _table); end if;
    execute format('insert into %I.%I select * from jsonb_populate_recordset(null::%I.%I, $1) on conflict do nothing', _schema, _table, _schema, _table) using _rows;
    get diagnostics n = row_count;
  exception when others then
    execute format('alter table %I.%I enable trigger user', _schema, _table);
    raise;
  end;
  execute format('alter table %I.%I enable trigger user', _schema, _table);
  return n;
end $function$
;
CREATE OR REPLACE FUNCTION public.restore_candidates(_tables text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t text; n bigint; res jsonb := '{}'::jsonb;
BEGIN
  FOREACH t IN ARRAY _tables LOOP
    BEGIN
      PERFORM public.wipe_guard(ARRAY[t]);
      EXECUTE format('select count(*) from public.%I', t) INTO n;
      res := res || jsonb_build_object(t, n);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END LOOP;
  RETURN res;
END $function$
;
CREATE OR REPLACE FUNCTION public.restore_order()
 RETURNS TABLE(table_name text, depth integer)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with recursive t as (
    select c.oid, c.relname from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relname not like '\_%'
  ), edges as (
    select f.conrelid as child, f.confrelid as parent from pg_constraint f
    where f.contype='f' and f.connamespace='public'::regnamespace and f.conrelid <> f.confrelid
  ), d(oid, depth, path) as (
    select oid, 0, array[oid] from t where not exists (select 1 from edges e where e.child = t.oid)
    union all
    select e.child, d.depth + 1, d.path || e.child from d join edges e on e.parent = d.oid where not e.child = any(d.path) and d.depth < 30
  )
  select t.relname::text, coalesce(max(d.depth), 0)::int from t left join d on d.oid = t.oid group by t.relname order by 2, 1
$function$
;
CREATE OR REPLACE FUNCTION public.restore_record(_table_name text, _record_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF NOT public.is_soft_deletable_table(_table_name) THEN RAISE EXCEPTION 'Table not restorable: %', _table_name; END IF;
  EXECUTE format('UPDATE public.%I SET is_deleted=false, deleted_at=null, deleted_by=null WHERE id=$1 AND is_deleted=true', _table_name) USING _record_id;
END $function$
;
CREATE OR REPLACE FUNCTION public.restore_tables(_data jsonb, _tables text[], _replace boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t text; cols text; n bigint; res jsonb := '{}'::jsonb; seq record;
BEGIN
  IF coalesce(array_length(_tables,1),0) = 0 THEN RAISE EXCEPTION 'Nothing selected'; END IF;
  PERFORM public.wipe_guard(_tables);
  SET LOCAL session_replication_role = replica;
  FOREACH t IN ARRAY _tables LOOP
    IF jsonb_typeof(_data->t) IS DISTINCT FROM 'array' THEN CONTINUE; END IF;
    SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum) INTO cols
      FROM pg_attribute a WHERE a.attrelid = format('public.%I', t)::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '';
    IF _replace THEN EXECUTE format('DELETE FROM public.%I', t); END IF;
    EXECUTE format('INSERT INTO public.%1$I (%2$s) OVERRIDING SYSTEM VALUE SELECT %2$s FROM jsonb_populate_recordset(null::public.%1$I, $1) ON CONFLICT DO NOTHING', t, cols) USING (_data->t);
    GET DIAGNOSTICS n = ROW_COUNT;
    res := res || jsonb_build_object(t, n);
    FOR seq IN SELECT a.attname, pg_get_serial_sequence(format('public.%I', t), a.attname) AS s FROM pg_attribute a
               WHERE a.attrelid = format('public.%I', t)::regclass AND a.attnum > 0 AND NOT a.attisdropped
                 AND (a.attidentity <> '' OR EXISTS (SELECT 1 FROM pg_attrdef d WHERE d.adrelid=a.attrelid AND d.adnum=a.attnum AND pg_get_expr(d.adbin,d.adrelid) LIKE 'nextval%')) LOOP
      IF seq.s IS NOT NULL THEN EXECUTE format('SELECT setval(%L, greatest(coalesce((SELECT max(%I) FROM public.%I),0),1), (SELECT count(*)>0 FROM public.%I))', seq.s, seq.attname, t, t); END IF;
    END LOOP;
  END LOOP;
  RETURN res;
END $function$
;
CREATE OR REPLACE FUNCTION public.review_approval_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE who text; shop text; d date; body text;
BEGIN
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id = NEW.requested_by;
  body := coalesce(who,'Someone') || ' asks to ' || NEW.action || coalesce(' · ' || NEW.entry_type,'');
  IF NEW.action = 'reopen' AND NEW.entry_type = 'purchase_tax_day' THEN
    SELECT s.name, l.business_date INTO shop, d FROM pt_daily_ledgers l LEFT JOIN shops s ON s.id = l.shop_id WHERE l.id = NEW.entry_id;
    body := coalesce(who,'Someone') || ' asks to reopen the closed day · ' || coalesce(shop,'') || ' ' || coalesce(to_char(d,'DD Mon'),'') || ' — ' || left(coalesce(NEW.reason,''), 120);
  END IF;
  BEGIN PERFORM public.push_enqueue_t('Review Needed','Created','Review needed', body, '/approvals', NEW.requested_by);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'review push failed: %', SQLERRM; END;
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.review_decide_supplier(_req uuid, _approve boolean, _note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r review_requests; oldv jsonb;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can decide'; END IF;
  SELECT * INTO r FROM review_requests WHERE id = _req AND kind = 'supplier' AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE review_requests SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, decided_by = auth.uid(), decided_at = now(), note = left(_note, 300) WHERE id = _req;
  PERFORM set_config('app.review_bypass', '1', true);
  PERFORM set_config('app.review_flag', '', true);
  IF NOT _approve AND r.action IN ('edit','delete') AND r.changes IS NOT NULL THEN
    SELECT jsonb_object_agg(key, value->'old') INTO oldv FROM jsonb_each(r.changes);
    EXECUTE format('UPDATE purchaser_companies p SET %s FROM (SELECT * FROM jsonb_populate_record(null::purchaser_companies, $1)) x WHERE p.id = $2',
      (SELECT string_agg(format('%I = x.%I', k, k), ', ') FROM jsonb_object_keys(oldv) k)) USING oldv, r.ref_id;
    UPDATE purchaser_companies SET review_status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(_note, 300) WHERE id = r.ref_id;
  ELSE
    UPDATE purchaser_companies SET review_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(_note, 300) WHERE id = r.ref_id;
  END IF;
  PERFORM set_config('app.review_bypass', '', true);
  PERFORM public.push_enqueue_to(r.requested_by,
    CASE WHEN _approve THEN 'Approved ✅' ELSE 'Rejected ❌' END,
    coalesce(r.title,'Supplier') || CASE WHEN _approve THEN ' — approved by admin.' ELSE ' — rejected' ||
      CASE WHEN r.action IN ('edit','delete') THEN ' and changes undone.' ELSE '.' END END ||
      CASE WHEN nullif(_note,'') IS NOT NULL THEN ' Note: ' || left(_note,120) ELSE '' END,
    '/purchase-tax', auth.uid());
END $function$
;
CREATE OR REPLACE FUNCTION public.review_supplier_pending()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE who text; d text; rid uuid; act text; ch jsonb; ex jsonb; merged jsonb;
  skip2 text[] := ARRAY['updated_at','updated_by','review_status','reviewed_by','reviewed_at','review_note','review_reason','name_norm','code_norm'];
BEGIN
  act := nullif(current_setting('app.review_flag', true), '');
  IF act IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.review_flag', '', true);
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value)) INTO ch
      FROM jsonb_each(to_jsonb(NEW)) n JOIN jsonb_each(to_jsonb(OLD)) o USING (key)
     WHERE n.value IS DISTINCT FROM o.value AND n.key <> ALL (skip2);
    IF ch IS NULL THEN RETURN NULL; END IF;
  END IF;
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id = coalesce(NEW.updated_by, NEW.created_by, auth.uid());
  d := CASE act WHEN 'create' THEN 'New supplier' WHEN 'edit' THEN 'Supplier edited' ELSE 'Supplier deactivated' END || ' · ' || coalesce(who,'someone');
  SELECT id, changes INTO rid, ex FROM review_requests WHERE kind='supplier' AND ref_id=NEW.id AND status='pending' LIMIT 1;
  IF rid IS NULL THEN
    INSERT INTO review_requests(kind, ref_id, title, detail, requested_by, action, reason, changes)
    VALUES ('supplier', NEW.id, NEW.name, d, coalesce(NEW.updated_by, NEW.created_by, auth.uid()), act, NEW.review_reason, ch);
  ELSE
    IF ex IS NOT NULL AND ch IS NOT NULL THEN
      SELECT jsonb_object_agg(k, CASE WHEN ex ? k AND ch ? k THEN jsonb_build_object('old', ex->k->'old', 'new', ch->k->'new') WHEN ch ? k THEN ch->k ELSE ex->k END) INTO merged
        FROM jsonb_object_keys(ex || ch) k;
    ELSE merged := coalesce(ch, ex); END IF;
    UPDATE review_requests SET title = NEW.name, detail = d, reason = coalesce(NEW.review_reason, reason), changes = merged WHERE id = rid;
  END IF;
  BEGIN PERFORM public.push_enqueue_t('Review Needed','Created','Review needed', NEW.name || ' · ' || d || coalesce(' · ' || NEW.review_reason, ''), '/approvals', coalesce(NEW.updated_by, NEW.created_by));
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'review push failed: %', SQLERRM; END;
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.sc_items_freeze_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.frozen_qty IS DISTINCT FROM OLD.frozen_qty
     OR NEW.product_id <> OLD.product_id
     OR NEW.session_id <> OLD.session_id THEN
    RAISE EXCEPTION 'Frozen stock count fields are immutable';
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.sd_can(_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((public.sd_perm(_key))::text = 'true', false)
$function$
;
CREATE OR REPLACE FUNCTION public.sd_enforce_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _u uuid := auth.uid();
  _it jsonb; _pid uuid; _price numeric; _list numeric; _stock numeric; _qty numeric; _ld numeric;
  _max numeric; _sub numeric; _free numeric; _gross numeric; _itemdisc numeric;
BEGIN
  IF NOT public.sd_is_restricted(_u) THEN RETURN COALESCE(NEW, OLD); END IF;

  IF TG_TABLE_NAME = 'shop_sales' THEN
    IF TG_OP = 'UPDATE' THEN
      -- Status / due bookkeeping from returns and payments is not an invoice edit.
      IF NEW.items IS NOT DISTINCT FROM OLD.items AND NEW.total IS NOT DISTINCT FROM OLD.total
         AND NEW.discount IS NOT DISTINCT FROM OLD.discount AND NEW.txn_date IS NOT DISTINCT FROM OLD.txn_date
         AND NEW.is_deleted IS NOT DISTINCT FROM OLD.is_deleted
         AND COALESCE(NEW.due_amount,0) <= COALESCE(OLD.due_amount,0) THEN
        RETURN NEW;
      END IF;
      IF NEW.is_deleted AND NOT COALESCE(OLD.is_deleted,false) THEN
        IF NOT public.sd_can('allow_invoice_delete') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to delete invoices'; END IF;
        RETURN NEW;
      END IF;
      IF NOT public.sd_can('allow_invoice_edit') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to edit invoices'; END IF;
    END IF;
    IF NEW.txn_date < (timezone('Asia/Riyadh', now()))::date AND NOT public.sd_can('allow_backdated') THEN
      RAISE EXCEPTION 'Permission denied: backdated sales are not allowed';
    END IF;
    IF COALESCE(NEW.due_amount,0) > 0.009 AND NOT public.sd_can('allow_credit_sale') THEN
      RAISE EXCEPTION 'Permission denied: credit / due sales are not allowed. Full payment is required';
    END IF;
    _max := COALESCE((public.sd_perm('max_discount_pct'))::text::numeric, 0);
    _sub := 0; _gross := 0; _itemdisc := 0;
    FOR _it IN SELECT * FROM jsonb_array_elements(COALESCE(NEW.items,'[]'::jsonb)) LOOP
      _price := COALESCE((_it->>'price')::numeric, 0);
      _qty := COALESCE((_it->>'qty')::numeric, 0);
      _free := COALESCE((_it->>'free_qty')::numeric, 0);
      _ld := COALESCE((_it->>'discount')::numeric, 0);
      IF _free < 0 OR _free > _qty THEN
        RAISE EXCEPTION 'Free quantity must be between 0 and the item quantity (%)', _it->>'name';
      END IF;
      IF _free > 0 AND NOT public.sd_can('allow_free_products') THEN
        RAISE EXCEPTION 'Permission denied: free products are not allowed (%)', _it->>'name';
      END IF;
      IF _price <= 0 AND NOT public.sd_can('allow_free_products') THEN
        RAISE EXCEPTION 'Permission denied: free products are not allowed (%)', _it->>'name';
      END IF;
      _sub := _sub + (_qty - _free) * _price;
      _gross := _gross + (_qty - _free) * _price;
      _itemdisc := _itemdisc + _ld;
      BEGIN _pid := NULLIF(_it->>'product_id','')::uuid; EXCEPTION WHEN others THEN _pid := NULL; END;
      IF _pid IS NOT NULL THEN
        SELECT price, stock INTO _list, _stock FROM public.shop_products WHERE id = _pid;
        IF _list IS NOT NULL AND _price > 0 AND abs(_price - _list) > 0.009 AND NOT public.sd_can('allow_price_change') THEN
          RAISE EXCEPTION 'Permission denied: sale price change is not allowed (%)', _it->>'name';
        END IF;
        IF TG_OP = 'INSERT' AND _stock IS NOT NULL AND _qty > _stock AND NOT public.sd_can('allow_negative_stock') THEN
          RAISE EXCEPTION 'Not enough stock for % (available %)', _it->>'name', _stock;
        END IF;
      END IF;
    END LOOP;
    IF abs(COALESCE(NEW.subtotal,0) - _sub) > 0.05 THEN
      RAISE EXCEPTION 'Invoice subtotal does not match the items';
    END IF;
    IF (_itemdisc + COALESCE(NEW.discount,0)) > 0.009
       AND (_gross <= 0 OR (_itemdisc + COALESCE(NEW.discount,0)) / _gross * 100 > _max + 0.0001) THEN
      RAISE EXCEPTION 'Discount exceeds the maximum allowed (% %%)', _max;
    END IF;
  ELSIF TG_TABLE_NAME = 'pos_customers' THEN
    IF TG_OP = 'INSERT' AND NOT public.sd_can('allow_customer_create') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to create customers'; END IF;
    IF TG_OP = 'UPDATE' AND NOT public.sd_can('allow_customer_edit') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to edit customers'; END IF;
  ELSIF TG_TABLE_NAME = 'pos_payments' THEN
    IF TG_OP = 'INSERT' AND NEW.sale_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.wholesale_expenses we WHERE we.id = NEW.wh_expense_id AND we.paid_from = 'customer' AND we.customer_id = NEW.customer_id AND we.amount = NEW.amount AND NOT we.is_deleted) AND NOT public.sd_can('allow_due_collection') THEN
      RAISE EXCEPTION 'Permission denied: you are not allowed to collect dues';
    END IF;
  ELSIF TG_TABLE_NAME = 'employee_expenses' THEN
    IF TG_OP IN ('INSERT','UPDATE') AND NOT public.sd_can('allow_expense') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to add expenses'; END IF;
  ELSIF TG_TABLE_NAME = 'sales_returns' THEN
    IF NOT public.sd_can('allow_sales_return') THEN RAISE EXCEPTION 'Permission denied: sales returns are not allowed'; END IF;
    IF NEW.sale_id IS NULL AND NOT public.sd_can('allow_return_without_invoice') THEN RAISE EXCEPTION 'Permission denied: returns without an invoice are not allowed'; END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;
CREATE OR REPLACE FUNCTION public.sd_is_restricted(_u uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _u IS NOT NULL AND public.has_sales_delivery_role(_u)
    AND NOT public.has_role(_u,'admin') AND NOT public.has_role(_u,'super_admin') AND NOT public.has_role(_u,'manager')
$function$
;
CREATE OR REPLACE FUNCTION public.sd_log_settings_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.sales_delivery_permissions IS DISTINCT FROM OLD.sales_delivery_permissions THEN
    INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by, changed_at)
    VALUES ('sales_delivery_permissions', '00000000-0000-0000-0000-000000000001', 'update',
      jsonb_build_object('old', OLD.sales_delivery_permissions, 'new', NEW.sales_delivery_permissions), auth.uid(), now());
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.sd_perm(_key text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT sales_delivery_permissions -> _key FROM public.app_settings ORDER BY id LIMIT 1),
    ('{"allow_price_change":false,"max_discount_pct":0,"allow_negative_stock":false,"allow_credit_sale":false,
       "allow_customer_create":true,"allow_customer_edit":false,"allow_invoice_edit":false,"allow_invoice_delete":false,
       "allow_backdated":false,"allow_sales_return":false,"allow_return_without_invoice":false,"allow_free_products":false,
       "view_purchase_rate":false,"view_other_sales":false,"allow_expense":false,"allow_due_collection":true}'::jsonb) -> _key)
$function$
;
CREATE OR REPLACE FUNCTION public.selected_attachment_matches(_url text, _bucket text, _name text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
SELECT _url=_name OR split_part(split_part(_url,'/object/public/'||_bucket||'/',2),'?',1)=_name OR split_part(split_part(_url,'/object/sign/'||_bucket||'/',2),'?',1)=_name;
$function$
;
CREATE OR REPLACE FUNCTION public.selected_attachment_parent_read(_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
SELECT auth.uid() IS NOT NULL AND (
 EXISTS(SELECT 1 FROM public.shop_entries e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name) AND public.user_can_access_shop(auth.uid(),e.shop_id)) OR
 EXISTS(SELECT 1 FROM public.employees e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.employee_entries e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.employee_expenses e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.overview_entries e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.shop_purchases e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name) AND public.selected_module_read('store-admin',ARRAY['wholesale.purchase.view']) AND public.rba_read_ok('wholesale.purchase',e.created_by))
); $function$
;
CREATE OR REPLACE FUNCTION public.selected_module_read(_page text, _keys text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT auth.uid() IS NOT NULL AND (
 public.rba_can_manage() OR CASE WHEN public.rba_controlled(auth.uid()) THEN EXISTS(SELECT 1 FROM unnest(_keys) k WHERE public.rba_has(auth.uid(),k)) ELSE
 public.has_role(auth.uid(),'manager') OR EXISTS(SELECT 1 FROM public.user_page_access p WHERE p.user_id=auth.uid() AND p.page_key=_page) OR EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=auth.uid() AND (
 (_page IN ('summary','reports') AND u.role IN ('staff','accountant')) OR
 (_page='daily-closing' AND u.role='accountant') OR
 (_page='store-admin' AND u.role IN ('deliveryman','sales_delivery')) OR
 (_page='shop' AND u.role IN ('cashier','staff')) OR
 (_page='salesman' AND u.role='salesman')
 )) END
); $function$
;
CREATE OR REPLACE FUNCTION public.set_activity_retention(_days integer)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins' USING ERRCODE='42501'; END IF;
  IF _days IS NULL OR _days < 0 OR _days > 3650 THEN RAISE EXCEPTION 'Days must be 0 (forever) to 3650'; END IF;
  UPDATE public.activity_retention SET days=_days, updated_at=now(), updated_by=auth.uid() WHERE id=1;
  RETURN public.purge_activity_log();
END $function$
;
CREATE OR REPLACE FUNCTION public.set_ai_scans_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $function$
;
CREATE OR REPLACE FUNCTION public.set_company_aliases_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $function$
;
CREATE OR REPLACE FUNCTION public.set_company_opening_pin(new_pin text, old_pin text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare r public.company_opening%rowtype;
begin
  if not public.has_role(auth.uid(), 'super_admin') then raise exception 'Only Super Admin'; end if;
  if new_pin is null or length(new_pin) < 8 or new_pin !~ '[A-Za-z]' or new_pin !~ '[0-9]' then
    raise exception 'Password must be at least 8 characters with letters and numbers';
  end if;
  select * into r from public.company_opening where id = 1 for update;
  if r.locked_until is not null and r.locked_until > now() then raise exception 'Locked. Try again later'; end if;
  if r.pin_hash is not null then
    if old_pin is null or crypt(old_pin, r.pin_hash) <> r.pin_hash then
      update public.company_opening set failed_attempts = failed_attempts + 1,
        locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end,
        failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end where id = 1;
      raise exception 'Current password is wrong';
    end if;
  end if;
  update public.company_opening set pin_hash = crypt(new_pin, gen_salt('bf', 10)), failed_attempts = 0, locked_until = null,
    updated_by = auth.uid(), updated_at = now() where id = 1;
end $function$
;
CREATE OR REPLACE FUNCTION public.set_erp_user_password(_user_id uuid, _password text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'User is required';
  END IF;
  IF _password IS NULL OR length(_password) < 1 OR length(_password) > 128 THEN
    RAISE EXCEPTION 'Password must be 1 to 128 characters';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id) THEN
    RAISE EXCEPTION 'User profile not found';
  END IF;

  INSERT INTO public.erp_user_credentials (user_id, password_hash, updated_at, updated_by)
  VALUES (_user_id, extensions.crypt(_password, extensions.gen_salt('bf')), now(), auth.uid())
  ON CONFLICT (user_id) DO UPDATE
    SET password_hash = EXCLUDED.password_hash,
        updated_at = now(),
        updated_by = auth.uid();
END;
$function$
;
CREATE OR REPLACE FUNCTION public.settings_force_logout(_user uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare n int;
begin
  delete from auth.sessions where user_id = _user;
  get diagnostics n = row_count;
  return n;
end $function$
;
CREATE OR REPLACE FUNCTION public.settings_security_users()
 RETURNS TABLE(user_id uuid, email text, full_name text, last_sign_in_at timestamp with time zone, sessions integer, last_agent text, last_ip text, last_active timestamp with time zone, failed_logins integer, last_failed_at timestamp with time zone, banned boolean, devices jsonb, has_password_copy boolean)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select u.id, u.email::text, p.full_name::text, u.last_sign_in_at,
    (select count(*)::int from auth.sessions s where s.user_id=u.id),
    (select s.user_agent::text from auth.sessions s where s.user_id=u.id order by coalesce(s.refreshed_at, s.updated_at, s.created_at) desc limit 1),
    (select s.ip::text from auth.sessions s where s.user_id=u.id order by coalesce(s.refreshed_at, s.updated_at, s.created_at) desc limit 1),
    greatest(p.last_active_at, (select max(coalesce(s.refreshed_at, s.updated_at, s.created_at)) from auth.sessions s where s.user_id=u.id), u.last_sign_in_at),
    coalesce(p.failed_login_count,0)::int, p.last_failed_at,
    (u.banned_until is not null and u.banned_until > now()),
    coalesce((select jsonb_agg(jsonb_build_object('agent', s.user_agent, 'ip', s.ip::text, 'since', s.created_at, 'last', coalesce(s.refreshed_at, s.updated_at, s.created_at)) order by coalesce(s.refreshed_at, s.updated_at, s.created_at) desc) from auth.sessions s where s.user_id=u.id), '[]'::jsonb),
    exists(select 1 from public.erp_password_copies c where c.user_id=u.id)
  from auth.users u left join public.profiles p on p.id = u.id
  order by 8 desc nulls last;
$function$
;
CREATE OR REPLACE FUNCTION public.settings_storage_report()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'storage'
AS $function$
  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'tables', coalesce((select jsonb_agg(t order by (t->>'bytes')::bigint desc) from (
        select jsonb_build_object('name', c.relname, 'bytes', pg_total_relation_size(c.oid), 'rows', greatest(c.reltuples,0)::bigint) t
        from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and c.relkind='r' order by pg_total_relation_size(c.oid) desc limit 12) x), '[]'::jsonb),
    'buckets', coalesce((select jsonb_agg(jsonb_build_object('name', bucket_id, 'files', files, 'bytes', bytes) order by bytes desc) from (
        select bucket_id, count(*) files, coalesce(sum((metadata->>'size')::bigint),0) bytes from storage.objects group by bucket_id) b), '[]'::jsonb)
  );
$function$
;
CREATE OR REPLACE FUNCTION public.shop_ad_track(_ad_id uuid, _kind text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  UPDATE public.shop_ads
  SET view_count  = view_count  + CASE WHEN _kind = 'view'  THEN 1 ELSE 0 END,
      click_count = click_count + CASE WHEN _kind = 'click' THEN 1 ELSE 0 END
  WHERE id = _ad_id;
$function$
;
CREATE OR REPLACE FUNCTION public.shop_credit_balance(_shop uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce((select opening_credit from shops where id = _shop), 0)
       + coalesce((select sum(coalesce(credit_sale,0)) - sum(coalesce(due_receivable,0))
                   from shop_entries where shop_id = _shop and coalesce(is_deleted,false) = false), 0);
$function$
;
CREATE OR REPLACE FUNCTION public.shop_purchases_sync_supplier()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_name text;
BEGIN
  v_name := NULLIF(trim(COALESCE(NEW.supplier_name, '')), '');
  IF v_name IS NULL THEN
    RETURN NEW;
  END IF;

  -- Skip if a matching supplier/mixed party already exists (case-insensitive)
  IF EXISTS (
    SELECT 1 FROM public.parties
     WHERE COALESCE(is_deleted, false) = false
       AND party_type IN ('supplier','mixed')
       AND lower(name) = lower(v_name)
  ) THEN
    -- Optionally fill missing phone on the existing party
    UPDATE public.parties
       SET phone = COALESCE(NULLIF(phone, ''), NEW.supplier_mobile)
     WHERE COALESCE(is_deleted, false) = false
       AND party_type IN ('supplier','mixed')
       AND lower(name) = lower(v_name)
       AND (phone IS NULL OR phone = '')
       AND NEW.supplier_mobile IS NOT NULL;
    RETURN NEW;
  END IF;

  INSERT INTO public.parties (name, party_type, phone, created_by)
  VALUES (v_name, 'supplier', NULLIF(trim(COALESCE(NEW.supplier_mobile,'')), ''), NEW.created_by);

  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.shops_touch_updated()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.soft_delete_record(_table_name text, _record_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF NOT public.is_soft_deletable_table(_table_name) THEN RAISE EXCEPTION 'Table not soft deletable: %', _table_name; END IF;
  EXECUTE format('UPDATE public.%I SET is_deleted=true, deleted_at=now(), deleted_by=$1 WHERE id=$2 AND is_deleted=false', _table_name) USING auth.uid(), _record_id;
END $function$
;
CREATE OR REPLACE FUNCTION public.start_stock_count_session(_session_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_count integer;
BEGIN
  DELETE FROM public.stock_count_items WHERE session_id = _session_id;

  INSERT INTO public.stock_count_items
    (session_id, product_id, barcode, name, category, purchase_price, frozen_qty)
  SELECT _session_id,
         p.id,
         NULLIF(p.barcode,''),
         p.name,
         NULL,
         COALESCE(p.purchase_price, 0),
         COALESCE(p.stock, 0)
  FROM public.shop_products p
  WHERE COALESCE(p.is_deleted, false) = false;

  SELECT count(*) INTO v_count FROM public.stock_count_items WHERE session_id = _session_id;

  UPDATE public.stock_count_sessions
     SET total_products = v_count,
         counted_products = 0,
         updated_at = now()
   WHERE id = _session_id;

  RETURN v_count;
END $function$
;
CREATE OR REPLACE FUNCTION public.stock_count_items_page(_session_id uuid, _limit integer DEFAULT 100, _offset integer DEFAULT 0, _filter text DEFAULT 'all'::text, _search text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, session_id uuid, product_id uuid, barcode text, name text, category text, purchase_price numeric, frozen_qty numeric, physical_qty numeric, counted_at timestamp with time zone, counted_by uuid, total_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_shop uuid;
  v_limit integer := LEAST(GREATEST(COALESCE(_limit, 100), 1), 100);
  v_offset integer := GREATEST(COALESCE(_offset, 0), 0);
  v_filter text := COALESCE(NULLIF(_filter, ''), 'all');
  v_search text := NULLIF(TRIM(COALESCE(_search, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT s.shop_id INTO v_shop
  FROM public.stock_count_sessions s
  WHERE s.id = _session_id AND COALESCE(s.is_deleted, false) = false;

  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.user_can_access_shop(auth.uid(), v_shop) THEN
    RAISE EXCEPTION 'Not authorized for this shop';
  END IF;

  RETURN QUERY
  WITH filtered AS (
    SELECT i.*
    FROM public.stock_count_items i
    WHERE i.session_id = _session_id
      AND (
        v_filter = 'all'
        OR (v_filter = 'counted' AND i.physical_qty IS NOT NULL)
        OR (v_filter = 'not_counted' AND i.physical_qty IS NULL)
        OR (v_filter = 'diff' AND i.physical_qty IS NOT NULL AND i.physical_qty <> i.frozen_qty)
        OR (v_filter = 'pos' AND i.physical_qty IS NOT NULL AND i.physical_qty > i.frozen_qty)
        OR (v_filter = 'neg' AND i.physical_qty IS NOT NULL AND i.physical_qty < i.frozen_qty)
        OR (v_filter = 'nodiff' AND i.physical_qty IS NOT NULL AND i.physical_qty = i.frozen_qty)
      )
      AND (
        v_search IS NULL
        OR i.name ILIKE '%' || v_search || '%'
        OR COALESCE(i.barcode,'') ILIKE '%' || v_search || '%'
      )
  ), counted AS (
    SELECT count(*)::bigint AS n FROM filtered
  )
  SELECT f.id, f.session_id, f.product_id, f.barcode, f.name, f.category, f.purchase_price,
         f.frozen_qty, f.physical_qty, f.counted_at, f.counted_by,
         (SELECT n FROM counted)
  FROM filtered f
  ORDER BY f.name ASC
  LIMIT v_limit OFFSET v_offset;
END $function$
;
CREATE OR REPLACE FUNCTION public.stock_count_summary(_session_id uuid)
 RETURNS TABLE(total bigint, counted bigint, diff_count bigint, missing_qty numeric, extra_qty numeric, diff_value numeric, prev_total_qty numeric, curr_total_qty numeric, prev_total_value numeric, curr_total_value numeric, extra_products bigint, missing_products bigint, nodiff_products bigint, extra_value numeric, missing_value numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_shop uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT s.shop_id INTO v_shop
  FROM public.stock_count_sessions s
  WHERE s.id = _session_id AND COALESCE(s.is_deleted, false) = false;

  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.user_can_access_shop(auth.uid(), v_shop) THEN
    RAISE EXCEPTION 'Not authorized for this shop';
  END IF;

  RETURN QUERY
  SELECT
    COUNT(*)::bigint,
    COUNT(i.physical_qty)::bigint,
    COUNT(*) FILTER (WHERE i.physical_qty IS NOT NULL AND i.physical_qty <> i.frozen_qty)::bigint,
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL AND i.physical_qty < i.frozen_qty THEN i.frozen_qty - i.physical_qty ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL AND i.physical_qty > i.frozen_qty THEN i.physical_qty - i.frozen_qty ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL THEN (i.physical_qty - i.frozen_qty) * COALESCE(i.purchase_price, 0) ELSE 0 END), 0),
    COALESCE(SUM(i.frozen_qty), 0),
    COALESCE(SUM(COALESCE(i.physical_qty, i.frozen_qty)), 0),
    COALESCE(SUM(i.frozen_qty * COALESCE(i.purchase_price, 0)), 0),
    COALESCE(SUM(COALESCE(i.physical_qty, i.frozen_qty) * COALESCE(i.purchase_price, 0)), 0),
    COUNT(*) FILTER (WHERE i.physical_qty IS NOT NULL AND i.physical_qty > i.frozen_qty)::bigint,
    COUNT(*) FILTER (WHERE i.physical_qty IS NOT NULL AND i.physical_qty < i.frozen_qty)::bigint,
    COUNT(*) FILTER (WHERE i.physical_qty IS NOT NULL AND i.physical_qty = i.frozen_qty)::bigint,
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL AND i.physical_qty > i.frozen_qty THEN (i.physical_qty - i.frozen_qty) * COALESCE(i.purchase_price, 0) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL AND i.physical_qty < i.frozen_qty THEN (i.frozen_qty - i.physical_qty) * COALESCE(i.purchase_price, 0) ELSE 0 END), 0)
  FROM public.stock_count_items i
  WHERE i.session_id = _session_id;
END $function$
;
CREATE OR REPLACE FUNCTION public.strip_sale_item_cost()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.items IS NOT NULL AND jsonb_typeof(NEW.items) = 'array' AND NOT public.can_view_cost() THEN
    NEW.items := COALESCE((SELECT jsonb_agg(CASE WHEN jsonb_typeof(e) = 'object' THEN e - 'cost' - 'purchase_price' ELSE e END)
                           FROM jsonb_array_elements(NEW.items) e), '[]'::jsonb);
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.sv2_validate_record()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.sale_amount < 0 THEN
    RAISE EXCEPTION 'Sale amount cannot be negative';
  END IF;
  IF COALESCE(NEW.cash_amount,0) < 0 OR COALESCE(NEW.bank_amount,0) < 0 OR COALESCE(NEW.credit_amount,0) < 0 THEN
    RAISE EXCEPTION 'Payment amounts cannot be negative';
  END IF;
  IF NEW.photo_url IS NULL OR btrim(NEW.photo_url) = '' THEN
    RAISE EXCEPTION 'Camera capture is required';
  END IF;
  IF NEW.lat IS NULL OR NEW.lng IS NULL THEN
    RAISE EXCEPTION 'Current location is required';
  END IF;
  IF NEW.customer_id IS NULL OR NEW.salesman_id IS NULL THEN
    RAISE EXCEPTION 'Customer and salesman are required';
  END IF;
  IF NEW.payment_type NOT IN ('cash','bank','credit','partial','no_sale') THEN
    RAISE EXCEPTION 'Invalid payment type';
  END IF;

  IF NEW.sale_amount = 0 THEN
    NEW.payment_type := 'no_sale';
    NEW.is_zero_sale := true;
    NEW.cash_amount := 0;
    NEW.bank_amount := 0;
    NEW.credit_amount := 0;
    IF NEW.notes IS NULL OR btrim(NEW.notes) = '' THEN
      RAISE EXCEPTION 'No sale was made. Please enter a reason in Notes.';
    END IF;
  ELSE
    NEW.is_zero_sale := false;
    IF NEW.payment_type = 'no_sale' THEN
      RAISE EXCEPTION 'Payment type is required when sale amount is above zero';
    END IF;
    IF round(COALESCE(NEW.cash_amount,0) + COALESCE(NEW.bank_amount,0) + COALESCE(NEW.credit_amount,0), 2)
       <> round(NEW.sale_amount, 2) THEN
      RAISE EXCEPTION 'Payment breakdown must equal the sale amount';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.sync_employee_expense_to_entry()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_note text;
  v_new_entry_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_note := '[EXP:' || COALESCE(NEW.category, 'Other') || '] ' || COALESCE(NEW.note, '');
    INSERT INTO public.employee_entries
      (employee_id, entry_type, amount, txn_date, notes, attachment_url, created_by, kind)
    VALUES
      (NEW.employee_id, 'received', NEW.amount, NEW.txn_date, v_note, NEW.attachment_url,
       COALESCE(NEW.created_by, auth.uid()), 'expense_reimbursement')
    RETURNING id INTO v_new_entry_id;
    NEW.linked_entry_id := v_new_entry_id;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF COALESCE(NEW.is_deleted, false) AND NOT COALESCE(OLD.is_deleted, false) THEN
      IF NEW.linked_entry_id IS NOT NULL THEN
        UPDATE public.employee_entries SET is_deleted = true, deleted_at = now(), deleted_by = auth.uid()
          WHERE id = NEW.linked_entry_id;
      END IF;
    ELSIF NOT COALESCE(NEW.is_deleted, false) AND NEW.linked_entry_id IS NOT NULL THEN
      v_note := '[EXP:' || COALESCE(NEW.category, 'Other') || '] ' || COALESCE(NEW.note, '');
      UPDATE public.employee_entries
        SET amount = NEW.amount,
            txn_date = NEW.txn_date,
            notes = v_note,
            attachment_url = NEW.attachment_url,
            is_deleted = false,
            deleted_at = NULL,
            deleted_by = NULL
        WHERE id = NEW.linked_entry_id;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.linked_entry_id IS NOT NULL THEN
      DELETE FROM public.employee_entries WHERE id = OLD.linked_entry_id;
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION public.sync_employee_to_transactions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_emp_name text;
  v_txn_type public.txn_type;
  v_prefix text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions WHERE source = 'employee' AND source_ref_id = OLD.id;
    RETURN OLD;
  END IF;

  DELETE FROM public.transactions WHERE source = 'employee' AND source_ref_id = NEW.id;

  IF COALESCE(NEW.is_deleted, false) THEN
    RETURN NEW;
  END IF;

  -- Skip company cash sync for non-cash entries (e.g. expense reimbursement mirrors).
  IF COALESCE(NEW.kind, 'cash') <> 'cash' THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_emp_name FROM public.employees WHERE id = NEW.employee_id;

  IF NEW.entry_type = 'given' THEN
    v_txn_type := 'cash_out';
    v_prefix := 'Employee: ' || COALESCE(v_emp_name,'') || ' (Given)';
  ELSE
    v_txn_type := 'cash_in';
    v_prefix := 'Employee: ' || COALESCE(v_emp_name,'') || ' (Received)';
  END IF;

  IF COALESCE(NEW.notes,'') <> '' THEN
    v_prefix := v_prefix || ' — ' || NEW.notes;
  END IF;

  IF NEW.amount > 0 THEN
    INSERT INTO public.transactions
      (type, amount, payment_method, txn_date, notes, attachment_url, created_by, source, source_ref_id, category)
    VALUES
      (v_txn_type, NEW.amount, 'cash', NEW.txn_date, v_prefix, NEW.attachment_url, NEW.created_by, 'employee', NEW.id, 'Employee');
  END IF;

  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.sync_shop_to_transactions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_shop_name text;
  v_cashier_name text;
  v_prefix text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions WHERE source = 'shop' AND source_ref_id = OLD.id;
    RETURN OLD;
  END IF;

  DELETE FROM public.transactions WHERE source = 'shop' AND source_ref_id = NEW.id;

  IF COALESCE(NEW.is_deleted, false) THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = NEW.shop_id;
  IF NEW.cashier_id IS NOT NULL THEN
    SELECT name INTO v_cashier_name FROM public.cashiers WHERE id = NEW.cashier_id;
  END IF;

  v_prefix := 'Shop: ' || COALESCE(v_shop_name,'') ||
              CASE WHEN v_cashier_name IS NOT NULL THEN ' / ' || v_cashier_name ELSE '' END ||
              CASE WHEN NEW.notes IS NOT NULL AND NEW.notes <> '' THEN ' — ' || NEW.notes ELSE '' END;

  IF NEW.entry_type = 'sale' THEN
    IF COALESCE(NEW.cash_sale,0) > 0 THEN
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes,
        attachment_url, created_by, source, source_ref_id, category, shop_id, cashier)
      VALUES ('cash_in', NEW.cash_sale, 'cash', NEW.txn_date, v_prefix || ' (Cash Sale)',
        NEW.attachment_url, NEW.created_by, 'shop', NEW.id, 'Shop Sale', NEW.shop_id, v_cashier_name);
    END IF;
  ELSIF NEW.entry_type = 'purchase' THEN
    IF COALESCE(NEW.purchase_amount,0) > 0 THEN
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes,
        attachment_url, created_by, source, source_ref_id, category, shop_id)
      VALUES ('purchase', NEW.purchase_amount, 'cash', NEW.txn_date, v_prefix || ' (Purchase)',
        NEW.attachment_url, NEW.created_by, 'shop', NEW.id, 'Shop Purchase', NEW.shop_id);
    END IF;
  ELSIF NEW.entry_type = 'withdraw' THEN
    IF COALESCE(NEW.withdraw_amount,0) > 0 THEN
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes,
        attachment_url, created_by, source, source_ref_id, category, shop_id)
      VALUES ('bank_withdraw', NEW.withdraw_amount, 'cash', NEW.txn_date, v_prefix || ' (Bank Withdraw)',
        NEW.attachment_url, NEW.created_by, 'shop', NEW.id, 'Bank Withdraw', NEW.shop_id);
    END IF;
  ELSIF NEW.entry_type = 'expense' THEN
    IF COALESCE(NEW.expense_amount,0) > 0 THEN
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes,
        attachment_url, created_by, source, source_ref_id, category, shop_id)
      VALUES ('cash_out', NEW.expense_amount, 'cash', NEW.txn_date, v_prefix || ' (Created from Shop Expense)',
        NEW.attachment_url, NEW.created_by, 'shop', NEW.id, 'Shop Expense', NEW.shop_id);
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.sync_warehouse_to_transactions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_txn_type public.txn_type;
  v_amount numeric := 0;
  v_should_sync boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions WHERE source = 'warehouse' AND source_ref_id = OLD.id;
    RETURN OLD;
  END IF;

  DELETE FROM public.transactions WHERE source = 'warehouse' AND source_ref_id = NEW.id;

  IF COALESCE(NEW.is_deleted, false) THEN
    RETURN NEW;
  END IF;

  IF NEW.entry_type = 'warehouse_sale' THEN
    v_txn_type := 'cash_in';
    IF NEW.payment_status = 'cash' THEN
      v_amount := NEW.amount; v_should_sync := true;
    ELSIF NEW.payment_status = 'partial' THEN
      v_amount := NEW.paid_amount; v_should_sync := v_amount > 0;
    END IF;
  ELSIF NEW.entry_type = 'warehouse_purchase' THEN
    v_txn_type := 'purchase';
    IF NEW.payment_status = 'cash' THEN
      v_amount := NEW.amount; v_should_sync := true;
    ELSIF NEW.payment_status = 'partial' THEN
      v_amount := NEW.paid_amount; v_should_sync := v_amount > 0;
    END IF;
  ELSIF NEW.entry_type = 'payment_received' THEN
    v_txn_type := 'cash_in'; v_amount := NEW.amount; v_should_sync := v_amount > 0;
  ELSIF NEW.entry_type = 'supplier_payment' THEN
    v_txn_type := 'cash_out'; v_amount := NEW.amount; v_should_sync := v_amount > 0;
  ELSE
    v_should_sync := false;
  END IF;

  IF v_should_sync THEN
    INSERT INTO public.transactions (
      type, amount, payment_method, txn_date, notes,
      attachment_url, created_by, source, source_ref_id, category
    ) VALUES (
      v_txn_type, v_amount, 'cash', NEW.txn_date,
      COALESCE('Warehouse: ' || NEW.party_name ||
        CASE WHEN NEW.notes IS NOT NULL THEN ' — ' || NEW.notes ELSE '' END, NEW.party_name),
      NEW.attachment_url, NEW.created_by, 'warehouse', NEW.id, 'Warehouse Ledger'
    );
  END IF;

  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.sync_wh_expense_to_transactions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions WHERE source = 'wholesale_expense' AND source_ref_id = OLD.id;
    DELETE FROM public.pos_payments WHERE wh_expense_id = OLD.id;
    RETURN OLD;
  END IF;
  -- Reverse any previous effect, then apply the current one (atomic within the statement).
  DELETE FROM public.transactions WHERE source = 'wholesale_expense' AND source_ref_id = NEW.id;
  DELETE FROM public.pos_payments WHERE wh_expense_id = NEW.id;
  IF NOT NEW.is_deleted THEN
    IF NEW.paid_from = 'customer' THEN
      INSERT INTO public.pos_payments (customer_id, amount, method, txn_date, notes, kind, created_by, wh_expense_id)
      VALUES (NEW.customer_id, NEW.amount, 'adjustment', NEW.expense_date,
        'W. Expense Adjustment — ' || NEW.category || ' (WEXP-' || upper(left(NEW.id::text, 8)) || ')',
        'payment_in', NEW.created_by, NEW.id);
    ELSE
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes, created_by,
        source, source_ref_id, category, subcategory)
      VALUES ('expense', NEW.amount, NEW.payment_method, NEW.expense_date,
        'Wholesale expense — ' || NEW.category || COALESCE(' — ' || NULLIF(NEW.bank_account,''), '') || COALESCE(' — ' || NULLIF(NEW.notes,''), ''),
        NEW.created_by, 'wholesale_expense', NEW.id, 'Wholesale Expense', NEW.category);
    END IF;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.touch_last_active()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update profiles set last_active_at = now()
  where id = auth.uid() and (last_active_at is null or last_active_at < now() - interval '60 seconds');
$function$
;
CREATE OR REPLACE FUNCTION public.trace_cash(_handover_id uuid)
 RETURNS TABLE(level integer, id uuid, from_user uuid, to_user uuid, amount numeric, status cash_handover_status, day_date date, parent_handover_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH RECURSIVE chain AS (
    SELECT 0 AS level, h.id, h.from_user, h.to_user, h.amount, h.status,
           h.day_date, h.parent_handover_id
    FROM public.cash_handovers h WHERE h.id = _handover_id
    UNION ALL
    SELECT c.level + 1, h.id, h.from_user, h.to_user, h.amount, h.status,
           h.day_date, h.parent_handover_id
    FROM public.cash_handovers h
    JOIN chain c ON h.id = c.parent_handover_id
  )
  SELECT * FROM chain ORDER BY level;
$function$
;
CREATE OR REPLACE FUNCTION public.update_company_opening(new_amount numeric, pin text, note text DEFAULT NULL::text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare r public.company_opening%rowtype;
begin
  if not public.has_role(auth.uid(), 'super_admin') then raise exception 'Only Super Admin'; end if;
  if new_amount is null or new_amount < 0 then raise exception 'Enter a valid amount'; end if;
  select * into r from public.company_opening where id = 1 for update;
  if r.pin_hash is null then raise exception 'Set the edit password first'; end if;
  if r.locked_until is not null and r.locked_until > now() then raise exception 'Too many wrong attempts. Try again later'; end if;
  if pin is null or crypt(pin, r.pin_hash) <> r.pin_hash then
    update public.company_opening set
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end,
      failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end where id = 1;
    raise exception 'Wrong password';
  end if;
  insert into public.company_opening_history (old_amount, new_amount, note, changed_by) values (r.amount, round(new_amount, 2), nullif(btrim(note), ''), auth.uid());
  update public.company_opening set amount = round(new_amount, 2), failed_attempts = 0, locked_until = null, updated_by = auth.uid(), updated_at = now() where id = 1;
  return round(new_amount, 2);
end $function$
;
CREATE OR REPLACE FUNCTION public.update_public_shop_order(_order_id uuid, _customer_mobile text, _items jsonb, _total numeric, _notes text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status public.shop_order_status;
  v_mobile text;
  v_name text;
  v_address text;
BEGIN
  IF _order_id IS NULL OR _customer_mobile IS NULL OR length(trim(_customer_mobile)) = 0 THEN
    RAISE EXCEPTION 'Invalid request';
  END IF;

  SELECT status, customer_mobile, customer_name, customer_address
    INTO v_status, v_mobile, v_name, v_address
  FROM public.shop_orders
  WHERE id = _order_id AND COALESCE(is_deleted,false) = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF regexp_replace(coalesce(v_mobile,''), '\D', '', 'g')
     <> regexp_replace(trim(_customer_mobile), '\D', '', 'g')
     OR length(regexp_replace(trim(_customer_mobile), '\D', '', 'g')) = 0 THEN
    RAISE EXCEPTION 'Mobile number does not match';
  END IF;

  IF v_status <> 'pending'::public.shop_order_status THEN
    RAISE EXCEPTION 'This order can no longer be edited';
  END IF;

  -- Reuse existing validator (validates item shape, totals, product visibility)
  IF NOT public.is_valid_public_shop_order(
    v_name,
    v_mobile,
    v_address,
    _items,
    _total,
    'pending'::public.shop_order_status,
    _notes,
    NULL,
    false
  ) THEN
    RAISE EXCEPTION 'Invalid order details';
  END IF;

  UPDATE public.shop_orders
    SET items = _items,
        total = _total,
        notes = NULLIF(trim(coalesce(_notes,'')), ''),
        admin_notes = CASE
          WHEN admin_notes IS NULL OR admin_notes = '' THEN '[Customer edited ' || to_char(now(),'YYYY-MM-DD HH24:MI') || ']'
          ELSE admin_notes || E'\n[Customer edited ' || to_char(now(),'YYYY-MM-DD HH24:MI') || ']'
        END,
        updated_at = now()
  WHERE id = _order_id;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$function$
;
CREATE OR REPLACE FUNCTION public.user_can_access_shop(_user uuid, _shop_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _user IS NOT NULL AND (
    CASE WHEN public.rba_controlled(_user)
      THEN public.rba_shop_ok(_user, _shop_id)
    ELSE (
      public.has_role(_user, 'admin'::public.app_role)
      OR public.has_role(_user, 'manager'::public.app_role)
      OR _shop_id IS NULL
      OR EXISTS (SELECT 1 FROM public.user_shop_access usa WHERE usa.user_id = _user AND usa.shop_id = _shop_id)
    ) END)
$function$
;
CREATE OR REPLACE FUNCTION public.user_has_any_shop(_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(_uid, 'admin') OR EXISTS (SELECT 1 FROM public.shops s WHERE public.user_can_access_shop(_uid, s.id))
$function$
;
CREATE OR REPLACE FUNCTION public.vault_add_version(_doc uuid, _file_path text, _file_name text, _mime text, _issue date, _expiry date, _cost numeric, _notes text, _label text, _kind text, _create_txn boolean, _txn_method text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_name text; v_shop uuid; v_by uuid; v_ok boolean;
BEGIN
  IF NOT public.vault_doc_visible(_doc) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF public.rba_controlled(auth.uid()) THEN
    SELECT shop_id, created_by INTO v_shop, v_by FROM public.vault_documents WHERE id = _doc;
    IF _kind = 'initial' THEN
      v_ok := public.vault_rba_doc_ok('important_papers.documents.create', v_shop, v_by)
           OR public.vault_rba_doc_ok('important_papers.attachment.upload', v_shop, v_by);
    ELSIF _kind = 'renewal' THEN
      v_ok := public.vault_rba_doc_ok('important_papers.documents.edit', v_shop, v_by, true);
    ELSE
      v_ok := public.vault_rba_doc_ok('important_papers.attachment.replace', v_shop, v_by);
    END IF;
    IF NOT v_ok THEN
      RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
    END IF;
  ELSIF NOT (public.vault_can('edit_documents') OR (_kind = 'initial' AND public.vault_can('add_documents'))) THEN
    RAISE EXCEPTION 'You are not allowed to update documents';
  END IF;
  IF _create_txn AND COALESCE(_cost,0) > 0 AND NOT public.vault_can('add_transactions') THEN
    RAISE EXCEPTION 'You are not allowed to add transactions';
  END IF;
  UPDATE public.vault_document_versions SET is_current = false WHERE document_id = _doc AND is_current;
  INSERT INTO public.vault_document_versions(document_id, version_label, file_path, file_name, mime, issue_date, expiry_date, renewal_cost, notes, is_current, kind)
  VALUES (_doc, _label, _file_path, _file_name, _mime, _issue, _expiry, _cost, _notes, true, COALESCE(_kind,'upload'))
  RETURNING id INTO v_id;
  IF _kind = 'renewal' THEN
    UPDATE public.vault_documents SET issue_date = COALESCE(_issue, issue_date), expiry_date = _expiry,
      renewal_date = (timezone('Asia/Riyadh', now()))::date, renewal_fee_pending = false
    WHERE id = _doc;
    SELECT name INTO v_name FROM public.vault_documents WHERE id = _doc;
    IF _create_txn AND COALESCE(_cost,0) > 0 THEN
      INSERT INTO public.vault_transactions(title, amount, txn_date, payment_method, document_id, version_id, notes)
      VALUES (v_name || ' Renewal Fee', _cost, (timezone('Asia/Riyadh', now()))::date, COALESCE(_txn_method,'cash'), _doc, v_id, _notes);
    END IF;
  END IF;
  IF _kind <> 'initial' THEN
    INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
    VALUES ('vault_documents', _doc, CASE WHEN _kind='renewal' THEN 'renew' ELSE 'new_version' END,
            jsonb_build_object('file', _file_name, 'issue_date', _issue, 'expiry_date', _expiry, 'cost', _cost), auth.uid());
  END IF;
  RETURN v_id;
END $function$
;
CREATE OR REPLACE FUNCTION public.vault_can(_cap text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    public.vault_is_admin()
    OR CASE WHEN public.rba_controlled(auth.uid()) THEN
      public.rba_has(auth.uid(), public.rba_vault_key(_cap))
      OR (_cap IN ('edit_documents','delete_documents') AND public.rba_has(auth.uid(), public.rba_vault_key(_cap)||'_own'))
      OR (_cap = 'add_documents' AND public.rba_has(auth.uid(), 'important_papers.attachment.upload'))
      OR (_cap = 'edit_documents' AND public.rba_has(auth.uid(), 'important_papers.attachment.replace'))
    ELSE EXISTS (
      SELECT 1 FROM public.app_settings s, public.user_roles ur
      WHERE s.id = 1 AND ur.user_id = auth.uid()
        AND COALESCE(s.vault_permissions->_cap, '[]'::jsonb) ? ur.role::text
    ) END
  );
$function$
;
CREATE OR REPLACE FUNCTION public.vault_doc_visible(_doc uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.vault_can('view') AND EXISTS (
    SELECT 1 FROM public.vault_documents d WHERE d.id = _doc
      AND public.vault_rba_doc_ok('important_papers.documents.view', d.shop_id, d.created_by, true)
      AND (NOT d.is_sensitive OR public.vault_can('view_sensitive') OR d.created_by = auth.uid()
        OR auth.uid() = ANY(d.allowed_users)
        OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text = ANY(d.allowed_roles))));
$function$
;
CREATE OR REPLACE FUNCTION public.vault_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));
$function$
;
CREATE OR REPLACE FUNCTION public.vault_log_event(_doc uuid, _action text, _info jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_shop uuid; v_by uuid;
BEGIN
  IF NOT public.vault_doc_visible(_doc) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _action NOT IN ('download','share','preview') THEN RAISE EXCEPTION 'Invalid action'; END IF;
  SELECT shop_id, created_by INTO v_shop, v_by FROM public.vault_documents WHERE id = _doc;
  IF _action = 'download' AND NOT (public.vault_can('download') AND public.vault_rba_doc_ok('important_papers.documents.download', v_shop, v_by)) THEN RAISE EXCEPTION 'You are not allowed to download documents'; END IF;
  IF _action = 'share' AND NOT (public.vault_can('share') AND public.vault_rba_doc_ok('important_papers.documents.share', v_shop, v_by)) THEN RAISE EXCEPTION 'You are not allowed to share documents'; END IF;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('vault_documents', _doc, _action, _info, auth.uid());
END $function$
;
CREATE OR REPLACE FUNCTION public.vault_log_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES (TG_TABLE_NAME, NEW.id, 'create', to_jsonb(NEW), auth.uid());
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.vault_rba_doc_ok(_key text, _shop uuid, _created_by uuid, _ownable boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT NOT public.rba_controlled(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id
    WHERE ur.user_id=auth.uid() AND ur.status='active'
      AND (rp.permission_key=_key OR (_ownable AND rp.permission_key=_key||'_own' AND _created_by IS NOT NULL AND _created_by=auth.uid()))
      AND (_shop IS NULL OR ur.shop_scope='all_view'
           OR (ur.shop_scope='specific' AND EXISTS (SELECT 1 FROM public.rba_role_shop_scope s WHERE s.user_role_id=ur.id AND s.shop_id=_shop))))
$function$
;
CREATE OR REPLACE FUNCTION public.vault_row_visible(_sensitive boolean, _created_by uuid, _users uuid[], _roles text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.vault_can('view') AND (
    NOT COALESCE(_sensitive,false) OR public.vault_can('view_sensitive') OR _created_by = auth.uid()
    OR auth.uid() = ANY(COALESCE(_users,'{}'))
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text = ANY(COALESCE(_roles,'{}')))
  );
$function$
;
CREATE OR REPLACE FUNCTION public.vault_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_meta boolean; v_file_ok boolean;
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
  IF TG_TABLE_NAME = 'vault_documents' THEN
    IF public.rba_controlled(auth.uid()) THEN
      IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501'; END IF;
      IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted THEN
        IF NOT public.vault_rba_doc_ok('important_papers.documents.delete', OLD.shop_id, OLD.created_by, true) THEN
          RAISE EXCEPTION 'You are not allowed to delete documents' USING ERRCODE='42501'; END IF;
      ELSE
        v_meta := (to_jsonb(NEW) - ARRAY['updated_at','updated_by','issue_date','expiry_date','renewal_date','renewal_fee_pending'])
              IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['updated_at','updated_by','issue_date','expiry_date','renewal_date','renewal_fee_pending']);
        v_file_ok := public.vault_rba_doc_ok('important_papers.attachment.replace', OLD.shop_id, OLD.created_by)
              OR public.vault_rba_doc_ok('important_papers.attachment.upload', OLD.shop_id, OLD.created_by);
        IF (v_meta OR NOT v_file_ok) AND NOT (public.vault_rba_doc_ok('important_papers.documents.edit', OLD.shop_id, OLD.created_by, true)
                AND public.vault_rba_doc_ok('important_papers.documents.edit', NEW.shop_id, OLD.created_by, true)) THEN
          RAISE EXCEPTION 'You are not allowed to edit documents' USING ERRCODE='42501'; END IF;
      END IF;
    ELSE
      IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted AND NOT public.vault_can('delete_documents') THEN
        RAISE EXCEPTION 'You are not allowed to delete documents';
      END IF;
      IF NEW.is_deleted IS NOT DISTINCT FROM OLD.is_deleted AND auth.uid() IS NOT NULL AND NOT public.vault_can('edit_documents') THEN
        RAISE EXCEPTION 'You are not allowed to edit documents';
      END IF;
    END IF;
    IF NEW.is_archived AND NOT OLD.is_archived THEN NEW.archived_at := now(); NEW.archived_by := auth.uid(); END IF;
    IF NOT NEW.is_archived THEN NEW.archived_at := NULL; NEW.archived_by := NULL; END IF;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.verify_erp_login(_identifier text, _password text)
 RETURNS TABLE(user_id uuid, email text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _identifier IS NULL OR length(trim(_identifier)) = 0 OR _password IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p.id, p.email
  FROM public.profiles p
  JOIN public.erp_user_credentials c ON c.user_id = p.id
  WHERE COALESCE(p.is_disabled, false) = false
    AND (
      lower(p.email) = lower(trim(_identifier))
      OR lower(p.username) = lower(trim(_identifier))
      OR p.mobile = trim(_identifier)
      OR (
        length(regexp_replace(trim(_identifier), '\D', '', 'g')) > 0
        AND regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = regexp_replace(trim(_identifier), '\D', '', 'g')
      )
    )
    AND c.password_hash = extensions.crypt(_password, c.password_hash)
  LIMIT 1;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.website_settings_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.wh_customer_due(_customer uuid, _exclude_expense uuid DEFAULT NULL::uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((SELECT opening_due FROM pos_customers WHERE id = _customer), 0)
       + COALESCE((SELECT sum(due_amount) FROM shop_sales WHERE customer_id = _customer AND NOT is_deleted AND status <> 'cancelled'), 0)
       - COALESCE((SELECT sum(amount) FROM pos_payments WHERE customer_id = _customer AND kind = 'payment_in'
                    AND (wh_expense_id IS NULL OR _exclude_expense IS NULL OR wh_expense_id <> _exclude_expense)), 0)
$function$
;
CREATE OR REPLACE FUNCTION public.wh_expense_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d numeric;
BEGIN
  IF public.sd_is_restricted(auth.uid()) AND NOT public.sd_can('allow_expense') THEN
    RAISE EXCEPTION 'Permission denied: you are not allowed to create expenses';
  END IF;
  IF TG_OP = 'INSERT' AND public.sd_is_restricted(auth.uid())
     AND NEW.expense_date < (timezone('Asia/Riyadh', now()))::date AND NOT public.sd_can('allow_backdated') THEN
    RAISE EXCEPTION 'Permission denied: backdated expenses are not allowed';
  END IF;
  IF NEW.paid_from = 'customer' THEN
    IF NEW.customer_id IS NULL THEN RAISE EXCEPTION 'Select a customer for this expense.'; END IF;
    NEW.payment_method := 'other';
    NEW.bank_account := NULL;
    IF NOT NEW.is_deleted THEN
      d := public.wh_customer_due(NEW.customer_id, NEW.id);
      IF d <= 0 THEN RAISE EXCEPTION 'No outstanding due available: this customer currently has no outstanding due to adjust.'; END IF;
      IF NEW.amount > d THEN RAISE EXCEPTION 'Expense amount cannot exceed the customer''s outstanding due (maximum %).', round(d, 2); END IF;
    END IF;
  ELSE
    NEW.customer_id := NULL;
    NEW.payment_method := NEW.paid_from::pay_method;
    IF NEW.paid_from = 'cash' THEN NEW.bank_account := NULL; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.wipe_business_data(_tables text[], _delete_shops boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE counts jsonb; shop_n bigint := 0; cashier_n bigint := 0;
BEGIN
  IF coalesce(array_length(_tables,1),0) = 0 AND NOT _delete_shops THEN RAISE EXCEPTION 'Nothing selected'; END IF;
  PERFORM public.wipe_guard(_tables);
  counts := public.wipe_counts(_tables);
  IF coalesce(array_length(_tables,1),0) > 0 THEN
    EXECUTE 'TRUNCATE TABLE ' || (SELECT string_agg(format('public.%I', t), ', ') FROM unnest(_tables) t) || ' RESTART IDENTITY';
  END IF;
  IF _delete_shops THEN
    SELECT count(*) INTO cashier_n FROM public.cashiers;
    SELECT count(*) INTO shop_n FROM public.shops;
    DELETE FROM public.user_shop_access WHERE true;
    DELETE FROM public.rba_role_shop_scope WHERE true;
    DELETE FROM public.rba_role_cashier_scope WHERE true;
    DELETE FROM public.cashiers WHERE true;
    DELETE FROM public.shops WHERE true;
    counts := counts || jsonb_build_object('cashiers', cashier_n, 'shops', shop_n);
  END IF;
  RETURN counts;
END $function$
;
CREATE OR REPLACE FUNCTION public.wipe_counts(_tables text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t text; n bigint; res jsonb := '{}'::jsonb;
BEGIN
  PERFORM public.wipe_guard(array_remove(_tables, 'shops') || CASE WHEN 'shops' = ANY(_tables) THEN ARRAY[]::text[] ELSE ARRAY[]::text[] END);
  FOREACH t IN ARRAY _tables LOOP
    EXECUTE format('select count(*) from public.%I', t) INTO n;
    res := res || jsonb_build_object(t, n);
  END LOOP;
  RETURN res;
END $function$
;
CREATE OR REPLACE FUNCTION public.wipe_guard(_tables text[])
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY _tables LOOP
    IF t !~ '^[a-z0-9_]+$' THEN RAISE EXCEPTION 'Invalid table name'; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND c.relname=t) THEN
      RAISE EXCEPTION 'Unknown table %', t;
    END IF;
    -- accounts, permissions, settings and connections can never be wiped through this function
    IF t IN ('profiles','user_roles','erp_user_credentials','user_page_access','user_shop_access','app_settings','app_user_preferences','app_user_connections',
             'invoice_settings','invoice_v3_templates','notification_tokens','notification_recipients','gs_sync_sources','gs_sync_targets','gs_oauth_pending',
             'zatca_egs','zatca_egs_secrets','zatca_seller_profile','website_settings','vault_categories','wholesale_expense_categories','pt_settings')
       OR t LIKE 'rba\_%' THEN
      RAISE EXCEPTION 'Table % is protected', t;
    END IF;
  END LOOP;
END $function$
;
CREATE OR REPLACE FUNCTION public.ws_can(_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND public.rba_has(auth.uid(), _key)
$function$
;
CREATE OR REPLACE FUNCTION public.zatca_invoice_before_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o public.zatca_invoices; credited bigint; st public.invoice_settings; yr text; n bigint;
BEGIN
  SELECT * INTO st FROM public.invoice_settings WHERE id = 1;
  yr := CASE WHEN coalesce(st.year_in_number,false) THEN to_char(now() AT TIME ZONE 'Asia/Riyadh','YYYY') || '-' ELSE '' END;
  NEW.icv := nextval('public.zatca_icv_seq');
  NEW.uuid := gen_random_uuid();
  NEW.invoice_hash := NULL; NEW.signed_xml := NULL; NEW.previous_hash := NULL;
  NEW.zatca_status := 'ready_for_validation'; NEW.zatca_response := NULL; NEW.submitted_at := NULL;
  IF NEW.doc_type = 'invoice' THEN
    NEW.original_invoice_id := NULL;
    n := nextval('public.zatca_inv_no_seq');
    NEW.invoice_number := coalesce(st.inv_prefix,'INV-') || yr || lpad(n::text, coalesce(st.number_digits,6), '0');
  ELSE
    IF NEW.original_invoice_id IS NULL THEN RAISE EXCEPTION 'A credit or debit note must reference an original invoice.'; END IF;
    SELECT * INTO o FROM public.zatca_invoices WHERE id = NEW.original_invoice_id;
    IF NOT FOUND OR o.doc_type <> 'invoice' THEN RAISE EXCEPTION 'Original invoice not found.'; END IF;
    IF coalesce(btrim(NEW.note_reason),'') = '' THEN RAISE EXCEPTION 'A reason is required for credit and debit notes.'; END IF;
    NEW.invoice_type := o.invoice_type; NEW.sale_id := o.sale_id; NEW.seller := o.seller; NEW.buyer := o.buyer;
    IF coalesce((NEW.totals->>'total')::bigint,0) <= 0 THEN RAISE EXCEPTION 'Note amount must be more than zero.'; END IF;
    IF NEW.doc_type = 'credit' THEN
      SELECT coalesce(sum((totals->>'total')::bigint),0) INTO credited FROM public.zatca_invoices
        WHERE original_invoice_id = o.id AND doc_type = 'credit';
      IF credited + (NEW.totals->>'total')::bigint > (o.totals->>'total')::bigint
         + coalesce((SELECT sum((totals->>'total')::bigint) FROM public.zatca_invoices WHERE original_invoice_id=o.id AND doc_type='debit'),0) THEN
        RAISE EXCEPTION 'Total credit would be more than the remaining invoice value.';
      END IF;
      IF NOT coalesce(st.allow_partial_credit, true) AND credited + (NEW.totals->>'total')::bigint <> (o.totals->>'total')::bigint THEN
        RAISE EXCEPTION 'Partial credit notes are turned off in Invoice Settings. Credit the full remaining amount.';
      END IF;
      n := nextval('public.zatca_cn_no_seq');
      NEW.invoice_number := coalesce(st.cn_prefix,'CN-') || yr || lpad(n::text, coalesce(st.number_digits,6), '0');
    ELSE
      n := nextval('public.zatca_dn_no_seq');
      NEW.invoice_number := coalesce(st.dn_prefix,'DN-') || yr || lpad(n::text, coalesce(st.number_digits,6), '0');
    END IF;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.zatca_invoice_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Issued invoices cannot be deleted. Issue a credit note instead.'; END IF;
  IF NEW.uuid <> OLD.uuid OR NEW.icv <> OLD.icv OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number
     OR NEW.invoice_type <> OLD.invoice_type OR NEW.doc_type <> OLD.doc_type
     OR NEW.issued_at <> OLD.issued_at OR NEW.seller <> OLD.seller OR NEW.buyer <> OLD.buyer
     OR NEW.lines <> OLD.lines OR NEW.totals <> OLD.totals OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
     OR NEW.original_invoice_id IS DISTINCT FROM OLD.original_invoice_id
     OR NEW.note_reason IS DISTINCT FROM OLD.note_reason OR NEW.display IS DISTINCT FROM OLD.display THEN
    RAISE EXCEPTION 'Issued invoices cannot be changed. Issue a credit or debit note instead.';
  END IF;
  IF OLD.invoice_hash IS NOT NULL AND (NEW.invoice_hash IS DISTINCT FROM OLD.invoice_hash
     OR NEW.previous_hash IS DISTINCT FROM OLD.previous_hash OR NEW.qr_tlv IS DISTINCT FROM OLD.qr_tlv) THEN
    RAISE EXCEPTION 'Invoice hash, chain and QR are permanent once generated.';
  END IF;
  IF OLD.signed_xml IS NOT NULL AND OLD.zatca_status IN ('cleared','reported','warning')
     AND NEW.signed_xml IS DISTINCT FROM OLD.signed_xml THEN
    RAISE EXCEPTION 'Accepted electronic documents cannot be replaced.';
  END IF;
  IF OLD.zatca_status IN ('cleared','reported','warning') AND NEW.zatca_status <> OLD.zatca_status THEN
    RAISE EXCEPTION 'ZATCA-accepted documents keep their status.';
  END IF;
  RETURN NEW;
END $function$
;

-- ===== Views =====
CREATE VIEW public.sale_returned_qty_v WITH (security_invoker=true) AS  SELECT sr.sale_id,
    COALESCE((sri.product_id)::text, sri.name) AS item_key,
    sum(sri.qty) AS returned_qty,
    sum(sri.line_value) AS returned_value
   FROM (sales_returns sr
     JOIN sales_return_items sri ON ((sri.return_id = sr.id)))
  GROUP BY sr.sale_id, COALESCE((sri.product_id)::text, sri.name);
CREATE VIEW public.shop_products_public AS  SELECT id,
    name,
    name_bn,
    name_ar,
    description,
    image_url,
    gallery_image_urls,
    price,
    compare_price,
    stock,
    show_stock,
    min_stock,
    category_id,
    category_ids,
    warehouse_item_id,
    item_code,
    barcode,
    tax_rate,
    tax_inclusive,
    is_visible,
    is_featured,
    sort_order,
    search_keywords,
    location,
    created_at,
    updated_at
   FROM shop_products
  WHERE ((is_visible = true) AND (COALESCE(is_deleted, false) = false));
CREATE VIEW public.shop_products_safe AS  SELECT id,
    name,
    name_bn,
    description,
    image_url,
    price,
    stock,
    category_id,
    warehouse_item_id,
    is_visible,
    is_featured,
    show_stock,
    sort_order,
    created_at,
    updated_at,
    created_by,
    item_code,
    min_stock,
    location,
    search_keywords,
        CASE
            WHEN can_view_cost() THEN purchase_price
            ELSE NULL::numeric
        END AS purchase_price,
    barcode,
    tax_rate,
    tax_inclusive,
    is_deleted,
    deleted_at,
    deleted_by,
    gallery_image_urls,
    name_ar,
    category_ids,
    compare_price,
    is_active
   FROM shop_products p
  WHERE ((auth.uid() IS NOT NULL) OR ((is_visible = true) AND (COALESCE(is_deleted, false) = false)));
CREATE VIEW public.v_cash_holders WITH (security_invoker=true) AS  WITH received_in AS (
         SELECT cash_flow_cash_in.recipient_user_id AS user_id,
            COALESCE(sum(cash_flow_cash_in.amount), (0)::numeric) AS amt
           FROM cash_flow_cash_in
          WHERE ((NOT cash_flow_cash_in.is_deleted) AND (cash_flow_cash_in.recipient_user_id IS NOT NULL))
          GROUP BY cash_flow_cash_in.recipient_user_id
        ), received_handovers AS (
         SELECT cash_handovers.to_user AS user_id,
            COALESCE(sum(cash_handovers.amount), (0)::numeric) AS amt
           FROM cash_handovers
          WHERE ((NOT cash_handovers.is_deleted) AND (cash_handovers.status = 'accepted'::cash_handover_status))
          GROUP BY cash_handovers.to_user
        ), given_handovers AS (
         SELECT cash_handovers.from_user AS user_id,
            COALESCE(sum(cash_handovers.amount), (0)::numeric) AS amt
           FROM cash_handovers
          WHERE ((NOT cash_handovers.is_deleted) AND (cash_handovers.status = 'accepted'::cash_handover_status))
          GROUP BY cash_handovers.from_user
        ), spent_purchases AS (
         SELECT cash_flow_purchases.purchaser AS user_id,
            COALESCE(sum(cash_flow_purchases.cash_amount), (0)::numeric) AS amt
           FROM cash_flow_purchases
          WHERE ((NOT cash_flow_purchases.is_deleted) AND (cash_flow_purchases.purchaser IS NOT NULL) AND (cash_flow_purchases.verify_status <> 'rejected'::cf_verify_status))
          GROUP BY cash_flow_purchases.purchaser
        ), returned AS (
         SELECT cash_returns.from_user AS user_id,
            COALESCE(sum(cash_returns.amount), (0)::numeric) AS amt
           FROM cash_returns
          WHERE (NOT cash_returns.is_deleted)
          GROUP BY cash_returns.from_user
        )
 SELECT p.id AS user_id,
    COALESCE(p.full_name, p.email, p.username, 'User'::text) AS display_name,
    (COALESCE(ri.amt, (0)::numeric) + COALESCE(rh.amt, (0)::numeric)) AS total_received,
    COALESCE(gh.amt, (0)::numeric) AS total_given,
    COALESCE(sp.amt, (0)::numeric) AS total_spent,
    COALESCE(rt.amt, (0)::numeric) AS total_returned,
    ((((COALESCE(ri.amt, (0)::numeric) + COALESCE(rh.amt, (0)::numeric)) - COALESCE(gh.amt, (0)::numeric)) - COALESCE(sp.amt, (0)::numeric)) - COALESCE(rt.amt, (0)::numeric)) AS balance
   FROM (((((profiles p
     LEFT JOIN received_in ri ON ((ri.user_id = p.id)))
     LEFT JOIN received_handovers rh ON ((rh.user_id = p.id)))
     LEFT JOIN given_handovers gh ON ((gh.user_id = p.id)))
     LEFT JOIN spent_purchases sp ON ((sp.user_id = p.id)))
     LEFT JOIN returned rt ON ((rt.user_id = p.id)))
  WHERE (((((COALESCE(ri.amt, (0)::numeric) + COALESCE(rh.amt, (0)::numeric)) + COALESCE(gh.amt, (0)::numeric)) + COALESCE(sp.amt, (0)::numeric)) + COALESCE(rt.amt, (0)::numeric)) > (0)::numeric);
CREATE VIEW public.v_cash_reconciliation WITH (security_invoker=true) AS  SELECT day_date,
    shop_id,
    COALESCE(( SELECT sum(c.amount) AS sum
           FROM cash_flow_cash_in c
          WHERE ((c.day_date = d.day_date) AND (NOT (c.shop_id IS DISTINCT FROM d.shop_id)) AND (NOT c.is_deleted))), (0)::numeric) AS cash_in,
    COALESCE(( SELECT sum(h.amount) AS sum
           FROM cash_handovers h
          WHERE ((h.day_date = d.day_date) AND (NOT (h.shop_id IS DISTINCT FROM d.shop_id)) AND (h.status = 'accepted'::cash_handover_status) AND (NOT h.is_deleted))), (0)::numeric) AS distributed,
    COALESCE(( SELECT sum(p.cash_amount) AS sum
           FROM cash_flow_purchases p
          WHERE ((p.day_date = d.day_date) AND (NOT (p.shop_id IS DISTINCT FROM d.shop_id)) AND (NOT p.is_deleted))), (0)::numeric) AS purchases,
    COALESCE(( SELECT sum(r.amount) AS sum
           FROM cash_returns r
          WHERE ((r.day_date = d.day_date) AND (NOT (r.shop_id IS DISTINCT FROM d.shop_id)) AND (NOT r.is_deleted))), (0)::numeric) AS returns
   FROM ( SELECT DISTINCT cash_flow_cash_in.day_date,
            cash_flow_cash_in.shop_id
           FROM cash_flow_cash_in
          WHERE (NOT cash_flow_cash_in.is_deleted)
        UNION
         SELECT DISTINCT cash_handovers.day_date,
            cash_handovers.shop_id
           FROM cash_handovers
          WHERE (NOT cash_handovers.is_deleted)
        UNION
         SELECT DISTINCT cash_flow_purchases.day_date,
            cash_flow_purchases.shop_id
           FROM cash_flow_purchases
          WHERE (NOT cash_flow_purchases.is_deleted)
        UNION
         SELECT DISTINCT cash_returns.day_date,
            cash_returns.shop_id
           FROM cash_returns
          WHERE (NOT cash_returns.is_deleted)) d;

-- ===== Column defaults =====
ALTER TABLE public._rls_policy_backup_20261123 ALTER COLUMN saved_at SET DEFAULT now();
ALTER TABLE public.activity_retention ALTER COLUMN days SET DEFAULT 0;
ALTER TABLE public.activity_retention ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.activity_retention ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.ai_config ALTER COLUMN credit_loaded_usd SET DEFAULT 0;
ALTER TABLE public.ai_config ALTER COLUMN credit_since SET DEFAULT now();
ALTER TABLE public.ai_config ALTER COLUMN hard_stop SET DEFAULT false;
ALTER TABLE public.ai_config ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.ai_config ALTER COLUMN monthly_limit_usd SET DEFAULT 0;
ALTER TABLE public.ai_config ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.ai_config ALTER COLUMN usd_to_sar SET DEFAULT 3.75;
ALTER TABLE public.ai_memory ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.ai_memory ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.ai_memory ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.ai_usage_log ALTER COLUMN cost_usd SET DEFAULT 0;
ALTER TABLE public.ai_usage_log ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.ai_usage_log ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.ai_usage_log ALTER COLUMN input_tokens SET DEFAULT 0;
ALTER TABLE public.ai_usage_log ALTER COLUMN ok SET DEFAULT true;
ALTER TABLE public.ai_usage_log ALTER COLUMN output_tokens SET DEFAULT 0;
ALTER TABLE public.app_operation_audit ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.app_operation_audit ALTER COLUMN details SET DEFAULT '{}'::jsonb;
ALTER TABLE public.app_operation_audit ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.app_operation_audit ALTER COLUMN status SET DEFAULT 'success'::text;
ALTER TABLE public.app_settings ALTER COLUMN cf_require_attachment SET DEFAULT false;
ALTER TABLE public.app_settings ALTER COLUMN currency SET DEFAULT 'SAR'::text;
ALTER TABLE public.app_settings ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.app_settings ALTER COLUMN opening_bank_balance SET DEFAULT 0;
ALTER TABLE public.app_settings ALTER COLUMN opening_cash_received SET DEFAULT 0;
ALTER TABLE public.app_settings ALTER COLUMN opening_company_balance SET DEFAULT 0;
ALTER TABLE public.app_settings ALTER COLUMN opening_due_receivable SET DEFAULT 0;
ALTER TABLE public.app_settings ALTER COLUMN opening_stock_value SET DEFAULT 0;
ALTER TABLE public.app_settings ALTER COLUMN opening_supplier_payable SET DEFAULT 0;
ALTER TABLE public.app_settings ALTER COLUMN opening_warehouse_balance SET DEFAULT 0;
ALTER TABLE public.app_settings ALTER COLUMN presentation_preferences SET DEFAULT '{}'::jsonb;
ALTER TABLE public.app_settings ALTER COLUMN sales_delivery_permissions SET DEFAULT '{}'::jsonb;
ALTER TABLE public.app_settings ALTER COLUMN salesman_request_show_oos SET DEFAULT true;
ALTER TABLE public.app_settings ALTER COLUMN stock_validation_mode SET DEFAULT 'allow_negative'::text;
ALTER TABLE public.app_settings ALTER COLUMN vault_permissions SET DEFAULT '{}'::jsonb;
ALTER TABLE public.app_user_connections ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.app_user_connections ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.app_user_connections ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.app_user_preferences ALTER COLUMN preferences SET DEFAULT '{}'::jsonb;
ALTER TABLE public.app_user_preferences ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.backup_runs ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.backup_runs ALTER COLUMN run_at SET DEFAULT now();
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN amount SET DEFAULT 0;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN day_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.cash_flow_cash_in ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.cash_flow_day_locks ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.cash_flow_day_locks ALTER COLUMN is_locked SET DEFAULT true;
ALTER TABLE public.cash_flow_day_locks ALTER COLUMN locked_at SET DEFAULT now();
ALTER TABLE public.cash_flow_purchases ALTER COLUMN cash_amount SET DEFAULT 0;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.cash_flow_purchases ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.cash_flow_purchases ALTER COLUMN credit_amount SET DEFAULT 0;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN day_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN due_amount SET DEFAULT 0;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.cash_flow_purchases ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.cash_flow_purchases ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.cash_flow_purchases ALTER COLUMN verify_status SET DEFAULT 'pending'::cf_verify_status;
ALTER TABLE public.cash_handovers ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.cash_handovers ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.cash_handovers ALTER COLUMN day_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.cash_handovers ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.cash_handovers ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.cash_handovers ALTER COLUMN status SET DEFAULT 'pending'::cash_handover_status;
ALTER TABLE public.cash_handovers ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN cash_in_app SET DEFAULT 0;
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN cash_in_hand SET DEFAULT 0;
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN difference SET DEFAULT 0;
ALTER TABLE public.cash_in_hand_snapshots ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.cash_returns ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.cash_returns ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.cash_returns ALTER COLUMN day_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.cash_returns ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.cash_returns ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.cashiers ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.cashiers ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.cashiers ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.categories ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.categories ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.categories ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.cf_activity_log ALTER COLUMN actor SET DEFAULT auth.uid();
ALTER TABLE public.cf_activity_log ALTER COLUMN at SET DEFAULT now();
ALTER TABLE public.cf_activity_log ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.cf_activity_log ALTER COLUMN meta SET DEFAULT '{}'::jsonb;
ALTER TABLE public.company_aliases ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.company_aliases ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.company_aliases ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.company_aliases ALTER COLUMN source SET DEFAULT 'manual'::text;
ALTER TABLE public.company_aliases ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.company_aliases ALTER COLUMN usage_count SET DEFAULT 1;
ALTER TABLE public.company_opening ALTER COLUMN amount SET DEFAULT 175000;
ALTER TABLE public.company_opening ALTER COLUMN failed_attempts SET DEFAULT 0;
ALTER TABLE public.company_opening ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.company_opening ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.company_opening_balances ALTER COLUMN amount SET DEFAULT 0;
ALTER TABLE public.company_opening_balances ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.company_opening_balances ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.company_opening_balances ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.company_opening_balances ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.company_opening_history ALTER COLUMN changed_at SET DEFAULT now();
ALTER TABLE public.company_opening_history ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.company_transactions ALTER COLUMN amount SET DEFAULT 0;
ALTER TABLE public.company_transactions ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.company_transactions ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.company_transactions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.company_transactions ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.company_transactions ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.company_transactions ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.daily_closings ALTER COLUMN cash_sale SET DEFAULT 0;
ALTER TABLE public.daily_closings ALTER COLUMN counted_cash SET DEFAULT 0;
ALTER TABLE public.daily_closings ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.daily_closings ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.daily_closings ALTER COLUMN difference SET DEFAULT 0;
ALTER TABLE public.daily_closings ALTER COLUMN distribution SET DEFAULT '[]'::jsonb;
ALTER TABLE public.daily_closings ALTER COLUMN distribution_total SET DEFAULT 0;
ALTER TABLE public.daily_closings ALTER COLUMN expected_cash SET DEFAULT 0;
ALTER TABLE public.daily_closings ALTER COLUMN expense SET DEFAULT 0;
ALTER TABLE public.daily_closings ALTER COLUMN holders SET DEFAULT '[]'::jsonb;
ALTER TABLE public.daily_closings ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.daily_closings ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.daily_closings ALTER COLUMN opening_cash SET DEFAULT 0;
ALTER TABLE public.daily_closings ALTER COLUMN purchase SET DEFAULT 0;
ALTER TABLE public.daily_closings ALTER COLUMN status SET DEFAULT 'matched'::text;
ALTER TABLE public.daily_closings ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.daily_closings ALTER COLUMN withdraw SET DEFAULT 0;
ALTER TABLE public.emp_locations ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.emp_tracking ALTER COLUMN tracking_enabled SET DEFAULT false;
ALTER TABLE public.emp_tracking ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.employee_entries ALTER COLUMN amount SET DEFAULT 0;
ALTER TABLE public.employee_entries ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.employee_entries ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.employee_entries ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.employee_entries ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.employee_entries ALTER COLUMN kind SET DEFAULT 'cash'::text;
ALTER TABLE public.employee_entries ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.employee_expense_categories ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.employee_expense_categories ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.employee_expense_categories ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.employee_expense_categories ALTER COLUMN sort_order SET DEFAULT 0;
ALTER TABLE public.employee_expense_categories ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.employee_expenses ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.employee_expenses ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.employee_expenses ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.employee_expenses ALTER COLUMN kind SET DEFAULT 'expense'::text;
ALTER TABLE public.employee_expenses ALTER COLUMN status SET DEFAULT 'verified'::text;
ALTER TABLE public.employee_expenses ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.employee_expenses ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.employee_wallets ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.employee_wallets ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.employee_wallets ALTER COLUMN status SET DEFAULT 'active'::text;
ALTER TABLE public.employees ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.employees ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.employees ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.employees ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.employees ALTER COLUMN monthly_salary SET DEFAULT 0;
ALTER TABLE public.employees ALTER COLUMN status SET DEFAULT 'active'::text;
ALTER TABLE public.employees ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.entity_history ALTER COLUMN changed_at SET DEFAULT now();
ALTER TABLE public.entity_history ALTER COLUMN changes SET DEFAULT '{}'::jsonb;
ALTER TABLE public.entity_history ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.entry_approvals ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.entry_approvals ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.entry_approvals ALTER COLUMN status SET DEFAULT 'pending'::text;
ALTER TABLE public.entry_rules ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.entry_rules ALTER COLUMN rules SET DEFAULT '{}'::jsonb;
ALTER TABLE public.entry_rules ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.entry_warning_log ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.entry_warning_log ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.entry_warning_log ALTER COLUMN meta SET DEFAULT '{}'::jsonb;
ALTER TABLE public.er_delete_reasons ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.er_delete_reasons ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.erp_password_copies ALTER COLUMN set_at SET DEFAULT now();
ALTER TABLE public.erp_user_credentials ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.gs_change_log ALTER COLUMN changed_at SET DEFAULT now();
ALTER TABLE public.gs_change_log ALTER COLUMN id SET DEFAULT nextval('gs_change_log_id_seq'::regclass);
ALTER TABLE public.gs_month_files ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.gs_month_files ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.gs_sync_jobs ALTER COLUMN attempts SET DEFAULT 0;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN auto_retry SET DEFAULT true;
ALTER TABLE public.gs_sync_jobs ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.gs_sync_jobs ALTER COLUMN next_attempt_at SET DEFAULT now();
ALTER TABLE public.gs_sync_jobs ALTER COLUMN status SET DEFAULT 'pending'::text;
ALTER TABLE public.gs_sync_targets ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.gs_sync_targets ALTER COLUMN enabled SET DEFAULT false;
ALTER TABLE public.gs_sync_targets ALTER COLUMN extra_reports SET DEFAULT '{}'::text[];
ALTER TABLE public.gs_sync_targets ALTER COLUMN initial_completed SET DEFAULT false;
ALTER TABLE public.gs_sync_targets ALTER COLUMN initial_requested SET DEFAULT false;
ALTER TABLE public.gs_sync_targets ALTER COLUMN initial_source SET DEFAULT 0;
ALTER TABLE public.gs_sync_targets ALTER COLUMN next_attempt_at SET DEFAULT now();
ALTER TABLE public.gs_sync_targets ALTER COLUMN paused SET DEFAULT false;
ALTER TABLE public.gs_sync_targets ALTER COLUMN reconnect_required SET DEFAULT false;
ALTER TABLE public.gs_sync_targets ALTER COLUMN report_only SET DEFAULT false;
ALTER TABLE public.gs_sync_targets ALTER COLUMN report_revision SET DEFAULT 0;
ALTER TABLE public.gs_sync_targets ALTER COLUMN stock_inventory_enabled SET DEFAULT false;
ALTER TABLE public.gs_sync_targets ALTER COLUMN sync_create SET DEFAULT true;
ALTER TABLE public.gs_sync_targets ALTER COLUMN sync_delete SET DEFAULT true;
ALTER TABLE public.gs_sync_targets ALTER COLUMN sync_immediate SET DEFAULT true;
ALTER TABLE public.gs_sync_targets ALTER COLUMN sync_update SET DEFAULT true;
ALTER TABLE public.gs_sync_targets ALTER COLUMN wholesale_summary_enabled SET DEFAULT false;
ALTER TABLE public.image_library ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.image_library ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.image_search_cache ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.image_search_providers ALTER COLUMN enabled SET DEFAULT false;
ALTER TABLE public.image_search_providers ALTER COLUMN priority SET DEFAULT 99;
ALTER TABLE public.image_search_providers ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.image_search_providers ALTER COLUMN used_count SET DEFAULT 0;
ALTER TABLE public.image_search_settings ALTER COLUMN auto_fallback SET DEFAULT false;
ALTER TABLE public.image_search_settings ALTER COLUMN cache_days SET DEFAULT 30;
ALTER TABLE public.image_search_settings ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.image_search_settings ALTER COLUMN results_per_search SET DEFAULT 10;
ALTER TABLE public.inventory_layers ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.inventory_layers ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.inventory_layers ALTER COLUMN purchase_date SET DEFAULT now();
ALTER TABLE public.inventory_layers ALTER COLUMN unit_cost SET DEFAULT 0;
ALTER TABLE public.inventory_movements ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.inventory_movements ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.inventory_movements ALTER COLUMN shortage SET DEFAULT false;
ALTER TABLE public.inventory_movements ALTER COLUMN unit_cost SET DEFAULT 0;
ALTER TABLE public.invoice_settings ALTER COLUMN a4 SET DEFAULT '{"col_vat": true, "col_unit": true, "show_bank": true, "show_logo": true, "show_email": true, "show_phone": true, "show_stamp": false, "show_terms": true, "col_taxable": true, "col_vat_pct": true, "footer_text": "", "qr_position": "left", "show_name_ar": true, "show_website": false, "show_signature": false, "show_instructions": true}'::jsonb;
ALTER TABLE public.invoice_settings ALTER COLUMN a4_columns SET DEFAULT '[{"on": true, "key": "no"}, {"on": true, "key": "name"}, {"on": false, "key": "sku"}, {"on": false, "key": "description"}, {"on": true, "key": "qty"}, {"on": false, "key": "unit"}, {"on": true, "key": "unit_price"}, {"on": false, "key": "discount"}, {"on": true, "key": "taxable"}, {"on": true, "key": "vat_pct"}, {"on": true, "key": "vat"}, {"on": true, "key": "total"}]'::jsonb;
ALTER TABLE public.invoice_settings ALTER COLUMN allow_partial_credit SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN am80_fields SET DEFAULT '[{"on": true, "key": "name"}, {"on": false, "key": "sku"}, {"on": true, "key": "qty"}, {"on": true, "key": "unit_price"}, {"on": false, "key": "vat"}, {"on": true, "key": "total"}]'::jsonb;
ALTER TABLE public.invoice_settings ALTER COLUMN auto_submit SET DEFAULT false;
ALTER TABLE public.invoice_settings ALTER COLUMN cert_expiry_warning SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN cn_prefix SET DEFAULT 'CN-'::text;
ALTER TABLE public.invoice_settings ALTER COLUMN credit_reasons SET DEFAULT ARRAY['Goods returned'::text, 'Invoice cancellation'::text, 'Price reduction'::text, 'Correction of invoiced amount'::text];
ALTER TABLE public.invoice_settings ALTER COLUMN debit_reasons SET DEFAULT ARRAY['Additional quantity'::text, 'Price correction'::text, 'Additional consideration'::text, 'Correction of invoiced amount'::text];
ALTER TABLE public.invoice_settings ALTER COLUMN default_format SET DEFAULT 'am80'::text;
ALTER TABLE public.invoice_settings ALTER COLUMN dn_prefix SET DEFAULT 'DN-'::text;
ALTER TABLE public.invoice_settings ALTER COLUMN failure_alert SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_bank SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_email SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_instructions SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_phone SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_signature SET DEFAULT false;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_stamp SET DEFAULT false;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_terms SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN footer_show_website SET DEFAULT false;
ALTER TABLE public.invoice_settings ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.invoice_settings ALTER COLUMN inv_prefix SET DEFAULT 'INV-'::text;
ALTER TABLE public.invoice_settings ALTER COLUMN number_digits SET DEFAULT 6;
ALTER TABLE public.invoice_settings ALTER COLUMN old_balance_label SET DEFAULT 'Previous Balance'::text;
ALTER TABLE public.invoice_settings ALTER COLUMN outstanding_label SET DEFAULT 'Total Outstanding'::text;
ALTER TABLE public.invoice_settings ALTER COLUMN payment_terms_days SET DEFAULT 0;
ALTER TABLE public.invoice_settings ALTER COLUMN show_footer SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN show_old_balance SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN show_total_outstanding SET DEFAULT true;
ALTER TABLE public.invoice_settings ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.invoice_settings ALTER COLUMN year_in_number SET DEFAULT false;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN blocks SET DEFAULT '[]'::jsonb;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.invoice_v3_templates ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.invoice_v3_templates ALTER COLUMN is_default SET DEFAULT false;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN owner_id SET DEFAULT auth.uid();
ALTER TABLE public.invoice_v3_templates ALTER COLUMN settings SET DEFAULT '{}'::jsonb;
ALTER TABLE public.invoice_v3_templates ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.manual_payslip_batches ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.manual_payslip_batches ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.manual_payslip_batches ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.manual_payslip_batches ALTER COLUMN rows SET DEFAULT '[]'::jsonb;
ALTER TABLE public.manual_payslip_batches ALTER COLUMN title SET DEFAULT ''::text;
ALTER TABLE public.manual_payslip_batches ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.monthly_closings ALTER COLUMN bank_balance SET DEFAULT 0;
ALTER TABLE public.monthly_closings ALTER COLUMN closed_at SET DEFAULT now();
ALTER TABLE public.monthly_closings ALTER COLUMN company_expense SET DEFAULT 0;
ALTER TABLE public.monthly_closings ALTER COLUMN company_income SET DEFAULT 0;
ALTER TABLE public.monthly_closings ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.monthly_closings ALTER COLUMN final_business_profit SET DEFAULT 0;
ALTER TABLE public.monthly_closings ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.monthly_closings ALTER COLUMN snapshot SET DEFAULT '{}'::jsonb;
ALTER TABLE public.monthly_closings ALTER COLUMN status SET DEFAULT 'closed'::text;
ALTER TABLE public.monthly_closings ALTER COLUMN total_shop_cash_position SET DEFAULT 0;
ALTER TABLE public.monthly_closings ALTER COLUMN total_shop_expense SET DEFAULT 0;
ALTER TABLE public.monthly_closings ALTER COLUMN total_shop_income SET DEFAULT 0;
ALTER TABLE public.monthly_closings ALTER COLUMN total_shop_profit SET DEFAULT 0;
ALTER TABLE public.monthly_closings ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.monthly_snapshots ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.monthly_snapshots ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.monthly_snapshots ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.monthly_snapshots ALTER COLUMN is_hard_close SET DEFAULT false;
ALTER TABLE public.monthly_snapshots ALTER COLUMN payload SET DEFAULT '{}'::jsonb;
ALTER TABLE public.name_translations ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.notification_email_log ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.notification_email_log ALTER COLUMN sent_at SET DEFAULT now();
ALTER TABLE public.notification_recipients ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.notification_recipients ALTER COLUMN event_flags SET DEFAULT '{}'::jsonb;
ALTER TABLE public.notification_recipients ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.notification_recipients ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.notification_recipients ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.notification_tokens ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.notification_tokens ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.notification_tokens ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.overview_categories ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.overview_categories ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.overview_categories ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.overview_categories ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.overview_categories ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.overview_entries ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.overview_entries ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.overview_entries ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.overview_entries ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.overview_entries ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.owner_report_snapshots ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.owner_report_snapshots ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.owner_report_snapshots ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.parties ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.parties ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.parties ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.parties ALTER COLUMN opening_advance SET DEFAULT 0;
ALTER TABLE public.parties ALTER COLUMN opening_due SET DEFAULT 0;
ALTER TABLE public.parties ALTER COLUMN opening_payable SET DEFAULT 0;
ALTER TABLE public.parties ALTER COLUMN party_type SET DEFAULT 'customer'::party_type;
ALTER TABLE public.payslips ALTER COLUMN absence_deduction SET DEFAULT 0;
ALTER TABLE public.payslips ALTER COLUMN absent_days SET DEFAULT 0;
ALTER TABLE public.payslips ALTER COLUMN advance_deduction SET DEFAULT 0;
ALTER TABLE public.payslips ALTER COLUMN basic SET DEFAULT 0;
ALTER TABLE public.payslips ALTER COLUMN bonus SET DEFAULT 0;
ALTER TABLE public.payslips ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.payslips ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.payslips ALTER COLUMN net SET DEFAULT 0;
ALTER TABLE public.payslips ALTER COLUMN overtime_amount SET DEFAULT 0;
ALTER TABLE public.payslips ALTER COLUMN overtime_hours SET DEFAULT 0;
ALTER TABLE public.payslips ALTER COLUMN penalty SET DEFAULT 0;
ALTER TABLE public.payslips ALTER COLUMN status SET DEFAULT 'pending'::text;
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN changed_at SET DEFAULT now();
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN changed_by SET DEFAULT auth.uid();
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN new_value SET DEFAULT 0;
ALTER TABLE public.pos_customer_opening_edits ALTER COLUMN old_value SET DEFAULT 0;
ALTER TABLE public.pos_customers ALTER COLUMN country SET DEFAULT 'SA'::text;
ALTER TABLE public.pos_customers ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.pos_customers ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.pos_customers ALTER COLUMN credit_limit SET DEFAULT 0;
ALTER TABLE public.pos_customers ALTER COLUMN customer_type SET DEFAULT 'regular'::text;
ALTER TABLE public.pos_customers ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pos_customers ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.pos_customers ALTER COLUMN is_business SET DEFAULT false;
ALTER TABLE public.pos_customers ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.pos_customers ALTER COLUMN opening_due SET DEFAULT 0;
ALTER TABLE public.pos_customers ALTER COLUMN tags SET DEFAULT '{}'::text[];
ALTER TABLE public.pos_customers ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.pos_opening_stock_history ALTER COLUMN changed_at SET DEFAULT now();
ALTER TABLE public.pos_opening_stock_history ALTER COLUMN changed_by SET DEFAULT auth.uid();
ALTER TABLE public.pos_opening_stock_history ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pos_opening_stock_history ALTER COLUMN new_value SET DEFAULT 0;
ALTER TABLE public.pos_opening_stock_history ALTER COLUMN old_value SET DEFAULT 0;
ALTER TABLE public.pos_payment_allocations ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.pos_payments ALTER COLUMN allocated_amount SET DEFAULT 0;
ALTER TABLE public.pos_payments ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.pos_payments ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.pos_payments ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pos_payments ALTER COLUMN kind SET DEFAULT 'payment_in'::text;
ALTER TABLE public.pos_payments ALTER COLUMN method SET DEFAULT 'cash'::text;
ALTER TABLE public.pos_payments ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.pos_sale_edits ALTER COLUMN changed_at SET DEFAULT now();
ALTER TABLE public.pos_sale_edits ALTER COLUMN changed_by SET DEFAULT auth.uid();
ALTER TABLE public.pos_sale_edits ALTER COLUMN diff SET DEFAULT '{}'::jsonb;
ALTER TABLE public.pos_sale_edits ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.price_compare_products ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.price_compare_products ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.price_compare_products ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.price_compare_records ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.price_compare_records ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.price_compare_records ALTER COLUMN purchase_price SET DEFAULT 0;
ALTER TABLE public.price_compare_records ALTER COLUMN record_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.price_compare_records ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.profiles ALTER COLUMN can_create_customers SET DEFAULT true;
ALTER TABLE public.profiles ALTER COLUMN can_credit_sales SET DEFAULT true;
ALTER TABLE public.profiles ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.profiles ALTER COLUMN failed_login_count SET DEFAULT 0;
ALTER TABLE public.profiles ALTER COLUMN is_disabled SET DEFAULT false;
ALTER TABLE public.profiles ALTER COLUMN max_discount_pct SET DEFAULT 0;
ALTER TABLE public.profiles ALTER COLUMN salesman_settings SET DEFAULT '{}'::jsonb;
ALTER TABLE public.profit_snapshots ALTER COLUMN cash_position SET DEFAULT 0;
ALTER TABLE public.profit_snapshots ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.profit_snapshots ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.profit_snapshots ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.profit_snapshots ALTER COLUMN net_profit SET DEFAULT 0;
ALTER TABLE public.profit_snapshots ALTER COLUMN payload SET DEFAULT '{}'::jsonb;
ALTER TABLE public.profit_snapshots ALTER COLUMN total_expense SET DEFAULT 0;
ALTER TABLE public.pt_audit ALTER COLUMN actor SET DEFAULT auth.uid();
ALTER TABLE public.pt_audit ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.pt_audit ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pt_company_documents ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.pt_company_documents ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pt_company_documents ALTER COLUMN uploaded_by SET DEFAULT auth.uid();
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN lock_count SET DEFAULT 0;
ALTER TABLE public.pt_daily_ledgers ALTER COLUMN status SET DEFAULT 'open'::text;
ALTER TABLE public.pt_day_verifications ALTER COLUMN final_at SET DEFAULT now();
ALTER TABLE public.pt_day_verifications ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pt_day_verifications ALTER COLUMN revision SET DEFAULT 1;
ALTER TABLE public.pt_day_verifications ALTER COLUMN snapshot SET DEFAULT '{}'::jsonb;
ALTER TABLE public.pt_day_verifications ALTER COLUMN status SET DEFAULT 'final_verified'::text;
ALTER TABLE public.pt_entries ALTER COLUMN amount_mode SET DEFAULT 'inclusive'::text;
ALTER TABLE public.pt_entries ALTER COLUMN classification SET DEFAULT 'domestic'::text;
ALTER TABLE public.pt_entries ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.pt_entries ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.pt_entries ALTER COLUMN gross_halalas SET DEFAULT 0;
ALTER TABLE public.pt_entries ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pt_entries ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.pt_entries ALTER COLUMN net_halalas SET DEFAULT 0;
ALTER TABLE public.pt_entries ALTER COLUMN recoverable SET DEFAULT true;
ALTER TABLE public.pt_entries ALTER COLUMN status SET DEFAULT 'pending'::text;
ALTER TABLE public.pt_entries ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.pt_entries ALTER COLUMN vat_halalas SET DEFAULT 0;
ALTER TABLE public.pt_entries ALTER COLUMN vat_rate_bp SET DEFAULT 0;
ALTER TABLE public.pt_entries ALTER COLUMN vat_treatment SET DEFAULT 'standard'::text;
ALTER TABLE public.pt_entry_attachments ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.pt_entry_attachments ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.pt_entry_attachments ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pt_ledger_closings ALTER COLUMN closed_at SET DEFAULT now();
ALTER TABLE public.pt_ledger_closings ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pt_report_templates ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.pt_report_templates ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.pt_report_templates ALTER COLUMN is_default SET DEFAULT false;
ALTER TABLE public.pt_report_templates ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.pt_settings ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.pt_settings ALTER COLUMN standard_rate_bp SET DEFAULT 1500;
ALTER TABLE public.pt_settings ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.purchaser_companies ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.purchaser_companies ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.purchaser_companies ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.purchaser_companies ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.purchaser_companies ALTER COLUMN review_status SET DEFAULT 'approved'::text;
ALTER TABLE public.purchaser_companies ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.purchaser_companies ALTER COLUMN updated_by SET DEFAULT auth.uid();
ALTER TABLE public.purchaser_companies ALTER COLUMN verification_status SET DEFAULT 'not_checked'::text;
ALTER TABLE public.push_outbox ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.push_outbox ALTER COLUMN id SET DEFAULT nextval('push_outbox_id_seq'::regclass);
ALTER TABLE public.push_outbox ALTER COLUMN url SET DEFAULT '/'::text;
ALTER TABLE public.push_settings ALTER COLUMN alert_last SET DEFAULT '{}'::jsonb;
ALTER TABLE public.push_settings ALTER COLUMN alert_times SET DEFAULT '{"No Entry": "14:00", "Daily Summary": "22:30", "Closing Pending": "23:00", "Document Expiry": "08:00"}'::jsonb;
ALTER TABLE public.push_settings ALTER COLUMN enabled SET DEFAULT true;
ALTER TABLE public.push_settings ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.push_settings ALTER COLUMN notify_self SET DEFAULT false;
ALTER TABLE public.push_settings ALTER COLUMN rules SET DEFAULT '{}'::jsonb;
ALTER TABLE public.push_settings ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.push_subscriptions ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.push_subscriptions ALTER COLUMN id SET DEFAULT nextval('push_subscriptions_id_seq'::regclass);
ALTER TABLE public.push_user_access ALTER COLUMN access SET DEFAULT '{}'::jsonb;
ALTER TABLE public.push_user_access ALTER COLUMN prefs SET DEFAULT '{}'::jsonb;
ALTER TABLE public.push_user_access ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.push_vapid ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.push_vapid ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.rba_audit_logs ALTER COLUMN actor_user_id SET DEFAULT auth.uid();
ALTER TABLE public.rba_audit_logs ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.rba_audit_logs ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.rba_permissions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.rba_role_cashier_scope ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.rba_role_permissions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.rba_role_shop_scope ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.rba_roles ALTER COLUMN color SET DEFAULT 'primary'::text;
ALTER TABLE public.rba_roles ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.rba_roles ALTER COLUMN icon SET DEFAULT 'shield'::text;
ALTER TABLE public.rba_roles ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.rba_roles ALTER COLUMN status SET DEFAULT 'active'::text;
ALTER TABLE public.rba_roles ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.rba_user_roles ALTER COLUMN all_shops SET DEFAULT false;
ALTER TABLE public.rba_user_roles ALTER COLUMN assigned_at SET DEFAULT now();
ALTER TABLE public.rba_user_roles ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.rba_user_roles ALTER COLUMN shop_scope SET DEFAULT 'specific'::text;
ALTER TABLE public.rba_user_roles ALTER COLUMN status SET DEFAULT 'active'::text;
ALTER TABLE public.review_requests ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.review_requests ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.review_requests ALTER COLUMN status SET DEFAULT 'pending'::text;
ALTER TABLE public.sale_line_costs ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.sale_line_costs ALTER COLUMN fifo_cost SET DEFAULT 0;
ALTER TABLE public.sale_line_costs ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.sale_line_costs ALTER COLUMN layers_used SET DEFAULT '[]'::jsonb;
ALTER TABLE public.sale_line_costs ALTER COLUMN profit SET DEFAULT 0;
ALTER TABLE public.sale_line_costs ALTER COLUMN qty SET DEFAULT 0;
ALTER TABLE public.sale_line_costs ALTER COLUMN selling_price SET DEFAULT 0;
ALTER TABLE public.sales_return_items ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.sales_return_items ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.sales_return_items ALTER COLUMN line_value SET DEFAULT 0;
ALTER TABLE public.sales_return_items ALTER COLUMN price SET DEFAULT 0;
ALTER TABLE public.sales_returns ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.sales_returns ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.sales_returns ALTER COLUMN refund_amount SET DEFAULT 0;
ALTER TABLE public.sales_returns ALTER COLUMN refund_type SET DEFAULT 'due_reduction'::text;
ALTER TABLE public.sales_returns ALTER COLUMN return_value SET DEFAULT 0;
ALTER TABLE public.sales_returns ALTER COLUMN total_qty SET DEFAULT 0;
ALTER TABLE public.shop_ad_popup ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.shop_ad_popup ALTER COLUMN is_active SET DEFAULT false;
ALTER TABLE public.shop_ad_popup ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shop_ads ALTER COLUMN click_count SET DEFAULT 0;
ALTER TABLE public.shop_ads ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_ads ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_ads ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.shop_ads ALTER COLUMN link_type SET DEFAULT 'none'::text;
ALTER TABLE public.shop_ads ALTER COLUMN placement SET DEFAULT 'home'::text;
ALTER TABLE public.shop_ads ALTER COLUMN priority SET DEFAULT 0;
ALTER TABLE public.shop_ads ALTER COLUMN sort_order SET DEFAULT 0;
ALTER TABLE public.shop_ads ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shop_ads ALTER COLUMN view_count SET DEFAULT 0;
ALTER TABLE public.shop_banners ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_banners ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_banners ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.shop_banners ALTER COLUMN link_type SET DEFAULT 'none'::text;
ALTER TABLE public.shop_banners ALTER COLUMN sort_order SET DEFAULT 0;
ALTER TABLE public.shop_banners ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shop_categories ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_categories ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_categories ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.shop_categories ALTER COLUMN sort_order SET DEFAULT 0;
ALTER TABLE public.shop_categories ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shop_deliveries ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_deliveries ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.shop_deliveries ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_deliveries ALTER COLUMN lines SET DEFAULT '[]'::jsonb;
ALTER TABLE public.shop_deliveries ALTER COLUMN total_amount SET DEFAULT 0;
ALTER TABLE public.shop_deliveries ALTER COLUMN total_count SET DEFAULT 0;
ALTER TABLE public.shop_deliveries ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shop_delivery_men ALTER COLUMN active SET DEFAULT true;
ALTER TABLE public.shop_delivery_men ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_delivery_men ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.shop_delivery_men ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_entries ALTER COLUMN bank_sale SET DEFAULT 0;
ALTER TABLE public.shop_entries ALTER COLUMN cash_sale SET DEFAULT 0;
ALTER TABLE public.shop_entries ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_entries ALTER COLUMN credit_sale SET DEFAULT 0;
ALTER TABLE public.shop_entries ALTER COLUMN difference SET DEFAULT 0;
ALTER TABLE public.shop_entries ALTER COLUMN due_receivable SET DEFAULT 0;
ALTER TABLE public.shop_entries ALTER COLUMN expense_amount SET DEFAULT 0;
ALTER TABLE public.shop_entries ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_entries ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.shop_entries ALTER COLUMN pos_sale SET DEFAULT 0;
ALTER TABLE public.shop_entries ALTER COLUMN purchase_amount SET DEFAULT 0;
ALTER TABLE public.shop_entries ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.shop_entries ALTER COLUMN withdraw_amount SET DEFAULT 0;
ALTER TABLE public.shop_notifications ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_notifications ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_notifications ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.shop_notifications ALTER COLUMN is_pinned SET DEFAULT false;
ALTER TABLE public.shop_notifications ALTER COLUMN type SET DEFAULT 'important'::shop_notification_type;
ALTER TABLE public.shop_orders ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_orders ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_orders ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.shop_orders ALTER COLUMN items SET DEFAULT '[]'::jsonb;
ALTER TABLE public.shop_orders ALTER COLUMN order_number SET DEFAULT nextval('shop_orders_order_number_seq'::regclass);
ALTER TABLE public.shop_orders ALTER COLUMN status SET DEFAULT 'pending'::shop_order_status;
ALTER TABLE public.shop_orders ALTER COLUMN total SET DEFAULT 0;
ALTER TABLE public.shop_orders ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shop_popup_ads ALTER COLUMN auto_minimize_seconds SET DEFAULT 5;
ALTER TABLE public.shop_popup_ads ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_popup_ads ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_popup_ads ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.shop_popup_ads ALTER COLUMN link_type SET DEFAULT 'none'::text;
ALTER TABLE public.shop_popup_ads ALTER COLUMN sort_order SET DEFAULT 0;
ALTER TABLE public.shop_popup_ads ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shop_products ALTER COLUMN category_ids SET DEFAULT '{}'::uuid[];
ALTER TABLE public.shop_products ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_products ALTER COLUMN gallery_image_urls SET DEFAULT '{}'::text[];
ALTER TABLE public.shop_products ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_products ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.shop_products ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.shop_products ALTER COLUMN is_featured SET DEFAULT false;
ALTER TABLE public.shop_products ALTER COLUMN is_visible SET DEFAULT true;
ALTER TABLE public.shop_products ALTER COLUMN min_stock SET DEFAULT 0;
ALTER TABLE public.shop_products ALTER COLUMN price SET DEFAULT 0;
ALTER TABLE public.shop_products ALTER COLUMN purchase_price SET DEFAULT 0;
ALTER TABLE public.shop_products ALTER COLUMN search_keywords SET DEFAULT '{}'::text[];
ALTER TABLE public.shop_products ALTER COLUMN show_stock SET DEFAULT true;
ALTER TABLE public.shop_products ALTER COLUMN sort_order SET DEFAULT 0;
ALTER TABLE public.shop_products ALTER COLUMN stock SET DEFAULT 0;
ALTER TABLE public.shop_products ALTER COLUMN tax_inclusive SET DEFAULT true;
ALTER TABLE public.shop_products ALTER COLUMN tax_rate SET DEFAULT 15;
ALTER TABLE public.shop_products ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shop_purchases ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_purchases ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.shop_purchases ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_purchases ALTER COLUMN invoice_number SET DEFAULT nextval('shop_purchase_number_seq'::regclass);
ALTER TABLE public.shop_purchases ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.shop_purchases ALTER COLUMN items SET DEFAULT '[]'::jsonb;
ALTER TABLE public.shop_purchases ALTER COLUMN status SET DEFAULT 'completed'::text;
ALTER TABLE public.shop_purchases ALTER COLUMN subtotal SET DEFAULT 0;
ALTER TABLE public.shop_purchases ALTER COLUMN tax SET DEFAULT 0;
ALTER TABLE public.shop_purchases ALTER COLUMN total SET DEFAULT 0;
ALTER TABLE public.shop_purchases ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.shop_purchases ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shop_sales ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shop_sales ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.shop_sales ALTER COLUMN discount SET DEFAULT 0;
ALTER TABLE public.shop_sales ALTER COLUMN due_amount SET DEFAULT 0;
ALTER TABLE public.shop_sales ALTER COLUMN edit_count SET DEFAULT 0;
ALTER TABLE public.shop_sales ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shop_sales ALTER COLUMN invoice_number SET DEFAULT nextval('shop_sale_number_seq'::regclass);
ALTER TABLE public.shop_sales ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.shop_sales ALTER COLUMN items SET DEFAULT '[]'::jsonb;
ALTER TABLE public.shop_sales ALTER COLUMN paid_amount SET DEFAULT 0;
ALTER TABLE public.shop_sales ALTER COLUMN payment_breakdown SET DEFAULT '{}'::jsonb;
ALTER TABLE public.shop_sales ALTER COLUMN payment_method SET DEFAULT 'cash'::text;
ALTER TABLE public.shop_sales ALTER COLUMN status SET DEFAULT 'completed'::text;
ALTER TABLE public.shop_sales ALTER COLUMN subtotal SET DEFAULT 0;
ALTER TABLE public.shop_sales ALTER COLUMN tax SET DEFAULT 0;
ALTER TABLE public.shop_sales ALTER COLUMN total SET DEFAULT 0;
ALTER TABLE public.shop_sales ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.shop_sales ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.shops ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.shops ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.shops ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.shops ALTER COLUMN opening_cash SET DEFAULT 0;
ALTER TABLE public.shops ALTER COLUMN opening_credit SET DEFAULT 0;
ALTER TABLE public.shops ALTER COLUMN shop_code SET DEFAULT ('SH-'::text || lpad((nextval('shop_code_seq'::regclass))::text, 4, '0'::text));
ALTER TABLE public.shops ALTER COLUMN shop_type SET DEFAULT 'full_erp'::shop_type;
ALTER TABLE public.shops ALTER COLUMN status SET DEFAULT 'active'::text;
ALTER TABLE public.shops ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.stock_count_adjustments ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.stock_count_adjustments ALTER COLUMN diff_value SET DEFAULT 0;
ALTER TABLE public.stock_count_adjustments ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.stock_count_items ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.stock_count_items ALTER COLUMN frozen_qty SET DEFAULT 0;
ALTER TABLE public.stock_count_items ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.stock_count_items ALTER COLUMN purchase_price SET DEFAULT 0;
ALTER TABLE public.stock_count_items ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.stock_count_sessions ALTER COLUMN blind_count SET DEFAULT false;
ALTER TABLE public.stock_count_sessions ALTER COLUMN count_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.stock_count_sessions ALTER COLUMN counted_products SET DEFAULT 0;
ALTER TABLE public.stock_count_sessions ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.stock_count_sessions ALTER COLUMN diff_qty SET DEFAULT 0;
ALTER TABLE public.stock_count_sessions ALTER COLUMN diff_value SET DEFAULT 0;
ALTER TABLE public.stock_count_sessions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.stock_count_sessions ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.stock_count_sessions ALTER COLUMN scan_mode SET DEFAULT 'manual'::text;
ALTER TABLE public.stock_count_sessions ALTER COLUMN status SET DEFAULT 'draft'::text;
ALTER TABLE public.stock_count_sessions ALTER COLUMN stock_applied SET DEFAULT false;
ALTER TABLE public.stock_count_sessions ALTER COLUMN total_products SET DEFAULT 0;
ALTER TABLE public.stock_count_sessions ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.sub_categories ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.sub_categories ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.sub_categories ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.transactions ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.transactions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.transactions ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.transactions ALTER COLUMN payment_method SET DEFAULT 'cash'::pay_method;
ALTER TABLE public.transactions ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.user_page_access ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.user_roles ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.user_shop_access ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.user_shop_access ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.vault_actions ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.vault_actions ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.vault_actions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.vault_actions ALTER COLUMN is_done SET DEFAULT false;
ALTER TABLE public.vault_categories ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.vault_categories ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.vault_categories ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.vault_categories ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.vault_categories ALTER COLUMN kind SET DEFAULT 'document'::text;
ALTER TABLE public.vault_categories ALTER COLUMN sort_order SET DEFAULT 0;
ALTER TABLE public.vault_document_versions ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.vault_document_versions ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.vault_document_versions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.vault_document_versions ALTER COLUMN is_current SET DEFAULT true;
ALTER TABLE public.vault_document_versions ALTER COLUMN kind SET DEFAULT 'upload'::text;
ALTER TABLE public.vault_documents ALTER COLUMN allowed_roles SET DEFAULT '{}'::text[];
ALTER TABLE public.vault_documents ALTER COLUMN allowed_users SET DEFAULT '{}'::uuid[];
ALTER TABLE public.vault_documents ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.vault_documents ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.vault_documents ALTER COLUMN custom_reminders SET DEFAULT '{}'::date[];
ALTER TABLE public.vault_documents ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.vault_documents ALTER COLUMN is_archived SET DEFAULT false;
ALTER TABLE public.vault_documents ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.vault_documents ALTER COLUMN is_sensitive SET DEFAULT false;
ALTER TABLE public.vault_documents ALTER COLUMN reminder_days SET DEFAULT '{30,7}'::integer[];
ALTER TABLE public.vault_documents ALTER COLUMN renewal_fee_pending SET DEFAULT false;
ALTER TABLE public.vault_documents ALTER COLUMN tags SET DEFAULT '{}'::text[];
ALTER TABLE public.vault_documents ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.vault_documents ALTER COLUMN updated_by SET DEFAULT auth.uid();
ALTER TABLE public.vault_favorites ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.vault_favorites ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.vault_folders ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.vault_folders ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.vault_folders ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.vault_folders ALTER COLUMN sort_order SET DEFAULT 0;
ALTER TABLE public.vault_transactions ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.vault_transactions ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.vault_transactions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.vault_transactions ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.vault_transactions ALTER COLUMN payment_method SET DEFAULT 'cash'::text;
ALTER TABLE public.vault_transactions ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.vault_transactions ALTER COLUMN txn_type SET DEFAULT 'payment'::text;
ALTER TABLE public.vault_transactions ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.vault_transactions ALTER COLUMN updated_by SET DEFAULT auth.uid();
ALTER TABLE public.warehouse_items ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.warehouse_items ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.warehouse_items ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.warehouse_items ALTER COLUMN purchase_price SET DEFAULT 0;
ALTER TABLE public.warehouse_items ALTER COLUMN quantity SET DEFAULT 0;
ALTER TABLE public.warehouse_items ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.warehouse_ledger ALTER COLUMN amount SET DEFAULT 0;
ALTER TABLE public.warehouse_ledger ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.warehouse_ledger ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.warehouse_ledger ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.warehouse_ledger ALTER COLUMN paid_amount SET DEFAULT 0;
ALTER TABLE public.warehouse_ledger ALTER COLUMN payment_status SET DEFAULT 'cash'::wh_pay_status;
ALTER TABLE public.warehouse_ledger ALTER COLUMN remaining_due SET DEFAULT 0;
ALTER TABLE public.warehouse_ledger ALTER COLUMN txn_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.website_settings ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.website_settings ALTER COLUMN settings SET DEFAULT '{}'::jsonb;
ALTER TABLE public.website_settings ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.wholesale_expense_categories ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.wholesale_expense_categories ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.wholesale_expense_categories ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE public.wholesale_expense_categories ALTER COLUMN sort_order SET DEFAULT 0;
ALTER TABLE public.wholesale_expenses ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.wholesale_expenses ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.wholesale_expenses ALTER COLUMN expense_date SET DEFAULT (timezone('Asia/Riyadh'::text, now()))::date;
ALTER TABLE public.wholesale_expenses ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.wholesale_expenses ALTER COLUMN is_deleted SET DEFAULT false;
ALTER TABLE public.wholesale_expenses ALTER COLUMN paid_from SET DEFAULT 'cash'::text;
ALTER TABLE public.wholesale_expenses ALTER COLUMN payment_method SET DEFAULT 'cash'::pay_method;
ALTER TABLE public.wholesale_expenses ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.wholesale_stock_checks ALTER COLUMN checked_at SET DEFAULT now();
ALTER TABLE public.zatca_egs ALTER COLUMN branch_name SET DEFAULT 'Main Branch'::text;
ALTER TABLE public.zatca_egs ALTER COLUMN egs_name SET DEFAULT 'EGS-1'::text;
ALTER TABLE public.zatca_egs ALTER COLUMN egs_serial SET DEFAULT ('1-ShRiAh|2-ERP|3-'::text || (gen_random_uuid())::text);
ALTER TABLE public.zatca_egs ALTER COLUMN environment SET DEFAULT 'sandbox'::text;
ALTER TABLE public.zatca_egs ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.zatca_egs ALTER COLUMN industry SET DEFAULT 'Wholesale'::text;
ALTER TABLE public.zatca_egs ALTER COLUMN invoice_types SET DEFAULT '1100'::text;
ALTER TABLE public.zatca_egs ALTER COLUMN onboarding_status SET DEFAULT 'not_configured'::text;
ALTER TABLE public.zatca_egs ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.zatca_egs_secrets ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.zatca_egs_secrets ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.zatca_events ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.zatca_events ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.zatca_events ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.zatca_invoices ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.zatca_invoices ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.zatca_invoices ALTER COLUMN currency SET DEFAULT 'SAR'::text;
ALTER TABLE public.zatca_invoices ALTER COLUMN doc_type SET DEFAULT 'invoice'::text;
ALTER TABLE public.zatca_invoices ALTER COLUMN icv SET DEFAULT nextval('zatca_icv_seq'::regclass);
ALTER TABLE public.zatca_invoices ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.zatca_invoices ALTER COLUMN issued_at SET DEFAULT now();
ALTER TABLE public.zatca_invoices ALTER COLUMN uuid SET DEFAULT gen_random_uuid();
ALTER TABLE public.zatca_invoices ALTER COLUMN zatca_status SET DEFAULT 'not_submitted'::text;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN city SET DEFAULT 'Makkah'::text;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN country SET DEFAULT 'SA'::text;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN id SET DEFAULT 1;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN legal_name SET DEFAULT 'Azzouz WholeSale'::text;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN legal_name_ar SET DEFAULT 'عزوز للجملة'::text;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN phone SET DEFAULT '0553687388'::text;
ALTER TABLE public.zatca_seller_profile ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.zatca_seller_profile ALTER COLUMN vat_number SET DEFAULT '311339561300003'::text;

-- ===== Sequence ownership =====
ALTER SEQUENCE public.gs_change_log_id_seq OWNED BY public.gs_change_log.id;
ALTER SEQUENCE public.push_outbox_id_seq OWNED BY public.push_outbox.id;
ALTER SEQUENCE public.push_subscriptions_id_seq OWNED BY public.push_subscriptions.id;
ALTER SEQUENCE public.shop_orders_order_number_seq OWNED BY public.shop_orders.order_number;

-- ===== Keys and checks =====
ALTER TABLE public.activity_retention ADD CONSTRAINT activity_retention_days_check CHECK (((days >= 0) AND (days <= 3650)));
ALTER TABLE public.activity_retention ADD CONSTRAINT activity_retention_id_check CHECK ((id = 1));
ALTER TABLE public.activity_retention ADD CONSTRAINT activity_retention_pkey PRIMARY KEY (id);
ALTER TABLE public.ai_config ADD CONSTRAINT ai_config_id_check CHECK ((id = 1));
ALTER TABLE public.ai_config ADD CONSTRAINT ai_config_pkey PRIMARY KEY (id);
ALTER TABLE public.ai_memory ADD CONSTRAINT ai_memory_note_check CHECK (((char_length(note) >= 2) AND (char_length(note) <= 300)));
ALTER TABLE public.ai_memory ADD CONSTRAINT ai_memory_pkey PRIMARY KEY (id);
ALTER TABLE public.ai_usage_log ADD CONSTRAINT ai_usage_log_pkey PRIMARY KEY (id);
ALTER TABLE public.app_operation_audit ADD CONSTRAINT app_operation_audit_pkey PRIMARY KEY (id);
ALTER TABLE public.app_settings ADD CONSTRAINT app_settings_id_check CHECK ((id = 1));
ALTER TABLE public.app_settings ADD CONSTRAINT app_settings_pkey PRIMARY KEY (id);
ALTER TABLE public.app_settings ADD CONSTRAINT app_settings_stock_validation_mode_chk CHECK ((stock_validation_mode = ANY (ARRAY['block'::text, 'allow_negative'::text])));
ALTER TABLE public.app_user_connections ADD CONSTRAINT app_user_connections_pkey PRIMARY KEY (id);
ALTER TABLE public.app_user_connections ADD CONSTRAINT app_user_connections_user_id_connector_id_key UNIQUE (user_id, connector_id);
ALTER TABLE public.app_user_preferences ADD CONSTRAINT app_user_preferences_pkey PRIMARY KEY (user_id);
ALTER TABLE public.backup_runs ADD CONSTRAINT backup_runs_pkey PRIMARY KEY (id);
ALTER TABLE public.cash_flow_cash_in ADD CONSTRAINT cash_flow_cash_in_amount_check CHECK ((amount >= (0)::numeric));
ALTER TABLE public.cash_flow_cash_in ADD CONSTRAINT cash_flow_cash_in_pkey PRIMARY KEY (id);
ALTER TABLE public.cash_flow_day_locks ADD CONSTRAINT cash_flow_day_locks_pkey PRIMARY KEY (id);
ALTER TABLE public.cash_flow_day_locks ADD CONSTRAINT cash_flow_day_locks_shop_id_day_date_key UNIQUE (shop_id, day_date);
ALTER TABLE public.cash_flow_purchases ADD CONSTRAINT cash_flow_purchases_cash_amount_check CHECK ((cash_amount >= (0)::numeric));
ALTER TABLE public.cash_flow_purchases ADD CONSTRAINT cash_flow_purchases_credit_amount_check CHECK ((credit_amount >= (0)::numeric));
ALTER TABLE public.cash_flow_purchases ADD CONSTRAINT cash_flow_purchases_due_amount_check CHECK ((due_amount >= (0)::numeric));
ALTER TABLE public.cash_flow_purchases ADD CONSTRAINT cash_flow_purchases_pkey PRIMARY KEY (id);
ALTER TABLE public.cash_handovers ADD CONSTRAINT cash_handovers_amount_check CHECK ((amount > (0)::numeric));
ALTER TABLE public.cash_handovers ADD CONSTRAINT cash_handovers_pkey PRIMARY KEY (id);
ALTER TABLE public.cash_in_hand_snapshots ADD CONSTRAINT cash_in_hand_snapshots_pkey PRIMARY KEY (id);
ALTER TABLE public.cash_returns ADD CONSTRAINT cash_returns_amount_check CHECK ((amount > (0)::numeric));
ALTER TABLE public.cash_returns ADD CONSTRAINT cash_returns_pkey PRIMARY KEY (id);
ALTER TABLE public.cashiers ADD CONSTRAINT cashiers_pkey PRIMARY KEY (id);
ALTER TABLE public.categories ADD CONSTRAINT categories_name_txn_type_key UNIQUE (name, txn_type);
ALTER TABLE public.categories ADD CONSTRAINT categories_pkey PRIMARY KEY (id);
ALTER TABLE public.categories ADD CONSTRAINT categories_txn_type_check CHECK ((txn_type = ANY (ARRAY['cash_in'::text, 'cash_out'::text])));
ALTER TABLE public.cf_activity_log ADD CONSTRAINT cf_activity_log_pkey PRIMARY KEY (id);
ALTER TABLE public.company_aliases ADD CONSTRAINT company_aliases_alias_normalized_canonical_key UNIQUE (alias_normalized, canonical);
ALTER TABLE public.company_aliases ADD CONSTRAINT company_aliases_pkey PRIMARY KEY (id);
ALTER TABLE public.company_opening ADD CONSTRAINT company_opening_id_check CHECK ((id = 1));
ALTER TABLE public.company_opening ADD CONSTRAINT company_opening_pkey PRIMARY KEY (id);
ALTER TABLE public.company_opening_balances ADD CONSTRAINT company_opening_balances_month_key UNIQUE (month);
ALTER TABLE public.company_opening_balances ADD CONSTRAINT company_opening_balances_pkey PRIMARY KEY (id);
ALTER TABLE public.company_opening_history ADD CONSTRAINT company_opening_history_pkey PRIMARY KEY (id);
ALTER TABLE public.company_transactions ADD CONSTRAINT company_transactions_pkey PRIMARY KEY (id);
ALTER TABLE public.company_transactions ADD CONSTRAINT company_transactions_txn_type_check CHECK ((txn_type = ANY (ARRAY['income'::text, 'expense'::text])));
ALTER TABLE public.daily_closings ADD CONSTRAINT daily_closings_pkey PRIMARY KEY (id);
ALTER TABLE public.emp_locations ADD CONSTRAINT emp_locations_pkey PRIMARY KEY (id);
ALTER TABLE public.emp_tracking ADD CONSTRAINT emp_tracking_pkey PRIMARY KEY (user_id);
ALTER TABLE public.employee_entries ADD CONSTRAINT employee_entries_amount_check CHECK ((amount >= (0)::numeric));
ALTER TABLE public.employee_entries ADD CONSTRAINT employee_entries_pkey PRIMARY KEY (id);
ALTER TABLE public.employee_expense_categories ADD CONSTRAINT employee_expense_categories_name_key UNIQUE (name);
ALTER TABLE public.employee_expense_categories ADD CONSTRAINT employee_expense_categories_pkey PRIMARY KEY (id);
ALTER TABLE public.employee_expenses ADD CONSTRAINT employee_expenses_amount_check CHECK ((amount > (0)::numeric));
ALTER TABLE public.employee_expenses ADD CONSTRAINT employee_expenses_kind_category_chk CHECK (((kind = 'deposit'::text) OR ((category IS NOT NULL) AND (length(btrim(category)) > 0))));
ALTER TABLE public.employee_expenses ADD CONSTRAINT employee_expenses_kind_chk CHECK ((kind = ANY (ARRAY['expense'::text, 'deposit'::text])));
ALTER TABLE public.employee_expenses ADD CONSTRAINT employee_expenses_pkey PRIMARY KEY (id);
ALTER TABLE public.employee_expenses ADD CONSTRAINT employee_expenses_status_chk CHECK ((status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text])));
ALTER TABLE public.employee_wallets ADD CONSTRAINT employee_wallets_employee_id_key UNIQUE (employee_id);
ALTER TABLE public.employee_wallets ADD CONSTRAINT employee_wallets_pkey PRIMARY KEY (id);
ALTER TABLE public.employees ADD CONSTRAINT employees_pkey PRIMARY KEY (id);
ALTER TABLE public.employees ADD CONSTRAINT employees_status_check CHECK ((status = ANY (ARRAY['active'::text, 'inactive'::text])));
ALTER TABLE public.employees ADD CONSTRAINT employees_user_id_key UNIQUE (user_id);
ALTER TABLE public.entity_history ADD CONSTRAINT entity_history_pkey PRIMARY KEY (id);
ALTER TABLE public.entry_approvals ADD CONSTRAINT entry_approvals_action_check CHECK ((action = ANY (ARRAY['create'::text, 'edit'::text, 'delete'::text, 'reopen'::text])));
ALTER TABLE public.entry_approvals ADD CONSTRAINT entry_approvals_pkey PRIMARY KEY (id);
ALTER TABLE public.entry_approvals ADD CONSTRAINT entry_approvals_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'used'::text])));
ALTER TABLE public.entry_rules ADD CONSTRAINT entry_rules_pkey PRIMARY KEY (id);
ALTER TABLE public.entry_rules ADD CONSTRAINT entry_rules_user_id_key UNIQUE (user_id);
ALTER TABLE public.entry_warning_log ADD CONSTRAINT entry_warning_log_pkey PRIMARY KEY (id);
ALTER TABLE public.er_delete_reasons ADD CONSTRAINT er_delete_reasons_pkey PRIMARY KEY (id);
ALTER TABLE public.erp_password_copies ADD CONSTRAINT erp_password_copies_pkey PRIMARY KEY (user_id);
ALTER TABLE public.erp_user_credentials ADD CONSTRAINT erp_user_credentials_pkey PRIMARY KEY (user_id);
ALTER TABLE public.gs_change_log ADD CONSTRAINT gs_change_log_pkey PRIMARY KEY (id);
ALTER TABLE public.gs_month_files ADD CONSTRAINT gs_month_files_pkey PRIMARY KEY (id);
ALTER TABLE public.gs_month_files ADD CONSTRAINT gs_month_files_user_id_spreadsheet_id_key UNIQUE (user_id, spreadsheet_id);
ALTER TABLE public.gs_oauth_pending ADD CONSTRAINT gs_oauth_pending_pkey PRIMARY KEY (user_id);
ALTER TABLE public.gs_report_delivery_tickets ADD CONSTRAINT gs_report_delivery_tickets_pkey PRIMARY KEY (token_hash);
ALTER TABLE public.gs_sync_jobs ADD CONSTRAINT gs_sync_jobs_operation_check CHECK ((operation = ANY (ARRAY['Create'::text, 'Update'::text, 'Delete'::text, 'Initial'::text])));
ALTER TABLE public.gs_sync_jobs ADD CONSTRAINT gs_sync_jobs_pkey PRIMARY KEY (id);
ALTER TABLE public.gs_sync_jobs ADD CONSTRAINT gs_sync_jobs_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'successful'::text, 'failed'::text])));
ALTER TABLE public.gs_sync_sources ADD CONSTRAINT gs_sync_sources_pkey PRIMARY KEY (table_name);
ALTER TABLE public.gs_sync_sources ADD CONSTRAINT gs_sync_sources_title_key UNIQUE (title);
ALTER TABLE public.gs_sync_targets ADD CONSTRAINT gs_sync_targets_month_filter_chk CHECK (((month_filter IS NULL) OR (month_filter ~ '^\d{4}-(0[1-9]|1[0-2])$'::text)));
ALTER TABLE public.gs_sync_targets ADD CONSTRAINT gs_sync_targets_pkey PRIMARY KEY (user_id);
ALTER TABLE public.gs_sync_targets ADD CONSTRAINT gs_sync_targets_spreadsheet_id_key UNIQUE (spreadsheet_id);
ALTER TABLE public.image_library ADD CONSTRAINT image_library_pkey PRIMARY KEY (id);
ALTER TABLE public.image_library ADD CONSTRAINT image_library_url_key UNIQUE (url);
ALTER TABLE public.image_search_cache ADD CONSTRAINT image_search_cache_pkey PRIMARY KEY (query_key);
ALTER TABLE public.image_search_providers ADD CONSTRAINT image_search_providers_pkey PRIMARY KEY (provider);
ALTER TABLE public.image_search_providers ADD CONSTRAINT image_search_providers_provider_check CHECK ((provider = ANY (ARRAY['serper'::text, 'serpapi'::text, 'brave'::text, 'duckduckgo'::text, 'bing'::text])));
ALTER TABLE public.image_search_settings ADD CONSTRAINT image_search_settings_id_check CHECK ((id = 1));
ALTER TABLE public.image_search_settings ADD CONSTRAINT image_search_settings_pkey PRIMARY KEY (id);
ALTER TABLE public.image_search_settings ADD CONSTRAINT image_search_settings_results_per_search_check CHECK (((results_per_search >= 3) AND (results_per_search <= 20)));
ALTER TABLE public.inventory_layers ADD CONSTRAINT inventory_layers_owner_type_check CHECK ((owner_type = ANY (ARRAY['shop'::text, 'salesman'::text])));
ALTER TABLE public.inventory_layers ADD CONSTRAINT inventory_layers_pkey PRIMARY KEY (id);
ALTER TABLE public.inventory_movements ADD CONSTRAINT inventory_movements_pkey PRIMARY KEY (id);
ALTER TABLE public.invoice_settings ADD CONSTRAINT invoice_settings_id_check CHECK ((id = 1));
ALTER TABLE public.invoice_settings ADD CONSTRAINT invoice_settings_number_digits_check CHECK (((number_digits >= 4) AND (number_digits <= 10)));
ALTER TABLE public.invoice_settings ADD CONSTRAINT invoice_settings_payment_terms_days_check CHECK (((payment_terms_days >= 0) AND (payment_terms_days <= 365)));
ALTER TABLE public.invoice_settings ADD CONSTRAINT invoice_settings_pkey PRIMARY KEY (id);
ALTER TABLE public.invoice_settings ADD CONSTRAINT invoice_settings_prefix_chk CHECK (((inv_prefix ~ '^[A-Za-z0-9-]{1,10}$'::text) AND (cn_prefix ~ '^[A-Za-z0-9-]{1,10}$'::text) AND (dn_prefix ~ '^[A-Za-z0-9-]{1,10}$'::text) AND (inv_prefix <> cn_prefix) AND (inv_prefix <> dn_prefix) AND (cn_prefix <> dn_prefix)));
ALTER TABLE public.invoice_settings ADD CONSTRAINT invoice_settings_shared_chk CHECK (((default_format = ANY (ARRAY['a4'::text, 'am80'::text])) AND ((char_length(btrim(old_balance_label)) >= 1) AND (char_length(btrim(old_balance_label)) <= 40)) AND ((char_length(btrim(outstanding_label)) >= 1) AND (char_length(btrim(outstanding_label)) <= 40)) AND ((footer_text IS NULL) OR (char_length(footer_text) <= 1000)) AND (jsonb_typeof(a4_columns) = 'array'::text) AND (jsonb_typeof(am80_fields) = 'array'::text)));
ALTER TABLE public.invoice_v3_templates ADD CONSTRAINT invoice_v3_templates_pkey PRIMARY KEY (id);
ALTER TABLE public.manual_payslip_batches ADD CONSTRAINT manual_payslip_batches_pkey PRIMARY KEY (id);
ALTER TABLE public.monthly_closings ADD CONSTRAINT monthly_closings_month_key UNIQUE (month);
ALTER TABLE public.monthly_closings ADD CONSTRAINT monthly_closings_pkey PRIMARY KEY (id);
ALTER TABLE public.monthly_closings ADD CONSTRAINT monthly_closings_status_check CHECK ((status = ANY (ARRAY['closed'::text, 'reopened'::text])));
ALTER TABLE public.monthly_snapshots ADD CONSTRAINT monthly_snapshots_month_unique UNIQUE (month);
ALTER TABLE public.monthly_snapshots ADD CONSTRAINT monthly_snapshots_pkey PRIMARY KEY (id);
ALTER TABLE public.name_translations ADD CONSTRAINT name_translations_pkey PRIMARY KEY (src, lang);
ALTER TABLE public.notification_email_log ADD CONSTRAINT notification_email_log_pkey PRIMARY KEY (id);
ALTER TABLE public.notification_recipients ADD CONSTRAINT notification_recipients_email_key UNIQUE (email);
ALTER TABLE public.notification_recipients ADD CONSTRAINT notification_recipients_pkey PRIMARY KEY (id);
ALTER TABLE public.notification_tokens ADD CONSTRAINT notification_tokens_pkey PRIMARY KEY (id);
ALTER TABLE public.notification_tokens ADD CONSTRAINT notification_tokens_token_key UNIQUE (token);
ALTER TABLE public.overview_categories ADD CONSTRAINT overview_categories_pkey PRIMARY KEY (id);
ALTER TABLE public.overview_entries ADD CONSTRAINT overview_entries_amount_check CHECK ((amount >= (0)::numeric));
ALTER TABLE public.overview_entries ADD CONSTRAINT overview_entries_pkey PRIMARY KEY (id);
ALTER TABLE public.owner_report_snapshots ADD CONSTRAINT owner_report_snapshots_pkey PRIMARY KEY (id);
ALTER TABLE public.parties ADD CONSTRAINT parties_pkey PRIMARY KEY (id);
ALTER TABLE public.payslips ADD CONSTRAINT payslips_absent_days_check CHECK (((absent_days >= (0)::numeric) AND (absent_days <= (31)::numeric)));
ALTER TABLE public.payslips ADD CONSTRAINT payslips_advance_deduction_check CHECK ((advance_deduction >= (0)::numeric));
ALTER TABLE public.payslips ADD CONSTRAINT payslips_bonus_check CHECK ((bonus >= (0)::numeric));
ALTER TABLE public.payslips ADD CONSTRAINT payslips_employee_id_month_key UNIQUE (employee_id, month);
ALTER TABLE public.payslips ADD CONSTRAINT payslips_month_check CHECK ((month = (date_trunc('month'::text, (month)::timestamp with time zone))::date));
ALTER TABLE public.payslips ADD CONSTRAINT payslips_overtime_amount_check CHECK ((overtime_amount >= (0)::numeric));
ALTER TABLE public.payslips ADD CONSTRAINT payslips_overtime_hours_check CHECK ((overtime_hours >= (0)::numeric));
ALTER TABLE public.payslips ADD CONSTRAINT payslips_penalty_check CHECK ((penalty >= (0)::numeric));
ALTER TABLE public.payslips ADD CONSTRAINT payslips_pkey PRIMARY KEY (id);
ALTER TABLE public.payslips ADD CONSTRAINT payslips_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text])));
ALTER TABLE public.pos_customer_opening_edits ADD CONSTRAINT pos_customer_opening_edits_pkey PRIMARY KEY (id);
ALTER TABLE public.pos_customers ADD CONSTRAINT pos_customers_pkey PRIMARY KEY (id);
ALTER TABLE public.pos_opening_stock_history ADD CONSTRAINT pos_opening_stock_history_pkey PRIMARY KEY (id);
ALTER TABLE public.pos_payment_allocations ADD CONSTRAINT pos_payment_allocations_amount_check CHECK ((amount > (0)::numeric));
ALTER TABLE public.pos_payment_allocations ADD CONSTRAINT pos_payment_allocations_pkey PRIMARY KEY (id);
ALTER TABLE public.pos_payments ADD CONSTRAINT pos_payments_amount_check CHECK ((amount >= (0)::numeric));
ALTER TABLE public.pos_payments ADD CONSTRAINT pos_payments_pkey PRIMARY KEY (id);
ALTER TABLE public.pos_sale_edits ADD CONSTRAINT pos_sale_edits_pkey PRIMARY KEY (id);
ALTER TABLE public.price_compare_products ADD CONSTRAINT price_compare_products_pkey PRIMARY KEY (id);
ALTER TABLE public.price_compare_records ADD CONSTRAINT price_compare_records_pkey PRIMARY KEY (id);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);
ALTER TABLE public.profit_snapshots ADD CONSTRAINT profit_snapshots_pkey PRIMARY KEY (id);
ALTER TABLE public.profit_snapshots ADD CONSTRAINT profit_snapshots_scope_check CHECK ((scope = ANY (ARRAY['shop'::text, 'company'::text])));
ALTER TABLE public.pt_audit ADD CONSTRAINT pt_audit_pkey PRIMARY KEY (id);
ALTER TABLE public.pt_company_documents ADD CONSTRAINT pt_company_documents_doc_type_check CHECK ((doc_type = ANY (ARRAY['vat_certificate'::text, 'cr_certificate'::text, 'supporting'::text])));
ALTER TABLE public.pt_company_documents ADD CONSTRAINT pt_company_documents_pkey PRIMARY KEY (id);
ALTER TABLE public.pt_daily_ledgers ADD CONSTRAINT pt_daily_ledgers_pkey PRIMARY KEY (id);
ALTER TABLE public.pt_daily_ledgers ADD CONSTRAINT pt_daily_ledgers_shop_id_business_date_key UNIQUE (shop_id, business_date);
ALTER TABLE public.pt_daily_ledgers ADD CONSTRAINT pt_daily_ledgers_status_check CHECK ((status = ANY (ARRAY['open'::text, 'locked'::text])));
ALTER TABLE public.pt_day_verifications ADD CONSTRAINT pt_day_verifications_pkey PRIMARY KEY (id);
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_amount_mode_check CHECK ((amount_mode = ANY (ARRAY['inclusive'::text, 'exclusive'::text])));
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_classification_check CHECK ((classification = ANY (ARRAY['domestic'::text, 'import'::text, 'reverse_charge'::text])));
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_entered_halalas_check CHECK ((entered_halalas > 0));
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_entry_type_check CHECK ((entry_type = ANY (ARRAY['purchase'::text, 'cash_in'::text])));
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_payment_type_check CHECK ((payment_type = ANY (ARRAY['cash'::text, 'bank'::text, 'due'::text, 'partial'::text])));
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_pkey PRIMARY KEY (id);
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text])));
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_vat_treatment_check CHECK ((vat_treatment = ANY (ARRAY['standard'::text, 'zero'::text, 'exempt'::text, 'out_of_scope'::text])));
ALTER TABLE public.pt_entry_attachments ADD CONSTRAINT pt_entry_attachments_path_key UNIQUE (path);
ALTER TABLE public.pt_entry_attachments ADD CONSTRAINT pt_entry_attachments_pkey PRIMARY KEY (id);
ALTER TABLE public.pt_ledger_closings ADD CONSTRAINT pt_ledger_closings_ledger_id_version_key UNIQUE (ledger_id, version);
ALTER TABLE public.pt_ledger_closings ADD CONSTRAINT pt_ledger_closings_pkey PRIMARY KEY (id);
ALTER TABLE public.pt_report_templates ADD CONSTRAINT pt_report_templates_configuration_check CHECK ((jsonb_typeof(configuration) = 'object'::text));
ALTER TABLE public.pt_report_templates ADD CONSTRAINT pt_report_templates_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 100)));
ALTER TABLE public.pt_report_templates ADD CONSTRAINT pt_report_templates_pkey PRIMARY KEY (id);
ALTER TABLE public.pt_settings ADD CONSTRAINT pt_settings_id_check CHECK ((id = 1));
ALTER TABLE public.pt_settings ADD CONSTRAINT pt_settings_pkey PRIMARY KEY (id);
ALTER TABLE public.pt_settings ADD CONSTRAINT pt_settings_standard_rate_bp_check CHECK (((standard_rate_bp >= 0) AND (standard_rate_bp <= 10000)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_additional_number_check CHECK (((additional_number IS NULL) OR (length(btrim(additional_number)) <= 40)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_arabic_name_check CHECK (((arabic_name IS NULL) OR ((length(btrim(arabic_name)) >= 1) AND (length(btrim(arabic_name)) <= 300))));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_building_number_check CHECK (((building_number IS NULL) OR (length(btrim(building_number)) <= 40)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_city_check CHECK (((city IS NULL) OR (length(btrim(city)) <= 120)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_code_check CHECK (((code IS NULL) OR ((length(btrim(code)) >= 1) AND (length(btrim(code)) <= 40))));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_contact_person_check CHECK (((contact_person IS NULL) OR (length(btrim(contact_person)) <= 160)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_country_check CHECK (((country IS NULL) OR ((length(btrim(country)) >= 1) AND (length(btrim(country)) <= 80))));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_cr_number_check CHECK (((cr_number IS NULL) OR ((length(btrim(cr_number)) >= 1) AND (length(btrim(cr_number)) <= 40))));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_description_check CHECK (((description IS NULL) OR (length(description) <= 1000)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_district_check CHECK (((district IS NULL) OR (length(btrim(district)) <= 120)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_email_check CHECK (((email IS NULL) OR (length(btrim(email)) <= 200)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_full_address_check CHECK (((full_address IS NULL) OR (length(btrim(full_address)) <= 500)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_legal_name_check CHECK (((legal_name IS NULL) OR ((length(btrim(legal_name)) >= 1) AND (length(btrim(legal_name)) <= 300))));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_mobile_number_check CHECK (((mobile_number IS NULL) OR (length(btrim(mobile_number)) <= 40)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 160)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_phone_check CHECK (((phone IS NULL) OR (length(phone) <= 40)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_pkey PRIMARY KEY (id);
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_postal_code_check CHECK (((postal_code IS NULL) OR (length(btrim(postal_code)) <= 20)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_review_status_check CHECK ((review_status = ANY (ARRAY['approved'::text, 'pending'::text, 'rejected'::text])));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_street_name_check CHECK (((street_name IS NULL) OR (length(btrim(street_name)) <= 160)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_supplier_type_check CHECK (((supplier_type IS NULL) OR (supplier_type = ANY (ARRAY['saudi_company'::text, 'saudi_individual'::text, 'foreign_supplier'::text, 'government_entity'::text, 'other'::text]))));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_vat_status_check CHECK (((vat_status IS NULL) OR (vat_status = ANY (ARRAY['registered'::text, 'not_registered'::text, 'unknown'::text, 'pending_verification'::text]))));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_verification_notes_check CHECK (((verification_notes IS NULL) OR (length(btrim(verification_notes)) <= 1000)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_verification_status_check CHECK ((verification_status = ANY (ARRAY['not_checked'::text, 'format_validated'::text, 'verification_pending'::text, 'manually_verified'::text, 'verification_failed'::text])));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_website_check CHECK (((website IS NULL) OR (length(btrim(website)) <= 300)));
ALTER TABLE public.purchaser_companies ADD CONSTRAINT purchaser_companies_whatsapp_number_check CHECK (((whatsapp_number IS NULL) OR (length(btrim(whatsapp_number)) <= 40)));
ALTER TABLE public.push_outbox ADD CONSTRAINT push_outbox_pkey PRIMARY KEY (id);
ALTER TABLE public.push_settings ADD CONSTRAINT push_settings_id_check CHECK ((id = 1));
ALTER TABLE public.push_settings ADD CONSTRAINT push_settings_pkey PRIMARY KEY (id);
ALTER TABLE public.push_subscriptions ADD CONSTRAINT push_subscriptions_endpoint_key UNIQUE (endpoint);
ALTER TABLE public.push_subscriptions ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);
ALTER TABLE public.push_tickets ADD CONSTRAINT push_tickets_pkey PRIMARY KEY (token_hash);
ALTER TABLE public.push_user_access ADD CONSTRAINT push_user_access_pkey PRIMARY KEY (user_id);
ALTER TABLE public.push_vapid ADD CONSTRAINT push_vapid_id_check CHECK ((id = 1));
ALTER TABLE public.push_vapid ADD CONSTRAINT push_vapid_pkey PRIMARY KEY (id);
ALTER TABLE public.rba_audit_logs ADD CONSTRAINT rba_audit_logs_pkey PRIMARY KEY (id);
ALTER TABLE public.rba_permissions ADD CONSTRAINT rba_permissions_permission_key_key UNIQUE (permission_key);
ALTER TABLE public.rba_permissions ADD CONSTRAINT rba_permissions_pkey PRIMARY KEY (id);
ALTER TABLE public.rba_role_cashier_scope ADD CONSTRAINT rba_role_cashier_scope_pkey PRIMARY KEY (id);
ALTER TABLE public.rba_role_cashier_scope ADD CONSTRAINT rba_role_cashier_scope_user_role_id_cashier_id_key UNIQUE (user_role_id, cashier_id);
ALTER TABLE public.rba_role_permissions ADD CONSTRAINT rba_role_permissions_pkey PRIMARY KEY (id);
ALTER TABLE public.rba_role_permissions ADD CONSTRAINT rba_role_permissions_role_id_permission_key_key UNIQUE (role_id, permission_key);
ALTER TABLE public.rba_role_shop_scope ADD CONSTRAINT rba_role_shop_scope_pkey PRIMARY KEY (id);
ALTER TABLE public.rba_role_shop_scope ADD CONSTRAINT rba_role_shop_scope_user_role_id_shop_id_key UNIQUE (user_role_id, shop_id);
ALTER TABLE public.rba_roles ADD CONSTRAINT rba_roles_name_key UNIQUE (name);
ALTER TABLE public.rba_roles ADD CONSTRAINT rba_roles_pkey PRIMARY KEY (id);
ALTER TABLE public.rba_roles ADD CONSTRAINT rba_roles_status_check CHECK ((status = ANY (ARRAY['active'::text, 'disabled'::text])));
ALTER TABLE public.rba_user_roles ADD CONSTRAINT rba_user_roles_pkey PRIMARY KEY (id);
ALTER TABLE public.rba_user_roles ADD CONSTRAINT rba_user_roles_shop_scope_chk CHECK ((shop_scope = ANY (ARRAY['specific'::text, 'all_view'::text, 'hide'::text])));
ALTER TABLE public.rba_user_roles ADD CONSTRAINT rba_user_roles_status_chk CHECK ((status = ANY (ARRAY['active'::text, 'disabled'::text])));
ALTER TABLE public.rba_user_roles ADD CONSTRAINT rba_user_roles_user_id_role_id_key UNIQUE (user_id, role_id);
ALTER TABLE public.review_requests ADD CONSTRAINT review_requests_pkey PRIMARY KEY (id);
ALTER TABLE public.review_requests ADD CONSTRAINT review_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])));
ALTER TABLE public.sale_line_costs ADD CONSTRAINT sale_line_costs_pkey PRIMARY KEY (id);
ALTER TABLE public.sale_line_costs ADD CONSTRAINT sale_line_costs_sale_table_check CHECK ((sale_table = ANY (ARRAY['shop_sales'::text, 'salesman_sales'::text])));
ALTER TABLE public.sale_line_costs ADD CONSTRAINT sale_line_costs_sale_table_sale_id_line_key_key UNIQUE (sale_table, sale_id, line_key);
ALTER TABLE public.sales_return_items ADD CONSTRAINT sales_return_items_pkey PRIMARY KEY (id);
ALTER TABLE public.sales_return_items ADD CONSTRAINT sales_return_items_qty_check CHECK ((qty > (0)::numeric));
ALTER TABLE public.sales_returns ADD CONSTRAINT sales_returns_pkey PRIMARY KEY (id);
ALTER TABLE public.sales_returns ADD CONSTRAINT sales_returns_refund_type_check CHECK ((refund_type = ANY (ARRAY['due_reduction'::text, 'cash'::text, 'credit'::text])));
ALTER TABLE public.shop_ad_popup ADD CONSTRAINT shop_ad_popup_id_check CHECK ((id = 1));
ALTER TABLE public.shop_ad_popup ADD CONSTRAINT shop_ad_popup_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_ads ADD CONSTRAINT shop_ads_link_type_check CHECK ((link_type = ANY (ARRAY['none'::text, 'product'::text, 'category'::text, 'url'::text])));
ALTER TABLE public.shop_ads ADD CONSTRAINT shop_ads_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_ads ADD CONSTRAINT shop_ads_placement_chk CHECK ((placement = ANY (ARRAY['home'::text, 'success'::text, 'both'::text])));
ALTER TABLE public.shop_banners ADD CONSTRAINT shop_banners_link_type_check CHECK ((link_type = ANY (ARRAY['none'::text, 'product'::text, 'category'::text, 'url'::text])));
ALTER TABLE public.shop_banners ADD CONSTRAINT shop_banners_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_categories ADD CONSTRAINT shop_categories_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_deliveries ADD CONSTRAINT shop_deliveries_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_deliveries ADD CONSTRAINT shop_deliveries_total_amount_check CHECK ((total_amount >= (0)::numeric));
ALTER TABLE public.shop_deliveries ADD CONSTRAINT shop_deliveries_total_count_check CHECK ((total_count >= 0));
ALTER TABLE public.shop_delivery_men ADD CONSTRAINT shop_delivery_men_name_check CHECK ((length(btrim(name)) > 0));
ALTER TABLE public.shop_delivery_men ADD CONSTRAINT shop_delivery_men_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_entries ADD CONSTRAINT shop_entries_entry_type_check CHECK ((entry_type = ANY (ARRAY['sale'::text, 'purchase'::text, 'withdraw'::text, 'expense'::text])));
ALTER TABLE public.shop_entries ADD CONSTRAINT shop_entries_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_notifications ADD CONSTRAINT shop_notifications_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_orders ADD CONSTRAINT shop_orders_order_number_key UNIQUE (order_number);
ALTER TABLE public.shop_orders ADD CONSTRAINT shop_orders_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_popup_ads ADD CONSTRAINT shop_popup_ads_auto_minimize_seconds_check CHECK ((auto_minimize_seconds = ANY (ARRAY[0, 3, 5])));
ALTER TABLE public.shop_popup_ads ADD CONSTRAINT shop_popup_ads_link_type_chk CHECK ((link_type = ANY (ARRAY['none'::text, 'product'::text, 'category'::text, 'url'::text])));
ALTER TABLE public.shop_popup_ads ADD CONSTRAINT shop_popup_ads_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_products ADD CONSTRAINT shop_products_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_purchases ADD CONSTRAINT shop_purchases_pkey PRIMARY KEY (id);
ALTER TABLE public.shop_sales ADD CONSTRAINT shop_sales_pkey PRIMARY KEY (id);
ALTER TABLE public.shops ADD CONSTRAINT shops_pkey PRIMARY KEY (id);
ALTER TABLE public.shops ADD CONSTRAINT shops_status_check CHECK ((status = ANY (ARRAY['active'::text, 'inactive'::text, 'archived'::text])));
ALTER TABLE public.stock_count_adjustments ADD CONSTRAINT stock_count_adjustments_pkey PRIMARY KEY (id);
ALTER TABLE public.stock_count_items ADD CONSTRAINT stock_count_items_pkey PRIMARY KEY (id);
ALTER TABLE public.stock_count_items ADD CONSTRAINT stock_count_items_session_id_product_id_key UNIQUE (session_id, product_id);
ALTER TABLE public.stock_count_sessions ADD CONSTRAINT stock_count_sessions_pkey PRIMARY KEY (id);
ALTER TABLE public.stock_count_sessions ADD CONSTRAINT stock_count_sessions_scan_mode_check CHECK ((scan_mode = ANY (ARRAY['manual'::text, 'increment'::text])));
ALTER TABLE public.stock_count_sessions ADD CONSTRAINT stock_count_sessions_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'in_progress'::text, 'completed'::text, 'approved'::text])));
ALTER TABLE public.sub_categories ADD CONSTRAINT sub_categories_category_id_name_key UNIQUE (category_id, name);
ALTER TABLE public.sub_categories ADD CONSTRAINT sub_categories_pkey PRIMARY KEY (id);
ALTER TABLE public.transactions ADD CONSTRAINT transactions_pkey PRIMARY KEY (id);
ALTER TABLE public.user_page_access ADD CONSTRAINT user_page_access_pkey PRIMARY KEY (user_id, page_key);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);
ALTER TABLE public.user_shop_access ADD CONSTRAINT user_shop_access_pkey PRIMARY KEY (id);
ALTER TABLE public.user_shop_access ADD CONSTRAINT user_shop_access_user_id_shop_id_key UNIQUE (user_id, shop_id);
ALTER TABLE public.vault_actions ADD CONSTRAINT vault_actions_pkey PRIMARY KEY (id);
ALTER TABLE public.vault_categories ADD CONSTRAINT vault_categories_kind_check CHECK ((kind = ANY (ARRAY['document'::text, 'transaction'::text])));
ALTER TABLE public.vault_categories ADD CONSTRAINT vault_categories_pkey PRIMARY KEY (id);
ALTER TABLE public.vault_document_versions ADD CONSTRAINT vault_document_versions_pkey PRIMARY KEY (id);
ALTER TABLE public.vault_documents ADD CONSTRAINT vault_documents_pkey PRIMARY KEY (id);
ALTER TABLE public.vault_favorites ADD CONSTRAINT vault_favorites_pkey PRIMARY KEY (user_id, document_id);
ALTER TABLE public.vault_folders ADD CONSTRAINT vault_folders_pkey PRIMARY KEY (id);
ALTER TABLE public.vault_transactions ADD CONSTRAINT vault_transactions_amount_check CHECK ((amount >= (0)::numeric));
ALTER TABLE public.vault_transactions ADD CONSTRAINT vault_transactions_pkey PRIMARY KEY (id);
ALTER TABLE public.vault_transactions ADD CONSTRAINT vault_transactions_txn_type_check CHECK ((txn_type = ANY (ARRAY['payment'::text, 'receipt'::text])));
ALTER TABLE public.warehouse_items ADD CONSTRAINT warehouse_items_pkey PRIMARY KEY (id);
ALTER TABLE public.warehouse_ledger ADD CONSTRAINT warehouse_ledger_pkey PRIMARY KEY (id);
ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_id_check CHECK ((id = 1));
ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_pkey PRIMARY KEY (id);
ALTER TABLE public.wholesale_expense_categories ADD CONSTRAINT wholesale_expense_categories_name_key UNIQUE (name);
ALTER TABLE public.wholesale_expense_categories ADD CONSTRAINT wholesale_expense_categories_pkey PRIMARY KEY (id);
ALTER TABLE public.wholesale_expenses ADD CONSTRAINT wholesale_expenses_amount_check CHECK ((amount > (0)::numeric));
ALTER TABLE public.wholesale_expenses ADD CONSTRAINT wholesale_expenses_paid_from_check CHECK ((paid_from = ANY (ARRAY['cash'::text, 'bank'::text, 'customer'::text])));
ALTER TABLE public.wholesale_expenses ADD CONSTRAINT wholesale_expenses_pkey PRIMARY KEY (id);
ALTER TABLE public.wholesale_stock_checks ADD CONSTRAINT wholesale_stock_checks_pkey PRIMARY KEY (product_id);
ALTER TABLE public.zatca_egs ADD CONSTRAINT zatca_egs_environment_check CHECK ((environment = ANY (ARRAY['sandbox'::text, 'simulation'::text, 'production'::text])));
ALTER TABLE public.zatca_egs ADD CONSTRAINT zatca_egs_id_check CHECK ((id = 1));
ALTER TABLE public.zatca_egs ADD CONSTRAINT zatca_egs_pkey PRIMARY KEY (id);
ALTER TABLE public.zatca_egs_secrets ADD CONSTRAINT zatca_egs_secrets_id_check CHECK ((id = 1));
ALTER TABLE public.zatca_egs_secrets ADD CONSTRAINT zatca_egs_secrets_pkey PRIMARY KEY (id);
ALTER TABLE public.zatca_events ADD CONSTRAINT zatca_events_pkey PRIMARY KEY (id);
ALTER TABLE public.zatca_invoices ADD CONSTRAINT zatca_invoices_doc_type_check CHECK ((doc_type = ANY (ARRAY['invoice'::text, 'credit'::text, 'debit'::text])));
ALTER TABLE public.zatca_invoices ADD CONSTRAINT zatca_invoices_icv_key UNIQUE (icv);
ALTER TABLE public.zatca_invoices ADD CONSTRAINT zatca_invoices_invoice_number_key UNIQUE (invoice_number);
ALTER TABLE public.zatca_invoices ADD CONSTRAINT zatca_invoices_invoice_type_check CHECK ((invoice_type = ANY (ARRAY['standard'::text, 'simplified'::text])));
ALTER TABLE public.zatca_invoices ADD CONSTRAINT zatca_invoices_pkey PRIMARY KEY (id);
ALTER TABLE public.zatca_invoices ADD CONSTRAINT zatca_invoices_uuid_key UNIQUE (uuid);
ALTER TABLE public.zatca_seller_profile ADD CONSTRAINT zatca_seller_profile_id_check CHECK ((id = 1));
ALTER TABLE public.zatca_seller_profile ADD CONSTRAINT zatca_seller_profile_pkey PRIMARY KEY (id);

-- ===== Foreign keys =====
ALTER TABLE public.cash_flow_purchases ADD CONSTRAINT cash_flow_purchases_cash_in_ref_fkey FOREIGN KEY (cash_in_ref) REFERENCES cash_flow_cash_in(id) ON DELETE SET NULL;
ALTER TABLE public.cash_handovers ADD CONSTRAINT cash_handovers_parent_handover_id_fkey FOREIGN KEY (parent_handover_id) REFERENCES cash_handovers(id) ON DELETE SET NULL;
ALTER TABLE public.cash_in_hand_snapshots ADD CONSTRAINT cash_in_hand_snapshots_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.cash_returns ADD CONSTRAINT cash_returns_related_handover_id_fkey FOREIGN KEY (related_handover_id) REFERENCES cash_handovers(id) ON DELETE SET NULL;
ALTER TABLE public.cashiers ADD CONSTRAINT cashiers_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE public.emp_locations ADD CONSTRAINT emp_locations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.emp_tracking ADD CONSTRAINT emp_tracking_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.employee_entries ADD CONSTRAINT employee_entries_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.employee_expense_categories ADD CONSTRAINT employee_expense_categories_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.employee_expenses ADD CONSTRAINT employee_expenses_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.employee_expenses ADD CONSTRAINT employee_expenses_linked_entry_id_fkey FOREIGN KEY (linked_entry_id) REFERENCES employee_entries(id) ON DELETE SET NULL;
ALTER TABLE public.employee_expenses ADD CONSTRAINT employee_expenses_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.employee_wallets ADD CONSTRAINT employee_wallets_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.employees ADD CONSTRAINT employees_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE SET NULL;
ALTER TABLE public.employees ADD CONSTRAINT employees_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.entry_rules ADD CONSTRAINT entry_rules_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.erp_password_copies ADD CONSTRAINT erp_password_copies_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.gs_sync_jobs ADD CONSTRAINT gs_sync_jobs_source_table_fkey FOREIGN KEY (source_table) REFERENCES gs_sync_sources(table_name);
ALTER TABLE public.gs_sync_jobs ADD CONSTRAINT gs_sync_jobs_user_id_fkey FOREIGN KEY (user_id) REFERENCES gs_sync_targets(user_id) ON DELETE CASCADE;
ALTER TABLE public.inventory_movements ADD CONSTRAINT inventory_movements_layer_id_fkey FOREIGN KEY (layer_id) REFERENCES inventory_layers(id) ON DELETE SET NULL;
ALTER TABLE public.invoice_v3_templates ADD CONSTRAINT invoice_v3_templates_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.overview_entries ADD CONSTRAINT overview_entries_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.payslips ADD CONSTRAINT payslips_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE public.pos_payments ADD CONSTRAINT pos_payments_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES pos_customers(id) ON DELETE CASCADE;
ALTER TABLE public.pos_payments ADD CONSTRAINT pos_payments_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES shop_sales(id) ON DELETE SET NULL;
ALTER TABLE public.pos_payments ADD CONSTRAINT pos_payments_wh_expense_id_fkey FOREIGN KEY (wh_expense_id) REFERENCES wholesale_expenses(id) ON DELETE CASCADE;
ALTER TABLE public.pos_sale_edits ADD CONSTRAINT pos_sale_edits_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES shop_sales(id) ON DELETE CASCADE;
ALTER TABLE public.price_compare_products ADD CONSTRAINT price_compare_products_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.price_compare_records ADD CONSTRAINT price_compare_records_product_id_fkey FOREIGN KEY (product_id) REFERENCES price_compare_products(id) ON DELETE CASCADE;
ALTER TABLE public.price_compare_records ADD CONSTRAINT price_compare_records_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.pt_company_documents ADD CONSTRAINT pt_company_documents_company_id_fkey FOREIGN KEY (company_id) REFERENCES purchaser_companies(id) ON DELETE CASCADE;
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_company_id_fkey FOREIGN KEY (company_id) REFERENCES purchaser_companies(id);
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES pt_daily_ledgers(id);
ALTER TABLE public.pt_entry_attachments ADD CONSTRAINT pt_entry_attachments_entry_id_fkey FOREIGN KEY (entry_id) REFERENCES pt_entries(id) ON DELETE CASCADE;
ALTER TABLE public.pt_ledger_closings ADD CONSTRAINT pt_ledger_closings_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES pt_daily_ledgers(id);
ALTER TABLE public.rba_role_cashier_scope ADD CONSTRAINT rba_role_cashier_scope_cashier_id_fkey FOREIGN KEY (cashier_id) REFERENCES cashiers(id) ON DELETE CASCADE;
ALTER TABLE public.rba_role_cashier_scope ADD CONSTRAINT rba_role_cashier_scope_user_role_id_fkey FOREIGN KEY (user_role_id) REFERENCES rba_user_roles(id) ON DELETE CASCADE;
ALTER TABLE public.rba_role_permissions ADD CONSTRAINT rba_role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES rba_roles(id) ON DELETE CASCADE;
ALTER TABLE public.rba_role_shop_scope ADD CONSTRAINT rba_role_shop_scope_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE public.rba_role_shop_scope ADD CONSTRAINT rba_role_shop_scope_user_role_id_fkey FOREIGN KEY (user_role_id) REFERENCES rba_user_roles(id) ON DELETE CASCADE;
ALTER TABLE public.rba_user_roles ADD CONSTRAINT rba_user_roles_role_id_fkey FOREIGN KEY (role_id) REFERENCES rba_roles(id) ON DELETE CASCADE;
ALTER TABLE public.sales_return_items ADD CONSTRAINT sales_return_items_return_id_fkey FOREIGN KEY (return_id) REFERENCES sales_returns(id) ON DELETE CASCADE;
ALTER TABLE public.sales_returns ADD CONSTRAINT sales_returns_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.sales_returns ADD CONSTRAINT sales_returns_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES shop_sales(id) ON DELETE RESTRICT;
ALTER TABLE public.shop_deliveries ADD CONSTRAINT shop_deliveries_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE public.shop_delivery_men ADD CONSTRAINT shop_delivery_men_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE public.shop_entries ADD CONSTRAINT shop_entries_cashier_id_fkey FOREIGN KEY (cashier_id) REFERENCES cashiers(id) ON DELETE SET NULL;
ALTER TABLE public.shop_entries ADD CONSTRAINT shop_entries_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE RESTRICT;
ALTER TABLE public.shop_products ADD CONSTRAINT shop_products_category_id_fkey FOREIGN KEY (category_id) REFERENCES shop_categories(id) ON DELETE SET NULL;
ALTER TABLE public.shop_products ADD CONSTRAINT shop_products_warehouse_item_id_fkey FOREIGN KEY (warehouse_item_id) REFERENCES warehouse_items(id) ON DELETE SET NULL;
ALTER TABLE public.shop_sales ADD CONSTRAINT shop_sales_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES pos_customers(id) ON DELETE SET NULL;
ALTER TABLE public.shops ADD CONSTRAINT shops_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.stock_count_adjustments ADD CONSTRAINT stock_count_adjustments_product_id_fkey FOREIGN KEY (product_id) REFERENCES shop_products(id) ON DELETE SET NULL;
ALTER TABLE public.stock_count_adjustments ADD CONSTRAINT stock_count_adjustments_session_id_fkey FOREIGN KEY (session_id) REFERENCES stock_count_sessions(id) ON DELETE CASCADE;
ALTER TABLE public.stock_count_items ADD CONSTRAINT stock_count_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES shop_products(id) ON DELETE CASCADE;
ALTER TABLE public.stock_count_items ADD CONSTRAINT stock_count_items_session_id_fkey FOREIGN KEY (session_id) REFERENCES stock_count_sessions(id) ON DELETE CASCADE;
ALTER TABLE public.stock_count_sessions ADD CONSTRAINT stock_count_sessions_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE SET NULL;
ALTER TABLE public.sub_categories ADD CONSTRAINT sub_categories_category_id_fkey FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.transactions ADD CONSTRAINT transactions_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE SET NULL;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.user_shop_access ADD CONSTRAINT user_shop_access_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE public.user_shop_access ADD CONSTRAINT user_shop_access_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.vault_actions ADD CONSTRAINT vault_actions_document_id_fkey FOREIGN KEY (document_id) REFERENCES vault_documents(id) ON DELETE CASCADE;
ALTER TABLE public.vault_categories ADD CONSTRAINT vault_categories_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES vault_categories(id) ON DELETE CASCADE;
ALTER TABLE public.vault_document_versions ADD CONSTRAINT vault_document_versions_document_id_fkey FOREIGN KEY (document_id) REFERENCES vault_documents(id) ON DELETE CASCADE;
ALTER TABLE public.vault_documents ADD CONSTRAINT vault_documents_category_id_fkey FOREIGN KEY (category_id) REFERENCES vault_categories(id) ON DELETE SET NULL;
ALTER TABLE public.vault_documents ADD CONSTRAINT vault_documents_folder_id_fkey FOREIGN KEY (folder_id) REFERENCES vault_folders(id) ON DELETE SET NULL;
ALTER TABLE public.vault_documents ADD CONSTRAINT vault_documents_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE SET NULL;
ALTER TABLE public.vault_favorites ADD CONSTRAINT vault_favorites_document_id_fkey FOREIGN KEY (document_id) REFERENCES vault_documents(id) ON DELETE CASCADE;
ALTER TABLE public.vault_transactions ADD CONSTRAINT vault_transactions_category_id_fkey FOREIGN KEY (category_id) REFERENCES vault_categories(id) ON DELETE SET NULL;
ALTER TABLE public.vault_transactions ADD CONSTRAINT vault_transactions_document_id_fkey FOREIGN KEY (document_id) REFERENCES vault_documents(id) ON DELETE SET NULL;
ALTER TABLE public.vault_transactions ADD CONSTRAINT vault_transactions_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE SET NULL;
ALTER TABLE public.vault_transactions ADD CONSTRAINT vault_transactions_version_id_fkey FOREIGN KEY (version_id) REFERENCES vault_document_versions(id) ON DELETE SET NULL;
ALTER TABLE public.warehouse_items ADD CONSTRAINT warehouse_items_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.warehouse_ledger ADD CONSTRAINT warehouse_ledger_party_id_fkey FOREIGN KEY (party_id) REFERENCES parties(id) ON DELETE SET NULL;
ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);
ALTER TABLE public.wholesale_expenses ADD CONSTRAINT wholesale_expenses_category_id_fkey FOREIGN KEY (category_id) REFERENCES wholesale_expense_categories(id) ON DELETE SET NULL;
ALTER TABLE public.wholesale_expenses ADD CONSTRAINT wholesale_expenses_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES pos_customers(id) ON DELETE RESTRICT;
ALTER TABLE public.wholesale_stock_checks ADD CONSTRAINT wholesale_stock_checks_checked_by_fkey FOREIGN KEY (checked_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.wholesale_stock_checks ADD CONSTRAINT wholesale_stock_checks_product_id_fkey FOREIGN KEY (product_id) REFERENCES shop_products(id) ON DELETE CASCADE;
ALTER TABLE public.zatca_events ADD CONSTRAINT zatca_events_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES zatca_invoices(id);
ALTER TABLE public.zatca_invoices ADD CONSTRAINT zatca_invoices_original_invoice_id_fkey FOREIGN KEY (original_invoice_id) REFERENCES zatca_invoices(id);
ALTER TABLE public.zatca_invoices ADD CONSTRAINT zatca_invoices_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES shop_sales(id) ON DELETE RESTRICT;

-- ===== Indexes =====
CREATE INDEX ai_usage_log_created_idx ON public.ai_usage_log USING btree (created_at DESC);
CREATE INDEX cf_cashin_shop_day_idx ON public.cash_flow_cash_in USING btree (shop_id, day_date) WHERE (NOT is_deleted);
CREATE INDEX cf_purchase_company_idx ON public.cash_flow_purchases USING btree (lower(company)) WHERE (is_deleted = false);
CREATE INDEX cf_purchase_created_status_day_idx ON public.cash_flow_purchases USING btree (created_by, verify_status, day_date DESC) WHERE (is_deleted = false);
CREATE INDEX cf_purchase_shop_day_idx ON public.cash_flow_purchases USING btree (shop_id, day_date) WHERE (NOT is_deleted);
CREATE INDEX cf_purchase_status_idx ON public.cash_flow_purchases USING btree (verify_status) WHERE (NOT is_deleted);
CREATE INDEX idx_fk_cash_flow_purchases_cash_in_ref ON public.cash_flow_purchases USING btree (cash_in_ref);
CREATE INDEX handovers_shop_day_idx ON public.cash_handovers USING btree (shop_id, day_date DESC) WHERE (is_deleted = false);
CREATE INDEX handovers_to_status_idx ON public.cash_handovers USING btree (to_user, status, day_date DESC) WHERE (is_deleted = false);
CREATE INDEX idx_fk_cash_handovers_parent_handover_id ON public.cash_handovers USING btree (parent_handover_id);
CREATE INDEX idx_handovers_day ON public.cash_handovers USING btree (day_date);
CREATE INDEX idx_handovers_from ON public.cash_handovers USING btree (from_user);
CREATE INDEX idx_handovers_status ON public.cash_handovers USING btree (status);
CREATE INDEX idx_handovers_to ON public.cash_handovers USING btree (to_user);
CREATE INDEX idx_cash_snapshots_date ON public.cash_in_hand_snapshots USING btree (snapshot_date DESC);
CREATE INDEX idx_fk_cash_in_hand_snapshots_created_by ON public.cash_in_hand_snapshots USING btree (created_by);
CREATE INDEX idx_fk_cash_returns_related_handover_id ON public.cash_returns USING btree (related_handover_id);
CREATE INDEX idx_returns_day ON public.cash_returns USING btree (day_date);
CREATE INDEX idx_returns_from ON public.cash_returns USING btree (from_user);
CREATE INDEX cashiers_active_idx ON public.cashiers USING btree (is_deleted) WHERE (is_deleted = false);
CREATE INDEX cashiers_trash_idx ON public.cashiers USING btree (deleted_at DESC) WHERE (is_deleted = true);
CREATE INDEX idx_cashiers_shop ON public.cashiers USING btree (shop_id);
CREATE INDEX categories_active_idx ON public.categories USING btree (is_deleted) WHERE (is_deleted = false);
CREATE INDEX categories_trash_idx ON public.categories USING btree (deleted_at DESC) WHERE (is_deleted = true);
CREATE INDEX cf_log_at_idx ON public.cf_activity_log USING btree (at DESC);
CREATE INDEX idx_company_aliases_canonical ON public.company_aliases USING btree (canonical);
CREATE INDEX idx_company_aliases_norm ON public.company_aliases USING btree (alias_normalized);
CREATE INDEX company_transactions_active_date_idx ON public.company_transactions USING btree (txn_date DESC) WHERE (is_deleted = false);
CREATE INDEX idx_company_transactions_date ON public.company_transactions USING btree (txn_date) WHERE (is_deleted = false);
CREATE INDEX idx_trgm_company_txn_notes ON public.company_transactions USING gin (notes gin_trgm_ops);
CREATE UNIQUE INDEX daily_closings_date_unique ON public.daily_closings USING btree (closing_date) WHERE (is_deleted = false);
CREATE INDEX emp_locations_user_time ON public.emp_locations USING btree (user_id, recorded_at DESC);
CREATE INDEX employee_entries_active_date_idx ON public.employee_entries USING btree (txn_date DESC) WHERE (is_deleted = false);
CREATE INDEX idx_employee_entries_date ON public.employee_entries USING btree (txn_date DESC);
CREATE INDEX idx_employee_entries_employee ON public.employee_entries USING btree (employee_id) WHERE (NOT is_deleted);
CREATE INDEX idx_trgm_emp_entries_notes ON public.employee_entries USING gin (notes gin_trgm_ops);
CREATE INDEX idx_fk_employee_expense_categories_created_by ON public.employee_expense_categories USING btree (created_by);
CREATE INDEX employee_expenses_date_idx ON public.employee_expenses USING btree (txn_date DESC);
CREATE INDEX employee_expenses_employee_idx ON public.employee_expenses USING btree (employee_id);
CREATE INDEX employee_expenses_user_idx ON public.employee_expenses USING btree (user_id);
CREATE INDEX idx_fk_employee_expenses_linked_entry_id ON public.employee_expenses USING btree (linked_entry_id);
CREATE INDEX employees_user_id_idx ON public.employees USING btree (user_id);
CREATE INDEX idx_employees_active ON public.employees USING btree (is_deleted);
CREATE INDEX idx_employees_shop ON public.employees USING btree (shop_id) WHERE (NOT is_deleted);
CREATE UNIQUE INDEX employees_user_id_unique ON public.employees USING btree (user_id) WHERE (user_id IS NOT NULL);
CREATE INDEX entity_history_entity_idx ON public.entity_history USING btree (entity_type, entity_id, changed_at DESC);
CREATE UNIQUE INDEX entry_rules_one_default ON public.entry_rules USING btree (((user_id IS NULL))) WHERE (user_id IS NULL);
CREATE INDEX idx_entry_warning_log_created_at ON public.entry_warning_log USING btree (created_at DESC);
CREATE INDEX idx_entry_warning_log_user ON public.entry_warning_log USING btree (user_id);
CREATE INDEX gs_change_log_changed_at_idx ON public.gs_change_log USING btree (changed_at DESC);
CREATE INDEX gs_report_delivery_tickets_owner ON public.gs_report_delivery_tickets USING btree (user_id, expires_at);
CREATE INDEX gs_jobs_history ON public.gs_sync_jobs USING btree (user_id, created_at DESC);
CREATE INDEX gs_jobs_pending ON public.gs_sync_jobs USING btree (user_id, status, next_attempt_at, id);
CREATE INDEX gs_jobs_record ON public.gs_sync_jobs USING btree (user_id, source_table, record_id);
CREATE INDEX idx_fk_gs_sync_jobs_source_table ON public.gs_sync_jobs USING btree (source_table);
CREATE INDEX image_library_query_key_idx ON public.image_library USING btree (query_key);
CREATE INDEX inventory_layers_pick_idx ON public.inventory_layers USING btree (product_id, owner_type, owner_id, purchase_date, id) WHERE (available_qty > (0)::numeric);
CREATE INDEX inventory_layers_source_idx ON public.inventory_layers USING btree (source_type, source_ref_id);
CREATE INDEX inventory_movements_layer_idx ON public.inventory_movements USING btree (layer_id);
CREATE INDEX inventory_movements_product_idx ON public.inventory_movements USING btree (product_id, owner_type, owner_id, created_at DESC);
CREATE INDEX inventory_movements_ref_idx ON public.inventory_movements USING btree (ref_type, ref_id);
CREATE INDEX idx_invoice_v3_templates_owner ON public.invoice_v3_templates USING btree (owner_id);
CREATE INDEX manual_payslip_batches_month_updated_at_idx ON public.manual_payslip_batches USING btree (month, updated_at DESC);
CREATE INDEX idx_monthly_snapshots_month ON public.monthly_snapshots USING btree (month DESC);
CREATE INDEX idx_notif_email_log_module ON public.notification_email_log USING btree (module, sent_at DESC);
CREATE INDEX idx_notif_email_log_sent_at ON public.notification_email_log USING btree (sent_at DESC);
CREATE UNIQUE INDEX notification_verified_delivery_once ON public.notification_email_log USING btree (record_id, recipient_email, event_type) WHERE (event_type ~~ 'verified:%'::text);
CREATE INDEX idx_notification_tokens_role ON public.notification_tokens USING btree (role);
CREATE INDEX idx_notification_tokens_user ON public.notification_tokens USING btree (user_id);
CREATE INDEX idx_fk_overview_entries_created_by ON public.overview_entries USING btree (created_by);
CREATE INDEX idx_overview_entries_category ON public.overview_entries USING btree (category);
CREATE INDEX overview_entries_date_idx ON public.overview_entries USING btree (txn_date DESC) WHERE (is_deleted = false);
CREATE INDEX overview_entries_type_idx ON public.overview_entries USING btree (entry_type) WHERE (is_deleted = false);
CREATE INDEX idx_owner_report_snapshots_created_at ON public.owner_report_snapshots USING btree (created_at DESC);
CREATE INDEX idx_parties_name ON public.parties USING btree (lower(name));
CREATE INDEX parties_active_idx ON public.parties USING btree (is_deleted) WHERE (is_deleted = false);
CREATE INDEX parties_trash_idx ON public.parties USING btree (deleted_at DESC) WHERE (is_deleted = true);
CREATE INDEX idx_pos_customer_opening_edits_cust ON public.pos_customer_opening_edits USING btree (customer_id, changed_at DESC);
CREATE INDEX idx_pos_customers_active ON public.pos_customers USING btree (name) WHERE (is_deleted = false);
CREATE INDEX idx_pos_customers_name_lower ON public.pos_customers USING btree (lower(name));
CREATE INDEX idx_pos_customers_phone ON public.pos_customers USING btree (phone);
CREATE INDEX idx_trgm_pos_customers_name ON public.pos_customers USING gin (name gin_trgm_ops);
CREATE INDEX idx_trgm_pos_customers_phone ON public.pos_customers USING gin (phone gin_trgm_ops);
CREATE INDEX idx_pos_opening_stock_history_changed_at ON public.pos_opening_stock_history USING btree (changed_at DESC);
CREATE INDEX pos_alloc_payment_active ON public.pos_payment_allocations USING btree (payment_id) WHERE (reversed_at IS NULL);
CREATE INDEX pos_alloc_sale_active ON public.pos_payment_allocations USING btree (sale_id) WHERE (reversed_at IS NULL);
CREATE INDEX idx_pos_payments_customer ON public.pos_payments USING btree (customer_id);
CREATE INDEX idx_pos_payments_sale ON public.pos_payments USING btree (sale_id);
CREATE UNIQUE INDEX pos_payments_wh_expense_uidx ON public.pos_payments USING btree (wh_expense_id) WHERE (wh_expense_id IS NOT NULL);
CREATE INDEX idx_pos_sale_edits_sale ON public.pos_sale_edits USING btree (sale_id, changed_at DESC);
CREATE INDEX price_compare_products_barcode_idx ON public.price_compare_products USING btree (user_id, barcode);
CREATE INDEX price_compare_products_user_idx ON public.price_compare_products USING btree (user_id);
CREATE INDEX price_compare_records_product_idx ON public.price_compare_records USING btree (product_id, record_date DESC);
CREATE INDEX price_compare_records_user_idx ON public.price_compare_records USING btree (user_id);
CREATE UNIQUE INDEX profiles_employee_id_unique_idx ON public.profiles USING btree (lower(employee_id)) WHERE (employee_id IS NOT NULL);
CREATE UNIQUE INDEX profiles_mobile_unique ON public.profiles USING btree (mobile) WHERE (mobile IS NOT NULL);
CREATE UNIQUE INDEX profiles_username_unique ON public.profiles USING btree (lower(username)) WHERE (username IS NOT NULL);
CREATE INDEX idx_profit_snapshots_period ON public.profit_snapshots USING btree (period_from DESC);
CREATE INDEX idx_fk_pt_company_documents_company_id ON public.pt_company_documents USING btree (company_id);
CREATE INDEX idx_fk_pt_entries_ledger_id ON public.pt_entries USING btree (ledger_id);
CREATE INDEX pt_entries_shop_date ON public.pt_entries USING btree (shop_id, entry_date);
CREATE UNIQUE INDEX pt_entries_unique_invoice ON public.pt_entries USING btree (company_id, lower(btrim(invoice_no))) WHERE ((entry_type = 'purchase'::text) AND (NOT is_deleted) AND (invoice_no IS NOT NULL) AND (btrim(invoice_no) <> ''::text));
CREATE INDEX pt_entry_attachments_entry ON public.pt_entry_attachments USING btree (entry_id);
CREATE UNIQUE INDEX pt_report_templates_one_default ON public.pt_report_templates USING btree (user_id) WHERE is_default;
CREATE INDEX purchaser_companies_active_idx ON public.purchaser_companies USING btree (is_active, name_norm);
CREATE INDEX purchaser_companies_cr_idx ON public.purchaser_companies USING btree (cr_number) WHERE (cr_number IS NOT NULL);
CREATE INDEX purchaser_companies_vat_idx ON public.purchaser_companies USING btree (vat_number) WHERE (vat_number IS NOT NULL);
CREATE UNIQUE INDEX purchaser_companies_code_uq ON public.purchaser_companies USING btree (code_norm) WHERE (code_norm IS NOT NULL);
CREATE UNIQUE INDEX purchaser_companies_name_uq ON public.purchaser_companies USING btree (name_norm);
CREATE INDEX push_outbox_unsent_idx ON public.push_outbox USING btree (id) WHERE (sent_at IS NULL);
CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id);
CREATE INDEX idx_fk_rba_role_cashier_scope_cashier_id ON public.rba_role_cashier_scope USING btree (cashier_id);
CREATE INDEX idx_fk_rba_role_shop_scope_shop_id ON public.rba_role_shop_scope USING btree (shop_id);
CREATE INDEX idx_fk_rba_user_roles_role_id ON public.rba_user_roles USING btree (role_id);
CREATE INDEX review_requests_status_idx ON public.review_requests USING btree (status, created_at DESC);
CREATE INDEX sale_line_costs_sale_idx ON public.sale_line_costs USING btree (sale_table, sale_id);
CREATE INDEX sales_return_items_product_id_idx ON public.sales_return_items USING btree (product_id);
CREATE INDEX sales_return_items_return_id_idx ON public.sales_return_items USING btree (return_id);
CREATE INDEX idx_fk_sales_returns_created_by ON public.sales_returns USING btree (created_by);
CREATE INDEX sales_returns_created_at_idx ON public.sales_returns USING btree (created_at DESC);
CREATE INDEX sales_returns_customer_id_idx ON public.sales_returns USING btree (customer_id);
CREATE INDEX sales_returns_sale_id_idx ON public.sales_returns USING btree (sale_id);
CREATE UNIQUE INDEX sales_returns_return_number_uidx ON public.sales_returns USING btree (return_number);
CREATE INDEX shop_ads_placement_idx ON public.shop_ads USING btree (placement, priority DESC, is_active);
CREATE INDEX shop_ads_sort_idx ON public.shop_ads USING btree (sort_order, created_at DESC);
CREATE INDEX shop_banners_active_sort_idx ON public.shop_banners USING btree (is_active, sort_order) WHERE (is_active = true);
CREATE UNIQUE INDEX shop_categories_slug_unique ON public.shop_categories USING btree (lower(slug)) WHERE (slug IS NOT NULL);
CREATE INDEX shop_deliveries_shop_date ON public.shop_deliveries USING btree (shop_id, entry_date DESC);
CREATE UNIQUE INDEX shop_delivery_men_uniq ON public.shop_delivery_men USING btree (shop_id, lower(btrim(name)));
CREATE INDEX idx_trgm_shop_entries_notes ON public.shop_entries USING gin (notes gin_trgm_ops);
CREATE INDEX shop_entries_active_date_idx ON public.shop_entries USING btree (txn_date DESC, created_at DESC) WHERE (is_deleted = false);
CREATE INDEX shop_entries_active_idx ON public.shop_entries USING btree (is_deleted) WHERE (is_deleted = false);
CREATE INDEX shop_entries_active_shop_date_idx ON public.shop_entries USING btree (shop_id, txn_date DESC) WHERE (is_deleted = false);
CREATE INDEX shop_entries_cashier_idx ON public.shop_entries USING btree (cashier_id);
CREATE INDEX shop_entries_shop_date_idx ON public.shop_entries USING btree (shop_id, txn_date DESC);
CREATE INDEX shop_entries_trash_idx ON public.shop_entries USING btree (deleted_at DESC) WHERE (is_deleted = true);
CREATE INDEX idx_shop_orders_active ON public.shop_orders USING btree (created_at DESC) WHERE (is_deleted = false);
CREATE INDEX idx_shop_orders_created ON public.shop_orders USING btree (created_at DESC);
CREATE INDEX idx_shop_orders_status ON public.shop_orders USING btree (status);
CREATE INDEX idx_fk_shop_products_warehouse_item_id ON public.shop_products USING btree (warehouse_item_id);
CREATE INDEX idx_shop_products_active ON public.shop_products USING btree (sort_order) WHERE (is_deleted = false);
CREATE INDEX idx_shop_products_barcode ON public.shop_products USING btree (barcode) WHERE (barcode IS NOT NULL);
CREATE INDEX idx_shop_products_category ON public.shop_products USING btree (category_id);
CREATE INDEX idx_shop_products_category_ids ON public.shop_products USING gin (category_ids);
CREATE INDEX idx_shop_products_visible ON public.shop_products USING btree (is_visible) WHERE (is_visible = true);
CREATE INDEX idx_trgm_shop_products_code ON public.shop_products USING gin (item_code gin_trgm_ops);
CREATE INDEX idx_trgm_shop_products_name ON public.shop_products USING gin (name gin_trgm_ops);
CREATE INDEX shop_products_search_keywords_gin ON public.shop_products USING gin (search_keywords);
CREATE UNIQUE INDEX shop_products_item_code_unique ON public.shop_products USING btree (lower(item_code)) WHERE ((item_code IS NOT NULL) AND (length(TRIM(BOTH FROM item_code)) > 0));
CREATE INDEX idx_shop_purchases_active ON public.shop_purchases USING btree (created_at DESC) WHERE (is_deleted = false);
CREATE INDEX idx_shop_sales_active ON public.shop_sales USING btree (created_at DESC) WHERE (is_deleted = false);
CREATE INDEX idx_shop_sales_customer_id ON public.shop_sales USING btree (customer_id);
CREATE INDEX shop_sales_active_date_idx ON public.shop_sales USING btree (txn_date DESC, created_at DESC) WHERE (is_deleted = false);
CREATE INDEX shop_sales_active_due_idx ON public.shop_sales USING btree (created_at DESC) WHERE ((is_deleted = false) AND (due_amount > (0)::numeric));
CREATE INDEX idx_fk_shops_created_by ON public.shops USING btree (created_by);
CREATE INDEX shops_active_idx ON public.shops USING btree (is_deleted) WHERE (is_deleted = false);
CREATE INDEX shops_cr_number_idx ON public.shops USING btree (cr_number) WHERE (cr_number IS NOT NULL);
CREATE INDEX shops_trash_idx ON public.shops USING btree (deleted_at DESC) WHERE (is_deleted = true);
CREATE INDEX shops_vat_number_idx ON public.shops USING btree (vat_number) WHERE (vat_number IS NOT NULL);
CREATE UNIQUE INDEX shops_shop_code_key ON public.shops USING btree (shop_code);
CREATE INDEX idx_sc_adj_product ON public.stock_count_adjustments USING btree (product_id);
CREATE INDEX idx_sc_adj_session ON public.stock_count_adjustments USING btree (session_id);
CREATE INDEX idx_sc_items_barcode ON public.stock_count_items USING btree (session_id, barcode);
CREATE INDEX idx_sc_items_product ON public.stock_count_items USING btree (product_id);
CREATE INDEX idx_sc_items_session ON public.stock_count_items USING btree (session_id);
CREATE INDEX idx_fk_stock_count_sessions_shop_id ON public.stock_count_sessions USING btree (shop_id);
CREATE INDEX idx_sc_sessions_created ON public.stock_count_sessions USING btree (created_at DESC);
CREATE INDEX idx_sc_sessions_status ON public.stock_count_sessions USING btree (status) WHERE (is_deleted = false);
CREATE INDEX idx_subcat_category ON public.sub_categories USING btree (category_id);
CREATE INDEX sub_categories_active_idx ON public.sub_categories USING btree (is_deleted) WHERE (is_deleted = false);
CREATE INDEX sub_categories_trash_idx ON public.sub_categories USING btree (deleted_at DESC) WHERE (is_deleted = true);
CREATE INDEX idx_transactions_source_ref ON public.transactions USING btree (source, source_ref_id);
CREATE INDEX idx_txn_date ON public.transactions USING btree (txn_date DESC);
CREATE INDEX idx_txn_shop ON public.transactions USING btree (shop_id);
CREATE INDEX transactions_active_date_idx ON public.transactions USING btree (txn_date DESC, created_at DESC) WHERE (is_deleted = false);
CREATE INDEX transactions_active_idx ON public.transactions USING btree (is_deleted) WHERE (is_deleted = false);
CREATE INDEX transactions_active_shop_date_idx ON public.transactions USING btree (shop_id, txn_date DESC) WHERE ((is_deleted = false) AND (shop_id IS NOT NULL));
CREATE INDEX transactions_trash_idx ON public.transactions USING btree (deleted_at DESC) WHERE (is_deleted = true);
CREATE INDEX txn_created_by_date_idx ON public.transactions USING btree (created_by, txn_date DESC) WHERE (is_deleted = false);
CREATE INDEX txn_shop_type_date_idx ON public.transactions USING btree (shop_id, type, txn_date DESC) WHERE (is_deleted = false);
CREATE INDEX txn_source_date_idx ON public.transactions USING btree (source, txn_date DESC) WHERE (is_deleted = false);
CREATE INDEX idx_user_shop_access_shop ON public.user_shop_access USING btree (shop_id);
CREATE INDEX idx_user_shop_access_user ON public.user_shop_access USING btree (user_id);
CREATE INDEX idx_fk_vault_actions_document_id ON public.vault_actions USING btree (document_id);
CREATE INDEX idx_fk_vault_categories_parent_id ON public.vault_categories USING btree (parent_id);
CREATE INDEX vault_document_versions_document_id_idx ON public.vault_document_versions USING btree (document_id);
CREATE INDEX idx_fk_vault_documents_category_id ON public.vault_documents USING btree (category_id);
CREATE INDEX idx_fk_vault_documents_folder_id ON public.vault_documents USING btree (folder_id);
CREATE INDEX vault_documents_shop_idx ON public.vault_documents USING btree (shop_id);
CREATE INDEX idx_fk_vault_favorites_document_id ON public.vault_favorites USING btree (document_id);
CREATE INDEX idx_fk_vault_transactions_category_id ON public.vault_transactions USING btree (category_id);
CREATE INDEX idx_fk_vault_transactions_document_id ON public.vault_transactions USING btree (document_id);
CREATE INDEX idx_fk_vault_transactions_version_id ON public.vault_transactions USING btree (version_id);
CREATE INDEX vault_transactions_shop_idx ON public.vault_transactions USING btree (shop_id);
CREATE INDEX idx_fk_warehouse_items_created_by ON public.warehouse_items USING btree (created_by);
CREATE INDEX warehouse_items_active_idx ON public.warehouse_items USING btree (is_deleted) WHERE (is_deleted = false);
CREATE INDEX warehouse_items_trash_idx ON public.warehouse_items USING btree (deleted_at DESC) WHERE (is_deleted = true);
CREATE INDEX idx_trgm_wh_ledger_notes ON public.warehouse_ledger USING gin (notes gin_trgm_ops);
CREATE INDEX idx_trgm_wh_ledger_party ON public.warehouse_ledger USING gin (party_name gin_trgm_ops);
CREATE INDEX idx_wh_ledger_date ON public.warehouse_ledger USING btree (txn_date DESC);
CREATE INDEX idx_wh_ledger_party ON public.warehouse_ledger USING btree (party_name);
CREATE INDEX idx_wh_ledger_party_id ON public.warehouse_ledger USING btree (party_id);
CREATE INDEX idx_wh_ledger_type ON public.warehouse_ledger USING btree (entry_type);
CREATE INDEX warehouse_ledger_active_date_idx ON public.warehouse_ledger USING btree (txn_date DESC, created_at DESC) WHERE (is_deleted = false);
CREATE INDEX warehouse_ledger_active_idx ON public.warehouse_ledger USING btree (is_deleted) WHERE (is_deleted = false);
CREATE INDEX warehouse_ledger_trash_idx ON public.warehouse_ledger USING btree (deleted_at DESC) WHERE (is_deleted = true);
CREATE INDEX wh_ledger_active_date_idx ON public.warehouse_ledger USING btree (txn_date DESC) WHERE (is_deleted = false);
CREATE INDEX idx_fk_website_settings_updated_by ON public.website_settings USING btree (updated_by);
CREATE INDEX idx_fk_wholesale_expenses_category_id ON public.wholesale_expenses USING btree (category_id);
CREATE INDEX idx_fk_wholesale_expenses_customer_id ON public.wholesale_expenses USING btree (customer_id);
CREATE INDEX wholesale_expenses_date_idx ON public.wholesale_expenses USING btree (expense_date DESC) WHERE (is_deleted = false);
CREATE INDEX idx_fk_wholesale_stock_checks_checked_by ON public.wholesale_stock_checks USING btree (checked_by);
CREATE INDEX zatca_events_inv_idx ON public.zatca_events USING btree (invoice_id, created_at);
CREATE INDEX zatca_invoices_original_idx ON public.zatca_invoices USING btree (original_invoice_id);
CREATE UNIQUE INDEX zatca_invoices_one_per_sale ON public.zatca_invoices USING btree (sale_id) WHERE (doc_type = 'invoice'::text);

-- ===== Triggers =====
CREATE TRIGGER app_general_preferences_audit BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION audit_app_preference_change();
CREATE TRIGGER trg_sd_log_settings AFTER UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION sd_log_settings_change();
CREATE TRIGGER app_user_preferences_audit BEFORE INSERT OR UPDATE ON public.app_user_preferences FOR EACH ROW EXECUTE FUNCTION audit_app_preference_change();
CREATE TRIGGER backup_runs_push AFTER INSERT ON public.backup_runs FOR EACH ROW EXECUTE FUNCTION backup_run_push();
CREATE TRIGGER cf_cashin_history AFTER UPDATE ON public.cash_flow_cash_in FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER cf_cashin_touch BEFORE UPDATE ON public.cash_flow_cash_in FOR EACH ROW EXECUTE FUNCTION cf_touch_updated();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_flow_cash_in FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('finance_workflow.cash_in');
CREATE TRIGGER cf_locks_history AFTER UPDATE ON public.cash_flow_day_locks FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_flow_day_locks FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('finance_workflow.day_lock');
CREATE TRIGGER cf_purchase_history AFTER UPDATE ON public.cash_flow_purchases FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER cf_purchase_touch BEFORE UPDATE ON public.cash_flow_purchases FOR EACH ROW EXECUTE FUNCTION cf_touch_updated();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_flow_purchases FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('finance_workflow.purchases');
CREATE TRIGGER cash_handover_log_trg AFTER INSERT OR UPDATE ON public.cash_handovers FOR EACH ROW EXECUTE FUNCTION cash_handover_log();
CREATE TRIGGER cash_handovers_touch_updated BEFORE UPDATE ON public.cash_handovers FOR EACH ROW EXECUTE FUNCTION cf_touch_updated();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.cash_handovers FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_handovers FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('finance_workflow.custody');
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.cash_in_hand_snapshots FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_in_hand_snapshots FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('summary.cash_snapshot');
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.cash_returns FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.cash_returns FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('finance_workflow.cash_returns');
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.cashiers FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.cashiers FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_log_cashiers AFTER UPDATE ON public.cashiers FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_log_categories AFTER UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.company_aliases FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_company_aliases_updated_at BEFORE UPDATE ON public.company_aliases FOR EACH ROW EXECUTE FUNCTION set_company_aliases_updated_at();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.company_opening_balances FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_extra_company_txn AFTER INSERT OR DELETE OR UPDATE ON public.company_transactions FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('company_txn');
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.company_transactions FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.company_transactions FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.company_transactions FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_log_create_company_transactions AFTER INSERT ON public.company_transactions FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_month_lock_company_transactions BEFORE DELETE OR UPDATE ON public.company_transactions FOR EACH ROW EXECUTE FUNCTION enforce_month_lock();
CREATE TRIGGER gs_extra_daily_closings AFTER INSERT OR DELETE OR UPDATE ON public.daily_closings FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('daily_closing');
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('daily_closing');
CREATE TRIGGER trg_log_create_daily_closings AFTER INSERT ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_log_daily_closings_changes AFTER UPDATE ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER gs_extra_employee_entries AFTER INSERT OR DELETE OR UPDATE ON public.employee_entries FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('employee_statements');
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('employees.entries');
CREATE TRIGGER trg_employee_entries_admin_delete BEFORE UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_employee_entries_history AFTER UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_employee_entries_sync AFTER INSERT OR DELETE OR UPDATE ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION sync_employee_to_transactions();
CREATE TRIGGER trg_log_create_employee_entries AFTER INSERT ON public.employee_entries FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employee_expense_categories FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.employee_expense_categories FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('employees.expense_categories');
CREATE TRIGGER trg_eec_updated_at BEFORE UPDATE ON public.employee_expense_categories FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER employee_expenses_touch_updated BEFORE UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER gs_extra_employee_expenses AFTER INSERT OR DELETE OR UPDATE ON public.employee_expenses FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('my_wallet');
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('my_wallet.entry', 'employees.expenses');
CREATE TRIGGER trg_sd_perm_employee_expenses BEFORE INSERT OR UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION sd_enforce_permissions();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employee_wallets FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_extra_employee_names AFTER DELETE OR UPDATE ON public.employees FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('employee_statements', 'my_wallet');
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_any BEFORE INSERT OR DELETE OR UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('employees.records');
CREATE TRIGGER trg_employee_wallet AFTER INSERT ON public.employees FOR EACH ROW EXECUTE FUNCTION ensure_employee_wallet();
CREATE TRIGGER trg_employees_admin_delete BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_employees_history AFTER UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_employees_updated_at BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION set_ai_scans_updated_at();
CREATE TRIGGER trg_review_approval_push AFTER INSERT ON public.entry_approvals FOR EACH ROW EXECUTE FUNCTION review_approval_push();
CREATE TRIGGER gs_extra_change_log AFTER INSERT OR DELETE ON public.gs_change_log FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('change_log');
CREATE TRIGGER gs_push_from_log AFTER INSERT ON public.gs_change_log FOR EACH ROW EXECUTE FUNCTION gs_push_from_log();
CREATE TRIGGER gs_extra_report_event_wakeup AFTER INSERT OR UPDATE OF status, next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION gs_extra_report_wakeup();
CREATE TRIGGER gs_report_event_wakeup AFTER INSERT OR UPDATE OF status, next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION gs_report_job_wakeup();
CREATE TRIGGER gs_stock_inventory_event_wakeup AFTER INSERT OR UPDATE OF status, next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION gs_stock_inventory_wakeup();
CREATE TRIGGER gs_wholesale_event_wakeup AFTER INSERT OR UPDATE OF status, next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION gs_wholesale_job_wakeup();
CREATE TRIGGER push_alert_sheet_fail_jobs AFTER INSERT OR UPDATE OF status ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION push_alert_sheet_fail();
CREATE TRIGGER push_alert_sheet_fail_targets AFTER UPDATE OF reconnect_required ON public.gs_sync_targets FOR EACH ROW EXECUTE FUNCTION push_alert_sheet_fail();
CREATE TRIGGER gs_stock_inventory_layer AFTER INSERT OR DELETE OR UPDATE ON public.inventory_layers FOR EACH ROW EXECUTE FUNCTION gs_capture_stock_inventory();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.inventory_layers FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER invoice_settings_audit AFTER UPDATE ON public.invoice_settings FOR EACH ROW EXECUTE FUNCTION invoice_settings_audit();
CREATE TRIGGER trg_invoice_v3_templates_updated BEFORE UPDATE ON public.invoice_v3_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.monthly_closings FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_log_create_monthly_closings AFTER INSERT ON public.monthly_closings FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_monthly_closings_updated BEFORE UPDATE ON public.monthly_closings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.monthly_snapshots FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_notification_recipients_updated BEFORE UPDATE ON public.notification_recipients FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER notification_tokens_updated_at BEFORE UPDATE ON public.notification_tokens FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER push_alert_new_device_tokens AFTER INSERT ON public.notification_tokens FOR EACH ROW EXECUTE FUNCTION push_alert_new_device();
CREATE TRIGGER trg_notification_tokens_updated BEFORE UPDATE ON public.notification_tokens FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.overview_categories FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.overview_entries FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER set_overview_entries_updated_at BEFORE UPDATE ON public.overview_entries FOR EACH ROW EXECUTE FUNCTION set_ai_scans_updated_at();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.owner_report_snapshots FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.parties FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.parties FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_log_parties AFTER UPDATE ON public.parties FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_customer_opening_edits FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER enforce_admin_soft_delete_pos_customers BEFORE UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_wholesale_summary_customer AFTER INSERT OR DELETE OR UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION gs_capture_wholesale_summary();
CREATE TRIGGER rba_gate_ws_customers BEFORE INSERT OR DELETE OR UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION rba_gate_trg('wholesale.customers');
CREATE TRIGGER trg_block_sd_delete_pos_customers BEFORE DELETE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION block_sales_delivery_delete();
CREATE TRIGGER trg_log_pos_customers AFTER UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_pos_customers_updated BEFORE UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_prevent_customer_history_soft_delete BEFORE UPDATE OF is_deleted ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION prevent_customer_history_soft_delete();
CREATE TRIGGER trg_sd_perm_pos_customers BEFORE INSERT OR UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION sd_enforce_permissions();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_opening_stock_history FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_wholesale_summary_allocation AFTER INSERT OR UPDATE ON public.pos_payment_allocations FOR EACH ROW EXECUTE FUNCTION gs_capture_wholesale_summary();
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_wholesale_summary_payment AFTER INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION gs_capture_wholesale_summary();
CREATE TRIGGER pos_advance_payment_guard BEFORE INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION pos_allocation_payment_guard();
CREATE TRIGGER rba_gate_ws_payments BEFORE INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION rba_gate_trg('wholesale.payment');
CREATE TRIGGER trg_block_sd_delete_pos_payments BEFORE DELETE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION block_sales_delivery_delete();
CREATE TRIGGER trg_log_create_pos_payments AFTER INSERT ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_log_pos_payments AFTER UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_sd_limit_pos_payments BEFORE INSERT OR DELETE OR UPDATE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION enforce_sales_delivery_limits();
CREATE TRIGGER trg_sd_perm_pos_payments BEFORE INSERT ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION sd_enforce_permissions();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pos_sale_edits FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER pc_products_creator BEFORE INSERT OR UPDATE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION pc_products_creator_trg();
CREATE TRIGGER pc_products_updated_at BEFORE UPDATE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER rba_gate_pc_products BEFORE INSERT OR DELETE OR UPDATE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION rba_gate_trg('price_compare');
CREATE TRIGGER trg_er_module BEFORE INSERT OR DELETE OR UPDATE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION er_module_trg('price_compare', '', '', '1');
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.price_compare_records FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER pc_records_updated_at BEFORE UPDATE ON public.price_compare_records FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER rba_gate_pc_records BEFORE INSERT OR DELETE OR UPDATE ON public.price_compare_records FOR EACH ROW EXECUTE FUNCTION rba_gate_trg('price_compare');
CREATE TRIGGER trg_er_module BEFORE INSERT OR DELETE OR UPDATE ON public.price_compare_records FOR EACH ROW WHEN ((pg_trigger_depth() = 0)) EXECUTE FUNCTION er_module_trg('price_compare', '', '', '1');
CREATE TRIGGER gs_wholesale_summary_creator AFTER UPDATE OF full_name ON public.profiles FOR EACH ROW EXECUTE FUNCTION gs_capture_wholesale_summary();
CREATE TRIGGER rba_basic_on_profile AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION rba_basic_on_profile();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.profit_snapshots FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_audit FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_company_documents FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_daily_ledgers FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_day_verifications FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE CONSTRAINT TRIGGER pt_entries_cash_trg AFTER INSERT OR UPDATE ON public.pt_entries DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION pt_entries_cash_check();
CREATE TRIGGER a0_pt_entry_supplier_review BEFORE INSERT OR UPDATE OF company_id ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION pt_entry_supplier_review();
CREATE TRIGGER gs_extra_pt_entries AFTER INSERT OR DELETE OR UPDATE ON public.pt_entries FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('purchase_tax');
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER pt_entries_audit_trg AFTER INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION pt_entries_audit();
CREATE TRIGGER pt_entries_compute_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION pt_entries_compute();
CREATE TRIGGER pt_entries_ledger_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION pt_entries_ledger_link();
CREATE TRIGGER pt_entries_lock_trg BEFORE DELETE OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION pt_entries_lock_guard();
CREATE TRIGGER pt_entries_partial_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION pt_entries_partial();
CREATE TRIGGER pt_entries_require_invoice_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION pt_entries_require_invoice();
CREATE TRIGGER pt_entries_supplier_vat BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION pt_entries_supplier_vat();
CREATE TRIGGER trg_er_module BEFORE INSERT OR DELETE OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION er_module_trg('purchase_tax', 'entry_date', 'gross_halalas', '100');
CREATE TRIGGER trg_er_pt_autoverify BEFORE INSERT ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION er_pt_autoverify_trg();
CREATE TRIGGER trg_er_pt_cashin BEFORE INSERT ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION er_pt_cashin_trg();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_entry_attachments FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.pt_ledger_closings FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER pt_ledger_closings_push AFTER INSERT ON public.pt_ledger_closings FOR EACH ROW EXECUTE FUNCTION pt_closing_push();
CREATE TRIGGER gs_extra_pt_companies AFTER DELETE OR UPDATE ON public.purchaser_companies FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('purchase_tax');
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER pt_supplier_guard BEFORE INSERT OR UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION pt_supplier_guard();
CREATE TRIGGER pt_supplier_touch BEFORE INSERT OR UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION pt_supplier_touch();
CREATE TRIGGER trg_review_supplier_pending AFTER INSERT OR UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION review_supplier_pending();
CREATE TRIGGER push_outbox_split_title_trg BEFORE INSERT ON public.push_outbox FOR EACH ROW EXECUTE FUNCTION push_outbox_split_title();
CREATE TRIGGER push_alert_new_device_subs AFTER INSERT ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION push_alert_new_device();
CREATE TRIGGER trg_rba_log_perm_add AFTER INSERT ON public.rba_role_permissions REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION rba_log_role_perm_added();
CREATE TRIGGER trg_rba_log_perm_del AFTER DELETE ON public.rba_role_permissions REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION rba_log_role_perm_removed();
CREATE TRIGGER rba_role_shop_scope_log_trg AFTER INSERT OR DELETE ON public.rba_role_shop_scope FOR EACH ROW EXECUTE FUNCTION rba_role_shop_scope_log();
CREATE TRIGGER trg_rba_log_roles AFTER INSERT OR DELETE OR UPDATE ON public.rba_roles FOR EACH ROW EXECUTE FUNCTION rba_log_roles();
CREATE TRIGGER rba_user_roles_log_trg AFTER INSERT OR DELETE OR UPDATE OF status, shop_scope ON public.rba_user_roles FOR EACH ROW EXECUTE FUNCTION rba_user_roles_log();
CREATE TRIGGER rba_user_roles_scope_sync_trg BEFORE INSERT OR UPDATE ON public.rba_user_roles FOR EACH ROW EXECUTE FUNCTION rba_user_roles_scope_sync();
CREATE TRIGGER trg_rba_log_user_roles AFTER INSERT OR DELETE OR UPDATE ON public.rba_user_roles FOR EACH ROW EXECUTE FUNCTION rba_log_user_roles();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.sale_line_costs FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER fifo_sales_return_items_ai AFTER INSERT ON public.sales_return_items FOR EACH ROW EXECUTE FUNCTION fifo_sales_return_items_trg();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.sales_return_items FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER sri_no_update BEFORE UPDATE ON public.sales_return_items FOR EACH ROW EXECUTE FUNCTION _block_sales_return_mutation();
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_ws_returns BEFORE INSERT OR DELETE OR UPDATE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION rba_gate_any_trg('wholesale.sale_return', 'sales_return');
CREATE TRIGGER sr_no_delete BEFORE DELETE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION _block_sales_return_mutation();
CREATE TRIGGER sr_no_update BEFORE UPDATE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION _block_sales_return_mutation();
CREATE TRIGGER trg_sd_perm_sales_returns BEFORE INSERT ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION sd_enforce_permissions();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_ad_popup FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_ads FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER shop_ads_set_updated_at BEFORE UPDATE ON public.shop_ads FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_banners FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_shop_banners_updated BEFORE UPDATE ON public.shop_banners FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_categories FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER shop_categories_updated_at BEFORE UPDATE ON public.shop_categories FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER gs_extra_shop_deliveries AFTER INSERT OR DELETE OR UPDATE ON public.shop_deliveries FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('shop_delivery');
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.shop_deliveries FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.shop_deliveries FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_shop_report_deliveries AFTER INSERT OR DELETE OR UPDATE ON public.shop_deliveries FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_shop_delivery();
CREATE TRIGGER gs_extra_shop_entries AFTER INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('monthly_summary');
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_enforce_shop_entries BEFORE INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION rba_shop_entries_trg();
CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_er_enforce BEFORE INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION er_enforce_trg();
CREATE TRIGGER trg_log_create_shop_entries AFTER INSERT ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_log_shop_entries AFTER UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_month_lock_shop_entries BEFORE DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION enforce_month_lock();
CREATE TRIGGER trg_sd_limit_shop_entries BEFORE INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION enforce_sales_delivery_limits();
CREATE TRIGGER trg_sync_shop_to_txn AFTER INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION sync_shop_to_transactions();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_notifications FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER enforce_admin_soft_delete_shop_orders BEFORE UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_ws_orders BEFORE DELETE OR UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION rba_gate_trg('wholesale.orders');
CREATE TRIGGER shop_orders_updated_at BEFORE UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_block_sd_delete_shop_orders BEFORE DELETE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION block_sales_delivery_delete();
CREATE TRIGGER trg_log_shop_orders AFTER UPDATE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_popup_ads FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER enforce_admin_soft_delete_shop_products BEFORE UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER fifo_sync_product_stock AFTER UPDATE OF stock ON public.shop_products FOR EACH ROW WHEN ((old.stock IS DISTINCT FROM new.stock)) EXECUTE FUNCTION fifo_sync_product_stock_trg();
CREATE TRIGGER gs_stock_inventory_product AFTER INSERT OR DELETE OR UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION gs_capture_stock_inventory();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER shop_products_updated_at BEFORE UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_block_sd_delete_shop_products BEFORE DELETE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION block_sales_delivery_delete();
CREATE TRIGGER trg_log_create_shop_products AFTER INSERT ON public.shop_products FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_log_shop_products AFTER UPDATE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER enforce_admin_soft_delete_shop_purchases BEFORE UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER fifo_shop_purchases_aiud AFTER INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION fifo_shop_purchases_trg();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_ws_purchases BEFORE INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION rba_gate_trg('wholesale.purchase');
CREATE TRIGGER shop_purchase_stock AFTER INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION apply_shop_purchase_stock();
CREATE TRIGGER shop_purchases_updated BEFORE UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_block_sd_delete_shop_purchases BEFORE DELETE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION block_sales_delivery_delete();
CREATE TRIGGER trg_log_create_shop_purchases AFTER INSERT ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_log_shop_purchases AFTER UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_sd_limit_shop_purchases BEFORE INSERT OR DELETE OR UPDATE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION enforce_sales_delivery_limits();
CREATE TRIGGER trg_shop_purchases_sync_supplier AFTER INSERT OR UPDATE OF supplier_name, supplier_mobile ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION shop_purchases_sync_supplier();
CREATE TRIGGER a0_strip_sale_item_cost BEFORE INSERT OR UPDATE OF items ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION strip_sale_item_cost();
CREATE TRIGGER enforce_admin_soft_delete_shop_sales BEFORE UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER fifo_shop_sales_aiud AFTER INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION fifo_shop_sales_trg();
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_wholesale_summary_change AFTER INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION gs_capture_wholesale_summary();
CREATE TRIGGER pos_advance_sale_guard BEFORE DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION pos_allocation_sale_guard();
CREATE TRIGGER rba_gate_ws_sales BEFORE INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION rba_gate_trg('wholesale.sale');
CREATE TRIGGER shop_sale_stock AFTER INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION apply_shop_sale_stock();
CREATE TRIGGER shop_sales_updated BEFORE UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_block_sd_delete_shop_sales BEFORE DELETE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION block_sales_delivery_delete();
CREATE TRIGGER trg_log_create_shop_sales AFTER INSERT ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_log_shop_sales AFTER UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_pos_log_sale_payment AFTER INSERT ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION pos_log_sale_payment();
CREATE TRIGGER trg_sd_limit_shop_sales BEFORE INSERT OR DELETE OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION enforce_sales_delivery_limits();
CREATE TRIGGER trg_sd_perm_shop_sales BEFORE INSERT OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION sd_enforce_permissions();
CREATE TRIGGER gs_extra_shops AFTER DELETE OR UPDATE ON public.shops FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('monthly_summary', 'purchase_tax');
CREATE TRIGGER gs_extra_shops_deliveries AFTER DELETE OR UPDATE ON public.shops FOR EACH STATEMENT EXECUTE FUNCTION gs_capture_extra_report('shop_delivery');
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER shops_touch BEFORE UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION shops_touch_updated();
CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_log_shops AFTER UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.stock_count_adjustments FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.stock_count_items FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_sc_items_freeze BEFORE UPDATE ON public.stock_count_items FOR EACH ROW EXECUTE FUNCTION sc_items_freeze_guard();
CREATE TRIGGER trg_sc_items_updated BEFORE UPDATE ON public.stock_count_items FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.stock_count_sessions FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_sc_sessions_updated BEFORE UPDATE ON public.stock_count_sessions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.sub_categories FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.sub_categories FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_log_sub_categories AFTER UPDATE ON public.sub_categories FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_log_create_transactions AFTER INSERT ON public.transactions FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_log_transactions AFTER UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_month_lock_transactions BEFORE DELETE OR UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION enforce_month_lock();
CREATE TRIGGER trg_rba_log_account_level AFTER INSERT OR DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION rba_log_account_level();
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_actions FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_categories FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_document_versions FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_er_module BEFORE INSERT OR DELETE OR UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION er_module_trg('company_vault', '', '', '1');
CREATE TRIGGER trg_er_vault BEFORE INSERT OR DELETE OR UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION er_vault_trg();
CREATE TRIGGER trg_log_vault_documents AFTER UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_vault_doc_log_ins AFTER INSERT ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION vault_log_insert();
CREATE TRIGGER trg_vault_doc_touch BEFORE UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION vault_touch();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_folders FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_er_vault BEFORE INSERT OR DELETE OR UPDATE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION er_vault_trg();
CREATE TRIGGER trg_log_vault_transactions AFTER UPDATE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_vault_txn_log_ins AFTER INSERT ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION vault_log_insert();
CREATE TRIGGER trg_vault_txn_touch BEFORE UPDATE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION vault_touch();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.warehouse_items FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.warehouse_items FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_log_warehouse_items AFTER UPDATE ON public.warehouse_items FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER trg_enforce_admin_soft_delete BEFORE UPDATE ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION enforce_admin_soft_delete();
CREATE TRIGGER trg_log_create_warehouse_ledger AFTER INSERT ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION log_entity_creation();
CREATE TRIGGER trg_log_warehouse_ledger AFTER UPDATE ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION log_entity_changes();
CREATE TRIGGER trg_sync_wh_to_txn AFTER INSERT OR DELETE OR UPDATE ON public.warehouse_ledger FOR EACH ROW EXECUTE FUNCTION sync_warehouse_to_transactions();
CREATE TRIGGER website_settings_touch BEFORE UPDATE ON public.website_settings FOR EACH ROW EXECUTE FUNCTION website_settings_touch();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.wholesale_expense_categories FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_log_change AFTER DELETE OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION gs_log_change();
CREATE TRIGGER gs_push_created AFTER INSERT ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION gs_push_created();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER rba_gate_ws_expenses BEFORE INSERT OR DELETE OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION rba_gate_trg('wholesale.expense');
CREATE TRIGGER trg_wh_expense_guard BEFORE INSERT OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION wh_expense_guard();
CREATE TRIGGER trg_wh_expense_log AFTER INSERT OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION log_wh_expense();
CREATE TRIGGER trg_wh_expense_sync AFTER INSERT OR DELETE OR UPDATE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION sync_wh_expense_to_transactions();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.wholesale_stock_checks FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER egs_audit AFTER UPDATE ON public.zatca_egs FOR EACH ROW WHEN (((old.environment IS DISTINCT FROM new.environment) OR (old.onboarding_status IS DISTINCT FROM new.onboarding_status))) EXECUTE FUNCTION invoice_settings_audit();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.zatca_events FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR DELETE OR UPDATE ON public.zatca_invoices FOR EACH ROW EXECUTE FUNCTION gs_capture_change();
CREATE TRIGGER zatca_invoice_before_insert BEFORE INSERT ON public.zatca_invoices FOR EACH ROW EXECUTE FUNCTION zatca_invoice_before_insert();
CREATE TRIGGER zatca_invoice_guard BEFORE DELETE OR UPDATE ON public.zatca_invoices FOR EACH ROW EXECUTE FUNCTION zatca_invoice_guard();
CREATE TRIGGER seller_profile_audit AFTER UPDATE ON public.zatca_seller_profile FOR EACH ROW EXECUTE FUNCTION invoice_settings_audit();

-- ===== Row level security =====
ALTER TABLE public._rls_policy_backup_20261123 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_retention ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_operation_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_user_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_flow_cash_in ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_flow_day_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_flow_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_in_hand_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_opening ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_opening_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_opening_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emp_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emp_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entity_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entry_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entry_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entry_warning_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.er_delete_reasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_password_copies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_user_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gs_change_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gs_month_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gs_oauth_pending ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gs_report_delivery_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gs_sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gs_sync_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gs_sync_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.image_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.image_search_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.image_search_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.image_search_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_layers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_v3_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manual_payslip_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.name_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_email_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overview_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overview_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_report_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_customer_opening_edits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_opening_stock_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_sale_edits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_compare_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_compare_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profit_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_company_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_daily_ledgers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_day_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_entry_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_ledger_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_report_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_user_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_vapid ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_role_cashier_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_role_shop_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_line_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_ad_popup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_ads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_delivery_men ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_popup_ads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_count_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_count_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_count_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_page_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_shop_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouse_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouse_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wholesale_expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wholesale_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wholesale_stock_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zatca_egs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zatca_egs_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zatca_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zatca_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zatca_seller_profile ENABLE ROW LEVEL SECURITY;

-- ===== Policies =====
CREATE POLICY "admins read ai config" ON public.ai_config AS PERMISSIVE FOR SELECT TO authenticated USING (emp_is_admin());
CREATE POLICY "super admin write ai config" ON public.ai_config AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role));
CREATE POLICY ai_memory_admin_delete ON public.ai_memory AS PERMISSIVE FOR DELETE TO authenticated USING (emp_is_admin());
CREATE POLICY ai_memory_admin_insert ON public.ai_memory AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (emp_is_admin());
CREATE POLICY ai_memory_admin_select ON public.ai_memory AS PERMISSIVE FOR SELECT TO authenticated USING (emp_is_admin());
CREATE POLICY "admins read ai usage" ON public.ai_usage_log AS PERMISSIVE FOR SELECT TO authenticated USING (emp_is_admin());
CREATE POLICY "Admin read operation audit" ON public.app_operation_audit AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role)));
CREATE POLICY "admin update settings" ON public.app_settings AS PERMISSIVE FOR UPDATE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role)));
CREATE POLICY "auth read settings" ON public.app_settings AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) IS NOT NULL) AND ((EXISTS ( SELECT 1
   FROM user_roles u
  WHERE (u.user_id = ( SELECT auth.uid() AS uid)))) OR (EXISTS ( SELECT 1
   FROM rba_user_roles u
  WHERE ((u.user_id = ( SELECT auth.uid() AS uid)) AND (u.status = 'active'::text)))))));
CREATE POLICY "Insert own display preferences" ON public.app_user_preferences AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "Read own display preferences" ON public.app_user_preferences AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "Update own display preferences" ON public.app_user_preferences AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "backup runs admin read" ON public.backup_runs AS PERMISSIVE FOR SELECT TO authenticated USING (rba_can_manage());
CREATE POLICY cf_cashin_delete ON public.cash_flow_cash_in AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY cf_cashin_insert ON public.cash_flow_cash_in AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = created_by) AND (NOT cf_is_locked(shop_id, day_date)) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY cf_cashin_select ON public.cash_flow_cash_in AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY cf_cashin_update ON public.cash_flow_cash_in AS PERMISSIVE FOR UPDATE TO authenticated USING ((((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) AND ((NOT cf_is_locked(shop_id, day_date)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY cf_locks_admin_all ON public.cash_flow_day_locks AS PERMISSIVE FOR ALL TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY cf_locks_select ON public.cash_flow_day_locks AS PERMISSIVE FOR SELECT TO authenticated USING (false);
CREATE POLICY cf_purchase_delete ON public.cash_flow_purchases AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY cf_purchase_insert ON public.cash_flow_purchases AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = created_by) AND (NOT cf_is_locked(shop_id, day_date)) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY cf_purchase_select ON public.cash_flow_purchases AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY cf_purchase_update ON public.cash_flow_purchases AS PERMISSIVE FOR UPDATE TO authenticated USING ((((NOT cf_is_locked(shop_id, day_date)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) AND ((( SELECT auth.uid() AS uid) = created_by) OR cf_can_verify(( SELECT auth.uid() AS uid))) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY handovers_delete_admin ON public.cash_handovers AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY handovers_insert ON public.cash_handovers AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = created_by) AND (( SELECT auth.uid() AS uid) = from_user)));
CREATE POLICY handovers_select ON public.cash_handovers AS PERMISSIVE FOR SELECT TO authenticated USING ((user_can_access_shop(( SELECT auth.uid() AS uid), shop_id) AND ((( SELECT auth.uid() AS uid) = from_user) OR (( SELECT auth.uid() AS uid) = to_user) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'accountant'::app_role))));
CREATE POLICY handovers_update ON public.cash_handovers AS PERMISSIVE FOR UPDATE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR ((( SELECT auth.uid() AS uid) = from_user) AND (status = 'pending'::cash_handover_status)) OR (( SELECT auth.uid() AS uid) = to_user)));
CREATE POLICY snapshots_delete_admin ON public.cash_in_hand_snapshots AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY snapshots_insert_own ON public.cash_in_hand_snapshots AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY snapshots_select_auth ON public.cash_in_hand_snapshots AS PERMISSIVE FOR SELECT TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid)) OR selected_module_read('summary'::text, ARRAY['summary.view'::text])));
CREATE POLICY returns_delete_admin ON public.cash_returns AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY returns_insert ON public.cash_returns AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = created_by) AND (( SELECT auth.uid() AS uid) = from_user)));
CREATE POLICY returns_select ON public.cash_returns AS PERMISSIVE FOR SELECT TO authenticated USING ((user_can_access_shop(( SELECT auth.uid() AS uid), shop_id) AND ((( SELECT auth.uid() AS uid) = from_user) OR (( SELECT auth.uid() AS uid) = to_user) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'accountant'::app_role))));
CREATE POLICY returns_update ON public.cash_returns AS PERMISSIVE FOR UPDATE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR (( SELECT auth.uid() AS uid) = created_by)));
CREATE POLICY "admin delete cashiers" ON public.cashiers AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "scoped insert cashiers" ON public.cashiers AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = created_by) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "scoped read cashiers" ON public.cashiers AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY "scoped update cashiers" ON public.cashiers AS PERMISSIVE FOR UPDATE TO authenticated USING ((((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "admin delete categories" ON public.categories AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth insert categories" ON public.categories AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "auth read categories" ON public.categories AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth update categories" ON public.categories AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "cflog insert auth" ON public.cf_activity_log AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((actor = ( SELECT auth.uid() AS uid)));
CREATE POLICY "cflog select privileged" ON public.cf_activity_log AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'accountant'::app_role)));
CREATE POLICY "auth delete aliases" ON public.company_aliases AS PERMISSIVE FOR DELETE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "auth insert aliases" ON public.company_aliases AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "auth read aliases" ON public.company_aliases AS PERMISSIVE FOR SELECT TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid)) OR user_has_any_shop(( SELECT auth.uid() AS uid))));
CREATE POLICY "auth update aliases" ON public.company_aliases AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "admin delete opening balances" ON public.company_opening_balances AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "admin insert opening balances" ON public.company_opening_balances AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "admin update opening balances" ON public.company_opening_balances AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth read opening balances" ON public.company_opening_balances AS PERMISSIVE FOR SELECT TO authenticated USING ((selected_module_read('company-transactions'::text, ARRAY['company_transactions.view'::text]) OR selected_module_read('reports'::text, ARRAY['reports.view'::text])));
CREATE POLICY "admins read opening history" ON public.company_opening_history AS PERMISSIVE FOR SELECT TO authenticated USING (emp_is_admin());
CREATE POLICY "admin delete company_transactions" ON public.company_transactions AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth insert company_transactions" ON public.company_transactions AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "auth update company_transactions" ON public.company_transactions AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "scoped read company_transactions" ON public.company_transactions AS PERMISSIVE FOR SELECT TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR rba_can_manage() OR user_has_any_shop(( SELECT auth.uid() AS uid))));
CREATE POLICY ct_gate_insert ON public.company_transactions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((rba_can_manage() OR rba_has(auth.uid(), 'company_transactions.view'::text)));
CREATE POLICY ct_gate_update ON public.company_transactions AS RESTRICTIVE FOR UPDATE TO authenticated USING ((rba_can_manage() OR rba_has(auth.uid(), 'company_transactions.view'::text))) WITH CHECK ((rba_can_manage() OR rba_has(auth.uid(), 'company_transactions.view'::text)));
CREATE POLICY "admin delete daily_closings" ON public.daily_closings AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth insert daily_closings" ON public.daily_closings AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "auth read daily_closings" ON public.daily_closings AS PERMISSIVE FOR SELECT TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid)) OR selected_module_read('daily-closing'::text, ARRAY['daily_closing.view'::text])));
CREATE POLICY "auth update daily_closings" ON public.daily_closings AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "emp_locations admin read" ON public.emp_locations AS PERMISSIVE FOR SELECT TO authenticated USING (emp_is_admin());
CREATE POLICY "emp_tracking admin write" ON public.emp_tracking AS PERMISSIVE FOR ALL TO authenticated USING (emp_is_admin()) WITH CHECK (emp_is_admin());
CREATE POLICY "emp_tracking read" ON public.emp_tracking AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR emp_is_admin()));
CREATE POLICY "admin delete employee_entries" ON public.employee_entries AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth insert employee_entries" ON public.employee_entries AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "auth read employee_entries" ON public.employee_entries AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR (created_by = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.id = employee_entries.employee_id) AND ((e.user_id = ( SELECT auth.uid() AS uid)) OR ((e.shop_id IS NOT NULL) AND user_can_access_shop(( SELECT auth.uid() AS uid), e.shop_id))))))));
CREATE POLICY "auth update employee_entries" ON public.employee_entries AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "Admins manage categories - delete" ON public.employee_expense_categories AS PERMISSIVE FOR DELETE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "Admins manage categories - insert" ON public.employee_expense_categories AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "Admins manage categories - update" ON public.employee_expense_categories AS PERMISSIVE FOR UPDATE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "All authenticated can read categories" ON public.employee_expense_categories AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_expenses admin all" ON public.employee_expenses AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "employee_expenses delete own 24h" ON public.employee_expenses AS PERMISSIVE FOR DELETE TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid)) AND (created_at > (now() - '24:00:00'::interval))));
CREATE POLICY "employee_expenses insert own" ON public.employee_expenses AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.id = employee_expenses.employee_id) AND (e.user_id = ( SELECT auth.uid() AS uid))))) AND (((kind = 'expense'::text) AND (status = 'verified'::text)) OR ((kind = 'deposit'::text) AND (status = 'pending'::text)))));
CREATE POLICY "employee_expenses select own" ON public.employee_expenses AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.id = employee_expenses.employee_id) AND (e.user_id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "employee_expenses update own 24h" ON public.employee_expenses AS PERMISSIVE FOR UPDATE TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid)) AND (created_at > (now() - '24:00:00'::interval)) AND (COALESCE(is_deleted, false) = false))) WITH CHECK ((created_by = ( SELECT auth.uid() AS uid)));
CREATE POLICY "wallet read own or admin" ON public.employee_wallets AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.id = employee_wallets.employee_id) AND (e.user_id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "admin delete employees" ON public.employees AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "read own employee" ON public.employees AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "scoped insert employees" ON public.employees AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = created_by) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "scoped read employees" ON public.employees AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY "scoped update employees" ON public.employees AS PERMISSIVE FOR UPDATE TO authenticated USING ((((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "scoped read entity_history" ON public.entity_history AS PERMISSIVE FOR SELECT TO authenticated USING (((changed_by = ( SELECT auth.uid() AS uid)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR rba_can_manage()));
CREATE POLICY ea_read ON public.entry_approvals AS PERMISSIVE FOR SELECT TO authenticated USING (((requested_by = ( SELECT auth.uid() AS uid)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role)));
CREATE POLICY er_admin_all ON public.entry_rules AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role)));
CREATE POLICY "auth insert own warning log" ON public.entry_warning_log AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "auth read warning log" ON public.entry_warning_log AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = user_id) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY er_reasons_read ON public.er_delete_reasons AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR er_is_admin(( SELECT auth.uid() AS uid))));
CREATE POLICY gs_job_owner_admin ON public.gs_sync_jobs AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) AND (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role))));
CREATE POLICY gs_sources_admin ON public.gs_sync_sources AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role)));
CREATE POLICY gs_target_owner_admin ON public.gs_sync_targets AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) AND (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role))));
CREATE POLICY "cost privacy" ON public.inventory_layers AS RESTRICTIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "fifo layers read" ON public.inventory_layers AS PERMISSIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "cost privacy" ON public.inventory_movements AS RESTRICTIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "fifo movements read" ON public.inventory_movements AS PERMISSIVE FOR SELECT TO authenticated USING ((can_view_cost() AND (((owner_type = 'salesman'::text) AND (owner_id = ( SELECT auth.uid() AS uid)) AND selected_module_read('salesman'::text, ARRAY['salesman.view'::text])) OR selected_module_read('store-admin'::text, ARRAY['wholesale.products.view_cost'::text, 'wholesale.reports.view_cost'::text]) OR selected_module_read('reports'::text, ARRAY['reports.view'::text]))));
CREATE POLICY "is manage write" ON public.invoice_settings AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_invoice_settings(( SELECT auth.uid() AS uid))) WITH CHECK (can_manage_invoice_settings(( SELECT auth.uid() AS uid)));
CREATE POLICY "is read" ON public.invoice_settings AS PERMISSIVE FOR SELECT TO authenticated USING ((can_manage_invoice_settings(( SELECT auth.uid() AS uid)) OR (rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.invoice.print'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.invoice.share'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.sale.print'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.sale.share'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.view'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.entry.view'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.verify.view'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.suppliers.view'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.close.close'::text))) OR ((NOT rba_controlled(( SELECT auth.uid() AS uid))) AND (has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR (EXISTS ( SELECT 1
   FROM user_page_access p
  WHERE ((p.user_id = ( SELECT auth.uid() AS uid)) AND (p.page_key = ANY (ARRAY['store-admin'::text, 'zatca'::text, 'purchase-tax'::text])))))))));
CREATE POLICY "owners manage own templates" ON public.invoice_v3_templates AS PERMISSIVE FOR ALL TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY manual_payslip_batches_admin_all ON public.manual_payslip_batches AS PERMISSIVE FOR ALL TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Admins can delete closings" ON public.monthly_closings AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Admins can insert closings" ON public.monthly_closings AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Admins can update closings" ON public.monthly_closings AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Authenticated can view closings" ON public.monthly_closings AS PERMISSIVE FOR SELECT TO authenticated USING (selected_module_read('reports'::text, ARRAY['reports.view'::text]));
CREATE POLICY "monthly_snapshots admin delete" ON public.monthly_snapshots AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "monthly_snapshots admin insert" ON public.monthly_snapshots AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) AND (created_by = ( SELECT auth.uid() AS uid))));
CREATE POLICY "monthly_snapshots admin update" ON public.monthly_snapshots AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "monthly_snapshots read auth" ON public.monthly_snapshots AS PERMISSIVE FOR SELECT TO authenticated USING (selected_module_read('reports'::text, ARRAY['reports.view'::text]));
CREATE POLICY name_translations_read ON public.name_translations AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins view email log" ON public.notification_email_log AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Admins manage notification recipients" ON public.notification_recipients AS PERMISSIVE FOR ALL TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Admins view all tokens" ON public.notification_tokens AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Users delete own tokens" ON public.notification_tokens AS PERMISSIVE FOR DELETE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users insert own tokens" ON public.notification_tokens AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users manage own tokens" ON public.notification_tokens AS PERMISSIVE FOR ALL TO authenticated USING (((( SELECT auth.uid() AS uid) = user_id) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role))) WITH CHECK (((( SELECT auth.uid() AS uid) = user_id) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "Users update own tokens" ON public.notification_tokens AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users view own tokens" ON public.notification_tokens AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Admins can delete owner snapshots" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'owner-snapshots'::text) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Admins delete notification attachments" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'notification-attachments'::text) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Admins upload notification attachments" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'notification-attachments'::text) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Authenticated can read owner snapshots" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING ((bucket_id = 'owner-snapshots'::text));
CREATE POLICY "Authenticated can upload owner snapshots" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'owner-snapshots'::text));
CREATE POLICY "Authenticated read notification attachments" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'notification-attachments'::text) AND (auth.uid() IS NOT NULL) AND ((owner_id = (auth.uid())::text) OR rba_can_manage())));
CREATE POLICY "admin delete attachments" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'attachments'::text) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "auth delete own attachments" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'attachments'::text) AND (owner = auth.uid())));
CREATE POLICY "auth read attachments" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'attachments'::text) AND (auth.uid() IS NOT NULL) AND ((owner_id = (auth.uid())::text) OR rba_can_manage() OR selected_attachment_parent_read(name))));
CREATE POLICY "auth update own attachments" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'attachments'::text) AND ((auth.uid() = owner) OR has_role(auth.uid(), 'admin'::app_role))));
CREATE POLICY "auth upload attachments" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'attachments'::text) AND (auth.uid() = owner)));
CREATE POLICY "pm invoices upload own" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'purchaser-invoices'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
CREATE POLICY "pm verification upload own" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'purchaser-verification'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
CREATE POLICY "rba vault files read" ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING (((bucket_id <> 'company-vault'::text) OR (NOT rba_controlled(auth.uid())) OR (EXISTS ( SELECT 1
   FROM vault_document_versions v
  WHERE ((v.file_path = objects.name) AND vault_doc_visible(v.document_id)))) OR (EXISTS ( SELECT 1
   FROM vault_transactions t
  WHERE ((t.receipt_path = objects.name) AND vault_can('view_transactions'::text) AND ((t.document_id IS NULL) OR vault_doc_visible(t.document_id)))))));
CREATE POLICY "shop logos admin delete" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'shop-logos'::text) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "shop logos admin update" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'shop-logos'::text) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "shop logos admin write" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'shop-logos'::text) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "shop logos read" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING ((bucket_id = 'shop-logos'::text));
CREATE POLICY "shop_product_images admin delete" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'shop-product-images'::text) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "shop_product_images admin insert" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'shop-product-images'::text) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "shop_product_images admin update" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'shop-product-images'::text) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "shop_product_images public read" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'shop-product-images'::text));
CREATE POLICY "shop_product_images rba delete" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'shop-product-images'::text) AND (ws_can('wholesale.website.banners_manage'::text) OR ws_can('wholesale.website.ads_manage'::text) OR ws_can('wholesale.website.popups_manage'::text))));
CREATE POLICY "shop_product_images rba insert" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'shop-product-images'::text) AND (ws_can('wholesale.website.banners_manage'::text) OR ws_can('wholesale.website.ads_manage'::text) OR ws_can('wholesale.website.popups_manage'::text))));
CREATE POLICY "shop_product_images rba update" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'shop-product-images'::text) AND (ws_can('wholesale.website.banners_manage'::text) OR ws_can('wholesale.website.ads_manage'::text) OR ws_can('wholesale.website.popups_manage'::text))));
CREATE POLICY "vault files read" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'company-vault'::text) AND vault_can('view'::text)));
CREATE POLICY "vault files upload" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'company-vault'::text) AND (vault_can('add_documents'::text) OR vault_can('edit_documents'::text) OR vault_can('add_transactions'::text) OR vault_can('edit_transactions'::text))));
CREATE POLICY "wa_invoices staff insert" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'wa-invoices'::text));
CREATE POLICY "wa_invoices staff read" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING ((bucket_id = 'wa-invoices'::text));
CREATE POLICY pt_company_docs_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'pt-company-documents'::text) AND pt_is_admin()));
CREATE POLICY pt_company_docs_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'pt-company-documents'::text) AND pt_is_admin()));
CREATE POLICY pt_company_docs_select ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'pt-company-documents'::text) AND pt_is_admin()));
CREATE POLICY pt_invoice_att_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'pt-invoice-attachments'::text) AND pt_is_admin()));
CREATE POLICY pt_invoice_att_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'pt-invoice-attachments'::text) AND pt_is_admin()));
CREATE POLICY pt_invoice_att_select ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'pt-invoice-attachments'::text) AND pt_is_admin()));
CREATE POLICY pt_verification_evidence_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'purchase-tax-verification'::text) AND pt_is_admin()));
CREATE POLICY pt_verification_evidence_select ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'purchase-tax-verification'::text) AND pt_is_admin()));
CREATE POLICY retired_purchaser_storage_quarantine ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated USING ((bucket_id <> ALL (ARRAY['purchaser-invoices'::text, 'purchaser-verification'::text]))) WITH CHECK ((bucket_id <> ALL (ARRAY['purchaser-invoices'::text, 'purchaser-verification'::text])));
CREATE POLICY sgal_admin_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'salesman-gallery'::text) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY sgal_own_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'salesman-gallery'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
CREATE POLICY sgal_own_read ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'salesman-gallery'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY sgal_own_update ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'salesman-gallery'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))) WITH CHECK (((bucket_id = 'salesman-gallery'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
CREATE POLICY "Authenticated can insert overview categories" ON public.overview_categories AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "Authenticated can view overview categories" ON public.overview_categories AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Owner or admin can delete overview categories" ON public.overview_categories AS PERMISSIVE FOR DELETE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "Owner or admin can update overview categories" ON public.overview_categories AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "Authenticated can insert own overview entries" ON public.overview_entries AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "Authenticated can view overview entries" ON public.overview_entries AS PERMISSIVE FOR SELECT TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid)) OR selected_module_read('summary'::text, ARRAY['summary.view'::text])));
CREATE POLICY "Owner or admin can delete overview entries" ON public.overview_entries AS PERMISSIVE FOR DELETE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "Owner or admin can update overview entries" ON public.overview_entries AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "Admin can soft delete snapshots" ON public.owner_report_snapshots AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Authenticated can create snapshots" ON public.owner_report_snapshots AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "Authenticated can view snapshots" ON public.owner_report_snapshots AS PERMISSIVE FOR SELECT TO authenticated USING ((COALESCE(is_deleted, false) = false));
CREATE POLICY "admin delete parties" ON public.parties AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth insert parties" ON public.parties AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "auth read parties" ON public.parties AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_can_manage() OR (( SELECT auth.uid() AS uid) = created_by) OR user_has_any_shop(( SELECT auth.uid() AS uid))));
CREATE POLICY "auth update parties" ON public.parties AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "rba wholesale suppliers read" ON public.parties AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.suppliers.view'::text)));
CREATE POLICY payslips_admin_read ON public.payslips AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "opening_edits insert admin" ON public.pos_customer_opening_edits AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)) AND (changed_by = ( SELECT auth.uid() AS uid))));
CREATE POLICY "opening_edits read auth" ON public.pos_customer_opening_edits AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM pos_customers c
  WHERE (c.id = pos_customer_opening_edits.customer_id))));
CREATE POLICY "pos_customers admin all" ON public.pos_customers AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "pos_customers staff read" ON public.pos_customers AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_can_manage() OR (user_has_any_shop(( SELECT auth.uid() AS uid)) AND (selected_module_read('store-admin'::text, ARRAY['wholesale.customers.view'::text]) OR selected_module_read('shop'::text, ARRAY['shop.view'::text])))));
CREATE POLICY "rba wholesale customers insert" ON public.pos_customers AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.customers.create'::text)));
CREATE POLICY "rba wholesale customers read" ON public.pos_customers AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.customers.view'::text)));
CREATE POLICY "rba wholesale customers update" ON public.pos_customers AS PERMISSIVE FOR UPDATE TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.customers.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.customers.delete'::text)))) WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.customers.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.customers.delete'::text))));
CREATE POLICY "opening_stock_history admin write" ON public.pos_opening_stock_history AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "opening_stock_history read" ON public.pos_opening_stock_history AS PERMISSIVE FOR SELECT TO authenticated USING (selected_module_read('store-admin'::text, ARRAY['wholesale.products.view'::text, 'wholesale.reports.view'::text]));
CREATE POLICY allocation_parent_read ON public.pos_payment_allocations AS PERMISSIVE FOR SELECT TO authenticated USING (((EXISTS ( SELECT 1
   FROM pos_payments p
  WHERE (p.id = pos_payment_allocations.payment_id))) AND (EXISTS ( SELECT 1
   FROM shop_sales s
  WHERE (s.id = pos_payment_allocations.sale_id)))));
CREATE POLICY "pos_payments admin all" ON public.pos_payments AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "pos_payments sales_delivery insert" ON public.pos_payments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role));
CREATE POLICY "pos_payments sales_delivery update" ON public.pos_payments AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role));
CREATE POLICY "pos_payments staff read" ON public.pos_payments AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_can_manage() OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR user_has_any_shop(( SELECT auth.uid() AS uid))));
CREATE POLICY "rba wholesale payments insert" ON public.pos_payments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.payment.create'::text)));
CREATE POLICY "rba wholesale payments read" ON public.pos_payments AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.payment.view'::text)));
CREATE POLICY "rba wholesale payments update" ON public.pos_payments AS PERMISSIVE FOR UPDATE TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.payment.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.payment.delete'::text)))) WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.payment.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.payment.delete'::text))));
CREATE POLICY "pos_sale_edits admin write" ON public.pos_sale_edits AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)) AND (changed_by = ( SELECT auth.uid() AS uid))));
CREATE POLICY "pos_sale_edits read" ON public.pos_sale_edits AS PERMISSIVE FOR SELECT TO authenticated USING ((selected_module_read('store-admin'::text, ARRAY['wholesale.sale.view'::text]) AND (EXISTS ( SELECT 1
   FROM shop_sales s
  WHERE ((s.id = pos_sale_edits.sale_id) AND rba_read_ok('wholesale.sale'::text, s.created_by))))));
CREATE POLICY "pc products delete" ON public.price_compare_products AS PERMISSIVE FOR DELETE TO public USING (((( SELECT auth.uid() AS uid) = user_id) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role) OR er_pc_delete_needs()));
CREATE POLICY "pc products insert" ON public.price_compare_products AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((pc_can_access(( SELECT auth.uid() AS uid)) AND (( SELECT auth.uid() AS uid) = user_id)));
CREATE POLICY "pc products read" ON public.price_compare_products AS PERMISSIVE FOR SELECT TO authenticated USING (pc_can_access(( SELECT auth.uid() AS uid)));
CREATE POLICY "pc products update" ON public.price_compare_products AS PERMISSIVE FOR UPDATE TO authenticated USING (pc_can_access(( SELECT auth.uid() AS uid))) WITH CHECK (pc_can_access(( SELECT auth.uid() AS uid)));
CREATE POLICY "cost privacy" ON public.price_compare_records AS RESTRICTIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "pc records delete" ON public.price_compare_records AS PERMISSIVE FOR DELETE TO public USING (((( SELECT auth.uid() AS uid) = user_id) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role) OR er_pc_delete_needs()));
CREATE POLICY "pc records insert" ON public.price_compare_records AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((pc_can_access(( SELECT auth.uid() AS uid)) AND (( SELECT auth.uid() AS uid) = user_id)));
CREATE POLICY "pc records read" ON public.price_compare_records AS PERMISSIVE FOR SELECT TO authenticated USING (pc_can_access(( SELECT auth.uid() AS uid)));
CREATE POLICY "pc records update" ON public.price_compare_records AS PERMISSIVE FOR UPDATE TO authenticated USING (pc_can_access(( SELECT auth.uid() AS uid))) WITH CHECK (pc_can_access(( SELECT auth.uid() AS uid)));
CREATE POLICY "admin manage profiles" ON public.profiles AS PERMISSIVE FOR ALL TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "self insert profile" ON public.profiles AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = id));
CREATE POLICY "self or admin read profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = id) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "self update profile" ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT auth.uid() AS uid) = id));
CREATE POLICY "profit_snapshots admin delete" ON public.profit_snapshots AS PERMISSIVE FOR DELETE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR (created_by = ( SELECT auth.uid() AS uid))));
CREATE POLICY "profit_snapshots insert own" ON public.profit_snapshots AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((created_by = ( SELECT auth.uid() AS uid)));
CREATE POLICY "profit_snapshots read own or admin" ON public.profit_snapshots AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR (created_by = ( SELECT auth.uid() AS uid))));
CREATE POLICY pt_audit_sel ON public.pt_audit AS PERMISSIVE FOR SELECT TO authenticated USING (pt_can('purchase_tax.view'::text));
CREATE POLICY pt_company_documents_admin_all ON public.pt_company_documents AS PERMISSIVE FOR ALL TO authenticated USING (pt_is_admin()) WITH CHECK (pt_is_admin());
CREATE POLICY pt_ledgers_sel ON public.pt_daily_ledgers AS PERMISSIVE FOR SELECT TO authenticated USING (pt_can_shop('purchase_tax.view'::text, shop_id));
CREATE POLICY pt_day_verifications_admin_insert ON public.pt_day_verifications AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (pt_is_admin());
CREATE POLICY pt_day_verifications_admin_update ON public.pt_day_verifications AS PERMISSIVE FOR UPDATE TO authenticated USING (pt_is_admin());
CREATE POLICY pt_day_verifications_sel ON public.pt_day_verifications AS PERMISSIVE FOR SELECT TO authenticated USING (pt_can_shop('purchase_tax.verify.view'::text, shop_id));
CREATE POLICY pt_entries_ins ON public.pt_entries AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (pt_can_shop('purchase_tax.entry.create'::text, shop_id));
CREATE POLICY pt_entries_sel ON public.pt_entries AS PERMISSIVE FOR SELECT TO authenticated USING ((pt_can_shop('purchase_tax.entry.view'::text, shop_id) OR pt_can_shop('purchase_tax.verify.view'::text, shop_id)));
CREATE POLICY pt_entries_upd ON public.pt_entries AS PERMISSIVE FOR UPDATE TO authenticated USING ((pt_can_shop('purchase_tax.entry.edit'::text, shop_id) OR pt_can_shop('purchase_tax.entry.delete'::text, shop_id))) WITH CHECK ((pt_can_shop('purchase_tax.entry.edit'::text, shop_id) OR pt_can_shop('purchase_tax.entry.delete'::text, shop_id)));
CREATE POLICY pt_att_del ON public.pt_entry_attachments AS PERMISSIVE FOR DELETE TO authenticated USING (pt_can('purchase_tax.entry.edit'::text));
CREATE POLICY pt_att_ins ON public.pt_entry_attachments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((pt_can('purchase_tax.entry.create'::text) AND (created_by = ( SELECT auth.uid() AS uid))));
CREATE POLICY pt_att_sel ON public.pt_entry_attachments AS PERMISSIVE FOR SELECT TO authenticated USING ((pt_can('purchase_tax.entry.view'::text) OR pt_can('purchase_tax.verify.view'::text)));
CREATE POLICY pt_closings_sel ON public.pt_ledger_closings AS PERMISSIVE FOR SELECT TO authenticated USING (pt_can_shop('purchase_tax.view'::text, shop_id));
CREATE POLICY pt_report_templates_owner ON public.pt_report_templates AS PERMISSIVE FOR ALL TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) AND pt_is_admin())) WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND pt_is_admin()));
CREATE POLICY pt_settings_admin_upd ON public.pt_settings AS PERMISSIVE FOR UPDATE TO authenticated USING (pt_is_admin()) WITH CHECK (pt_is_admin());
CREATE POLICY pt_settings_sel ON public.pt_settings AS PERMISSIVE FOR SELECT TO authenticated USING (pt_can('purchase_tax.view'::text));
CREATE POLICY er_pt_supplier_insert ON public.purchaser_companies AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (er_pt_sup('add'::text));
CREATE POLICY er_pt_supplier_read ON public.purchaser_companies AS PERMISSIVE FOR SELECT TO authenticated USING (er_pt_sup('view'::text));
CREATE POLICY er_pt_supplier_update ON public.purchaser_companies AS PERMISSIVE FOR UPDATE TO authenticated USING ((er_pt_sup('edit'::text) OR er_pt_sup('delete'::text))) WITH CHECK ((er_pt_sup('edit'::text) OR er_pt_sup('delete'::text)));
CREATE POLICY pt_supplier_gate_insert ON public.purchaser_companies AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((rba_can_manage() OR pt_can('purchase_tax.suppliers.view'::text)));
CREATE POLICY pt_supplier_gate_read ON public.purchaser_companies AS RESTRICTIVE FOR SELECT TO authenticated USING ((rba_can_manage() OR pt_can('purchase_tax.suppliers.view'::text)));
CREATE POLICY pt_supplier_gate_update ON public.purchaser_companies AS RESTRICTIVE FOR UPDATE TO authenticated USING ((rba_can_manage() OR pt_can('purchase_tax.suppliers.view'::text))) WITH CHECK ((rba_can_manage() OR pt_can('purchase_tax.suppliers.view'::text)));
CREATE POLICY pt_supplier_insert ON public.purchaser_companies AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (rba_can_manage());
CREATE POLICY pt_supplier_read ON public.purchaser_companies AS PERMISSIVE FOR SELECT TO authenticated USING (rba_can_manage());
CREATE POLICY pt_supplier_read_perm ON public.purchaser_companies AS PERMISSIVE FOR SELECT TO authenticated USING (pt_can('purchase_tax.suppliers.view'::text));
CREATE POLICY pt_supplier_update ON public.purchaser_companies AS PERMISSIVE FOR UPDATE TO authenticated USING (rba_can_manage()) WITH CHECK (rba_can_manage());
CREATE POLICY "rba read logs" ON public.rba_audit_logs AS PERMISSIVE FOR SELECT TO authenticated USING (rba_can_manage());
CREATE POLICY "rba write logs" ON public.rba_audit_logs AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (rba_can_manage());
CREATE POLICY "rba manage perms" ON public.rba_permissions AS PERMISSIVE FOR ALL TO authenticated USING (rba_can_manage()) WITH CHECK (rba_can_manage());
CREATE POLICY "rba read perms" ON public.rba_permissions AS PERMISSIVE FOR SELECT TO authenticated USING (rba_can_manage());
CREATE POLICY "rba scope cashier manage" ON public.rba_role_cashier_scope AS PERMISSIVE FOR ALL TO authenticated USING (rba_can_manage()) WITH CHECK (rba_can_manage());
CREATE POLICY "rba scope cashier read" ON public.rba_role_cashier_scope AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_can_manage() OR (EXISTS ( SELECT 1
   FROM rba_user_roles ur
  WHERE ((ur.id = rba_role_cashier_scope.user_role_id) AND (ur.user_id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "rba manage role perms" ON public.rba_role_permissions AS PERMISSIVE FOR ALL TO authenticated USING (rba_can_manage()) WITH CHECK (rba_can_manage());
CREATE POLICY "rba read role perms" ON public.rba_role_permissions AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_can_manage() OR (EXISTS ( SELECT 1
   FROM rba_user_roles ur
  WHERE ((ur.user_id = ( SELECT auth.uid() AS uid)) AND (ur.role_id = rba_role_permissions.role_id))))));
CREATE POLICY "rba scope shop manage" ON public.rba_role_shop_scope AS PERMISSIVE FOR ALL TO authenticated USING (rba_can_manage()) WITH CHECK (rba_can_manage());
CREATE POLICY "rba scope shop read" ON public.rba_role_shop_scope AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_can_manage() OR (EXISTS ( SELECT 1
   FROM rba_user_roles ur
  WHERE ((ur.id = rba_role_shop_scope.user_role_id) AND (ur.user_id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "rba manage roles" ON public.rba_roles AS PERMISSIVE FOR ALL TO authenticated USING (rba_can_manage()) WITH CHECK (rba_can_manage());
CREATE POLICY "scoped read rba_roles" ON public.rba_roles AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_can_manage() OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR (EXISTS ( SELECT 1
   FROM rba_user_roles ur
  WHERE ((ur.role_id = rba_roles.id) AND (ur.user_id = ( SELECT auth.uid() AS uid)) AND (ur.status = 'active'::text))))));
CREATE POLICY "rba manage user roles" ON public.rba_user_roles AS PERMISSIVE FOR ALL TO authenticated USING (rba_can_manage()) WITH CHECK (rba_can_manage());
CREATE POLICY "rba read own or manage user roles" ON public.rba_user_roles AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR rba_can_manage()));
CREATE POLICY review_requests_read ON public.review_requests AS PERMISSIVE FOR SELECT TO public USING ((er_is_admin(( SELECT auth.uid() AS uid)) OR (requested_by = ( SELECT auth.uid() AS uid))));
CREATE POLICY "cost privacy" ON public.sale_line_costs AS RESTRICTIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "fifo snapshots read" ON public.sale_line_costs AS PERMISSIVE FOR SELECT TO authenticated USING ((can_view_cost() AND (((sale_table = 'shop_sales'::text) AND selected_module_read('store-admin'::text, ARRAY['wholesale.reports.view_cost'::text, 'wholesale.products.view_cost'::text]) AND (EXISTS ( SELECT 1
   FROM shop_sales s
  WHERE ((s.id = sale_line_costs.sale_id) AND rba_read_ok('wholesale.sale'::text, s.created_by))))) OR selected_module_read('reports'::text, ARRAY['reports.view'::text]))));
CREATE POLICY "sri insert admin" ON public.sales_return_items AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "sri read" ON public.sales_return_items AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM sales_returns r
  WHERE (r.id = sales_return_items.return_id))));
CREATE POLICY "rba gate read sales_returns" ON public.sales_returns AS RESTRICTIVE FOR SELECT TO authenticated USING (rba_allows(( SELECT auth.uid() AS uid), 'wholesale.sale_return.view'::text));
CREATE POLICY "sr insert admin" ON public.sales_returns AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "sr read" ON public.sales_returns AS PERMISSIVE FOR SELECT TO authenticated USING ((selected_module_read('store-admin'::text, ARRAY['wholesale.sale_return.view'::text]) AND (EXISTS ( SELECT 1
   FROM shop_sales s
  WHERE ((s.id = sales_returns.sale_id) AND rba_read_ok('wholesale.sale'::text, s.created_by))))));
CREATE POLICY "shop_ad_popup admin insert" ON public.shop_ad_popup AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "shop_ad_popup admin update" ON public.shop_ad_popup AS PERMISSIVE FOR UPDATE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "shop_ad_popup public read" ON public.shop_ad_popup AS PERMISSIVE FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY shop_ad_popup_rba_ins ON public.shop_ad_popup AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (ws_can('wholesale.website.popups_manage'::text));
CREATE POLICY shop_ad_popup_rba_upd ON public.shop_ad_popup AS PERMISSIVE FOR UPDATE TO authenticated USING (ws_can('wholesale.website.popups_manage'::text)) WITH CHECK (ws_can('wholesale.website.popups_manage'::text));
CREATE POLICY "shop_ads admin all" ON public.shop_ads AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "shop_ads public read" ON public.shop_ads AS PERMISSIVE FOR SELECT TO anon, authenticated USING (((is_active = true) AND ((start_date IS NULL) OR (start_date <= now())) AND ((end_date IS NULL) OR (end_date >= now()))));
CREATE POLICY shop_ads_rba ON public.shop_ads AS PERMISSIVE FOR ALL TO authenticated USING (ws_can('wholesale.website.ads_manage'::text)) WITH CHECK (ws_can('wholesale.website.ads_manage'::text));
CREATE POLICY "shop_banners admin all" ON public.shop_banners AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "shop_banners public read" ON public.shop_banners AS PERMISSIVE FOR SELECT TO anon, authenticated USING ((is_active = true));
CREATE POLICY shop_banners_rba ON public.shop_banners AS PERMISSIVE FOR ALL TO authenticated USING (ws_can('wholesale.website.banners_manage'::text)) WITH CHECK (ws_can('wholesale.website.banners_manage'::text));
CREATE POLICY "rba wholesale categories insert" ON public.shop_categories AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.products.create'::text)));
CREATE POLICY "rba wholesale categories update" ON public.shop_categories AS PERMISSIVE FOR UPDATE TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.products.edit'::text))) WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.products.edit'::text)));
CREATE POLICY "shop_categories admin all" ON public.shop_categories AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "shop_categories public read" ON public.shop_categories AS PERMISSIVE FOR SELECT TO anon, authenticated USING ((is_active = true));
CREATE POLICY "admin delete deliveries" ON public.shop_deliveries AS PERMISSIVE FOR DELETE TO authenticated USING (emp_is_admin());
CREATE POLICY "insert deliveries" ON public.shop_deliveries AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = created_by) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "read deliveries" ON public.shop_deliveries AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY "update deliveries" ON public.shop_deliveries AS PERMISSIVE FOR UPDATE TO authenticated USING ((((( SELECT auth.uid() AS uid) = created_by) OR emp_is_admin()) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id))) WITH CHECK (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY "admin delete delivery men" ON public.shop_delivery_men AS PERMISSIVE FOR DELETE TO authenticated USING (emp_is_admin());
CREATE POLICY "admin insert delivery men" ON public.shop_delivery_men AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (emp_is_admin());
CREATE POLICY "admin update delivery men" ON public.shop_delivery_men AS PERMISSIVE FOR UPDATE TO authenticated USING (emp_is_admin()) WITH CHECK (emp_is_admin());
CREATE POLICY "read delivery men" ON public.shop_delivery_men AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY "admin delete shop_entries" ON public.shop_entries AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "rba scoped read shop_entries" ON public.shop_entries AS RESTRICTIVE FOR SELECT TO authenticated USING (rba_can_read_entry2(( SELECT auth.uid() AS uid), entry_type, shop_id, cashier_id, created_by));
CREATE POLICY "rba update shop_entries" ON public.shop_entries AS PERMISSIVE FOR UPDATE TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_shop_ok(( SELECT auth.uid() AS uid), shop_id))) WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_shop_ok(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "scoped insert shop_entries" ON public.shop_entries AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = created_by) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "scoped read shop_entries" ON public.shop_entries AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY "scoped update shop_entries" ON public.shop_entries AS PERMISSIVE FOR UPDATE TO authenticated USING ((((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "shop_notifications admin all" ON public.shop_notifications AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "shop_notifications public read" ON public.shop_notifications AS PERMISSIVE FOR SELECT TO anon, authenticated USING (((is_active = true) AND ((expires_at IS NULL) OR (expires_at > now()))));
CREATE POLICY "rba gate read shop_orders" ON public.shop_orders AS RESTRICTIVE FOR SELECT TO authenticated USING (rba_allows(( SELECT auth.uid() AS uid), 'wholesale.orders.view'::text));
CREATE POLICY "shop_orders admin delete" ON public.shop_orders AS PERMISSIVE FOR DELETE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role)));
CREATE POLICY "shop_orders admin insert" ON public.shop_orders AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role)));
CREATE POLICY "shop_orders admin read" ON public.shop_orders AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'staff'::app_role)));
CREATE POLICY "shop_orders admin update" ON public.shop_orders AS PERMISSIVE FOR UPDATE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role)));
CREATE POLICY "shop_orders public insert" ON public.shop_orders AS PERMISSIVE FOR INSERT TO anon WITH CHECK (is_valid_public_shop_order(customer_name, customer_mobile, customer_address, items, total, status, notes, admin_notes, is_deleted));
CREATE POLICY "popup admin all" ON public.shop_popup_ads AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "popup public read" ON public.shop_popup_ads AS PERMISSIVE FOR SELECT TO anon, authenticated USING (((is_active = true) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY shop_popup_ads_rba ON public.shop_popup_ads AS PERMISSIVE FOR ALL TO authenticated USING (ws_can('wholesale.website.popups_manage'::text)) WITH CHECK (ws_can('wholesale.website.popups_manage'::text));
CREATE POLICY "auth read" ON public.shop_products AS PERMISSIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "rba wholesale products insert" ON public.shop_products AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.products.create'::text)));
CREATE POLICY "rba wholesale products update" ON public.shop_products AS PERMISSIVE FOR UPDATE TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.products.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.products.delete'::text)))) WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.products.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.products.delete'::text))));
CREATE POLICY "shop_products admin all" ON public.shop_products AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "shop_products anon public read" ON public.shop_products AS PERMISSIVE FOR SELECT TO anon USING (((is_visible = true) AND (COALESCE(is_deleted, false) = false)));
CREATE POLICY "shop_products auth read" ON public.shop_products AS PERMISSIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "cost privacy" ON public.shop_purchases AS RESTRICTIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "rba gate read shop_purchases" ON public.shop_purchases AS RESTRICTIVE FOR SELECT TO authenticated USING (rba_read_ok('wholesale.purchase'::text, created_by));
CREATE POLICY "rba wholesale purchases insert" ON public.shop_purchases AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.purchase.create'::text)));
CREATE POLICY "rba wholesale purchases update" ON public.shop_purchases AS PERMISSIVE FOR UPDATE TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.purchase.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.purchase.delete'::text)))) WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.purchase.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.purchase.delete'::text))));
CREATE POLICY "shop_purchases admin all" ON public.shop_purchases AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "shop_purchases sales_delivery insert" ON public.shop_purchases AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role));
CREATE POLICY "shop_purchases sales_delivery select" ON public.shop_purchases AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role));
CREATE POLICY "shop_purchases sales_delivery update" ON public.shop_purchases AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role));
CREATE POLICY "shop_purchases staff read" ON public.shop_purchases AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'staff'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'accountant'::app_role)));
CREATE POLICY "rba gate read shop_sales" ON public.shop_sales AS RESTRICTIVE FOR SELECT TO authenticated USING (rba_read_ok('wholesale.sale'::text, created_by));
CREATE POLICY "rba wholesale sales insert" ON public.shop_sales AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.sale.create'::text)));
CREATE POLICY "rba wholesale sales update" ON public.shop_sales AS PERMISSIVE FOR UPDATE TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.sale.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.sale.delete'::text)))) WITH CHECK ((rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.sale.edit'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.sale.delete'::text))));
CREATE POLICY "sd restrict other sales" ON public.shop_sales AS RESTRICTIVE FOR SELECT TO authenticated USING (((NOT sd_is_restricted(( SELECT auth.uid() AS uid))) OR (created_by = ( SELECT auth.uid() AS uid)) OR sd_can('view_other_sales'::text)));
CREATE POLICY "shop_sales admin all" ON public.shop_sales AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "shop_sales sales_delivery insert" ON public.shop_sales AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role));
CREATE POLICY "shop_sales sales_delivery select" ON public.shop_sales AS PERMISSIVE FOR SELECT TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role));
CREATE POLICY "shop_sales sales_delivery update" ON public.shop_sales AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'sales_delivery'::app_role));
CREATE POLICY "shop_sales staff read" ON public.shop_sales AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'staff'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'accountant'::app_role)));
CREATE POLICY "admin delete shops" ON public.shops AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth update shops" ON public.shops AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "auth write shops" ON public.shops AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "scoped read shops" ON public.shops AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), id));
CREATE POLICY sc_adj_insert_admin ON public.stock_count_adjustments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY sc_adj_select ON public.stock_count_adjustments AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM stock_count_sessions s
  WHERE ((s.id = stock_count_adjustments.session_id) AND user_can_access_shop(( SELECT auth.uid() AS uid), s.shop_id)))));
CREATE POLICY "cost privacy" ON public.stock_count_items AS RESTRICTIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY sc_items_all ON public.stock_count_items AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM stock_count_sessions s
  WHERE ((s.id = stock_count_items.session_id) AND user_can_access_shop(( SELECT auth.uid() AS uid), s.shop_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM stock_count_sessions s
  WHERE ((s.id = stock_count_items.session_id) AND user_can_access_shop(( SELECT auth.uid() AS uid), s.shop_id)))));
CREATE POLICY sc_sessions_delete ON public.stock_count_sessions AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY sc_sessions_insert ON public.stock_count_sessions AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY sc_sessions_select ON public.stock_count_sessions AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY sc_sessions_update ON public.stock_count_sessions AS PERMISSIVE FOR UPDATE TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)) WITH CHECK (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY "admin delete sub_categories" ON public.sub_categories AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth delete subcat" ON public.sub_categories AS PERMISSIVE FOR DELETE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "auth insert subcat" ON public.sub_categories AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "auth read subcat" ON public.sub_categories AS PERMISSIVE FOR SELECT TO authenticated USING ((user_has_any_shop(( SELECT auth.uid() AS uid)) OR rba_can_manage() OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "auth update subcat" ON public.sub_categories AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "rba wholesale subcategories read" ON public.sub_categories AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_controlled(( SELECT auth.uid() AS uid)) AND rba_has(( SELECT auth.uid() AS uid), 'wholesale.products.view'::text)));
CREATE POLICY "admin delete transactions" ON public.transactions AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "scoped delete txn" ON public.transactions AS PERMISSIVE FOR DELETE TO authenticated USING ((((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "scoped insert txn" ON public.transactions AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = created_by) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "scoped read txn" ON public.transactions AS PERMISSIVE FOR SELECT TO authenticated USING (user_can_access_shop(( SELECT auth.uid() AS uid), shop_id));
CREATE POLICY "scoped update txn" ON public.transactions AS PERMISSIVE FOR UPDATE TO authenticated USING ((((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) AND user_can_access_shop(( SELECT auth.uid() AS uid), shop_id)));
CREATE POLICY "upa admin manage" ON public.user_page_access AS PERMISSIVE FOR ALL TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "upa self or admin read" ON public.user_page_access AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "admin manage roles" ON public.user_roles AS PERMISSIVE FOR ALL TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "self or admin read roles" ON public.user_roles AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = user_id) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "admin manage user_shop_access" ON public.user_shop_access AS PERMISSIVE FOR ALL TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "self or admin read user_shop_access" ON public.user_shop_access AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = user_id) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "vault act read" ON public.vault_actions AS PERMISSIVE FOR SELECT TO authenticated USING (vault_doc_visible(document_id));
CREATE POLICY "vault act write" ON public.vault_actions AS PERMISSIVE FOR ALL TO authenticated USING ((vault_doc_visible(document_id) AND vault_can('edit_documents'::text))) WITH CHECK ((vault_doc_visible(document_id) AND vault_can('edit_documents'::text)));
CREATE POLICY "vault cat read" ON public.vault_categories AS PERMISSIVE FOR SELECT TO authenticated USING (vault_can('view'::text));
CREATE POLICY "vault cat write" ON public.vault_categories AS PERMISSIVE FOR ALL TO authenticated USING (vault_can('manage_categories'::text)) WITH CHECK (vault_can('manage_categories'::text));
CREATE POLICY "vault ver insert" ON public.vault_document_versions AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((vault_doc_visible(document_id) AND (vault_can('add_documents'::text) OR vault_can('edit_documents'::text))));
CREATE POLICY "vault ver read" ON public.vault_document_versions AS PERMISSIVE FOR SELECT TO authenticated USING (vault_doc_visible(document_id));
CREATE POLICY "vault ver update" ON public.vault_document_versions AS PERMISSIVE FOR UPDATE TO authenticated USING ((vault_doc_visible(document_id) AND vault_can('edit_documents'::text)));
CREATE POLICY "rba vault doc insert" ON public.vault_documents AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (vault_rba_doc_ok('important_papers.documents.create'::text, shop_id, ( SELECT auth.uid() AS uid)));
CREATE POLICY "rba vault doc read" ON public.vault_documents AS RESTRICTIVE FOR SELECT TO authenticated USING (vault_rba_doc_ok('important_papers.documents.view'::text, shop_id, created_by, true));
CREATE POLICY "rba vault doc update" ON public.vault_documents AS RESTRICTIVE FOR UPDATE TO authenticated USING ((vault_rba_doc_ok('important_papers.documents.edit'::text, shop_id, created_by, true) OR vault_rba_doc_ok('important_papers.documents.delete'::text, shop_id, created_by, true) OR vault_rba_doc_ok('important_papers.attachment.replace'::text, shop_id, created_by) OR vault_rba_doc_ok('important_papers.attachment.upload'::text, shop_id, created_by)));
CREATE POLICY "vault doc delete" ON public.vault_documents AS PERMISSIVE FOR DELETE TO authenticated USING (vault_is_admin());
CREATE POLICY "vault doc insert" ON public.vault_documents AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (vault_can('add_documents'::text));
CREATE POLICY "vault doc read" ON public.vault_documents AS PERMISSIVE FOR SELECT TO authenticated USING (vault_row_visible(is_sensitive, created_by, allowed_users, allowed_roles));
CREATE POLICY "vault doc update" ON public.vault_documents AS PERMISSIVE FOR UPDATE TO authenticated USING ((vault_row_visible(is_sensitive, created_by, allowed_users, allowed_roles) AND (vault_can('edit_documents'::text) OR vault_can('delete_documents'::text)))) WITH CHECK ((vault_row_visible(is_sensitive, created_by, allowed_users, allowed_roles) AND (vault_can('edit_documents'::text) OR vault_can('delete_documents'::text)) AND (vault_rba_doc_ok('important_papers.documents.edit'::text, shop_id, created_by, true) OR vault_rba_doc_ok('important_papers.documents.delete'::text, shop_id, created_by, true) OR vault_rba_doc_ok('important_papers.attachment.replace'::text, shop_id, created_by) OR vault_rba_doc_ok('important_papers.attachment.upload'::text, shop_id, created_by))));
CREATE POLICY er_vault_shop ON public.vault_documents AS RESTRICTIVE FOR SELECT TO authenticated USING (er_vault_shop_ok(shop_id));
CREATE POLICY er_vault_types ON public.vault_documents AS RESTRICTIVE FOR SELECT TO authenticated USING (er_vault_ok(category_id));
CREATE POLICY "vault fav own" ON public.vault_favorites AS PERMISSIVE FOR ALL TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND vault_doc_visible(document_id)));
CREATE POLICY "vault folder read" ON public.vault_folders AS PERMISSIVE FOR SELECT TO authenticated USING (vault_can('view'::text));
CREATE POLICY "vault folder write" ON public.vault_folders AS PERMISSIVE FOR ALL TO authenticated USING (vault_can('manage_folders'::text)) WITH CHECK (vault_can('manage_folders'::text));
CREATE POLICY "vault txn delete" ON public.vault_transactions AS PERMISSIVE FOR DELETE TO authenticated USING (vault_is_admin());
CREATE POLICY "vault txn insert" ON public.vault_transactions AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (vault_can('add_transactions'::text));
CREATE POLICY "vault txn read" ON public.vault_transactions AS PERMISSIVE FOR SELECT TO authenticated USING ((vault_can('view_transactions'::text) AND ((document_id IS NULL) OR vault_doc_visible(document_id))));
CREATE POLICY "vault txn update" ON public.vault_transactions AS PERMISSIVE FOR UPDATE TO authenticated USING (vault_can('edit_transactions'::text)) WITH CHECK ((vault_can('edit_transactions'::text) AND ((document_id IS NULL) OR vault_doc_visible(document_id)) AND vault_rba_doc_ok('important_papers.transactions_edit'::text, shop_id, created_by)));
CREATE POLICY er_vault_shop ON public.vault_transactions AS RESTRICTIVE FOR SELECT TO authenticated USING (er_vault_shop_ok(shop_id));
CREATE POLICY "admin delete warehouse_items" ON public.warehouse_items AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth delete wh" ON public.warehouse_items AS PERMISSIVE FOR DELETE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "auth read wh" ON public.warehouse_items AS PERMISSIVE FOR SELECT TO authenticated USING ((can_view_cost() AND selected_module_read('reports'::text, ARRAY['reports.view'::text])));
CREATE POLICY "auth update wh" ON public.warehouse_items AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "auth write wh" ON public.warehouse_items AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "cost privacy" ON public.warehouse_items AS RESTRICTIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "admin delete warehouse_ledger" ON public.warehouse_ledger AS PERMISSIVE FOR DELETE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "auth delete wh_ledger" ON public.warehouse_ledger AS PERMISSIVE FOR DELETE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "auth insert wh_ledger" ON public.warehouse_ledger AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = created_by));
CREATE POLICY "auth read wh_ledger" ON public.warehouse_ledger AS PERMISSIVE FOR SELECT TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid)) OR user_has_any_shop(( SELECT auth.uid() AS uid))));
CREATE POLICY "auth update wh_ledger" ON public.warehouse_ledger AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = created_by) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)));
CREATE POLICY "cost privacy" ON public.warehouse_ledger AS RESTRICTIVE FOR SELECT TO authenticated USING (can_view_cost());
CREATE POLICY "Admins can insert website settings" ON public.website_settings AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Admins can update website settings" ON public.website_settings AS PERMISSIVE FOR UPDATE TO authenticated USING (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role)) WITH CHECK (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));
CREATE POLICY "Public can read website settings" ON public.website_settings AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "admin manage wh expense categories" ON public.wholesale_expense_categories AS PERMISSIVE FOR ALL TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "read wh expense categories" ON public.wholesale_expense_categories AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "insert wh expenses" ON public.wholesale_expenses AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((created_by = ( SELECT auth.uid() AS uid)) AND (has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR (has_sales_delivery_role(( SELECT auth.uid() AS uid)) AND sd_can('allow_expense'::text)))));
CREATE POLICY "rba gate read wholesale_expenses" ON public.wholesale_expenses AS RESTRICTIVE FOR SELECT TO authenticated USING (rba_read_ok('wholesale.expense'::text, created_by));
CREATE POLICY "read wh expenses" ON public.wholesale_expenses AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'accountant'::app_role) OR ((created_by = ( SELECT auth.uid() AS uid)) AND ((NOT sd_is_restricted(( SELECT auth.uid() AS uid))) OR sd_can('allow_expense'::text)))));
CREATE POLICY "update wh expenses" ON public.wholesale_expenses AS PERMISSIVE FOR UPDATE TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role))) WITH CHECK ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)));
CREATE POLICY "auth delete stock checks" ON public.wholesale_stock_checks AS PERMISSIVE FOR DELETE TO authenticated USING ((((checked_by = ( SELECT auth.uid() AS uid)) OR rba_can_manage() OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)) AND selected_module_read('store-admin'::text, ARRAY['wholesale.products.edit'::text])));
CREATE POLICY "auth mark stock checks" ON public.wholesale_stock_checks AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((checked_by = ( SELECT auth.uid() AS uid)) AND selected_module_read('store-admin'::text, ARRAY['wholesale.products.edit'::text])));
CREATE POLICY "auth read stock checks" ON public.wholesale_stock_checks AS PERMISSIVE FOR SELECT TO authenticated USING (selected_module_read('store-admin'::text, ARRAY['wholesale.products.view'::text, 'wholesale.reports.view'::text]));
CREATE POLICY "auth update stock checks" ON public.wholesale_stock_checks AS PERMISSIVE FOR UPDATE TO authenticated USING ((((checked_by = ( SELECT auth.uid() AS uid)) OR rba_can_manage() OR has_role(( SELECT auth.uid() AS uid), 'manager'::app_role)) AND selected_module_read('store-admin'::text, ARRAY['wholesale.products.edit'::text]))) WITH CHECK (((checked_by = ( SELECT auth.uid() AS uid)) AND selected_module_read('store-admin'::text, ARRAY['wholesale.products.edit'::text])));
CREATE POLICY "egs read managers" ON public.zatca_egs AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR can_manage_invoice_settings(( SELECT auth.uid() AS uid))));
CREATE POLICY "ze insert" ON public.zatca_events AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((created_by = ( SELECT auth.uid() AS uid)));
CREATE POLICY "ze read" ON public.zatca_events AS PERMISSIVE FOR SELECT TO authenticated USING ((rba_can_manage() OR (EXISTS ( SELECT 1
   FROM zatca_invoices i
  WHERE (i.id = zatca_events.invoice_id)))));
CREATE POLICY "zi insert" ON public.zatca_invoices AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((created_by = ( SELECT auth.uid() AS uid)));
CREATE POLICY "zi read" ON public.zatca_invoices AS PERMISSIVE FOR SELECT TO authenticated USING ((has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) OR has_role(( SELECT auth.uid() AS uid), 'super_admin'::app_role) OR (EXISTS ( SELECT 1
   FROM shop_sales s
  WHERE (s.id = zatca_invoices.sale_id)))));
CREATE POLICY "zsp manage write" ON public.zatca_seller_profile AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_invoice_settings(( SELECT auth.uid() AS uid))) WITH CHECK (can_manage_invoice_settings(( SELECT auth.uid() AS uid)));
CREATE POLICY "zsp read" ON public.zatca_seller_profile AS PERMISSIVE FOR SELECT TO authenticated USING ((can_manage_invoice_settings(( SELECT auth.uid() AS uid)) OR (rba_controlled(( SELECT auth.uid() AS uid)) AND (rba_has(( SELECT auth.uid() AS uid), 'wholesale.invoice.print'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.invoice.share'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.sale.print'::text) OR rba_has(( SELECT auth.uid() AS uid), 'wholesale.sale.share'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.view'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.entry.view'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.verify.view'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.suppliers.view'::text) OR rba_has(( SELECT auth.uid() AS uid), 'purchase_tax.close.close'::text))) OR ((NOT rba_controlled(( SELECT auth.uid() AS uid))) AND (has_role(( SELECT auth.uid() AS uid), 'manager'::app_role) OR (EXISTS ( SELECT 1
   FROM user_page_access p
  WHERE ((p.user_id = ( SELECT auth.uid() AS uid)) AND (p.page_key = ANY (ARRAY['store-admin'::text, 'zatca'::text, 'purchase-tax'::text])))))))));

-- ===== Realtime publication =====
ALTER PUBLICATION supabase_realtime ADD TABLE public.cash_handovers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.company_transactions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.daily_closings;
ALTER PUBLICATION supabase_realtime ADD TABLE public.emp_tracking;
ALTER PUBLICATION supabase_realtime ADD TABLE public.employee_entries;
ALTER PUBLICATION supabase_realtime ADD TABLE public.employee_expenses;
ALTER PUBLICATION supabase_realtime ADD TABLE public.employees;
ALTER PUBLICATION supabase_realtime ADD TABLE public.overview_entries;
ALTER PUBLICATION supabase_realtime ADD TABLE public.parties;
ALTER PUBLICATION supabase_realtime ADD TABLE public.pos_customers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.pos_payments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.price_compare_records;
ALTER PUBLICATION supabase_realtime ADD TABLE public.pt_entries;
ALTER PUBLICATION supabase_realtime ADD TABLE public.rba_role_permissions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.rba_roles;
ALTER PUBLICATION supabase_realtime ADD TABLE public.rba_user_roles;
ALTER PUBLICATION supabase_realtime ADD TABLE public.sales_returns;
ALTER PUBLICATION supabase_realtime ADD TABLE public.shop_entries;
ALTER PUBLICATION supabase_realtime ADD TABLE public.shop_orders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.shop_products;
ALTER PUBLICATION supabase_realtime ADD TABLE public.shop_purchases;
ALTER PUBLICATION supabase_realtime ADD TABLE public.shop_sales;
ALTER PUBLICATION supabase_realtime ADD TABLE public.transactions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.vault_documents;
ALTER PUBLICATION supabase_realtime ADD TABLE public.vault_transactions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.wholesale_expenses;
