CREATE OR REPLACE FUNCTION public.pt_entries_supplier_vat()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.entry_type <> 'purchase' THEN RETURN NEW; END IF;
  -- Keep the historical snapshot on edits unless the supplier itself changes.
  IF TG_OP = 'UPDATE' AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id THEN
    NEW.supplier_vat_no := OLD.supplier_vat_no;
    RETURN NEW;
  END IF;
  SELECT NULLIF(btrim(c.vat_number), '') INTO NEW.supplier_vat_no
    FROM public.purchaser_companies c WHERE c.id = NEW.company_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS pt_entries_supplier_vat ON public.pt_entries;
CREATE TRIGGER pt_entries_supplier_vat BEFORE INSERT OR UPDATE ON public.pt_entries
  FOR EACH ROW EXECUTE FUNCTION public.pt_entries_supplier_vat();