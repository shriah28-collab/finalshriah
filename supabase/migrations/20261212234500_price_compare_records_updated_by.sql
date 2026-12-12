-- Price Compare: remember who last changed a price entry (pencil name on the product page).
ALTER TABLE public.price_compare_records ADD COLUMN IF NOT EXISTS updated_by uuid;

CREATE OR REPLACE FUNCTION public.pc_records_set_editor()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (NEW.purchase_price, NEW.supplier_name, NEW.market_name, NEW.record_date, NEW.selling_price, NEW.offer_price, NEW.notes, NEW.image_url)
     IS DISTINCT FROM
     (OLD.purchase_price, OLD.supplier_name, OLD.market_name, OLD.record_date, OLD.selling_price, OLD.offer_price, OLD.notes, OLD.image_url)
     AND auth.uid() IS NOT NULL THEN
    NEW.updated_by := auth.uid();
  ELSE
    NEW.updated_by := OLD.updated_by;
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS pc_records_set_editor ON public.price_compare_records;
CREATE TRIGGER pc_records_set_editor BEFORE UPDATE ON public.price_compare_records
  FOR EACH ROW EXECUTE FUNCTION public.pc_records_set_editor();
REVOKE EXECUTE ON FUNCTION public.pc_records_set_editor() FROM PUBLIC, anon, authenticated;
