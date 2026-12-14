-- Wholesale expenses: users controlled by Rules By Ahsan could not save an expense even with
-- "wholesale.expense.create" on, because the table's write rules only allowed admin/manager/sales-delivery.
-- These rules let Rules By Ahsan permissions decide (the rba_gate_ws_expenses trigger still checks create/edit/delete).
DROP POLICY IF EXISTS "rba wholesale expenses insert" ON public.wholesale_expenses;
CREATE POLICY "rba wholesale expenses insert" ON public.wholesale_expenses AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND rba_controlled((SELECT auth.uid())) AND rba_has((SELECT auth.uid()), 'wholesale.expense.create'));

DROP POLICY IF EXISTS "rba wholesale expenses update" ON public.wholesale_expenses;
CREATE POLICY "rba wholesale expenses update" ON public.wholesale_expenses AS PERMISSIVE FOR UPDATE TO authenticated
  USING (rba_controlled((SELECT auth.uid()))
         AND (rba_has((SELECT auth.uid()), 'wholesale.expense.edit') OR rba_has((SELECT auth.uid()), 'wholesale.expense.delete'))
         AND (created_by = (SELECT auth.uid()) OR rba_has((SELECT auth.uid()), 'wholesale.expense.view_all')))
  WITH CHECK (rba_controlled((SELECT auth.uid()))
         AND (rba_has((SELECT auth.uid()), 'wholesale.expense.edit') OR rba_has((SELECT auth.uid()), 'wholesale.expense.delete')));
