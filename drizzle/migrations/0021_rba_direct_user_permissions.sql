-- Rules By Ahsan: direct User -> Permissions (no roles). Default deny.
CREATE TABLE public.rba_user_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  permission_key text NOT NULL,
  allowed boolean NOT NULL DEFAULT true,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, permission_key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rba_user_permissions TO authenticated;
GRANT ALL ON public.rba_user_permissions TO service_role;
ALTER TABLE public.rba_user_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rba read own or manage perms" ON public.rba_user_permissions FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.rba_can_manage());
CREATE POLICY "rba manage user perms" ON public.rba_user_permissions FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

COMMENT ON TABLE public.rba_roles IS 'DEPRECATED: Rules By Ahsan no longer uses roles (direct user permissions).';
COMMENT ON TABLE public.rba_role_permissions IS 'DEPRECATED: replaced by rba_user_permissions.';
COMMENT ON TABLE public.rba_user_roles IS 'DEPRECATED: replaced by rba_user_permissions.';
COMMENT ON TABLE public.rba_user_role_shops IS 'DEPRECATED: replaced by rba_user_shops.';

-- Controlled = non-admin user with Rules By Ahsan switched on.
CREATE OR REPLACE FUNCTION public.rba_controlled(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT _uid IS NOT NULL
    AND NOT (public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin'))
    AND COALESCE((SELECT enabled AND NOT access_disabled FROM public.rba_user_settings WHERE user_id=_uid), false)
$$;

CREATE OR REPLACE FUNCTION public.rba_has(_uid uuid, _key text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM public.rba_user_permissions WHERE user_id=_uid AND permission_key=_key AND allowed)
$$;

CREATE OR REPLACE FUNCTION public.rba_allows(_uid uuid, _key text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true ELSE public.rba_has(_uid,_key) END
$$;

-- Strict: no shop (NULL) never passes for a controlled user.
CREATE OR REPLACE FUNCTION public.rba_shop_ok(_uid uuid, _shop uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT _shop IS NOT NULL AND EXISTS (SELECT 1 FROM public.rba_user_shops WHERE user_id=_uid AND shop_id=_shop)
$$;

CREATE OR REPLACE FUNCTION public.rba_allows_shop(_uid uuid, _key text, _shop uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true
    ELSE public.rba_shop_ok(_uid,_shop) AND public.rba_has(_uid,_key) END
$$;

CREATE OR REPLACE FUNCTION public.rba_has_any_shop_perm(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM public.rba_user_permissions WHERE user_id=_uid AND allowed AND permission_key LIKE 'shop.%')
$$;

-- Shop isolation everywhere user_can_access_shop is used.
CREATE OR REPLACE FUNCTION public.user_can_access_shop(_user uuid, _shop_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _user IS NOT NULL AND (
    CASE WHEN public.rba_controlled(_user)
      THEN public.rba_has_any_shop_perm(_user) AND public.rba_shop_ok(_user, _shop_id)
    ELSE (
      public.has_role(_user, 'admin'::public.app_role)
      OR public.has_role(_user, 'manager'::public.app_role)
      OR _shop_id IS NULL
      OR EXISTS (SELECT 1 FROM public.user_shop_access usa WHERE usa.user_id = _user AND usa.shop_id = _shop_id)
    ) END)
$function$;

CREATE OR REPLACE FUNCTION public.rba_entry_section(_t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _t WHEN 'sale' THEN 'sale' WHEN 'purchase' THEN 'purchase' WHEN 'expense' THEN 'expense' WHEN 'withdraw' THEN 'withdraw' ELSE _t END
$$;

-- Read: Own Shop View sees every entry of assigned shops; otherwise needs <type>.view.
CREATE OR REPLACE FUNCTION public.rba_can_read_entry(_uid uuid, _type text, _shop uuid, _created_by uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true
    ELSE public.rba_shop_ok(_uid,_shop) AND (public.rba_has(_uid,'shop.view') OR public.rba_has(_uid,'shop.'||public.rba_entry_section(_type)||'.view')) END
$$;
DROP POLICY IF EXISTS "rba scoped read shop_entries" ON public.shop_entries;
CREATE POLICY "rba scoped read shop_entries" ON public.shop_entries AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_can_read_entry(auth.uid(), entry_type, shop_id, created_by));

-- Controlled users may update (edit / soft-delete) entries of assigned shops; the trigger checks the exact action.
CREATE POLICY "rba update shop_entries" ON public.shop_entries FOR UPDATE TO authenticated
  USING (public.rba_controlled(auth.uid()) AND public.rba_shop_ok(auth.uid(), shop_id))
  WITH CHECK (public.rba_controlled(auth.uid()) AND public.rba_shop_ok(auth.uid(), shop_id));

CREATE OR REPLACE FUNCTION public.rba_shop_entries_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid := auth.uid(); act text; r record;
BEGIN
  IF NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  r := COALESCE(NEW, OLD);
  IF TG_OP='INSERT' THEN act := 'create';
  ELSIF TG_OP='DELETE' OR (NEW.is_deleted IS TRUE AND OLD.is_deleted IS NOT TRUE) THEN act := 'delete';
  ELSE act := 'edit'; END IF;
  IF NOT public.rba_shop_ok(uid, r.shop_id) OR (TG_OP='UPDATE' AND NOT public.rba_shop_ok(uid, OLD.shop_id)) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action (shop not assigned)' USING ERRCODE='42501';
  END IF;
  IF NOT public.rba_has(uid, 'shop.'||public.rba_entry_section(r.entry_type)||'.'||act)
     OR (TG_OP='UPDATE' AND OLD.entry_type IS DISTINCT FROM NEW.entry_type
         AND NOT public.rba_has(uid, 'shop.'||public.rba_entry_section(OLD.entry_type)||'.'||act)) THEN
    RAISE EXCEPTION 'You don''t have permission to % % entries', act, r.entry_type USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS rba_enforce_shop_entries ON public.shop_entries;
CREATE TRIGGER rba_enforce_shop_entries BEFORE INSERT OR UPDATE OR DELETE ON public.shop_entries
  FOR EACH ROW EXECUTE FUNCTION public.rba_shop_entries_trg();

-- Soft delete stays admin-only, except shop entries for a controlled user with the delete permission.
CREATE OR REPLACE FUNCTION public.enforce_admin_soft_delete()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(OLD.is_deleted,false) IS DISTINCT FROM COALESCE(NEW.is_deleted,false) THEN
    IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
      IF TG_TABLE_NAME = 'shop_entries' AND NEW.is_deleted IS TRUE AND public.rba_controlled(auth.uid())
         AND public.rba_allows_shop(auth.uid(), 'shop.'||public.rba_entry_section(to_jsonb(NEW)->>'entry_type')||'.delete', (to_jsonb(NEW)->>'shop_id')::uuid) THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Only admins can delete or restore records';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

-- Phase 1 covers only the Shop page: remove the earlier Price Compare / Wholesale RBA checks.
DROP POLICY IF EXISTS "rba pc products create" ON public.price_compare_products;
DROP POLICY IF EXISTS "rba pc products edit" ON public.price_compare_products;
DROP POLICY IF EXISTS "rba pc products delete" ON public.price_compare_products;
DROP POLICY IF EXISTS "rba pc records create" ON public.price_compare_records;
DROP POLICY IF EXISTS "rba pc records edit" ON public.price_compare_records;
DROP POLICY IF EXISTS "rba pc records delete" ON public.price_compare_records;
CREATE OR REPLACE FUNCTION public.pc_can_access(_user uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role <> 'viewer');
$function$;
DROP TRIGGER IF EXISTS rba_enforce_shop_sales ON public.shop_sales;
DROP TRIGGER IF EXISTS rba_enforce_shop_purchases ON public.shop_purchases;
DROP TRIGGER IF EXISTS rba_enforce_sales_returns ON public.sales_returns;