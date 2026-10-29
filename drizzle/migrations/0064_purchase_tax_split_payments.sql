ALTER TABLE public.pt_entries ADD COLUMN cash_paid_halalas bigint, ADD COLUMN bank_paid_halalas bigint, ADD COLUMN original_due_halalas bigint, ADD COLUMN outstanding_due_halalas bigint, ADD COLUMN payment_status text, ADD COLUMN bank_payment_method text, ADD COLUMN bank_account text, ADD COLUMN bank_reference text;
COMMENT ON COLUMN public.pt_entries.cash_paid_halalas IS 'Explicit split cash funded from PT shop/date cash. NULL uses legacy payment mapping; historical rows are not backfilled.';
COMMENT ON COLUMN public.pt_entries.bank_paid_halalas IS 'PT bank-paid tender accounting only; no duplicate posting to unrelated banking modules.';
COMMENT ON COLUMN public.pt_entries.outstanding_due_halalas IS 'Supplier invoice payable, not VAT payable. No settlement workflow is introduced.';
CREATE OR REPLACE FUNCTION public.pt_payment_cash(e public.pt_entries) RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT COALESCE(e.cash_paid_halalas, CASE e.payment_type WHEN 'cash' THEN e.gross_halalas WHEN 'partial' THEN COALESCE(e.paid_halalas,0) ELSE 0 END) $$;
CREATE OR REPLACE FUNCTION public.pt_payment_bank(e public.pt_entries) RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT COALESCE(e.bank_paid_halalas, CASE e.payment_type WHEN 'bank' THEN e.gross_halalas ELSE 0 END) $$;
CREATE OR REPLACE FUNCTION public.pt_entries_partial() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE c bigint; b bigint; d bigint;
BEGIN
 IF TG_OP='UPDATE' AND OLD.status='verified' AND (NEW.payment_type,NEW.paid_halalas,NEW.cash_paid_halalas,NEW.bank_paid_halalas,NEW.original_due_halalas,NEW.outstanding_due_halalas,NEW.payment_status,NEW.bank_payment_method,NEW.bank_account,NEW.bank_reference) IS DISTINCT FROM (OLD.payment_type,OLD.paid_halalas,OLD.cash_paid_halalas,OLD.bank_paid_halalas,OLD.original_due_halalas,OLD.outstanding_due_halalas,OLD.payment_status,OLD.bank_payment_method,OLD.bank_account,OLD.bank_reference) THEN RAISE EXCEPTION 'Verified purchase payments cannot be edited'; END IF;
 IF NEW.entry_type='purchase' AND (NEW.cash_paid_halalas IS NOT NULL OR NEW.bank_paid_halalas IS NOT NULL) THEN
  IF NEW.cash_paid_halalas IS NULL OR NEW.bank_paid_halalas IS NULL THEN RAISE EXCEPTION 'Both Cash Paid and Bank Paid are required'; END IF;
  c:=NEW.cash_paid_halalas; b:=NEW.bank_paid_halalas;
  IF c<0 OR b<0 THEN RAISE EXCEPTION 'Cash Paid and Bank Paid cannot be negative'; END IF;
  IF c::numeric+b::numeric>NEW.gross_halalas THEN RAISE EXCEPTION 'Total Paid cannot exceed Purchase After Tax'; END IF;
  d:=NEW.gross_halalas-c-b;
  NEW.original_due_halalas:=d; NEW.outstanding_due_halalas:=d;
  NEW.payment_status:=CASE WHEN d=0 THEN 'fully_paid' WHEN c+b=0 THEN 'fully_due' ELSE 'partially_paid' END;
  NEW.payment_type:=CASE WHEN c=NEW.gross_halalas THEN 'cash' WHEN b=NEW.gross_halalas THEN 'bank' WHEN c+b=0 THEN 'due' ELSE 'partial' END;
  NEW.paid_halalas:=CASE WHEN NEW.payment_type='partial' THEN c+b ELSE NULL END;
 ELSIF NEW.entry_type='purchase' AND NEW.payment_type='partial' THEN
  IF NEW.paid_halalas IS NULL OR NEW.paid_halalas<0 THEN RAISE EXCEPTION 'Paid amount cannot be negative'; END IF;
  IF NEW.paid_halalas>NEW.gross_halalas THEN RAISE EXCEPTION 'Paid amount cannot exceed Purchase After Tax'; END IF;
 ELSE NEW.paid_halalas:=NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.pt_entries_cash_check() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE bal bigint;
BEGIN
 -- Serialize cash mutations against the existing shop/day ledger, including receipts and edits.
 PERFORM 1 FROM public.pt_daily_ledgers WHERE id IN (NEW.ledger_id, CASE WHEN TG_OP='UPDATE' THEN OLD.ledger_id ELSE NULL END) ORDER BY id FOR UPDATE;
 SELECT COALESCE(sum(CASE WHEN e.entry_type='cash_in' THEN e.gross_halalas ELSE -public.pt_payment_cash(e) END),0) INTO bal FROM public.pt_entries e WHERE e.shop_id=NEW.shop_id AND e.entry_date=NEW.entry_date AND NOT e.is_deleted AND e.status<>'rejected';
 IF bal<0 THEN RAISE EXCEPTION 'Not enough cash for this shop and date in Purchase Tax Management'; END IF;
 IF TG_OP='UPDATE' AND (OLD.shop_id,OLD.entry_date) IS DISTINCT FROM (NEW.shop_id,NEW.entry_date) THEN
 SELECT COALESCE(sum(CASE WHEN e.entry_type='cash_in' THEN e.gross_halalas ELSE -public.pt_payment_cash(e) END),0) INTO bal FROM public.pt_entries e WHERE e.shop_id=OLD.shop_id AND e.entry_date=OLD.entry_date AND NOT e.is_deleted AND e.status<>'rejected';
 IF bal<0 THEN RAISE EXCEPTION 'Not enough cash for the original shop and date in Purchase Tax Management'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION public.pt_balance(_shop uuid,_date date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; l record;
BEGIN
 SELECT
 COALESCE(sum(gross_halalas) FILTER(WHERE entry_type='cash_in' AND status<>'rejected'),0) received,
 COALESCE(sum(public.pt_payment_cash(e)) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) cash_purchases,
 COALESCE(sum(public.pt_payment_bank(e)) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) bank_purchases,
 COALESCE(sum(COALESCE(outstanding_due_halalas,gross_halalas-public.pt_payment_cash(e)-public.pt_payment_bank(e))) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) due_purchases,
 COALESCE(sum(gross_halalas) FILTER(WHERE entry_type='purchase' AND status<>'rejected' AND payment_type='partial'),0) partial_purchases,
 COALESCE(sum(public.pt_payment_cash(e)+public.pt_payment_bank(e)) FILTER(WHERE entry_type='purchase' AND status<>'rejected' AND payment_type='partial'),0) partial_paid,
 COALESCE(sum(gross_halalas) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) purchases,
 COALESCE(sum(vat_halalas) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) vat,
 count(*) FILTER(WHERE entry_type='purchase' AND status='pending') pending,
 count(*) FILTER(WHERE entry_type='purchase' AND status='verified') verified,
 count(*) FILTER(WHERE entry_type='purchase' AND status='rejected') rejected
 INTO r FROM public.pt_entries e WHERE shop_id=_shop AND entry_date=_date AND NOT is_deleted;
 SELECT id,status,lock_count INTO l FROM public.pt_daily_ledgers WHERE shop_id=_shop AND business_date=_date;
 RETURN to_jsonb(r)||jsonb_build_object('partial_due',r.partial_purchases-r.partial_paid,'cash_remaining',r.received-r.cash_purchases,'ledger_id',l.id,'ledger_status',l.status,'lock_count',COALESCE(l.lock_count,0),'closings',CASE WHEN l.id IS NULL THEN 0 ELSE (SELECT count(*) FROM public.pt_ledger_closings c WHERE c.ledger_id=l.id) END);
END $$;