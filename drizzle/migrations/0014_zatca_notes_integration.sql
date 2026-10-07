ALTER TABLE public.zatca_invoices
  ADD COLUMN IF NOT EXISTS note_reason text,
  ADD COLUMN IF NOT EXISTS note_reason_code text,
  ADD COLUMN IF NOT EXISTS environment text,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS validation jsonb;
ALTER TABLE public.zatca_invoices ALTER COLUMN invoice_number DROP NOT NULL;

CREATE SEQUENCE IF NOT EXISTS public.zatca_inv_no_seq;
CREATE SEQUENCE IF NOT EXISTS public.zatca_cn_no_seq;
CREATE SEQUENCE IF NOT EXISTS public.zatca_dn_no_seq;
CREATE INDEX IF NOT EXISTS zatca_invoices_original_idx ON public.zatca_invoices(original_invoice_id);

-- System-controlled numbering + note validation.
CREATE OR REPLACE FUNCTION public.zatca_invoice_before_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.zatca_invoices; credited bigint;
BEGIN
  NEW.icv := nextval('public.zatca_icv_seq');
  NEW.uuid := gen_random_uuid();
  NEW.invoice_hash := NULL; NEW.signed_xml := NULL; NEW.previous_hash := NULL;
  NEW.zatca_status := 'ready_for_validation'; NEW.zatca_response := NULL; NEW.submitted_at := NULL;
  IF NEW.doc_type = 'invoice' THEN
    NEW.original_invoice_id := NULL;
    NEW.invoice_number := 'INV-' || lpad(nextval('public.zatca_inv_no_seq')::text, 6, '0');
  ELSE
    IF NEW.original_invoice_id IS NULL THEN RAISE EXCEPTION 'A credit or debit note must reference an original invoice.'; END IF;
    SELECT * INTO o FROM public.zatca_invoices WHERE id = NEW.original_invoice_id;
    IF NOT FOUND OR o.doc_type <> 'invoice' THEN RAISE EXCEPTION 'Original invoice not found.'; END IF;
    IF coalesce(btrim(NEW.note_reason),'') = '' THEN RAISE EXCEPTION 'A reason is required for credit and debit notes.'; END IF;
    NEW.invoice_type := o.invoice_type; NEW.sale_id := o.sale_id; NEW.seller := o.seller; NEW.buyer := o.buyer;
    IF coalesce((NEW.totals->>'total')::bigint,0) <= 0 THEN RAISE EXCEPTION 'Note amount must be more than zero.'; END IF;
    IF NEW.doc_type = 'credit' THEN
      SELECT coalesce(sum((totals->>'total')::bigint),0) INTO credited FROM public.zatca_invoices
        WHERE original_invoice_id = o.id AND doc_type = 'credit';
      IF credited + (NEW.totals->>'total')::bigint > (o.totals->>'total')::bigint
         + coalesce((SELECT sum((totals->>'total')::bigint) FROM public.zatca_invoices WHERE original_invoice_id=o.id AND doc_type='debit'),0) THEN
        RAISE EXCEPTION 'Total credit would be more than the remaining invoice value.';
      END IF;
      NEW.invoice_number := 'CN-' || lpad(nextval('public.zatca_cn_no_seq')::text, 6, '0');
    ELSE
      NEW.invoice_number := 'DN-' || lpad(nextval('public.zatca_dn_no_seq')::text, 6, '0');
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zatca_invoice_before_insert ON public.zatca_invoices;
CREATE TRIGGER zatca_invoice_before_insert BEFORE INSERT ON public.zatca_invoices
  FOR EACH ROW EXECUTE FUNCTION public.zatca_invoice_before_insert();

-- Immutability: content never changes; hash/xml/qr/pih are write-once; only status fields move.
CREATE OR REPLACE FUNCTION public.zatca_invoice_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Issued invoices cannot be deleted. Issue a credit note instead.'; END IF;
  IF NEW.uuid <> OLD.uuid OR NEW.icv <> OLD.icv OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number
     OR NEW.invoice_type <> OLD.invoice_type OR NEW.doc_type <> OLD.doc_type
     OR NEW.issued_at <> OLD.issued_at OR NEW.seller <> OLD.seller OR NEW.buyer <> OLD.buyer
     OR NEW.lines <> OLD.lines OR NEW.totals <> OLD.totals OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
     OR NEW.original_invoice_id IS DISTINCT FROM OLD.original_invoice_id
     OR NEW.note_reason IS DISTINCT FROM OLD.note_reason THEN
    RAISE EXCEPTION 'Issued invoices cannot be changed. Issue a credit or debit note instead.';
  END IF;
  IF OLD.invoice_hash IS NOT NULL AND (NEW.invoice_hash IS DISTINCT FROM OLD.invoice_hash
     OR NEW.previous_hash IS DISTINCT FROM OLD.previous_hash OR NEW.qr_tlv IS DISTINCT FROM OLD.qr_tlv) THEN
    RAISE EXCEPTION 'Invoice hash, chain and QR are permanent once generated.';
  END IF;
  IF OLD.signed_xml IS NOT NULL AND OLD.zatca_status IN ('cleared','reported','warning')
     AND NEW.signed_xml IS DISTINCT FROM OLD.signed_xml THEN
    RAISE EXCEPTION 'Accepted electronic documents cannot be replaced.';
  END IF;
  IF OLD.zatca_status IN ('cleared','reported','warning') AND NEW.zatca_status <> OLD.zatca_status THEN
    RAISE EXCEPTION 'ZATCA-accepted documents keep their status.';
  END IF;
  RETURN NEW;
END $$;

-- Only the server (service role) writes compliance fields.
DROP POLICY IF EXISTS "zi admin status" ON public.zatca_invoices;
REVOKE UPDATE ON public.zatca_invoices FROM authenticated;

-- EGS unit / onboarding state (no secrets here; readable by staff).
CREATE TABLE IF NOT EXISTS public.zatca_egs (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  environment text NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox','simulation','production')),
  egs_name text NOT NULL DEFAULT 'EGS-1',
  egs_serial text NOT NULL DEFAULT ('1-ShRiAh|2-ERP|3-' || gen_random_uuid()::text),
  branch_name text NOT NULL DEFAULT 'Main Branch',
  industry text NOT NULL DEFAULT 'Wholesale',
  invoice_types text NOT NULL DEFAULT '1100',
  onboarding_status text NOT NULL DEFAULT 'not_configured',
  csr_generated_at timestamptz,
  compliance_csid_at timestamptz,
  compliance_checks jsonb,
  production_csid_at timestamptz,
  certificate_expires_at timestamptz,
  last_test_at timestamptz, last_test_ok boolean, last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.zatca_egs TO authenticated;
GRANT ALL ON public.zatca_egs TO service_role;
ALTER TABLE public.zatca_egs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "egs read" ON public.zatca_egs FOR SELECT TO authenticated USING (true);
INSERT INTO public.zatca_egs (id) VALUES (1) ON CONFLICT DO NOTHING;

-- Secrets: private key, CSIDs. Server only — no client grants, no policies.
CREATE TABLE IF NOT EXISTS public.zatca_egs_secrets (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  private_key_hex text, public_key_der_b64 text, csr_b64 text,
  compliance_token text, compliance_secret text, compliance_request_id text,
  production_token text, production_secret text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.zatca_egs_secrets TO service_role;
ALTER TABLE public.zatca_egs_secrets ENABLE ROW LEVEL SECURITY;

-- Submission / audit history.
CREATE TABLE IF NOT EXISTS public.zatca_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid REFERENCES public.zatca_invoices(id),
  event text NOT NULL,
  status text,
  detail jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.zatca_events TO authenticated;
GRANT ALL ON public.zatca_events TO service_role;
ALTER TABLE public.zatca_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ze read" ON public.zatca_events FOR SELECT TO authenticated USING (true);
CREATE POLICY "ze insert" ON public.zatca_events FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE INDEX IF NOT EXISTS zatca_events_inv_idx ON public.zatca_events(invoice_id, created_at);
