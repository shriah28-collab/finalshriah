-- 0105: Web Push entry notifications. Admins get a push when someone creates / edits / deletes an entry.
-- Which modules and actions notify is chosen in Settings (push_settings.rules). Tables are service-role only.
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
 id bigserial PRIMARY KEY, user_id uuid NOT NULL, endpoint text NOT NULL UNIQUE, p256dh text NOT NULL, auth text NOT NULL,
 user_agent text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON public.push_subscriptions(user_id);
CREATE TABLE IF NOT EXISTS public.push_settings (
 id int PRIMARY KEY DEFAULT 1 CHECK (id=1), enabled boolean NOT NULL DEFAULT true,
 rules jsonb NOT NULL DEFAULT '{}'::jsonb, notify_self boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.push_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS public.push_vapid (id int PRIMARY KEY DEFAULT 1 CHECK (id=1), public_key text NOT NULL, private_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.push_outbox (
 id bigserial PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), module text NOT NULL, action text NOT NULL,
 title text NOT NULL, body text NOT NULL, url text NOT NULL DEFAULT '/', actor uuid, sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS push_outbox_unsent_idx ON public.push_outbox(id) WHERE sent_at IS NULL;
CREATE TABLE IF NOT EXISTS public.push_tickets (token_hash text PRIMARY KEY, expires_at timestamptz NOT NULL, consumed_at timestamptz);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_vapid ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions,public.push_settings,public.push_vapid,public.push_outbox,public.push_tickets FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.push_subscriptions,public.push_settings,public.push_vapid,public.push_outbox,public.push_tickets TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.push_subscriptions_id_seq,public.push_outbox_id_seq TO service_role;

-- Ticket consumption (same pattern as the report tickets): one use, short life.
CREATE OR REPLACE FUNCTION public.push_consume_ticket(_token text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n int;
BEGIN
 UPDATE push_tickets SET consumed_at=now() WHERE token_hash=encode(sha256(convert_to(_token,'UTF8')),'hex') AND consumed_at IS NULL AND expires_at>now();
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n>0;
END $$;
REVOKE ALL ON FUNCTION public.push_consume_ticket(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.push_consume_ticket(text) TO service_role;

-- Atomically take the unsent notifications.
CREATE OR REPLACE FUNCTION public.push_claim_outbox(_limit int DEFAULT 20) RETURNS SETOF public.push_outbox LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 UPDATE push_outbox o SET sent_at=now() WHERE o.id IN (SELECT id FROM push_outbox WHERE sent_at IS NULL ORDER BY id LIMIT greatest(1,_limit) FOR UPDATE SKIP LOCKED) RETURNING o.*;
$$;
REVOKE ALL ON FUNCTION public.push_claim_outbox(int) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.push_claim_outbox(int) TO service_role;

CREATE OR REPLACE FUNCTION public.push_dispatch() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE token text;
BEGIN
 IF EXISTS (SELECT 1 FROM push_tickets WHERE consumed_at IS NULL AND expires_at>now()) THEN RETURN; END IF;
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 INSERT INTO push_tickets(token_hash,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),now()+interval '30 seconds');
 PERFORM net.http_post(url:='https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/push-event',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=20000);
END $$;
REVOKE ALL ON FUNCTION public.push_dispatch() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.push_dispatch() TO service_role;

-- Enqueue one notification if Settings allow it. Never raises: an ERP write must not fail because of a push.
CREATE OR REPLACE FUNCTION public.push_enqueue(_module text,_action text,_body text,_url text,_actor uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s push_settings;
BEGIN
 BEGIN
  SELECT * INTO s FROM push_settings WHERE id=1;
  IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
  IF coalesce((s.rules->_module->>_action)::boolean,_action='Created') IS NOT TRUE THEN RETURN; END IF;
  INSERT INTO push_outbox(module,action,title,body,url,actor) VALUES(_module,_action,_module||' · '||_action,left(_body,300),coalesce(_url,'/'),_actor);
  PERFORM push_dispatch();
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push enqueue failed; ERP write kept: %',SQLERRM;
 END;
END $$;
REVOKE ALL ON FUNCTION public.push_enqueue(text,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.push_enqueue(text,text,text,text,uuid) TO service_role;

-- "Created" entries: row trigger on every entry table.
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
  PERFORM public.push_enqueue(m,'Created',trim(both ' ' from 'Amount '||round(amt,2)||' · '||coalesce('by '||who,'by someone')||' · '||coalesce(n->>'txn_date',n->>'entry_date',n->>'closing_date',n->>'expense_date',left(n->>'created_at',10),'')),'/',uid);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; ERP write kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_push_created() FROM PUBLIC,anon,authenticated;

-- Module label, shared with the log sheet wording.
CREATE OR REPLACE FUNCTION public.push_module_label(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE _t WHEN 'shop_entries' THEN 'Shop Entry' WHEN 'shop_deliveries' THEN 'Shop Delivery' WHEN 'pt_entries' THEN 'Purchase Tax' WHEN 'daily_closings' THEN 'Daily Closing' WHEN 'employee_entries' THEN 'Employee' WHEN 'employee_expenses' THEN 'My Wallet' WHEN 'company_transactions' THEN 'Company Transaction' WHEN 'shop_sales' THEN 'Wholesale Invoice' WHEN 'pos_payments' THEN 'Customer Payment' WHEN 'sales_returns' THEN 'Sales Return' WHEN 'wholesale_expenses' THEN 'Wholesale Expense' ELSE _t END
$$;

-- Edited / Deleted / Restored come from the change log.
CREATE OR REPLACE FUNCTION public.gs_push_from_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 BEGIN
  PERFORM public.push_enqueue(public.push_module_label(NEW.table_name),NEW.action,
   left(coalesce(public.gs_log_details(NEW.action,NEW.old_data,NEW.new_data),''),250),'/',NEW.changed_by);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push capture failed; log kept: %',SQLERRM;
 END;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_push_from_log() FROM PUBLIC,anon,authenticated;

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['shop_entries','shop_deliveries','pt_entries','daily_closings','employee_entries','employee_expenses','company_transactions','shop_sales','pos_payments','sales_returns','wholesale_expenses'] LOOP
  IF to_regclass('public.'||t) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=('public.'||t)::regclass AND tgname='gs_push_created') THEN
   EXECUTE format('CREATE TRIGGER gs_push_created AFTER INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.gs_push_created()',t);
  END IF;
 END LOOP;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.gs_change_log'::regclass AND tgname='gs_push_from_log') THEN
  CREATE TRIGGER gs_push_from_log AFTER INSERT ON public.gs_change_log FOR EACH ROW EXECUTE FUNCTION public.gs_push_from_log();
 END IF;
END $$;

-- Per-user control: admin grants which entry alerts each non-admin user may receive (access);
-- the user can then switch off any granted alert for themselves (prefs). Admins always have every alert.
CREATE TABLE IF NOT EXISTS public.push_user_access (
 user_id uuid PRIMARY KEY, access jsonb NOT NULL DEFAULT '{}'::jsonb, prefs jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.push_user_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_user_access FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.push_user_access TO service_role;
