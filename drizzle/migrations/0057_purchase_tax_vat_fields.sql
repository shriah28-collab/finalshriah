ALTER TABLE public.purchaser_companies ADD COLUMN IF NOT EXISTS vat_number text;
CREATE OR REPLACE FUNCTION public.pt_entries_compute() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r int;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'verified' AND NEW.is_deleted = OLD.is_deleted
     AND (NEW.entered_halalas, NEW.amount_mode, NEW.vat_treatment, NEW.vat_rate_bp, NEW.company_id, NEW.invoice_no, NEW.shop_id, NEW.entry_date)
      IS DISTINCT FROM (OLD.entered_halalas, OLD.amount_mode, OLD.vat_treatment, OLD.vat_rate_bp, OLD.company_id, OLD.invoice_no, OLD.shop_id, OLD.entry_date) THEN
    RAISE EXCEPTION 'Verified entries cannot be edited; record an adjustment instead';
  END IF;
  IF NEW.entry_type = 'cash_in' THEN
    NEW.vat_rate_bp := 0; NEW.net_halalas := NEW.entered_halalas; NEW.vat_halalas := 0; NEW.gross_halalas := NEW.entered_halalas;
    NEW.payment_type := NULL; NEW.recoverable := false;
  ELSE
    IF NEW.company_id IS NULL THEN RAISE EXCEPTION 'Company is required'; END IF;
    IF NEW.payment_type IS NULL THEN RAISE EXCEPTION 'Payment type is required'; END IF;
    IF NEW.supplier_vat_no IS NOT NULL AND NEW.supplier_vat_no <> '' AND NEW.supplier_vat_no !~ '^3[0-9]{13}3$' THEN
      RAISE EXCEPTION 'Supplier VAT number must be 15 digits starting and ending with 3';
    END IF;
    IF NEW.vat_treatment = 'standard' THEN
      IF NEW.vat_rate_bp IS NULL OR NEW.vat_rate_bp <= 0 OR NEW.vat_rate_bp > 10000 THEN
        SELECT standard_rate_bp INTO r FROM pt_settings WHERE id = 1;
      ELSE r := NEW.vat_rate_bp; END IF;
    ELSE r := 0; END IF;
    NEW.vat_rate_bp := COALESCE(r, 1500);
    IF NEW.amount_mode = 'inclusive' THEN
      NEW.gross_halalas := NEW.entered_halalas;
      NEW.net_halalas := round(NEW.entered_halalas * 10000.0 / (10000 + NEW.vat_rate_bp));
      NEW.vat_halalas := NEW.gross_halalas - NEW.net_halalas;
    ELSE
      NEW.net_halalas := NEW.entered_halalas;
      NEW.vat_halalas := round(NEW.entered_halalas * NEW.vat_rate_bp / 10000.0);
      NEW.gross_halalas := NEW.net_halalas + NEW.vat_halalas;
    END IF;
    IF NEW.vat_halalas = 0 THEN NEW.recoverable := false; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;