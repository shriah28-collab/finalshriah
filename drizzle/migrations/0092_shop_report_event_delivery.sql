CREATE TABLE public.gs_report_delivery_tickets (token_hash text PRIMARY KEY, user_id uuid NOT NULL, expires_at timestamptz NOT NULL, consumed_at timestamptz);
GRANT ALL ON public.gs_report_delivery_tickets TO service_role;
ALTER TABLE public.gs_report_delivery_tickets ENABLE ROW LEVEL SECURITY;
CREATE INDEX gs_report_delivery_tickets_owner ON public.gs_report_delivery_tickets(user_id,expires_at);
CREATE FUNCTION public.gs_consume_report_ticket(_token text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid;
BEGIN
 IF length(_token)<>72 THEN RETURN NULL; END IF;
 UPDATE public.gs_report_delivery_tickets SET consumed_at=now() WHERE token_hash=encode(sha256(convert_to(_token,'UTF8')),'hex') AND consumed_at IS NULL AND expires_at>now() RETURNING user_id INTO u;
 RETURN u;
END $$;
REVOKE ALL ON FUNCTION public.gs_consume_report_ticket(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_consume_report_ticket(text) TO service_role;
CREATE FUNCTION public.gs_dispatch_shop_report() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
REVOKE ALL ON FUNCTION public.gs_dispatch_shop_report() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_dispatch_shop_report() TO service_role;
CREATE FUNCTION public.gs_report_job_wakeup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.source_table='shops' AND NEW.record_id='shop-daily-report' AND NEW.status IN ('pending','failed','successful') AND EXISTS(SELECT 1 FROM public.gs_sync_targets WHERE user_id=NEW.user_id AND report_only) THEN
 BEGIN PERFORM public.gs_dispatch_shop_report(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Shop report wakeup could not be dispatched; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_report_job_wakeup() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_report_job_wakeup() TO service_role;
CREATE TRIGGER gs_report_event_wakeup AFTER INSERT OR UPDATE OF status,next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION public.gs_report_job_wakeup();
CREATE FUNCTION public.gs_claim_shop_report(_lease uuid,_user uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
REVOKE ALL ON FUNCTION public.gs_claim_shop_report(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_claim_shop_report(uuid,uuid) TO service_role;