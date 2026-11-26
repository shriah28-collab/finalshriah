-- Orders placed on the wholesale customer website now send a push.
CREATE OR REPLACE FUNCTION public.push_module_label(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE _t WHEN 'shop_entries' THEN 'Shop Entry' WHEN 'shop_deliveries' THEN 'Shop Delivery' WHEN 'pt_entries' THEN 'Purchase Tax' WHEN 'daily_closings' THEN 'Daily Closing' WHEN 'employee_entries' THEN 'Employee' WHEN 'employee_expenses' THEN 'My Wallet' WHEN 'company_transactions' THEN 'Company Transaction' WHEN 'shop_sales' THEN 'Wholesale Invoice' WHEN 'pos_payments' THEN 'Customer Payment' WHEN 'sales_returns' THEN 'Sales Return' WHEN 'wholesale_expenses' THEN 'Wholesale Expense' WHEN 'shop_orders' THEN 'Website Order' ELSE _t END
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
  ELSE '/' END
$$;

CREATE OR REPLACE FUNCTION public.gs_push_created() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n jsonb; m text; amt numeric; who text; uid uuid; ttl text;
BEGIN
 BEGIN
  n:=to_jsonb(NEW);
  IF coalesce((n->>'is_deleted')::boolean,false) THEN RETURN NULL; END IF;
  m:=public.push_module_label(TG_TABLE_NAME);
  amt:=CASE TG_TABLE_NAME
   WHEN 'shop_entries' THEN 0
   WHEN 'shop_deliveries' THEN coalesce(nullif(n->>'total_amount','')::numeric,0)
   WHEN 'pt_entries' THEN coalesce(nullif(n->>'gross_halalas','')::numeric,0)/100
   WHEN 'daily_closings' THEN coalesce(nullif(n->>'counted_cash','')::numeric,0)
   WHEN 'shop_sales' THEN coalesce(nullif(n->>'total','')::numeric,0)
   WHEN 'sales_returns' THEN coalesce(nullif(n->>'refund_amount','')::numeric,0)
   ELSE coalesce(nullif(n->>'amount','')::numeric,0) END;
  BEGIN uid:=auth.uid(); EXCEPTION WHEN OTHERS THEN uid:=NULL; END;
  IF uid IS NULL THEN BEGIN uid:=nullif(n->>'created_by','')::uuid; EXCEPTION WHEN OTHERS THEN uid:=NULL; END; END IF;
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=uid;
  IF TG_TABLE_NAME='shop_orders' THEN
   PERFORM public.push_enqueue_t(m,'Created','New order #'||coalesce(n->>'order_number','')||' · '||regexp_replace(to_char(round(coalesce(nullif(n->>'total','')::numeric,0),2),'FM999,999,999,990.00'),'\.00$','')||' SAR',coalesce(nullif(n->>'customer_name',''),'Customer')||coalesce(' · '||nullif(n->>'customer_mobile',''),''),public.push_url(TG_TABLE_NAME,n->>'id','Created'),NULL);
  ELSIF TG_TABLE_NAME IN ('shop_entries','shop_deliveries') THEN
   PERFORM public.push_enqueue_t(m,'Created',CASE WHEN TG_TABLE_NAME='shop_entries' THEN public.push_shop_entry_title(n) ELSE public.push_delivery_title(n) END,'by '||coalesce(who,'someone'),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
  ELSE
   PERFORM public.push_enqueue(m,'Created',regexp_replace(to_char(round(amt,2),'FM999,999,999,990.00'),'\.00$','')||' SAR'||E'\n'||coalesce(who,'Someone'),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.shop_orders'::regclass AND tgname='gs_push_created') THEN
  CREATE TRIGGER gs_push_created AFTER INSERT ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION public.gs_push_created();
 END IF;
END $$;
