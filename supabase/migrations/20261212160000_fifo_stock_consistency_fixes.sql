-- FIFO stock fixes (2026-12-12)
-- 1. Sales made before stock arrived ("shortage", cost 0) now get their real cost when the next purchase arrives.
-- 2. Editing a completed wholesale sale now changes product stock (before, only cancel/delete did).
-- 3. Reversing a sale that was edited more than once no longer returns the same stock to FIFO twice.
-- 4. A sales return no longer puts the whole sale back into stock (status change to partially_returned was treated like a cancel).
-- 5. Stock changed by hand (product edit, low-stock page, stock count, import) now moves FIFO layers too,
--    so stock value and profit use the same quantity the staff see.

CREATE OR REPLACE FUNCTION public.fifo_settle_shortages(_layer uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  l record; s record; v_take numeric; v_settled numeric := 0; v_left numeric;
BEGIN
  SELECT * INTO l FROM public.inventory_layers WHERE id = _layer FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  v_left := l.available_qty;
  FOR s IN
    SELECT ref_type, ref_id, ref_line_key, -SUM(qty) AS open_qty, MIN(created_at) AS first_at
      FROM public.inventory_movements
     WHERE product_id = l.product_id AND owner_type = l.owner_type
       AND owner_id IS NOT DISTINCT FROM l.owner_id AND shortage
     GROUP BY ref_type, ref_id, ref_line_key
    HAVING SUM(qty) < 0
     ORDER BY MIN(created_at), ref_id
  LOOP
    EXIT WHEN v_left <= 0;
    v_take := LEAST(s.open_qty, v_left);
    v_left := v_left - v_take;
    UPDATE public.inventory_layers SET available_qty = v_left WHERE id = _layer;
    -- The sale takes these units from the new layer at its real cost...
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost, running_available,
       ref_type, ref_id, ref_line_key, shortage, created_by)
    VALUES (_layer, l.product_id, l.owner_type, l.owner_id, -v_take, l.unit_cost, v_left,
            s.ref_type, s.ref_id, s.ref_line_key, false, auth.uid());
    -- ...and the open shortage for that sale line is closed.
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       ref_type, ref_id, ref_line_key, shortage, created_by)
    VALUES (NULL, l.product_id, l.owner_type, l.owner_id, v_take, 0,
            s.ref_type, s.ref_id, s.ref_line_key, true, auth.uid());

    IF s.ref_type = 'shop_sale' THEN
      UPDATE public.sale_line_costs c
         SET fifo_cost = c.fifo_cost + v_take * l.unit_cost,
             profit    = c.profit - v_take * l.unit_cost,
             layers_used = COALESCE((
               SELECT jsonb_agg(e) FROM (
                 SELECT CASE WHEN COALESCE((x->>'shortage')::boolean, false)
                             THEN jsonb_set(x, '{qty}', to_jsonb((x->>'qty')::numeric - v_take))
                             ELSE x END AS e
                   FROM jsonb_array_elements(c.layers_used) x
               ) z
               WHERE NOT (COALESCE((e->>'shortage')::boolean, false) AND (e->>'qty')::numeric <= 0)
             ), '[]'::jsonb) || jsonb_build_array(jsonb_build_object('layer_id', _layer, 'qty', v_take, 'unit_cost', l.unit_cost))
       WHERE c.sale_table = 'shop_sales' AND c.sale_id = s.ref_id AND c.line_key = s.ref_line_key;
    END IF;
    v_settled := v_settled + v_take;
  END LOOP;
  RETURN v_settled;
END $function$;

CREATE OR REPLACE FUNCTION public.fifo_add_layer(_product uuid, _owner_type text, _owner_id uuid, _qty numeric, _unit_cost numeric, _source_type text, _source_ref uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF _qty IS NULL OR _qty <= 0 THEN RETURN NULL; END IF;
  INSERT INTO public.inventory_layers
    (product_id, owner_type, owner_id, purchase_date, unit_cost,
     original_qty, available_qty, source_type, source_ref_id)
  VALUES (_product, _owner_type, _owner_id, now(), COALESCE(_unit_cost,0),
          _qty, _qty, _source_type, _source_ref)
  RETURNING id INTO v_id;

  INSERT INTO public.inventory_movements
    (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
     running_available, ref_type, ref_id, created_by)
  VALUES (v_id, _product, _owner_type, _owner_id, _qty, COALESCE(_unit_cost,0),
          _qty, _source_type, _source_ref, auth.uid());

  -- Units sold earlier without stock are paid for out of new purchases first.
  IF _source_type IN ('purchase', 'shortage_cost') THEN
    PERFORM public.fifo_settle_shortages(v_id);
  END IF;
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.fifo_reverse_ref(_ref_type text, _ref_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m record;
BEGIN
  -- Give back only what this document still holds in each layer (earlier edits were already given back).
  FOR m IN
    SELECT layer_id, product_id, owner_type, owner_id, ref_line_key, unit_cost, -SUM(qty) AS net
      FROM public.inventory_movements
     WHERE ref_id = _ref_id AND ref_type IN (_ref_type, _ref_type || '_reverse')
       AND layer_id IS NOT NULL AND NOT shortage
     GROUP BY layer_id, product_id, owner_type, owner_id, ref_line_key, unit_cost
    HAVING SUM(qty) < 0
  LOOP
    UPDATE public.inventory_layers
       SET available_qty = available_qty + m.net
     WHERE id = m.layer_id;
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       ref_type, ref_id, ref_line_key, created_by)
    VALUES (m.layer_id, m.product_id, m.owner_type, m.owner_id,
            m.net, m.unit_cost, _ref_type || '_reverse', _ref_id, m.ref_line_key, auth.uid());
  END LOOP;

  -- Cancel any shortage this document still has open.
  FOR m IN
    SELECT product_id, owner_type, owner_id, ref_line_key, -SUM(qty) AS open_qty
      FROM public.inventory_movements
     WHERE ref_id = _ref_id AND ref_type IN (_ref_type, _ref_type || '_reverse') AND shortage
     GROUP BY product_id, owner_type, owner_id, ref_line_key
    HAVING SUM(qty) < 0
  LOOP
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       ref_type, ref_id, ref_line_key, shortage, created_by)
    VALUES (NULL, m.product_id, m.owner_type, m.owner_id, m.open_qty, 0,
            _ref_type || '_reverse', _ref_id, m.ref_line_key, true, auth.uid());
  END LOOP;

  -- Zero out layers created by this ref (purchase, transfer_in, etc.)
  UPDATE public.inventory_layers
     SET available_qty = 0
   WHERE source_ref_id = _ref_id
     AND source_type <> 'opening';

  -- Purge invoice snapshots
  DELETE FROM public.sale_line_costs WHERE sale_id = _ref_id;
END $function$;

CREATE OR REPLACE FUNCTION public.apply_shop_sale_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item jsonb; pid uuid; q numeric;
  -- Same rule as FIFO: a sale holds stock unless it is cancelled or deleted (returns are handled by process_sales_return).
  old_active boolean := (TG_OP <> 'INSERT' AND COALESCE(OLD.status,'') <> 'cancelled' AND COALESCE(OLD.is_deleted,false) = false);
  new_active boolean := (TG_OP <> 'DELETE' AND COALESCE(NEW.status,'') <> 'cancelled' AND COALESCE(NEW.is_deleted,false) = false);
  items_changed boolean := (TG_OP = 'UPDATE' AND OLD.items::text <> NEW.items::text);
BEGIN
  -- Put back the old items (sale cancelled, deleted, or its items edited).
  IF old_active AND (TG_OP = 'DELETE' OR NOT new_active OR items_changed) THEN
    FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
      pid := NULLIF(item->>'product_id','')::uuid;
      q := COALESCE((item->>'qty')::numeric, 0);
      IF pid IS NOT NULL AND q > 0 THEN
        UPDATE public.shop_products SET stock = COALESCE(stock,0) + q WHERE id = pid;
      END IF;
    END LOOP;
  END IF;
  -- Take out the current items (new sale, restored sale, or edited items).
  IF new_active AND (TG_OP = 'INSERT' OR NOT old_active OR items_changed) THEN
    FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      pid := NULLIF(item->>'product_id','')::uuid;
      q := COALESCE((item->>'qty')::numeric, 0);
      IF pid IS NOT NULL AND q > 0 THEN
        UPDATE public.shop_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
      END IF;
    END LOOP;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$;

-- Make FIFO layers match the product's stock. Used when stock is changed by hand and for the one-time repair.
CREATE OR REPLACE FUNCTION public.fifo_reconcile_product(_product uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_stock numeric; v_cost numeric; v_open numeric; v_layered numeric; v_has boolean; v_delta numeric;
BEGIN
  SELECT COALESCE(stock,0), COALESCE(purchase_price,0) INTO v_stock, v_cost
    FROM public.shop_products WHERE id = _product FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COUNT(*) > 0 INTO v_has FROM public.inventory_layers
   WHERE product_id = _product AND owner_type = 'shop' AND owner_id IS NULL;
  IF NOT v_has THEN RETURN jsonb_build_object('skipped', 'no layers yet'); END IF;

  -- Sales still waiting for stock get today's purchase price as their cost.
  SELECT COALESCE(-SUM(qty),0) INTO v_open FROM public.inventory_movements
   WHERE product_id = _product AND owner_type = 'shop' AND owner_id IS NULL AND shortage;
  IF v_open > 0 THEN
    PERFORM public.fifo_add_layer(_product, 'shop', NULL, v_open, v_cost, 'shortage_cost', NULL);
  END IF;

  SELECT COALESCE(SUM(available_qty),0) INTO v_layered FROM public.inventory_layers
   WHERE product_id = _product AND owner_type = 'shop' AND owner_id IS NULL;
  v_delta := v_stock - v_layered;
  IF v_delta > 0 THEN
    PERFORM public.fifo_add_layer(_product, 'shop', NULL, v_delta, v_cost, 'stock_adjust', NULL);
  ELSIF v_delta < 0 THEN
    PERFORM public.fifo_consume(_product, 'shop', NULL, LEAST(-v_delta, v_layered), 'stock_adjust', NULL, NULL, true);
  END IF;
  RETURN jsonb_build_object('stock', v_stock, 'layers_before', v_layered, 'adjusted', v_delta, 'shortage_costed', v_open);
END $function$;

CREATE OR REPLACE FUNCTION public.fifo_sync_product_stock_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Sales, purchases and returns move FIFO themselves (they reach here from inside another trigger).
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  PERFORM public.fifo_reconcile_product(NEW.id);
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS fifo_sync_product_stock ON public.shop_products;
CREATE TRIGGER fifo_sync_product_stock AFTER UPDATE OF stock ON public.shop_products
  FOR EACH ROW WHEN (OLD.stock IS DISTINCT FROM NEW.stock)
  EXECUTE FUNCTION public.fifo_sync_product_stock_trg();

REVOKE EXECUTE ON FUNCTION public.fifo_settle_shortages(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fifo_reconcile_product(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fifo_sync_product_stock_trg() FROM PUBLIC, anon, authenticated;
