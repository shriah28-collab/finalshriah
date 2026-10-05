CREATE TABLE public.wholesale_expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wholesale_expense_categories TO authenticated;
GRANT ALL ON public.wholesale_expense_categories TO service_role;
ALTER TABLE public.wholesale_expense_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read wh expense categories" ON public.wholesale_expense_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin manage wh expense categories" ON public.wholesale_expense_categories FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));

INSERT INTO public.wholesale_expense_categories (name, sort_order) VALUES
  ('Fuel',1),('Delivery',2),('Transport',3),('Loading / Unloading',4),
  ('Vehicle Expense',5),('Food / Allowance',6),('Maintenance',7),('Other',8)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE public.wholesale_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  category_id uuid REFERENCES public.wholesale_expense_categories(id) ON DELETE SET NULL,
  category text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  payment_method public.pay_method NOT NULL DEFAULT 'cash',
  notes text,
  reference_no text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_deleted boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  deleted_by uuid
);
CREATE INDEX wholesale_expenses_date_idx ON public.wholesale_expenses (expense_date DESC) WHERE is_deleted = false;
GRANT SELECT, INSERT, UPDATE ON public.wholesale_expenses TO authenticated;
GRANT ALL ON public.wholesale_expenses TO service_role;
ALTER TABLE public.wholesale_expenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read wh expenses" ON public.wholesale_expenses FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'accountant')
    OR (created_by = auth.uid() AND (NOT public.sd_is_restricted(auth.uid()) OR public.sd_can('allow_expense')))
  );
CREATE POLICY "insert wh expenses" ON public.wholesale_expenses FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
         OR (public.has_sales_delivery_role(auth.uid()) AND public.sd_can('allow_expense')))
  );
CREATE POLICY "update wh expenses" ON public.wholesale_expenses FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));

CREATE OR REPLACE FUNCTION public.wh_expense_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.sd_is_restricted(auth.uid()) AND NOT public.sd_can('allow_expense') THEN
    RAISE EXCEPTION 'Permission denied: you are not allowed to create expenses';
  END IF;
  IF TG_OP = 'INSERT' AND public.sd_is_restricted(auth.uid())
     AND NEW.expense_date < CURRENT_DATE AND NOT public.sd_can('allow_backdated') THEN
    RAISE EXCEPTION 'Permission denied: backdated expenses are not allowed';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER trg_wh_expense_guard BEFORE INSERT OR UPDATE ON public.wholesale_expenses
  FOR EACH ROW EXECUTE FUNCTION public.wh_expense_guard();

-- Mirror each expense into the money ledger so cash/bank balances and reports include it.
CREATE OR REPLACE FUNCTION public.sync_wh_expense_to_transactions()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions WHERE source = 'wholesale_expense' AND source_ref_id = OLD.id;
    RETURN OLD;
  END IF;
  DELETE FROM public.transactions WHERE source = 'wholesale_expense' AND source_ref_id = NEW.id;
  IF NOT NEW.is_deleted THEN
    INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes, created_by,
      source, source_ref_id, category, subcategory)
    VALUES ('expense', NEW.amount, NEW.payment_method, NEW.expense_date,
      'Wholesale expense — ' || NEW.category || COALESCE(' — ' || NULLIF(NEW.notes,''), ''),
      NEW.created_by, 'wholesale_expense', NEW.id, 'Wholesale Expense', NEW.category);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_wh_expense_sync AFTER INSERT OR UPDATE OR DELETE ON public.wholesale_expenses
  FOR EACH ROW EXECUTE FUNCTION public.sync_wh_expense_to_transactions();

-- Activity log
CREATE OR REPLACE FUNCTION public.log_wh_expense()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.entity_history (entity_type, entity_id, action, changes, changed_by)
  VALUES ('wholesale_expenses', NEW.id,
    CASE WHEN TG_OP = 'INSERT' THEN 'created'
         WHEN NEW.is_deleted AND NOT OLD.is_deleted THEN 'deleted'
         WHEN OLD.is_deleted AND NOT NEW.is_deleted THEN 'restored'
         ELSE 'updated' END,
    CASE WHEN TG_OP = 'INSERT' THEN jsonb_build_object('amount', NEW.amount, 'category', NEW.category,
           'expense_date', NEW.expense_date, 'payment_method', NEW.payment_method, 'reference_no', NEW.reference_no)
         ELSE jsonb_build_object('before', jsonb_build_object('amount', OLD.amount, 'category', OLD.category, 'expense_date', OLD.expense_date),
                                 'after', jsonb_build_object('amount', NEW.amount, 'category', NEW.category, 'expense_date', NEW.expense_date)) END,
    auth.uid());
  RETURN NEW;
END $$;
CREATE TRIGGER trg_wh_expense_log AFTER INSERT OR UPDATE ON public.wholesale_expenses
  FOR EACH ROW EXECUTE FUNCTION public.log_wh_expense();