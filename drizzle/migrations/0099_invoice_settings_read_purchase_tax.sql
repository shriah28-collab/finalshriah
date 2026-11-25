-- Purchase Tax roles (Rules By Ahsan) must read the shared business profile / invoice settings so the Tax Ledger PDF can print the seller header.
-- Read-only; write policies are unchanged.
DROP POLICY IF EXISTS "is read" ON public.invoice_settings;
CREATE POLICY "is read" ON public.invoice_settings FOR SELECT TO authenticated USING (
  can_manage_invoice_settings((SELECT auth.uid()))
  OR (rba_controlled((SELECT auth.uid())) AND (
    rba_has((SELECT auth.uid()),'wholesale.invoice.print') OR rba_has((SELECT auth.uid()),'wholesale.invoice.share')
    OR rba_has((SELECT auth.uid()),'wholesale.sale.print') OR rba_has((SELECT auth.uid()),'wholesale.sale.share')
    OR rba_has((SELECT auth.uid()),'purchase_tax.view') OR rba_has((SELECT auth.uid()),'purchase_tax.entry.view') OR rba_has((SELECT auth.uid()),'purchase_tax.verify.view')
    OR rba_has((SELECT auth.uid()),'purchase_tax.suppliers.view') OR rba_has((SELECT auth.uid()),'purchase_tax.close.close')))
  OR ((NOT rba_controlled((SELECT auth.uid()))) AND (has_role((SELECT auth.uid()),'manager'::app_role)
    OR EXISTS (SELECT 1 FROM user_page_access p WHERE p.user_id=(SELECT auth.uid()) AND p.page_key = ANY (ARRAY['store-admin','zatca','purchase-tax']))))
);
DROP POLICY IF EXISTS "zsp read" ON public.zatca_seller_profile;
CREATE POLICY "zsp read" ON public.zatca_seller_profile FOR SELECT TO authenticated USING (
  can_manage_invoice_settings((SELECT auth.uid()))
  OR (rba_controlled((SELECT auth.uid())) AND (
    rba_has((SELECT auth.uid()),'wholesale.invoice.print') OR rba_has((SELECT auth.uid()),'wholesale.invoice.share')
    OR rba_has((SELECT auth.uid()),'wholesale.sale.print') OR rba_has((SELECT auth.uid()),'wholesale.sale.share')
    OR rba_has((SELECT auth.uid()),'purchase_tax.view') OR rba_has((SELECT auth.uid()),'purchase_tax.entry.view') OR rba_has((SELECT auth.uid()),'purchase_tax.verify.view')
    OR rba_has((SELECT auth.uid()),'purchase_tax.suppliers.view') OR rba_has((SELECT auth.uid()),'purchase_tax.close.close')))
  OR ((NOT rba_controlled((SELECT auth.uid()))) AND (has_role((SELECT auth.uid()),'manager'::app_role)
    OR EXISTS (SELECT 1 FROM user_page_access p WHERE p.user_id=(SELECT auth.uid()) AND p.page_key = ANY (ARRAY['store-admin','zatca','purchase-tax']))))
);
