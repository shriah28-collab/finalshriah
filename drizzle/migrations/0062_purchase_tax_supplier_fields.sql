-- Purchase Tax Management — supplier master fields on purchaser_companies (additive) + supplier tax documents table.

ALTER TABLE public.purchaser_companies
  ADD COLUMN IF NOT EXISTS legal_name text CHECK (legal_name IS NULL OR length(btrim(legal_name)) BETWEEN 1 AND 300),
  ADD COLUMN IF NOT EXISTS arabic_name text CHECK (arabic_name IS NULL OR length(btrim(arabic_name)) BETWEEN 1 AND 300),
  ADD COLUMN IF NOT EXISTS supplier_type text CHECK (supplier_type IS NULL OR supplier_type IN ('saudi_company','saudi_individual','foreign_supplier','government_entity','other')),
  ADD COLUMN IF NOT EXISTS vat_status text CHECK (vat_status IS NULL OR vat_status IN ('registered','not_registered','unknown','pending_verification')),
  ADD COLUMN IF NOT EXISTS cr_number text CHECK (cr_number IS NULL OR length(btrim(cr_number)) BETWEEN 1 AND 40),
  ADD COLUMN IF NOT EXISTS country text CHECK (country IS NULL OR length(btrim(country)) BETWEEN 1 AND 80),
  ADD COLUMN IF NOT EXISTS building_number text CHECK (building_number IS NULL OR length(btrim(building_number)) <= 40),
  ADD COLUMN IF NOT EXISTS street_name text CHECK (street_name IS NULL OR length(btrim(street_name)) <= 160),
  ADD COLUMN IF NOT EXISTS district text CHECK (district IS NULL OR length(btrim(district)) <= 120),
  ADD COLUMN IF NOT EXISTS city text CHECK (city IS NULL OR length(btrim(city)) <= 120),
  ADD COLUMN IF NOT EXISTS postal_code text CHECK (postal_code IS NULL OR length(btrim(postal_code)) <= 20),
  ADD COLUMN IF NOT EXISTS additional_number text CHECK (additional_number IS NULL OR length(btrim(additional_number)) <= 40),
  ADD COLUMN IF NOT EXISTS full_address text CHECK (full_address IS NULL OR length(btrim(full_address)) <= 500),
  ADD COLUMN IF NOT EXISTS contact_person text CHECK (contact_person IS NULL OR length(btrim(contact_person)) <= 160),
  ADD COLUMN IF NOT EXISTS mobile_number text CHECK (mobile_number IS NULL OR length(btrim(mobile_number)) <= 40),
  ADD COLUMN IF NOT EXISTS whatsapp_number text CHECK (whatsapp_number IS NULL OR length(btrim(whatsapp_number)) <= 40),
  ADD COLUMN IF NOT EXISTS email text CHECK (email IS NULL OR length(btrim(email)) <= 200),
  ADD COLUMN IF NOT EXISTS website text CHECK (website IS NULL OR length(btrim(website)) <= 300),
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'not_checked' CHECK (verification_status IN ('not_checked','format_validated','verification_pending','manually_verified','verification_failed')),
  ADD COLUMN IF NOT EXISTS verified_by uuid,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_notes text CHECK (verification_notes IS NULL OR length(btrim(verification_notes)) <= 1000);

CREATE INDEX IF NOT EXISTS purchaser_companies_vat_idx ON public.purchaser_companies (vat_number) WHERE vat_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS purchaser_companies_cr_idx ON public.purchaser_companies (cr_number) WHERE cr_number IS NOT NULL;

CREATE TABLE public.pt_company_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.purchaser_companies(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('vat_certificate','cr_certificate','supporting')),
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size integer,
  mime_type text,
  uploaded_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pt_company_documents TO authenticated;
GRANT ALL ON public.pt_company_documents TO service_role;
ALTER TABLE public.pt_company_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY pt_company_documents_admin_all ON public.pt_company_documents FOR ALL TO authenticated
  USING (public.pt_is_admin()) WITH CHECK (public.pt_is_admin());

-- Document bucket policies (bucket itself is created via the storage tool).
CREATE POLICY pt_company_docs_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'pt-company-documents' AND public.pt_is_admin());
CREATE POLICY pt_company_docs_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'pt-company-documents' AND public.pt_is_admin());
CREATE POLICY pt_company_docs_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'pt-company-documents' AND public.pt_is_admin());