-- Archived shops must never get new entries, whichever screen, offline queue or API call sends them.
-- (The app pickers already hide archived shops; this makes the database enforce it too.)
-- Only INSERT is blocked: history stays readable and editable, and restores (replica mode) skip triggers.
CREATE OR REPLACE FUNCTION public.block_archived_shop_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.shop_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.shops s WHERE s.id = NEW.shop_id AND s.status = 'archived') THEN
    RAISE EXCEPTION 'This shop is archived. New entries are not allowed.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $function$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['shop_entries','pt_entries','cash_handovers','cash_flow_cash_in','cash_flow_purchases','cash_returns','shop_deliveries'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS a0_block_archived_shop ON public.%I', t);
    EXECUTE format('CREATE TRIGGER a0_block_archived_shop BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.block_archived_shop_insert()', t);
  END LOOP;
END $$;
