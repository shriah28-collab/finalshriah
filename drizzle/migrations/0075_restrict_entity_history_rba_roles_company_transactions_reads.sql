-- Replace USING (true) read policies with real predicates.

-- entity_history: audit trail — admins, rules managers, or the person who made the change.
DROP POLICY IF EXISTS "auth read entity_history" ON public.entity_history;
CREATE POLICY "scoped read entity_history" ON public.entity_history
  FOR SELECT TO authenticated
  USING (
    changed_by = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
    OR public.rba_can_manage()
  );

-- rba_roles: role definitions — managers, or users who hold an active assignment of that role.
DROP POLICY IF EXISTS "rba read roles" ON public.rba_roles;
CREATE POLICY "scoped read rba_roles" ON public.rba_roles
  FOR SELECT TO authenticated
  USING (
    public.rba_can_manage()
    OR public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.rba_user_roles ur
      WHERE ur.role_id = rba_roles.id
        AND ur.user_id = auth.uid()
        AND ur.status = 'active'
    )
  );

-- company_transactions: financial records — creator, admins, rules managers, or shop-authorized staff.
DROP POLICY IF EXISTS "auth read company_transactions" ON public.company_transactions;
CREATE POLICY "scoped read company_transactions" ON public.company_transactions
  FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
    OR public.rba_can_manage()
    OR public.user_has_any_shop(auth.uid())
  );