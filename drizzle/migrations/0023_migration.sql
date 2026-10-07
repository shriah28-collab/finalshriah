ALTER TABLE public.rba_user_roles ADD COLUMN IF NOT EXISTS shop_scope text NOT NULL DEFAULT 'specific';
DO $$ BEGIN
  ALTER TABLE public.rba_user_roles ADD CONSTRAINT rba_user_roles_shop_scope_chk CHECK (shop_scope IN ('specific','all_view','hide'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
UPDATE public.rba_user_roles SET shop_scope='all_view' WHERE all_shops AND shop_scope='specific';

-- Keep all_shops in sync with scope: all_view => all shops, hide => no shops.
CREATE OR REPLACE FUNCTION public.rba_user_roles_scope_sync() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  NEW.all_shops := (NEW.shop_scope = 'all_view');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS rba_user_roles_scope_sync_trg ON public.rba_user_roles;
CREATE TRIGGER rba_user_roles_scope_sync_trg BEFORE INSERT OR UPDATE ON public.rba_user_roles FOR EACH ROW EXECUTE FUNCTION public.rba_user_roles_scope_sync();

-- Hide scope never matches any shop, even if old shop rows remain.
CREATE OR REPLACE FUNCTION public.rba_ur_shop_ok(_ur uuid, _all boolean, _shop uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _shop IS NOT NULL AND (_all OR EXISTS (
    SELECT 1 FROM public.rba_role_shop_scope s JOIN public.rba_user_roles ur ON ur.id=s.user_role_id
    WHERE s.user_role_id=_ur AND s.shop_id=_shop AND ur.shop_scope='specific'))
$function$;

CREATE OR REPLACE FUNCTION public.rba_access_of(_uid uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR (_uid <> auth.uid() AND NOT public.rba_can_manage()) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'controlled', public.rba_controlled(_uid),
    'assignments', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', ur.id, 'role_id', r.id, 'role_name', r.name, 'all_shops', ur.all_shops, 'shop_scope', ur.shop_scope,
        'keys', COALESCE((SELECT jsonb_agg(rp.permission_key) FROM public.rba_role_permissions rp WHERE rp.role_id=r.id), '[]'::jsonb),
        'shop_ids', CASE WHEN ur.shop_scope='specific' THEN COALESCE((SELECT jsonb_agg(s.shop_id) FROM public.rba_role_shop_scope s WHERE s.user_role_id=ur.id), '[]'::jsonb) ELSE '[]'::jsonb END,
        'cashier_ids', COALESCE((SELECT jsonb_agg(c.cashier_id) FROM public.rba_role_cashier_scope c WHERE c.user_role_id=ur.id), '[]'::jsonb)))
      FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
      WHERE ur.user_id=_uid AND ur.status='active'), '[]'::jsonb));
END $function$;