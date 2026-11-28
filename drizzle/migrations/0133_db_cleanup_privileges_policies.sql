-- DB cleanup (advisor findings).
-- 1) RLS policies: evaluate auth.uid() once per query instead of once per row.
ALTER POLICY "super admin write ai config" ON public.ai_config USING (has_role((SELECT auth.uid()), 'super_admin'::app_role)) WITH CHECK (has_role((SELECT auth.uid()), 'super_admin'::app_role));
ALTER POLICY er_admin_all ON public.entry_rules USING (has_role((SELECT auth.uid()), 'admin'::app_role) OR has_role((SELECT auth.uid()), 'super_admin'::app_role)) WITH CHECK (has_role((SELECT auth.uid()), 'admin'::app_role) OR has_role((SELECT auth.uid()), 'super_admin'::app_role));
ALTER POLICY ea_read ON public.entry_approvals USING (requested_by = (SELECT auth.uid()) OR has_role((SELECT auth.uid()), 'admin'::app_role) OR has_role((SELECT auth.uid()), 'super_admin'::app_role));
ALTER POLICY er_reasons_read ON public.er_delete_reasons USING (user_id = (SELECT auth.uid()) OR er_is_admin((SELECT auth.uid())));
ALTER POLICY payslips_admin_read ON public.payslips USING (has_role((SELECT auth.uid()), 'admin'::app_role));
ALTER POLICY review_requests_read ON public.review_requests USING (er_is_admin((SELECT auth.uid())) OR requested_by = (SELECT auth.uid()));

-- 2) Function privileges.
--    a) Trigger functions never need EXECUTE (Postgres does not check it when a trigger fires).
--    b) RPC-only SECURITY DEFINER functions: remove anonymous (not-logged-in) access, keep logged-in users.
--    Kept for anonymous on purpose: public store RPCs, login RPC, and helpers used inside RLS policies / views.
DO $$
DECLARE r record;
  keep_anon text[] := ARRAY['cancel_public_shop_order','create_public_shop_order','update_public_shop_order','is_public_shop_order_backorder','shop_ad_track','reset_failed_login'];
BEGIN
  FOR r IN
    SELECT p.oid, p.oid::regprocedure AS sig, p.proname, p.prorettype::regtype::text AS rt
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef AND has_function_privilege('anon', p.oid, 'execute')
  LOOP
    IF r.rt = 'trigger' THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    ELSIF r.proname = ANY (keep_anon) THEN
      CONTINUE;
    ELSIF NOT EXISTS (
        SELECT 1 FROM pg_policies pol WHERE position(r.proname || '(' IN coalesce(pol.qual,'') || ' ' || coalesce(pol.with_check,'')) > 0)
      AND NOT EXISTS (SELECT 1 FROM pg_views v WHERE v.schemaname = 'public' AND position(r.proname || '(' IN v.definition) > 0)
      AND NOT EXISTS (SELECT 1 FROM pg_proc q WHERE q.pronamespace = 'public'::regnamespace AND q.oid <> r.oid AND NOT q.prosecdef AND q.prosrc LIKE '%' || r.proname || '%')
    THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
    END IF;
  END LOOP;
END $$;

-- 3) Pin search_path on a payroll helper.
ALTER FUNCTION public._payslip_calc(public.payslips) SET search_path = public;
