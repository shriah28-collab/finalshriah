CREATE TABLE public.pt_entry_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL REFERENCES public.pt_entries(id) ON DELETE CASCADE,
  path text NOT NULL UNIQUE,
  file_name text,
  content_type text,
  size_bytes integer,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pt_entry_attachments_entry ON public.pt_entry_attachments(entry_id);
GRANT SELECT, INSERT, DELETE ON public.pt_entry_attachments TO authenticated;
GRANT ALL ON public.pt_entry_attachments TO service_role;
ALTER TABLE public.pt_entry_attachments ENABLE ROW LEVEL SECURITY;
CREATE POLICY pt_att_sel ON public.pt_entry_attachments FOR SELECT TO authenticated USING (public.pt_is_admin());
CREATE POLICY pt_att_ins ON public.pt_entry_attachments FOR INSERT TO authenticated WITH CHECK (public.pt_is_admin() AND created_by = auth.uid());
CREATE POLICY pt_att_del ON public.pt_entry_attachments FOR DELETE TO authenticated USING (public.pt_is_admin());

CREATE POLICY pt_invoice_att_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'pt-invoice-attachments' AND public.pt_is_admin());
CREATE POLICY pt_invoice_att_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'pt-invoice-attachments' AND public.pt_is_admin());
CREATE POLICY pt_invoice_att_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'pt-invoice-attachments' AND public.pt_is_admin());

-- Tax Invoice Number required for new purchases (existing rows untouched)
CREATE OR REPLACE FUNCTION public.pt_entries_require_invoice() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.entry_type = 'purchase' THEN
    NEW.invoice_no := nullif(btrim(NEW.invoice_no), '');
    IF NEW.invoice_no IS NULL AND (TG_OP = 'INSERT' OR OLD.invoice_no IS NOT NULL) THEN
      RAISE EXCEPTION 'Tax Invoice Number is required.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pt_entries_require_invoice_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_require_invoice();

-- Security: replace always-true read policies
DROP POLICY IF EXISTS "profit_snapshots read auth" ON public.profit_snapshots;
CREATE POLICY "profit_snapshots read own or admin" ON public.profit_snapshots FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR created_by = auth.uid());
DROP POLICY IF EXISTS "read categories" ON public.salesman_expense_categories;
CREATE POLICY "read categories staff" ON public.salesman_expense_categories FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role) OR public.user_has_any_shop(auth.uid()) OR public.rba_controlled(auth.uid()) OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid()));
DROP POLICY IF EXISTS "egs read" ON public.zatca_egs;
CREATE POLICY "egs read managers" ON public.zatca_egs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.can_manage_invoice_settings(auth.uid()));