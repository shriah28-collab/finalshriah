CREATE OR REPLACE FUNCTION public.pt_supplier_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at := now(); NEW.updated_by := coalesce(auth.uid(), NEW.updated_by); IF TG_OP = 'UPDATE' THEN NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at; END IF; RETURN NEW; END $$;
CREATE OR REPLACE FUNCTION public.pt_supplier_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN IF NOT public.rba_can_manage() THEN RAISE EXCEPTION 'You are not allowed to edit suppliers'; END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS pm_companies_touch ON public.purchaser_companies;
DROP TRIGGER IF EXISTS pm_company_guard ON public.purchaser_companies;
CREATE TRIGGER pt_supplier_touch BEFORE INSERT OR UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION public.pt_supplier_touch();
CREATE TRIGGER pt_supplier_guard BEFORE UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION public.pt_supplier_guard();
DROP POLICY IF EXISTS pm_companies_insert ON public.purchaser_companies;
DROP POLICY IF EXISTS pm_companies_select ON public.purchaser_companies;
DROP POLICY IF EXISTS pm_companies_select_creators ON public.purchaser_companies;
DROP POLICY IF EXISTS pm_companies_select_verifiers ON public.purchaser_companies;
DROP POLICY IF EXISTS pm_companies_update ON public.purchaser_companies;
CREATE POLICY pt_supplier_read ON public.purchaser_companies FOR SELECT TO authenticated USING (public.rba_can_manage());
CREATE POLICY pt_supplier_insert ON public.purchaser_companies FOR INSERT TO authenticated WITH CHECK (public.rba_can_manage());
CREATE POLICY pt_supplier_update ON public.purchaser_companies FOR UPDATE TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());
COMMENT ON TABLE public.purchaser_companies IS 'ACTIVE: Purchase Tax supplier master; supplier identities and documents must be preserved.';
DO $$ DECLARE obj record; BEGIN
FOR obj IN SELECT c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','v') AND ((c.relname LIKE 'purchaser_%' AND c.relname <> 'purchaser_companies') OR c.relname LIKE 'cash_flow_%' OR c.relname LIKE 'cf_%' OR c.relname IN ('cash_handovers','cash_returns','rba_role_pm_shops','v_cash_holders','v_cash_reconciliation')) LOOP
EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',obj.relname);
IF obj.relkind='v' THEN EXECUTE format('COMMENT ON VIEW public.%I IS %L',obj.relname,'DEPRECATED: retired module; data/schema retained pending verified restorable backup.'); ELSE EXECUTE format('COMMENT ON TABLE public.%I IS %L',obj.relname,'DEPRECATED: retired module; historical data retained pending verified restorable backup.'); END IF;
END LOOP;
FOR obj IN SELECT p.oid::regprocedure AS identity FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f' AND (p.proname LIKE 'pm_%' OR p.proname LIKE 'cf_%' OR p.proname='cash_handover_log') LOOP
EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated',obj.identity);
EXECUTE format('COMMENT ON FUNCTION %s IS %L',obj.identity,'DEPRECATED: retired module; disabled for application callers pending verified backup and physical removal.');
END LOOP;
END $$;
COMMENT ON COLUMN public.app_settings.cf_require_attachment IS 'DEPRECATED: retired Finance Workflow setting; retained pending verified backup.';
ALTER POLICY "fifo layers read" ON public.inventory_layers TO authenticated USING (public.can_view_cost());
ALTER POLICY "rba pm shops read" ON public.rba_role_pm_shops TO authenticated USING (public.rba_can_manage() OR (public.user_can_access_shop(auth.uid(),shop_id) AND EXISTS (SELECT 1 FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id=ur.role_id WHERE ur.role_id=rba_role_pm_shops.role_id AND ur.user_id=auth.uid() AND ur.status='active' AND r.status='active')));
ALTER POLICY "auth read parties" ON public.parties TO authenticated USING (public.rba_can_manage() OR auth.uid()=created_by OR public.user_has_any_shop(auth.uid()));