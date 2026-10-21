CREATE TABLE public.pt_daily_ledgers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  business_date date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','locked')),
  locked_by uuid,
  locked_at timestamptz,
  reopened_by uuid,
  reopened_at timestamptz,
  reopen_reason text,
  lock_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, business_date)
);

CREATE TABLE public.pt_ledger_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid NOT NULL REFERENCES public.pt_daily_ledgers(id),
  version int NOT NULL,
  shop_id uuid NOT NULL,
  business_date date NOT NULL,
  final_balance_halalas bigint NOT NULL,
  totals jsonb NOT NULL,
  verification_snapshot jsonb NOT NULL,
  note text,
  closed_by uuid NOT NULL,
  closed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ledger_id, version)
);

ALTER TABLE public.pt_entries ADD COLUMN ledger_id uuid REFERENCES public.pt_daily_ledgers(id);
ALTER TABLE public.pt_entries ADD COLUMN void_reason text;

-- Backfill: one ledger per existing shop+date, entries linked to it.
INSERT INTO public.pt_daily_ledgers (shop_id, business_date)
SELECT DISTINCT shop_id, entry_date FROM public.pt_entries
ON CONFLICT (shop_id, business_date) DO NOTHING;
UPDATE public.pt_entries e SET ledger_id = l.id
FROM public.pt_daily_ledgers l
WHERE l.shop_id = e.shop_id AND l.business_date = e.entry_date AND e.ledger_id IS NULL;

GRANT SELECT ON public.pt_daily_ledgers TO authenticated;
GRANT SELECT ON public.pt_ledger_closings TO authenticated;
GRANT ALL ON public.pt_daily_ledgers, public.pt_ledger_closings TO service_role;

ALTER TABLE public.pt_daily_ledgers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pt_ledger_closings ENABLE ROW LEVEL SECURITY;
CREATE POLICY pt_ledgers_admin_sel ON public.pt_daily_ledgers FOR SELECT TO authenticated USING (public.pt_is_admin());
CREATE POLICY pt_closings_admin_sel ON public.pt_ledger_closings FOR SELECT TO authenticated USING (public.pt_is_admin());

-- Get-or-create the ledger for a shop+date.
CREATE OR REPLACE FUNCTION public.pt_get_ledger(_shop uuid, _date date) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  INSERT INTO public.pt_daily_ledgers (shop_id, business_date) VALUES (_shop, _date)
  ON CONFLICT (shop_id, business_date) DO NOTHING RETURNING id INTO _id;
  IF _id IS NULL THEN SELECT id INTO _id FROM public.pt_daily_ledgers WHERE shop_id = _shop AND business_date = _date; END IF;
  RETURN _id;
END $$;

-- Link every entry to its shop+date ledger; refuse writes into a locked day.
CREATE OR REPLACE FUNCTION public.pt_entries_ledger_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _l uuid; _st text;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.ledger_id IS NULL OR NEW.shop_id IS DISTINCT FROM OLD.shop_id OR NEW.entry_date IS DISTINCT FROM OLD.entry_date THEN
    _l := public.pt_get_ledger(NEW.shop_id, NEW.entry_date);
    SELECT status INTO _st FROM public.pt_daily_ledgers WHERE id = _l;
    IF _st = 'locked' THEN RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.'; END IF;
    NEW.ledger_id := _l;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pt_entries_ledger_trg BEFORE INSERT OR UPDATE ON public.pt_entries
FOR EACH ROW EXECUTE FUNCTION public.pt_entries_ledger_link();

-- No changes or deletes on a locked day (mirrors pm_ledger_lock_guard).
CREATE OR REPLACE FUNCTION public.pt_entries_lock_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _l uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.ledger_id ELSE NEW.ledger_id END;
BEGIN
  IF _l IS NOT NULL AND EXISTS (SELECT 1 FROM public.pt_daily_ledgers WHERE id = _l AND status = 'locked') THEN
    RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER pt_entries_lock_trg BEFORE UPDATE OR DELETE ON public.pt_entries
FOR EACH ROW EXECUTE FUNCTION public.pt_entries_lock_guard();

-- Authoritative shop+day balance for this module (integer halalas; rejected/deleted excluded).
CREATE OR REPLACE FUNCTION public.pt_balance(_shop uuid, _date date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; l record;
BEGIN
  SELECT
    COALESCE(sum(CASE WHEN entry_type = 'cash_in' AND status <> 'rejected' THEN gross_halalas END), 0) AS received,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' AND payment_type = 'cash' THEN gross_halalas END), 0) AS cash_purchases,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' AND payment_type = 'bank' THEN gross_halalas END), 0) AS bank_purchases,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' AND payment_type = 'due' THEN gross_halalas END), 0) AS due_purchases,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' THEN gross_halalas END), 0) AS purchases,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' THEN vat_halalas END), 0) AS vat,
    count(*) FILTER (WHERE entry_type = 'purchase' AND status = 'pending') AS pending,
    count(*) FILTER (WHERE entry_type = 'purchase' AND status = 'verified') AS verified,
    count(*) FILTER (WHERE entry_type = 'purchase' AND status = 'rejected') AS rejected
  INTO r FROM public.pt_entries
  WHERE shop_id = _shop AND entry_date = _date AND NOT is_deleted;
  SELECT id, status, lock_count INTO l FROM public.pt_daily_ledgers WHERE shop_id = _shop AND business_date = _date;
  RETURN jsonb_build_object(
    'received', r.received,
    'cash_purchases', r.cash_purchases,
    'bank_purchases', r.bank_purchases,
    'due_purchases', r.due_purchases,
    'purchases', r.purchases,
    'vat', r.vat,
    'pending', r.pending,
    'verified', r.verified,
    'rejected', r.rejected,
    'cash_remaining', r.received - r.cash_purchases,
    'ledger_id', l.id,
    'ledger_status', l.status,
    'lock_count', COALESCE(l.lock_count, 0),
    'closings', CASE WHEN l.id IS NULL THEN 0 ELSE (SELECT count(*) FROM public.pt_ledger_closings c WHERE c.ledger_id = l.id) END
  );
END $$;

-- Close & Lock: preserves nonzero remaining cash in the snapshot; never carries it forward.
CREATE OR REPLACE FUNCTION public.pt_close_day(_ledger uuid, _note text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); l public.pt_daily_ledgers; b jsonb; _v int; _pend int; _rej int;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied: Close & Lock'; END IF;
  SELECT * INTO l FROM public.pt_daily_ledgers WHERE id = _ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF l.status = 'locked' THEN RAISE EXCEPTION 'This day is already locked.'; END IF;
  b := public.pt_balance(l.shop_id, l.business_date);
  _pend := (b->>'pending')::int; _rej := (b->>'rejected')::int;
  IF _rej > 0 THEN RAISE EXCEPTION 'Cannot close: % rejected entries must be corrected first.', _rej; END IF;
  IF _pend > 0 THEN RAISE EXCEPTION 'Cannot close: % purchase entries are not verified.', _pend; END IF;
  _v := l.lock_count + 1;
  INSERT INTO public.pt_ledger_closings (ledger_id, version, shop_id, business_date, final_balance_halalas, totals, verification_snapshot, note, closed_by)
  VALUES (_ledger, _v, l.shop_id, l.business_date, (b->>'cash_remaining')::bigint, b,
          jsonb_build_object('pending', _pend, 'verified', (b->>'verified')::int, 'rejected', _rej),
          nullif(trim(_note), ''), _uid);
  UPDATE public.pt_daily_ledgers SET status = 'locked', locked_by = _uid, locked_at = now(), lock_count = _v WHERE id = _ledger;
  INSERT INTO public.pt_audit (entry_id, action, old_data, new_data)
  VALUES (NULL, CASE WHEN _v > 1 THEN 'reclose_lock' ELSE 'close_lock' END,
          jsonb_build_object('ledger', _ledger, 'status', 'open'),
          jsonb_build_object('ledger', _ledger, 'status', 'locked', 'version', _v) || b);
END $$;
COMMENT ON FUNCTION public.pt_close_day(uuid, text) IS 'Closing preserves actual remaining cash as historical information, never carries it forward or creates settlement entries.';

-- Admin reopen: required reason, closing history kept.
CREATE OR REPLACE FUNCTION public.pt_reopen_day(_ledger uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); l public.pt_daily_ledgers;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied: Reopen'; END IF;
  IF nullif(trim(_reason), '') IS NULL THEN RAISE EXCEPTION 'A reason is required to reopen a closed day.'; END IF;
  SELECT * INTO l FROM public.pt_daily_ledgers WHERE id = _ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF l.status <> 'locked' THEN RAISE EXCEPTION 'This day is not locked.'; END IF;
  UPDATE public.pt_daily_ledgers SET status = 'open', reopened_by = _uid, reopened_at = now(), reopen_reason = trim(_reason) WHERE id = _ledger;
  INSERT INTO public.pt_audit (entry_id, action, old_data, new_data)
  VALUES (NULL, 'reopen',
          jsonb_build_object('ledger', _ledger, 'status', 'locked'),
          jsonb_build_object('ledger', _ledger, 'status', 'open', 'reason', trim(_reason)));
END $$;