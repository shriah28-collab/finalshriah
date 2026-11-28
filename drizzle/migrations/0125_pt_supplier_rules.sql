-- Purchase Tax → Suppliers tab entry rules (applied live as pt_supplier_rules)
CREATE OR REPLACE FUNCTION public.er_pt_sup(_what text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.er_is_admin(auth.uid())
    OR COALESCE((public.er_rules(auth.uid())->'modules'->'purchase_tax'->>('sup_' || _what))::boolean, false))
$$;

CREATE POLICY er_pt_supplier_read ON purchaser_companies FOR SELECT USING (er_pt_sup('view'));
CREATE POLICY er_pt_supplier_insert ON purchaser_companies FOR INSERT WITH CHECK (er_pt_sup('add'));
CREATE POLICY er_pt_supplier_update ON purchaser_companies FOR UPDATE
  USING (er_pt_sup('edit') OR er_pt_sup('delete')) WITH CHECK (er_pt_sup('edit') OR er_pt_sup('delete'));

-- pt_supplier_guard(): BEFORE INSERT OR UPDATE; blocks per rule, and requires a one-use admin approval
-- (er_use_approval, entry_type 'suppliers') when sup_needs_approval is on. See live function definition.
DROP TRIGGER IF EXISTS pt_supplier_guard ON public.purchaser_companies;
CREATE TRIGGER pt_supplier_guard BEFORE INSERT OR UPDATE ON public.purchaser_companies
  FOR EACH ROW EXECUTE FUNCTION pt_supplier_guard();
