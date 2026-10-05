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
END $function$;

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
$function$;