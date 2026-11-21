ALTER TABLE public.gs_sync_targets ADD COLUMN wholesale_summary_enabled boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.gs_queue_wholesale_summary(_user uuid,_record text DEFAULT 'wholesale-invoice-summary',_operation text DEFAULT 'Update') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM gs_sync_targets WHERE user_id=_user AND wholesale_summary_enabled FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Wholesale summary is not enabled'; END IF;
 UPDATE gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name,transaction_number)
 SELECT _user,'shop_sales',_record,_operation,'Wholesale Invoice Summary',(SELECT invoice_number::text FROM shop_sales WHERE id::text=_record)
 WHERE NOT EXISTS(SELECT 1 FROM gs_sync_jobs WHERE user_id=_user AND source_table='shop_sales' AND record_id=_record AND worksheet_name='Wholesale Invoice Summary' AND status='pending');
END $$;
REVOKE ALL ON FUNCTION public.gs_queue_wholesale_summary(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_queue_wholesale_summary(uuid,text,text) TO service_role;
CREATE FUNCTION public.gs_capture_wholesale_summary() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid; v jsonb; rid text;
BEGIN
 v:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 rid:=CASE WHEN TG_TABLE_NAME='shop_sales' THEN v->>'id' WHEN TG_TABLE_NAME='pos_payments' THEN coalesce(v->>'sale_id','wholesale-invoice-summary') ELSE 'wholesale-invoice-summary' END;
 FOR u IN SELECT user_id FROM gs_sync_targets WHERE enabled AND wholesale_summary_enabled AND spreadsheet_id IS NOT NULL AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) ORDER BY user_id LOOP
 PERFORM gs_queue_wholesale_summary(u,rid,CASE TG_OP WHEN 'INSERT' THEN 'Create' WHEN 'DELETE' THEN 'Delete' ELSE CASE WHEN v->>'is_deleted'='true' THEN 'Delete' ELSE 'Update' END END);
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_capture_wholesale_summary() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_capture_wholesale_summary() TO service_role;
CREATE TRIGGER gs_wholesale_summary_change AFTER INSERT OR UPDATE OR DELETE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();
CREATE TRIGGER gs_wholesale_summary_customer AFTER INSERT OR UPDATE OR DELETE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();
CREATE TRIGGER gs_wholesale_summary_payment AFTER INSERT OR UPDATE OR DELETE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();
CREATE TRIGGER gs_wholesale_summary_creator AFTER UPDATE OF full_name ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.gs_capture_wholesale_summary();
CREATE FUNCTION public.gs_wholesale_summary_snapshot() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT jsonb_build_object(
 'customers',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name,id),'[]'::jsonb) FROM pos_customers WHERE NOT is_deleted),
 'invoices',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY txn_date,id),'[]'::jsonb) FROM (
 SELECT s.id,s.invoice_number,s.customer_id,coalesce(c.name,nullif(s.customer_name,''),'Walk-in') AS customer_name,s.txn_date,s.subtotal,s.discount,s.tax,s.total,s.paid_amount,s.due_amount,s.payment_method,s.status,coalesce(p.full_name,'Unassigned') AS salesman_name
 FROM shop_sales s LEFT JOIN pos_customers c ON c.id=s.customer_id LEFT JOIN profiles p ON p.id=s.created_by WHERE NOT s.is_deleted AND s.status<>'cancelled') x));
$$;
REVOKE ALL ON FUNCTION public.gs_wholesale_summary_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_wholesale_summary_snapshot() TO service_role;
CREATE FUNCTION public.gs_claim_wholesale_summary(_lease uuid,_user uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t gs_sync_targets; result jsonb;
BEGIN
 SELECT * INTO t FROM gs_sync_targets x WHERE (_user IS NULL OR user_id=_user) AND wholesale_summary_enabled AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM app_user_connections c WHERE c.user_id=x.user_id AND c.connector_id='google_sheets') AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=x.user_id AND j.worksheet_name='Wholesale Invoice Summary' AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND worksheet_name='Wholesale Invoice Summary';
 WITH chosen AS (SELECT id FROM gs_sync_jobs WHERE user_id=t.user_id AND source_table='shop_sales' AND worksheet_name='Wholesale Invoice Summary' AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name','shop_sales','title','Wholesale Invoice Summary','columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $$;
REVOKE ALL ON FUNCTION public.gs_claim_wholesale_summary(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_claim_wholesale_summary(uuid,uuid) TO service_role;
CREATE FUNCTION public.gs_dispatch_wholesale_summary() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid; token text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM gs_sync_targets t WHERE t.wholesale_summary_enabled AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (has_role(t.user_id,'admin') OR has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name='Wholesale Invoice Summary' AND j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) AND NOT EXISTS(SELECT 1 FROM gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://finalshriah.lovable.app/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.gs_dispatch_wholesale_summary() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_dispatch_wholesale_summary() TO service_role;
CREATE FUNCTION public.gs_wholesale_job_wakeup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.worksheet_name='Wholesale Invoice Summary' AND NEW.status IN ('pending','failed','successful') THEN
 BEGIN PERFORM gs_dispatch_wholesale_summary(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Wholesale wakeup failed; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_wholesale_job_wakeup() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_wholesale_job_wakeup() TO service_role;
CREATE TRIGGER gs_wholesale_event_wakeup AFTER INSERT OR UPDATE OF status,next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION public.gs_wholesale_job_wakeup();