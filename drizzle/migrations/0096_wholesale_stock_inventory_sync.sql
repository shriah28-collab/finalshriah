ALTER TABLE public.gs_sync_targets ADD COLUMN stock_inventory_enabled boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.gs_stock_inventory_snapshot() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'purchase_price',coalesce(purchase_price,0),'sale_price',coalesce(price,0),'stock',coalesce(stock,0),'stock_value',coalesce(stock,0)*coalesce(purchase_price,0)) ORDER BY name,id),'[]'::jsonb) FROM shop_products WHERE NOT coalesce(is_deleted,false);
$$;
REVOKE ALL ON FUNCTION public.gs_stock_inventory_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_stock_inventory_snapshot() TO service_role;
CREATE FUNCTION public.gs_queue_stock_inventory(_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM gs_sync_targets WHERE user_id=_user AND stock_inventory_enabled FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Stock inventory synchronization is not enabled'; END IF;
 UPDATE gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name)
 SELECT _user,'shop_products','wholesale-stock-inventory','Update','Wholesale Stock Inventory'
 WHERE NOT EXISTS(SELECT 1 FROM gs_sync_jobs WHERE user_id=_user AND worksheet_name='Wholesale Stock Inventory' AND status='pending');
END $$;
REVOKE ALL ON FUNCTION public.gs_queue_stock_inventory(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_queue_stock_inventory(uuid) TO service_role;
CREATE FUNCTION public.gs_capture_stock_inventory() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid;
BEGIN
 FOR u IN SELECT user_id FROM gs_sync_targets WHERE enabled AND stock_inventory_enabled AND spreadsheet_id IS NOT NULL AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) ORDER BY user_id LOOP
 PERFORM gs_queue_stock_inventory(u);
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_capture_stock_inventory() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_capture_stock_inventory() TO service_role;
CREATE TRIGGER gs_stock_inventory_product AFTER INSERT OR UPDATE OR DELETE ON public.shop_products FOR EACH ROW EXECUTE FUNCTION public.gs_capture_stock_inventory();
CREATE TRIGGER gs_stock_inventory_layer AFTER INSERT OR UPDATE OR DELETE ON public.inventory_layers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_stock_inventory();
CREATE FUNCTION public.gs_claim_stock_inventory(_lease uuid,_user uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t gs_sync_targets; result jsonb;
BEGIN
 SELECT * INTO t FROM gs_sync_targets x WHERE (_user IS NULL OR user_id=_user) AND stock_inventory_enabled AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM app_user_connections c WHERE c.user_id=x.user_id AND c.connector_id='google_sheets') AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=x.user_id AND j.worksheet_name='Wholesale Stock Inventory' AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND worksheet_name='Wholesale Stock Inventory';
 WITH chosen AS (SELECT id FROM gs_sync_jobs WHERE user_id=t.user_id AND source_table='shop_products' AND worksheet_name='Wholesale Stock Inventory' AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name','shop_products','title','Wholesale Stock Inventory','columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $$;
REVOKE ALL ON FUNCTION public.gs_claim_stock_inventory(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_claim_stock_inventory(uuid,uuid) TO service_role;
CREATE FUNCTION public.gs_dispatch_stock_inventory() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid; token text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM gs_sync_targets t WHERE t.stock_inventory_enabled AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (has_role(t.user_id,'admin') OR has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name='Wholesale Stock Inventory' AND j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) AND NOT EXISTS(SELECT 1 FROM gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://finalshriah.lovable.app/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.gs_dispatch_stock_inventory() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_dispatch_stock_inventory() TO service_role;
CREATE FUNCTION public.gs_stock_inventory_wakeup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.worksheet_name='Wholesale Stock Inventory' AND NEW.status IN ('pending','failed','successful') THEN
 BEGIN PERFORM gs_dispatch_stock_inventory(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Stock inventory wakeup failed; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_stock_inventory_wakeup() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_stock_inventory_wakeup() TO service_role;
CREATE TRIGGER gs_stock_inventory_event_wakeup AFTER INSERT OR UPDATE OF status,next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION public.gs_stock_inventory_wakeup();