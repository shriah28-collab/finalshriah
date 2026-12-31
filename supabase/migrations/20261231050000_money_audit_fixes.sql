-- Money audit fixes (HIGH / MEDIUM). Old rows are not rewritten.

-- 1. Absent days: one day's pay = salary / days of that month (was always / 30).
--    A full month still pays the same basic salary. Only slips generated or edited later use this.
CREATE OR REPLACE FUNCTION public._payslip_calc(p payslips)
 RETURNS payslips
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE d numeric := extract(day FROM (date_trunc('month', p.month::timestamp) + interval '1 month' - interval '1 day'))::numeric;
BEGIN
  p.absence_deduction := round(p.basic / d * p.absent_days, 2);
  p.net := p.basic + p.overtime_amount + p.bonus - p.absence_deduction - p.advance_deduction - p.penalty;
  RETURN p;
END $function$;

-- 2. A salary deduction is not cash coming in, so it must not create a cash-in transaction.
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
      VALUES (p.employee_id, 'received', p.advance_deduction, (timezone('Asia/Riyadh', now()))::date, 'Salary deduction ' || to_char(p.month,'Mon YYYY'), auth.uid(), 'salary_deduction')
      RETURNING id INTO eid;
    END IF;
    SELECT coalesce(sum(case when entry_type = 'given' then amount else -amount end),0) INTO bal
      FROM employee_entries WHERE employee_id = p.employee_id AND NOT is_deleted;
    UPDATE payslips SET status='paid', paid_at=now(), paid_by=auth.uid(), pay_method=coalesce(_method,'cash'), wallet_entry_id=eid, advance_due_after=bal WHERE id = p.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;

-- 3. Last month's salary deduction (written on the pay date) must not reduce this month's advance.
CREATE OR REPLACE FUNCTION public.payroll_generate(_month date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m date := date_trunc('month', _month)::date; n int := 0; e record; p public.payslips; adv numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  FOR e IN SELECT * FROM employees WHERE NOT is_deleted AND coalesce(status,'active') = 'active' AND coalesce(monthly_salary,0) > 0
           AND NOT EXISTS (SELECT 1 FROM payslips s WHERE s.employee_id = employees.id AND s.month = m) LOOP
    SELECT greatest(coalesce(sum(CASE WHEN ee.entry_type = 'given' THEN ee.amount ELSE -ee.amount END),0),0) INTO adv FROM employee_entries ee
      WHERE ee.employee_id = e.id AND NOT ee.is_deleted AND ee.entry_type IN ('given','received') AND ee.txn_date >= m AND ee.txn_date < (m + interval '1 month')
        AND NOT EXISTS (SELECT 1 FROM payslips w WHERE w.wallet_entry_id = ee.id);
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
END $$;

-- 4. Customer advances: an invoice that had a return keeps its lower due.
CREATE OR REPLACE FUNCTION public.pos_allocation_sale_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE allocated numeric; returned numeric;
BEGIN
 SELECT coalesce(sum(amount),0) INTO allocated FROM pos_payment_allocations WHERE sale_id=OLD.id AND reversed_at IS NULL;
 IF allocated>0 THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Reverse advance allocations before deleting this invoice.' USING ERRCODE='23514'; END IF;
  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id OR coalesce(NEW.is_deleted,false) OR NEW.status='cancelled' THEN RAISE EXCEPTION 'Reverse advance allocations before deleting, cancelling or moving this invoice.' USING ERRCODE='23514'; END IF;
  IF coalesce(NEW.paid_amount,0)<allocated OR coalesce(NEW.total,0)<coalesce(NEW.paid_amount,0) THEN RAISE EXCEPTION 'Invoice payment must cover its advance allocations and cannot exceed invoice total.' USING ERRCODE='23514'; END IF;
  IF NEW.total IS DISTINCT FROM OLD.total OR NEW.paid_amount IS DISTINCT FROM OLD.paid_amount THEN
   -- the part of each return that was taken off the invoice due (the rest was refunded or credited)
   SELECT coalesce(sum(greatest(0,coalesce(return_value,0)-coalesce(refund_amount,0))),0) INTO returned FROM sales_returns WHERE sale_id=OLD.id;
   NEW.due_amount:=greatest(0,NEW.total-NEW.paid_amount-returned);
  ELSE
   -- process_sales_return lowers the due before it writes the return totals: keep that value
   NEW.due_amount:=greatest(0,least(coalesce(NEW.due_amount,0),NEW.total-NEW.paid_amount));
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION pg_temp.patch(_fn regprocedure, _old text, _new text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE d text := pg_get_functiondef(_fn);
BEGIN
  IF position(_old IN d) = 0 THEN RAISE EXCEPTION 'patch: anchor not found in %', _fn; END IF;
  EXECUTE replace(d, _old, _new);
END $$;

SELECT pg_temp.patch('public.pos_allocate_advance(uuid,uuid,numeric,uuid,text)'::regprocedure,
  'due_amount=greatest(0,total-coalesce(paid_amount,0)-_amount)',
  'due_amount=greatest(0,coalesce(due_amount,0)-_amount)');
SELECT pg_temp.patch('public.pos_reverse_advance(uuid,text)'::regprocedure,
  'due_amount=greatest(0,total-paid_amount+a.amount)',
  'due_amount=coalesce(due_amount,0)+a.amount');

-- 5. A closed month also refuses NEW entries (before: only edit and delete).
CREATE OR REPLACE FUNCTION public.enforce_month_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_date DATE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.txn_date IS NOT NULL AND public.is_month_closed(NEW.txn_date) THEN
      RAISE EXCEPTION 'MONTH_CLOSED: % is inside a closed month (%). Reopen the month to make changes.',
        TG_TABLE_NAME, to_char(NEW.txn_date,'YYYY-MM');
    END IF;
    RETURN NEW;
  END IF;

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
END $function$;

DROP TRIGGER IF EXISTS trg_month_lock_company_transactions ON public.company_transactions;
CREATE TRIGGER trg_month_lock_company_transactions BEFORE INSERT OR DELETE OR UPDATE ON public.company_transactions FOR EACH ROW EXECUTE FUNCTION public.enforce_month_lock();
DROP TRIGGER IF EXISTS trg_month_lock_shop_entries ON public.shop_entries;
CREATE TRIGGER trg_month_lock_shop_entries BEFORE INSERT OR DELETE OR UPDATE ON public.shop_entries FOR EACH ROW EXECUTE FUNCTION public.enforce_month_lock();
DROP TRIGGER IF EXISTS trg_month_lock_transactions ON public.transactions;
CREATE TRIGGER trg_month_lock_transactions BEFORE INSERT OR DELETE OR UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.enforce_month_lock();
