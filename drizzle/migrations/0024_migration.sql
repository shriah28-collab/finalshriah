-- Wholesale: "All View" — controlled users see only their own rows unless view_all is granted.
CREATE OR REPLACE FUNCTION public.rba_read_ok(_prefix text, _created_by uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT CASE WHEN auth.uid() IS NULL OR NOT public.rba_controlled(auth.uid()) THEN true
    ELSE public.rba_has(auth.uid(), _prefix||'.view')
      AND (public.rba_has(auth.uid(), _prefix||'.view_all') OR _created_by = auth.uid()) END
$$;

DROP POLICY IF EXISTS "rba gate read shop_sales" ON public.shop_sales;
CREATE POLICY "rba gate read shop_sales" ON public.shop_sales AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_read_ok('wholesale.sale', created_by));
DROP POLICY IF EXISTS "rba gate read shop_purchases" ON public.shop_purchases;
CREATE POLICY "rba gate read shop_purchases" ON public.shop_purchases AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_read_ok('wholesale.purchase', created_by));
DROP POLICY IF EXISTS "rba gate read wholesale_expenses" ON public.wholesale_expenses;
CREATE POLICY "rba gate read wholesale_expenses" ON public.wholesale_expenses AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_read_ok('wholesale.expense', created_by));
DROP POLICY IF EXISTS "rba gate read shop_orders" ON public.shop_orders;
CREATE POLICY "rba gate read shop_orders" ON public.shop_orders AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.rba_allows(auth.uid(), 'wholesale.orders.view'));

-- Create / edit / delete gates (users not controlled by Rules By Ahsan pass straight through).
DROP TRIGGER IF EXISTS rba_gate_ws_customers ON public.pos_customers;
CREATE TRIGGER rba_gate_ws_customers BEFORE INSERT OR UPDATE OR DELETE ON public.pos_customers FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.customers');
DROP TRIGGER IF EXISTS rba_gate_ws_expenses ON public.wholesale_expenses;
CREATE TRIGGER rba_gate_ws_expenses BEFORE INSERT OR UPDATE OR DELETE ON public.wholesale_expenses FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.expense');
DROP TRIGGER IF EXISTS rba_gate_ws_orders ON public.shop_orders;
CREATE TRIGGER rba_gate_ws_orders BEFORE UPDATE OR DELETE ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.orders');
DROP TRIGGER IF EXISTS rba_gate_ws_payments ON public.pos_payments;
CREATE TRIGGER rba_gate_ws_payments BEFORE INSERT OR UPDATE OR DELETE ON public.pos_payments FOR EACH ROW EXECUTE FUNCTION public.rba_gate_trg('wholesale.payment');

-- Keep existing roles working: roles that could already view Wholesale sales/purchases keep seeing everything.
INSERT INTO public.rba_role_permissions (role_id, permission_key)
SELECT DISTINCT role_id, replace(permission_key, '.view', '.view_all') FROM public.rba_role_permissions
WHERE permission_key IN ('wholesale.sale.view','wholesale.purchase.view')
ON CONFLICT DO NOTHING;
-- Roles that already open Wholesale keep the dashboard, tabs and 3-dot menu they had.
INSERT INTO public.rba_role_permissions (role_id, permission_key)
SELECT DISTINCT rp.role_id, k FROM public.rba_role_permissions rp
CROSS JOIN unnest(ARRAY['wholesale.dashboard.view','wholesale.customers.view']) k
WHERE rp.permission_key = 'wholesale.view'
ON CONFLICT DO NOTHING;