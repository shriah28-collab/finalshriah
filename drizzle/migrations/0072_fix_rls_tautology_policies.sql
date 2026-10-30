-- Replace three USING (true) read policies with real predicates.

-- rba_role_permissions: only RBA managers, or users reading permissions of a role assigned to them.
DROP POLICY IF EXISTS "rba read role perms" ON public.rba_role_permissions;
CREATE POLICY "rba read role perms" ON public.rba_role_permissions
FOR SELECT TO authenticated
USING (
  public.rba_can_manage()
  OR EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    WHERE ur.user_id = auth.uid() AND ur.role_id = rba_role_permissions.role_id
  )
);

-- sub_categories: staff with any shop access or RBA managers.
DROP POLICY IF EXISTS "auth read subcat" ON public.sub_categories;
CREATE POLICY "auth read subcat" ON public.sub_categories
FOR SELECT TO authenticated
USING (
  public.user_has_any_shop(auth.uid())
  OR public.rba_can_manage()
  OR public.has_role(auth.uid(), 'admin')
);

-- website_orders: staff with any shop access or RBA managers.
DROP POLICY IF EXISTS "website_orders read" ON public.website_orders;
CREATE POLICY "website_orders read" ON public.website_orders
FOR SELECT TO authenticated
USING (
  public.user_has_any_shop(auth.uid())
  OR public.rba_can_manage()
  OR public.has_role(auth.uid(), 'admin')
);