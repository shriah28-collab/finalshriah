CREATE TABLE IF NOT EXISTS public.employee_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL UNIQUE REFERENCES public.employees(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.employee_wallets TO authenticated;
GRANT ALL ON public.employee_wallets TO service_role;
ALTER TABLE public.employee_wallets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "wallet read own or admin" ON public.employee_wallets FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager')
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_wallets.employee_id AND e.user_id = auth.uid())
);

CREATE OR REPLACE FUNCTION public.ensure_employee_wallet() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.employee_wallets(employee_id) VALUES (NEW.id) ON CONFLICT (employee_id) DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_employee_wallet ON public.employees;
CREATE TRIGGER trg_employee_wallet AFTER INSERT ON public.employees FOR EACH ROW EXECUTE FUNCTION public.ensure_employee_wallet();

INSERT INTO public.employee_wallets(employee_id) SELECT id FROM public.employees ON CONFLICT (employee_id) DO NOTHING;

-- A login belongs to at most one employee.
CREATE UNIQUE INDEX IF NOT EXISTS employees_user_id_unique ON public.employees(user_id) WHERE user_id IS NOT NULL;

-- A signed-in employee can always read their own employee record (needed for My Wallet), regardless of shop access.
CREATE POLICY "read own employee" ON public.employees FOR SELECT TO authenticated USING (user_id = auth.uid());