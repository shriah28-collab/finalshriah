-- 0103: Shop Daily Report gets Total Delivery + Delivery Amount (per shop/day) and re-syncs when a delivery changes.
CREATE OR REPLACE FUNCTION public.gs_shop_report_snapshot() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object(
 'shops',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'is_deleted',is_deleted) ORDER BY name,id),'[]'::jsonb) FROM public.shops),
 'cashiers',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'shop_id',shop_id,'is_deleted',is_deleted) ORDER BY name,id),'[]'::jsonb) FROM public.cashiers),
 'entries',(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY txn_date,shop_id,cashier_id,id),'[]'::jsonb) FROM (SELECT id,shop_id,cashier_id,txn_date,entry_type,pos_sale,cash_sale,bank_sale,credit_sale,due_receivable,difference,purchase_amount,expense_amount,withdraw_amount FROM public.shop_entries WHERE NOT is_deleted) e),
 'deliveries',(SELECT coalesce(jsonb_agg(jsonb_build_object('shop_id',d.shop_id,'entry_date',to_char(d.entry_date,'YYYY-MM-DD'),'total_count',coalesce(d.total_count,0),'total_amount',coalesce(d.total_amount,0)) ORDER BY d.entry_date,d.shop_id,d.id),'[]'::jsonb) FROM public.shop_deliveries d));
$$;
REVOKE ALL ON FUNCTION public.gs_shop_report_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_shop_report_snapshot() TO service_role;

CREATE OR REPLACE FUNCTION public.gs_capture_shop_delivery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid;
BEGIN
 FOR u IN SELECT user_id FROM public.gs_sync_targets WHERE enabled AND report_only AND spreadsheet_id IS NOT NULL AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin')) ORDER BY user_id LOOP
  PERFORM public.gs_queue_shop_report(u);
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_capture_shop_delivery() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS gs_shop_report_deliveries ON public.shop_deliveries;
CREATE TRIGGER gs_shop_report_deliveries AFTER INSERT OR UPDATE OR DELETE ON public.shop_deliveries FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_shop_delivery();
