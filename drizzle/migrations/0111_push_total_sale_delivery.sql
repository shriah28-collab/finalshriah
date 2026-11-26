-- Total Sale = cash+bank+credit (no POS); deliveries read "<Shop> · Delivery · amount".
CREATE OR REPLACE FUNCTION public.push_delivery_title(_n jsonb) RETURNS text LANGUAGE plpgsql STABLE SET search_path=public AS $$
DECLARE shop text;
BEGIN
 SELECT coalesce(nullif(display_name,''),nullif(name,''),'Shop') INTO shop FROM shops WHERE id=nullif(_n->>'shop_id','')::uuid;
 RETURN coalesce(shop,'Shop')||' · Delivery · '||regexp_replace(to_char(round(coalesce(nullif(_n->>'total_amount','')::numeric,0),2),'FM999,999,999,990.00'),'\.00$','')||' SAR';
END $$;

CREATE OR REPLACE FUNCTION public.push_shop_entry_title(_n jsonb) RETURNS text LANGUAGE plpgsql STABLE SET search_path=public AS $$
DECLARE shop text; t text; amt numeric;
BEGIN
 SELECT coalesce(nullif(display_name,''),nullif(name,''),'Shop') INTO shop FROM shops WHERE id=nullif(_n->>'shop_id','')::uuid;
 t:=lower(coalesce(_n->>'entry_type',''));
 amt:=CASE t
  WHEN 'sale' THEN coalesce(nullif(_n->>'cash_sale','')::numeric,0)+coalesce(nullif(_n->>'bank_sale','')::numeric,0)+coalesce(nullif(_n->>'credit_sale','')::numeric,0)
  WHEN 'withdraw' THEN coalesce(nullif(_n->>'withdraw_amount','')::numeric,0)
  WHEN 'expense' THEN coalesce(nullif(_n->>'expense_amount','')::numeric,0)
  WHEN 'purchase' THEN coalesce(nullif(_n->>'purchase_amount','')::numeric,0)
  ELSE coalesce(nullif(_n->>'cash_sale','')::numeric,0)+coalesce(nullif(_n->>'bank_sale','')::numeric,0)+coalesce(nullif(_n->>'credit_sale','')::numeric,0)+coalesce(nullif(_n->>'withdraw_amount','')::numeric,0)+coalesce(nullif(_n->>'expense_amount','')::numeric,0)+coalesce(nullif(_n->>'purchase_amount','')::numeric,0) END;
 RETURN coalesce(shop,'Shop')||' · '||coalesce(nullif(initcap(t),''),'Entry')||' · '||regexp_replace(to_char(round(amt,2),'FM999,999,999,990.00'),'\.00$','')||' SAR';
END $$;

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
  IF TG_TABLE_NAME IN ('shop_entries','shop_deliveries') THEN
   PERFORM public.push_enqueue_t(m,'Created',CASE WHEN TG_TABLE_NAME='shop_entries' THEN public.push_shop_entry_title(n) ELSE public.push_delivery_title(n) END,'by '||coalesce(who,'someone'),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
  ELSE
   PERFORM public.push_enqueue(m,'Created',regexp_replace(to_char(round(amt,2),'FM999,999,999,990.00'),'\.00$','')||' SAR'||E'\n'||coalesce(who,'Someone'),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.gs_push_from_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE who text;
BEGIN
 BEGIN
  IF NEW.table_name IN ('shop_entries','shop_deliveries') THEN
   SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=NEW.changed_by;
   PERFORM public.push_enqueue_t(public.push_module_label(NEW.table_name),NEW.action,CASE WHEN NEW.table_name='shop_entries' THEN public.push_shop_entry_title(coalesce(NEW.new_data,NEW.old_data)) ELSE public.push_delivery_title(coalesce(NEW.new_data,NEW.old_data)) END,NEW.action||' by '||coalesce(who,'someone'),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  ELSE
   PERFORM public.push_enqueue(public.push_module_label(NEW.table_name),NEW.action,
    left(coalesce(public.gs_log_details(NEW.action,NEW.old_data,NEW.new_data),''),250),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; log kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
