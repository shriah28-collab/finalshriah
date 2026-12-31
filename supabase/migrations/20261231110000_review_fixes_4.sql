-- Fourth round of review fixes for the 31 Dec 2026 audit. Only three functions: no data, policy or permission changes.
-- Apply after 20261231100000_employee_figures_complete.sql. A missing anchor stops the whole migration.

-- 1. Editing, deleting or restoring a sale that already had a return.
--    Before: the returned units were taken out of FIFO, the whole sale was charged again, then the return was replayed.
--    When the returned units had been sold to someone else, that made a shortage that never existed (cost 0, or a blocked edit).
--    Now: the returned units stay on the layer they came from (the sale's "-" and the return's "+" cancel out there), the
--    return rows are never touched, and only the units the customer kept are charged again.
--    Replaces the version patched in 20261229160000 and 20261231060000; everything else in it is unchanged.
CREATE OR REPLACE FUNCTION public.fifo_shop_sales_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item jsonb; pid uuid; q numeric; price numeric; nm text; lk text;
  idx int := 0; res jsonb; cost numeric;
  v_mode text;
  v_allow_negative boolean;
  r record;
  v_sold numeric;
  v_back numeric;                       -- returned units of this line
  v_returned jsonb := '{}'::jsonb;      -- product -> returned units not yet given to a line
  old_active boolean := (TG_OP <> 'INSERT'
                         AND OLD.status <> 'cancelled'
                         AND COALESCE(OLD.is_deleted,false) = false);
  new_active boolean := (TG_OP <> 'DELETE'
                         AND NEW.status <> 'cancelled'
                         AND COALESCE(NEW.is_deleted,false) = false);
  items_changed boolean := (TG_OP = 'UPDATE' AND OLD.items::text <> NEW.items::text);
BEGIN
  SELECT stock_validation_mode INTO v_mode FROM public.app_settings WHERE id = 1;
  v_allow_negative := COALESCE(v_mode, 'allow_negative') = 'allow_negative';

  IF TG_OP = 'DELETE' OR (old_active AND (NOT new_active OR items_changed)) THEN
    PERFORM public.fifo_reverse_ref('shop_sale', OLD.id);
    -- The whole sale was just given back; its returns had already given back these units, so the sale keeps them.
    -- created_at: fifo_consume must not read this row as "this product was already taken in this save".
    FOR r IN
      SELECT m.layer_id, m.product_id, m.owner_type, m.owner_id, m.unit_cost, SUM(m.qty) AS net
        FROM public.inventory_movements m JOIN public.sales_returns s ON s.id = m.ref_id
       WHERE s.sale_id = OLD.id AND m.ref_type = 'sale_return' AND m.layer_id IS NOT NULL
       GROUP BY m.layer_id, m.product_id, m.owner_type, m.owner_id, m.unit_cost
      HAVING SUM(m.qty) > 0
    LOOP
      -- Never below zero (old edits may have moved the sale to another layer); fifo_reconcile_product matches any rest.
      SELECT LEAST(r.net, available_qty) INTO v_back FROM public.inventory_layers WHERE id = r.layer_id FOR UPDATE;
      IF COALESCE(v_back, 0) > 0 THEN
        UPDATE public.inventory_layers SET available_qty = available_qty - v_back WHERE id = r.layer_id;
        INSERT INTO public.inventory_movements
          (layer_id, product_id, owner_type, owner_id, qty, unit_cost, ref_type, ref_id, ref_line_key, created_by, created_at)
        VALUES (r.layer_id, r.product_id, r.owner_type, r.owner_id, -v_back, r.unit_cost,
                'shop_sale', OLD.id, 'returned', auth.uid(), clock_timestamp());
      END IF;
    END LOOP;
  END IF;

  IF new_active AND (TG_OP = 'INSERT' OR NOT old_active OR items_changed) THEN
    IF TG_OP = 'UPDATE' THEN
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
        v_returned := v_returned || jsonb_build_object(r.product_id::text, r.qty);
      END LOOP;
    END IF;

    FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      idx   := idx + 1;
      pid   := NULLIF(item->>'product_id','')::uuid;
      q     := COALESCE((item->>'qty')::numeric, 0);
      price := COALESCE((item->>'price')::numeric, 0);
      nm    := item->>'name';
      lk    := idx::text || ':' || COALESCE(pid::text, nm, '');

      IF q > 0 THEN
        v_back := 0;
        IF pid IS NOT NULL THEN
          v_back := LEAST(q, COALESCE((v_returned->>(pid::text))::numeric, 0));
          IF v_back > 0 THEN
            v_returned := v_returned || jsonb_build_object(pid::text, (v_returned->>(pid::text))::numeric - v_back);
          END IF;
          res := public.fifo_consume(pid, 'shop', NULL, q - v_back,
                                     'shop_sale', NEW.id, lk, v_allow_negative);
        ELSE
          res := jsonb_build_object('total_cost', 0, 'layers', '[]'::jsonb);
        END IF;
        cost := COALESCE((res->>'total_cost')::numeric, 0);
        -- Same figures a return leaves here: quantity, cost and profit of the units that were kept.
        INSERT INTO public.sale_line_costs
          (sale_table, sale_id, line_key, product_id, qty,
           selling_price, fifo_cost, profit, layers_used)
        VALUES ('shop_sales', NEW.id, lk, pid, q - v_back,
                price, cost, price * GREATEST(0, q - v_back - COALESCE((item->>'free_qty')::numeric, 0)) - cost,
                COALESCE(res->'layers','[]'::jsonb))
        ON CONFLICT (sale_table, sale_id, line_key) DO UPDATE
          SET qty = EXCLUDED.qty,
              selling_price = EXCLUDED.selling_price,
              fifo_cost = EXCLUDED.fifo_cost,
              profit = EXCLUDED.profit,
              layers_used = EXCLUDED.layers_used;
      END IF;
    END LOOP;
  END IF;

  RETURN COALESCE(NEW, OLD);
END $function$;

-- 2. Home and Daily Closing: employees of a shop this login cannot open are hidden too, not only office staff.
CREATE OR REPLACE FUNCTION public.employee_figures_complete(_day date DEFAULT NULL)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.can_read_employees() AND (
    public.has_role(auth.uid(), 'admin')
    OR CASE WHEN _day IS NULL THEN
      -- only a balance above zero counts in Employee Outstanding
      NOT EXISTS (
        SELECT 1 FROM public.employees e JOIN public.employee_entries x ON x.employee_id = e.id
         WHERE (e.shop_id IS NULL OR NOT public.user_can_access_shop(auth.uid(), e.shop_id))
           AND NOT COALESCE(e.is_deleted, false) AND NOT COALESCE(x.is_deleted, false)
           AND e.user_id IS DISTINCT FROM auth.uid()
         GROUP BY e.id
        HAVING SUM(CASE WHEN x.entry_type = 'given' THEN x.amount ELSE -x.amount END) > 0)
    ELSE
      NOT EXISTS (
        SELECT 1 FROM public.employees e JOIN public.employee_entries x ON x.employee_id = e.id
         WHERE (e.shop_id IS NULL OR NOT public.user_can_access_shop(auth.uid(), e.shop_id))
           AND NOT COALESCE(x.is_deleted, false) AND x.txn_date = _day
           AND e.user_id IS DISTINCT FROM auth.uid()
           AND x.created_by IS DISTINCT FROM auth.uid())
    END)
$function$;

-- 3. Returning free units: they earned nothing, so the revenue left on the line never goes below zero.
--    (profit + fifo_cost is the line's revenue; this is the same figure as in function 1 above.)
CREATE OR REPLACE FUNCTION pg_temp.patch(_fn text, _old text, _new text) RETURNS void LANGUAGE plpgsql AS $p$
DECLARE d text := pg_get_functiondef(_fn::regprocedure);
BEGIN
  IF strpos(d, _old) = 0 THEN RAISE EXCEPTION 'anchor not found in %: %', _fn, _old; END IF;
  EXECUTE replace(d, _old, _new);
END $p$;
SELECT pg_temp.patch('public.fifo_restore_return(text,uuid,uuid,text,numeric,text,uuid)',
  'profit = snap.profit - (v_before - v_remaining) * snap.selling_price + (snap.fifo_cost - v_cost)',
  'profit = GREATEST(0, snap.profit + snap.fifo_cost - (v_before - v_remaining) * snap.selling_price) - v_cost');
