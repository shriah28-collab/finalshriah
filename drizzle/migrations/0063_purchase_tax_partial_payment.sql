ALTER TABLE public.pt_entries ADD COLUMN IF NOT EXISTS paid_halalas bigint;
ALTER TABLE public.pt_entries DROP CONSTRAINT IF EXISTS pt_entries_payment_type_check;
ALTER TABLE public.pt_entries ADD CONSTRAINT pt_entries_payment_type_check CHECK (payment_type IN ('cash','bank','due','partial'));

-- Partial: paid portion comes from purchaser cash; remainder is a payable (like Due). Runs after pt_entries_compute_trg (alphabetical).
CREATE OR REPLACE FUNCTION public.pt_entries_partial() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.entry_type = 'purchase' AND NEW.payment_type = 'partial' THEN
    IF NEW.paid_halalas IS NULL OR NEW.paid_halalas < 0 THEN RAISE EXCEPTION 'Paid amount cannot be negative'; END IF;
    IF NEW.paid_halalas > NEW.gross_halalas THEN RAISE EXCEPTION 'Paid amount cannot exceed Purchase After Tax'; END IF;
  ELSE
    NEW.paid_halalas := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS pt_entries_partial_trg ON public.pt_entries;
CREATE TRIGGER pt_entries_partial_trg BEFORE INSERT OR UPDATE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entries_partial();

CREATE OR REPLACE FUNCTION public.pt_entries_cash_check() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE bal bigint;
BEGIN
  IF NEW.entry_type = 'purchase' AND NEW.payment_type IN ('cash','partial') AND NOT NEW.is_deleted AND NEW.status <> 'rejected' THEN
    SELECT COALESCE(sum(CASE WHEN entry_type = 'cash_in' THEN gross_halalas WHEN payment_type = 'cash' THEN -gross_halalas WHEN payment_type = 'partial' THEN -COALESCE(paid_halalas,0) ELSE 0 END), 0)
      INTO bal FROM pt_entries WHERE shop_id = NEW.shop_id AND entry_date = NEW.entry_date AND NOT is_deleted AND status <> 'rejected';
    IF bal < 0 THEN RAISE EXCEPTION 'Not enough cash for this shop and date in Purchase Tax Management'; END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.pt_balance(_shop uuid, _date date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; l record;
BEGIN
  SELECT
    COALESCE(sum(CASE WHEN entry_type = 'cash_in' AND status <> 'rejected' THEN gross_halalas END), 0) AS received,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' AND payment_type = 'cash' THEN gross_halalas END), 0) AS cash_purchases,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' AND payment_type = 'bank' THEN gross_halalas END), 0) AS bank_purchases,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' AND payment_type = 'due' THEN gross_halalas END), 0) AS due_purchases,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' AND payment_type = 'partial' THEN gross_halalas END), 0) AS partial_purchases,
    COALESCE(sum(CASE WHEN entry_type = 'purchase' AND status <> 'rejected' AND payment_type = 'partial' THEN COALESCE(paid_halalas,0) END), 0) AS partial_paid,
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
    'partial_purchases', r.partial_purchases,
    'partial_paid', r.partial_paid,
    'partial_due', r.partial_purchases - r.partial_paid,
    'purchases', r.purchases,
    'vat', r.vat,
    'pending', r.pending,
    'verified', r.verified,
    'rejected', r.rejected,
    'cash_remaining', r.received - r.cash_purchases - r.partial_paid,
    'ledger_id', l.id,
    'ledger_status', l.status,
    'lock_count', COALESCE(l.lock_count, 0),
    'closings', CASE WHEN l.id IS NULL THEN 0 ELSE (SELECT count(*) FROM public.pt_ledger_closings c WHERE c.ledger_id = l.id) END
  );
END $$;