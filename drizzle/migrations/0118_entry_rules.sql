-- Entry Rules: admin-set limits for non-admin users (defaults + per-user overrides) + approvals.
ALTER TABLE public.shop_entries ADD COLUMN IF NOT EXISTS delete_reason text;

CREATE TABLE IF NOT EXISTS public.entry_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE, -- NULL = defaults for everyone
  rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS entry_rules_one_default ON public.entry_rules ((user_id IS NULL)) WHERE user_id IS NULL;
ALTER TABLE public.entry_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS er_admin_all ON public.entry_rules;
CREATE POLICY er_admin_all ON public.entry_rules FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));

INSERT INTO public.entry_rules (user_id, rules)
SELECT NULL, jsonb_build_object(
  'types', jsonb_build_object('sale',true,'purchase',true,'expense',true,'withdraw',true),
  'edit_days', NULL, 'delete_days', NULL, 'own_only', false, 'max_amount', NULL,
  'delete_reason', false, 'lock_after_closing', false,
  'work_from', NULL, 'work_to', NULL,
  'view_cash', true, 'can_view_reports', true, 'can_export', true,
  'view_days', NULL, 'negative_cash', 'off',
  'idle_logout_min', NULL, 'require_pin', false)
WHERE NOT EXISTS (SELECT 1 FROM public.entry_rules WHERE user_id IS NULL);

CREATE TABLE IF NOT EXISTS public.entry_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('create','edit','delete')),
  entry_id uuid,
  entry_type text,
  amount numeric,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','used')),
  decided_by uuid, decided_at timestamptz, expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.entry_approvals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ea_read ON public.entry_approvals;
CREATE POLICY ea_read ON public.entry_approvals FOR SELECT TO authenticated
  USING (requested_by = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));

CREATE OR REPLACE FUNCTION public.er_is_admin(_u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS
$$ SELECT public.has_role(_u,'admin') OR public.has_role(_u,'super_admin') $$;

CREATE OR REPLACE FUNCTION public.er_rules(_u uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS
$$ SELECT COALESCE((SELECT rules FROM public.entry_rules WHERE user_id IS NULL),'{}'::jsonb)
        || COALESCE((SELECT rules FROM public.entry_rules WHERE user_id=_u),'{}'::jsonb) $$;

CREATE OR REPLACE FUNCTION public.er_my_rules() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS
$$ SELECT CASE WHEN auth.uid() IS NULL OR public.er_is_admin(auth.uid()) THEN '{"admin":true}'::jsonb ELSE public.er_rules(auth.uid()) END $$;

CREATE OR REPLACE FUNCTION public.er_request_approval(_action text,_entry uuid,_type text,_amount numeric,_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  SELECT id INTO _id FROM public.entry_approvals WHERE requested_by=auth.uid() AND action=_action AND status='pending'
    AND entry_id IS NOT DISTINCT FROM _entry AND entry_type IS NOT DISTINCT FROM _type LIMIT 1;
  IF _id IS NOT NULL THEN
    UPDATE public.entry_approvals SET amount=_amount, reason=_reason WHERE id=_id;
    RETURN _id;
  END IF;
  INSERT INTO public.entry_approvals(requested_by,action,entry_id,entry_type,amount,reason)
  VALUES (auth.uid(),_action,_entry,_type,_amount,left(_reason,300)) RETURNING id INTO _id;
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.er_decide_approval(_id uuid,_approve boolean,_hours int DEFAULT 24)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can decide'; END IF;
  UPDATE public.entry_approvals SET status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
    decided_by=auth.uid(), decided_at=now(), expires_at=CASE WHEN _approve THEN now()+make_interval(hours=>GREATEST(1,LEAST(_hours,168))) END
  WHERE id=_id AND status='pending';
END $$;

CREATE OR REPLACE FUNCTION public.er_use_approval(_u uuid,_action text,_entry uuid,_type text,_amount numeric) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid;
BEGIN
  SELECT id INTO _id FROM public.entry_approvals
   WHERE requested_by=_u AND action=_action AND status='approved' AND expires_at > now()
     AND ((_entry IS NOT NULL AND entry_id=_entry) OR (_entry IS NULL AND entry_id IS NULL AND entry_type IS NOT DISTINCT FROM _type AND COALESCE(amount,0) >= COALESCE(_amount,0)))
   ORDER BY decided_at LIMIT 1 FOR UPDATE;
  IF _id IS NULL THEN RETURN false; END IF;
  UPDATE public.entry_approvals SET status='used' WHERE id=_id;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.er_enforce_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  _u uuid := auth.uid(); r jsonb; t text; act text; amt numeric; oldamt numeric; lim numeric;
  today date := (timezone('Asia/Riyadh', now()))::date; nowt time := (timezone('Asia/Riyadh', now()))::time;
  d date; wf time; wt time; own_amt numeric;
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN COALESCE(NEW, OLD); END IF;
  r := public.er_rules(_u);
  t := COALESCE(NEW.entry_type, OLD.entry_type);
  IF TG_OP = 'DELETE' OR (TG_OP='UPDATE' AND NEW.is_deleted IS TRUE AND COALESCE(OLD.is_deleted,false) IS NOT TRUE) THEN act := 'delete';
  ELSIF TG_OP = 'UPDATE' THEN act := 'edit'; ELSE act := 'create'; END IF;
  -- bookkeeping-only updates (soft-delete restore etc. are handled elsewhere)
  IF TG_OP='UPDATE' AND act='edit' AND COALESCE(OLD.is_deleted,false) IS TRUE THEN RETURN NEW; END IF;

  -- working hours (Saudi time)
  IF NULLIF(r->>'work_from','') IS NOT NULL AND NULLIF(r->>'work_to','') IS NOT NULL THEN
    wf := (r->>'work_from')::time; wt := (r->>'work_to')::time;
    IF (wf <= wt AND NOT (nowt >= wf AND nowt <= wt)) OR (wf > wt AND NOT (nowt >= wf OR nowt <= wt)) THEN
      RAISE EXCEPTION 'ER_BLOCKED: Entries are allowed only between % and % (Saudi time)', to_char(wf,'HH24:MI'), to_char(wt,'HH24:MI') USING ERRCODE='42501';
    END IF;
  END IF;

  -- allowed entry types
  IF act='create' AND COALESCE((r->'types'->>t),'true') = 'false' THEN
    RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to add % entries', t USING ERRCODE='42501';
  END IF;

  -- closing lock (a daily closing exists for that date)
  d := COALESCE(OLD.txn_date, NEW.txn_date);
  IF COALESCE((r->>'lock_after_closing')::boolean,false) AND EXISTS (SELECT 1 FROM public.daily_closings WHERE closing_date=d AND COALESCE(is_deleted,false)=false) THEN
    RAISE EXCEPTION 'ER_BLOCKED: Daily closing for % is done. This date is locked', d USING ERRCODE='42501';
  END IF;

  IF act IN ('edit','delete') THEN
    IF COALESCE((r->>'own_only')::boolean,false) AND OLD.created_by IS DISTINCT FROM _u THEN
      RAISE EXCEPTION 'ER_BLOCKED: You can change only your own entries' USING ERRCODE='42501';
    END IF;
    lim := NULLIF(r->>(CASE WHEN act='delete' THEN 'delete_days' ELSE 'edit_days' END),'')::numeric;
    IF lim IS NOT NULL AND (today - OLD.txn_date) > lim THEN
      IF NOT public.er_use_approval(_u, act, OLD.id, OLD.entry_type, NULL) THEN
        RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%||This entry is older than % day(s). Admin approval needed', act, OLD.id, OLD.entry_type, lim::int USING ERRCODE='42501';
      END IF;
    END IF;
    IF act='delete' AND COALESCE((r->>'delete_reason')::boolean,false) AND length(trim(COALESCE(NEW.delete_reason,''))) < 3 THEN
      RAISE EXCEPTION 'ER_BLOCKED: Please write a reason for deleting' USING ERRCODE='42501';
    END IF;
  END IF;

  -- max amount per entry (create, or edit that raises the amount)
  IF act IN ('create','edit') AND NULLIF(r->>'max_amount','') IS NOT NULL THEN
    amt := GREATEST(COALESCE(NEW.pos_sale,0), COALESCE(NEW.cash_sale,0)+COALESCE(NEW.bank_sale,0)+COALESCE(NEW.credit_sale,0),
                    COALESCE(NEW.purchase_amount,0), COALESCE(NEW.withdraw_amount,0), COALESCE(NEW.expense_amount,0));
    IF act='edit' THEN
      oldamt := GREATEST(COALESCE(OLD.pos_sale,0), COALESCE(OLD.cash_sale,0)+COALESCE(OLD.bank_sale,0)+COALESCE(OLD.credit_sale,0),
                    COALESCE(OLD.purchase_amount,0), COALESCE(OLD.withdraw_amount,0), COALESCE(OLD.expense_amount,0));
    END IF;
    IF amt > (r->>'max_amount')::numeric AND (act='create' OR amt > oldamt) THEN
      IF NOT public.er_use_approval(_u, act, CASE WHEN act='create' THEN NULL ELSE OLD.id END, t, amt) THEN
        RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%|%|Amount % is above your limit (%). Admin approval needed', act, CASE WHEN act='create' THEN '' ELSE OLD.id::text END, t, amt, amt, (r->>'max_amount') USING ERRCODE='42501';
      END IF;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

DROP TRIGGER IF EXISTS trg_er_enforce ON public.shop_entries;
CREATE TRIGGER trg_er_enforce BEFORE INSERT OR UPDATE OR DELETE ON public.shop_entries
  FOR EACH ROW EXECUTE FUNCTION public.er_enforce_trg();

REVOKE ALL ON FUNCTION public.er_enforce_trg() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.er_use_approval(uuid,text,uuid,text,numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.er_rules(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.er_request_approval(text,uuid,text,numeric,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.er_decide_approval(uuid,boolean,int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.er_my_rules() TO authenticated;
GRANT EXECUTE ON FUNCTION public.er_request_approval(text,uuid,text,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.er_decide_approval(uuid,boolean,int) TO authenticated;

-- Table privileges (RLS still limits writes to admins)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.entry_rules TO authenticated;
GRANT SELECT ON public.entry_approvals TO authenticated;
REVOKE ALL ON public.entry_rules FROM anon;
REVOKE ALL ON public.entry_approvals FROM anon;

-- Only people who can open the Shop page are listed in Entry Rules.
CREATE OR REPLACE FUNCTION public.er_shop_users()
RETURNS TABLE(id uuid, full_name text, email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins' USING ERRCODE='42501'; END IF;
  RETURN QUERY
  SELECT p.id, p.full_name, p.email FROM public.profiles p
  WHERE NOT COALESCE(p.is_disabled,false)
    AND NOT public.er_is_admin(p.id)
    AND (
      CASE WHEN public.rba_controlled(p.id)
        THEN public.rba_has(p.id,'shop.view')
        ELSE EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p.id AND ur.role::text IN ('manager','cashier','staff'))
             OR EXISTS (SELECT 1 FROM public.user_page_access a WHERE a.user_id=p.id AND a.page_key='shop')
      END)
  ORDER BY p.full_name;
END $$;
REVOKE ALL ON FUNCTION public.er_shop_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.er_shop_users() TO authenticated;
