-- Central Shop Management V2: extend the existing shops table (single source of truth) with full profile fields.
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS shop_code text,
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS vat_number text,
  ADD COLUMN IF NOT EXISTS cr_number text,
  ADD COLUMN IF NOT EXISTS license_number text,
  ADD COLUMN IF NOT EXISTS legal_name text,
  ADD COLUMN IF NOT EXISTS mobile text,
  ADD COLUMN IF NOT EXISTS alt_mobile text,
  ADD COLUMN IF NOT EXISTS whatsapp text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS country text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS region text,
  ADD COLUMN IF NOT EXISTS district text,
  ADD COLUMN IF NOT EXISTS postal_code text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.shops ADD CONSTRAINT shops_status_check CHECK (status IN ('active','inactive','archived'));

-- Auto-generated unique shop codes
CREATE SEQUENCE IF NOT EXISTS public.shop_code_seq START 1;
GRANT USAGE ON SEQUENCE public.shop_code_seq TO authenticated;
UPDATE public.shops SET shop_code = 'SH-' || lpad(nextval('public.shop_code_seq')::text, 4, '0') WHERE shop_code IS NULL;
ALTER TABLE public.shops ALTER COLUMN shop_code SET DEFAULT 'SH-' || lpad(nextval('public.shop_code_seq')::text, 4, '0');
ALTER TABLE public.shops ALTER COLUMN shop_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS shops_shop_code_key ON public.shops (shop_code);

-- Helpful lookup indexes for duplicate detection
CREATE INDEX IF NOT EXISTS shops_vat_number_idx ON public.shops (vat_number) WHERE vat_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS shops_cr_number_idx ON public.shops (cr_number) WHERE cr_number IS NOT NULL;

-- updated_at maintenance
CREATE OR REPLACE FUNCTION public.shops_touch_updated()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS shops_touch ON public.shops;
CREATE TRIGGER shops_touch BEFORE UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION public.shops_touch_updated();