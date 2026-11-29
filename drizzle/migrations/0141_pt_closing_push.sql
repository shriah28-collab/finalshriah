-- Push notification when a Purchase Tax day is closed & locked (uses the existing "Daily Closing" push module/settings).
CREATE OR REPLACE FUNCTION public.pt_closing_push() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE who text; shop text; n int; g numeric;
BEGIN
  BEGIN
    SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id = NEW.closed_by;
    SELECT s.name INTO shop FROM shops s WHERE s.id = NEW.shop_id;
    SELECT count(*), coalesce(sum(gross_halalas),0)/100.0 INTO n, g FROM pt_entries
      WHERE shop_id = NEW.shop_id AND entry_date = NEW.business_date AND NOT is_deleted AND entry_type = 'purchase' AND status = 'verified';
    PERFORM public.push_enqueue_t('Daily Closing', 'Created',
      'Purchase Tax day closed 🔒 · ' || coalesce(shop,'Shop'),
      to_char(NEW.business_date,'DD Mon') || ' · ' || n || ' purchases · SAR ' || to_char(g,'FM999,999,990.00') || coalesce(' · by ' || who, ''),
      '/purchase-tax', NEW.closed_by);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'PT closing push failed: %', SQLERRM;
  END;
  RETURN NULL;
END $function$;
REVOKE EXECUTE ON FUNCTION public.pt_closing_push() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS pt_ledger_closings_push ON public.pt_ledger_closings;
CREATE TRIGGER pt_ledger_closings_push AFTER INSERT ON public.pt_ledger_closings FOR EACH ROW EXECUTE FUNCTION public.pt_closing_push();
