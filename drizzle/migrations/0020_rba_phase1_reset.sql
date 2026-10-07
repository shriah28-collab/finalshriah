-- Rules By Ahsan Phase 1: a user is controlled by RBA only while they hold an RBA role.
CREATE OR REPLACE FUNCTION public.rba_controlled(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT _uid IS NOT NULL
    AND NOT (public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin'))
    AND EXISTS (SELECT 1 FROM public.rba_user_roles WHERE user_id=_uid)
$$;

CREATE OR REPLACE FUNCTION public.rba_allows(_uid uuid, _key text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE
    WHEN NOT public.rba_controlled(_uid) THEN true
    ELSE EXISTS (
      SELECT 1 FROM public.rba_user_roles ur
      JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
      JOIN public.rba_role_permissions rp ON rp.role_id=r.id
      WHERE ur.user_id=_uid AND rp.permission_key=_key)
  END
$$;

-- Remove the experimental shop-scope enforcement; shop access goes back to the old rules exactly.
DROP TRIGGER IF EXISTS rba_enforce_shop_entries ON public.shop_entries;
DROP POLICY IF EXISTS "rba scoped read shop_entries" ON public.shop_entries;
CREATE OR REPLACE FUNCTION public.user_can_access_shop(_user uuid, _shop_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT
    _user IS NOT NULL AND (
      public.has_role(_user, 'admin'::public.app_role)
      OR public.has_role(_user, 'manager'::public.app_role)
      OR _shop_id IS NULL
      OR EXISTS (SELECT 1 FROM public.user_shop_access usa WHERE usa.user_id = _user AND usa.shop_id = _shop_id)
    )
$function$;

-- Price Compare: RBA users with price_compare.view can open it; old rule unchanged for everyone else.
CREATE OR REPLACE FUNCTION public.pc_can_access(_user uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN public.rba_controlled(_user) THEN public.rba_allows(_user, 'price_compare.view')
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role <> 'viewer')
  END;
$function$;

CREATE POLICY "rba pc products create" ON public.price_compare_products AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.rba_allows(auth.uid(), 'price_compare.create'));
CREATE POLICY "rba pc products edit" ON public.price_compare_products AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.rba_allows(auth.uid(), 'price_compare.edit'));
CREATE POLICY "rba pc products delete" ON public.price_compare_products AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.rba_allows(auth.uid(), 'price_compare.delete'));
CREATE POLICY "rba pc records create" ON public.price_compare_records AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.rba_allows(auth.uid(), 'price_compare.create'));
CREATE POLICY "rba pc records edit" ON public.price_compare_records AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.rba_allows(auth.uid(), 'price_compare.edit'));
CREATE POLICY "rba pc records delete" ON public.price_compare_records AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.rba_allows(auth.uid(), 'price_compare.delete'));