-- Two foreign keys had no index (Supabase performance advisor). Indexes only; no data changes.
CREATE INDEX IF NOT EXISTS idx_pc_import_drafts_company_id ON public.price_compare_import_drafts (company_id);
CREATE INDEX IF NOT EXISTS idx_pc_name_aliases_product_id ON public.price_compare_name_aliases (product_id);
