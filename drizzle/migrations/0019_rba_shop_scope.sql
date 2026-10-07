ALTER TABLE public.rba_user_settings
  ADD COLUMN IF NOT EXISTS all_shops boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS designation text,
  ADD COLUMN IF NOT EXISTS notes text;

CREATE TABLE public.rba_user_shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  assigned_by uuid,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, shop_id)
);
-- Optional per-role shop scope. No rows for (user, role) = role applies to all the user's shops.
CREATE TABLE public.rba_user_role_shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role_id uuid NOT NULL REFERENCES public.rba_roles(id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  assigned_by uuid,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role_id, shop_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rba_user_shops, public.rba_user_role_shops TO authenticated;
GRANT ALL ON public.rba_user_shops, public.rba_user_role_shops TO service_role;
ALTER TABLE public.rba_user_shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_user_role_shops ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rba read own or manage shops" ON public.rba_user_shops FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.rba_can_manage());
CREATE POLICY "rba manage shops" ON public.rba_user_shops FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());
CREATE POLICY "rba read own or manage role shops" ON public.rba_user_role_shops FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.rba_can_manage());
CREATE POLICY "rba manage role shops" ON public.rba_user_role_shops FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());
ALTER PUBLICATION supabase_realtime ADD TABLE public.rba_user_shops, public.rba_user_role_shops;

CREATE OR REPLACE FUNCTION public.rba_controlled(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT _uid IS NOT NULL
    AND NOT (public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin'))
    AND COALESCE((SELECT enabled FROM public.rba_user_settings WHERE user_id=_uid), false)
$$;

CREATE OR REPLACE FUNCTION public.rba_shop_ok(_uid uuid, _shop uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT NOT COALESCE((SELECT access_disabled FROM public.rba_user_settings WHERE user_id=_uid), false) AND (
    _shop IS NULL
    OR COALESCE((SELECT all_shops FROM public.rba_user_settings WHERE user_id=_uid), false)
    OR EXISTS (SELECT 1 FROM public.rba_user_shops WHERE user_id=_uid AND shop_id=_shop)
    OR EXISTS (SELECT 1 FROM public.rba_user_role_shops WHERE user_id=_uid AND shop_id=_shop AND status='active'))
$$;

-- Permission check for a specific shop (null shop = any of the user's scopes).
CREATE OR REPLACE FUNCTION public.rba_allows_shop(_uid uuid, _key text, _shop uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE
    WHEN NOT public.rba_controlled(_uid) THEN true
    WHEN COALESCE((SELECT access_disabled FROM public.rba_user_settings WHERE user_id=_uid), false) THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.rba_user_roles ur
      JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
      JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key=_key
      WHERE ur.user_id=_uid AND (
        _shop IS NULL
        OR (EXISTS (SELECT 1 FROM public.rba_user_role_shops s WHERE s.user_id=_uid AND s.role_id=ur.role_id AND s.status='active')
            AND EXISTS (SELECT 1 FROM public.rba_user_role_shops s WHERE s.user_id=_uid AND s.role_id=ur.role_id AND s.shop_id=_shop AND s.status='active'))
        OR (NOT EXISTS (SELECT 1 FROM public.rba_user_role_shops s WHERE s.user_id=_uid AND s.role_id=ur.role_id AND s.status='active')
            AND (COALESCE((SELECT all_shops FROM public.rba_user_settings WHERE user_id=_uid), false)
                 OR EXISTS (SELECT 1 FROM public.rba_user_shops us WHERE us.user_id=_uid AND us.shop_id=_shop)))))
  END
$$;

-- Shop isolation: Rules By Ahsan users see only their assigned shops everywhere this check is used.
CREATE OR REPLACE FUNCTION public.user_can_access_shop(_user uuid, _shop_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT
    _user IS NOT NULL AND (
      CASE WHEN public.rba_controlled(_user) THEN public.rba_shop_ok(_user, _shop_id)
      ELSE (
        public.has_role(_user, 'admin'::public.app_role)
        OR public.has_role(_user, 'manager'::public.app_role)
        OR _shop_id IS NULL
        OR EXISTS (SELECT 1 FROM public.user_shop_access usa WHERE usa.user_id = _user AND usa.shop_id = _shop_id)
      ) END
    )
$function$;

CREATE OR REPLACE FUNCTION public.rba_entry_section(_t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _t WHEN 'sale' THEN 'sales' WHEN 'purchase' THEN 'purchase' WHEN 'expense' THEN 'expense' WHEN 'withdraw' THEN 'withdraw' WHEN 'deposit' THEN 'deposit' ELSE _t END
$$;

CREATE OR REPLACE FUNCTION public.rba_can_read_entry(_uid uuid, _type text, _shop uuid, _created_by uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE
    WHEN NOT public.rba_controlled(_uid) THEN true
    WHEN _type='sale' THEN public.rba_allows_shop(_uid,'shop.sales.view_all',_shop)
      OR (_created_by=_uid AND public.rba_allows_shop(_uid,'shop.sales.view_own',_shop))
    ELSE public.rba_allows_shop(_uid,'shop.'||public.rba_entry_section(_type)||'.view',_shop)
  END
$$;

CREATE POLICY "rba scoped read shop_entries" ON public.shop_entries AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_can_read_entry(auth.uid(), entry_type, shop_id, created_by));

CREATE OR REPLACE FUNCTION public.rba_shop_entries_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid := auth.uid(); sec text; act text; ok boolean; r record;
BEGIN
  IF NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  r := COALESCE(NEW, OLD);
  sec := public.rba_entry_section(r.entry_type);
  IF TG_OP='INSERT' THEN act := 'create';
  ELSIF TG_OP='DELETE' OR (NEW.is_deleted IS TRUE AND OLD.is_deleted IS NOT TRUE) THEN act := 'delete';
  ELSE act := 'edit'; END IF;
  -- Shop scope (also re-check the old shop when an edit moves a record)
  IF NOT public.rba_shop_ok(uid, r.shop_id) OR (TG_OP='UPDATE' AND NOT public.rba_shop_ok(uid, OLD.shop_id)) THEN
    RAISE EXCEPTION 'Permission denied: you are not assigned to this shop' USING ERRCODE='42501';
  END IF;
  IF sec='sales' AND act IN ('edit','delete') THEN
    ok := public.rba_allows_shop(uid,'shop.sales.'||act||'_all',r.shop_id)
       OR (OLD.created_by=uid AND public.rba_allows_shop(uid,'shop.sales.'||act||'_own',r.shop_id));
  ELSE
    ok := public.rba_allows_shop(uid,'shop.'||sec||'.'||act,r.shop_id);
  END IF;
  IF NOT ok THEN
    RAISE EXCEPTION 'Permission denied: you are not allowed to % % entries for this shop', act, r.entry_type USING ERRCODE='42501';
  END IF;
  IF TG_OP='INSERT' THEN
    INSERT INTO public.rba_audit_logs(actor_user_id, target_user_id, action_type, new_value)
    VALUES (uid, uid, r.entry_type||'_created', jsonb_build_object('shop_id', r.shop_id, 'entry_id', r.id, 'date', r.txn_date));
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER rba_enforce_shop_entries BEFORE INSERT OR UPDATE OR DELETE ON public.shop_entries
  FOR EACH ROW EXECUTE FUNCTION public.rba_shop_entries_trg();