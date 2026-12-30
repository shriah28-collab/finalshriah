-- A read-only login for App Automation. It is used only while the owner has given permission for one answer.
-- The password is never in this file: the owner sets it himself in the SQL editor.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'studio_reader') then
    create role studio_reader nologin noinherit bypassrls;
  end if;
end $$;
alter role studio_reader set default_transaction_read_only = on;
alter role studio_reader set statement_timeout = '10s';
grant usage on schema public to studio_reader;

-- Only the listed business tables, and never a column that holds a secret or an identity number.
do $$
declare t text; cols text;
begin
  foreach t in array array[
    'cash_flow_cash_in','cash_flow_day_locks','cash_flow_purchases','cash_handovers','cash_in_hand_snapshots','cash_returns',
    'cashiers','categories','company_aliases','company_opening_balances','company_opening_history','company_transactions',
    'daily_closings','employee_entries','employee_expense_categories','employee_expenses','employee_wallets','employees',
    'entry_approvals','entry_rules','entry_warning_log','inventory_layers','inventory_movements','monthly_closings',
    'monthly_snapshots','overview_categories','overview_entries','parties','payslips','pos_customer_opening_edits',
    'pos_customers','pos_opening_stock_history','pos_payment_allocations','pos_payments','pos_sale_edits',
    'price_compare_products','price_compare_records','profiles','profit_snapshots','pt_daily_ledgers','pt_day_verifications',
    'pt_entries','pt_ledger_closings','purchaser_companies','rba_permissions','rba_role_cashier_scope','rba_role_permissions',
    'rba_role_shop_scope','rba_roles','rba_user_roles','review_requests','sale_line_costs','sales_return_items',
    'sales_returns','shop_categories','shop_deliveries','shop_delivery_men','shop_entries','shop_orders','shop_products',
    'shop_purchases','shop_sales','shops','stock_count_adjustments','stock_count_items','stock_count_sessions',
    'transactions','user_page_access','user_roles','user_shop_access','warehouse_items','warehouse_ledger',
    'wholesale_expense_categories','wholesale_expenses','wholesale_stock_checks'
  ] loop
    select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
      where table_schema = 'public' and table_name = t
        and column_name !~* '(password|secret|token|private_key|api_key|pin_hash|iqama|passport|iban|bank_account|ciphertext)';
    if cols is not null then
      execute format('grant select (%s) on public.%I to studio_reader', cols, t);
    end if;
  end loop;
end $$;
