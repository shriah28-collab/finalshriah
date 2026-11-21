ALTER TABLE public.pos_payments ADD COLUMN allocated_amount numeric(18,2) NOT NULL DEFAULT 0;
CREATE TABLE public.pos_payment_allocations (
 id uuid PRIMARY KEY, payment_id uuid NOT NULL, sale_id uuid NOT NULL, customer_id uuid NOT NULL,
 amount numeric(18,2) NOT NULL CHECK(amount>0), receipt_amount numeric NOT NULL, receipt_date date NOT NULL,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), note text NOT NULL,
 reversed_at timestamptz, reversed_by uuid, reversal_note text
);
COMMENT ON TABLE public.pos_payment_allocations IS 'Immutable receipt allocation history; plain record UUIDs intentionally retain evidence after source deletion. Historical allocations are not inferred.';
GRANT SELECT ON public.pos_payment_allocations TO authenticated;
GRANT ALL ON public.pos_payment_allocations TO service_role;
ALTER TABLE public.pos_payment_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY allocation_parent_read ON public.pos_payment_allocations FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.pos_payments p WHERE p.id=payment_id) AND EXISTS(SELECT 1 FROM public.shop_sales s WHERE s.id=sale_id));
CREATE INDEX pos_alloc_payment_active ON public.pos_payment_allocations(payment_id) WHERE reversed_at IS NULL;
CREATE INDEX pos_alloc_sale_active ON public.pos_payment_allocations(sale_id) WHERE reversed_at IS NULL;
CREATE FUNCTION public.pos_allocation_authorized(_payment public.pos_payments,_sale public.shop_sales) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (CASE WHEN public.rba_controlled(auth.uid()) THEN public.rba_has(auth.uid(),'wholesale.payment.edit') AND public.rba_has(auth.uid(),'wholesale.sale.edit') AND public.rba_read_ok('wholesale.payment',_payment.created_by) AND public.rba_read_ok('wholesale.sale',_sale.created_by) ELSE public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager') END);
$$;
REVOKE ALL ON FUNCTION public.pos_allocation_authorized(public.pos_payments,public.shop_sales) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pos_allocation_authorized(public.pos_payments,public.shop_sales) TO service_role;
CREATE FUNCTION public.pos_allocation_payment_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
END $$;
CREATE TRIGGER pos_advance_payment_guard BEFORE INSERT OR UPDATE OR DELETE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.pos_allocation_payment_guard();
CREATE FUNCTION public.pos_allocation_sale_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
END $$;
CREATE TRIGGER pos_advance_sale_guard BEFORE UPDATE OR DELETE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.pos_allocation_sale_guard();
CREATE FUNCTION public.pos_allocate_advance(_payment uuid,_sale uuid,_amount numeric,_request uuid,_note text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
END $$;
CREATE FUNCTION public.pos_reverse_advance(_allocation uuid,_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.pos_allocate_advance(uuid,uuid,numeric,uuid,text),public.pos_reverse_advance(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pos_allocate_advance(uuid,uuid,numeric,uuid,text),public.pos_reverse_advance(uuid,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.pos_allocation_payment_guard(),public.pos_allocation_sale_guard() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pos_allocation_payment_guard(),public.pos_allocation_sale_guard() TO service_role;
CREATE OR REPLACE FUNCTION public.pos_customer_balance(_customer_id uuid) RETURNS TABLE(opening numeric,total_sales numeric,total_paid numeric,current_due numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH c AS (SELECT coalesce(opening_due,0) opening FROM pos_customers WHERE id=_customer_id),
 s AS (SELECT coalesce(sum(total),0) total_sales,coalesce(sum(paid_amount),0) sales_paid,coalesce(sum(due_amount),0) sales_due FROM shop_sales WHERE customer_id=_customer_id AND NOT coalesce(is_deleted,false) AND coalesce(status,'')<>'cancelled'),
 p AS (SELECT coalesce(sum(amount-allocated_amount),0) payments_in FROM pos_payments pp WHERE customer_id=_customer_id AND kind='payment_in' AND (sale_id IS NULL OR NOT EXISTS(SELECT 1 FROM shop_sales ss WHERE ss.id=pp.sale_id AND coalesce(ss.is_deleted,false))))
 SELECT c.opening,s.total_sales,s.sales_paid+p.payments_in,c.opening+s.sales_due-p.payments_in FROM c,s,p;
$$;
CREATE TRIGGER gs_wholesale_summary_allocation AFTER INSERT OR UPDATE ON public.pos_payment_allocations FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();
CREATE OR REPLACE FUNCTION public.gs_wholesale_summary_snapshot() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object(
 'customers',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY name,id),'[]'::jsonb) FROM (SELECT c.id,c.name,c.opening_due,b.current_due AS erp_current_due FROM pos_customers c CROSS JOIN LATERAL pos_customer_balance(c.id)b WHERE NOT c.is_deleted)x),
 'invoices',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY txn_date,id),'[]'::jsonb) FROM (SELECT s.id,s.invoice_number,s.customer_id,coalesce(c.name,nullif(s.customer_name,''),'Walk-in') customer_name,s.txn_date,s.subtotal,s.discount,s.tax,s.total,s.paid_amount,s.due_amount,s.payment_method,s.status,coalesce(p.full_name,'Unassigned') salesman_name FROM shop_sales s LEFT JOIN pos_customers c ON c.id=s.customer_id LEFT JOIN profiles p ON p.id=s.created_by WHERE NOT coalesce(s.is_deleted,false) AND coalesce(s.status,'')<>'cancelled')x),
 'payments',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY txn_date,id),'[]'::jsonb) FROM (SELECT pp.id,pp.customer_id,coalesce(c.name,'Unknown customer') customer_name,pp.amount,pp.allocated_amount,pp.method,pp.txn_date,pp.sale_id,pp.wh_expense_id,pp.kind FROM pos_payments pp LEFT JOIN pos_customers c ON c.id=pp.customer_id WHERE pp.kind='payment_in' AND (pp.sale_id IS NULL OR NOT EXISTS(SELECT 1 FROM shop_sales s WHERE s.id=pp.sale_id AND coalesce(s.is_deleted,false))))x));
$$;