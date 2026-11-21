ALTER TABLE public.gs_sync_targets ADD COLUMN report_only boolean NOT NULL DEFAULT false, ADD COLUMN report_revision bigint NOT NULL DEFAULT 0;
CREATE FUNCTION public.gs_queue_shop_report(_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.gs_sync_targets WHERE user_id=_user AND report_only FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Shop report mode is not enabled'; END IF;
 UPDATE public.gs_sync_targets SET report_revision=report_revision+1,next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO public.gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name)
 SELECT _user,'shops','shop-daily-report','Update','Shop Daily Report'
 WHERE NOT EXISTS(SELECT 1 FROM public.gs_sync_jobs WHERE user_id=_user AND record_id='shop-daily-report' AND source_table='shops' AND status='pending');
END $$;
REVOKE ALL ON FUNCTION public.gs_queue_shop_report(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_queue_shop_report(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.gs_capture_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
CREATE OR REPLACE FUNCTION public.gs_claim(_lease uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
CREATE FUNCTION public.gs_shop_report_snapshot() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object(
 'shops',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'is_deleted',is_deleted) ORDER BY name,id),'[]'::jsonb) FROM public.shops),
 'cashiers',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'shop_id',shop_id,'is_deleted',is_deleted) ORDER BY name,id),'[]'::jsonb) FROM public.cashiers),
 'entries',(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY txn_date,shop_id,cashier_id,id),'[]'::jsonb) FROM (SELECT id,shop_id,cashier_id,txn_date,entry_type,pos_sale,cash_sale,bank_sale,credit_sale,due_receivable,difference,purchase_amount,expense_amount,withdraw_amount FROM public.shop_entries WHERE NOT is_deleted) e));
$$;
REVOKE ALL ON FUNCTION public.gs_shop_report_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_shop_report_snapshot() TO service_role;