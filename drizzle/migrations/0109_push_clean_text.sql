-- Cleaner push text: "Shop Entry · New" with the amount and who did it.
CREATE OR REPLACE FUNCTION public.push_enqueue(_module text,_action text,_body text,_url text,_actor uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s push_settings;
BEGIN
 BEGIN
  SELECT * INTO s FROM push_settings WHERE id=1;
  IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
  IF coalesce((s.rules->_module->>_action)::boolean,_action='Created') IS NOT TRUE THEN RETURN; END IF;
  INSERT INTO push_outbox(module,action,title,body,url,actor) VALUES(_module,_action,_module||' · '||CASE _action WHEN 'Created' THEN 'New' ELSE _action END,left(_body,300),coalesce(_url,'/'),_actor);
  PERFORM push_dispatch();
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push enqueue failed; ERP write kept: %',SQLERRM;
 END;
END $$;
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
  PERFORM public.push_enqueue(m,'Created',regexp_replace(to_char(round(amt,2),'FM999,999,999,990.00'),'\.00$','')||' SAR'||E'\n'||coalesce(who,'Someone'),public.push_url(TG_TABLE_NAME,n->>'id','Created'),uid);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
