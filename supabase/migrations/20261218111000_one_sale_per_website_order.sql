-- One website order can become only ONE live sale. A second tap, a retry or an offline replay used to
-- create another sale (and take stock out twice). Existing duplicates are NOT touched (owner decides).
CREATE OR REPLACE FUNCTION public.block_duplicate_order_sale()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE other integer;
BEGIN
  IF NEW.order_id IS NULL OR coalesce(NEW.is_deleted,false) OR NEW.status = 'cancelled' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('order_sale:' || NEW.order_id::text));
  SELECT invoice_number INTO other FROM public.shop_sales
   WHERE order_id = NEW.order_id AND coalesce(is_deleted,false) = false AND status IS DISTINCT FROM 'cancelled' AND id IS DISTINCT FROM NEW.id LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'This website order already has a sale (invoice #%). It cannot be sold twice.', other USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS a0_one_sale_per_order ON public.shop_sales;
CREATE TRIGGER a0_one_sale_per_order BEFORE INSERT ON public.shop_sales FOR EACH ROW EXECUTE FUNCTION public.block_duplicate_order_sale();
