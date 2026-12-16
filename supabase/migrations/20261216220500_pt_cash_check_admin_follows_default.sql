-- Purchase Tax cash check: when "Cash Received entry" is OFF in the default Entry Rules,
-- admins also need no cash in hand (owner's choice, 16 Dec 2026).
-- Staff keep following their own rules (user rule over default), as before.
CREATE OR REPLACE FUNCTION public.pt_entries_cash_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE bal bigint; _u uuid := auth.uid();
BEGIN
 -- Entry Rules: a user who is not allowed to add "Cash Received" does not need cash in hand first.
 IF _u IS NOT NULL AND NOT public.er_is_admin(_u)
    AND COALESCE((public.er_rules(_u)->'modules'->'purchase_tax'->>'can_cash_in')::boolean, true) = false THEN
   RETURN NULL;
 END IF;
 -- Admins follow the default (everyone) rule for this one switch.
 IF _u IS NOT NULL AND public.er_is_admin(_u)
    AND COALESCE((SELECT (rules->'modules'->'purchase_tax'->>'can_cash_in')::boolean FROM public.entry_rules WHERE user_id IS NULL), true) = false THEN
   RETURN NULL;
 END IF;
 PERFORM 1 FROM public.pt_daily_ledgers WHERE id IN (NEW.ledger_id, CASE WHEN TG_OP='UPDATE' THEN OLD.ledger_id ELSE NULL END) ORDER BY id FOR UPDATE;
 SELECT COALESCE(sum(CASE WHEN e.entry_type='cash_in' THEN e.gross_halalas ELSE -public.pt_payment_cash(e) END),0) INTO bal FROM public.pt_entries e WHERE e.shop_id=NEW.shop_id AND e.entry_date=NEW.entry_date AND NOT e.is_deleted AND e.status<>'rejected';
 IF bal<0 THEN RAISE EXCEPTION 'Not enough cash for this shop and date in Purchase Tax Management'; END IF;
 IF TG_OP='UPDATE' AND (OLD.shop_id,OLD.entry_date) IS DISTINCT FROM (NEW.shop_id,NEW.entry_date) THEN
 SELECT COALESCE(sum(CASE WHEN e.entry_type='cash_in' THEN e.gross_halalas ELSE -public.pt_payment_cash(e) END),0) INTO bal FROM public.pt_entries e WHERE e.shop_id=OLD.shop_id AND e.entry_date=OLD.entry_date AND NOT e.is_deleted AND e.status<>'rejected';
 IF bal<0 THEN RAISE EXCEPTION 'Not enough cash for the original shop and date in Purchase Tax Management'; END IF;
 END IF;
 RETURN NULL;
END $function$;
