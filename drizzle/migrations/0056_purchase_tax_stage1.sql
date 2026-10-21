CREATE TABLE public.pt_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  standard_rate_bp int NOT NULL DEFAULT 1500 CHECK (standard_rate_bp BETWEEN 0 AND 10000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.pt_settings (id) VALUES (1);

CREATE TABLE public.pt_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  entry_date date NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('purchase','cash_in')),
  company_id uuid REFERENCES public.purchaser_companies(id),
  supplier_vat_no text,
  invoice_no text,
  invoice_date date,
  amount_mode text NOT NULL DEFAULT 'inclusive' CHECK (amount_mode IN ('inclusive','exclusive')),
  vat_treatment text NOT NULL DEFAULT 'standard' CHECK (vat_treatment IN ('standard','zero','exempt','out_of_scope')),
  classification text NOT NULL DEFAULT 'domestic' CHECK (classification IN ('domestic','import','reverse_charge')),
  recoverable boolean NOT NULL DEFAULT true,
  vat_rate_bp int NOT NULL DEFAULT 0,
  entered_halalas bigint NOT NULL CHECK (entered_halalas > 0),
  net_halalas bigint NOT NULL DEFAULT 0,
  vat_halalas bigint NOT NULL DEFAULT 0,
  gross_halalas bigint NOT NULL DEFAULT 0,
  payment_type text CHECK (payment_type IN ('cash','bank','due')),
  attachment_path text,
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_deleted boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX pt_entries_unique_invoice ON public.pt_entries (company_id, lower(btrim(invoice_no)))
  WHERE entry_type = 'purchase' AND NOT is_deleted AND invoice_no IS NOT NULL AND btrim(invoice_no) <> '';
CREATE INDEX pt_entries_shop_date ON public.pt_entries (shop_id, entry_date);

CREATE TABLE public.pt_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid,
  action text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  actor uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.pt_entries TO authenticated;
GRANT SELECT, UPDATE ON public.pt_settings TO authenticated;
GRANT SELECT ON public.pt_audit TO authenticated;
GRANT ALL ON public.pt_entries, public.pt_settings, public.pt_audit TO service_role;

ALTER TABLE public.pt_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_audit ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.pt_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin')
$$;

CREATE POLICY pt_entries_admin_sel ON public.pt_entries FOR SELECT TO authenticated USING (public.pt_is_admin());
CREATE POLICY pt_entries_admin_ins ON public.pt_entries FOR INSERT TO authenticated WITH CHECK (public.pt_is_admin());
CREATE POLICY pt_entries_admin_upd ON public.pt_entries FOR UPDATE TO authenticated USING (public.pt_is_admin()) WITH CHECK (public.pt_is_admin());
CREATE POLICY pt_settings_admin_sel ON public.pt_settings FOR SELECT TO authenticated USING (public.pt_is_admin());
CREATE POLICY pt_settings_admin_upd ON public.pt_settings FOR UPDATE TO authenticated USING (public.pt_is_admin()) WITH CHECK (public.pt_is_admin());
CREATE POLICY pt_audit_admin_sel ON public.pt_audit FOR SELECT TO authenticated USING (public.pt_is_admin());

-- Authoritative VAT math (integer halalas, half-up rounding) and validation.
CREATE OR REPLACE FUNCTION public.pt_entries_compute() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r int;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'verified' AND NEW.is_deleted = OLD.is_deleted
     AND (NEW.entered_halalas, NEW.amount_mode, NEW.vat_treatment, NEW.company_id, NEW.invoice_no, NEW.shop_id, NEW.entry_date)
      IS DISTINCT FROM (OLD.entered_halalas, OLD.amount_mode, OLD.vat_treatment, OLD.company_id, OLD.invoice_no, OLD.shop_id, OLD.entry_date) THEN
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
      SELECT standard_rate_bp INTO r FROM pt_settings WHERE id = 1;
    ELSE r := 0; END IF;
    NEW.vat_rate_bp := COALESCE(r, 0);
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
CREATE TRIGGER pt_entries_compute_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_compute();

-- Separate cash balance: cash purchases cannot exceed this module's own cash received for the shop/day.
CREATE OR REPLACE FUNCTION public.pt_entries_cash_check() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE bal bigint;
BEGIN
  IF NEW.entry_type = 'purchase' AND NEW.payment_type = 'cash' AND NOT NEW.is_deleted AND NEW.status <> 'rejected' THEN
    SELECT COALESCE(sum(CASE WHEN entry_type = 'cash_in' THEN gross_halalas WHEN payment_type = 'cash' THEN -gross_halalas ELSE 0 END), 0)
      INTO bal FROM pt_entries WHERE shop_id = NEW.shop_id AND entry_date = NEW.entry_date AND NOT is_deleted AND status <> 'rejected';
    IF bal < 0 THEN RAISE EXCEPTION 'Not enough cash for this shop and date in Purchase Tax Management'; END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER pt_entries_cash_trg AFTER INSERT OR UPDATE ON public.pt_entries DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION public.pt_entries_cash_check();

CREATE OR REPLACE FUNCTION public.pt_entries_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO pt_audit (entry_id, action, old_data, new_data)
  VALUES (NEW.id, CASE WHEN TG_OP = 'INSERT' THEN 'create' WHEN NEW.is_deleted AND NOT OLD.is_deleted THEN 'delete' ELSE 'update' END,
          CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW));
  RETURN NULL;
END $$;
CREATE TRIGGER pt_entries_audit_trg AFTER INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_audit();