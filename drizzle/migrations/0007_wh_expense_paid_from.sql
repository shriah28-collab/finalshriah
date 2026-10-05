ALTER TABLE public.wholesale_expenses
  ADD COLUMN IF NOT EXISTS paid_from text NOT NULL DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.pos_customers(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS bank_account text;
UPDATE public.wholesale_expenses SET paid_from = CASE WHEN payment_method = 'bank' THEN 'bank' ELSE 'cash' END;
ALTER TABLE public.wholesale_expenses ADD CONSTRAINT wholesale_expenses_paid_from_check
  CHECK (paid_from IN ('cash','bank','customer'));

ALTER TABLE public.pos_payments ADD COLUMN IF NOT EXISTS wh_expense_id uuid REFERENCES public.wholesale_expenses(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS pos_payments_wh_expense_uidx ON public.pos_payments(wh_expense_id) WHERE wh_expense_id IS NOT NULL;

-- Current outstanding due of a Wholesale customer (same formula as the app), optionally ignoring one expense's adjustment.
CREATE OR REPLACE FUNCTION public.wh_customer_due(_customer uuid, _exclude_expense uuid DEFAULT NULL)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT opening_due FROM pos_customers WHERE id = _customer), 0)
       + COALESCE((SELECT sum(due_amount) FROM shop_sales WHERE customer_id = _customer AND NOT is_deleted AND status <> 'cancelled'), 0)
       - COALESCE((SELECT sum(amount) FROM pos_payments WHERE customer_id = _customer AND kind = 'payment_in'
                    AND (wh_expense_id IS NULL OR _exclude_expense IS NULL OR wh_expense_id <> _exclude_expense)), 0)
$$;
GRANT EXECUTE ON FUNCTION public.wh_customer_due(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.wh_expense_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d numeric;
BEGIN
  IF public.sd_is_restricted(auth.uid()) AND NOT public.sd_can('allow_expense') THEN
    RAISE EXCEPTION 'Permission denied: you are not allowed to create expenses';
  END IF;
  IF TG_OP = 'INSERT' AND public.sd_is_restricted(auth.uid())
     AND NEW.expense_date < CURRENT_DATE AND NOT public.sd_can('allow_backdated') THEN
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
END $$;

CREATE OR REPLACE FUNCTION public.sync_wh_expense_to_transactions()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
END $$;

CREATE OR REPLACE FUNCTION public.log_wh_expense()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
END $$;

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
    IF NEW.txn_date < CURRENT_DATE AND NOT public.sd_can('allow_backdated') THEN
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
END $function$;