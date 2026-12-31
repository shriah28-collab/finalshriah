-- Second round of review fixes for the 31 Dec 2026 audit. Only functions, one trigger and policies: no data rows are changed.
-- Apply after 20261231080000_mobile_review_fixes.sql. A missing anchor stops the whole migration.
CREATE OR REPLACE FUNCTION pg_temp.patch(_fn text, _old text, _new text) RETURNS void LANGUAGE plpgsql AS $p$
DECLARE d text := pg_get_functiondef(_fn::regprocedure);
BEGIN
  IF strpos(d, _old) = 0 THEN RAISE EXCEPTION 'anchor not found in %: %', _fn, _old; END IF;
  EXECUTE replace(d, _old, _new);
END $p$;

-- 1. Old-style logins that were given the Home page by hand also keep the employee figures (Home adds them up).
--    A role default is still not enough: Home shows "—" to those logins instead of a wrong total.
CREATE OR REPLACE FUNCTION public.can_read_employees()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.selected_module_read('employees', ARRAY['employees.view','reports.view','summary.view','daily_closing.view'])
      OR (NOT public.rba_controlled(auth.uid())
          AND (public.has_role(auth.uid(), 'accountant')
            OR EXISTS (SELECT 1 FROM public.user_page_access p
                        WHERE p.user_id = auth.uid() AND p.page_key IN ('summary','reports','daily-closing'))))
$function$;
REVOKE ALL ON FUNCTION public.can_read_employees() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_employees() TO authenticated, service_role;

-- 2. My Wallet: staff cannot turn a deposit into an expense (or back), and cannot change or delete a deposit
--    that an admin has already verified. Own expenses stay as they were (owner's rule).
CREATE OR REPLACE FUNCTION public.guard_own_deposit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR public.has_role(uid, 'admin') OR public.has_role(uid, 'super_admin') OR public.has_role(uid, 'manager') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.kind = 'deposit' AND OLD.status = 'verified' THEN
    RAISE EXCEPTION 'This deposit is already verified. Only an admin can change it.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'This entry cannot be moved to another employee';
    END IF;
    IF NEW.kind IS DISTINCT FROM OLD.kind THEN
      RAISE EXCEPTION 'A deposit and an expense cannot be swapped';
    END IF;
    NEW.created_at := OLD.created_at;  -- the 24-hour edit limit counts from here
    -- Nothing about the money or the verification changed (for example a delete): leave the status as it is.
    IF OLD.kind = 'deposit'
       AND (NEW.status, NEW.amount, NEW.txn_date, NEW.verified_by, NEW.verified_at)
           IS NOT DISTINCT FROM (OLD.status, OLD.amount, OLD.txn_date, OLD.verified_by, OLD.verified_at) THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.kind = 'deposit' THEN
    IF NEW.status IS DISTINCT FROM 'pending' THEN
      RAISE EXCEPTION 'A deposit must be verified by an admin';
    END IF;
    NEW.verified_by := NULL;
    NEW.verified_at := NULL;
  END IF;
  RETURN NEW;
END $function$;
REVOKE EXECUTE ON FUNCTION public.guard_own_deposit() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_own_deposit ON public.employee_expenses;
CREATE TRIGGER guard_own_deposit BEFORE INSERT OR UPDATE OR DELETE ON public.employee_expenses
  FOR EACH ROW EXECUTE FUNCTION public.guard_own_deposit();

-- 3. Monthly Closing: the closing and next month's opening balance are saved together or not at all.
--    SECURITY INVOKER: the admin-only table policies still apply.
CREATE OR REPLACE FUNCTION public.close_month(_month date, _snapshot jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  m date := date_trunc('month', _month)::date;
  v_profit numeric := (_snapshot->>'final_business_profit')::numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin only'; END IF;
  IF m IS NULL OR v_profit IS NULL THEN RAISE EXCEPTION 'Closing data is incomplete'; END IF;
  IF public.is_month_closed(m) THEN RAISE EXCEPTION 'This month is already closed'; END IF;

  INSERT INTO public.monthly_closings
    (month, status, closed_at, closed_by, reopened_at, reopened_by, bank_balance,
     total_shop_income, total_shop_expense, total_shop_profit, company_income, company_expense,
     final_business_profit, total_shop_cash_position, snapshot)
  VALUES
    (m, 'closed', now(), auth.uid(), NULL, NULL, (_snapshot->>'bank_balance')::numeric,
     (_snapshot->>'total_shop_income')::numeric, (_snapshot->>'total_shop_expense')::numeric,
     (_snapshot->>'total_shop_profit')::numeric, (_snapshot->>'company_income')::numeric,
     (_snapshot->>'company_expense')::numeric, v_profit,
     (_snapshot->>'total_shop_cash_position')::numeric, _snapshot)
  ON CONFLICT (month) DO UPDATE SET
     status = EXCLUDED.status, closed_at = EXCLUDED.closed_at, closed_by = EXCLUDED.closed_by,
     reopened_at = NULL, reopened_by = NULL, bank_balance = EXCLUDED.bank_balance,
     total_shop_income = EXCLUDED.total_shop_income, total_shop_expense = EXCLUDED.total_shop_expense,
     total_shop_profit = EXCLUDED.total_shop_profit, company_income = EXCLUDED.company_income,
     company_expense = EXCLUDED.company_expense, final_business_profit = EXCLUDED.final_business_profit,
     total_shop_cash_position = EXCLUDED.total_shop_cash_position, snapshot = EXCLUDED.snapshot;

  INSERT INTO public.company_opening_balances (month, amount, notes, created_by)
  VALUES ((m + interval '1 month')::date, v_profit, 'Auto: carried from ' || to_char(m, 'YYYY-MM'), auth.uid())
  ON CONFLICT (month) DO UPDATE SET amount = EXCLUDED.amount, notes = EXCLUDED.notes, created_by = EXCLUDED.created_by;
END $function$;
REVOKE ALL ON FUNCTION public.close_month(date, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_month(date, jsonb) TO authenticated;

-- 4. Stock Count: "Apply stock" uses the stock at the moment of counting, like End and Approve already do.
SELECT pg_temp.patch('public.reapply_stock_count(uuid)',
  '(i.physical_qty - i.frozen_qty) AS diff', '(i.physical_qty - COALESCE(i.counted_stock, i.frozen_qty)) AS diff');
SELECT pg_temp.patch('public.reapply_stock_count(uuid)',
  'i.physical_qty <> i.frozen_qty', 'i.physical_qty <> COALESCE(i.counted_stock, i.frozen_qty)');

-- 5. Stock Count: a finished (approved) count can be changed by an admin only. The app writes the counted rows
--    through its own functions, so staff need only read access to that table.
DROP POLICY IF EXISTS sc_items_all ON public.stock_count_items;
DROP POLICY IF EXISTS sc_items_select ON public.stock_count_items;
CREATE POLICY sc_items_select ON public.stock_count_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.stock_count_sessions s
                  WHERE s.id = stock_count_items.session_id AND public.can_count_stock((SELECT auth.uid()), s.shop_id)));
DROP POLICY IF EXISTS sc_items_admin ON public.stock_count_items;
CREATE POLICY sc_items_admin ON public.stock_count_items FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS sc_sessions_update ON public.stock_count_sessions;
CREATE POLICY sc_sessions_update ON public.stock_count_sessions FOR UPDATE TO authenticated
  USING (public.can_count_stock((SELECT auth.uid()), shop_id)
    AND (status <> 'approved' OR public.has_role((SELECT auth.uid()), 'admin')))
  WITH CHECK (public.can_count_stock((SELECT auth.uid()), shop_id)
    AND (status <> 'approved' OR public.has_role((SELECT auth.uid()), 'admin')));
