CREATE OR REPLACE FUNCTION public.strip_sale_item_cost()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.items IS NOT NULL AND jsonb_typeof(NEW.items) = 'array' AND NOT public.can_view_cost() THEN
    NEW.items := COALESCE((SELECT jsonb_agg(CASE WHEN jsonb_typeof(e) = 'object' THEN e - 'cost' - 'purchase_price' ELSE e END)
                           FROM jsonb_array_elements(NEW.items) e), '[]'::jsonb);
  END IF;
  RETURN NEW;
END $$;