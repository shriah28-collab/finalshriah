-- New alert-type notifications (all OFF until selected in Notification Center).
CREATE OR REPLACE FUNCTION public.push_is_alert_module(_m text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
 SELECT _m IN ('Old Entry Change','Closing Pending','Document Expiry','Daily Summary','No Entry','Sheet Sync Failed','New Device')
$$;

CREATE OR REPLACE FUNCTION public.push_enqueue_t(_module text, _action text, _title text, _body text, _url text, _actor uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE s push_settings;
BEGIN
 BEGIN
  SELECT * INTO s FROM push_settings WHERE id=1;
  IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
  IF coalesce((s.rules->_module->>_action)::boolean,(_action='Created' AND NOT public.push_is_alert_module(_module))) IS NOT TRUE THEN RETURN; END IF;
  INSERT INTO push_outbox(module,action,title,body,url,actor) VALUES(_module,_action,coalesce(_title,_module||' · '||CASE _action WHEN 'Created' THEN 'New' ELSE _action END),left(_body,300),coalesce(_url,'/'),_actor);
  PERFORM push_dispatch();
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push enqueue failed; ERP write kept: %',SQLERRM;
 END;
END $function$;

-- Old-dated entry edited/deleted -> extra alert
CREATE OR REPLACE FUNCTION public.gs_push_from_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE who text; ttl text; d jsonb; rdate text; lbl text;
BEGIN
 BEGIN
  ttl:=public.push_title(NEW.table_name,coalesce(NEW.new_data,NEW.old_data));
  lbl:=public.push_module_label(NEW.table_name);
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=NEW.changed_by;
  IF ttl IS NOT NULL THEN
   PERFORM public.push_enqueue_t(lbl,NEW.action,ttl,NEW.action||coalesce(' by '||who,''),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  ELSE
   PERFORM public.push_enqueue(lbl,NEW.action,
    left(coalesce(public.gs_log_details(NEW.action,NEW.old_data,NEW.new_data),''),250),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  END IF;
  IF NEW.action IN ('Edited','Deleted') THEN
   d:=coalesce(NEW.new_data,NEW.old_data);
   rdate:=coalesce(d->>'txn_date',d->>'closing_date',d->>'transaction_date',d->>'entry_date',d->>'invoice_date',d->>'sale_date',d->>'payment_date',d->>'expense_date');
   IF rdate ~ '^\d{4}-\d{2}-\d{2}' AND left(rdate,10)::date < (now() AT TIME ZONE 'Asia/Riyadh')::date THEN
    PERFORM public.push_enqueue_t('Old Entry Change','Created','⚠ '||coalesce(ttl,lbl),'Old entry '||lower(NEW.action)||' ('||left(rdate,10)||')'||coalesce(' by '||who,''),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
   END IF;
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; log kept: %',SQLERRM;
 END;
 RETURN NULL;
END $function$;

-- Scheduled alerts
CREATE OR REPLACE FUNCTION public.push_alert_closing_pending() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM daily_closings WHERE closing_date=d AND NOT coalesce(is_deleted,false)) THEN
  PERFORM public.push_enqueue_t('Closing Pending','Created','⚠ Closing pending','Daily closing not saved for '||d,'/daily-closing',NULL);
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public.push_alert_doc_expiry() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date; r record;
BEGIN
 FOR r IN SELECT name, expiry_date, (expiry_date - d) AS n FROM vault_documents
  WHERE NOT coalesce(is_deleted,false) AND NOT coalesce(is_archived,false) AND expiry_date IS NOT NULL AND (expiry_date - d) IN (30,14,7,3,1,0) LOOP
  PERFORM public.push_enqueue_t('Document Expiry','Created','⚠ '||r.name,CASE WHEN r.n=0 THEN 'Expires today' ELSE 'Expires in '||r.n||' days' END||' ('||r.expiry_date||')','/company-vault',NULL);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.push_alert_daily_summary() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date; sale numeric; exp numeric; wd numeric; pur numeric; lines text; cnt int;
BEGIN
 SELECT count(*), coalesce(sum(coalesce(cash_sale,0)+coalesce(bank_sale,0)+coalesce(credit_sale,0)),0), coalesce(sum(expense_amount),0), coalesce(sum(withdraw_amount),0), coalesce(sum(purchase_amount),0)
  INTO cnt,sale,exp,wd,pur FROM shop_entries WHERE txn_date=d AND NOT coalesce(is_deleted,false);
 IF cnt=0 THEN
  PERFORM public.push_enqueue_t('Daily Summary','Created','Daily Summary','No shop entries today','/daily-report',NULL); RETURN;
 END IF;
 SELECT string_agg(x.line, E'\n' ORDER BY x.s DESC) INTO lines FROM (
  SELECT sh.name||' '||public.push_money(sum(coalesce(e.cash_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0))) AS line, sum(coalesce(e.cash_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)) AS s
  FROM shop_entries e JOIN shops sh ON sh.id=e.shop_id WHERE e.txn_date=d AND NOT coalesce(e.is_deleted,false) GROUP BY sh.name) x;
 PERFORM public.push_enqueue_t('Daily Summary','Created','Daily Summary','Sale '||public.push_money(sale)||' · Expense '||public.push_money(exp)||' · Withdraw '||public.push_money(wd)||' · Purchase '||public.push_money(pur)||coalesce(E'\n'||lines,''),'/daily-report',NULL);
END $$;

CREATE OR REPLACE FUNCTION public.push_alert_no_entry() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date; names text;
BEGIN
 SELECT string_agg(sh.name, ', ' ORDER BY sh.name) INTO names FROM shops sh
  WHERE NOT coalesce(sh.is_deleted,false) AND sh.status::text='active'
   AND NOT EXISTS (SELECT 1 FROM shop_entries e WHERE e.shop_id=sh.id AND e.txn_date=d AND NOT coalesce(e.is_deleted,false));
 IF names IS NOT NULL THEN
  PERFORM public.push_enqueue_t('No Entry','Created','⚠ No entry yet',names||' · no entry today',  '/shop',NULL);
 END IF;
END $$;

-- Google Sheet sync failure
CREATE OR REPLACE FUNCTION public.push_alert_sheet_fail() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 BEGIN
  IF TG_TABLE_NAME='gs_sync_jobs' THEN
   IF NEW.status='failed' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'failed')
    AND NOT EXISTS (SELECT 1 FROM push_outbox WHERE module='Sheet Sync Failed' AND created_at>now()-interval '30 minutes') THEN
    PERFORM public.push_enqueue_t('Sheet Sync Failed','Created','⚠ Sheet sync failed',left(coalesce(NEW.error,'Google Sheet sync failed'),150)||' · '||NEW.source_table||' '||NEW.operation,'/settings?section=google-sheets',NULL);
   END IF;
  ELSIF NEW.reconnect_required IS TRUE AND OLD.reconnect_required IS DISTINCT FROM TRUE THEN
   PERFORM public.push_enqueue_t('Sheet Sync Failed','Created','⚠ Google Sheet disconnected','Reconnect your Google account','/settings?section=google-sheets',NULL);
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Sheet alert failed: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS push_alert_sheet_fail_jobs ON public.gs_sync_jobs;
CREATE TRIGGER push_alert_sheet_fail_jobs AFTER INSERT OR UPDATE OF status ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION public.push_alert_sheet_fail();
DROP TRIGGER IF EXISTS push_alert_sheet_fail_targets ON public.gs_sync_targets;
CREATE TRIGGER push_alert_sheet_fail_targets AFTER UPDATE OF reconnect_required ON public.gs_sync_targets FOR EACH ROW EXECUTE FUNCTION public.push_alert_sheet_fail();

-- New device (new push token / subscription)
CREATE OR REPLACE FUNCTION public.push_alert_new_device() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE who text; dev text;
BEGIN
 BEGIN
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=NEW.user_id;
  dev:=CASE WHEN TG_TABLE_NAME='notification_tokens' THEN coalesce(NEW.platform,'phone') ELSE 'web' END;
  PERFORM public.push_enqueue_t('New Device','Created','New device',coalesce(who,'User')||' · '||dev||' signed in','/settings?section=security',NEW.user_id);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'New device alert failed: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS push_alert_new_device_tokens ON public.notification_tokens;
CREATE TRIGGER push_alert_new_device_tokens AFTER INSERT ON public.notification_tokens FOR EACH ROW EXECUTE FUNCTION public.push_alert_new_device();
DROP TRIGGER IF EXISTS push_alert_new_device_subs ON public.push_subscriptions;
CREATE TRIGGER push_alert_new_device_subs AFTER INSERT ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.push_alert_new_device();

-- Schedules (UTC; Saudi = UTC+3)
CREATE EXTENSION IF NOT EXISTS pg_cron;
DO $$ DECLARE j text; BEGIN
 FOREACH j IN ARRAY ARRAY['push-doc-expiry','push-no-entry','push-daily-summary','push-closing-pending'] LOOP
  PERFORM cron.unschedule(j) FROM cron.job WHERE jobname=j;
 END LOOP;
END $$;
SELECT cron.schedule('push-doc-expiry','0 5 * * *','select public.push_alert_doc_expiry()');
SELECT cron.schedule('push-no-entry','0 11 * * *','select public.push_alert_no_entry()');
SELECT cron.schedule('push-daily-summary','30 19 * * *','select public.push_alert_daily_summary()');
SELECT cron.schedule('push-closing-pending','0 20 * * *','select public.push_alert_closing_pending()');
