-- Monthly Snapshot used today's stock and dues for every month. This returns the wholesale
-- stock value and customer receivable as they were at the end of a given (Riyadh) date.
-- Stock = current stock minus stock movements recorded after that date.
-- Receivable = opening dues + dues of sales up to that date (allocations after the date added back)
--              minus customer payments up to that date not yet allocated at that time.
CREATE OR REPLACE FUNCTION public.wholesale_value_asof(_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $b$
DECLARE cutoff timestamptz := ((_to + 1)::timestamp AT TIME ZONE 'Asia/Riyadh'); st numeric; opening numeric; dues numeric; pays numeric;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin')) THEN
    RAISE EXCEPTION 'Admins only';
  END IF;
  SELECT coalesce(sum(greatest(0, coalesce(p.stock,0) - coalesce(m.q,0)) * greatest(0, coalesce(p.purchase_price,0))),0) INTO st
    FROM public.shop_products p
    LEFT JOIN (SELECT product_id, sum(qty) q FROM public.inventory_movements WHERE created_at >= cutoff GROUP BY 1) m ON m.product_id = p.id
    WHERE coalesce(p.is_deleted,false)=false;
  SELECT coalesce(sum(opening_due),0) INTO opening FROM public.pos_customers WHERE coalesce(is_active,true) AND coalesce(is_deleted,false)=false;
  SELECT coalesce(sum(s.due_amount
      + coalesce((SELECT sum(a.amount) FROM public.pos_payment_allocations a WHERE a.sale_id=s.id AND a.reversed_at IS NULL AND a.created_at >= cutoff),0)
      - coalesce((SELECT sum(a.amount) FROM public.pos_payment_allocations a WHERE a.sale_id=s.id AND a.reversed_at IS NOT NULL AND a.reversed_at >= cutoff AND a.created_at < cutoff),0)),0) INTO dues
    FROM public.shop_sales s WHERE coalesce(s.is_deleted,false)=false AND coalesce(s.status,'')<>'cancelled' AND s.txn_date <= _to;
  SELECT coalesce(sum(greatest(0, pp.amount - coalesce((SELECT sum(a.amount) FROM public.pos_payment_allocations a WHERE a.payment_id=pp.id AND a.created_at < cutoff AND (a.reversed_at IS NULL OR a.reversed_at >= cutoff)),0))),0) INTO pays
    FROM public.pos_payments pp WHERE pp.kind='payment_in' AND pp.txn_date <= _to;
  RETURN jsonb_build_object('current_stock', st, 'receivable', greatest(0, opening + dues - pays), 'as_of', _to);
END $b$;
REVOKE ALL ON FUNCTION public.wholesale_value_asof(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wholesale_value_asof(date) TO authenticated;
