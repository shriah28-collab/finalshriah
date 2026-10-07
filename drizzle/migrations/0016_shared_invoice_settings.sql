ALTER TABLE public.invoice_settings
  ADD COLUMN IF NOT EXISTS default_format text NOT NULL DEFAULT 'am80',
  ADD COLUMN IF NOT EXISTS show_footer boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS footer_text text,
  ADD COLUMN IF NOT EXISTS footer_show_phone boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS footer_show_email boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS footer_show_website boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS footer_show_bank boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS footer_show_terms boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS footer_show_instructions boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS footer_show_signature boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS footer_show_stamp boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_old_balance boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_total_outstanding boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS old_balance_label text NOT NULL DEFAULT 'Previous Balance',
  ADD COLUMN IF NOT EXISTS outstanding_label text NOT NULL DEFAULT 'Total Outstanding',
  ADD COLUMN IF NOT EXISTS a4_columns jsonb NOT NULL DEFAULT '[{"key":"no","on":true},{"key":"name","on":true},{"key":"sku","on":false},{"key":"description","on":false},{"key":"qty","on":true},{"key":"unit","on":false},{"key":"unit_price","on":true},{"key":"discount","on":false},{"key":"taxable","on":true},{"key":"vat_pct","on":true},{"key":"vat","on":true},{"key":"total","on":true}]'::jsonb,
  ADD COLUMN IF NOT EXISTS am80_fields jsonb NOT NULL DEFAULT '[{"key":"name","on":true},{"key":"sku","on":false},{"key":"qty","on":true},{"key":"unit_price","on":true},{"key":"vat","on":false},{"key":"total","on":true}]'::jsonb;

-- Backfill shared footer values from the old A4-only design JSON.
UPDATE public.invoice_settings SET
  footer_text = COALESCE(footer_text, NULLIF(a4->>'footer_text','')),
  footer_show_phone = COALESCE((a4->>'show_phone')::boolean, footer_show_phone),
  footer_show_email = COALESCE((a4->>'show_email')::boolean, footer_show_email),
  footer_show_website = COALESCE((a4->>'show_website')::boolean, footer_show_website),
  footer_show_bank = COALESCE((a4->>'show_bank')::boolean, footer_show_bank),
  footer_show_terms = COALESCE((a4->>'show_terms')::boolean, footer_show_terms),
  footer_show_instructions = COALESCE((a4->>'show_instructions')::boolean, footer_show_instructions),
  footer_show_signature = COALESCE((a4->>'show_signature')::boolean, footer_show_signature),
  footer_show_stamp = COALESCE((a4->>'show_stamp')::boolean, footer_show_stamp)
WHERE id = 1;

ALTER TABLE public.invoice_settings ADD CONSTRAINT invoice_settings_shared_chk CHECK (
  default_format IN ('a4','am80')
  AND char_length(btrim(old_balance_label)) BETWEEN 1 AND 40
  AND char_length(btrim(outstanding_label)) BETWEEN 1 AND 40
  AND (footer_text IS NULL OR char_length(footer_text) <= 1000)
  AND jsonb_typeof(a4_columns) = 'array' AND jsonb_typeof(am80_fields) = 'array'
);

-- Who may change invoice settings: admins, or users granted "Manage Invoice Settings" in Team & Access.
CREATE OR REPLACE FUNCTION public.can_manage_invoice_settings(_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_uid,'admin'::app_role) OR public.has_role(_uid,'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.user_page_access WHERE user_id = _uid AND page_key = 'invoice-settings')
$$;
GRANT EXECUTE ON FUNCTION public.can_manage_invoice_settings(uuid) TO authenticated;

DROP POLICY IF EXISTS "is admin write" ON public.invoice_settings;
CREATE POLICY "is manage write" ON public.invoice_settings FOR UPDATE TO authenticated
  USING (public.can_manage_invoice_settings(auth.uid())) WITH CHECK (public.can_manage_invoice_settings(auth.uid()));
DROP POLICY IF EXISTS "zsp admin write" ON public.zatca_seller_profile;
CREATE POLICY "zsp manage write" ON public.zatca_seller_profile FOR UPDATE TO authenticated
  USING (public.can_manage_invoice_settings(auth.uid())) WITH CHECK (public.can_manage_invoice_settings(auth.uid()));

-- Audit: record a readable summary of what kind of setting changed (no secrets live in these tables).
CREATE OR REPLACE FUNCTION public.invoice_settings_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o jsonb := to_jsonb(OLD) - 'updated_at' - 'updated_by'; n jsonb := to_jsonb(NEW) - 'updated_at' - 'updated_by'; k text; s text[] := '{}'; lbl text;
BEGIN
  IF o = n THEN RETURN NEW; END IF;
  FOR k IN SELECT key FROM jsonb_each(n) LOOP
    IF o->k IS DISTINCT FROM n->k THEN
      lbl := CASE
        WHEN TG_TABLE_NAME = 'zatca_seller_profile' THEN 'Business Information Updated'
        WHEN k = 'default_format' THEN 'Default Invoice Changed: ' || CASE o->>k WHEN 'a4' THEN 'A4' ELSE '88mm by AM' END || ' → ' || CASE n->>k WHEN 'a4' THEN 'A4' ELSE '88mm by AM' END
        WHEN k = 'show_old_balance' THEN 'Old Balance Display ' || CASE WHEN (n->>k)::boolean THEN 'Enabled' ELSE 'Disabled' END
        WHEN k IN ('show_total_outstanding','old_balance_label','outstanding_label') THEN 'Customer Balance Settings Updated'
        WHEN k = 'a4_columns' THEN 'A4 Column Settings Updated'
        WHEN k = 'am80_fields' THEN '88mm by AM Field Settings Updated'
        WHEN k LIKE 'footer%' OR k = 'show_footer' THEN 'Footer Updated'
        WHEN k IN ('inv_prefix','cn_prefix','dn_prefix','number_digits','year_in_number') THEN 'Invoice Numbering Updated'
        WHEN k IN ('payment_terms_days','payment_instructions','bank_name','bank_account_name','iban','default_note','default_terms') THEN 'Payments & Terms Updated'
        WHEN k = 'a4' THEN 'A4 Design Updated'
        WHEN TG_TABLE_NAME = 'zatca_egs' THEN 'ZATCA Connection Changed'
        ELSE 'Invoice Settings Updated' END;
      IF NOT lbl = ANY(s) THEN s := s || lbl; END IF;
    END IF;
  END LOOP;
  INSERT INTO public.zatca_events(invoice_id, event, status, detail, created_by)
  VALUES (NULL, 'settings_changed', TG_TABLE_NAME, jsonb_build_object('summary', to_jsonb(s), 'old', o, 'new', n), auth.uid());
  RETURN NEW;
END $$;