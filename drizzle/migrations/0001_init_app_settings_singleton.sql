INSERT INTO public.app_settings (id, sales_delivery_permissions)
VALUES (1, '{"allow_price_change":false,"max_discount_pct":0,"allow_negative_stock":false,"allow_credit_sale":false,"allow_customer_create":true,"allow_customer_edit":false,"allow_invoice_edit":false,"allow_invoice_delete":false,"allow_backdated":false,"allow_sales_return":false,"allow_return_without_invoice":false,"allow_free_products":false,"view_purchase_rate":false,"view_other_sales":false,"allow_expense":false,"allow_due_collection":true}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Safe, idempotent initializer any signed-in user may call; never overwrites existing values.
CREATE OR REPLACE FUNCTION public.ensure_app_settings()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.ensure_app_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_app_settings() TO authenticated;

GRANT SELECT, UPDATE ON public.app_settings TO authenticated;
GRANT ALL ON public.app_settings TO service_role;

DROP POLICY IF EXISTS "admin update settings" ON public.app_settings;
CREATE POLICY "admin update settings" ON public.app_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));