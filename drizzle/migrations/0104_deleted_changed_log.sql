-- 0104: Deleted and Changed Log. Every delete / edit / restore of an ERP entry is copied into gs_change_log by a DB trigger.
-- The "Deleted and Changed Log" worksheet mirrors this table, so rows removed from the live report sheets stay findable.
-- Permanent removal = delete the row from gs_change_log (admin button in Settings); the trigger re-syncs the sheet without it.
CREATE TABLE IF NOT EXISTS public.gs_change_log (
 id bigserial PRIMARY KEY,
 changed_at timestamptz NOT NULL DEFAULT now(),
 table_name text NOT NULL,
 record_id text,
 action text NOT NULL,
 changed_by uuid,
 old_data jsonb,
 new_data jsonb
);
ALTER TABLE public.gs_change_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gs_change_log FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.gs_change_log TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.gs_change_log_id_seq TO service_role;
CREATE INDEX IF NOT EXISTS gs_change_log_changed_at_idx ON public.gs_change_log(changed_at DESC);

CREATE OR REPLACE FUNCTION public.gs_log_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE act text; o jsonb; n jsonb; uid uuid;
BEGIN
 BEGIN
  o:=to_jsonb(OLD);
  IF TG_OP='DELETE' THEN act:='Deleted';
  ELSE
   n:=to_jsonb(NEW);
   IF coalesce((n->>'is_deleted')::boolean,false) AND NOT coalesce((o->>'is_deleted')::boolean,false) THEN act:='Deleted';
   ELSIF coalesce((o->>'is_deleted')::boolean,false) AND NOT coalesce((n->>'is_deleted')::boolean,false) THEN act:='Restored';
   ELSIF (o-'updated_at'-'edit_count') IS DISTINCT FROM (n-'updated_at'-'edit_count') THEN act:='Edited';
   ELSE RETURN NULL;
   END IF;
  END IF;
  BEGIN uid:=auth.uid(); EXCEPTION WHEN OTHERS THEN uid:=NULL; END;
  INSERT INTO gs_change_log(table_name,record_id,action,changed_by,old_data,new_data) VALUES(TG_TABLE_NAME,coalesce(o->>'id',o->>'invoice_number'),act,uid,o,n);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Change log capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_log_change() FROM PUBLIC,anon,authenticated;

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['shop_entries','shop_deliveries','pt_entries','daily_closings','employee_entries','employee_expenses','company_transactions','shop_sales','pos_payments','sales_returns','wholesale_expenses'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS gs_log_change ON public.%I',t);
  EXECUTE format('CREATE TRIGGER gs_log_change AFTER UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.gs_log_change()',t);
 END LOOP;
END $$;

-- A short, readable text of what was lost (deleted) or what changed (edited). The full row stays in gs_change_log.
CREATE OR REPLACE FUNCTION public.gs_log_details(_action text,_o jsonb,_n jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT left(coalesce((
  CASE WHEN _action='Edited' THEN
   (SELECT string_agg(k.key||': '||coalesce(_o->>k.key,'')||' → '||coalesce(_n->>k.key,''),'; ' ORDER BY k.key) FROM jsonb_object_keys(_n) k(key) WHERE k.key NOT IN ('updated_at','edit_count') AND (_o->k.key) IS DISTINCT FROM (_n->k.key))
  ELSE
   (SELECT string_agg(e.key||': '||e.value,'; ' ORDER BY e.key) FROM jsonb_each_text(coalesce(_o,'{}'::jsonb)) e WHERE e.value<>'' AND e.key NOT IN ('id','created_at','updated_at','created_by','is_deleted','deleted_at','deleted_by','edit_count','lines','attachment_url','attachment_path') AND e.key NOT LIKE '%\_id')
  END),''),900)
$$;

CREATE OR REPLACE FUNCTION public.gs_change_log_rows(_limit int DEFAULT 50) RETURNS TABLE(id bigint,day text,"time" text,action text,module text,rec_date text,amount numeric,who text,details text,record_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT l.id,
  to_char(l.changed_at AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD'),
  to_char(l.changed_at AT TIME ZONE 'Asia/Riyadh','HH24:MI:SS'),
  l.action,
  CASE l.table_name WHEN 'shop_entries' THEN 'Shop Entry' WHEN 'shop_deliveries' THEN 'Shop Delivery' WHEN 'pt_entries' THEN 'Purchase Tax' WHEN 'daily_closings' THEN 'Daily Closing' WHEN 'employee_entries' THEN 'Employee' WHEN 'employee_expenses' THEN 'My Wallet' WHEN 'company_transactions' THEN 'Company Transaction' WHEN 'shop_sales' THEN 'Wholesale Invoice' WHEN 'pos_payments' THEN 'Customer Payment' WHEN 'sales_returns' THEN 'Sales Return' WHEN 'wholesale_expenses' THEN 'Wholesale Expense' ELSE l.table_name END,
  coalesce(v->>'txn_date',v->>'entry_date',v->>'closing_date',v->>'expense_date',left(v->>'created_at',10),''),
  round(CASE l.table_name
   WHEN 'shop_entries' THEN coalesce(nullif(v->>'pos_sale','')::numeric,0)+coalesce(nullif(v->>'cash_sale','')::numeric,0)+coalesce(nullif(v->>'bank_sale','')::numeric,0)+coalesce(nullif(v->>'credit_sale','')::numeric,0)
   WHEN 'shop_deliveries' THEN coalesce(nullif(v->>'total_amount','')::numeric,0)
   WHEN 'pt_entries' THEN coalesce(nullif(v->>'gross_halalas','')::numeric,0)/100
   WHEN 'daily_closings' THEN coalesce(nullif(v->>'counted_cash','')::numeric,0)
   WHEN 'shop_sales' THEN coalesce(nullif(v->>'total','')::numeric,0)
   WHEN 'sales_returns' THEN coalesce(nullif(v->>'refund_amount','')::numeric,0)
   ELSE coalesce(nullif(v->>'amount','')::numeric,0) END,2),
  coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),''),CASE WHEN l.changed_by IS NULL THEN 'System' ELSE left(l.changed_by::text,6) END),
  gs_log_details(l.action,l.old_data,l.new_data),
  coalesce(l.record_id,'')
 FROM gs_change_log l
 CROSS JOIN LATERAL (SELECT CASE WHEN l.action='Edited' THEN l.new_data ELSE l.old_data END AS v) x
 LEFT JOIN profiles p ON p.id=l.changed_by
 ORDER BY l.id DESC LIMIT greatest(1,_limit)
$$;
REVOKE ALL ON FUNCTION public.gs_change_log_rows(int) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_change_log_rows(int) TO service_role;

-- Worksheet registration (same pattern as the other extra reports; its jobs use source table 'shops' because of the FK).
CREATE OR REPLACE FUNCTION public.gs_extra_titles() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=public AS $$
SELECT ARRAY['Purchase Tax VAT','Daily Closing Report','Monthly Summary','Employee Statements','Wallet Transactions','Company Transactions','Shop Deliveries','Deleted and Changed Log'];
$$;
CREATE OR REPLACE FUNCTION public.gs_extra_title(_key text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
SELECT CASE _key WHEN 'purchase_tax' THEN 'Purchase Tax VAT' WHEN 'daily_closing' THEN 'Daily Closing Report' WHEN 'monthly_summary' THEN 'Monthly Summary' WHEN 'employee_statements' THEN 'Employee Statements' WHEN 'my_wallet' THEN 'Wallet Transactions' WHEN 'company_txn' THEN 'Company Transactions' WHEN 'shop_delivery' THEN 'Shop Deliveries' WHEN 'change_log' THEN 'Deleted and Changed Log' END;
$$;
CREATE OR REPLACE FUNCTION public.gs_extra_source(_key text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
SELECT CASE _key WHEN 'purchase_tax' THEN 'pt_entries' WHEN 'daily_closing' THEN 'daily_closings' WHEN 'monthly_summary' THEN 'shop_entries' WHEN 'employee_statements' THEN 'employee_entries' WHEN 'my_wallet' THEN 'employee_expenses' WHEN 'company_txn' THEN 'company_transactions' WHEN 'shop_delivery' THEN 'shops' WHEN 'change_log' THEN 'shops' END;
$$;
GRANT EXECUTE ON FUNCTION public.gs_extra_titles(),public.gs_extra_title(text),public.gs_extra_source(text) TO service_role;

CREATE OR REPLACE FUNCTION public.gs_extra_snapshot(_key text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb;
BEGIN
 IF _key='change_log' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(c.id::text,c.day,c."time",c.action,c.module,c.rec_date,c.amount,c.who,c.details,c.record_id) ORDER BY c.id DESC),'[]'::jsonb) INTO r FROM gs_change_log_rows(5000) c;
  RETURN r;
 END IF;
 IF _key='purchase_tax' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(
    e.id::text,
    to_char(e.entry_date,'YYYY-MM-DD'),
    coalesce(to_char(e.invoice_date,'YYYY-MM-DD'),''),
    coalesce(e.invoice_no,''),
    coalesce(e.entry_type,''),
    coalesce(c.name,''),
    coalesce(c.legal_name,''),
    coalesce(c.arabic_name,''),
    coalesce(nullif(e.supplier_vat_no,''),c.vat_number,''),
    coalesce(c.cr_number,''),
    coalesce(c.vat_status,''),
    coalesce(nullif(c.full_address,''),nullif(concat_ws(', ',nullif(c.building_number,''),nullif(c.street_name,''),nullif(c.district,''),nullif(c.city,''),nullif(c.postal_code,''),nullif(c.country,'')),''),''),
    coalesce(s.name,''),
    coalesce(e.status,''),
    coalesce(e.classification,''),
    coalesce(e.vat_treatment,''),
    coalesce(e.amount_mode,''),
    CASE WHEN e.vat_rate_bp IS NULL THEN '' ELSE trim(trailing '.' FROM trim(trailing '0' FROM round(e.vat_rate_bp/100.0,2)::text))||'%' END,
    coalesce(e.payment_type,''),
    coalesce(e.payment_status,''),
    round(coalesce(e.net_halalas,0)/100.0,2),
    round(coalesce(e.vat_halalas,0)/100.0,2),
    round(coalesce(e.gross_halalas,0)/100.0,2),
    round(greatest(coalesce(e.paid_halalas,0),coalesce(e.cash_paid_halalas,0)+coalesce(e.bank_paid_halalas,0))/100.0,2),
    round(coalesce(e.cash_paid_halalas,0)/100.0,2),
    round(coalesce(e.bank_paid_halalas,0)/100.0,2),
    round(coalesce(e.outstanding_due_halalas,0)/100.0,2),
    CASE WHEN e.recoverable THEN 'Yes' ELSE 'No' END,
    'SAR',
    coalesce(e.bank_payment_method,''),
    coalesce(e.bank_account,''),
    coalesce(e.bank_reference,''),
    CASE WHEN coalesce(e.attachment_path,'')<>'' THEN 'Yes' ELSE 'No' END,
    to_char(e.created_at AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD HH24:MI'),
    coalesce(e.notes,''),
    coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),''),left(e.created_by::text,6),'')
  ) ORDER BY coalesce(e.invoice_date,e.entry_date) DESC,e.created_at DESC,e.id),'[]'::jsonb) INTO r
  FROM pt_entries e LEFT JOIN purchaser_companies c ON c.id=e.company_id LEFT JOIN shops s ON s.id=e.shop_id LEFT JOIN profiles p ON p.id=e.created_by
  WHERE NOT coalesce(e.is_deleted,false) AND coalesce(e.status,'')<>'cancelled';
  RETURN r;
 END IF;
 IF _key='shop_delivery' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(d.id::text||'|'||x.ord,to_char(d.entry_date,'YYYY-MM-DD'),coalesce(s.name,'Unknown shop'),coalesce(x.l->>'name',''),coalesce((x.l->>'count')::numeric,0),round(CASE WHEN coalesce(d.total_count,0)>0 THEN coalesce((x.l->>'count')::numeric,0)*coalesce(d.total_amount,0)/d.total_count ELSE 0 END,2),coalesce(d.notes,'')) ORDER BY d.entry_date DESC,s.name,x.ord,d.id),'[]'::jsonb) INTO r
  FROM shop_deliveries d LEFT JOIN shops s ON s.id=d.shop_id CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.lines)='array' THEN d.lines ELSE '[]'::jsonb END) WITH ORDINALITY x(l,ord);
  RETURN r;
 END IF;
 RETURN gs_extra_snapshot_v1(_key);
END $$;
REVOKE ALL ON FUNCTION public.gs_extra_snapshot(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_extra_snapshot(text) TO service_role;

-- Any new or removed log row re-syncs the worksheet (so a permanent delete disappears from Google too).
DROP TRIGGER IF EXISTS gs_extra_change_log ON public.gs_change_log;
CREATE TRIGGER gs_extra_change_log AFTER INSERT OR DELETE ON public.gs_change_log FOR EACH STATEMENT EXECUTE FUNCTION public.gs_capture_extra_report('change_log');

-- Switch the log on for the existing connection.
UPDATE public.gs_sync_targets SET extra_reports=array_append(extra_reports,'change_log') WHERE report_only AND NOT ('change_log'=ANY(extra_reports));

-- "Go back to the previous file" memory for the monthly file switch.
ALTER TABLE public.gs_sync_targets ADD COLUMN IF NOT EXISTS prev_spreadsheet_id text NULL, ADD COLUMN IF NOT EXISTS prev_spreadsheet_title text NULL, ADD COLUMN IF NOT EXISTS prev_month_filter text NULL;
