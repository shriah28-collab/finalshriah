-- Adds the 7th extra report worksheet: Shop Deliveries (one row per delivery man per day).
-- Titles now come from one function so claim / dispatch / wake-up never drift apart.
CREATE OR REPLACE FUNCTION public.gs_extra_titles() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=public AS $$
SELECT ARRAY['Purchase Tax VAT','Daily Closing Report','Monthly Summary','Employee Statements','Wallet Transactions','Company Transactions','Shop Deliveries'];
$$;
GRANT EXECUTE ON FUNCTION public.gs_extra_titles() TO service_role;

CREATE OR REPLACE FUNCTION public.gs_extra_title(_key text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
SELECT CASE _key WHEN 'purchase_tax' THEN 'Purchase Tax VAT' WHEN 'daily_closing' THEN 'Daily Closing Report' WHEN 'monthly_summary' THEN 'Monthly Summary' WHEN 'employee_statements' THEN 'Employee Statements' WHEN 'my_wallet' THEN 'Wallet Transactions' WHEN 'company_txn' THEN 'Company Transactions' WHEN 'shop_delivery' THEN 'Shop Deliveries' END;
$$;
CREATE OR REPLACE FUNCTION public.gs_extra_source(_key text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
SELECT CASE _key WHEN 'purchase_tax' THEN 'pt_entries' WHEN 'daily_closing' THEN 'daily_closings' WHEN 'monthly_summary' THEN 'shop_entries' WHEN 'employee_statements' THEN 'employee_entries' WHEN 'my_wallet' THEN 'employee_expenses' WHEN 'company_txn' THEN 'company_transactions' WHEN 'shop_delivery' THEN 'shops' END; -- shop_deliveries is not a registered gs_sync_sources table (FK), so its jobs use 'shops'
$$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname='gs_extra_snapshot_v1') THEN ALTER FUNCTION public.gs_extra_snapshot(text) RENAME TO gs_extra_snapshot_v1; END IF;
END $$;
REVOKE ALL ON FUNCTION public.gs_extra_snapshot_v1(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_extra_snapshot_v1(text) TO service_role;
CREATE OR REPLACE FUNCTION public.gs_extra_snapshot(_key text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb;
BEGIN
 IF _key='shop_delivery' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(d.id::text||'|'||x.ord,to_char(d.entry_date,'YYYY-MM-DD'),coalesce(s.name,'Unknown shop'),coalesce(x.l->>'name',''),coalesce((x.l->>'count')::numeric,0),round(CASE WHEN coalesce(d.total_count,0)>0 THEN coalesce((x.l->>'count')::numeric,0)*coalesce(d.total_amount,0)/d.total_count ELSE 0 END,2),coalesce(d.notes,'')) ORDER BY d.entry_date DESC,s.name,x.ord,d.id),'[]'::jsonb) INTO r
  FROM shop_deliveries d LEFT JOIN shops s ON s.id=d.shop_id CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.lines)='array' THEN d.lines ELSE '[]'::jsonb END) WITH ORDINALITY x(l,ord);
  RETURN r;
 END IF;
 RETURN gs_extra_snapshot_v1(_key);
END $$;
REVOKE ALL ON FUNCTION public.gs_extra_snapshot(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_extra_snapshot(text) TO service_role;

CREATE TRIGGER gs_extra_shop_deliveries AFTER INSERT OR UPDATE OR DELETE ON public.shop_deliveries FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('shop_delivery');
CREATE TRIGGER gs_extra_shops_deliveries AFTER UPDATE OR DELETE ON public.shops FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('shop_delivery');

CREATE OR REPLACE FUNCTION public.gs_claim_extra_report(_lease uuid,_user uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t gs_sync_targets; result jsonb; titles text[]:=gs_extra_titles(); ttl text;
BEGIN
 SELECT * INTO t FROM gs_sync_targets x WHERE (_user IS NULL OR user_id=_user) AND cardinality(extra_reports)>0 AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=x.user_id AND j.worksheet_name=ANY(titles) AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 SELECT j.worksheet_name INTO ttl FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name=ANY(titles) AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing') ORDER BY j.id LIMIT 1;
 UPDATE gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND worksheet_name=ttl;
 WITH chosen AS (SELECT id FROM gs_sync_jobs WHERE user_id=t.user_id AND worksheet_name=ttl AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 IF jsonb_array_length(result)=0 THEN UPDATE gs_sync_targets SET lease_id=NULL,lease_until=NULL WHERE user_id=t.user_id; RETURN NULL; END IF;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name',(SELECT source_table FROM gs_sync_jobs WHERE id=(result->0->>'id')::bigint),'title',ttl,'columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $$;

CREATE OR REPLACE FUNCTION public.gs_dispatch_extra_report() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid; token text; titles text[]:=gs_extra_titles();
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM gs_sync_targets t WHERE cardinality(t.extra_reports)>0 AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (has_role(t.user_id,'admin') OR has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name=ANY(titles) AND j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) AND NOT EXISTS(SELECT 1 FROM gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
  token:=gen_random_uuid()::text||gen_random_uuid()::text;
  INSERT INTO gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
  PERFORM net.http_post(url:='https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.gs_extra_report_wakeup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.worksheet_name=ANY(gs_extra_titles()) AND NEW.status IN ('pending','failed','successful') THEN
  BEGIN PERFORM gs_dispatch_extra_report(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Extra report wakeup failed; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $$;
