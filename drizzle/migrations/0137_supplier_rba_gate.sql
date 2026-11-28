-- Security fix: Entry Rules (er_pt_supplier_*) are permissive and default to "on", so any logged-in user
-- (even a Basic-only account) could read/add/edit suppliers through the API. Entry Rules must only RESTRICT
-- on top of the role permission, so add RESTRICTIVE gates: a user needs the Suppliers permission (or manage rights).
CREATE POLICY pt_supplier_gate_read ON public.purchaser_companies AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_can_manage() OR public.pt_can('purchase_tax.suppliers.view'));
CREATE POLICY pt_supplier_gate_insert ON public.purchaser_companies AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.rba_can_manage() OR public.pt_can('purchase_tax.suppliers.view'));
CREATE POLICY pt_supplier_gate_update ON public.purchaser_companies AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.rba_can_manage() OR public.pt_can('purchase_tax.suppliers.view'))
  WITH CHECK (public.rba_can_manage() OR public.pt_can('purchase_tax.suppliers.view'));
