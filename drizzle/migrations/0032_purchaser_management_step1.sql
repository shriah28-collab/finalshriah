-- Purchaser Management — Step 1 foundation (companies, assignments, shop scope, mappings, settings). No financial tables.

CREATE TABLE public.purchaser_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  name_norm text GENERATED ALWAYS AS (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) STORED,
  code text CHECK (code IS NULL OR length(btrim(code)) BETWEEN 1 AND 40),
  code_norm text GENERATED ALWAYS AS (NULLIF(lower(btrim(coalesce(code,''))), '')) STORED,
  phone text CHECK (phone IS NULL OR length(phone) <= 40),
  description text CHECK (description IS NULL OR length(description) <= 1000),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX purchaser_companies_name_uq ON public.purchaser_companies(name_norm);
CREATE UNIQUE INDEX purchaser_companies_code_uq ON public.purchaser_companies(code_norm) WHERE code_norm IS NOT NULL;
CREATE INDEX purchaser_companies_active_idx ON public.purchaser_companies(is_active, name_norm);

CREATE TABLE public.purchaser_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  responsibility text NOT NULL CHECK (responsibility IN ('purchaser','manager','verifier')),
  is_active boolean NOT NULL DEFAULT true,
  notes text CHECK (notes IS NULL OR length(notes) <= 1000),
  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX purchaser_assignments_active_uq ON public.purchaser_assignments(user_id, responsibility) WHERE is_active;
CREATE INDEX purchaser_assignments_user_idx ON public.purchaser_assignments(user_id);

CREATE TABLE public.purchaser_assignment_shops (
  assignment_id uuid NOT NULL REFERENCES public.purchaser_assignments(id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (assignment_id, shop_id)
);
CREATE INDEX purchaser_assignment_shops_shop_idx ON public.purchaser_assignment_shops(shop_id);

CREATE TABLE public.purchaser_manager_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchaser_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  manager_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX purchaser_manager_mappings_active_uq ON public.purchaser_manager_mappings(purchaser_user_id, manager_user_id) WHERE is_active;

CREATE TABLE public.purchaser_verifier_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchaser_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  verifier_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX purchaser_verifier_mappings_active_uq ON public.purchaser_verifier_mappings(purchaser_user_id, verifier_user_id) WHERE is_active;

CREATE TABLE public.purchaser_module_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  accounting_mode text NOT NULL DEFAULT 'daily_cash_return',
  business_timezone text NOT NULL DEFAULT 'Asia/Dhaka',
  opening_balance_zero boolean NOT NULL DEFAULT true,
  purchaser_confirmation_required boolean NOT NULL DEFAULT true,
  manager_return_confirmation_required boolean NOT NULL DEFAULT true,
  entry_verification_required boolean NOT NULL DEFAULT true,
  daily_reconciliation_required boolean NOT NULL DEFAULT true,
  final_lock_required boolean NOT NULL DEFAULT true,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.purchaser_module_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

-- Permission helper: Admin = all; otherwise Rules By Ahsan key OR responsibility-derived tab access.
CREATE OR REPLACE FUNCTION public.pm_is_admin(_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND (public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin'))
$$;

CREATE OR REPLACE FUNCTION public.pm_has_resp(_uid uuid, _resp text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.purchaser_assignments WHERE user_id=_uid AND responsibility=_resp AND is_active)
$$;

CREATE OR REPLACE FUNCTION public.pm_has(_uid uuid, _key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND (
    public.pm_is_admin(_uid)
    OR public.rba_has(_uid, 'purchaser_mgmt.' || _key)
    OR (_key IN ('view','overview.view','history.view','companies.view')
        AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager') OR public.pm_has_resp(_uid,'verifier')))
    OR (_key IN ('daily.view','profile.view_own') AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager')))
    OR (_key = 'verification.view' AND public.pm_has_resp(_uid,'verifier'))
    OR (_key = 'purchasers.view_assigned_purchasers' AND (public.pm_has_resp(_uid,'manager') OR public.pm_has_resp(_uid,'verifier')))
  )
$$;

-- Tabs + keys for the signed-in user (UI only; RLS re-checks every read/write).
CREATE OR REPLACE FUNCTION public.pm_my_access() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'is_admin', public.pm_is_admin(auth.uid()),
    'responsibilities', coalesce((SELECT jsonb_agg(DISTINCT responsibility) FROM public.purchaser_assignments WHERE user_id=auth.uid() AND is_active), '[]'::jsonb),
    'keys', coalesce((SELECT jsonb_agg(k) FROM unnest(ARRAY[
      'view','overview.view','daily.view','verification.view','history.view','management.view','profile.view_own',
      'purchasers.view_assigned_purchasers','purchasers.view_all_purchasers','companies.view','companies.create','companies.edit','companies.status',
      'assignments.view','assignments.create','assignments.edit','assignments.deactivate','shop_scope.manage','settings.view','settings.manage']) k
      WHERE public.pm_has(auth.uid(), k)), '[]'::jsonb)
  )
$$;

-- Does _viewer get to see rows about _subject (a purchaser/manager/verifier user)?
CREATE OR REPLACE FUNCTION public.pm_can_see_user(_viewer uuid, _subject uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _viewer IS NOT NULL AND (
    _viewer = _subject
    OR public.pm_has(_viewer,'assignments.view')
    OR public.pm_has(_viewer,'purchasers.view_all_purchasers')
    OR EXISTS (SELECT 1 FROM public.purchaser_manager_mappings m WHERE m.is_active AND
               ((m.manager_user_id=_viewer AND m.purchaser_user_id=_subject) OR (m.purchaser_user_id=_viewer AND m.manager_user_id=_subject)))
    OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND
               ((v.verifier_user_id=_viewer AND v.purchaser_user_id=_subject) OR (v.purchaser_user_id=_viewer AND v.verifier_user_id=_subject)))
  )
$$;

-- Validation / audit triggers
CREATE OR REPLACE FUNCTION public.pm_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := coalesce(auth.uid(), NEW.updated_by);
  IF TG_OP = 'UPDATE' THEN NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pm_companies_touch BEFORE INSERT OR UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION public.pm_touch();
CREATE TRIGGER pm_assign_touch BEFORE INSERT OR UPDATE ON public.purchaser_assignments FOR EACH ROW EXECUTE FUNCTION public.pm_touch();
CREATE TRIGGER pm_mgr_touch BEFORE INSERT OR UPDATE ON public.purchaser_manager_mappings FOR EACH ROW EXECUTE FUNCTION public.pm_touch();
CREATE TRIGGER pm_ver_touch BEFORE INSERT OR UPDATE ON public.purchaser_verifier_mappings FOR EACH ROW EXECUTE FUNCTION public.pm_touch();

CREATE OR REPLACE FUNCTION public.pm_assign_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.user_id <> OLD.user_id OR NEW.responsibility <> OLD.responsibility) THEN
    RAISE EXCEPTION 'Assignment user and responsibility cannot be changed; deactivate and create a new one';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_active AND NOT NEW.is_active AND NOT public.pm_has(auth.uid(),'assignments.deactivate') THEN
    RAISE EXCEPTION 'You are not allowed to deactivate assignments';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pm_assign_guard BEFORE UPDATE ON public.purchaser_assignments FOR EACH ROW EXECUTE FUNCTION public.pm_assign_guard();

-- Shop scope: the assignee must already be authorized for the shop by the existing shop rules, and so must the caller.
CREATE OR REPLACE FUNCTION public.pm_shop_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid;
BEGIN
  SELECT user_id INTO _uid FROM public.purchaser_assignments WHERE id = NEW.assignment_id;
  IF NOT public.user_can_access_shop(_uid, NEW.shop_id) THEN
    RAISE EXCEPTION 'This user is not authorized for the selected shop in Team & Access';
  END IF;
  IF NOT (public.pm_is_admin(auth.uid()) OR public.user_can_access_shop(auth.uid(), NEW.shop_id)) THEN
    RAISE EXCEPTION 'You are not authorized for the selected shop';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pm_shop_guard BEFORE INSERT ON public.purchaser_assignment_shops FOR EACH ROW EXECUTE FUNCTION public.pm_shop_guard();

CREATE OR REPLACE FUNCTION public.pm_mapping_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _other uuid; _resp text;
BEGIN
  IF TG_TABLE_NAME = 'purchaser_manager_mappings' THEN _other := NEW.manager_user_id; _resp := 'manager';
  ELSE _other := NEW.verifier_user_id; _resp := 'verifier'; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.purchaser_user_id <> OLD.purchaser_user_id OR
     (TG_TABLE_NAME = 'purchaser_manager_mappings' AND NEW.manager_user_id <> OLD.manager_user_id) OR
     (TG_TABLE_NAME = 'purchaser_verifier_mappings' AND NEW.verifier_user_id <> OLD.verifier_user_id)) THEN
    RAISE EXCEPTION 'Mapping users cannot be changed; deactivate and create a new mapping';
  END IF;
  IF NEW.is_active THEN
    IF NOT public.pm_has_resp(NEW.purchaser_user_id,'purchaser') THEN RAISE EXCEPTION 'Selected user has no active Purchaser assignment'; END IF;
    IF NOT public.pm_has_resp(_other,_resp) THEN RAISE EXCEPTION 'Selected user has no active % assignment', initcap(_resp); END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pm_mgr_guard BEFORE INSERT OR UPDATE ON public.purchaser_manager_mappings FOR EACH ROW EXECUTE FUNCTION public.pm_mapping_guard();
CREATE TRIGGER pm_ver_guard BEFORE INSERT OR UPDATE ON public.purchaser_verifier_mappings FOR EACH ROW EXECUTE FUNCTION public.pm_mapping_guard();

-- Lookup helpers for pickers
CREATE OR REPLACE FUNCTION public.pm_list_users() RETURNS TABLE(id uuid, full_name text, username text, email text, is_disabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.username, p.email, coalesce(p.is_disabled,false)
  FROM public.profiles p
  WHERE public.pm_has(auth.uid(),'assignments.view') OR public.pm_can_see_user(auth.uid(), p.id)
  ORDER BY lower(coalesce(nullif(p.full_name,''), p.username, p.email))
$$;

CREATE OR REPLACE FUNCTION public.pm_list_shops() RETURNS TABLE(id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.name FROM public.shops s
  WHERE coalesce(s.is_deleted,false) = false AND public.pm_has(auth.uid(),'view')
    AND (public.pm_is_admin(auth.uid()) OR public.user_can_access_shop(auth.uid(), s.id))
  ORDER BY s.name
$$;

-- Which shops a given user is authorized for under the existing shop rules (for the shop picker).
CREATE OR REPLACE FUNCTION public.pm_user_shop_ok(_user uuid, _shop uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.pm_has(auth.uid(),'assignments.view') AND public.user_can_access_shop(_user, _shop)
$$;

-- Grants
GRANT SELECT, INSERT, UPDATE ON public.purchaser_companies TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.purchaser_assignments TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.purchaser_assignment_shops TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.purchaser_manager_mappings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.purchaser_verifier_mappings TO authenticated;
GRANT SELECT, UPDATE ON public.purchaser_module_settings TO authenticated;
GRANT ALL ON public.purchaser_companies, public.purchaser_assignments, public.purchaser_assignment_shops,
  public.purchaser_manager_mappings, public.purchaser_verifier_mappings, public.purchaser_module_settings TO service_role;

ALTER TABLE public.purchaser_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_assignment_shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_manager_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_verifier_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_module_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY pm_companies_select ON public.purchaser_companies FOR SELECT TO authenticated USING (public.pm_has(auth.uid(),'companies.view'));
CREATE POLICY pm_companies_insert ON public.purchaser_companies FOR INSERT TO authenticated WITH CHECK (public.pm_has(auth.uid(),'companies.create'));
CREATE POLICY pm_companies_update ON public.purchaser_companies FOR UPDATE TO authenticated
  USING (public.pm_has(auth.uid(),'companies.edit') OR public.pm_has(auth.uid(),'companies.status'))
  WITH CHECK (public.pm_has(auth.uid(),'companies.edit') OR public.pm_has(auth.uid(),'companies.status'));

CREATE OR REPLACE FUNCTION public.pm_company_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (NEW.name IS DISTINCT FROM OLD.name OR NEW.code IS DISTINCT FROM OLD.code OR NEW.phone IS DISTINCT FROM OLD.phone OR NEW.description IS DISTINCT FROM OLD.description)
     AND NOT public.pm_has(auth.uid(),'companies.edit') THEN RAISE EXCEPTION 'You are not allowed to edit companies'; END IF;
  IF NEW.is_active IS DISTINCT FROM OLD.is_active AND NOT public.pm_has(auth.uid(),'companies.status') THEN
    RAISE EXCEPTION 'You are not allowed to activate or deactivate companies'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pm_company_guard BEFORE UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION public.pm_company_guard();

CREATE POLICY pm_assign_select ON public.purchaser_assignments FOR SELECT TO authenticated USING (public.pm_can_see_user(auth.uid(), user_id));
CREATE POLICY pm_assign_insert ON public.purchaser_assignments FOR INSERT TO authenticated WITH CHECK (public.pm_has(auth.uid(),'assignments.create'));
CREATE POLICY pm_assign_update ON public.purchaser_assignments FOR UPDATE TO authenticated
  USING (public.pm_has(auth.uid(),'assignments.edit') OR public.pm_has(auth.uid(),'assignments.deactivate'))
  WITH CHECK (public.pm_has(auth.uid(),'assignments.edit') OR public.pm_has(auth.uid(),'assignments.deactivate'));

CREATE POLICY pm_ashops_select ON public.purchaser_assignment_shops FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.purchaser_assignments a WHERE a.id = assignment_id AND public.pm_can_see_user(auth.uid(), a.user_id))
         AND (public.pm_is_admin(auth.uid()) OR public.user_can_access_shop(auth.uid(), shop_id)));
CREATE POLICY pm_ashops_insert ON public.purchaser_assignment_shops FOR INSERT TO authenticated WITH CHECK (public.pm_has(auth.uid(),'shop_scope.manage'));
CREATE POLICY pm_ashops_delete ON public.purchaser_assignment_shops FOR DELETE TO authenticated
  USING (public.pm_has(auth.uid(),'shop_scope.manage') AND (public.pm_is_admin(auth.uid()) OR public.user_can_access_shop(auth.uid(), shop_id)));

CREATE POLICY pm_mgr_select ON public.purchaser_manager_mappings FOR SELECT TO authenticated USING (public.pm_can_see_user(auth.uid(), purchaser_user_id));
CREATE POLICY pm_mgr_insert ON public.purchaser_manager_mappings FOR INSERT TO authenticated WITH CHECK (public.pm_has(auth.uid(),'assignments.edit') OR public.pm_has(auth.uid(),'assignments.create'));
CREATE POLICY pm_mgr_update ON public.purchaser_manager_mappings FOR UPDATE TO authenticated
  USING (public.pm_has(auth.uid(),'assignments.edit')) WITH CHECK (public.pm_has(auth.uid(),'assignments.edit'));
CREATE POLICY pm_ver_select ON public.purchaser_verifier_mappings FOR SELECT TO authenticated USING (public.pm_can_see_user(auth.uid(), purchaser_user_id));
CREATE POLICY pm_ver_insert ON public.purchaser_verifier_mappings FOR INSERT TO authenticated WITH CHECK (public.pm_has(auth.uid(),'assignments.edit') OR public.pm_has(auth.uid(),'assignments.create'));
CREATE POLICY pm_ver_update ON public.purchaser_verifier_mappings FOR UPDATE TO authenticated
  USING (public.pm_has(auth.uid(),'assignments.edit')) WITH CHECK (public.pm_has(auth.uid(),'assignments.edit'));

CREATE POLICY pm_settings_select ON public.purchaser_module_settings FOR SELECT TO authenticated USING (public.pm_has(auth.uid(),'view'));
CREATE POLICY pm_settings_update ON public.purchaser_module_settings FOR UPDATE TO authenticated
  USING (public.pm_has(auth.uid(),'settings.manage')) WITH CHECK (public.pm_has(auth.uid(),'settings.manage'));

GRANT EXECUTE ON FUNCTION public.pm_my_access(), public.pm_list_users(), public.pm_list_shops(), public.pm_user_shop_ok(uuid,uuid) TO authenticated;
