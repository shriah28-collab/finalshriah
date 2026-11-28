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
