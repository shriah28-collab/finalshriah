ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS sales_delivery_permissions jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.sd_perm(_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT sales_delivery_permissions -> _key FROM public.app_settings ORDER BY id LIMIT 1),
    ('{"allow_price_change":false,"max_discount_pct":0,"allow_negative_stock":false,"allow_credit_sale":false,
       "allow_customer_create":true,"allow_customer_edit":false,"allow_invoice_edit":false,"allow_invoice_delete":false,
       "allow_backdated":false,"allow_sales_return":false,"allow_return_without_invoice":false,"allow_free_products":false,
       "view_purchase_rate":false,"view_other_sales":false,"allow_expense":false,"allow_due_collection":true}'::jsonb) -> _key)
$$;

CREATE OR REPLACE FUNCTION public.sd_can(_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((public.sd_perm(_key))::text = 'true', false)
$$;

CREATE OR REPLACE FUNCTION public.sd_is_restricted(_u uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _u IS NOT NULL AND public.has_sales_delivery_role(_u)
    AND NOT public.has_role(_u,'admin') AND NOT public.has_role(_u,'super_admin') AND NOT public.has_role(_u,'manager')
$$;

CREATE OR REPLACE FUNCTION public.sd_enforce_permissions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _u uuid := auth.uid();
  _it jsonb; _pid uuid; _price numeric; _list numeric; _stock numeric; _qty numeric; _ld numeric;
  _max numeric; _sub numeric;
BEGIN
  IF NOT public.sd_is_restricted(_u) THEN RETURN COALESCE(NEW, OLD); END IF;

  IF TG_TABLE_NAME = 'shop_sales' THEN
    IF TG_OP = 'UPDATE' THEN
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
    _sub := COALESCE(NEW.subtotal, 0);
    IF COALESCE(NEW.discount,0) > 0 AND (_sub <= 0 OR NEW.discount / _sub * 100 > _max + 0.0001) THEN
      RAISE EXCEPTION 'Discount exceeds the maximum allowed (% %%)', _max;
    END IF;
    FOR _it IN SELECT * FROM jsonb_array_elements(COALESCE(NEW.items,'[]'::jsonb)) LOOP
      _price := COALESCE((_it->>'price')::numeric, 0);
      _qty := COALESCE((_it->>'qty')::numeric, 0);
      _ld := COALESCE((_it->>'discount')::numeric, 0);
      IF _price <= 0 AND NOT public.sd_can('allow_free_products') THEN
        RAISE EXCEPTION 'Permission denied: free products are not allowed (%)', _it->>'name';
      END IF;
      BEGIN _pid := NULLIF(_it->>'product_id','')::uuid; EXCEPTION WHEN others THEN _pid := NULL; END;
      IF _pid IS NOT NULL THEN
        SELECT price, stock INTO _list, _stock FROM public.shop_products WHERE id = _pid;
        IF _list IS NOT NULL AND _price > 0 AND abs(_price - _list) > 0.009 AND NOT public.sd_can('allow_price_change') THEN
          IF _price < _list AND _list > 0 AND (_list - _price) / _list * 100 <= _max + 0.0001 AND _max > 0 THEN
            NULL; -- within allowed discount
          ELSE
            RAISE EXCEPTION 'Permission denied: sale price change is not allowed (%)', _it->>'name';
          END IF;
        END IF;
        IF _ld > 0 AND (_price * _qty <= 0 OR _ld / (_price * _qty) * 100 > _max + 0.0001) THEN
          RAISE EXCEPTION 'Item discount exceeds the maximum allowed (% %%) for %', _max, _it->>'name';
        END IF;
        IF TG_OP = 'INSERT' AND _stock IS NOT NULL AND _qty > _stock AND NOT public.sd_can('allow_negative_stock') THEN
          RAISE EXCEPTION 'Not enough stock for % (available %)', _it->>'name', _stock;
        END IF;
      END IF;
    END LOOP;
  ELSIF TG_TABLE_NAME = 'pos_customers' THEN
    IF TG_OP = 'INSERT' AND NOT public.sd_can('allow_customer_create') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to create customers'; END IF;
    IF TG_OP = 'UPDATE' AND NOT public.sd_can('allow_customer_edit') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to edit customers'; END IF;
  ELSIF TG_TABLE_NAME = 'pos_payments' THEN
    IF TG_OP = 'INSERT' AND NEW.sale_id IS NULL AND NOT public.sd_can('allow_due_collection') THEN
      RAISE EXCEPTION 'Permission denied: you are not allowed to collect dues';
    END IF;
  ELSIF TG_TABLE_NAME = 'employee_expenses' THEN
    IF TG_OP IN ('INSERT','UPDATE') AND NOT public.sd_can('allow_expense') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to add expenses'; END IF;
  ELSIF TG_TABLE_NAME = 'sales_returns' THEN
    IF NOT public.sd_can('allow_sales_return') THEN RAISE EXCEPTION 'Permission denied: sales returns are not allowed'; END IF;
    IF NEW.sale_id IS NULL AND NOT public.sd_can('allow_return_without_invoice') THEN RAISE EXCEPTION 'Permission denied: returns without an invoice are not allowed'; END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

DROP TRIGGER IF EXISTS trg_sd_perm_shop_sales ON public.shop_sales;
CREATE TRIGGER trg_sd_perm_shop_sales BEFORE INSERT OR UPDATE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();
DROP TRIGGER IF EXISTS trg_sd_perm_pos_customers ON public.pos_customers;
CREATE TRIGGER trg_sd_perm_pos_customers BEFORE INSERT OR UPDATE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();
DROP TRIGGER IF EXISTS trg_sd_perm_pos_payments ON public.pos_payments;
CREATE TRIGGER trg_sd_perm_pos_payments BEFORE INSERT ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();
DROP TRIGGER IF EXISTS trg_sd_perm_employee_expenses ON public.employee_expenses;
CREATE TRIGGER trg_sd_perm_employee_expenses BEFORE INSERT OR UPDATE ON public.employee_expenses FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();
DROP TRIGGER IF EXISTS trg_sd_perm_sales_returns ON public.sales_returns;
CREATE TRIGGER trg_sd_perm_sales_returns BEFORE INSERT ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION public.sd_enforce_permissions();

DROP POLICY IF EXISTS "sd restrict other sales" ON public.shop_sales;
CREATE POLICY "sd restrict other sales" ON public.shop_sales AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT public.sd_is_restricted(auth.uid()) OR created_by = auth.uid() OR public.sd_can('view_other_sales'));

CREATE OR REPLACE FUNCTION public.sd_log_settings_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.sales_delivery_permissions IS DISTINCT FROM OLD.sales_delivery_permissions THEN
    INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by, changed_at)
    VALUES ('sales_delivery_permissions', '00000000-0000-0000-0000-000000000001', 'update',
      jsonb_build_object('old', OLD.sales_delivery_permissions, 'new', NEW.sales_delivery_permissions), auth.uid(), now());
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sd_log_settings ON public.app_settings;
CREATE TRIGGER trg_sd_log_settings AFTER UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.sd_log_settings_change();