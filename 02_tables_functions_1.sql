SET check_function_bodies = false;
SET client_min_messages = warning;
SELECT pg_catalog.set_config('search_path', '', false);

CREATE TYPE public.app_role AS ENUM (
    'admin',
    'manager',
    'staff',
    'viewer',
    'accountant',
    'purchaser',
    'verifier',
    'super_admin',
    'cashier',
    'deliveryman',
    'sales_delivery',
    'salesman'
);

CREATE TYPE public.cash_handover_status AS ENUM (
    'pending',
    'accepted',
    'rejected',
    'returned',
    'closed'
);

CREATE TYPE public.cf_verify_status AS ENUM (
    'pending',
    'verified',
    'rejected'
);

CREATE TYPE public.employee_entry_type AS ENUM (
    'given',
    'received'
);

CREATE TYPE public.overview_entry_type AS ENUM (
    'income',
    'cost'
);

CREATE TYPE public.party_type AS ENUM (
    'customer',
    'supplier',
    'mixed'
);

CREATE TYPE public.pay_method AS ENUM (
    'cash',
    'bank',
    'card',
    'other'
);

CREATE TYPE public.shop_notification_type AS ENUM (
    'offer',
    'stock',
    'new_product',
    'important'
);

CREATE TYPE public.shop_order_status AS ENUM (
    'pending',
    'confirmed',
    'preparing',
    'delivered',
    'cancelled',
    'backorder'
);

CREATE TYPE public.shop_type AS ENUM (
    'full_erp',
    'simple_cash'
);

CREATE TYPE public.txn_type AS ENUM (
    'cash_in',
    'cash_out',
    'bank_withdraw',
    'purchase',
    'expense',
    'supervisor_payment',
    'adjustment'
);

CREATE TYPE public.wh_entry_type AS ENUM (
    'warehouse_sale',
    'warehouse_purchase',
    'payment_received',
    'supplier_payment',
    'adjustment'
);

CREATE TYPE public.wh_pay_status AS ENUM (
    'cash',
    'credit',
    'partial'
);

CREATE FUNCTION public._block_sales_return_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  RAISE EXCEPTION 'sales_returns records are immutable';
END; $$;

CREATE FUNCTION public.accept_stock_transfer(_transfer_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_t RECORD;
  v_item RECORD;
  v_name TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT * INTO v_t FROM public.stock_transfers WHERE id = _transfer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF v_t.salesman_id <> v_uid AND NOT (public.has_role(v_uid,'admin') OR public.has_role(v_uid,'manager')) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;
  IF v_t.status <> 'pending' THEN RAISE EXCEPTION 'Only pending transfers can be accepted'; END IF;

  FOR v_item IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _transfer_id LOOP
    -- Reduce warehouse
    UPDATE public.shop_products
       SET stock = COALESCE(stock, 0) - v_item.qty,
           updated_at = now()
     WHERE id = v_item.product_id;

    -- Increase salesman stock
    INSERT INTO public.salesman_stock(salesman_id, product_id, quantity)
    VALUES (v_t.salesman_id, v_item.product_id, v_item.qty)
    ON CONFLICT (salesman_id, product_id)
    DO UPDATE SET quantity = public.salesman_stock.quantity + EXCLUDED.quantity;

    -- Ledger movement
    INSERT INTO public.salesman_stock_movements(salesman_id, product_id, quantity, movement_type, notes)
    VALUES (v_t.salesman_id, v_item.product_id, v_item.qty, 'received',
            'Transfer ' || v_t.transfer_no);
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'completed',
         accepted_by = v_uid,
         accepted_at = now(),
         updated_at = now()
   WHERE id = _transfer_id;

  SELECT COALESCE(full_name, email) INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.stock_transfer_audit(transfer_id, action, actor, actor_name, meta)
  VALUES (_transfer_id, 'accepted', v_uid, v_name, jsonb_build_object('transfer_no', v_t.transfer_no));

  RETURN jsonb_build_object('ok', true, 'status', 'completed');
END $$;

CREATE FUNCTION public.adjust_warehouse_stock(_product_id uuid, _new_qty numeric, _note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_old numeric;
  v_name text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _new_qty IS NULL OR _new_qty < 0 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;

  SELECT COALESCE(quantity,0), product_name INTO v_old, v_name
  FROM public.warehouse_items
  WHERE id = _product_id AND COALESCE(is_deleted,false) = false
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;

  UPDATE public.warehouse_items
     SET quantity = _new_qty, updated_at = now()
   WHERE id = _product_id;

  INSERT INTO public.warehouse_stock_adjustments
    (product_id, product_name, old_qty, new_qty, diff_qty, note, created_by)
  VALUES
    (_product_id, v_name, v_old, _new_qty, _new_qty - v_old, NULLIF(trim(coalesce(_note,'')),''), v_uid);

  RETURN jsonb_build_object('product_id', _product_id, 'old_qty', v_old, 'new_qty', _new_qty, 'diff', _new_qty - v_old);
END $$;

CREATE FUNCTION public.apply_personal_sale_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  it        jsonb;
  src       text;
  pid       uuid;
  qty_num   numeric;
  price_num numeric;
  cost_num  numeric;
BEGIN
  -- Handle INSERT (apply) and status/soft-delete flips (reverse)
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.is_deleted, false) = false AND COALESCE(NEW.status, '') <> 'cancelled' THEN
      IF jsonb_typeof(NEW.items) = 'array' THEN
        FOR it IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
          src := lower(COALESCE(it->>'source', 'warehouse'));
          IF src = 'personal' THEN
            pid := NULLIF(it->>'personal_product_id', '')::uuid;
            IF pid IS NULL THEN CONTINUE; END IF;
            qty_num   := COALESCE((it->>'qty')::numeric, (it->>'quantity')::numeric, 0);
            price_num := COALESCE((it->>'price')::numeric, 0);
            cost_num  := COALESCE((it->>'cost')::numeric, (it->>'purchase_price')::numeric, 0);

            INSERT INTO public.salesman_personal_stock_movements
              (salesman_id, product_id, type, qty, unit_cost, ref_type, ref_id, note, created_by)
            VALUES
              (NEW.salesman_id, pid, 'sale', -qty_num, cost_num,
               'salesman_sales', NEW.id,
               'Sale ' || COALESCE(NEW.invoice_number, ''), NEW.salesman_id);

            INSERT INTO public.salesman_personal_sale_lines
              (sale_id, salesman_id, product_id, name, qty, price, purchase_price, revenue, cost, profit)
            VALUES
              (NEW.id, NEW.salesman_id, pid,
               COALESCE(it->>'name', ''),
               qty_num, price_num, cost_num,
               qty_num * price_num,
               qty_num * cost_num,
               qty_num * (price_num - cost_num));
          END IF;
        END LOOP;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Reverse when the sale becomes cancelled or soft-deleted
    IF (COALESCE(OLD.is_deleted,false) = false AND COALESCE(NEW.is_deleted,false) = true)
       OR (COALESCE(OLD.status,'') <> 'cancelled' AND COALESCE(NEW.status,'') = 'cancelled') THEN
      -- restore stock and drop audit rows
      INSERT INTO public.salesman_personal_stock_movements
        (salesman_id, product_id, type, qty, unit_cost, ref_type, ref_id, note, created_by)
      SELECT l.salesman_id, l.product_id, 'return', l.qty, l.purchase_price,
             'salesman_sales_reversal', NEW.id,
             'Reversal of ' || COALESCE(NEW.invoice_number, ''), NEW.salesman_id
      FROM public.salesman_personal_sale_lines l
      WHERE l.sale_id = NEW.id;

      DELETE FROM public.salesman_personal_sale_lines WHERE sale_id = NEW.id;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END $$;

CREATE FUNCTION public.apply_salesman_sale_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  item jsonb; pid uuid; q numeric;
  old_active boolean; new_active boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.salesman_stock
             SET quantity = COALESCE(quantity,0) - q, updated_at = now()
           WHERE salesman_id = NEW.salesman_id AND product_id = pid;
          INSERT INTO public.salesman_stock_movements
            (salesman_id, product_id, quantity, movement_type, reference_id, notes, created_by)
          VALUES
            (NEW.salesman_id, pid, q, 'sold', NEW.id,
             'Sale ' || NEW.invoice_number, COALESCE(NEW.created_by, NEW.salesman_id));
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    old_active := (OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false);
    new_active := (NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false);
    IF old_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.salesman_stock
             SET quantity = COALESCE(quantity,0) + q, updated_at = now()
           WHERE salesman_id = OLD.salesman_id AND product_id = pid;
        END IF;
      END LOOP;
    END IF;
    IF new_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.salesman_stock
             SET quantity = COALESCE(quantity,0) - q, updated_at = now()
           WHERE salesman_id = NEW.salesman_id AND product_id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.salesman_stock
             SET quantity = COALESCE(quantity,0) + q, updated_at = now()
           WHERE salesman_id = OLD.salesman_id AND product_id = pid;
        END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.apply_shop_purchase_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  item jsonb; pid uuid; q numeric;
  old_active boolean;
  new_active boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products
             SET stock = COALESCE(stock,0) + q,
                 purchase_price = COALESCE(NULLIF((item->>'price')::numeric,0), purchase_price)
           WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    old_active := (OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false);
    new_active := (NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false);
    -- Reverse old items if previously active
    IF old_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
    -- Apply new items if currently active
    IF new_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products
             SET stock = COALESCE(stock,0) + q,
                 purchase_price = COALESCE(NULLIF((item->>'price')::numeric,0), purchase_price)
           WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.apply_shop_sale_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  item jsonb; pid uuid; q numeric;
  old_active boolean;
  new_active boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    old_active := (OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false);
    new_active := (NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false);
    IF old_active AND NOT new_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products SET stock = COALESCE(stock,0) + q WHERE id = pid;
        END IF;
      END LOOP;
    ELSIF NOT old_active AND new_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.shop_products SET stock = COALESCE(stock,0) + q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.apply_website_purchase_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE item jsonb; pid uuid; q numeric; old_active boolean; new_active boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.website_products
             SET stock = COALESCE(stock,0) + q,
                 purchase_price = COALESCE(NULLIF((item->>'price')::numeric,0), purchase_price)
           WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    old_active := (OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false);
    new_active := (NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false);
    IF old_active AND NOT new_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.website_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    ELSIF NOT old_active AND new_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.website_products SET stock = COALESCE(stock,0) + q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.website_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.apply_website_sale_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE item jsonb; pid uuid; q numeric; old_active boolean; new_active boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.website_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    old_active := (OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false);
    new_active := (NEW.status = 'completed' AND COALESCE(NEW.is_deleted,false) = false);
    IF old_active AND NOT new_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.website_products SET stock = COALESCE(stock,0) + q WHERE id = pid;
        END IF;
      END LOOP;
    ELSIF NOT old_active AND new_active THEN
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.website_products SET stock = COALESCE(stock,0) - q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 'completed' AND COALESCE(OLD.is_deleted,false) = false THEN
      FOR item IN SELECT * FROM jsonb_array_elements(OLD.items) LOOP
        pid := NULLIF(item->>'product_id','')::uuid;
        q := COALESCE((item->>'qty')::numeric, 0);
        IF pid IS NOT NULL AND q > 0 THEN
          UPDATE public.website_products SET stock = COALESCE(stock,0) + q WHERE id = pid;
        END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.approve_stock_count(_session_id uuid, _reason_map jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_status text;
  v_shop uuid;
  v_uid uuid := auth.uid();
  v_uncounted integer;
  v_total_diff_qty numeric := 0;
  v_total_diff_val numeric := 0;
  v_rows integer := 0;
  r record;
  v_reason text;
  v_note text;
  v_default_reason text;
  v_default_note text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(v_uid, 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;

  SELECT status, shop_id INTO v_status, v_shop FROM public.stock_count_sessions
    WHERE id = _session_id AND COALESCE(is_deleted,false) = false FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_status = 'approved' THEN RAISE EXCEPTION 'Session already approved'; END IF;
  IF NOT public.user_can_access_shop(v_uid, v_shop) THEN RAISE EXCEPTION 'Not authorized'; END IF;

  SELECT COUNT(*) INTO v_uncounted
  FROM public.stock_count_items
  WHERE session_id = _session_id AND physical_qty IS NULL;
  IF COALESCE(v_uncounted, 0) > 0 THEN
    RAISE EXCEPTION 'Cannot approve: % products are not counted', v_uncounted;
  END IF;

  v_default_reason := NULLIF(_reason_map->'_default'->>'reason', '');
  v_default_note   := NULLIF(_reason_map->'_default'->>'note', '');
  IF v_default_reason IS NULL THEN RAISE EXCEPTION 'Approval reason is required'; END IF;

  DELETE FROM public.stock_count_adjustments WHERE session_id = _session_id;

  FOR r IN
    SELECT i.product_id, i.name, i.purchase_price, i.frozen_qty, i.physical_qty,
           (i.physical_qty - i.frozen_qty) AS diff
    FROM public.stock_count_items i
    WHERE i.session_id = _session_id
      AND i.physical_qty IS NOT NULL
      AND i.physical_qty <> i.frozen_qty
  LOOP
    v_reason := COALESCE(NULLIF(_reason_map->r.product_id::text->>'reason', ''), v_default_reason);
    v_note   := COALESCE(NULLIF(_reason_map->r.product_id::text->>'note', ''),   v_default_note);

    INSERT INTO public.stock_count_adjustments
      (session_id, product_id, product_name, system_qty, physical_qty, diff_qty, diff_value, reason, note, created_by)
    VALUES
      (_session_id, r.product_id, r.name, r.frozen_qty, r.physical_qty, r.diff,
       r.diff * COALESCE(r.purchase_price,0), v_reason, v_note, v_uid);

    UPDATE public.shop_products
      SET stock = r.physical_qty,
          updated_at = now()
      WHERE id = r.product_id;

    v_total_diff_qty := v_total_diff_qty + r.diff;
    v_total_diff_val := v_total_diff_val + (r.diff * COALESCE(r.purchase_price,0));
    v_rows := v_rows + 1;
  END LOOP;

  UPDATE public.stock_count_sessions
    SET status = 'approved',
        approved_by = v_uid,
        approved_at = now(),
        counted_products = total_products,
        diff_qty = v_total_diff_qty,
        diff_value = v_total_diff_val,
        stock_applied = true,
        stock_applied_at = now(),
        stock_applied_by = v_uid,
        updated_at = now()
  WHERE id = _session_id;

  RETURN jsonb_build_object('adjustments', v_rows, 'diff_qty', v_total_diff_qty, 'diff_value', v_total_diff_val);
END $$;

CREATE FUNCTION public.archive_all_previous_day() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_date DATE := CURRENT_DATE - 1;
  v_count INT := 0;
  r RECORD;
BEGIN
  FOR r IN
    SELECT DISTINCT user_id FROM public.salesman_locations
     WHERE captured_at >= v_date::timestamptz
       AND captured_at <  (v_date + 1)::timestamptz
  LOOP
    PERFORM public.archive_salesman_day(r.user_id, v_date);
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

CREATE TABLE public.salesman_daily_routes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    route_date date NOT NULL,
    start_time timestamp with time zone,
    end_time timestamp with time zone,
    first_lat numeric,
    first_lng numeric,
    last_lat numeric,
    last_lng numeric,
    total_distance_m numeric DEFAULT 0 NOT NULL,
    moving_time_ms bigint DEFAULT 0 NOT NULL,
    idle_time_ms bigint DEFAULT 0 NOT NULL,
    max_speed_kmh numeric DEFAULT 0 NOT NULL,
    avg_speed_kmh numeric DEFAULT 0 NOT NULL,
    total_visits integer DEFAULT 0 NOT NULL,
    total_visit_duration_ms bigint DEFAULT 0 NOT NULL,
    total_stops integer DEFAULT 0 NOT NULL,
    total_pings integer DEFAULT 0 NOT NULL,
    route_points jsonb DEFAULT '[]'::jsonb NOT NULL,
    is_locked boolean DEFAULT false NOT NULL,
    locked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE FUNCTION public.archive_salesman_day(_user_id uuid, _date date) RETURNS public.salesman_daily_routes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_from TIMESTAMPTZ := (_date::timestamptz);
  v_to   TIMESTAMPTZ := (_date + 1)::timestamptz;
  v_existing public.salesman_daily_routes;
  v_result   public.salesman_daily_routes;
  v_pings JSONB;
  v_arr JSONB;
  v_len INT;
  v_first JSONB;
  v_last  JSONB;
  v_dist NUMERIC := 0;
  v_moving BIGINT := 0;
  v_idle BIGINT := 0;
  v_max NUMERIC := 0;
  v_speed_sum NUMERIC := 0;
  v_speed_n INT := 0;
  v_stops INT := 0;
  v_visits INT := 0;
  v_visit_ms BIGINT := 0;
  i INT;
  a JSONB; b JSONB;
  lat1 NUMERIC; lng1 NUMERIC; lat2 NUMERIC; lng2 NUMERIC;
  dlat NUMERIC; dlng NUMERIC; s NUMERIC; d NUMERIC;
  dt_ms BIGINT;
  in_stop BOOLEAN := false;
  stop_start TIMESTAMPTZ;
  in_zone BOOLEAN;
  visit_start TIMESTAMPTZ; visit_end TIMESTAMPTZ;
  cust RECORD;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> _user_id
     AND NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager')) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF _user_id IS NULL OR _date IS NULL THEN
    RAISE EXCEPTION 'user_id and date are required';
  END IF;

  SELECT * INTO v_existing FROM public.salesman_daily_routes
    WHERE user_id = _user_id AND route_date = _date FOR UPDATE;

  IF v_existing.id IS NOT NULL AND v_existing.is_locked THEN
    RETURN v_existing;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'lat', lat, 'lng', lng,
      't', to_char(captured_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'sp', speed, 'ac', accuracy, 'bt', battery
    ) ORDER BY captured_at
  ), '[]'::jsonb)
  INTO v_pings
  FROM public.salesman_locations
  WHERE user_id = _user_id
    AND captured_at >= v_from AND captured_at < v_to;

  v_arr := v_pings;
  v_len := jsonb_array_length(v_arr);

  IF v_len = 0 THEN
    INSERT INTO public.salesman_daily_routes AS r
      (user_id, route_date, is_locked, locked_at)
    VALUES (_user_id, _date, (_date < CURRENT_DATE), CASE WHEN _date < CURRENT_DATE THEN now() ELSE NULL END)
    ON CONFLICT (user_id, route_date) DO UPDATE
      SET updated_at = now(),
          is_locked = (r.route_date < CURRENT_DATE),
          locked_at = CASE WHEN r.route_date < CURRENT_DATE AND r.locked_at IS NULL THEN now() ELSE r.locked_at END
    RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  v_first := v_arr->0;
  v_last  := v_arr->(v_len - 1);

  FOR i IN 1..(v_len - 1) LOOP
    a := v_arr->(i - 1);
    b := v_arr->i;
    lat1 := (a->>'lat')::numeric; lng1 := (a->>'lng')::numeric;
    lat2 := (b->>'lat')::numeric; lng2 := (b->>'lng')::numeric;
    dlat := radians(lat2 - lat1);
    dlng := radians(lng2 - lng1);
    s := sin(dlat/2)^2 + cos(radians(lat1))*cos(radians(lat2))*sin(dlng/2)^2;
    d := 2 * 6371000 * asin(sqrt(s));
    v_dist := v_dist + d;
    dt_ms := EXTRACT(EPOCH FROM ((b->>'t')::timestamptz - (a->>'t')::timestamptz))*1000;
    IF dt_ms > 0 AND dt_ms < 5*60*1000 THEN
      IF d > 5 THEN
        v_moving := v_moving + dt_ms;
        IF dt_ms > 0 THEN
          v_speed_sum := v_speed_sum + (d/dt_ms)*1000;
          v_speed_n := v_speed_n + 1;
        END IF;
        IF in_stop THEN
          v_stops := v_stops + 1;
          in_stop := false;
        END IF;
      ELSE
        v_idle := v_idle + dt_ms;
        IF NOT in_stop THEN
          in_stop := true;
          stop_start := (a->>'t')::timestamptz;
        END IF;
      END IF;
      IF (b->>'sp') IS NOT NULL THEN
        v_max := GREATEST(v_max, (b->>'sp')::numeric);
      END IF;
    END IF;
  END LOOP;
  IF in_stop THEN v_stops := v_stops + 1; END IF;

  FOR cust IN
    SELECT gps_lat, gps_lng
      FROM public.salesman_customer_assignments
     WHERE salesman_id = _user_id
       AND gps_lat IS NOT NULL AND gps_lng IS NOT NULL
  LOOP
    in_zone := false;
    visit_start := NULL;
    visit_end := NULL;
    FOR i IN 0..(v_len - 1) LOOP
      a := v_arr->i;
      lat1 := (a->>'lat')::numeric; lng1 := (a->>'lng')::numeric;
      dlat := radians(cust.gps_lat - lat1);
      dlng := radians(cust.gps_lng - lng1);
      s := sin(dlat/2)^2 + cos(radians(lat1))*cos(radians(cust.gps_lat))*sin(dlng/2)^2;
      d := 2 * 6371000 * asin(sqrt(s));
      IF d <= 100 THEN
        IF NOT in_zone THEN in_zone := true; visit_start := (a->>'t')::timestamptz; END IF;
        visit_end := (a->>'t')::timestamptz;
      ELSIF in_zone THEN
        IF EXTRACT(EPOCH FROM (visit_end - visit_start))*1000 >= 3*60*1000 THEN
          v_visits := v_visits + 1;
          v_visit_ms := v_visit_ms + (EXTRACT(EPOCH FROM (visit_end - visit_start))*1000)::bigint;
        END IF;
        in_zone := false;
      END IF;
    END LOOP;
    IF in_zone AND visit_start IS NOT NULL THEN
      IF EXTRACT(EPOCH FROM (visit_end - visit_start))*1000 >= 3*60*1000 THEN
        v_visits := v_visits + 1;
        v_visit_ms := v_visit_ms + (EXTRACT(EPOCH FROM (visit_end - visit_start))*1000)::bigint;
      END IF;
    END IF;
  END LOOP;

  INSERT INTO public.salesman_daily_routes AS r (
    user_id, route_date, start_time, end_time,
    first_lat, first_lng, last_lat, last_lng,
    total_distance_m, moving_time_ms, idle_time_ms,
    max_speed_kmh, avg_speed_kmh,
    total_visits, total_visit_duration_ms, total_stops,
    total_pings, route_points, is_locked, locked_at
  ) VALUES (
    _user_id, _date,
    (v_first->>'t')::timestamptz, (v_last->>'t')::timestamptz,
    (v_first->>'lat')::numeric, (v_first->>'lng')::numeric,
    (v_last->>'lat')::numeric,  (v_last->>'lng')::numeric,
    v_dist, v_moving, v_idle,
    v_max * 3.6,
    CASE WHEN v_speed_n > 0 THEN (v_speed_sum / v_speed_n) * 3.6 ELSE 0 END,
    v_visits, v_visit_ms, v_stops,
    v_len, v_arr,
    (_date < CURRENT_DATE),
    CASE WHEN _date < CURRENT_DATE THEN now() ELSE NULL END
  )
  ON CONFLICT (user_id, route_date) DO UPDATE SET
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time,
    first_lat = EXCLUDED.first_lat, first_lng = EXCLUDED.first_lng,
    last_lat = EXCLUDED.last_lat,   last_lng = EXCLUDED.last_lng,
    total_distance_m = EXCLUDED.total_distance_m,
    moving_time_ms = EXCLUDED.moving_time_ms,
    idle_time_ms = EXCLUDED.idle_time_ms,
    max_speed_kmh = EXCLUDED.max_speed_kmh,
    avg_speed_kmh = EXCLUDED.avg_speed_kmh,
    total_visits = EXCLUDED.total_visits,
    total_visit_duration_ms = EXCLUDED.total_visit_duration_ms,
    total_stops = EXCLUDED.total_stops,
    total_pings = EXCLUDED.total_pings,
    route_points = EXCLUDED.route_points,
    is_locked = EXCLUDED.is_locked,
    locked_at = COALESCE(r.locked_at, EXCLUDED.locked_at),
    updated_at = now()
  WHERE r.is_locked = false OR EXCLUDED.is_locked = true
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

CREATE FUNCTION public.audit_app_preference_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ BEGIN
IF TG_TABLE_NAME='app_settings' THEN
IF OLD.presentation_preferences IS DISTINCT FROM NEW.presentation_preferences THEN
INSERT INTO public.app_operation_audit(user_id,module,action,details) VALUES(auth.uid(),'General Settings','settings_changed',jsonb_build_object('fields',(SELECT jsonb_agg(key) FROM jsonb_object_keys(NEW.presentation_preferences) key)));
END IF;
ELSE
NEW.updated_at:=now();
INSERT INTO public.app_operation_audit(user_id,module,action,details) VALUES(NEW.user_id,'Appearance & Notifications','preferences_saved',jsonb_build_object('fields',(SELECT jsonb_agg(key) FROM jsonb_object_keys(NEW.preferences) key)));
END IF;
RETURN NEW; END $$;

CREATE FUNCTION public.block_sales_delivery_delete() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND public.has_sales_delivery_role(auth.uid()) THEN
    RAISE EXCEPTION 'Sales & Delivery role cannot delete records. Records can only be soft-deleted by an administrator.';
  END IF;
  RETURN OLD;
END $$;

CREATE FUNCTION public.bump_failed_login(_identifier text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  UPDATE public.profiles
    SET failed_login_count = COALESCE(failed_login_count,0) + 1,
        last_failed_at = now()
  WHERE _identifier IS NOT NULL AND length(trim(_identifier)) > 0
    AND (
      lower(email) = lower(trim(_identifier))
      OR lower(username) = lower(trim(_identifier))
      OR mobile = trim(_identifier)
      OR (
        length(regexp_replace(trim(_identifier), '\D', '', 'g')) > 0
        AND regexp_replace(coalesce(mobile,''), '\D', '', 'g') = regexp_replace(trim(_identifier), '\D', '', 'g')
      )
    );
$$;

CREATE FUNCTION public.can_manage_invoice_settings(_uid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.has_role(_uid,'admin'::app_role) OR public.has_role(_uid,'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.user_page_access WHERE user_id = _uid AND page_key = 'invoice-settings')
$$;

CREATE FUNCTION public.can_view_cost() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT auth.uid() IS NOT NULL
     AND (NOT public.sd_is_restricted(auth.uid()) OR public.sd_can('view_purchase_rate'))
$$;

CREATE FUNCTION public.cancel_public_shop_order(_order_id uuid, _customer_mobile text) RETURNS public.shop_order_status
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_status public.shop_order_status;
  v_mobile text;
BEGIN
  IF _order_id IS NULL OR _customer_mobile IS NULL OR length(trim(_customer_mobile)) = 0 THEN
    RAISE EXCEPTION 'Invalid request';
  END IF;

  SELECT status, customer_mobile INTO v_status, v_mobile
  FROM public.shop_orders
  WHERE id = _order_id AND COALESCE(is_deleted,false) = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF regexp_replace(coalesce(v_mobile,''), '\D', '', 'g')
     <> regexp_replace(trim(_customer_mobile), '\D', '', 'g')
     OR length(regexp_replace(trim(_customer_mobile), '\D', '', 'g')) = 0 THEN
    RAISE EXCEPTION 'Mobile number does not match';
  END IF;

  IF v_status <> 'pending'::public.shop_order_status THEN
    RAISE EXCEPTION 'This order can no longer be cancelled';
  END IF;

  UPDATE public.shop_orders
    SET status = 'cancelled'::public.shop_order_status,
        updated_at = now()
  WHERE id = _order_id;

  RETURN 'cancelled'::public.shop_order_status;
END;
$$;

CREATE FUNCTION public.cancel_stock_transfer(_transfer_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_t RECORD;
  v_name TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT (public.has_role(v_uid,'admin') OR public.has_role(v_uid,'manager')) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  SELECT * INTO v_t FROM public.stock_transfers WHERE id = _transfer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF v_t.status NOT IN ('draft','pending') THEN
    RAISE EXCEPTION 'Only draft/pending transfers can be cancelled';
  END IF;

  UPDATE public.stock_transfers
     SET status = 'cancelled',
         cancelled_by = v_uid,
         cancelled_at = now(),
         updated_at = now()
   WHERE id = _transfer_id;

  SELECT COALESCE(full_name, email) INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.stock_transfer_audit(transfer_id, action, actor, actor_name, meta)
  VALUES (_transfer_id, 'cancelled', v_uid, v_name, '{}'::jsonb);

  RETURN jsonb_build_object('ok', true, 'status', 'cancelled');
END $$;

CREATE FUNCTION public.cash_handover_log() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.cf_activity_log(action, target_table, target_id, meta, actor)
    VALUES ('handover_create','cash_handovers', NEW.id,
            jsonb_build_object('from',NEW.from_user,'to',NEW.to_user,'amount',NEW.amount),
            COALESCE(auth.uid(), NEW.created_by));
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.cf_activity_log(action, target_table, target_id, meta, actor)
    VALUES ('handover_' || NEW.status::text, 'cash_handovers', NEW.id,
            jsonb_build_object('from_status',OLD.status,'to_status',NEW.status,'amount',NEW.amount,
                               'reason',NEW.reject_reason),
            COALESCE(auth.uid(), NEW.created_by));
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.cf_can_verify(_user uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.has_role(_user,'admin'::public.app_role)
      OR public.has_role(_user,'manager'::public.app_role)
      OR public.has_role(_user,'accountant'::public.app_role)
      OR public.has_role(_user,'verifier'::public.app_role);
$$;

CREATE FUNCTION public.cf_is_locked(_shop_id uuid, _day date) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT is_locked FROM public.cash_flow_day_locks
                    WHERE day_date=_day AND shop_id IS NOT DISTINCT FROM _shop_id
                    LIMIT 1), false);
$$;

CREATE FUNCTION public.cf_touch_updated() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE FUNCTION public.cleanup_entity_history(_days integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admins only';
  END IF;

  IF _days IS NULL OR _days <= 0 THEN
    DELETE FROM public.entity_history
    WHERE id IS NOT NULL;
  ELSE
    DELETE FROM public.entity_history
    WHERE id IS NOT NULL
      AND changed_at < now() - (_days || ' days')::interval;
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE FUNCTION public.cleanup_recycle_bin(_days integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_tables text[] := ARRAY[
    'transactions','shop_entries','warehouse_ledger','warehouse_items',
    'ai_scans','categories','sub_categories','parties','cashiers','shops',
    'employees','employee_entries',
    'shop_sales','shop_purchases','shop_orders','shop_products','pos_customers'
  ];
  v_table text;
  v_total integer := 0;
  v_count integer;
  v_cutoff timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;

  IF _days IS NULL OR _days <= 0 THEN
    -- "Empty Recycle Bin" — purge everything currently soft-deleted
    FOREACH v_table IN ARRAY v_tables LOOP
      EXECUTE format(
        'DELETE FROM public.%I WHERE is_deleted = true',
        v_table
      );
      GET DIAGNOSTICS v_count = ROW_COUNT;
      v_total := v_total + v_count;
    END LOOP;
  ELSE
    v_cutoff := now() - (_days || ' days')::interval;
    FOREACH v_table IN ARRAY v_tables LOOP
      EXECUTE format(
        'DELETE FROM public.%I WHERE is_deleted = true AND deleted_at IS NOT NULL AND deleted_at < $1',
        v_table
      ) USING v_cutoff;
      GET DIAGNOSTICS v_count = ROW_COUNT;
      v_total := v_total + v_count;
    END LOOP;
  END IF;

  RETURN v_total;
END;
$_$;

CREATE FUNCTION public.cleanup_salesman_daily_routes(_user_id uuid, _days integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_count INT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF _days IS NULL OR _days <= 0 THEN RETURN 0; END IF;

  DELETE FROM public.salesman_daily_routes
   WHERE (_user_id IS NULL OR user_id = _user_id)
     AND route_date < (CURRENT_DATE - _days);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE FUNCTION public.create_public_shop_order(_customer_name text, _customer_mobile text, _customer_address text, _notes text, _items jsonb, _total numeric) RETURNS TABLE(id uuid, order_number integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  inserted_order public.shop_orders%ROWTYPE;
  order_status text := 'pending';
BEGIN
  IF public.is_public_shop_order_backorder(_items) THEN
    order_status := 'backorder';
  END IF;

  IF NOT public.is_valid_public_shop_order(
    _customer_name,
    _customer_mobile,
    _customer_address,
    _items,
    _total,
    order_status::public.shop_order_status,
    _notes,
    NULL,
    false
  ) THEN
    RAISE EXCEPTION 'Invalid order details';
  END IF;

  INSERT INTO public.shop_orders (
    customer_name,
    customer_mobile,
    customer_address,
    notes,
    items,
    total,
    status,
    admin_notes,
    is_deleted
  )
  VALUES (
    trim(_customer_name),
    trim(_customer_mobile),
    NULLIF(trim(coalesce(_customer_address, '')), ''),
    NULLIF(trim(coalesce(_notes, '')), ''),
    _items,
    _total,
    order_status::public.shop_order_status,
    NULL,
    false
  )
  RETURNING * INTO inserted_order;

  id := inserted_order.id;
  order_number := inserted_order.order_number;
  RETURN NEXT;
END;
$$;

CREATE FUNCTION public.delete_entity_history(_ids uuid[]) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admins only';
  END IF;

  IF _ids IS NULL OR array_length(_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  DELETE FROM public.entity_history
  WHERE id = ANY(_ids);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE FUNCTION public.end_stock_count_session(_session_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_status text;
  v_shop uuid;
  v_uid uuid := auth.uid();
  v_total_diff_qty numeric := 0;
  v_total_diff_val numeric := 0;
  v_rows integer := 0;
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT status, shop_id INTO v_status, v_shop
    FROM public.stock_count_sessions
   WHERE id = _session_id AND COALESCE(is_deleted,false) = false FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_status = 'approved' THEN RAISE EXCEPTION 'Session already ended'; END IF;
  IF NOT public.user_can_access_shop(v_uid, v_shop) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  DELETE FROM public.stock_count_adjustments WHERE session_id = _session_id;

  FOR r IN
    SELECT i.product_id, i.name, i.purchase_price, i.frozen_qty, i.physical_qty,
           (i.physical_qty - i.frozen_qty) AS diff
      FROM public.stock_count_items i
     WHERE i.session_id = _session_id
       AND i.physical_qty IS NOT NULL
       AND i.physical_qty <> i.frozen_qty
  LOOP
    INSERT INTO public.stock_count_adjustments
      (session_id, product_id, product_name, system_qty, physical_qty,
       diff_qty, diff_value, reason, note, created_by)
    VALUES
      (_session_id, r.product_id, r.name, r.frozen_qty, r.physical_qty, r.diff,
       r.diff * COALESCE(r.purchase_price,0),
       'Stock Count End', NULL, v_uid);

    UPDATE public.shop_products
       SET stock = COALESCE(stock,0) + r.diff,
           updated_at = now()
     WHERE id = r.product_id;

    v_total_diff_qty := v_total_diff_qty + r.diff;
    v_total_diff_val := v_total_diff_val + (r.diff * COALESCE(r.purchase_price,0));
    v_rows := v_rows + 1;
  END LOOP;

  UPDATE public.stock_count_sessions
     SET status = 'approved',
         approved_by = v_uid,
         approved_at = now(),
         diff_qty = v_total_diff_qty,
         diff_value = v_total_diff_val,
         updated_at = now()
   WHERE id = _session_id;

  RETURN jsonb_build_object(
    'adjustments', v_rows,
    'diff_qty', v_total_diff_qty,
    'diff_value', v_total_diff_val
  );
END $$;

CREATE FUNCTION public.enforce_admin_soft_delete() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF COALESCE(OLD.is_deleted,false) IS DISTINCT FROM COALESCE(NEW.is_deleted,false) THEN
    IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
      IF TG_TABLE_NAME = 'shop_entries' AND NEW.is_deleted IS TRUE AND public.rba_controlled(auth.uid())
         AND public.rba_entry_ok(auth.uid(), public.rba_entry_section(to_jsonb(OLD)->>'entry_type'), 'delete',
              (to_jsonb(OLD)->>'shop_id')::uuid, (to_jsonb(OLD)->>'cashier_id')::uuid, (to_jsonb(OLD)->>'created_by')::uuid) THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Only admins can delete or restore records';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.enforce_month_lock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_date DATE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_date := OLD.txn_date;
  ELSE
    v_date := COALESCE(NEW.txn_date, OLD.txn_date);
    -- also block moving a row INTO a closed month
    IF OLD.txn_date IS DISTINCT FROM NEW.txn_date
       AND public.is_month_closed(NEW.txn_date) THEN
      RAISE EXCEPTION 'MONTH_CLOSED: cannot move record into a closed month (%).', to_char(NEW.txn_date,'YYYY-MM');
    END IF;
  END IF;

  IF v_date IS NOT NULL AND public.is_month_closed(v_date) THEN
    RAISE EXCEPTION 'MONTH_CLOSED: % is inside a closed month (%). Reopen the month to make changes.',
      TG_TABLE_NAME, to_char(v_date,'YYYY-MM');
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.enforce_sales_delivery_limits() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _u uuid := auth.uid();
BEGIN
  IF _u IS NULL OR NOT public.has_sales_delivery_role(_u) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_TABLE_NAME = 'shop_entries' THEN
    IF COALESCE(NEW.entry_type, OLD.entry_type) = 'withdraw' THEN
      RAISE EXCEPTION 'Sales & Delivery role cannot manage withdraw entries';
    END IF;
  END IF;
  IF TG_OP IN ('UPDATE','DELETE') THEN
    IF OLD.txn_date < CURRENT_DATE THEN
      RAISE EXCEPTION 'Sales & Delivery role cannot modify transactions older than today';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.ensure_app_settings() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  INSERT INTO public.app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
$$;

CREATE FUNCTION public.ensure_employee_wallet() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO public.employee_wallets(employee_id) VALUES (NEW.id) ON CONFLICT (employee_id) DO NOTHING;
  RETURN NEW;
END $$;

CREATE FUNCTION public.fifo_add_layer(_product uuid, _owner_type text, _owner_id uuid, _qty numeric, _unit_cost numeric, _source_type text, _source_ref uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
  RETURN v_id;
END $$;

CREATE FUNCTION public.fifo_consume(_product uuid, _owner_type text, _owner_id uuid, _qty numeric, _ref_type text, _ref_id uuid, _line_key text, _allow_negative boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_remaining numeric := _qty;
  v_layers    jsonb := '[]'::jsonb;
  v_total     numeric := 0;
  r           record;
  v_take      numeric;
BEGIN
  IF _qty IS NULL OR _qty <= 0 THEN
    RETURN jsonb_build_object('total_cost', 0, 'layers', '[]'::jsonb);
  END IF;

  FOR r IN
    SELECT id, available_qty, unit_cost
    FROM public.inventory_layers
    WHERE product_id = _product
      AND owner_type = _owner_type
      AND owner_id IS NOT DISTINCT FROM _owner_id
      AND available_qty > 0
    ORDER BY purchase_date ASC, id ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_take := LEAST(r.available_qty, v_remaining);
    UPDATE public.inventory_layers
       SET available_qty = available_qty - v_take
     WHERE id = r.id;

    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       running_available, ref_type, ref_id, ref_line_key, created_by)
    VALUES (r.id, _product, _owner_type, _owner_id, -v_take, r.unit_cost,
            r.available_qty - v_take, _ref_type, _ref_id, _line_key, auth.uid());

    v_layers := v_layers || jsonb_build_object(
      'layer_id', r.id, 'qty', v_take, 'unit_cost', r.unit_cost);
    v_total := v_total + v_take * r.unit_cost;
    v_remaining := v_remaining - v_take;
  END LOOP;

  IF v_remaining > 0 THEN
    IF NOT _allow_negative THEN
      RAISE EXCEPTION 'Insufficient stock available.' USING ERRCODE='P0001';
    END IF;
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       ref_type, ref_id, ref_line_key, shortage, created_by)
    VALUES (NULL, _product, _owner_type, _owner_id, -v_remaining, 0,
            _ref_type, _ref_id, _line_key, true, auth.uid());
    v_layers := v_layers || jsonb_build_object(
      'layer_id', NULL, 'qty', v_remaining, 'unit_cost', 0, 'shortage', true);
  END IF;

  RETURN jsonb_build_object('total_cost', v_total, 'layers', v_layers);
END $$;

CREATE FUNCTION public.fifo_restore_return(_sale_table text, _sale_id uuid, _product_id uuid, _name text, _qty numeric, _ref_type text, _ref_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  snap        record;
  layer_ent   jsonb;
  new_layers  jsonb;
  v_remaining numeric := _qty;
  v_take      numeric;
  v_layer_id  uuid;
  v_layer_qty numeric;
  v_layer_cost numeric;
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
      END IF;

      IF v_layer_qty - v_take > 0 THEN
        new_layers := new_layers || jsonb_build_object(
          'layer_id', v_layer_id,
          'qty', v_layer_qty - v_take,
          'unit_cost', v_layer_cost);
      END IF;
      v_remaining := v_remaining - v_take;
    END LOOP;

    UPDATE public.sale_line_costs
       SET layers_used = new_layers,
           fifo_cost = COALESCE((
             SELECT SUM((e->>'qty')::numeric * (e->>'unit_cost')::numeric)
             FROM jsonb_array_elements(new_layers) e
           ), 0)
     WHERE id = snap.id;
  END LOOP;
END $$;

CREATE FUNCTION public.fifo_reverse_ref(_ref_type text, _ref_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE m record;
BEGIN
  FOR m IN
    SELECT * FROM public.inventory_movements
    WHERE ref_type = _ref_type AND ref_id = _ref_id AND qty < 0
      AND layer_id IS NOT NULL
    ORDER BY created_at DESC, id DESC
  LOOP
    UPDATE public.inventory_layers
       SET available_qty = available_qty + (-m.qty)
     WHERE id = m.layer_id;
    INSERT INTO public.inventory_movements
      (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
       ref_type, ref_id, ref_line_key, created_by)
    VALUES (m.layer_id, m.product_id, m.owner_type, m.owner_id,
            -m.qty, m.unit_cost,
            _ref_type || '_reverse', _ref_id, m.ref_line_key, auth.uid());
  END LOOP;

  -- Zero out layers created by this ref (purchase, transfer_in, etc.)
  UPDATE public.inventory_layers
     SET available_qty = 0
   WHERE source_ref_id = _ref_id
     AND source_type <> 'opening';

  -- Purge invoice snapshots
  DELETE FROM public.sale_line_costs WHERE sale_id = _ref_id;
END $$;

CREATE FUNCTION public.fifo_sales_return_items_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_sale_id uuid;
BEGIN
  SELECT sale_id INTO v_sale_id
  FROM public.sales_returns WHERE id = NEW.return_id;

  IF v_sale_id IS NOT NULL AND NEW.qty > 0 THEN
    PERFORM public.fifo_restore_return(
      'shop_sales', v_sale_id, NEW.product_id, NEW.name,
      NEW.qty, 'sale_return', NEW.return_id);
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.fifo_salesman_sales_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  item jsonb; pid uuid; q numeric; price numeric; nm text; lk text;
  idx int := 0; res jsonb; cost numeric;
  sid uuid := COALESCE(NEW.salesman_id, OLD.salesman_id);
  old_active boolean := (TG_OP <> 'INSERT'
                         AND OLD.status <> 'cancelled'
                         AND COALESCE(OLD.is_deleted,false) = false);
  new_active boolean := (TG_OP <> 'DELETE'
                         AND NEW.status <> 'cancelled'
                         AND COALESCE(NEW.is_deleted,false) = false);
  items_changed boolean := (TG_OP = 'UPDATE' AND OLD.items::text <> NEW.items::text);
BEGIN
  IF TG_OP = 'DELETE' OR (old_active AND (NOT new_active OR items_changed)) THEN
    PERFORM public.fifo_reverse_ref('salesman_sale', OLD.id);
  END IF;

  IF new_active AND (TG_OP = 'INSERT' OR NOT old_active OR items_changed) THEN
    FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      idx   := idx + 1;
      pid   := NULLIF(item->>'product_id','')::uuid;
      q     := COALESCE((item->>'qty')::numeric, 0);
      price := COALESCE((item->>'price')::numeric, 0);
      nm    := item->>'name';
      lk    := idx::text || ':' || COALESCE(pid::text, nm, '');

      IF q > 0 THEN
        IF pid IS NOT NULL THEN
          res := public.fifo_consume(pid, 'salesman', sid, q,
                                     'salesman_sale', NEW.id, lk, false);
        ELSE
          res := jsonb_build_object('total_cost', 0, 'layers', '[]'::jsonb);
        END IF;
        cost := COALESCE((res->>'total_cost')::numeric, 0);
        INSERT INTO public.sale_line_costs
          (sale_table, sale_id, line_key, product_id, qty,
           selling_price, fifo_cost, profit, layers_used)
        VALUES ('salesman_sales', NEW.id, lk, pid, q,
                price, cost, price * q - cost, COALESCE(res->'layers','[]'::jsonb))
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
END $$;

CREATE FUNCTION public.fifo_salesman_stock_return_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  r record; v_remaining numeric; v_take numeric; v_new_layer uuid;
BEGIN
  IF NEW.status = 'received' AND OLD.status <> 'received' THEN
    v_remaining := NEW.quantity;
    FOR r IN
      SELECT id, available_qty, unit_cost, purchase_date
      FROM public.inventory_layers
      WHERE product_id = NEW.product_id
        AND owner_type = 'salesman' AND owner_id = NEW.salesman_id
        AND available_qty > 0
      ORDER BY purchase_date ASC, id ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;
      v_take := LEAST(r.available_qty, v_remaining);
      UPDATE public.inventory_layers
         SET available_qty = available_qty - v_take
       WHERE id = r.id;
      INSERT INTO public.inventory_movements
        (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
         ref_type, ref_id, created_by)
      VALUES (r.id, NEW.product_id, 'salesman', NEW.salesman_id,
              -v_take, r.unit_cost, 'salesman_stock_return', NEW.id, auth.uid());

      INSERT INTO public.inventory_layers
        (product_id, owner_type, owner_id, purchase_date, unit_cost,
         original_qty, available_qty, source_type, source_ref_id)
      VALUES (NEW.product_id, 'shop', NULL, r.purchase_date,
              r.unit_cost, v_take, v_take, 'transfer_in', NEW.id)
      RETURNING id INTO v_new_layer;

      INSERT INTO public.inventory_movements
        (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
         ref_type, ref_id, created_by)
      VALUES (v_new_layer, NEW.product_id, 'shop', NULL,
              v_take, r.unit_cost, 'salesman_stock_return', NEW.id, auth.uid());
      v_remaining := v_remaining - v_take;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.fifo_shop_purchases_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  item jsonb; pid uuid; q numeric; cost numeric;
  old_active boolean := (TG_OP <> 'INSERT'
                         AND OLD.status = 'completed'
                         AND COALESCE(OLD.is_deleted,false) = false);
  new_active boolean := (TG_OP <> 'DELETE'
                         AND NEW.status = 'completed'
                         AND COALESCE(NEW.is_deleted,false) = false);
  items_changed boolean := (TG_OP = 'UPDATE' AND OLD.items::text <> NEW.items::text);
BEGIN
  IF TG_OP = 'DELETE' OR (old_active AND (NOT new_active OR items_changed)) THEN
    PERFORM public.fifo_reverse_ref('shop_purchase', OLD.id);
  END IF;

  IF new_active AND (TG_OP = 'INSERT' OR NOT old_active OR items_changed) THEN
    FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      pid  := NULLIF(item->>'product_id','')::uuid;
      q    := COALESCE((item->>'qty')::numeric, 0);
      cost := COALESCE((item->>'price')::numeric, 0);
      IF pid IS NOT NULL AND q > 0 THEN
        PERFORM public.fifo_add_layer(pid, 'shop', NULL, q, cost, 'purchase', NEW.id);
      END IF;
    END LOOP;
  END IF;

  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.fifo_shop_sales_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  item jsonb; pid uuid; q numeric; price numeric; nm text; lk text;
  idx int := 0; res jsonb; cost numeric;
  v_mode text;
  v_allow_negative boolean;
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
  END IF;

  IF new_active AND (TG_OP = 'INSERT' OR NOT old_active OR items_changed) THEN
    FOR item IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      idx   := idx + 1;
      pid   := NULLIF(item->>'product_id','')::uuid;
      q     := COALESCE((item->>'qty')::numeric, 0);
      price := COALESCE((item->>'price')::numeric, 0);
      nm    := item->>'name';
      lk    := idx::text || ':' || COALESCE(pid::text, nm, '');

      IF q > 0 THEN
        IF pid IS NOT NULL THEN
          res := public.fifo_consume(pid, 'shop', NULL, q,
                                     'shop_sale', NEW.id, lk, v_allow_negative);
        ELSE
          res := jsonb_build_object('total_cost', 0, 'layers', '[]'::jsonb);
        END IF;
        cost := COALESCE((res->>'total_cost')::numeric, 0);
        INSERT INTO public.sale_line_costs
          (sale_table, sale_id, line_key, product_id, qty,
           selling_price, fifo_cost, profit, layers_used)
        VALUES ('shop_sales', NEW.id, lk, pid, q,
                price, cost, price * q - cost, COALESCE(res->'layers','[]'::jsonb))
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
END $$;

CREATE FUNCTION public.fifo_stock_transfer_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  it record; r record;
  v_remaining numeric; v_take numeric; v_new_layer uuid;
  is_accept boolean := NEW.status IN ('accepted','completed','received')
                       AND OLD.status NOT IN ('accepted','completed','received');
  is_revert boolean := OLD.status IN ('accepted','completed','received')
                       AND NEW.status NOT IN ('accepted','completed','received');
BEGIN
  IF is_revert THEN
    PERFORM public.fifo_reverse_ref('stock_transfer', OLD.id);
  END IF;

  IF is_accept THEN
    FOR it IN
      SELECT * FROM public.stock_transfer_items WHERE transfer_id = NEW.id
    LOOP
      v_remaining := it.qty;
      FOR r IN
        SELECT id, available_qty, unit_cost, purchase_date
        FROM public.inventory_layers
        WHERE product_id = it.product_id
          AND owner_type = 'shop' AND owner_id IS NULL
          AND available_qty > 0
        ORDER BY purchase_date ASC, id ASC
        FOR UPDATE
      LOOP
        EXIT WHEN v_remaining <= 0;
        v_take := LEAST(r.available_qty, v_remaining);
        UPDATE public.inventory_layers
           SET available_qty = available_qty - v_take
         WHERE id = r.id;
        INSERT INTO public.inventory_movements
          (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
           ref_type, ref_id, created_by)
        VALUES (r.id, it.product_id, 'shop', NULL, -v_take, r.unit_cost,
                'stock_transfer', NEW.id, auth.uid());

        INSERT INTO public.inventory_layers
          (product_id, owner_type, owner_id, purchase_date, unit_cost,
           original_qty, available_qty, source_type, source_ref_id)
        VALUES (it.product_id, 'salesman', NEW.salesman_id, r.purchase_date,
                r.unit_cost, v_take, v_take, 'transfer_in', NEW.id)
        RETURNING id INTO v_new_layer;

        INSERT INTO public.inventory_movements
          (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
           ref_type, ref_id, created_by)
        VALUES (v_new_layer, it.product_id, 'salesman', NEW.salesman_id,
                v_take, r.unit_cost, 'stock_transfer', NEW.id, auth.uid());

        v_remaining := v_remaining - v_take;
      END LOOP;

      IF v_remaining > 0 THEN
        -- Shop layers insufficient: fall back to declared purchase price
        INSERT INTO public.inventory_layers
          (product_id, owner_type, owner_id, purchase_date, unit_cost,
           original_qty, available_qty, source_type, source_ref_id)
        VALUES (it.product_id, 'salesman', NEW.salesman_id, now(),
                COALESCE(it.purchase_price, 0),
                v_remaining, v_remaining, 'transfer_in', NEW.id)
        RETURNING id INTO v_new_layer;
        INSERT INTO public.inventory_movements
          (layer_id, product_id, owner_type, owner_id, qty, unit_cost,
           ref_type, ref_id, shortage, created_by)
        VALUES (v_new_layer, it.product_id, 'salesman', NEW.salesman_id,
                v_remaining, COALESCE(it.purchase_price, 0),
                'stock_transfer', NEW.id, true, auth.uid());
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END $$;

CREATE FUNCTION public.find_login_email(_identifier text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT email FROM public.profiles
  WHERE _identifier IS NOT NULL AND length(trim(_identifier)) > 0
    AND COALESCE(is_disabled, false) = false
    AND (
      lower(email) = lower(trim(_identifier))
      OR lower(username) = lower(trim(_identifier))
      OR mobile = trim(_identifier)
      OR (
        length(regexp_replace(trim(_identifier), '\D', '', 'g')) > 0
        AND regexp_replace(coalesce(mobile,''), '\D', '', 'g') = regexp_replace(trim(_identifier), '\D', '', 'g')
      )
    )
  LIMIT 1;
$$;

CREATE FUNCTION public.gs_capture_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v jsonb; k text; r text; op text; u uuid;
BEGIN
 v:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 op:=CASE TG_OP WHEN 'INSERT' THEN 'Create' WHEN 'DELETE' THEN 'Delete' ELSE 'Update' END;
 SELECT key_column INTO k FROM public.gs_sync_sources WHERE table_name=TG_TABLE_NAME;
 r:=v->>k;
 IF r IS NULL THEN RAISE EXCEPTION 'Missing registered sync identity for %',TG_TABLE_NAME; END IF;
 INSERT INTO public.gs_sync_jobs(user_id,source_table,record_id,transaction_number,operation,next_attempt_at)
 SELECT user_id,TG_TABLE_NAME,r,coalesce(v->>'invoice_number',v->>'invoice_no',v->>'transfer_no',v->>'return_number',v->>'order_number',v->>'reference_number'),op,CASE WHEN sync_immediate THEN now() ELSE date_trunc('hour',now())+interval '1 hour' END
 FROM public.gs_sync_targets WHERE enabled AND NOT report_only AND spreadsheet_id IS NOT NULL AND ((op='Create' AND sync_create) OR (op='Update' AND sync_update) OR (op='Delete' AND sync_delete)) AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin'));
 IF TG_TABLE_NAME IN ('shop_entries','shops','cashiers') THEN
 FOR u IN SELECT user_id FROM public.gs_sync_targets WHERE enabled AND report_only AND spreadsheet_id IS NOT NULL AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin')) ORDER BY user_id LOOP
 PERFORM public.gs_queue_shop_report(u);
 END LOOP;
 END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION public.gs_capture_stock_inventory() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE u uuid;
BEGIN
 FOR u IN SELECT user_id FROM gs_sync_targets WHERE enabled AND stock_inventory_enabled AND spreadsheet_id IS NOT NULL AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) ORDER BY user_id LOOP
 PERFORM gs_queue_stock_inventory(u);
 END LOOP;
 RETURN NULL;
END $$;

CREATE FUNCTION public.gs_capture_wholesale_summary() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE u uuid; v jsonb; rid text;
BEGIN
 v:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 rid:=CASE WHEN TG_TABLE_NAME='shop_sales' THEN v->>'id' WHEN TG_TABLE_NAME='pos_payments' THEN coalesce(v->>'sale_id','wholesale-invoice-summary') ELSE 'wholesale-invoice-summary' END;
 FOR u IN SELECT user_id FROM gs_sync_targets WHERE enabled AND wholesale_summary_enabled AND spreadsheet_id IS NOT NULL AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) ORDER BY user_id LOOP
 PERFORM gs_queue_wholesale_summary(u,rid,CASE TG_OP WHEN 'INSERT' THEN 'Create' WHEN 'DELETE' THEN 'Delete' ELSE CASE WHEN v->>'is_deleted'='true' THEN 'Delete' ELSE 'Update' END END);
 END LOOP;
 RETURN NULL;
END $$;

CREATE FUNCTION public.gs_claim(_lease uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE t public.gs_sync_targets; src text; result jsonb;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets x WHERE enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM public.app_user_connections c WHERE c.user_id=x.user_id AND c.connector_id='google_sheets') AND ((initial_requested AND NOT report_only) OR EXISTS(SELECT 1 FROM public.gs_sync_jobs j WHERE j.user_id=x.user_id AND (NOT x.report_only OR (j.source_table='shops' AND j.record_id='shop-daily-report')) AND ((status='pending' AND next_attempt_at<=now()) OR (status='failed' AND auto_retry AND next_attempt_at<=now()) OR status='processing'))) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE public.gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND (NOT t.report_only OR (source_table='shops' AND record_id='shop-daily-report'));
 SELECT source_table INTO src FROM public.gs_sync_jobs WHERE user_id=t.user_id AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() AND (NOT t.report_only OR (source_table='shops' AND record_id='shop-daily-report')) ORDER BY id LIMIT 1;
 IF src IS NULL THEN RETURN jsonb_build_object('target',to_jsonb(t),'source',NULL,'jobs','[]'::jsonb,'backfill',true); END IF;
 WITH chosen AS (SELECT id FROM public.gs_sync_jobs WHERE user_id=t.user_id AND source_table=src AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() AND (NOT t.report_only OR record_id='shop-daily-report') ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE public.gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',CASE WHEN t.report_only THEN jsonb_build_object('table_name','shops','title','Shop Daily Report','columns','[]'::jsonb,'key_column','id') ELSE (SELECT to_jsonb(s) FROM public.gs_sync_sources s WHERE s.table_name=src) END,'jobs',result,'backfill',false);
END $$;

CREATE FUNCTION public.gs_claim_shop_report(_lease uuid, _user uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE t public.gs_sync_targets; result jsonb;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets x WHERE user_id=_user AND report_only AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM public.app_user_connections c WHERE c.user_id=x.user_id AND c.connector_id='google_sheets') FOR UPDATE SKIP LOCKED;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=_user;
 UPDATE public.gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=_user AND status='processing' AND source_table='shops' AND record_id='shop-daily-report';
 WITH chosen AS (SELECT id FROM public.gs_sync_jobs WHERE user_id=_user AND source_table='shops' AND record_id='shop-daily-report' AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE public.gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 IF jsonb_array_length(result)=0 THEN UPDATE public.gs_sync_targets SET lease_id=NULL,lease_until=NULL WHERE user_id=_user; RETURN NULL; END IF;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name','shops','title','Shop Daily Report','columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $$;

CREATE FUNCTION public.gs_claim_stock_inventory(_lease uuid, _user uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE t gs_sync_targets; result jsonb;
BEGIN
 SELECT * INTO t FROM gs_sync_targets x WHERE (_user IS NULL OR user_id=_user) AND stock_inventory_enabled AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM app_user_connections c WHERE c.user_id=x.user_id AND c.connector_id='google_sheets') AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=x.user_id AND j.worksheet_name='Wholesale Stock Inventory' AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND worksheet_name='Wholesale Stock Inventory';
 WITH chosen AS (SELECT id FROM gs_sync_jobs WHERE user_id=t.user_id AND source_table='shop_products' AND worksheet_name='Wholesale Stock Inventory' AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name','shop_products','title','Wholesale Stock Inventory','columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $$;

CREATE FUNCTION public.gs_claim_wholesale_summary(_lease uuid, _user uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE t gs_sync_targets; result jsonb;
BEGIN
 SELECT * INTO t FROM gs_sync_targets x WHERE (_user IS NULL OR user_id=_user) AND wholesale_summary_enabled AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM app_user_connections c WHERE c.user_id=x.user_id AND c.connector_id='google_sheets') AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=x.user_id AND j.worksheet_name='Wholesale Invoice Summary' AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND worksheet_name='Wholesale Invoice Summary';
 WITH chosen AS (SELECT id FROM gs_sync_jobs WHERE user_id=t.user_id AND source_table='shop_sales' AND worksheet_name='Wholesale Invoice Summary' AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name','shop_sales','title','Wholesale Invoice Summary','columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $$;

CREATE FUNCTION public.gs_consume_report_ticket(_token text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE u uuid;
BEGIN
 IF length(_token)<>72 THEN RETURN NULL; END IF;
 UPDATE public.gs_report_delivery_tickets SET consumed_at=now() WHERE token_hash=encode(sha256(convert_to(_token,'UTF8')),'hex') AND consumed_at IS NULL AND expires_at>now() RETURNING user_id INTO u;
 RETURN u;
END $$;

CREATE FUNCTION public.gs_control(_user uuid, _action text, _job bigint DEFAULT NULL::bigint) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE t public.gs_sync_targets;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets WHERE user_id=_user FOR UPDATE;
 IF NOT (public.has_role(_user,'admin') OR public.has_role(_user,'super_admin')) THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
 IF t.lease_until>now() THEN RAISE EXCEPTION 'A synchronization batch is running. Try again shortly.'; END IF;
 IF _action='pause' THEN UPDATE public.gs_sync_targets SET paused=true WHERE user_id=_user;
 ELSIF _action='resume' THEN UPDATE public.gs_sync_targets SET paused=false,next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='initial' THEN
 IF t.spreadsheet_id IS NULL THEN RAISE EXCEPTION 'Choose a spreadsheet first'; END IF;
 UPDATE public.gs_sync_targets SET initial_requested=true,initial_completed=false,initial_source=0,initial_cursor=NULL,next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='retry' THEN
 UPDATE public.gs_sync_jobs SET status='pending',auto_retry=true,next_attempt_at=now() WHERE user_id=_user AND id=_job AND status='failed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Failed synchronization job not found'; END IF;
 UPDATE public.gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='retry_all' THEN
 UPDATE public.gs_sync_jobs SET status='pending',auto_retry=true,next_attempt_at=now() WHERE user_id=_user AND status='failed';
 IF NOT FOUND THEN RAISE EXCEPTION 'No failed synchronization jobs to retry'; END IF;
 UPDATE public.gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='reconnecting' THEN
 UPDATE public.gs_sync_targets SET reconnect_required=true WHERE user_id=_user;
 ELSIF _action='stop' THEN
 UPDATE public.gs_sync_targets SET enabled=false,paused=true WHERE user_id=_user;
 ELSE RAISE EXCEPTION 'Unknown synchronization control'; END IF;
END $$;

CREATE FUNCTION public.gs_dispatch_shop_report() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE u uuid; token text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM public.gs_sync_targets t WHERE t.report_only AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.spreadsheet_id IS NOT NULL AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (public.has_role(t.user_id,'admin') OR public.has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM public.gs_sync_jobs j WHERE j.user_id=t.user_id AND j.source_table='shops' AND j.record_id='shop-daily-report' AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) AND NOT EXISTS(SELECT 1 FROM public.gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO public.gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://finalshriah.lovable.app/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
 DELETE FROM public.gs_report_delivery_tickets WHERE expires_at<now()-interval '1 day';
END $$;

CREATE FUNCTION public.gs_dispatch_stock_inventory() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE u uuid; token text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM gs_sync_targets t WHERE t.stock_inventory_enabled AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (has_role(t.user_id,'admin') OR has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name='Wholesale Stock Inventory' AND j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) AND NOT EXISTS(SELECT 1 FROM gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://finalshriah.lovable.app/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
END $$;

CREATE FUNCTION public.gs_dispatch_wholesale_summary() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE u uuid; token text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM gs_sync_targets t WHERE t.wholesale_summary_enabled AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (has_role(t.user_id,'admin') OR has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name='Wholesale Invoice Summary' AND j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) AND NOT EXISTS(SELECT 1 FROM gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://finalshriah.lovable.app/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
END $$;

CREATE FUNCTION public.gs_finish(_user uuid, _lease uuid, _ok boolean, _error text, _retry boolean, _next timestamp with time zone, _reconnect boolean, _status integer DEFAULT NULL::integer, _code text DEFAULT NULL::text, _worksheet text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE sid text;
BEGIN
 SELECT spreadsheet_id INTO sid FROM public.gs_sync_targets WHERE user_id=_user AND lease_id=_lease AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Expired sync lease'; END IF;
 UPDATE public.gs_sync_jobs SET status=CASE WHEN _ok THEN 'successful' ELSE 'failed' END,
  error=CASE WHEN _ok THEN NULL ELSE left(_error,4000) END,
  error_status=CASE WHEN _ok THEN NULL ELSE _status END,
  error_code=CASE WHEN _ok THEN NULL ELSE left(_code,200) END,
  spreadsheet_id=sid, worksheet_name=coalesce(_worksheet,worksheet_name),
  first_failed_at=CASE WHEN _ok THEN first_failed_at ELSE coalesce(first_failed_at,now()) END,
  last_attempt_at=now(),
  auto_retry=_retry,next_attempt_at=_next,completed_at=CASE WHEN _ok THEN now() ELSE NULL END,lease_id=NULL
 WHERE user_id=_user AND lease_id=_lease;
 UPDATE public.gs_sync_targets SET lease_id=NULL,lease_until=NULL,reconnect_required=_reconnect,next_attempt_at=CASE WHEN _ok THEN now() ELSE _next END,last_success_at=CASE WHEN _ok THEN now() ELSE last_success_at END WHERE user_id=_user AND lease_id=_lease;
END $$;

CREATE FUNCTION public.gs_queue_shop_report(_user uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 PERFORM 1 FROM public.gs_sync_targets WHERE user_id=_user AND report_only FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Shop report mode is not enabled'; END IF;
 UPDATE public.gs_sync_targets SET report_revision=report_revision+1,next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO public.gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name)
 SELECT _user,'shops','shop-daily-report','Update','Shop Daily Report'
 WHERE NOT EXISTS(SELECT 1 FROM public.gs_sync_jobs WHERE user_id=_user AND record_id='shop-daily-report' AND source_table='shops' AND status='pending');
END $$;

CREATE FUNCTION public.gs_queue_stock_inventory(_user uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 PERFORM 1 FROM gs_sync_targets WHERE user_id=_user AND stock_inventory_enabled FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Stock inventory synchronization is not enabled'; END IF;
 UPDATE gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name)
 SELECT _user,'shop_products','wholesale-stock-inventory','Update','Wholesale Stock Inventory'
 WHERE NOT EXISTS(SELECT 1 FROM gs_sync_jobs WHERE user_id=_user AND worksheet_name='Wholesale Stock Inventory' AND status='pending');
END $$;

CREATE FUNCTION public.gs_queue_wholesale_summary(_user uuid, _record text DEFAULT 'wholesale-invoice-summary'::text, _operation text DEFAULT 'Update'::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 PERFORM 1 FROM gs_sync_targets WHERE user_id=_user AND wholesale_summary_enabled FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Wholesale summary is not enabled'; END IF;
 UPDATE gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name,transaction_number)
 SELECT _user,'shop_sales',_record,_operation,'Wholesale Invoice Summary',(SELECT invoice_number::text FROM shop_sales WHERE id::text=_record)
 WHERE NOT EXISTS(SELECT 1 FROM gs_sync_jobs WHERE user_id=_user AND source_table='shop_sales' AND record_id=_record AND worksheet_name='Wholesale Invoice Summary' AND status='pending');
END $$;

CREATE FUNCTION public.gs_read_records(_source text, _ids text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE s public.gs_sync_sources; a jsonb; v jsonb; result jsonb:='{}'::jsonb; shopname text; creator text; supplier text; customer text; employee text; product text;
BEGIN
 SELECT * INTO s FROM public.gs_sync_sources WHERE table_name=_source;
 IF s.table_name IS NULL OR cardinality(_ids)>50 THEN RAISE EXCEPTION 'Invalid source or batch'; END IF;
 EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(q)),''[]''::jsonb) FROM public.%I q WHERE %I::text=ANY($1)',s.table_name,s.key_column) INTO a USING _ids;
 FOR v IN SELECT value FROM jsonb_array_elements(a) LOOP
 shopname:=NULL;creator:=NULL;supplier:=NULL;customer:=NULL;employee:=NULL;product:=NULL;
 SELECT name INTO shopname FROM public.shops WHERE id::text=v->>'shop_id';
 SELECT full_name INTO creator FROM public.profiles WHERE id::text=coalesce(v->>'created_by',v->>'actor',v->>'user_id',v->>'salesman_id');
 SELECT name INTO supplier FROM public.purchaser_companies WHERE id::text=v->>'company_id';
 SELECT name INTO employee FROM public.employees WHERE id::text=v->>'employee_id';
 IF _source LIKE 'website_%' THEN SELECT name INTO customer FROM public.website_customers WHERE id::text=v->>'customer_id';
 ELSIF _source LIKE 'salesman_%' THEN SELECT name INTO customer FROM public.parties WHERE id::text=v->>'customer_id';
 ELSE SELECT name INTO customer FROM public.pos_customers WHERE id::text=v->>'customer_id'; END IF;
 SELECT name INTO product FROM public.shop_products WHERE id::text=v->>'product_id';
 result:=result || jsonb_build_object(v->>s.key_column,v || jsonb_build_object('erp_shop_name',shopname,'erp_created_by_name',creator,'erp_supplier_name',coalesce(supplier,v->>'supplier_name'),'erp_customer_name',coalesce(customer,v->>'customer_name'),'erp_employee_name',employee,'erp_product_name',product));
 END LOOP;
 RETURN result;
END $_$;

CREATE FUNCTION public.gs_report_job_wakeup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 IF NEW.source_table='shops' AND NEW.record_id='shop-daily-report' AND NEW.status IN ('pending','failed','successful') AND EXISTS(SELECT 1 FROM public.gs_sync_targets WHERE user_id=NEW.user_id AND report_only) THEN
 BEGIN PERFORM public.gs_dispatch_shop_report(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Shop report wakeup could not be dispatched; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION public.gs_seed_next_page(_user uuid, _lease uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE t public.gs_sync_targets; s public.gs_sync_sources; a jsonb; v jsonb; last_id text; n integer:=0; iterations integer:=0;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets WHERE user_id=_user AND lease_id=_lease AND lease_until>now() FOR UPDATE;
 IF t.user_id IS NULL OR NOT t.initial_requested THEN RAISE EXCEPTION 'Invalid sync lease'; END IF;
 LOOP
 SELECT * INTO s FROM public.gs_sync_sources ORDER BY table_name OFFSET t.initial_source LIMIT 1;
 IF s.table_name IS NULL THEN UPDATE public.gs_sync_targets SET initial_requested=false,initial_completed=true,lease_id=NULL,lease_until=NULL WHERE user_id=_user; RETURN n; END IF;
 EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(q)),''[]''::jsonb) FROM (SELECT * FROM public.%I WHERE ($1 IS NULL OR %I::text>$1) ORDER BY %I::text LIMIT 200) q',s.table_name,s.key_column,s.key_column) INTO a USING t.initial_cursor;
 FOR v IN SELECT value FROM jsonb_array_elements(a) LOOP
 last_id:=v->>s.key_column;
 INSERT INTO public.gs_sync_jobs(user_id,source_table,record_id,transaction_number,operation) SELECT _user,s.table_name,last_id,coalesce(v->>'invoice_number',v->>'invoice_no',v->>'transfer_no',v->>'return_number',v->>'order_number'),'Initial' WHERE NOT EXISTS(SELECT 1 FROM public.gs_sync_jobs WHERE user_id=_user AND source_table=s.table_name AND record_id=last_id AND status IN ('pending','processing'));
 n:=n+1;
 END LOOP;
 IF jsonb_array_length(a)<200 THEN t.initial_source:=t.initial_source+1;t.initial_cursor:=NULL; ELSE t.initial_cursor:=last_id; END IF;
 UPDATE public.gs_sync_targets SET initial_source=t.initial_source,initial_cursor=t.initial_cursor WHERE user_id=_user;
 iterations:=iterations+1;
 EXIT WHEN n>0 OR iterations>=15;
 END LOOP;
 UPDATE public.gs_sync_targets SET lease_id=NULL,lease_until=NULL WHERE user_id=_user AND lease_id=_lease;
 RETURN n;
END $_$;

CREATE FUNCTION public.gs_shop_report_snapshot() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
 SELECT jsonb_build_object(
 'shops',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'is_deleted',is_deleted) ORDER BY name,id),'[]'::jsonb) FROM public.shops),
 'cashiers',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'shop_id',shop_id,'is_deleted',is_deleted) ORDER BY name,id),'[]'::jsonb) FROM public.cashiers),
 'entries',(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY txn_date,shop_id,cashier_id,id),'[]'::jsonb) FROM (SELECT id,shop_id,cashier_id,txn_date,entry_type,pos_sale,cash_sale,bank_sale,credit_sale,due_receivable,difference,purchase_amount,expense_amount,withdraw_amount FROM public.shop_entries WHERE NOT is_deleted) e));
$$;

CREATE FUNCTION public.gs_stock_inventory_snapshot() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'purchase_price',coalesce(purchase_price,0),'sale_price',coalesce(price,0),'stock',coalesce(stock,0),'stock_value',coalesce(stock,0)*coalesce(purchase_price,0)) ORDER BY name,id),'[]'::jsonb) FROM shop_products WHERE NOT coalesce(is_deleted,false);
$$;

CREATE FUNCTION public.gs_stock_inventory_wakeup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 IF NEW.worksheet_name='Wholesale Stock Inventory' AND NEW.status IN ('pending','failed','successful') THEN
 BEGIN PERFORM gs_dispatch_stock_inventory(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Stock inventory wakeup failed; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION public.gs_wholesale_job_wakeup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 IF NEW.worksheet_name='Wholesale Invoice Summary' AND NEW.status IN ('pending','failed','successful') THEN
 BEGIN PERFORM gs_dispatch_wholesale_summary(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Wholesale wakeup failed; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION public.gs_wholesale_summary_snapshot() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
 SELECT jsonb_build_object(
 'customers',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY name,id),'[]'::jsonb) FROM (SELECT c.id,c.name,c.created_at,c.opening_due,b.current_due AS erp_current_due,b.total_paid AS erp_total_paid,b.total_sales AS erp_total_sales FROM pos_customers c CROSS JOIN LATERAL pos_customer_balance(c.id)b WHERE NOT c.is_deleted)x),
 'invoices',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY created_at,id),'[]'::jsonb) FROM (SELECT s.id,s.invoice_number,s.customer_id,coalesce(c.name,nullif(s.customer_name,''),'Walk-in') customer_name,s.created_at,s.txn_date,s.subtotal,s.discount,s.tax,s.total,s.paid_amount,s.due_amount,s.payment_method,s.status,coalesce(p.full_name,'Unassigned') salesman_name FROM shop_sales s LEFT JOIN pos_customers c ON c.id=s.customer_id LEFT JOIN profiles p ON p.id=s.created_by WHERE NOT coalesce(s.is_deleted,false) AND coalesce(s.status,'')<>'cancelled')x),
 'payments',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY created_at,id),'[]'::jsonb) FROM (SELECT pp.id,pp.customer_id,coalesce(c.name,'Unknown customer') customer_name,pp.created_at,pp.notes,pp.amount,pp.allocated_amount,pp.method,pp.txn_date,pp.sale_id,pp.wh_expense_id,pp.kind FROM pos_payments pp LEFT JOIN pos_customers c ON c.id=pp.customer_id WHERE pp.kind<>'sale_partial' AND (pp.kind<>'payment_in' OR pp.sale_id IS NULL OR NOT EXISTS(SELECT 1 FROM shop_sales s WHERE s.id=pp.sale_id AND coalesce(s.is_deleted,false))))x),
 'allocations',(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.created_at,a.id),'[]'::jsonb) FROM pos_payment_allocations a JOIN pos_customers c ON c.id=a.customer_id WHERE NOT c.is_deleted));
$$;

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  user_count INT;
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)), NEW.email);
  SELECT count(*) INTO user_count FROM auth.users;
  IF user_count = 1 THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin');
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'staff');
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE FUNCTION public.has_sales_delivery_role(_user uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _user IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role::text = 'sales_delivery')
    AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role::text IN ('admin','super_admin'));
$$;

CREATE FUNCTION public.inspect_module_deletion_scope(_tables text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE allowed text[] := ARRAY['shops','cashiers','shop_sales','shop_purchases','shop_orders','wholesale_expenses','pos_payments','pt_entries','pt_daily_ledgers','pt_ledger_closings','pt_entry_attachments','employees','employee_entries','employee_expenses','employee_wallets','company_transactions','company_opening_balances','vault_documents','vault_transactions','vault_document_versions','price_compare_products','price_compare_records']; t text; n bigint; r record; join_sql text; links bigint; records jsonb := '[]'; deps jsonb := '[]'; triggers jsonb; schema_items jsonb;
BEGIN
IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')) THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
IF coalesce(array_length(_tables,1),0)=0 OR NOT (_tables <@ allowed) OR (SELECT count(*) FROM unnest(_tables)) <> (SELECT count(DISTINCT x) FROM unnest(_tables) x) THEN RAISE EXCEPTION 'Invalid module scope'; END IF;
FOREACH t IN ARRAY _tables LOOP
EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
records := records || jsonb_build_array(jsonb_build_object('source',t,'count',n));
END LOOP;
FOR r IN SELECT c.*, child.relname child_name, child_ns.nspname child_schema, parent.relname parent_name FROM pg_constraint c JOIN pg_class child ON child.oid=c.conrelid JOIN pg_namespace child_ns ON child_ns.oid=child.relnamespace JOIN pg_class parent ON parent.oid=c.confrelid JOIN pg_namespace parent_ns ON parent_ns.oid=parent.relnamespace WHERE c.contype='f' AND parent_ns.nspname='public' AND parent.relname=ANY(_tables) LOOP
SELECT string_agg(format('ch.%I = pa.%I',ca.attname,pa.attname),' AND ' ORDER BY ck.ordinality) INTO join_sql FROM unnest(r.conkey) WITH ORDINALITY ck(attnum,ordinality) JOIN unnest(r.confkey) WITH ORDINALITY pk(attnum,ordinality) ON ck.ordinality=pk.ordinality JOIN pg_attribute ca ON ca.attrelid=r.conrelid AND ca.attnum=ck.attnum JOIN pg_attribute pa ON pa.attrelid=r.confrelid AND pa.attnum=pk.attnum;
EXECUTE format('SELECT count(*) FROM %I.%I ch JOIN public.%I pa ON %s',r.child_schema,r.child_name,r.parent_name,join_sql) INTO links;
deps := deps || jsonb_build_array(jsonb_build_object('constraint',r.conname,'child',r.child_name,'childSchema',r.child_schema,'parent',r.parent_name,'definition',pg_get_constraintdef(r.oid),'referencingRows',links,'outsideScope',r.child_schema<>'public' OR NOT(r.child_name=ANY(_tables))));
END LOOP;
SELECT coalesce(jsonb_agg(jsonb_build_object('table',cl.relname,'name',tr.tgname,'definition',pg_get_triggerdef(tr.oid)) ORDER BY cl.relname,tr.tgname),'[]') INTO triggers FROM pg_trigger tr JOIN pg_class cl ON cl.oid=tr.tgrelid JOIN pg_namespace ns ON ns.oid=cl.relnamespace WHERE ns.nspname='public' AND cl.relname=ANY(_tables) AND NOT tr.tgisinternal;
SELECT coalesce(jsonb_agg(jsonb_build_object('table',cl.relname,'name',c.conname,'definition',pg_get_constraintdef(c.oid)) ORDER BY cl.relname,c.conname),'[]') INTO schema_items FROM pg_constraint c JOIN pg_class cl ON cl.oid=c.conrelid JOIN pg_namespace ns ON ns.oid=cl.relnamespace WHERE ns.nspname='public' AND cl.relname=ANY(_tables);
RETURN jsonb_build_object('records',records,'dependencies',deps,'triggers',triggers,'schemaFingerprint',md5(schema_items::text || triggers::text || (SELECT coalesce(jsonb_agg(d - 'referencingRows' ORDER BY d->>'constraint'),'[]')::text FROM jsonb_array_elements(deps) d)),'checkedAt',clock_timestamp());
END $$;

CREATE FUNCTION public.invoice_next_numbers() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'inv', (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM public.zatca_inv_no_seq),
    'cn',  (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM public.zatca_cn_no_seq),
    'dn',  (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM public.zatca_dn_no_seq))
$$;

CREATE FUNCTION public.invoice_settings_audit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE o jsonb := to_jsonb(OLD) - 'updated_at' - 'updated_by'; n jsonb := to_jsonb(NEW) - 'updated_at' - 'updated_by'; k text; s text[] := '{}'; lbl text;
BEGIN
  IF o = n THEN RETURN NEW; END IF;
  FOR k IN SELECT key FROM jsonb_each(n) LOOP
    IF o->k IS DISTINCT FROM n->k THEN
      lbl := CASE
        WHEN TG_TABLE_NAME = 'zatca_seller_profile' THEN 'Business Information Updated'
        WHEN k = 'default_format' THEN 'Default Invoice Changed: ' || CASE o->>k WHEN 'a4' THEN 'A4' ELSE '88mm by AM' END || ' → ' || CASE n->>k WHEN 'a4' THEN 'A4' ELSE '88mm by AM' END
        WHEN k = 'show_old_balance' THEN 'Old Balance Display ' || CASE WHEN (n->>k)::boolean THEN 'Enabled' ELSE 'Disabled' END
        WHEN k IN ('show_total_outstanding','old_balance_label','outstanding_label') THEN 'Customer Balance Settings Updated'
        WHEN k = 'a4_columns' THEN 'A4 Column Settings Updated'
        WHEN k = 'am80_fields' THEN '88mm by AM Field Settings Updated'
        WHEN k LIKE 'footer%' OR k = 'show_footer' THEN 'Footer Updated'
        WHEN k IN ('inv_prefix','cn_prefix','dn_prefix','number_digits','year_in_number') THEN 'Invoice Numbering Updated'
        WHEN k IN ('payment_terms_days','payment_instructions','bank_name','bank_account_name','iban','default_note','default_terms') THEN 'Payments & Terms Updated'
        WHEN k = 'a4' THEN 'A4 Design Updated'
        WHEN TG_TABLE_NAME = 'zatca_egs' THEN 'ZATCA Connection Changed'
        ELSE 'Invoice Settings Updated' END;
      IF NOT lbl = ANY(s) THEN s := s || lbl; END IF;
    END IF;
  END LOOP;
  INSERT INTO public.zatca_events(invoice_id, event, status, detail, created_by)
  VALUES (NULL, 'settings_changed', TG_TABLE_NAME, jsonb_build_object('summary', to_jsonb(s), 'old', o, 'new', n), auth.uid());
  RETURN NEW;
END $$;

CREATE FUNCTION public.is_month_closed(_d date) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.monthly_closings
    WHERE status = 'closed'
      AND month = date_trunc('month', _d)::date
  );
$$;

CREATE FUNCTION public.is_public_shop_order_backorder(_items jsonb) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  item jsonb;
  product_id_text text;
  product_id_value uuid;
  qty_value numeric;
  product_stock numeric;
  has_backorder boolean := false;
BEGIN
  IF jsonb_typeof(_items) <> 'array' THEN
    RETURN false;
  END IF;

  FOR item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    product_id_text := coalesce(item->>'id', item->>'product_id', '');
    IF product_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RETURN false;
    END IF;

    product_id_value := product_id_text::uuid;
    qty_value := coalesce(NULLIF(item->>'qty', '')::numeric, 0);

    SELECT coalesce(p.stock, 0)
      INTO product_stock
    FROM public.shop_products p
    WHERE p.id = product_id_value
      AND coalesce(p.is_visible, false) = true
      AND coalesce(p.is_deleted, false) = false;

    IF NOT FOUND THEN
      RETURN false;
    END IF;

    IF qty_value > greatest(product_stock, 0) THEN
      has_backorder := true;
    END IF;
  END LOOP;

  RETURN has_backorder;
EXCEPTION
  WHEN others THEN
    RETURN false;
END;
$_$;

CREATE FUNCTION public.is_soft_deletable_table(_table_name text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _table_name = ANY (ARRAY[
    'transactions','shop_entries','warehouse_ledger','warehouse_items',
    'ai_scans','categories','sub_categories','parties','cashiers','shops',
    'employees','employee_entries','employee_expenses',
    'shop_sales','shop_purchases','shop_orders','shop_products','pos_customers',
    'vault_documents','vault_transactions'
  ]);
$$;

CREATE FUNCTION public.is_valid_public_shop_order(_customer_name text, _customer_mobile text, _customer_address text, _items jsonb, _total numeric, _status public.shop_order_status, _notes text, _admin_notes text, _is_deleted boolean) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  item jsonb;
  product_id_text text;
  product_id_value uuid;
  qty_text text;
  price_text text;
  qty_value numeric;
  price_value numeric;
  product_stock numeric;
  expected_total numeric := 0;
  settings jsonb := '{}'::jsonb;
  show_out_of_stock boolean := false;
  allow_backorder boolean := false;
  backorder_unlimited boolean := false;
  backorder_max_qty numeric := 0;
  has_backorder boolean := false;
BEGIN
  SELECT coalesce(ws.settings, '{}'::jsonb)
    INTO settings
  FROM public.website_settings ws
  WHERE ws.id = 1;

  show_out_of_stock := coalesce((settings->>'showOutOfStock')::boolean, true);
  allow_backorder := coalesce((settings->>'allowBackorder')::boolean, false);
  backorder_unlimited := coalesce((settings->>'backorderUnlimited')::boolean, false);
  backorder_max_qty := greatest(1, coalesce(nullif(settings->>'backorderMaxQty', '')::numeric, 5));

  IF length(trim(coalesce(_customer_name, ''))) NOT BETWEEN 1 AND 100 THEN
    RETURN false;
  END IF;

  IF length(trim(coalesce(_customer_mobile, ''))) NOT BETWEEN 4 AND 20 THEN
    RETURN false;
  END IF;

  IF trim(coalesce(_customer_mobile, '')) !~ '^[0-9+() -]{4,20}$' THEN
    RETURN false;
  END IF;

  IF length(coalesce(_customer_address, '')) > 500 THEN
    RETURN false;
  END IF;

  IF length(coalesce(_notes, '')) > 1000 THEN
    RETURN false;
  END IF;

  IF coalesce(length(trim(coalesce(_admin_notes, ''))), 0) > 0 THEN
    RETURN false;
  END IF;

  IF _status::text NOT IN ('pending', 'backorder') THEN
    RETURN false;
  END IF;

  IF coalesce(_is_deleted, false) <> false THEN
    RETURN false;
  END IF;

  IF coalesce(_total, 0) <= 0 THEN
    RETURN false;
  END IF;

  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) NOT BETWEEN 1 AND 100 THEN
    RETURN false;
  END IF;

  FOR item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    IF jsonb_typeof(item) <> 'object' THEN
      RETURN false;
    END IF;

    product_id_text := coalesce(item->>'id', item->>'product_id', '');
    IF product_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RETURN false;
    END IF;
    product_id_value := product_id_text::uuid;

    IF length(trim(coalesce(item->>'name', ''))) NOT BETWEEN 1 AND 250 THEN
      RETURN false;
    END IF;

    qty_text := coalesce(item->>'qty', '');
    price_text := coalesce(item->>'price', '');

    IF qty_text !~ '^\d+(\.\d{1,3})?$' OR price_text !~ '^\d+(\.\d{1,2})?$' THEN
      RETURN false;
    END IF;

    qty_value := qty_text::numeric;
    price_value := price_text::numeric;

    IF qty_value <= 0 OR qty_value > 10000 OR price_value < 0 THEN
      RETURN false;
    END IF;

    SELECT coalesce(p.stock, 0)
      INTO product_stock
    FROM public.shop_products p
    WHERE p.id = product_id_value
      AND coalesce(p.is_visible, false) = true
      AND coalesce(p.is_deleted, false) = false;

    IF NOT FOUND THEN
      RETURN false;
    END IF;

    IF qty_value > greatest(product_stock, 0) THEN
      has_backorder := true;
      IF NOT (show_out_of_stock AND allow_backorder) THEN
        RETURN false;
      END IF;
      IF NOT backorder_unlimited AND qty_value > backorder_max_qty THEN
        RETURN false;
      END IF;
    END IF;

    expected_total := expected_total + (qty_value * price_value);
  END LOOP;

  IF has_backorder AND _status::text <> 'backorder' THEN
    RETURN false;
  END IF;

  IF NOT has_backorder AND _status::text <> 'pending' THEN
    RETURN false;
  END IF;

  IF abs(expected_total - _total) > 0.05 THEN
    RETURN false;
  END IF;

  RETURN true;
EXCEPTION
  WHEN others THEN
    RETURN false;
END;
$_$;

CREATE FUNCTION public.log_entity_changes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_changes jsonb := '{}'::jsonb;
  v_action text := 'update';
  k text;
  v_old jsonb;
  v_new jsonb;
  v_user uuid := auth.uid();
BEGIN
  v_old := to_jsonb(OLD);
  v_new := to_jsonb(NEW);

  IF (v_old ? 'is_deleted') AND (v_new ? 'is_deleted')
     AND (v_old->>'is_deleted') IS DISTINCT FROM (v_new->>'is_deleted') THEN
    v_action := CASE WHEN (v_new->>'is_deleted')::boolean THEN 'soft_delete' ELSE 'restore' END;
  END IF;

  FOR k IN SELECT jsonb_object_keys(v_new) LOOP
    IF k IN ('updated_at','created_at','deleted_at','deleted_by') THEN
      CONTINUE;
    END IF;
    IF (v_old->k) IS DISTINCT FROM (v_new->k) THEN
      v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('from', v_old->k, 'to', v_new->k));
    END IF;
  END LOOP;

  IF v_changes = '{}'::jsonb AND v_action = 'update' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.entity_history (entity_type, entity_id, action, changes, changed_by)
  VALUES (TG_TABLE_NAME, NEW.id, v_action, v_changes, v_user);
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.log_entity_creation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_user uuid := auth.uid();
  v_new jsonb := to_jsonb(NEW);
  v_snapshot jsonb := '{}'::jsonb;
  v_fields text[] := ARRAY[
    'amount','type','entry_type','category','subcategory','txn_date','payment_method',
    'cashier','cashier_id','shop_id','name','phone','address','party_name','party_type',
    'party_id','cash_sale','pos_sale','bank_sale','credit_sale','difference',
    'purchase_amount','withdraw_amount','expense_amount','payment_status','paid_amount',
    'remaining_due','product_name','quantity','purchase_price','status','notes',
    'employee_id','customer_id','invoice_number','total','kind','method','month','sku','barcode',
    'source','sale_id','supplier_name','customer_name','discount','tax'
  ];
  k text;
BEGIN
  -- Skip trigger-derived rows so we don't double-log a single user action
  IF TG_TABLE_NAME = 'transactions' AND (v_new->>'source') IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'pos_payments' AND (v_new->>'sale_id') IS NOT NULL THEN
    RETURN NEW;
  END IF;

  FOREACH k IN ARRAY v_fields LOOP
    IF v_new ? k AND (v_new->k) IS NOT NULL AND (v_new->>k) <> '' THEN
      v_snapshot := v_snapshot || jsonb_build_object(k, jsonb_build_object('from', null, 'to', v_new->k));
    END IF;
  END LOOP;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES (TG_TABLE_NAME, NEW.id, 'create', v_snapshot, v_user);
  RETURN NEW;
END $$;

CREATE FUNCTION public.log_wh_expense() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.next_salesman_invoice_number(_salesman_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_code text;
  v_prefix text;
  v_seq integer;
BEGIN
  SELECT COALESCE(NULLIF(regexp_replace(upper(coalesce(employee_id,'')), '[^A-Z0-9]', '', 'g'),''),
                  upper(substring(replace(_salesman_id::text,'-',''), 1, 6)))
    INTO v_code
    FROM public.profiles WHERE id = _salesman_id;
  IF v_code IS NULL THEN v_code := 'SM'; END IF;
  v_prefix := 'SM-' || v_code || '-';

  PERFORM pg_advisory_xact_lock(hashtext('salesman_invoice:' || _salesman_id::text));
  SELECT COALESCE(MAX((regexp_replace(invoice_number, '^' || v_prefix, ''))::int), 0) + 1
    INTO v_seq
    FROM public.salesman_sales
   WHERE salesman_id = _salesman_id
     AND invoice_number ~ ('^' || v_prefix || '\d+$');
  RETURN v_prefix || lpad(v_seq::text, 6, '0');
END $_$;

CREATE FUNCTION public.next_stock_transfer_no() RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_today TEXT := to_char(now(), 'YYYYMMDD');
  v_seq INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('stock_transfer_no:' || v_today));
  SELECT COALESCE(MAX((regexp_replace(transfer_no, '^ST-\d{8}-', ''))::int), 0) + 1
    INTO v_seq
    FROM public.stock_transfers
   WHERE transfer_no LIKE 'ST-' || v_today || '-%';
  RETURN 'ST-' || v_today || '-' || lpad(v_seq::text, 4, '0');
END $$;

CREATE FUNCTION public.pc_can_access(_user uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN public.rba_controlled(_user) THEN public.rba_has(_user, 'price_compare.view')
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role <> 'viewer') END;
$$;

CREATE FUNCTION public.pc_products_creator_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.user_id := COALESCE(auth.uid(), NEW.user_id);
    NEW.created_at := now();
    SELECT COALESCE(NULLIF(full_name,''), email) INTO NEW.created_by_name FROM public.profiles WHERE id = NEW.user_id;
    SELECT string_agg(role::text, ', ' ORDER BY role::text) INTO NEW.created_by_role FROM public.user_roles WHERE user_id = NEW.user_id;
  ELSE
    NEW.user_id := OLD.user_id;
    NEW.created_at := OLD.created_at;
    NEW.created_by_name := OLD.created_by_name;
    NEW.created_by_role := OLD.created_by_role;
  END IF;
  RETURN NEW;
END $$;
