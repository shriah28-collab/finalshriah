-- Company Transactions can only be written from the Company Transactions page. Until now the insert/update policy
-- only checked "created_by = me", so any logged-in account could write rows through the API.
CREATE POLICY ct_gate_insert ON public.company_transactions AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.rba_can_manage() OR public.rba_has(auth.uid(), 'company_transactions.view'));
CREATE POLICY ct_gate_update ON public.company_transactions AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.rba_can_manage() OR public.rba_has(auth.uid(), 'company_transactions.view'))
  WITH CHECK (public.rba_can_manage() OR public.rba_has(auth.uid(), 'company_transactions.view'));
