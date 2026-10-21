-- Verified entries can neither be edited (existing rule) nor deleted; lock check unchanged.
CREATE OR REPLACE FUNCTION public.pt_entries_lock_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _l uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.ledger_id ELSE NEW.ledger_id END;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'verified' AND NEW.is_deleted AND NOT OLD.is_deleted THEN
    RAISE EXCEPTION 'Verified entries cannot be deleted; record an adjustment instead';
  END IF;
  IF _l IS NOT NULL AND EXISTS (SELECT 1 FROM public.pt_daily_ledgers WHERE id = _l AND status = 'locked') THEN
    RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;