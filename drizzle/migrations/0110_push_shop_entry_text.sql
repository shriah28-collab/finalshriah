-- Shop entry pushes read "Shop · Type · Amount SAR" with "by <name>" underneath.
CREATE OR REPLACE FUNCTION public.push_enqueue_t(_module text,_action text,_title text,_body text,_url text,_actor uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s push_settings;
BEGIN
 BEGIN
  SELECT * INTO s FROM push_settings WHERE id=1;
  IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
  IF coalesce((s.rules->_module->>_action)::boolean,_action='Created') IS NOT TRUE THEN RETURN; END IF;
  INSERT INTO push_outbox(module,action,title,body,url,actor) VALUES(_module,_action,coalesce(_title,_module||' · '||CASE _action WHEN 'Created' THEN 'New' ELSE _action END),left(_body,300),coalesce(_url,'/'),_actor);
  PERFORM push_dispatch();
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push enqueue failed; ERP write kept: %',SQLERRM;
 END;
END $$;
REVOKE ALL ON FUNCTION public.push_enqueue_t(text,text,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.push_enqueue_t(text,text,text,text,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.push_enqueue(_module text,_action text,_body text,_url text,_actor uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT public.push_enqueue_t(_module,_action,NULL,_body,_url,_actor)
$$;

CREATE OR REPLACE FUNCTION public.push_shop_entry_title(_n jsonb) RETURNS text LANGUAGE plpgsql STABLE SET search_path=public AS $$
DECLARE shop text; t text; amt numeric;
BEGIN
 SELECT coalesce(nullif(display_name,''),nullif(name,''),'Shop') INTO shop FROM shops WHERE id=nullif(_n->>'shop_id','')::uuid;
 t:=lower(coalesce(_n->>'entry_type',''));
 amt:=CASE t
  WHEN 'sale' THEN coalesce(nullif(_n->>'pos_sale','')::numeric,0)+coalesce(nullif(_n->>'cash_sale','')::numeric,0)+coalesce(nullif(_n->>'bank_sale','')::numeric,0)+coalesce(nullif(_n->>'credit_sale','')::numeric,0)
  WHEN 'withdraw' THEN coalesce(nullif(_n->>'withdraw_amount','')::numeric,0)
  WHEN 'expense' THEN coalesce(nullif(_n->>'expense_amount','')::numeric,0)
  WHEN 'purchase' THEN coalesce(nullif(_n->>'purchase_amount','')::numeric,0)
  ELSE coalesce(nullif(_n->>'pos_sale','')::numeric,0)+coalesce(nullif(_n->>'cash_sale','')::numeric,0)+coalesce(nullif(_n->>'bank_sale','')::numeric,0)+coalesce(nullif(_n->>'credit_sale','')::numeric,0)+coalesce(nullif(_n->>'withdraw_amount','')::numeric,0)+coalesce(nullif(_n->>'expense_amount','')::numeric,0)+coalesce(nullif(_n->>'purchase_amount','')::numeric,0) END;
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
  IF TG_TABLE_NAME='shop_entries' THEN
   PERFORM public.push_enqueue_t(m,'Created',public.push_shop_entry_title(n),'by '||coalesce(who,'someone'),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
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
  IF NEW.table_name='shop_entries' THEN
   SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id=NEW.changed_by;
   PERFORM public.push_enqueue_t(public.push_module_label(NEW.table_name),NEW.action,public.push_shop_entry_title(coalesce(NEW.new_data,NEW.old_data)),NEW.action||' by '||coalesce(who,'someone'),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  ELSE
   PERFORM public.push_enqueue(public.push_module_label(NEW.table_name),NEW.action,
    left(coalesce(public.gs_log_details(NEW.action,NEW.old_data,NEW.new_data),''),250),public.push_url(NEW.table_name,NEW.record_id::text,NEW.action),NEW.changed_by);
  END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; log kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
