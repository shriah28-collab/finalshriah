ALTER POLICY "shop_products auth read" ON public.shop_products USING (public.can_view_cost());
ALTER POLICY cf_closing_proofs_select ON public.cf_closing_proofs USING (false);
COMMENT ON POLICY cf_closing_proofs_select ON public.cf_closing_proofs IS 'Retired Finance Workflow remains quarantined; retained historical proofs cannot be read through application roles.';