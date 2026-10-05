-- Who may see purchase / cost values. Anonymous visitors never; admins/managers and non-Delivery & Sales users always;
-- Delivery & Sales users only with the View Purchase Rate setting.
CREATE OR REPLACE FUNCTION public.can_view_cost()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL
     AND (NOT public.sd_is_restricted(auth.uid()) OR public.sd_can('view_purchase_rate'))
$$;
GRANT EXECUTE ON FUNCTION public.can_view_cost() TO anon, authenticated;

-- Cost-safe product read path used by the app for every product read.
CREATE OR REPLACE VIEW public.shop_products_safe AS
SELECT p.id, p.name, p.name_bn, p.description, p.image_url, p.price, p.stock, p.category_id, p.warehouse_item_id,
       p.is_visible, p.is_featured, p.show_stock, p.sort_order, p.created_at, p.updated_at, p.created_by, p.item_code,
       p.min_stock, p.location, p.search_keywords,
       CASE WHEN public.can_view_cost() THEN p.purchase_price END AS purchase_price,
       p.barcode, p.tax_rate, p.tax_inclusive, p.is_deleted, p.deleted_at, p.deleted_by, p.gallery_image_urls,
       p.name_ar, p.category_ids, p.compare_price
FROM public.shop_products p
WHERE auth.uid() IS NOT NULL OR (p.is_visible = true AND COALESCE(p.is_deleted, false) = false);
GRANT SELECT ON public.shop_products_safe TO anon, authenticated;
GRANT ALL ON public.shop_products_safe TO service_role;

-- Direct table reads: Delivery & Sales users without the permission get nothing (they use the safe view).
DROP POLICY IF EXISTS "auth read" ON public.shop_products;
CREATE POLICY "auth read" ON public.shop_products FOR SELECT TO authenticated USING (public.can_view_cost());

-- Anonymous visitors can never read the purchase price column.
REVOKE SELECT ON public.shop_products FROM anon;
GRANT SELECT (id, name, name_bn, description, image_url, price, stock, category_id, warehouse_item_id, is_visible,
  is_featured, show_stock, sort_order, created_at, updated_at, created_by, item_code, min_stock, location,
  search_keywords, barcode, tax_rate, tax_inclusive, is_deleted, deleted_at, deleted_by, gallery_image_urls,
  name_ar, category_ids, compare_price) ON public.shop_products TO anon;

-- Cost-bearing tables: restricted users without the permission cannot read them at all.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['shop_purchases','inventory_layers','inventory_movements','sale_line_costs','warehouse_items',
    'stock_count_items','stock_transfer_items','website_products','price_compare_records','salesman_personal_products',
    'salesman_personal_sale_lines','salesman_personal_stock_movements','salesman_sale_items','warehouse_ledger']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "cost privacy" ON public.%I', t);
    EXECUTE format('CREATE POLICY "cost privacy" ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_cost())', t);
  END LOOP;
END $$;

-- Sale lines never store cost when written by a user who may not see it.
CREATE OR REPLACE FUNCTION public.strip_sale_item_cost()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.items IS NOT NULL AND jsonb_typeof(NEW.items) = 'array' AND NOT public.can_view_cost() THEN
    NEW.items := COALESCE((SELECT jsonb_agg(CASE WHEN jsonb_typeof(e) = 'object' THEN e - 'cost' - 'purchase_price' ELSE e END)
                           FROM jsonb_array_elements(NEW.items) e), '[]'::jsonb);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS a0_strip_sale_item_cost ON public.shop_sales;
CREATE TRIGGER a0_strip_sale_item_cost BEFORE INSERT OR UPDATE OF items ON public.shop_sales
FOR EACH ROW EXECUTE FUNCTION public.strip_sale_item_cost();