-- (Applied live as payroll.)
-- Monthly payroll: one payslip per employee per month. Admin only. All writes go through RPCs.
CREATE TABLE IF NOT EXISTS public.payslips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  employee_name text NOT NULL,
  iqama text,
  shop_id uuid,
  shop_name text,
  month date NOT NULL CHECK (month = date_trunc('month', month)::date),
  basic numeric(12,2) NOT NULL DEFAULT 0,
  absent_days numeric(5,1) NOT NULL DEFAULT 0 CHECK (absent_days >= 0 AND absent_days <= 31),
  absence_deduction numeric(12,2) NOT NULL DEFAULT 0,
  overtime_hours numeric(6,1) NOT NULL DEFAULT 0 CHECK (overtime_hours >= 0),
  overtime_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (overtime_amount >= 0),
  bonus numeric(12,2) NOT NULL DEFAULT 0 CHECK (bonus >= 0),
  advance_deduction numeric(12,2) NOT NULL DEFAULT 0 CHECK (advance_deduction >= 0),
  penalty numeric(12,2) NOT NULL DEFAULT 0 CHECK (penalty >= 0),
  net numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  paid_at timestamptz, paid_by uuid, pay_method text,
  wallet_entry_id uuid,
  notes text,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, month)
);
ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payslips FROM anon, authenticated;
GRANT SELECT ON public.payslips TO authenticated;
CREATE POLICY payslips_admin_read ON public.payslips FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE OR REPLACE FUNCTION public._payslip_calc(p public.payslips) RETURNS public.payslips
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  p.absence_deduction := round(p.basic / 30 * p.absent_days, 2);
  p.net := p.basic + p.overtime_amount + p.bonus - p.absence_deduction - p.advance_deduction - p.penalty;
  RETURN p;
END $$;

CREATE OR REPLACE FUNCTION public.payroll_generate(_month date) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
END $$;

CREATE OR REPLACE FUNCTION public.payroll_update(_id uuid, _absent numeric, _ot_hours numeric, _ot_amount numeric, _bonus numeric, _advance numeric, _penalty numeric, _notes text) RETURNS public.payslips
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
END $$;

CREATE OR REPLACE FUNCTION public.payroll_mark_paid(_ids uuid[], _method text DEFAULT 'cash') RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.payslips; n int := 0; eid uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  FOR p IN SELECT * FROM payslips WHERE id = ANY(_ids) AND status = 'pending' FOR UPDATE LOOP
    eid := NULL;
    IF p.advance_deduction > 0 THEN
      INSERT INTO employee_entries (employee_id, entry_type, amount, txn_date, notes, created_by, kind)
      VALUES (p.employee_id, 'received', p.advance_deduction, (timezone('Asia/Riyadh', now()))::date, 'Salary deduction ' || to_char(p.month,'Mon YYYY'), auth.uid(), 'cash')
      RETURNING id INTO eid;
    END IF;
    UPDATE payslips SET status='paid', paid_at=now(), paid_by=auth.uid(), pay_method=coalesce(_method,'cash'), wallet_entry_id=eid WHERE id = p.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.payroll_undo_paid(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.payslips;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  SELECT * INTO p FROM payslips WHERE id = _id AND status = 'paid' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not paid'; END IF;
  IF p.wallet_entry_id IS NOT NULL THEN UPDATE employee_entries SET is_deleted = true, deleted_at = now(), deleted_by = auth.uid() WHERE id = p.wallet_entry_id; END IF;
  UPDATE payslips SET status='pending', paid_at=NULL, paid_by=NULL, pay_method=NULL, wallet_entry_id=NULL WHERE id = _id;
END $$;

CREATE OR REPLACE FUNCTION public.payroll_delete_month_unpaid(_month date) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  DELETE FROM payslips WHERE month = date_trunc('month', _month)::date AND status = 'pending';
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.payroll_generate(date), public.payroll_update(uuid,numeric,numeric,numeric,numeric,numeric,numeric,text), public.payroll_mark_paid(uuid[],text), public.payroll_undo_paid(uuid), public.payroll_delete_month_unpaid(date), public._payslip_calc(public.payslips) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.payroll_generate(date), public.payroll_update(uuid,numeric,numeric,numeric,numeric,numeric,numeric,text), public.payroll_mark_paid(uuid[],text), public.payroll_undo_paid(uuid), public.payroll_delete_month_unpaid(date) TO authenticated;
