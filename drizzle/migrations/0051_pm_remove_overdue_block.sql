-- Previous-day unclosed ledgers no longer block current-day entries; closing is handled manually.
-- Kept as a no-op so every existing caller keeps working; locked-day, permission and balance checks are untouched.
CREATE OR REPLACE FUNCTION public.pm_check_overdue(_p uuid, _shop uuid, _ledger uuid, _entity text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  RETURN;
END $$;
COMMENT ON FUNCTION public.pm_check_overdue(uuid,uuid,uuid,text) IS 'DEPRECATED: cross-day overdue block removed; intentionally a no-op.';