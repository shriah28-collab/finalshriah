-- Generic gate: passes when ANY listed permission prefix grants the action (for tables shared by two pages).
CREATE OR REPLACE FUNCTION public.rba_gate_any_trg()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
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
END $function$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('employee_expenses',              ARRAY['my_wallet.entry','employees.expenses']),
    ('cash_in_hand_snapshots',         ARRAY['summary.cash_snapshot']),
    ('cash_flow_cash_in',              ARRAY['finance_workflow.cash_in']),
    ('cash_flow_purchases',            ARRAY['finance_workflow.purchases']),
    ('cf_purchase_attachments',        ARRAY['finance_workflow.attachments']),
    ('cash_flow_day_locks',            ARRAY['finance_workflow.day_lock']),
    ('cash_handovers',                 ARRAY['finance_workflow.custody']),
    ('cash_returns',                   ARRAY['finance_workflow.cash_returns']),
    ('cf_closing_proofs',              ARRAY['finance_workflow.closing_proof']),
    ('daily_closings',                 ARRAY['daily_closing']),
    ('employees',                      ARRAY['employees.records']),
    ('employee_entries',               ARRAY['employees.entries']),
    ('employee_expense_categories',    ARRAY['employees.expense_categories']),
    ('salesman_expenses',              ARRAY['salesman.expenses','salesman_management.expenses']),
    ('salesman_cash_deposits',         ARRAY['salesman.cash_deposit','salesman_management.cash_deposits']),
    ('salesman_payments',              ARRAY['salesman.collections']),
    ('salesman_stock_requests',        ARRAY['salesman.stock_request','salesman_management.stock_requests']),
    ('salesman_stock_returns',         ARRAY['salesman.stock_return']),
    ('salesman_customer_assignments',  ARRAY['salesman_management.customer_assign']),
    ('salesman_stock',                 ARRAY['salesman_management.stock']),
    ('notification_templates',         ARRAY['salesman_management.templates'])
  ) AS t(tbl, prefixes) LOOP
    IF to_regclass('public.'||r.tbl) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS rba_gate_any ON public.%I', r.tbl);
      EXECUTE format('CREATE TRIGGER rba_gate_any BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg(%s)',
        r.tbl, (SELECT string_agg(quote_literal(p), ',') FROM unnest(r.prefixes) p));
    END IF;
  END LOOP;
END $$;

-- Sales Returns page and Wholesale Sale Return both control sales_returns.
DROP TRIGGER IF EXISTS rba_gate_ws_returns ON public.sales_returns;
CREATE TRIGGER rba_gate_ws_returns BEFORE INSERT OR UPDATE OR DELETE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION public.rba_gate_any_trg('wholesale.sale_return','sales_return');