-- Push titles name the customer / employee / supplier; wholesale purchase entries now push too.
CREATE OR REPLACE FUNCTION public.push_module_label(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE _t WHEN 'shop_entries' THEN 'Shop Entry' WHEN 'shop_deliveries' THEN 'Shop Delivery' WHEN 'pt_entries' THEN 'Purchase Tax' WHEN 'daily_closings' THEN 'Daily Closing' WHEN 'employee_entries' THEN 'Employee' WHEN 'employee_expenses' THEN 'My Wallet' WHEN 'company_transactions' THEN 'Company Transaction' WHEN 'shop_sales' THEN 'Wholesale Invoice' WHEN 'pos_payments' THEN 'Customer Payment' WHEN 'sales_returns' THEN 'Sales Return' WHEN 'wholesale_expenses' THEN 'Wholesale Expense' WHEN 'shop_orders' THEN 'Website Order' WHEN 'shop_purchases' THEN 'Wholesale Purchase' ELSE _t END
$$;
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
  WHEN 'shop_orders' THEN '/store-admin'
  WHEN 'shop_purchases' THEN '/wholesale'
  ELSE '/' END
$$;


CREATE OR REPLACE FUNCTION public.push_money(_a numeric) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT regexp_replace(to_char(round(coalesce(_a,0),2),'FM999,999,999,990.00'),'\.00$','')||' SAR'
$$;

-- Title of the push for the tables that name a customer / employee / supplier. NULL = keep the default wording.
CREATE OR REPLACE FUNCTION public.push_title(_t text,_n jsonb) RETURNS text LANGUAGE plpgsql STABLE SET search_path=public AS $$
DECLARE nm text;
BEGIN
 IF _n IS NULL THEN RETURN NULL; END IF;
 IF _t='shop_entries' THEN RETURN public.push_shop_entry_title(_n);
 ELSIF _t='shop_deliveries' THEN RETURN public.push_delivery_title(_n);
 ELSIF _t='shop_sales' THEN
  SELECT coalesce(nullif(_n->>'customer_name',''),(SELECT c.name FROM pos_customers c WHERE c.id=nullif(_n->>'customer_id','')::uuid),'Customer') INTO nm;
  RETURN nm||' · Sale · '||public.push_money(nullif(_n->>'total','')::numeric);
 ELSIF _t='pos_payments' THEN
  SELECT coalesce((SELECT c.name FROM pos_customers c WHERE c.id=nullif(_n->>'customer_id','')::uuid),'Customer') INTO nm;
  RETURN nm||' · Payment · '||public.push_money(nullif(_n->>'amount','')::numeric);
 ELSIF _t='employee_entries' THEN
  SELECT coalesce((SELECT e.name FROM employees e WHERE e.id=nullif(_n->>'employee_id','')::uuid),'Employee') INTO nm;
  RETURN nm||' · '||coalesce(nullif(initcap(_n->>'entry_type'),''),'Transaction')||' · '||public.push_money(nullif(_n->>'amount','')::numeric);
 ELSIF _t='employee_expenses' THEN
  SELECT coalesce((SELECT e.name FROM employees e WHERE e.id=nullif(_n->>'employee_id','')::uuid),'Employee') INTO nm;
  RETURN nm||' · Wallet'||coalesce(' '||nullif(lower(_n->>'kind'),''),'')||' · '||public.push_money(nullif(_n->>'amount','')::numeric);
 ELSIF _t='pt_entries' THEN
  SELECT coalesce((SELECT p.name FROM purchaser_companies p WHERE p.id=nullif(_n->>'company_id','')::uuid),'Supplier') INTO nm;
  RETURN nm||' · Purchase · '||public.push_money(coalesce(nullif(_n->>'gross_halalas','')::numeric,0)/100);
 ELSIF _t='shop_purchases' THEN
  RETURN coalesce(nullif(_n->>'supplier_name',''),'Supplier')||' · Purchase · '||public.push_money(nullif(_n->>'total','')::numeric);
 END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.gs_push_created() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n jsonb; m text; amt numeric; who text; uid uuid; ttl text;
BEGIN
 BEGIN
  n:=to_jsonb(NEW);
  IF coalesce((n->>'is_deleted')::boolean,false) THEN RETURN NULL; END IF;
  m:=public.push_module_label(TG_TABLE_NAME);
  amt:=CASE TG_TABLE_NAME
   WHEN 'shop_deliveries' THEN coalesce(nullif(n->>'total_amount','')::numeric,0)
   WHEN 'pt_entries' THEN coalesce(nullif(n->>'gross_halalas','')::numeric,0)/100
   WHEN 'daily_closings' THEN coalesce(nullif(n->>'counted_cash','')::numeric,0)
   WHEN 'shop_sales' THEN coalesce(nullif(n->>'total','')::numeric,0)
   WHEN 'sales_returns' THEN coalesce(nullif(n->>'refund_amount','')::numeric,0)
   ELSE coalesce(nullif(n->>'amount','')::numeric,0) END;
  BEGIN uid:=auth.uid(); EXCEPTION WHEN OTHERS THEN uid:=NULL; END;
  IF uid IS NULL THEN BEGIN uid:=nullif(n->>'created_by','')::uuid; EXCEPTION WHEN OTHERS THEN uid:=NULL; END; END IF;
  IF uid IS NULL THEN BEGIN uid:=nullif(n->>'user_id','')::uuid; EXCEPTION WHEN OTHERS THEN uid:=NULL; END; END IF;
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=uid;
  IF TG_TABLE_NAME='shop_orders' THEN
   PERFORM public.push_enqueue_t(m,'Created','New order #'||coalesce(n->>'order_number','')||' · '||public.push_money(nullif(n->>'total','')::numeric),coalesce(nullif(n->>'customer_name',''),'Customer')||coalesce(' · '||nullif(n->>'customer_mobile',''),''),public.push_url(TG_TABLE_NAME,n->>'id','Created'),NULL);
   RETURN NULL;
  END IF;
  ttl:=public.push_title(TG_TABLE_NAME,n);
  IF ttl IS NOT NULL THEN
   PERFORM public.push_enqueue_t(m,'Created',ttl,coalesce('by '||who,''),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
  ELSE
   PERFORM public.push_enqueue(m,'Created',public.push_money(amt)||E'\n'||coalesce(who,'Someone'),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.gs_push_from_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE who text; ttl text;
BEGIN
 BEGIN
  ttl:=public.push_title(NEW.table_name,coalesce(NEW.new_data,NEW.old_data));
  IF ttl IS NOT NULL THEN
   SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=NEW.changed_by;
   PERFORM public.push_enqueue_t(public.push_module_label(NEW.table_name),NEW.action,ttl,NEW.action||coalesce(' by '||who,''),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  ELSE
   PERFORM public.push_enqueue(public.push_module_label(NEW.table_name),NEW.action,
    left(coalesce(public.gs_log_details(NEW.action,NEW.old_data,NEW.new_data),''),250),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; log kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.shop_purchases'::regclass AND tgname='gs_push_created') THEN
  CREATE TRIGGER gs_push_created AFTER INSERT ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.gs_push_created();
 END IF;
END $$;
