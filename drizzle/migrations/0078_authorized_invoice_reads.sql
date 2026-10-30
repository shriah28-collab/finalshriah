ALTER POLICY "is read" ON public.invoice_settings USING (
 public.can_manage_invoice_settings(auth.uid())
 OR (public.rba_controlled(auth.uid()) AND (
 public.rba_has(auth.uid(),'wholesale.invoice.print') OR public.rba_has(auth.uid(),'wholesale.invoice.share') OR public.rba_has(auth.uid(),'wholesale.sale.print') OR public.rba_has(auth.uid(),'wholesale.sale.share')
 ))
 OR (NOT public.rba_controlled(auth.uid()) AND (
 public.has_role(auth.uid(),'manager'::public.app_role)
 OR EXISTS (SELECT 1 FROM public.user_page_access p WHERE p.user_id=auth.uid() AND p.page_key IN ('store-admin','zatca','purchase-tax'))
 ))
);
ALTER POLICY "zi read" ON public.zatca_invoices USING (
 public.has_role(auth.uid(),'admin'::public.app_role) OR public.has_role(auth.uid(),'super_admin'::public.app_role)
 OR EXISTS (SELECT 1 FROM public.shop_sales s WHERE s.id=zatca_invoices.sale_id)
);
COMMENT ON POLICY "zi read" ON public.zatca_invoices IS 'Authorized staff inherit access through their existing source-sale RLS; unlinked historical documents require administrator access.';