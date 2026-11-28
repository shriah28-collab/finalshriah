-- (Applied live as pt_cash_in_rule.) Entry Rules: modules.purchase_tax.can_cash_in = false blocks new "Cash Received" entries for non-admins.
CREATE OR REPLACE FUNCTION public.er_pt_cashin_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid();
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN NEW; END IF;
  IF NEW.entry_type = 'cash_in'
     AND COALESCE((public.er_rules(_u)->'modules'->'purchase_tax'->>'can_cash_in')::boolean, true) = false THEN
    RAISE EXCEPTION 'ER_BLOCKED: Cash Received entries are not allowed for you' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_er_pt_cashin ON public.pt_entries;
CREATE TRIGGER trg_er_pt_cashin BEFORE INSERT ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.er_pt_cashin_trg();

-- (Applied live as pt_cash_check_skip_when_cash_in_off.) pt_entries_cash_check() now returns early for a non-admin whose
-- modules.purchase_tax.can_cash_in = false, so such users do not need cash in hand before a cash purchase.
-- See the function body in the database: first statement is the early RETURN NULL; the rest is unchanged.

-- (Applied live as pt_skip_verify_rule.) modules.purchase_tax.needs_verify = false: the user's own new entries are saved as 'verified'
-- (trg_er_pt_autoverify) and the "verified entries cannot be edited / deleted" guards in pt_entries_compute / pt_entries_partial /
-- pt_entries_lock_guard do not apply to that user's own entries (er_pt_skip_verify). Function bodies live in the database.
