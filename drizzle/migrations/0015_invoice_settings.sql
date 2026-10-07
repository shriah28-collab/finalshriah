ALTER TABLE public.zatca_seller_profile ADD COLUMN IF NOT EXISTS website text;
ALTER TABLE public.zatca_invoices ADD COLUMN IF NOT EXISTS display jsonb;

CREATE TABLE IF NOT EXISTS public.invoice_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  -- numbering (human-readable only; ICV/UUID/hash stay system-controlled)
  inv_prefix text NOT NULL DEFAULT 'INV-',
  cn_prefix text NOT NULL DEFAULT 'CN-',
  dn_prefix text NOT NULL DEFAULT 'DN-',
  number_digits int NOT NULL DEFAULT 6 CHECK (number_digits BETWEEN 4 AND 10),
  year_in_number boolean NOT NULL DEFAULT false,
  -- A4 appearance (display only)
  a4 jsonb NOT NULL DEFAULT '{"show_logo":true,"show_name_ar":true,"show_phone":true,"show_email":true,"show_website":false,"col_unit":true,"col_taxable":true,"col_vat_pct":true,"col_vat":true,"qr_position":"left","footer_text":"","show_signature":false,"show_stamp":false,"show_bank":true,"show_terms":true,"show_instructions":true}'::jsonb,
  -- payments & terms
  payment_terms_days int NOT NULL DEFAULT 0 CHECK (payment_terms_days BETWEEN 0 AND 365),
  payment_instructions text,
  bank_name text, bank_account_name text, iban text,
  default_note text, default_terms text,
  -- credit / debit notes
  credit_reasons text[] NOT NULL DEFAULT ARRAY['Goods returned','Invoice cancellation','Price reduction','Correction of invoiced amount'],
  debit_reasons text[] NOT NULL DEFAULT ARRAY['Additional quantity','Price correction','Additional consideration','Correction of invoiced amount'],
  allow_partial_credit boolean NOT NULL DEFAULT true,
  -- ZATCA / automation
  auto_submit boolean NOT NULL DEFAULT false,
  failure_alert boolean NOT NULL DEFAULT true,
  cert_expiry_warning boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, INSERT, UPDATE ON public.invoice_settings TO authenticated;
GRANT ALL ON public.invoice_settings TO service_role;
ALTER TABLE public.invoice_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "is read" ON public.invoice_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "is admin write" ON public.invoice_settings FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'super_admin'::app_role));
INSERT INTO public.invoice_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

-- Prefix safety: letters, digits and dashes only.
ALTER TABLE public.invoice_settings ADD CONSTRAINT invoice_settings_prefix_chk
  CHECK (inv_prefix ~ '^[A-Za-z0-9-]{1,10}$' AND cn_prefix ~ '^[A-Za-z0-9-]{1,10}$' AND dn_prefix ~ '^[A-Za-z0-9-]{1,10}$'
         AND inv_prefix <> cn_prefix AND inv_prefix <> dn_prefix AND cn_prefix <> dn_prefix);

-- Settings audit trail (old/new values; no secrets live in this table).
CREATE OR REPLACE FUNCTION public.invoice_settings_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.zatca_events(invoice_id, event, status, detail, created_by)
  VALUES (NULL, 'settings_changed', TG_TABLE_NAME, jsonb_build_object('old', to_jsonb(OLD) - 'updated_at', 'new', to_jsonb(NEW) - 'updated_at'), auth.uid());
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS invoice_settings_audit ON public.invoice_settings;
CREATE TRIGGER invoice_settings_audit AFTER UPDATE ON public.invoice_settings FOR EACH ROW EXECUTE FUNCTION public.invoice_settings_audit();
DROP TRIGGER IF EXISTS seller_profile_audit ON public.zatca_seller_profile;
CREATE TRIGGER seller_profile_audit AFTER UPDATE ON public.zatca_seller_profile FOR EACH ROW EXECUTE FUNCTION public.invoice_settings_audit();
DROP TRIGGER IF EXISTS egs_audit ON public.zatca_egs;
CREATE TRIGGER egs_audit AFTER UPDATE ON public.zatca_egs FOR EACH ROW
  WHEN (OLD.environment IS DISTINCT FROM NEW.environment OR OLD.onboarding_status IS DISTINCT FROM NEW.onboarding_status)
  EXECUTE FUNCTION public.invoice_settings_audit();

-- Next numbers (read-only view of the sequences, for the preview).
CREATE OR REPLACE FUNCTION public.invoice_next_numbers() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT jsonb_build_object(
    'inv', (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM public.zatca_inv_no_seq),
    'cn',  (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM public.zatca_cn_no_seq),
    'dn',  (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM public.zatca_dn_no_seq))
$$;
GRANT EXECUTE ON FUNCTION public.invoice_next_numbers() TO authenticated;

-- Numbering now follows the settings (future documents only); also enforces "allow partial credit".
CREATE OR REPLACE FUNCTION public.zatca_invoice_before_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.zatca_invoices; credited bigint; st public.invoice_settings; yr text; n bigint;
BEGIN
  SELECT * INTO st FROM public.invoice_settings WHERE id = 1;
  yr := CASE WHEN coalesce(st.year_in_number,false) THEN to_char(now() AT TIME ZONE 'Asia/Riyadh','YYYY') || '-' ELSE '' END;
  NEW.icv := nextval('public.zatca_icv_seq');
  NEW.uuid := gen_random_uuid();
  NEW.invoice_hash := NULL; NEW.signed_xml := NULL; NEW.previous_hash := NULL;
  NEW.zatca_status := 'ready_for_validation'; NEW.zatca_response := NULL; NEW.submitted_at := NULL;
  IF NEW.doc_type = 'invoice' THEN
    NEW.original_invoice_id := NULL;
    n := nextval('public.zatca_inv_no_seq');
    NEW.invoice_number := coalesce(st.inv_prefix,'INV-') || yr || lpad(n::text, coalesce(st.number_digits,6), '0');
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
      IF NOT coalesce(st.allow_partial_credit, true) AND credited + (NEW.totals->>'total')::bigint <> (o.totals->>'total')::bigint THEN
        RAISE EXCEPTION 'Partial credit notes are turned off in Invoice Settings. Credit the full remaining amount.';
      END IF;
      n := nextval('public.zatca_cn_no_seq');
      NEW.invoice_number := coalesce(st.cn_prefix,'CN-') || yr || lpad(n::text, coalesce(st.number_digits,6), '0');
    ELSE
      n := nextval('public.zatca_dn_no_seq');
      NEW.invoice_number := coalesce(st.dn_prefix,'DN-') || yr || lpad(n::text, coalesce(st.number_digits,6), '0');
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Display snapshot is immutable too.
CREATE OR REPLACE FUNCTION public.zatca_invoice_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Issued invoices cannot be deleted. Issue a credit note instead.'; END IF;
  IF NEW.uuid <> OLD.uuid OR NEW.icv <> OLD.icv OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number
     OR NEW.invoice_type <> OLD.invoice_type OR NEW.doc_type <> OLD.doc_type
     OR NEW.issued_at <> OLD.issued_at OR NEW.seller <> OLD.seller OR NEW.buyer <> OLD.buyer
     OR NEW.lines <> OLD.lines OR NEW.totals <> OLD.totals OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
     OR NEW.original_invoice_id IS DISTINCT FROM OLD.original_invoice_id
     OR NEW.note_reason IS DISTINCT FROM OLD.note_reason OR NEW.display IS DISTINCT FROM OLD.display THEN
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
