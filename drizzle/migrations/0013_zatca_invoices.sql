-- ZATCA e-invoice system (step 1: records, seller profile, buyer fields). Separate from 80mm by AM.
CREATE TABLE IF NOT EXISTS public.zatca_seller_profile (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  legal_name text NOT NULL DEFAULT 'Azzouz WholeSale',
  legal_name_ar text NOT NULL DEFAULT 'عزوز للجملة',
  vat_number text NOT NULL DEFAULT '311339561300003',
  cr_number text,
  building_no text, street text, district text, city text DEFAULT 'Makkah',
  postal_code text, country_subdivision text, country text NOT NULL DEFAULT 'SA',
  additional_address text, phone text DEFAULT '0553687388', email text, logo_url text,
  updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid
);
GRANT SELECT, INSERT, UPDATE ON public.zatca_seller_profile TO authenticated;
GRANT ALL ON public.zatca_seller_profile TO service_role;
ALTER TABLE public.zatca_seller_profile ENABLE ROW LEVEL SECURITY;
CREATE POLICY "zsp read" ON public.zatca_seller_profile FOR SELECT TO authenticated USING (true);
CREATE POLICY "zsp admin write" ON public.zatca_seller_profile FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role)) WITH CHECK (has_role(auth.uid(),'admin'::app_role));
INSERT INTO public.zatca_seller_profile (id) VALUES (1) ON CONFLICT DO NOTHING;

ALTER TABLE public.pos_customers
  ADD COLUMN IF NOT EXISTS name_ar text,
  ADD COLUMN IF NOT EXISTS is_business boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cr_number text,
  ADD COLUMN IF NOT EXISTS building_no text,
  ADD COLUMN IF NOT EXISTS street text,
  ADD COLUMN IF NOT EXISTS district text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS postal_code text,
  ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'SA';

CREATE SEQUENCE IF NOT EXISTS public.zatca_icv_seq;
GRANT USAGE ON SEQUENCE public.zatca_icv_seq TO authenticated;

CREATE TABLE IF NOT EXISTS public.zatca_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  icv bigint NOT NULL DEFAULT nextval('public.zatca_icv_seq') UNIQUE,
  invoice_number text NOT NULL UNIQUE,
  sale_id uuid REFERENCES public.shop_sales(id) ON DELETE RESTRICT,
  invoice_type text NOT NULL CHECK (invoice_type IN ('standard','simplified')),
  doc_type text NOT NULL DEFAULT 'invoice' CHECK (doc_type IN ('invoice','credit','debit')),
  original_invoice_id uuid REFERENCES public.zatca_invoices(id),
  issued_at timestamptz NOT NULL DEFAULT now(),
  supply_date date,
  currency text NOT NULL DEFAULT 'SAR',
  payment_means text,
  seller jsonb NOT NULL,
  buyer jsonb NOT NULL,
  lines jsonb NOT NULL,
  totals jsonb NOT NULL,
  qr_tlv text,
  zatca_status text NOT NULL DEFAULT 'not_submitted',
  zatca_response jsonb,
  invoice_hash text, previous_hash text, signed_xml text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS zatca_invoices_one_per_sale ON public.zatca_invoices(sale_id) WHERE doc_type = 'invoice';
GRANT SELECT, INSERT, UPDATE ON public.zatca_invoices TO authenticated;
GRANT ALL ON public.zatca_invoices TO service_role;
ALTER TABLE public.zatca_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "zi read" ON public.zatca_invoices FOR SELECT TO authenticated USING (true);
CREATE POLICY "zi insert" ON public.zatca_invoices FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "zi admin status" ON public.zatca_invoices FOR UPDATE TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role)) WITH CHECK (has_role(auth.uid(),'admin'::app_role));

-- Immutability: issued content can never change; only ZATCA status/compliance fields may be filled in.
CREATE OR REPLACE FUNCTION public.zatca_invoice_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Issued invoices cannot be deleted. Issue a credit note instead.'; END IF;
  IF NEW.uuid <> OLD.uuid OR NEW.icv <> OLD.icv OR NEW.invoice_number <> OLD.invoice_number
     OR NEW.invoice_type <> OLD.invoice_type OR NEW.doc_type <> OLD.doc_type
     OR NEW.issued_at <> OLD.issued_at OR NEW.seller <> OLD.seller OR NEW.buyer <> OLD.buyer
     OR NEW.lines <> OLD.lines OR NEW.totals <> OLD.totals OR NEW.sale_id IS DISTINCT FROM OLD.sale_id THEN
    RAISE EXCEPTION 'Issued invoices cannot be changed. Issue a credit or debit note instead.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zatca_invoice_guard ON public.zatca_invoices;
CREATE TRIGGER zatca_invoice_guard BEFORE UPDATE OR DELETE ON public.zatca_invoices
  FOR EACH ROW EXECUTE FUNCTION public.zatca_invoice_guard();
