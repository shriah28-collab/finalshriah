-- Extended bilingual shop profile fields for the Add/Edit Shop form.
-- All columns are nullable and additive: existing shops, IDs and relationships stay intact.
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS name_en text,
  ADD COLUMN IF NOT EXISTS name_ar text,
  ADD COLUMN IF NOT EXISTS legal_name_ar text,
  ADD COLUMN IF NOT EXISTS unified_number text,
  ADD COLUMN IF NOT EXISTS reg_identifier text,
  ADD COLUMN IF NOT EXISTS reg_expiry date,
  ADD COLUMN IF NOT EXISTS landline text,
  ADD COLUMN IF NOT EXISTS website text,
  ADD COLUMN IF NOT EXISTS street_en text,
  ADD COLUMN IF NOT EXISTS street_ar text,
  ADD COLUMN IF NOT EXISTS building_number text,
  ADD COLUMN IF NOT EXISTS additional_number text,
  ADD COLUMN IF NOT EXISTS short_address text,
  ADD COLUMN IF NOT EXISTS address_ar text,
  ADD COLUMN IF NOT EXISTS invoice_name_en text,
  ADD COLUMN IF NOT EXISTS invoice_name_ar text,
  ADD COLUMN IF NOT EXISTS invoice_contact text,
  ADD COLUMN IF NOT EXISTS invoice_address_en text,
  ADD COLUMN IF NOT EXISTS invoice_address_ar text,
  ADD COLUMN IF NOT EXISTS invoice_notes text,
  ADD COLUMN IF NOT EXISTS internal_notes text;

COMMENT ON COLUMN public.shops.name_en IS 'Optional English shop name; stored separately from the Arabic name.';
COMMENT ON COLUMN public.shops.name_ar IS 'Optional Arabic shop name (RTL); never auto-overwritten from the English name.';
COMMENT ON COLUMN public.shops.invoice_name_en IS 'Optional invoice display override; falls back to shop identity when empty.';
COMMENT ON COLUMN public.shops.internal_notes IS 'Internal-only notes; never shown on invoices or customer-facing screens.';