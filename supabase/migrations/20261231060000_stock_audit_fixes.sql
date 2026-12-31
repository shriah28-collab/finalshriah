-- Stock audit fixes (HIGH / MEDIUM). Only functions, one new column and one trigger: no stock or cost rows are rewritten here.
-- Functions are patched in place where possible; a missing anchor stops the whole migration.
-- Rule kept everywhere below: product stock = units in FIFO layers - units sold without stock (open shortage).
CREATE OR REPLACE FUNCTION pg_temp.patch(_fn text, _old text, _new text) RETURNS void LANGUAGE plpgsql AS $p$
DECLARE d text := pg_get_functiondef(_fn::regprocedure);
BEGIN
  IF strpos(d, _old) = 0 THEN RAISE EXCEPTION 'anchor not found in %: %', _fn, _old; END IF;
  EXECUTE replace(d, _old, _new);
END $p$;

-- ===== 1. FIFO =====

-- 1a. The same product on two lines of one sale: stock is lowered only after FIFO has run, so the second
--     line looked like "stock without a layer" and created extra units.
SELECT pg_temp.patch('public.fifo_consume(uuid,text,uuid,numeric,text,uuid,text,boolean)',
  'IF v_stock - v_layered > 0 THEN',
  'IF v_stock - v_layered > 0 AND NOT EXISTS (SELECT 1 FROM public.inventory_movements x WHERE x.ref_id = _ref_id AND x.product_id = _product) THEN');

-- 1b. Stock added by hand also pays for units sold earlier without stock.
SELECT pg_temp.patch('public.fifo_add_layer(uuid,text,uuid,numeric,numeric,text,uuid)',
  $o$IN ('purchase', 'shortage_cost')$o$, $n$IN ('purchase', 'shortage_cost', 'stock_adjust')$n$);

-- 1c. Negative stock: only the changed units are moved; what is still short stays open for the next purchase.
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

  SELECT COUNT(*) > 0, COALESCE(SUM(available_qty),0) INTO v_has, v_layered FROM public.inventory_layers
   WHERE product_id = _product AND owner_type = 'shop' AND owner_id IS NULL;
  SELECT COALESCE(-SUM(qty),0) INTO v_open FROM public.inventory_movements
   WHERE product_id = _product AND owner_type = 'shop' AND owner_id IS NULL AND shortage;

  -- Plain stock that FIFO has not touched yet gets its first layer at the first sale or purchase.
  IF NOT v_has AND v_open = 0 AND v_stock >= 0 THEN RETURN jsonb_build_object('skipped', 'no layers yet'); END IF;

  v_delta := v_stock - (v_layered - v_open);
  IF v_delta > 0 THEN
    PERFORM public.fifo_add_layer(_product, 'shop', NULL, v_delta, v_cost, 'stock_adjust', NULL);
  ELSIF v_delta < 0 THEN
    PERFORM public.fifo_consume(_product, 'shop', NULL, -v_delta, 'stock_adjust', NULL, NULL, true);
  END IF;
  RETURN jsonb_build_object('stock', v_stock, 'layers_before', v_layered, 'adjusted', v_delta, 'shortage_open', v_open);
END $function$;

-- 1d. Returning units that were sold without stock closes that shortage, so their cost is not charged to the sale later.
CREATE OR REPLACE FUNCTION public.fifo_restore_return(_sale_table text, _sale_id uuid, _product_id uuid, _name text, _qty numeric, _ref_type text, _ref_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  snap        record;
  layer_ent   jsonb;
  new_layers  jsonb;
  v_remaining numeric := _qty;
  v_take      numeric;
  v_layer_id  uuid;
  v_layer_qty numeric;
  v_layer_cost numeric;
  v_before     numeric;
  v_cost       numeric;
BEGIN
  FOR snap IN
    SELECT * FROM public.sale_line_costs
    WHERE sale_table = _sale_table
      AND sale_id = _sale_id
      AND (
        (_product_id IS NOT NULL AND product_id = _product_id)
        OR (_product_id IS NULL AND product_id IS NULL)
      )
    ORDER BY line_key
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    new_layers := '[]'::jsonb;
    v_before := v_remaining;
    FOR layer_ent IN SELECT * FROM jsonb_array_elements(snap.layers_used) LOOP
      IF v_remaining <= 0 THEN
        new_layers := new_layers || layer_ent;
        CONTINUE;
      END IF;
      v_layer_id   := NULLIF(layer_ent->>'layer_id','')::uuid;
      v_layer_qty  := COALESCE((layer_ent->>'qty')::numeric, 0);
      v_layer_cost := COALESCE((layer_ent->>'unit_cost')::numeric, 0);
      v_take       := LEAST(v_layer_qty, v_remaining);

      IF v_layer_id IS NOT NULL AND v_take > 0 THEN
        UPDATE public.inventory_layers
           SET available_qty = available_qty + v_take
         WHERE id = v_layer_id;
        INSERT INTO public.inventory_movements
          (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
           ref_type, ref_id, created_by)
        SELECT v_layer_id, il.product_id, il.owner_type, il.owner_id,
               v_take, v_layer_cost, _ref_type, _ref_id, auth.uid()
        FROM public.inventory_layers il WHERE il.id = v_layer_id;
      ELSIF v_take > 0 AND _sale_table = 'shop_sales' AND snap.product_id IS NOT NULL THEN
        -- Never close more than this line still has open; any rest is matched by fifo_reconcile_product.
        INSERT INTO public.inventory_movements
          (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
           ref_type, ref_id, ref_line_key, shortage, created_by)
        SELECT NULL::uuid, snap.product_id, 'shop', NULL::uuid, LEAST(v_take, -SUM(x.qty)), 0,
               'shop_sale', _sale_id, snap.line_key, true, auth.uid()
          FROM public.inventory_movements x
         WHERE x.ref_id = _sale_id AND x.ref_type IN ('shop_sale', 'shop_sale_reverse')
           AND x.product_id = snap.product_id AND x.ref_line_key = snap.line_key AND x.shortage
        HAVING SUM(x.qty) < 0;
      END IF;

      IF v_layer_qty - v_take > 0 THEN
        -- keep the other fields: the "shortage" mark is needed when a later purchase pays for it
        new_layers := new_layers || (layer_ent || jsonb_build_object('qty', v_layer_qty - v_take));
      END IF;
      v_remaining := v_remaining - v_take;
    END LOOP;

    v_cost := COALESCE((SELECT SUM((e->>'qty')::numeric * (e->>'unit_cost')::numeric)
                          FROM jsonb_array_elements(new_layers) e), 0);
    UPDATE public.sale_line_costs
       SET layers_used = new_layers,
           fifo_cost = v_cost,
           qty = greatest(snap.qty - (v_before - v_remaining), 0),
           profit = snap.profit - (v_before - v_remaining) * snap.selling_price + (snap.fifo_cost - v_cost)
     WHERE id = snap.id;
  END LOOP;
END $function$;

-- 1e. A purchase that is edited or deleted empties its layer: write that as a movement too, so past stock can be worked out.
SELECT pg_temp.patch('public.fifo_reverse_ref(text,uuid)',
  '-- Zero out layers created by this ref (purchase, transfer_in, etc.)',
  $n$INSERT INTO public.inventory_movements
    (layer_id, product_id, owner_type, owner_id, qty, unit_cost, running_available, ref_type, ref_id, created_by)
  SELECT id, product_id, owner_type, owner_id, -available_qty, unit_cost, 0, 'layer_void', _ref_id, auth.uid()
    FROM public.inventory_layers
   WHERE source_ref_id = _ref_id AND source_type <> 'opening' AND available_qty <> 0;

  -- Zero out layers created by this ref (purchase, transfer_in, etc.)$n$);

-- 1f. Editing a sale that already had a return: the returned units are not charged to the sale again.
SELECT pg_temp.patch('public.fifo_shop_sales_trg()',
  $o$PERFORM public.fifo_reverse_ref('shop_sale', OLD.id);$o$,
  $n$PERFORM public.fifo_reverse_ref('shop_sale', OLD.id);
    -- The whole sale was just given back, so take out what its returns had already given back.
    DECLARE r record;
    BEGIN
      FOR r IN
        SELECT m.layer_id, m.product_id, m.owner_type, m.owner_id, m.unit_cost, m.ref_id, SUM(m.qty) AS net
          FROM public.inventory_movements m JOIN public.sales_returns s ON s.id = m.ref_id
         WHERE s.sale_id = OLD.id AND m.ref_type = 'sale_return' AND m.layer_id IS NOT NULL
         GROUP BY m.layer_id, m.product_id, m.owner_type, m.owner_id, m.unit_cost, m.ref_id
        HAVING SUM(m.qty) > 0
      LOOP
        UPDATE public.inventory_layers SET available_qty = available_qty - r.net WHERE id = r.layer_id;
        INSERT INTO public.inventory_movements
          (layer_id, product_id, owner_type, owner_id, qty, unit_cost, ref_type, ref_id, created_by)
        VALUES (r.layer_id, r.product_id, r.owner_type, r.owner_id, -r.net, r.unit_cost, 'sale_return', r.ref_id, auth.uid());
      END LOOP;
    END;$n$);
SELECT pg_temp.patch('public.fifo_shop_sales_trg()',
  'RETURN COALESCE(NEW, OLD);',
  $n$IF TG_OP = 'UPDATE' AND new_active AND (NOT old_active OR items_changed) THEN
    DECLARE r record; v_sold numeric;
    BEGIN
      FOR r IN
        SELECT i.product_id, MAX(i.name) AS name, SUM(i.qty) AS qty
          FROM public.sales_return_items i JOIN public.sales_returns s ON s.id = i.return_id
         WHERE s.sale_id = NEW.id AND i.product_id IS NOT NULL AND i.qty > 0
         GROUP BY i.product_id
      LOOP
        SELECT COALESCE(SUM((x->>'qty')::numeric), 0) INTO v_sold
          FROM jsonb_array_elements(NEW.items) x WHERE NULLIF(x->>'product_id','')::uuid = r.product_id;
        IF v_sold < r.qty THEN
          RAISE EXCEPTION '% of "%" were already returned. The quantity cannot be lower than that.', r.qty, r.name;
        END IF;
      END LOOP;
      FOR r IN
        SELECT i.product_id, i.name, i.qty, i.return_id
          FROM public.sales_return_items i JOIN public.sales_returns s ON s.id = i.return_id
         WHERE s.sale_id = NEW.id AND i.product_id IS NOT NULL AND i.qty > 0
         ORDER BY i.created_at, i.id
      LOOP
        PERFORM public.fifo_restore_return('shop_sales', NEW.id, r.product_id, r.name, r.qty, 'sale_return', r.return_id);
      END LOOP;
    END;
  END IF;

  RETURN COALESCE(NEW, OLD);$n$);
-- Safety check after such an edit (does nothing when stock and FIFO already match).
SELECT pg_temp.patch('public.apply_shop_sale_stock()',
  $o$IF TG_OP <> 'INSERT' AND old_active IS DISTINCT FROM new_active THEN$o$,
  $n$IF TG_OP = 'UPDATE' AND old_active AND new_active AND items_changed THEN
    PERFORM public.fifo_reconcile_product(q2.product_id)
      FROM (SELECT DISTINCT i.product_id FROM public.sales_return_items i JOIN public.sales_returns s ON s.id = i.return_id
             WHERE s.sale_id = OLD.id AND i.product_id IS NOT NULL) q2;
  END IF;
  IF TG_OP <> 'INSERT' AND old_active IS DISTINCT FROM new_active THEN$n$);

-- 1g. Stock typed by hand gets its layer, at its own cost, before the first purchase changes the price.
SELECT pg_temp.patch('public.fifo_shop_purchases_trg()',
  'IF pid IS NOT NULL AND q > 0 THEN',
  $n$IF pid IS NOT NULL AND q > 0 THEN
        IF NOT old_active THEN
          DECLARE v_stock numeric; v_old_cost numeric; v_layered numeric; v_layer uuid;
          BEGIN
            SELECT COALESCE(stock,0), COALESCE(purchase_price,0) INTO v_stock, v_old_cost
              FROM public.shop_products WHERE id = pid FOR UPDATE;
            SELECT COALESCE(SUM(available_qty),0) INTO v_layered FROM public.inventory_layers
             WHERE product_id = pid AND owner_type = 'shop' AND owner_id IS NULL;
            IF v_stock > 0 AND v_stock > v_layered THEN
              v_layer := public.fifo_add_layer(pid, 'shop', NULL, v_stock - v_layered, v_old_cost, 'opening_stock', NULL);
              UPDATE public.inventory_layers SET purchase_date = purchase_date - interval '1 second' WHERE id = v_layer;
            END IF;
          END;
        END IF;$n$);

-- 1h. Editing an old purchase (its note, quantity...) must not bring the old purchase price back on the product.
CREATE OR REPLACE FUNCTION public.apply_shop_purchase_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item jsonb; pid uuid; q numeric; v_price numeric; r record;
  v_items jsonb := '[]'::jsonb;
  old_active boolean := (TG_OP <> 'INSERT' AND OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false);
  new_active boolean := (TG_OP <> 'DELETE' AND NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false);
BEGIN
  IF TG_OP = 'UPDATE' AND old_active IS NOT DISTINCT FROM new_active AND OLD.items::text = NEW.items::text THEN
    RETURN NEW;
  END IF;

  IF old_active THEN
    v_items := v_items || OLD.items;
    FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
      pid := NULLIF(item->>'product_id','')::uuid;
      q := COALESCE((item->>'qty')::numeric, 0);
      IF pid IS NOT NULL AND q > 0 THEN
        UPDATE public.shop_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
      END IF;
    END LOOP;
  END IF;

  IF new_active THEN
    v_items := v_items || NEW.items;
    FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      pid := NULLIF(item->>'product_id','')::uuid;
      q := COALESCE((item->>'qty')::numeric, 0);
      IF pid IS NOT NULL AND q > 0 THEN
        v_price := NULLIF((item->>'price')::numeric, 0);
        IF TG_OP = 'UPDATE' AND v_price IS NOT NULL THEN
          -- Only a changed price counts, and only when no newer purchase has set the price since.
          IF (old_active AND EXISTS (SELECT 1 FROM jsonb_array_elements(OLD.items) o
                                      WHERE NULLIF(o->>'product_id','')::uuid = pid AND (o->>'price')::numeric = v_price))
             OR EXISTS (SELECT 1 FROM public.shop_purchases p
                         WHERE p.id <> NEW.id AND p.status = 'completed' AND COALESCE(p.is_deleted,false) = false
                           AND (p.txn_date, p.created_at) > (NEW.txn_date, NEW.created_at)
                           AND p.items @> jsonb_build_array(jsonb_build_object('product_id', pid::text))) THEN
            v_price := NULL;
          END IF;
        END IF;
        UPDATE public.shop_products
           SET stock = COALESCE(stock,0) + q,
               purchase_price = COALESCE(v_price, purchase_price)
         WHERE id = pid;
      END IF;
    END LOOP;
  END IF;

  -- Keep FIFO equal to stock (does nothing when they already match).
  FOR r IN SELECT DISTINCT NULLIF(x->>'product_id','')::uuid AS id FROM jsonb_array_elements(v_items) x LOOP
    IF r.id IS NOT NULL THEN PERFORM public.fifo_reconcile_product(r.id); END IF;
  END LOOP;
  RETURN COALESCE(NEW, OLD);
END $function$;

-- ===== 2. Stock value of a past date =====
-- "opening_stock" only records stock that was already there, and a product made later had no stock then.
SELECT pg_temp.patch('public.wholesale_value_asof(date)',
  'WHERE created_at >= cutoff GROUP BY 1',
  $n$WHERE created_at >= cutoff AND ref_type <> 'opening_stock' GROUP BY 1$n$);
SELECT pg_temp.patch('public.wholesale_value_asof(date)',
  'WHERE coalesce(p.is_deleted,false)=false;',
  'WHERE coalesce(p.is_deleted,false)=false AND p.created_at < cutoff;');

-- ===== 3. Stock count =====
-- 3a. Remember the system stock at the moment a product is counted. The difference is counted - that stock,
--     so sales before the count are not taken off twice and sales after it stay in place.
ALTER TABLE public.stock_count_items ADD COLUMN IF NOT EXISTS counted_stock numeric;

CREATE OR REPLACE FUNCTION public.sc_items_counted_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.physical_qty IS NOT DISTINCT FROM OLD.physical_qty THEN
    NEW.counted_stock := OLD.counted_stock;
  ELSIF NEW.physical_qty IS NULL THEN
    NEW.counted_stock := NULL;
  ELSE
    SELECT COALESCE(stock,0) INTO NEW.counted_stock FROM public.shop_products WHERE id = NEW.product_id;
  END IF;
  RETURN NEW;
END $function$;
REVOKE EXECUTE ON FUNCTION public.sc_items_counted_stock() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sc_items_counted_stock ON public.stock_count_items;
CREATE TRIGGER trg_sc_items_counted_stock BEFORE UPDATE ON public.stock_count_items
  FOR EACH ROW EXECUTE FUNCTION public.sc_items_counted_stock();

SELECT pg_temp.patch(f, 'i.purchase_price, i.frozen_qty, i.physical_qty,', 'i.purchase_price, COALESCE(i.counted_stock, i.frozen_qty) AS frozen_qty, i.physical_qty,'),
       pg_temp.patch(f, '(i.physical_qty - i.frozen_qty) AS diff', '(i.physical_qty - COALESCE(i.counted_stock, i.frozen_qty)) AS diff'),
       pg_temp.patch(f, 'i.physical_qty <> i.frozen_qty', 'i.physical_qty <> COALESCE(i.counted_stock, i.frozen_qty)')
  FROM unnest(ARRAY['public.approve_stock_count(uuid,jsonb)', 'public.end_stock_count_session(uuid)']) f;
SELECT pg_temp.patch('public.stock_count_summary(uuid)', 'i.frozen_qty', 'COALESCE(i.counted_stock, i.frozen_qty)');
SELECT pg_temp.patch('public.stock_count_items_page(uuid,integer,integer,text,text)', 'i.frozen_qty', 'COALESCE(i.counted_stock, i.frozen_qty)');
SELECT pg_temp.patch('public.stock_count_items_page(uuid,integer,integer,text,text)', 'f.frozen_qty, f.physical_qty', 'COALESCE(f.counted_stock, f.frozen_qty), f.physical_qty');

-- 3b. The product form keeps the barcode in item_code.
SELECT pg_temp.patch('public.start_stock_count_session(uuid)', $o$NULLIF(p.barcode,'')$o$, $n$COALESCE(NULLIF(p.item_code,''), NULLIF(p.barcode,''))$n$);

-- 3c. Staff who may not see cost could not save a count (0 rows changed, no error). Same access rule as the table policy.
--     Returns the system stock the count is compared with.
CREATE OR REPLACE FUNCTION public.save_stock_count_item(_item_id uuid, _qty numeric)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_shop uuid; v_status text; v_base numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT s.shop_id, s.status INTO v_shop, v_status
    FROM public.stock_count_items i JOIN public.stock_count_sessions s ON s.id = i.session_id
   WHERE i.id = _item_id AND COALESCE(s.is_deleted,false) = false
     FOR SHARE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.user_can_access_shop(auth.uid(), v_shop) THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF v_status = 'approved' THEN RAISE EXCEPTION 'Session already approved'; END IF;
  UPDATE public.stock_count_items
     SET physical_qty = _qty,
         counted_at = CASE WHEN _qty IS NULL THEN NULL ELSE now() END,
         counted_by = CASE WHEN _qty IS NULL THEN NULL ELSE auth.uid() END
   WHERE id = _item_id
  RETURNING COALESCE(counted_stock, frozen_qty) INTO v_base;
  RETURN v_base;
END $function$;
REVOKE ALL ON FUNCTION public.save_stock_count_item(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_stock_count_item(uuid, numeric) TO authenticated;

-- 3d. Scan: find a counted product by either barcode field, also for staff who may not see cost.
CREATE OR REPLACE FUNCTION public.stock_count_item_by_code(_session_id uuid, _code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_shop uuid; v_row jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT s.shop_id INTO v_shop FROM public.stock_count_sessions s
   WHERE s.id = _session_id AND COALESCE(s.is_deleted,false) = false;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.user_can_access_shop(auth.uid(), v_shop) THEN RAISE EXCEPTION 'Not authorized for this shop'; END IF;
  SELECT jsonb_build_object(
           'id', i.id, 'session_id', i.session_id, 'product_id', i.product_id, 'barcode', i.barcode,
           'name', i.name, 'category', i.category,
           'purchase_price', CASE WHEN public.can_view_cost() THEN i.purchase_price END,
           'frozen_qty', COALESCE(i.counted_stock, i.frozen_qty), 'physical_qty', i.physical_qty,
           'counted_at', i.counted_at, 'counted_by', i.counted_by)
    INTO v_row
    FROM public.stock_count_items i LEFT JOIN public.shop_products p ON p.id = i.product_id
   WHERE i.session_id = _session_id
     AND btrim(_code) <> '' AND btrim(_code) IN (btrim(i.barcode), btrim(p.item_code), btrim(p.barcode))
   ORDER BY (btrim(i.barcode) = btrim(_code)) DESC NULLS LAST, i.name
   LIMIT 1;
  RETURN v_row;
END $function$;
REVOKE ALL ON FUNCTION public.stock_count_item_by_code(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stock_count_item_by_code(uuid, text) TO authenticated;
