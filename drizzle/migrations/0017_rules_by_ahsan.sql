CREATE OR REPLACE FUNCTION public.rba_can_manage() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')
$$;

CREATE TABLE public.rba_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  icon text NOT NULL DEFAULT 'shield',
  color text NOT NULL DEFAULT 'primary',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.rba_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permission_key text NOT NULL UNIQUE,
  module text NOT NULL, section text, feature text, action text NOT NULL, description text
);
CREATE TABLE public.rba_role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES public.rba_roles(id) ON DELETE CASCADE,
  permission_key text NOT NULL,
  UNIQUE (role_id, permission_key)
);
CREATE TABLE public.rba_user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role_id uuid NOT NULL REFERENCES public.rba_roles(id) ON DELETE CASCADE,
  assigned_by uuid,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role_id)
);
CREATE TABLE public.rba_user_settings (
  user_id uuid PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  access_disabled boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.rba_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid DEFAULT auth.uid(),
  target_user_id uuid,
  role_id uuid,
  role_name text,
  action_type text NOT NULL,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rba_roles, public.rba_permissions, public.rba_role_permissions, public.rba_user_roles, public.rba_user_settings TO authenticated;
GRANT SELECT, INSERT ON public.rba_audit_logs TO authenticated;
GRANT ALL ON public.rba_roles, public.rba_permissions, public.rba_role_permissions, public.rba_user_roles, public.rba_user_settings, public.rba_audit_logs TO service_role;

ALTER TABLE public.rba_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rba_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rba read roles" ON public.rba_roles FOR SELECT TO authenticated USING (true);
CREATE POLICY "rba manage roles" ON public.rba_roles FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());
CREATE POLICY "rba read perms" ON public.rba_permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY "rba manage perms" ON public.rba_permissions FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());
CREATE POLICY "rba read role perms" ON public.rba_role_permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY "rba manage role perms" ON public.rba_role_permissions FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());
CREATE POLICY "rba read own or manage user roles" ON public.rba_user_roles FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.rba_can_manage());
CREATE POLICY "rba manage user roles" ON public.rba_user_roles FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());
CREATE POLICY "rba read own or manage settings" ON public.rba_user_settings FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.rba_can_manage());
CREATE POLICY "rba manage settings" ON public.rba_user_settings FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());
CREATE POLICY "rba read logs" ON public.rba_audit_logs FOR SELECT TO authenticated USING (public.rba_can_manage());
CREATE POLICY "rba write logs" ON public.rba_audit_logs FOR INSERT TO authenticated WITH CHECK (public.rba_can_manage());

-- Effective permission check for backend enforcement.
-- Returns TRUE when the user is not controlled by Rules By Ahsan (old system applies) or is an admin.
CREATE OR REPLACE FUNCTION public.rba_allows(_uid uuid, _key text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE
    WHEN _uid IS NULL THEN true
    WHEN public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin') THEN true
    WHEN NOT COALESCE((SELECT enabled FROM public.rba_user_settings WHERE user_id=_uid), false) THEN true
    WHEN COALESCE((SELECT access_disabled FROM public.rba_user_settings WHERE user_id=_uid), false) THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.rba_user_roles ur
      JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
      JOIN public.rba_role_permissions rp ON rp.role_id=r.id
      WHERE ur.user_id=_uid AND rp.permission_key=_key)
  END
$$;

CREATE OR REPLACE FUNCTION public.rba_enforce_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE k text; act text;
BEGIN
  act := CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'UPDATE' THEN 'edit' ELSE 'delete' END;
  k := TG_ARGV[0] || '.' || act;
  IF NOT public.rba_allows(auth.uid(), k) THEN
    RAISE EXCEPTION 'Permission denied: you are not allowed to % this record (%)', act, k USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER rba_enforce_shop_sales BEFORE INSERT OR UPDATE OR DELETE ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.rba_enforce_trg('wholesale.sales');
CREATE TRIGGER rba_enforce_shop_purchases BEFORE INSERT OR UPDATE OR DELETE ON public.shop_purchases FOR EACH ROW EXECUTE FUNCTION public.rba_enforce_trg('wholesale.purchase');
CREATE TRIGGER rba_enforce_sales_returns BEFORE INSERT OR UPDATE OR DELETE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION public.rba_enforce_trg('wholesale.sale_return');