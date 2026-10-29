CREATE OR REPLACE FUNCTION public.user_has_any_shop(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_uid, 'admin') OR EXISTS (SELECT 1 FROM public.shops s WHERE public.user_can_access_shop(_uid, s.id))
$$;
GRANT EXECUTE ON FUNCTION public.user_has_any_shop(uuid) TO authenticated;

DROP POLICY IF EXISTS "auth read employee_entries" ON public.employee_entries;
CREATE POLICY "auth read employee_entries" ON public.employee_entries FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin') OR created_by = auth.uid()
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_entries.employee_id
     AND (e.user_id = auth.uid() OR (e.shop_id IS NOT NULL AND public.user_can_access_shop(auth.uid(), e.shop_id))))
);

DROP POLICY IF EXISTS "auth read wh_ledger" ON public.warehouse_ledger;
CREATE POLICY "auth read wh_ledger" ON public.warehouse_ledger FOR SELECT TO authenticated
USING (created_by = auth.uid() OR public.user_has_any_shop(auth.uid()));

DROP POLICY IF EXISTS "auth read aliases" ON public.company_aliases;
CREATE POLICY "auth read aliases" ON public.company_aliases FOR SELECT TO authenticated
USING (created_by = auth.uid() OR public.user_has_any_shop(auth.uid()));