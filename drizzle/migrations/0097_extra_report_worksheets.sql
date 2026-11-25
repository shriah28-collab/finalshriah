-- Six additional focused report worksheets (same queue / lease / ticket / wake-up model as Stock Inventory):
-- purchase_tax, daily_closing, monthly_summary, employee_statements, my_wallet, company_txn.
-- Existing reports, sources and triggers are untouched; capture never blocks an ERP write.
ALTER TABLE public.gs_sync_targets ADD COLUMN IF NOT EXISTS extra_reports text[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION public.gs_extra_title(_key text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
SELECT CASE _key WHEN 'purchase_tax' THEN 'Purchase Tax VAT' WHEN 'daily_closing' THEN 'Daily Closing Report' WHEN 'monthly_summary' THEN 'Monthly Summary' WHEN 'employee_statements' THEN 'Employee Statements' WHEN 'my_wallet' THEN 'Wallet Transactions' WHEN 'company_txn' THEN 'Company Transactions' END;
$$;
CREATE OR REPLACE FUNCTION public.gs_extra_source(_key text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
SELECT CASE _key WHEN 'purchase_tax' THEN 'pt_entries' WHEN 'daily_closing' THEN 'daily_closings' WHEN 'monthly_summary' THEN 'shop_entries' WHEN 'employee_statements' THEN 'employee_entries' WHEN 'my_wallet' THEN 'employee_expenses' WHEN 'company_txn' THEN 'company_transactions' END;
$$;
GRANT EXECUTE ON FUNCTION public.gs_extra_title(text), public.gs_extra_source(text) TO service_role;

-- Each row is [stable ERP id, visible values...]. Dates are ISO text (Riyadh business dates as stored); money is SAR.
CREATE OR REPLACE FUNCTION public.gs_extra_snapshot(_key text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb;
BEGIN
 IF _key='purchase_tax' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(e.id::text,to_char(e.entry_date,'YYYY-MM-DD'),coalesce(to_char(e.invoice_date,'YYYY-MM-DD'),''),coalesce(e.invoice_no,''),coalesce(c.name,''),coalesce(e.supplier_vat_no,''),coalesce(s.name,''),coalesce(e.entry_type,''),coalesce(e.status,''),coalesce(e.payment_type,''),round(coalesce(e.net_halalas,0)/100.0,2),round(coalesce(e.vat_halalas,0)/100.0,2),round(coalesce(e.gross_halalas,0)/100.0,2),round(coalesce(e.paid_halalas,0)/100.0,2),round(coalesce(e.outstanding_due_halalas,0)/100.0,2),CASE WHEN e.recoverable THEN 'Yes' ELSE 'No' END,coalesce(e.notes,'')) ORDER BY coalesce(e.invoice_date,e.entry_date) DESC,e.created_at DESC,e.id),'[]'::jsonb) INTO r
  FROM pt_entries e LEFT JOIN purchaser_companies c ON c.id=e.company_id LEFT JOIN shops s ON s.id=e.shop_id WHERE NOT coalesce(e.is_deleted,false) AND coalesce(e.status,'')<>'cancelled';
 ELSIF _key='daily_closing' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(d.id::text,to_char(d.closing_date,'YYYY-MM-DD'),coalesce(d.opening_cash,0),coalesce(d.cash_sale,0),coalesce(d.withdraw,0),coalesce(d.purchase,0),coalesce(d.expense,0),coalesce(d.expected_cash,0),coalesce(d.counted_cash,0),coalesce(d.difference,0),coalesce(d.distribution_total,0),coalesce((SELECT string_agg((x->>'name')||': '||(x->>'amount'),' · ' ORDER BY ord) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.distribution)='array' THEN d.distribution ELSE '[]'::jsonb END) WITH ORDINALITY a(x,ord)),''),coalesce(d.status,''),coalesce(d.notes,'')) ORDER BY d.closing_date DESC,d.id),'[]'::jsonb) INTO r
  FROM daily_closings d WHERE NOT coalesce(d.is_deleted,false);
 ELSIF _key='monthly_summary' THEN
  SELECT coalesce(jsonb_agg(row_to_json(m)::jsonb->'v' ORDER BY m.month DESC,m.shop),'[]'::jsonb) INTO r FROM (
   SELECT to_char(e.txn_date,'YYYY-MM') AS month,coalesce(s.name,'Unknown shop') AS shop,
    jsonb_build_array(to_char(e.txn_date,'YYYY-MM')||'|'||e.shop_id::text,to_char(e.txn_date,'YYYY-MM'),coalesce(s.name,'Unknown shop'),
     round(sum(coalesce(e.cash_sale,0)),2),round(sum(coalesce(e.pos_sale,0)),2),round(sum(coalesce(e.bank_sale,0)),2),round(sum(coalesce(e.credit_sale,0)),2),
     round(sum(coalesce(e.cash_sale,0)+coalesce(e.pos_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)),2),
     round(sum(coalesce(e.purchase_amount,0)),2),round(sum(coalesce(e.expense_amount,0)),2),round(sum(coalesce(e.withdraw_amount,0)),2),
     round(sum(coalesce(e.cash_sale,0)+coalesce(e.pos_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)-coalesce(e.purchase_amount,0)-coalesce(e.expense_amount,0)),2)) AS v
   FROM shop_entries e LEFT JOIN shops s ON s.id=e.shop_id WHERE NOT coalesce(e.is_deleted,false) GROUP BY to_char(e.txn_date,'YYYY-MM'),e.shop_id,s.name) m;
 ELSIF _key='employee_statements' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(x.id::text,to_char(x.txn_date,'YYYY-MM-DD'),coalesce(p.name,''),coalesce(p.shop_name,''),x.entry_type::text,coalesce(x.kind,''),CASE WHEN x.entry_type::text='given' THEN coalesce(x.amount,0) ELSE 0 END,CASE WHEN x.entry_type::text='received' THEN coalesce(x.amount,0) ELSE 0 END,coalesce(x.notes,'')) ORDER BY x.txn_date DESC,x.created_at DESC,x.id),'[]'::jsonb) INTO r
  FROM employee_entries x LEFT JOIN employees p ON p.id=x.employee_id WHERE NOT coalesce(x.is_deleted,false);
 ELSIF _key='my_wallet' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(x.id::text,to_char(x.txn_date,'YYYY-MM-DD'),coalesce(p.name,''),coalesce(p.shop_name,''),coalesce(x.kind,''),coalesce(x.category,''),coalesce(x.status,''),CASE WHEN x.kind='deposit' THEN coalesce(x.amount,0) ELSE 0 END,CASE WHEN x.kind<>'deposit' THEN coalesce(x.amount,0) ELSE 0 END,coalesce(x.note,'')) ORDER BY x.txn_date DESC,x.created_at DESC,x.id),'[]'::jsonb) INTO r
  FROM employee_expenses x LEFT JOIN employees p ON p.id=x.employee_id WHERE NOT coalesce(x.is_deleted,false) AND coalesce(x.status,'')<>'rejected';
 ELSIF _key='company_txn' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(x.id::text,to_char(x.txn_date,'YYYY-MM-DD'),coalesce(x.txn_type,''),coalesce(x.category,''),CASE WHEN x.txn_type='income' THEN coalesce(x.amount,0) ELSE 0 END,CASE WHEN x.txn_type<>'income' THEN coalesce(x.amount,0) ELSE 0 END,coalesce(x.notes,'')) ORDER BY x.txn_date DESC,x.created_at DESC,x.id),'[]'::jsonb) INTO r
  FROM company_transactions x WHERE NOT coalesce(x.is_deleted,false);
 ELSE RAISE EXCEPTION 'Unknown report %',_key; END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.gs_extra_snapshot(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_extra_snapshot(text) TO service_role;

CREATE OR REPLACE FUNCTION public.gs_queue_extra_report(_user uuid,_key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF gs_extra_title(_key) IS NULL THEN RAISE EXCEPTION 'Unknown report %',_key; END IF;
 PERFORM 1 FROM gs_sync_targets WHERE user_id=_user AND _key=ANY(extra_reports) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'This report is not enabled'; END IF;
 UPDATE gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 INSERT INTO gs_sync_jobs(user_id,source_table,record_id,operation,worksheet_name)
 SELECT _user,gs_extra_source(_key),'extra-report-'||_key,'Update',gs_extra_title(_key)
 WHERE NOT EXISTS(SELECT 1 FROM gs_sync_jobs WHERE user_id=_user AND worksheet_name=gs_extra_title(_key) AND status='pending');
END $$;
REVOKE ALL ON FUNCTION public.gs_queue_extra_report(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_queue_extra_report(uuid,text) TO service_role;

-- Statement-level capture; any failure only warns so the original ERP write is never blocked.
CREATE OR REPLACE FUNCTION public.gs_capture_extra_report() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid; k text;
BEGIN
 BEGIN
  FOREACH k IN ARRAY TG_ARGV LOOP
   FOR u IN SELECT user_id FROM gs_sync_targets WHERE enabled AND spreadsheet_id IS NOT NULL AND k=ANY(extra_reports) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) ORDER BY user_id LOOP
    PERFORM gs_queue_extra_report(u,k);
   END LOOP;
  END LOOP;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Extra report capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_capture_extra_report() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_capture_extra_report() TO service_role;

CREATE TRIGGER gs_extra_pt_entries AFTER INSERT OR UPDATE OR DELETE ON public.pt_entries FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('purchase_tax');
CREATE TRIGGER gs_extra_pt_companies AFTER UPDATE OR DELETE ON public.purchaser_companies FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('purchase_tax');
CREATE TRIGGER gs_extra_daily_closings AFTER INSERT OR UPDATE OR DELETE ON public.daily_closings FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('daily_closing');
CREATE TRIGGER gs_extra_shop_entries AFTER INSERT OR UPDATE OR DELETE ON public.shop_entries FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('monthly_summary');
CREATE TRIGGER gs_extra_shops AFTER UPDATE OR DELETE ON public.shops FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('monthly_summary','purchase_tax');
CREATE TRIGGER gs_extra_employee_entries AFTER INSERT OR UPDATE OR DELETE ON public.employee_entries FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('employee_statements');
CREATE TRIGGER gs_extra_employee_names AFTER UPDATE OR DELETE ON public.employees FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('employee_statements','my_wallet');
CREATE TRIGGER gs_extra_employee_expenses AFTER INSERT OR UPDATE OR DELETE ON public.employee_expenses FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('my_wallet');
CREATE TRIGGER gs_extra_company_txn AFTER INSERT OR UPDATE OR DELETE ON public.company_transactions FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('company_txn');

CREATE OR REPLACE FUNCTION public.gs_claim_extra_report(_lease uuid,_user uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t gs_sync_targets; result jsonb; titles text[]:=ARRAY['Purchase Tax VAT','Daily Closing Report','Monthly Summary','Employee Statements','Wallet Transactions','Company Transactions']; ttl text;
BEGIN
 SELECT * INTO t FROM gs_sync_targets x WHERE (_user IS NULL OR user_id=_user) AND cardinality(extra_reports)>0 AND enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (has_role(user_id,'admin') OR has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=x.user_id AND j.worksheet_name=ANY(titles) AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing')) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 -- One worksheet per claim: oldest due job decides which report this batch writes.
 SELECT j.worksheet_name INTO ttl FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name=ANY(titles) AND ((j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) OR j.status='processing') ORDER BY j.id LIMIT 1;
 UPDATE gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing' AND worksheet_name=ttl;
 WITH chosen AS (SELECT id FROM gs_sync_jobs WHERE user_id=t.user_id AND worksheet_name=ttl AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 IF jsonb_array_length(result)=0 THEN UPDATE gs_sync_targets SET lease_id=NULL,lease_until=NULL WHERE user_id=t.user_id; RETURN NULL; END IF;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',jsonb_build_object('table_name',(SELECT source_table FROM gs_sync_jobs WHERE id=(result->0->>'id')::bigint),'title',ttl,'columns','[]'::jsonb,'key_column','id'),'jobs',result,'backfill',false);
END $$;
REVOKE ALL ON FUNCTION public.gs_claim_extra_report(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_claim_extra_report(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.gs_dispatch_extra_report() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid; token text; titles text[]:=ARRAY['Purchase Tax VAT','Daily Closing Report','Monthly Summary','Employee Statements','Wallet Transactions','Company Transactions'];
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('gs-shop-report-dispatch'));
 FOR u IN SELECT t.user_id FROM gs_sync_targets t WHERE cardinality(t.extra_reports)>0 AND t.enabled AND NOT t.paused AND NOT t.reconnect_required AND t.next_attempt_at<=now() AND (t.lease_until IS NULL OR t.lease_until<now()) AND (has_role(t.user_id,'admin') OR has_role(t.user_id,'super_admin')) AND EXISTS(SELECT 1 FROM gs_sync_jobs j WHERE j.user_id=t.user_id AND j.worksheet_name=ANY(titles) AND j.status IN ('pending','failed') AND j.auto_retry AND j.next_attempt_at<=now()) AND NOT EXISTS(SELECT 1 FROM gs_report_delivery_tickets w WHERE w.user_id=t.user_id AND w.consumed_at IS NULL AND w.expires_at>now()) ORDER BY t.user_id LOOP
  token:=gen_random_uuid()::text||gen_random_uuid()::text;
  INSERT INTO gs_report_delivery_tickets(token_hash,user_id,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),u,now()+interval '30 seconds');
  PERFORM net.http_post(url:='https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/shop-report-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.gs_dispatch_extra_report() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_dispatch_extra_report() TO service_role;

CREATE OR REPLACE FUNCTION public.gs_extra_report_wakeup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.worksheet_name IN ('Purchase Tax VAT','Daily Closing Report','Monthly Summary','Employee Statements','Wallet Transactions','Company Transactions') AND NEW.status IN ('pending','failed','successful') THEN
  BEGIN PERFORM gs_dispatch_extra_report(); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Extra report wakeup failed; durable job retained: %',SQLERRM; END;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_extra_report_wakeup() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_extra_report_wakeup() TO service_role;
CREATE TRIGGER gs_extra_report_event_wakeup AFTER INSERT OR UPDATE OF status,next_attempt_at ON public.gs_sync_jobs FOR EACH ROW EXECUTE FUNCTION public.gs_extra_report_wakeup();
