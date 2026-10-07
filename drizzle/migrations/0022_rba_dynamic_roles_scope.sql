-- Rules By Ahsan: dynamic roles + per-assignment shop/cashier scope. Default deny.
ALTER TABLE public.rba_user_roles
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS all_shops boolean NOT NULL DEFAULT false;
ALTER TABLE public.rba_user_roles DROP CONSTRAINT IF EXISTS rba_user_roles_status_chk;
ALTER TABLE public.rba_user_roles ADD CONSTRAINT rba_user_roles_status_chk CHECK (status IN ('active','disabled'));

CREATE TABLE public.rba_role_shop_scope (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_role_id uuid NOT NULL REFERENCES public.rba_user_roles(id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  UNIQUE (user_role_id, shop_id)
);
CREATE TABLE public.rba_role_cashier_scope (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_role_id uuid NOT NULL REFERENCES public.rba_user_roles(id) ON DELETE CASCADE,
  cashier_id uuid NOT NULL REFERENCES public.cashiers(id) ON DELETE CASCADE,
  UNIQUE (user_role_id, cashier_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rba_role_shop_scope, public.rba_role_cashier_scope TO authenticated;
GRANT ALL ON public.rba_role_shop_scope, public.rba_role_cashier_scope TO service_role;
ALTER TABLE public.rba_role_shop_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_role_cashier_scope ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rba scope shop read" ON public.rba_role_shop_scope FOR SELECT TO authenticated
  USING (public.rba_can_manage() OR EXISTS (SELECT 1 FROM public.rba_user_roles ur WHERE ur.id = user_role_id AND ur.user_id = auth.uid()));
CREATE POLICY "rba scope shop manage" ON public.rba_role_shop_scope FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());
CREATE POLICY "rba scope cashier read" ON public.rba_role_cashier_scope FOR SELECT TO authenticated
  USING (public.rba_can_manage() OR EXISTS (SELECT 1 FROM public.rba_user_roles ur WHERE ur.id = user_role_id AND ur.user_id = auth.uid()));
CREATE POLICY "rba scope cashier manage" ON public.rba_role_cashier_scope FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

COMMENT ON TABLE public.rba_roles IS 'Rules By Ahsan dynamic roles (names never drive logic).';
COMMENT ON TABLE public.rba_role_permissions IS 'Rules By Ahsan: permission keys granted to a role.';
COMMENT ON TABLE public.rba_user_roles IS 'Rules By Ahsan: role assignment; scope in rba_role_shop_scope / rba_role_cashier_scope.';
COMMENT ON TABLE public.rba_permissions IS 'Rules By Ahsan permission registry (synced from the app registry).';
COMMENT ON TABLE public.rba_user_permissions IS 'DEPRECATED: replaced by role permissions (rba_role_permissions).';
COMMENT ON TABLE public.rba_user_shops IS 'DEPRECATED: replaced by rba_role_shop_scope.';
COMMENT ON TABLE public.rba_user_role_shops IS 'DEPRECATED: replaced by rba_role_shop_scope.';

-- Controlled = non-admin with at least one active assignment.
CREATE OR REPLACE FUNCTION public.rba_controlled(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT _uid IS NOT NULL
    AND NOT (public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin'))
    AND EXISTS (SELECT 1 FROM public.rba_user_roles WHERE user_id=_uid AND status='active')
$$;

CREATE OR REPLACE FUNCTION public.rba_has(_uid uuid, _key text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key=_key
    WHERE ur.user_id=_uid AND ur.status='active')
$$;

CREATE OR REPLACE FUNCTION public.rba_allows(_uid uuid, _key text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true ELSE public.rba_has(_uid,_key) END
$$;

CREATE OR REPLACE FUNCTION public.rba_ur_shop_ok(_ur uuid, _all boolean, _shop uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT _shop IS NOT NULL AND (_all OR EXISTS (SELECT 1 FROM public.rba_role_shop_scope WHERE user_role_id=_ur AND shop_id=_shop))
$$;
-- Empty cashier list = any cashier of the scoped shops.
CREATE OR REPLACE FUNCTION public.rba_ur_cashier_ok(_ur uuid, _cashier uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.rba_role_cashier_scope WHERE user_role_id=_ur)
      OR (_cashier IS NOT NULL AND EXISTS (SELECT 1 FROM public.rba_role_cashier_scope WHERE user_role_id=_ur AND cashier_id=_cashier))
$$;

CREATE OR REPLACE FUNCTION public.rba_has_scoped(_uid uuid, _key text, _shop uuid, _cashier uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key=_key
    WHERE ur.user_id=_uid AND ur.status='active'
      AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)
      AND public.rba_ur_cashier_ok(ur.id, _cashier))
$$;

-- view/edit/delete on an existing entry: *_all, *_own (created by me), *_assigned (one of my cashiers).
CREATE OR REPLACE FUNCTION public.rba_entry_ok(_uid uuid, _section text, _verb text, _shop uuid, _cashier uuid, _created_by uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id
    WHERE ur.user_id=_uid AND ur.status='active'
      AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)
      AND (
        rp.permission_key = 'shop.'||_section||'.'||_verb||'_all'
        OR (rp.permission_key = 'shop.'||_section||'.'||_verb||'_own' AND _created_by = _uid)
        OR (rp.permission_key = 'shop.'||_section||'.'||_verb||'_assigned' AND _cashier IS NOT NULL AND public.rba_ur_cashier_ok(ur.id, _cashier))
      ))
$$;

CREATE OR REPLACE FUNCTION public.rba_shop_ok(_uid uuid, _shop uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    WHERE ur.user_id=_uid AND ur.status='active'
      AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)
      AND EXISTS (SELECT 1 FROM public.rba_role_permissions rp WHERE rp.role_id=r.id AND rp.permission_key LIKE 'shop.%'))
$$;
CREATE OR REPLACE FUNCTION public.rba_allows_shop(_uid uuid, _key text, _shop uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true ELSE public.rba_has_scoped(_uid,_key,_shop,NULL) END
$$;
CREATE OR REPLACE FUNCTION public.rba_has_any_shop_perm(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key LIKE 'shop.%'
    WHERE ur.user_id=_uid AND ur.status='active')
$$;

CREATE OR REPLACE FUNCTION public.user_can_access_shop(_user uuid, _shop_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _user IS NOT NULL AND (
    CASE WHEN public.rba_controlled(_user)
      THEN public.rba_shop_ok(_user, _shop_id)
    ELSE (
      public.has_role(_user, 'admin'::public.app_role)
      OR public.has_role(_user, 'manager'::public.app_role)
      OR _shop_id IS NULL
      OR EXISTS (SELECT 1 FROM public.user_shop_access usa WHERE usa.user_id = _user AND usa.shop_id = _shop_id)
    ) END)
$function$;

-- Shop entries: read
CREATE OR REPLACE FUNCTION public.rba_can_read_entry2(_uid uuid, _type text, _shop uuid, _cashier uuid, _created_by uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true
    ELSE public.rba_entry_ok(_uid, public.rba_entry_section(_type), 'view', _shop, _cashier, _created_by) END
$$;
DROP POLICY IF EXISTS "rba scoped read shop_entries" ON public.shop_entries;
CREATE POLICY "rba scoped read shop_entries" ON public.shop_entries AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_can_read_entry2(auth.uid(), entry_type, shop_id, cashier_id, created_by));

DROP POLICY IF EXISTS "rba update shop_entries" ON public.shop_entries;
CREATE POLICY "rba update shop_entries" ON public.shop_entries FOR UPDATE TO authenticated
  USING (public.rba_controlled(auth.uid()) AND public.rba_shop_ok(auth.uid(), shop_id))
  WITH CHECK (public.rba_controlled(auth.uid()) AND public.rba_shop_ok(auth.uid(), shop_id));

CREATE OR REPLACE FUNCTION public.rba_shop_entries_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP='INSERT' THEN
    IF NOT public.rba_has_scoped(uid, 'shop.'||public.rba_entry_section(NEW.entry_type)||'.create', NEW.shop_id, NEW.cashier_id) THEN
      RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' OR (NEW.is_deleted IS TRUE AND OLD.is_deleted IS NOT TRUE) THEN
    IF NOT public.rba_entry_ok(uid, public.rba_entry_section(OLD.entry_type), 'delete', OLD.shop_id, OLD.cashier_id, OLD.created_by) THEN
      RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     OR (OLD.is_deleted IS TRUE AND NEW.is_deleted IS NOT TRUE)
     OR NOT public.rba_entry_ok(uid, public.rba_entry_section(OLD.entry_type), 'edit', OLD.shop_id, OLD.cashier_id, OLD.created_by)
     OR NOT public.rba_entry_ok(uid, public.rba_entry_section(NEW.entry_type), 'edit', NEW.shop_id, NEW.cashier_id, NEW.created_by)
     OR NOT public.rba_has_scoped(uid, 'shop.'||public.rba_entry_section(NEW.entry_type)||'.view', NEW.shop_id, NEW.cashier_id) AND NOT public.rba_entry_ok(uid, public.rba_entry_section(NEW.entry_type), 'edit', NEW.shop_id, NEW.cashier_id, NEW.created_by) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS rba_enforce_shop_entries ON public.shop_entries;
CREATE TRIGGER rba_enforce_shop_entries BEFORE INSERT OR UPDATE OR DELETE ON public.shop_entries
  FOR EACH ROW EXECUTE FUNCTION public.rba_shop_entries_trg();

CREATE OR REPLACE FUNCTION public.enforce_admin_soft_delete()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(OLD.is_deleted,false) IS DISTINCT FROM COALESCE(NEW.is_deleted,false) THEN
    IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
      IF TG_TABLE_NAME = 'shop_entries' AND NEW.is_deleted IS TRUE AND public.rba_controlled(auth.uid())
         AND public.rba_entry_ok(auth.uid(), public.rba_entry_section(to_jsonb(OLD)->>'entry_type'), 'delete',
              (to_jsonb(OLD)->>'shop_id')::uuid, (to_jsonb(OLD)->>'cashier_id')::uuid, (to_jsonb(OLD)->>'created_by')::uuid) THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Only admins can delete or restore records';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

-- Generic create/edit/delete gate for controlled users. TG_ARGV[0] = permission prefix.
CREATE OR REPLACE FUNCTION public.rba_gate_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid := auth.uid(); act text; p text := TG_ARGV[0];
BEGIN
  IF uid IS NULL OR NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP='INSERT' THEN act := 'create';
  ELSIF TG_OP='DELETE' OR (COALESCE((to_jsonb(NEW)->>'is_deleted')::boolean,false) AND NOT COALESCE((to_jsonb(OLD)->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSE act := 'edit'; END IF;
  IF NOT public.rba_has(uid, p||'.'||act) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

-- Price Compare
CREATE OR REPLACE FUNCTION public.pc_can_access(_user uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN public.rba_controlled(_user) THEN public.rba_has(_user, 'price_compare.view')
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role <> 'viewer') END;
$function$;
DROP TRIGGER IF EXISTS rba_gate_pc_products ON public.price_compare_products;
CREATE TRIGGER rba_gate_pc_products BEFORE INSERT OR UPDATE OR DELETE ON public.price_compare_products
  FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('price_compare');
DROP TRIGGER IF EXISTS rba_gate_pc_records ON public.price_compare_records;
CREATE TRIGGER rba_gate_pc_records BEFORE INSERT OR UPDATE OR DELETE ON public.price_compare_records
  FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('price_compare');

-- Wholesale
DROP TRIGGER IF EXISTS rba_gate_ws_sales ON public.shop_sales;
CREATE TRIGGER rba_gate_ws_sales BEFORE INSERT OR UPDATE OR DELETE ON public.shop_sales
  FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.sale');
DROP TRIGGER IF EXISTS rba_gate_ws_purchases ON public.shop_purchases;
CREATE TRIGGER rba_gate_ws_purchases BEFORE INSERT OR UPDATE OR DELETE ON public.shop_purchases
  FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.purchase');
DROP TRIGGER IF EXISTS rba_gate_ws_returns ON public.sales_returns;
CREATE TRIGGER rba_gate_ws_returns BEFORE INSERT OR UPDATE OR DELETE ON public.sales_returns
  FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.sale_return');
DROP POLICY IF EXISTS "rba gate read shop_sales" ON public.shop_sales;
CREATE POLICY "rba gate read shop_sales" ON public.shop_sales AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_allows(auth.uid(), 'wholesale.sale.view'));
DROP POLICY IF EXISTS "rba gate read shop_purchases" ON public.shop_purchases;
CREATE POLICY "rba gate read shop_purchases" ON public.shop_purchases AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_allows(auth.uid(), 'wholesale.purchase.view'));
DROP POLICY IF EXISTS "rba gate read sales_returns" ON public.sales_returns;
CREATE POLICY "rba gate read sales_returns" ON public.sales_returns AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_allows(auth.uid(), 'wholesale.sale_return.view'));

-- Important Papers: one chokepoint
CREATE OR REPLACE FUNCTION public.rba_vault_key(_cap text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT 'important_papers.' || CASE _cap
    WHEN 'add_documents' THEN 'create' WHEN 'edit_documents' THEN 'edit' WHEN 'delete_documents' THEN 'delete'
    WHEN 'view_transactions' THEN 'transactions_view' WHEN 'add_transactions' THEN 'transactions_create'
    WHEN 'edit_transactions' THEN 'transactions_edit' WHEN 'manage_categories' THEN 'categories_manage'
    WHEN 'manage_folders' THEN 'folders_manage' ELSE _cap END
$$;
CREATE OR REPLACE FUNCTION public.vault_can(_cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.vault_is_admin()
    OR CASE WHEN public.rba_controlled(auth.uid()) THEN public.rba_has(auth.uid(), public.rba_vault_key(_cap))
    ELSE EXISTS (
      SELECT 1 FROM public.app_settings s, public.user_roles ur
      WHERE s.id = 1 AND ur.user_id = auth.uid()
        AND COALESCE(s.vault_permissions->_cap, '[]'::jsonb) ? ur.role::text
    ) END
  );
$$;

-- Access summary for the signed-in user, or any user for managers.
CREATE OR REPLACE FUNCTION public.rba_access_of(_uid uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL OR (_uid <> auth.uid() AND NOT public.rba_can_manage()) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'controlled', public.rba_controlled(_uid),
    'assignments', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', ur.id, 'role_id', r.id, 'role_name', r.name, 'all_shops', ur.all_shops,
        'keys', COALESCE((SELECT jsonb_agg(rp.permission_key) FROM public.rba_role_permissions rp WHERE rp.role_id=r.id), '[]'::jsonb),
        'shop_ids', COALESCE((SELECT jsonb_agg(s.shop_id) FROM public.rba_role_shop_scope s WHERE s.user_role_id=ur.id), '[]'::jsonb),
        'cashier_ids', COALESCE((SELECT jsonb_agg(c.cashier_id) FROM public.rba_role_cashier_scope c WHERE c.user_role_id=ur.id), '[]'::jsonb)))
      FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
      WHERE ur.user_id=_uid AND ur.status='active'), '[]'::jsonb));
END $$;
GRANT EXECUTE ON FUNCTION public.rba_access_of(uuid) TO authenticated;
