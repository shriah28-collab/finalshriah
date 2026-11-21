CREATE TABLE public.app_user_connections (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, connector_id text NOT NULL, connection_key_ciphertext text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,connector_id));
GRANT ALL ON public.app_user_connections TO service_role;
ALTER TABLE public.app_user_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_user_connections FROM anon, authenticated;

CREATE TABLE public.gs_sync_sources (table_name text PRIMARY KEY, title text NOT NULL UNIQUE, columns text[] NOT NULL, key_column text NOT NULL);
GRANT SELECT ON public.gs_sync_sources TO authenticated;
GRANT ALL ON public.gs_sync_sources TO service_role;
ALTER TABLE public.gs_sync_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY gs_sources_admin ON public.gs_sync_sources FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));

CREATE TABLE public.gs_sync_targets (user_id uuid PRIMARY KEY, spreadsheet_id text UNIQUE, spreadsheet_title text, account_email text, enabled boolean NOT NULL DEFAULT false, paused boolean NOT NULL DEFAULT false, reconnect_required boolean NOT NULL DEFAULT false, last_success_at timestamptz, last_attempt_at timestamptz, next_attempt_at timestamptz NOT NULL DEFAULT now(), lease_id uuid, lease_until timestamptz, initial_requested boolean NOT NULL DEFAULT false, initial_completed boolean NOT NULL DEFAULT false, initial_source integer NOT NULL DEFAULT 0, initial_cursor text, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.gs_sync_targets TO authenticated;
GRANT ALL ON public.gs_sync_targets TO service_role;
ALTER TABLE public.gs_sync_targets ENABLE ROW LEVEL SECURITY;
CREATE POLICY gs_target_owner_admin ON public.gs_sync_targets FOR SELECT TO authenticated USING (user_id=auth.uid() AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')));

CREATE TABLE public.gs_sync_jobs (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL REFERENCES public.gs_sync_targets(user_id) ON DELETE CASCADE, source_table text NOT NULL REFERENCES public.gs_sync_sources(table_name), record_id text NOT NULL, transaction_number text, operation text NOT NULL CHECK (operation IN ('Create','Update','Delete','Initial')), status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','successful','failed')), attempts integer NOT NULL DEFAULT 0, auto_retry boolean NOT NULL DEFAULT true, next_attempt_at timestamptz NOT NULL DEFAULT now(), lease_id uuid, error text, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz);
GRANT SELECT ON public.gs_sync_jobs TO authenticated;
GRANT ALL ON public.gs_sync_jobs TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.gs_sync_jobs_id_seq TO service_role;
ALTER TABLE public.gs_sync_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY gs_job_owner_admin ON public.gs_sync_jobs FOR SELECT TO authenticated USING(user_id=auth.uid() AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')));
CREATE INDEX gs_jobs_pending ON public.gs_sync_jobs(user_id, status, next_attempt_at, id);
CREATE INDEX gs_jobs_history ON public.gs_sync_jobs(user_id, created_at DESC);
CREATE INDEX gs_jobs_record ON public.gs_sync_jobs(user_id,source_table,record_id);

CREATE TABLE public.gs_oauth_pending (user_id uuid PRIMARY KEY, nonce_hash text NOT NULL, expires_at timestamptz NOT NULL);
GRANT ALL ON public.gs_oauth_pending TO service_role;
ALTER TABLE public.gs_oauth_pending ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gs_oauth_pending FROM anon,authenticated;

-- Additive registry backfill derived from the live catalog, not guessed columns.
INSERT INTO public.gs_sync_sources(table_name,title,columns,key_column)
SELECT c.table_name, 'ERP ' || replace(c.table_name,'_',' '), array_agg(c.column_name ORDER BY c.ordinal_position), CASE WHEN c.table_name='salesman_location_status' THEN 'user_id' WHEN c.table_name='salesman_gallery_permissions' THEN 'salesman_id' ELSE 'id' END
FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name = ANY(ARRAY[
'cash_handovers','cash_returns','cash_in_hand_snapshots','cashiers','categories','company_aliases','company_opening_balances','company_transactions','daily_closings','employee_entries','employee_expense_categories','employee_expenses','employee_wallets','employees','inventory_layers','inventory_movements','monthly_closings','monthly_snapshots','overview_categories','overview_entries','owner_report_snapshots','parties','pos_customer_opening_edits','pos_customers','pos_opening_stock_history','pos_payments','pos_sale_edits','price_compare_products','price_compare_records','profit_snapshots','pt_audit','pt_company_documents','pt_daily_ledgers','pt_day_verifications','pt_entries','pt_entry_attachments','pt_ledger_closings','purchaser_companies','sale_line_costs','sales_return_items','sales_returns','salesman_cash_deposits','salesman_customer_assignments','salesman_daily_routes','salesman_expense_categories','salesman_expenses','salesman_gallery_permissions','salesman_gallery_photos','salesman_location_status','salesman_locations','salesman_notifications','salesman_payments','salesman_personal_products','salesman_personal_sale_lines','salesman_personal_stock_movements','salesman_sale_drafts','salesman_sale_items','salesman_sales','salesman_stock','salesman_stock_movements','salesman_stock_requests','salesman_stock_returns','salesman_targets','shop_ad_popup','shop_ads','shop_banners','shop_categories','shop_entries','shop_notifications','shop_orders','shop_popup_ads','shop_products','shop_purchases','shop_sales','shop_visit_v2_records','shop_visits','shops','stock_count_adjustments','stock_count_items','stock_count_sessions','stock_transfer_audit','stock_transfer_items','stock_transfers','sub_categories','transactions','vault_actions','vault_categories','vault_document_versions','vault_documents','vault_folders','vault_transactions','warehouse_items','warehouse_ledger','warehouse_stock_adjustments','website_activity_logs','website_categories','website_customers','website_orders','website_payments','website_products','website_purchases','website_sales','wholesale_expense_categories','wholesale_expenses','wholesale_stock_checks','zatca_events','zatca_invoices']) GROUP BY c.table_name;

CREATE FUNCTION public.gs_capture_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v jsonb; k text; r text;
BEGIN
 v := CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 SELECT key_column INTO k FROM public.gs_sync_sources WHERE table_name=TG_TABLE_NAME;
 r := v->>k;
 IF r IS NULL THEN RAISE EXCEPTION 'Missing registered sync identity for %',TG_TABLE_NAME; END IF;
 INSERT INTO public.gs_sync_jobs(user_id,source_table,record_id,transaction_number,operation)
 SELECT user_id,TG_TABLE_NAME,r,coalesce(v->>'invoice_number',v->>'invoice_no',v->>'transfer_no',v->>'return_number',v->>'order_number',v->>'reference_number'),CASE TG_OP WHEN 'INSERT' THEN 'Create' WHEN 'DELETE' THEN 'Delete' ELSE 'Update' END
 FROM public.gs_sync_targets WHERE enabled AND spreadsheet_id IS NOT NULL AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin'));
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_capture_change() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_capture_change() TO service_role;
DO $$ DECLARE s record; BEGIN FOR s IN SELECT * FROM public.gs_sync_sources LOOP EXECUTE format('CREATE TRIGGER gs_transaction_outbox AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.gs_capture_change()',s.table_name); END LOOP; END $$;

CREATE FUNCTION public.gs_claim(_lease uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.gs_sync_targets; src text; result jsonb;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets x WHERE enabled AND NOT paused AND NOT reconnect_required AND spreadsheet_id IS NOT NULL AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin')) AND EXISTS(SELECT 1 FROM public.app_user_connections c WHERE c.user_id=x.user_id AND c.connector_id='google_sheets') AND (initial_requested OR EXISTS(SELECT 1 FROM public.gs_sync_jobs j WHERE j.user_id=x.user_id AND ((status='pending' AND next_attempt_at<=now()) OR (status='failed' AND auto_retry AND next_attempt_at<=now()) OR status='processing'))) ORDER BY last_attempt_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
 IF t.user_id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.gs_sync_targets SET lease_id=_lease,lease_until=now()+interval '2 minutes',last_attempt_at=now() WHERE user_id=t.user_id;
 UPDATE public.gs_sync_jobs SET status='pending',lease_id=NULL WHERE user_id=t.user_id AND status='processing';
 SELECT source_table INTO src FROM public.gs_sync_jobs WHERE user_id=t.user_id AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 1;
 IF src IS NULL THEN RETURN jsonb_build_object('target',to_jsonb(t),'source',NULL,'jobs','[]'::jsonb,'backfill',true); END IF;
 WITH chosen AS (SELECT id FROM public.gs_sync_jobs WHERE user_id=t.user_id AND source_table=src AND status IN ('pending','failed') AND auto_retry AND next_attempt_at<=now() ORDER BY id LIMIT 50 FOR UPDATE), updated AS (UPDATE public.gs_sync_jobs j SET status='processing',attempts=attempts+1,lease_id=_lease FROM chosen c WHERE j.id=c.id RETURNING j.*) SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY id),'[]'::jsonb) INTO result FROM updated;
 RETURN jsonb_build_object('target',to_jsonb(t),'source',(SELECT to_jsonb(s) FROM public.gs_sync_sources s WHERE s.table_name=src),'jobs',result,'backfill',false);
END $$;
REVOKE ALL ON FUNCTION public.gs_claim(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_claim(uuid) TO service_role;

CREATE FUNCTION public.gs_seed_next_page(_user uuid,_lease uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.gs_seed_next_page(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_seed_next_page(uuid,uuid) TO service_role;

CREATE FUNCTION public.gs_read_records(_source text,_ids text[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.gs_sync_sources; a jsonb; v jsonb; result jsonb:='{}'::jsonb; shopname text; creator text;
BEGIN
 SELECT * INTO s FROM public.gs_sync_sources WHERE table_name=_source;
 IF s.table_name IS NULL OR cardinality(_ids)>50 THEN RAISE EXCEPTION 'Invalid source or batch'; END IF;
 EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(q)),''[]''::jsonb) FROM public.%I q WHERE %I::text=ANY($1)',s.table_name,s.key_column) INTO a USING _ids;
 FOR v IN SELECT value FROM jsonb_array_elements(a) LOOP
 shopname:=NULL;creator:=NULL;
 SELECT name INTO shopname FROM public.shops WHERE id::text=v->>'shop_id';
 SELECT name INTO creator FROM public.profiles WHERE id::text=coalesce(v->>'created_by',v->>'actor',v->>'user_id',v->>'salesman_id');
 result:=result || jsonb_build_object(v->>s.key_column,v || jsonb_build_object('erp_shop_name',shopname,'erp_created_by_name',creator));
 END LOOP;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.gs_read_records(text,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_read_records(text,text[]) TO service_role;

CREATE FUNCTION public.gs_finish(_user uuid,_lease uuid,_ok boolean,_error text,_retry boolean,_next timestamptz,_reconnect boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.gs_sync_targets WHERE user_id=_user AND lease_id=_lease AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Expired sync lease'; END IF;
 UPDATE public.gs_sync_jobs SET status=CASE WHEN _ok THEN 'successful' ELSE 'failed' END,error=left(_error,4000),auto_retry=_retry,next_attempt_at=_next,completed_at=CASE WHEN _ok THEN now() ELSE NULL END,lease_id=NULL WHERE user_id=_user AND lease_id=_lease;
 UPDATE public.gs_sync_targets SET lease_id=NULL,lease_until=NULL,reconnect_required=_reconnect,next_attempt_at=CASE WHEN _ok THEN now() ELSE _next END,last_success_at=CASE WHEN _ok THEN now() ELSE last_success_at END WHERE user_id=_user AND lease_id=_lease;
END $$;
REVOKE ALL ON FUNCTION public.gs_finish(uuid,uuid,boolean,text,boolean,timestamptz,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_finish(uuid,uuid,boolean,text,boolean,timestamptz,boolean) TO service_role;