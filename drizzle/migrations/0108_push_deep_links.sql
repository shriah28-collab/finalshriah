-- Tapping a push opens the right page (shop entries open their detail card) instead of the home page.
CREATE OR REPLACE FUNCTION public.push_url(_table text,_id text,_action text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE _table
  WHEN 'shop_entries' THEN CASE WHEN _action='Deleted' OR coalesce(_id,'')='' THEN '/shop' ELSE '/shop?detail='||_id END
  WHEN 'shop_deliveries' THEN '/shop'
  WHEN 'pt_entries' THEN '/purchase-tax'
  WHEN 'daily_closings' THEN '/daily-closing'
  WHEN 'employee_entries' THEN '/employees'
  WHEN 'employee_expenses' THEN '/my-expenses'
  WHEN 'company_transactions' THEN '/company-transactions'
  WHEN 'sales_returns' THEN '/sales-return'
  WHEN 'shop_sales' THEN '/store-admin'
  WHEN 'pos_payments' THEN '/store-admin'
  WHEN 'wholesale_expenses' THEN '/store-admin'
  ELSE '/' END
$$;

CREATE OR REPLACE FUNCTION public.gs_push_created() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n jsonb; m text; amt numeric; who text; uid uuid;
BEGIN
 BEGIN
  n:=to_jsonb(NEW);
  IF coalesce((n->>'is_deleted')::boolean,false) THEN RETURN NULL; END IF;
  m:=public.push_module_label(TG_TABLE_NAME);
  amt:=CASE TG_TABLE_NAME
   WHEN 'shop_entries' THEN coalesce(nullif(n->>'pos_sale','')::numeric,0)+coalesce(nullif(n->>'cash_sale','')::numeric,0)+coalesce(nullif(n->>'bank_sale','')::numeric,0)+coalesce(nullif(n->>'credit_sale','')::numeric,0)
   WHEN 'shop_deliveries' THEN coalesce(nullif(n->>'total_amount','')::numeric,0)
   WHEN 'pt_entries' THEN coalesce(nullif(n->>'gross_halalas','')::numeric,0)/100
   WHEN 'daily_closings' THEN coalesce(nullif(n->>'counted_cash','')::numeric,0)
   WHEN 'shop_sales' THEN coalesce(nullif(n->>'total','')::numeric,0)
   WHEN 'sales_returns' THEN coalesce(nullif(n->>'refund_amount','')::numeric,0)
   ELSE coalesce(nullif(n->>'amount','')::numeric,0) END;
  BEGIN uid:=auth.uid(); EXCEPTION WHEN OTHERS THEN uid:=NULL; END;
  IF uid IS NULL THEN BEGIN uid:=nullif(n->>'created_by','')::uuid; EXCEPTION WHEN OTHERS THEN uid:=NULL; END; END IF;
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=uid;
  PERFORM public.push_enqueue(m,'Created',trim(both ' ' from 'Amount '||round(amt,2)||' · '||coalesce('by '||who,'by someone')||' · '||coalesce(n->>'txn_date',n->>'entry_date',n->>'closing_date',n->>'expense_date',left(n->>'created_at',10),'')),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION public.gs_push_from_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 BEGIN
  PERFORM public.push_enqueue(public.push_module_label(NEW.table_name),NEW.action,
   left(coalesce(public.gs_log_details(NEW.action,NEW.old_data,NEW.new_data),''),250),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; log kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
