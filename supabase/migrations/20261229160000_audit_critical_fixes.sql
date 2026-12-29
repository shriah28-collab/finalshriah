-- Fixes for the 29 Dec 2026 audit (CRIT-02/03/04/06/07/08). Only logic bugs; no data rows are changed.
-- Functions are patched in place; a missing anchor stops the whole migration.
create or replace function pg_temp.patch(fn text, old text, new text) returns void language plpgsql as $p$
declare d text := pg_get_functiondef(fn::regprocedure);
begin
  if strpos(d, old) = 0 then raise exception 'anchor not found in %: %', fn, old; end if;
  execute replace(d, old, new);
end $p$;

-- CRIT-03: internal FIFO helpers had no permission check and could be called from the API.
revoke execute on function public.fifo_add_layer(uuid,text,uuid,numeric,numeric,text,uuid),
  public.fifo_restore_return(text,uuid,uuid,text,numeric,text,uuid), public.fifo_reverse_ref(text,uuid),
  public.fifo_consume(uuid,text,uuid,numeric,text,uuid,text,boolean) from public, anon, authenticated;

-- CRIT-04: ending a count is admin only (same as approve) and marks the stock as applied, so it cannot be applied twice.
select pg_temp.patch('public.end_stock_count_session(uuid)', $o$RAISE EXCEPTION 'Not authenticated'; END IF;$o$,
  $n$RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(v_uid, 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;$n$);
select pg_temp.patch('public.end_stock_count_session(uuid)', $o$approved_at = now(),$o$,
  $n$approved_at = now(), stock_applied = true, stock_applied_at = now(), stock_applied_by = v_uid,$n$);

-- CRIT-06: no return on a cancelled sale, discount is shared over the lines, a repeated line cannot return twice.
select pg_temp.patch('public.process_sales_return(uuid,jsonb,text,text,text)', $o$v_credit_amt numeric := 0;$o$,
  $n$v_credit_amt numeric := 0;
  v_ratio numeric := 1;$n$);
select pg_temp.patch('public.process_sales_return(uuid,jsonb,text,text,text)', $o$RAISE EXCEPTION 'Sale is deleted'; END IF;$o$,
  $n$RAISE EXCEPTION 'Sale is deleted'; END IF;
  IF v_sale.status = 'cancelled' THEN RAISE EXCEPTION 'Sale is cancelled'; END IF;
  IF COALESCE(v_sale.discount, 0) > 0 AND COALESCE(v_sale.subtotal, 0) > 0 THEN
    v_ratio := GREATEST(0, v_sale.subtotal - v_sale.discount) / v_sale.subtotal;
  END IF;$n$);
select pg_temp.patch('public.process_sales_return(uuid,jsonb,text,text,text)', $o$INSERT INTO public.sales_return_items$o$,
  $n$IF v_ratio < 1 THEN v_line_value := round(v_line_value * v_ratio, 2); END IF;
    v_returned_map := jsonb_set(v_returned_map, ARRAY[v_key], to_jsonb(v_already + v_reqqty));

    INSERT INTO public.sales_return_items$n$);
drop function if exists public.process_sales_return(uuid,jsonb,text,text);

-- CRIT-07: two sales at the same moment must not both create the opening layer; free units earn nothing.
select pg_temp.patch('public.fifo_consume(uuid,text,uuid,numeric,text,uuid,text,boolean)',
  $o$FROM public.shop_products WHERE id = _product;$o$, $n$FROM public.shop_products WHERE id = _product FOR UPDATE;$n$);
select pg_temp.patch('public.fifo_shop_sales_trg()', $o$price * q - cost,$o$,
  $n$price * (q - COALESCE((item->>'free_qty')::numeric, 0)) - cost,$n$);

-- CRIT-07: cancelling/deleting a sale must not add already-returned units to stock a second time.
select pg_temp.patch('public.apply_shop_sale_stock()', $o$RETURN COALESCE(NEW, OLD);$o$,
  $n$IF TG_OP <> 'INSERT' AND old_active IS DISTINCT FROM new_active THEN
    DECLARE r record;
    BEGIN
      FOR r IN
        SELECT i.product_id, SUM(i.qty) AS qty
          FROM public.sales_return_items i JOIN public.sales_returns s ON s.id = i.return_id
         WHERE s.sale_id = OLD.id AND i.product_id IS NOT NULL
         GROUP BY i.product_id
      LOOP
        UPDATE public.shop_products
           SET stock = COALESCE(stock,0) + CASE WHEN old_active THEN -r.qty ELSE r.qty END
         WHERE id = r.product_id;
        PERFORM public.fifo_reconcile_product(r.product_id);
      END LOOP;
    END;
  END IF;
  RETURN COALESCE(NEW, OLD);$n$);

-- CRIT-07: editing or removing a partly sold purchase left FIFO layers out of step with stock.
select pg_temp.patch('public.apply_shop_purchase_stock()', $o$RETURN COALESCE(NEW, OLD);$o$,
  $n$IF TG_OP <> 'INSERT' THEN
    DECLARE r record; v_items jsonb := OLD.items;
    BEGIN
      IF TG_OP = 'UPDATE' THEN
        IF OLD.items::text = NEW.items::text AND OLD.status IS NOT DISTINCT FROM NEW.status
           AND OLD.is_deleted IS NOT DISTINCT FROM NEW.is_deleted THEN RETURN NEW; END IF;
        v_items := OLD.items || NEW.items;
      END IF;
      FOR r IN SELECT DISTINCT NULLIF(x->>'product_id','')::uuid AS id FROM jsonb_array_elements(v_items) x LOOP
        IF r.id IS NOT NULL THEN PERFORM public.fifo_reconcile_product(r.id); END IF;
      END LOOP;
    END;
  END IF;
  RETURN COALESCE(NEW, OLD);$n$);

-- CRIT-08: allocated payments already lowered the invoice due (same rule as pos_customer_balance).
select pg_temp.patch('public.wh_customer_due(uuid,uuid)', $o$sum(amount) FROM pos_payments WHERE$o$,
  $n$sum(amount - COALESCE(allocated_amount,0)) FROM pos_payments pp WHERE (sale_id IS NULL OR NOT EXISTS (SELECT 1 FROM shop_sales ss WHERE ss.id = pp.sale_id AND ss.is_deleted)) AND$n$);

-- CRIT-02: a public order line may not be cheaper than the product (or than the price the order already has).
create or replace function public.public_order_prices_ok(_items jsonb, _old_items jsonb default null)
 returns boolean language plpgsql stable security definer set search_path to 'public' as $f$
declare item jsonb; pid uuid; v_now numeric; v_old numeric;
begin
  for item in select * from jsonb_array_elements(_items) loop
    pid := coalesce(item->>'id', item->>'product_id')::uuid;
    select price into v_now from public.shop_products where id = pid;
    select min((o->>'price')::numeric) into v_old
      from jsonb_array_elements(coalesce(_old_items, '[]'::jsonb)) o
     where coalesce(o->>'id', o->>'product_id') = pid::text;
    if (item->>'price')::numeric < least(v_now, v_old) - 0.005 then return false; end if;
  end loop;
  return true;
exception when others then
  return false;
end $f$;
revoke execute on function public.public_order_prices_ok(jsonb,jsonb) from public;
grant execute on function public.public_order_prices_ok(jsonb,jsonb) to anon, authenticated;

alter policy "shop_orders public insert" on public.shop_orders with check (
  public.is_valid_public_shop_order(customer_name, customer_mobile, customer_address, items, total, status, notes, admin_notes, is_deleted)
  and public.public_order_prices_ok(items));

select pg_temp.patch('public.create_public_shop_order(text,text,text,text,jsonb,numeric)', $o$INSERT INTO public.shop_orders ($o$,
  $n$IF NOT public.public_order_prices_ok(_items) THEN
    RAISE EXCEPTION 'Prices have changed. Please refresh the page and try again.';
  END IF;

  INSERT INTO public.shop_orders ($n$);

-- CRIT-02: customer edit checks the price and can become a backorder.
select pg_temp.patch('public.update_public_shop_order(uuid,text,jsonb,numeric,text)', $o$UPDATE public.shop_orders$o$,
  $n$IF NOT public.public_order_prices_ok(_items, (SELECT o.items FROM public.shop_orders o WHERE o.id = _order_id)) THEN
    RAISE EXCEPTION 'Prices have changed. Please refresh the page and try again.';
  END IF;

  UPDATE public.shop_orders$n$);
select pg_temp.patch('public.update_public_shop_order(uuid,text,jsonb,numeric,text)', $o$'pending'::public.shop_order_status,
    _notes,$o$, $n$CASE WHEN public.is_public_shop_order_backorder(_items) THEN 'backorder' ELSE 'pending' END::public.shop_order_status,
    _notes,$n$);
select pg_temp.patch('public.update_public_shop_order(uuid,text,jsonb,numeric,text)', $o$SET items = _items,$o$,
  $n$SET items = _items,
        status = CASE WHEN public.is_public_shop_order_backorder(_items) THEN 'backorder' ELSE 'pending' END::public.shop_order_status,$n$);
