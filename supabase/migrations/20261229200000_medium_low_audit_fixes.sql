-- Audit (Medium/Low) fixes.

-- 1. Alert senders are only for the scheduler, not for signed-in users.
REVOKE EXECUTE ON FUNCTION public.push_alert_no_entry(), public.push_alert_closing_pending(),
  public.push_alert_daily_summary(), public.push_alert_doc_expiry() FROM PUBLIC, anon, authenticated;

-- 2. Customer balances: only for people who work with shop / wholesale customers.
CREATE OR REPLACE FUNCTION public.can_read_customer_balance()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NULL OR pg_trigger_depth() > 0
      OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager')
      OR public.rba_can_manage() OR public.user_has_any_shop(auth.uid())
      OR public.rba_has(auth.uid(),'shop.view') OR public.rba_has(auth.uid(),'wholesale.customers.view')
      OR public.rba_has(auth.uid(),'wholesale.sales.create')
$$;
REVOKE ALL ON FUNCTION public.can_read_customer_balance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_customer_balance() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.pos_customer_balance(_customer_id uuid)
RETURNS TABLE(opening numeric, total_sales numeric, total_paid numeric, current_due numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 WITH c AS (SELECT coalesce(opening_due,0) opening FROM pos_customers WHERE id=_customer_id),
 s AS (SELECT coalesce(sum(total),0) total_sales,coalesce(sum(paid_amount),0) sales_paid,coalesce(sum(due_amount),0) sales_due FROM shop_sales WHERE customer_id=_customer_id AND NOT coalesce(is_deleted,false) AND coalesce(status,'')<>'cancelled'),
 p AS (SELECT coalesce(sum(amount-allocated_amount),0) payments_in FROM pos_payments pp WHERE customer_id=_customer_id AND kind='payment_in' AND (sale_id IS NULL OR NOT EXISTS(SELECT 1 FROM shop_sales ss WHERE ss.id=pp.sale_id AND coalesce(ss.is_deleted,false))))
 SELECT c.opening,s.total_sales,s.sales_paid+p.payments_in,c.opening+s.sales_due-p.payments_in FROM c,s,p
 WHERE public.can_read_customer_balance();
$$;

CREATE OR REPLACE FUNCTION public.wh_customer_due(_customer uuid, _exclude_expense uuid DEFAULT NULL::uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN public.can_read_customer_balance() THEN
         COALESCE((SELECT opening_due FROM pos_customers WHERE id = _customer), 0)
       + COALESCE((SELECT sum(due_amount) FROM shop_sales WHERE customer_id = _customer AND NOT is_deleted AND status <> 'cancelled'), 0)
       - COALESCE((SELECT sum(amount - COALESCE(allocated_amount,0)) FROM pos_payments pp WHERE (sale_id IS NULL OR NOT EXISTS (SELECT 1 FROM shop_sales ss WHERE ss.id = pp.sale_id AND ss.is_deleted)) AND customer_id = _customer AND kind = 'payment_in'
                    AND (wh_expense_id IS NULL OR _exclude_expense IS NULL OR wh_expense_id <> _exclude_expense)), 0)
  END
$$;

CREATE OR REPLACE FUNCTION public.pt_day_counts(_shop uuid, _date date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'total', count(*),
    'verified', count(*) FILTER (WHERE status = 'verified'),
    'pending', count(*) FILTER (WHERE status = 'pending'),
    'rejected', count(*) FILTER (WHERE status = 'rejected'),
    'last_change', coalesce(max(updated_at), now())
  ) FROM public.pt_entries
  WHERE shop_id = _shop AND entry_date = _date AND NOT is_deleted
    AND (public.pt_can_shop('purchase_tax.entry.view', _shop) OR public.pt_can_shop('purchase_tax.verify.view', _shop))
$$;

-- 3. Cash handover / return: the amount cannot be changed once it left "pending".
CREATE OR REPLACE FUNCTION public.cash_move_amount_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin')
     AND (NEW.amount IS DISTINCT FROM OLD.amount OR NEW.shop_id IS DISTINCT FROM OLD.shop_id
          OR NEW.from_user IS DISTINCT FROM OLD.from_user OR NEW.to_user IS DISTINCT FROM OLD.to_user)
     AND (OLD.status::text <> 'pending' OR auth.uid() IS DISTINCT FROM OLD.created_by) THEN
    RAISE EXCEPTION 'This amount can no longer be changed';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cash_handovers_amount_guard ON public.cash_handovers;
CREATE TRIGGER cash_handovers_amount_guard BEFORE UPDATE ON public.cash_handovers FOR EACH ROW EXECUTE FUNCTION public.cash_move_amount_guard();
DROP TRIGGER IF EXISTS cash_returns_amount_guard ON public.cash_returns;
CREATE TRIGGER cash_returns_amount_guard BEFORE UPDATE ON public.cash_returns FOR EACH ROW EXECUTE FUNCTION public.cash_move_amount_guard();

-- 4. Price Compare learning tables: writing needs create/edit, not just view.
CREATE OR REPLACE FUNCTION public.pc_can_write(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.pc_can_access(_uid) AND (NOT public.rba_controlled(_uid)
    OR public.rba_has(_uid,'price_compare.create') OR public.rba_has(_uid,'price_compare.edit'))
$$;
REVOKE ALL ON FUNCTION public.pc_can_write(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pc_can_write(uuid) TO authenticated, service_role;

ALTER POLICY pcat_insert ON public.price_compare_ai_tags WITH CHECK (public.pc_can_write(auth.uid()));
ALTER POLICY pcat_update ON public.price_compare_ai_tags USING (public.pc_can_write(auth.uid())) WITH CHECK (public.pc_can_write(auth.uid()));
ALTER POLICY pcat_delete ON public.price_compare_ai_tags USING (public.pc_can_write(auth.uid()));
ALTER POLICY "pc alias insert" ON public.price_compare_name_aliases WITH CHECK (public.pc_can_write(auth.uid()));
ALTER POLICY "pc alias update" ON public.price_compare_name_aliases USING (public.pc_can_write(auth.uid())) WITH CHECK (public.pc_can_write(auth.uid()));
ALTER POLICY pcva_insert ON public.price_compare_voice_aliases WITH CHECK (public.pc_can_write(auth.uid()));
ALTER POLICY pcva_update ON public.price_compare_voice_aliases USING (public.pc_can_write(auth.uid())) WITH CHECK (public.pc_can_write(auth.uid()));
ALTER POLICY "pc corr insert" ON public.price_compare_import_corrections WITH CHECK (public.pc_can_write(auth.uid()));

-- 5. File buckets: the public picture bucket takes only pictures and PDF; private buckets get a size limit.
UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif','image/avif','image/heic','image/heif','image/bmp','application/pdf']
 WHERE id = 'shop-product-images';
UPDATE storage.buckets SET file_size_limit = 26214400 WHERE id IN ('owner-snapshots','pt-company-documents','purchase-tax-verification','shop-logos') AND file_size_limit IS NULL;
UPDATE storage.buckets SET file_size_limit = 52428800 WHERE id = 'company-vault' AND file_size_limit IS NULL;

-- 6. Scheduler tickets say what they are for.
ALTER TABLE public.push_tickets ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'push';
CREATE OR REPLACE FUNCTION public.push_consume_ticket_for(_token text, _purpose text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n int;
BEGIN
  UPDATE push_tickets SET consumed_at=now() WHERE token_hash=encode(sha256(convert_to(_token,'UTF8')),'hex')
    AND purpose=_purpose AND consumed_at IS NULL AND expires_at>now();
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN n>0;
END $$;
REVOKE ALL ON FUNCTION public.push_consume_ticket_for(text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.push_consume_ticket_for(text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.backup_dispatch()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE token text;
BEGIN
  token := gen_random_uuid()::text || gen_random_uuid()::text;
  INSERT INTO push_tickets(token_hash, expires_at, purpose) VALUES (encode(sha256(convert_to(token,'UTF8')),'hex'), now() + interval '60 seconds', 'backup');
  PERFORM net.http_post(url := 'https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/backup-run', body := jsonb_build_object('ticket', token), headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 55000);
END $$;

CREATE OR REPLACE FUNCTION public.push_dispatch()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE token text;
BEGIN
 IF EXISTS (SELECT 1 FROM push_tickets WHERE purpose='push' AND consumed_at IS NULL AND expires_at>now()) THEN RETURN; END IF;
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO push_tickets(token_hash,expires_at,purpose) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),now()+interval '30 seconds','push');
 PERFORM net.http_post(url:='https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/push-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
END $$;

-- 7. AI monthly spend summed in the database (no 1000-row cut-off).
CREATE OR REPLACE FUNCTION public.ai_spend_since(_since timestamptz)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(sum(cost_usd),0) FROM ai_usage_log WHERE created_at >= _since
$$;
REVOKE ALL ON FUNCTION public.ai_spend_since(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_spend_since(timestamptz) TO service_role;

-- 8. A password reset by an admin signs that user out everywhere.
CREATE OR REPLACE FUNCTION public.erp_revoke_sessions(_user_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  DELETE FROM auth.sessions WHERE user_id = _user_id
$$;
REVOKE ALL ON FUNCTION public.erp_revoke_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_revoke_sessions(uuid) TO service_role;

-- 9. Payroll: money the employee returned in the month comes off the advance.
CREATE OR REPLACE FUNCTION public.payroll_generate(_month date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m date := date_trunc('month', _month)::date; n int := 0; e record; p public.payslips; adv numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'Admin only'; END IF;
  FOR e IN SELECT * FROM employees WHERE NOT is_deleted AND coalesce(status,'active') = 'active' AND coalesce(monthly_salary,0) > 0
           AND NOT EXISTS (SELECT 1 FROM payslips s WHERE s.employee_id = employees.id AND s.month = m) LOOP
    SELECT greatest(coalesce(sum(CASE WHEN entry_type = 'given' THEN amount ELSE -amount END),0),0) INTO adv FROM employee_entries
      WHERE employee_id = e.id AND NOT is_deleted AND entry_type IN ('given','received') AND txn_date >= m AND txn_date < (m + interval '1 month');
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

-- 10. Remember the customer's old balance at the moment of a sale, so a reprint shows the same figure.
ALTER TABLE public.shop_sales ADD COLUMN IF NOT EXISTS prev_balance numeric;
CREATE OR REPLACE FUNCTION public.shop_sale_prev_balance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.customer_id IS DISTINCT FROM OLD.customer_id THEN NEW.prev_balance := NULL; END IF;
    RETURN NEW;
  END IF;
  IF NEW.customer_id IS NOT NULL THEN
    SELECT greatest(current_due,0) INTO NEW.prev_balance FROM public.pos_customer_balance(NEW.customer_id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS z_shop_sale_prev_balance ON public.shop_sales;
CREATE TRIGGER z_shop_sale_prev_balance BEFORE INSERT OR UPDATE OF customer_id ON public.shop_sales
  FOR EACH ROW EXECUTE FUNCTION public.shop_sale_prev_balance();
