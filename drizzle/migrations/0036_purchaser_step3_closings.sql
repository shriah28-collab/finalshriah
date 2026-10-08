CREATE TABLE public.purchaser_ledger_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid NOT NULL REFERENCES public.purchaser_daily_ledgers(id),
  version int NOT NULL,
  purchaser_user_id uuid NOT NULL,
  owner_type text NOT NULL DEFAULT 'purchaser',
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
GRANT SELECT ON public.purchaser_ledger_closings TO authenticated;
GRANT ALL ON public.purchaser_ledger_closings TO service_role;
ALTER TABLE public.purchaser_ledger_closings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pm closings view" ON public.purchaser_ledger_closings FOR SELECT TO authenticated
  USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));

-- block deletes on locked ledgers too
CREATE OR REPLACE FUNCTION public.pm_ledger_lock_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _l uuid := CASE WHEN TG_OP='DELETE' THEN OLD.ledger_id ELSE NEW.ledger_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers WHERE id=_l AND status='locked') THEN
    RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER pm_lock_guard_transfers_del BEFORE DELETE ON public.purchaser_cash_transfers FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();
CREATE TRIGGER pm_lock_guard_purchases_del BEFORE DELETE ON public.purchaser_purchase_entries FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();
CREATE TRIGGER pm_lock_guard_returns_del BEFORE DELETE ON public.purchaser_cash_returns FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();

CREATE OR REPLACE FUNCTION public.pm_ledger_close_check(_ledger uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'official', (public.pm_ledger_totals(_ledger)->>'official')::bigint,
    'open_transfers', (SELECT count(*) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status IN ('pending','disputed')),
    'open_returns', (SELECT count(*) FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status IN ('pending','disputed')),
    'disputed_returns', (SELECT count(*) FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status='disputed'),
    'disputed_transfers', (SELECT count(*) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status='disputed'),
    'unverified', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status<>'verified'),
    'pending', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status='pending'),
    'rejected', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status IN ('rejected','correction_requested')),
    'verified', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status='verified'),
    'override_verified', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status='verified' AND admin_override),
    'closings', (SELECT count(*) FROM public.purchaser_ledger_closings WHERE ledger_id=_ledger))
$$;

CREATE OR REPLACE FUNCTION public.pm_close_day(_ledger uuid, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _uid uuid := auth.uid(); l public.purchaser_daily_ledgers; c jsonb; t jsonb; _v int;
BEGIN
  SELECT * INTO l FROM public.purchaser_daily_ledgers WHERE id=_ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF NOT (public.pm_is_admin(_uid) OR (public.pm_has(_uid,'closing.close') AND public.pm_can_verify(_uid,l.purchaser_user_id,l.shop_id))) THEN RAISE EXCEPTION 'permission denied: Close & Lock'; END IF;
  IF l.status = 'locked' THEN RAISE EXCEPTION 'This day is already locked.'; END IF;
  IF l.business_date >= public.pm_today() AND NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'Only past days can be closed.'; END IF;
  c := public.pm_ledger_close_check(_ledger);
  t := public.pm_ledger_totals(_ledger);
  IF (c->>'official')::bigint <> 0 THEN RAISE EXCEPTION 'Cannot close: remaining balance must be SAR 0.00 (all cash returned and confirmed).'; END IF;
  IF (c->>'open_transfers')::int > 0 OR (c->>'open_returns')::int > 0 THEN RAISE EXCEPTION 'Cannot close: pending or disputed cash transfers/returns remain.'; END IF;
  IF (c->>'rejected')::int > 0 THEN RAISE EXCEPTION 'Cannot close: % rejected / correction-required entries must be corrected first.', c->>'rejected'; END IF;
  IF (c->>'unverified')::int > 0 THEN RAISE EXCEPTION 'Cannot close: % purchase entries are not verified.', c->>'unverified'; END IF;
  _v := coalesce(l.lock_count,0) + 1;
  INSERT INTO public.purchaser_ledger_closings(ledger_id,version,purchaser_user_id,owner_type,shop_id,business_date,final_balance_halalas,totals,verification_snapshot,note,closed_by)
  VALUES (_ledger,_v,l.purchaser_user_id,l.owner_type,l.shop_id,l.business_date,(t->>'official')::bigint,t,c,nullif(trim(_note),''),_uid);
  UPDATE public.purchaser_daily_ledgers SET status='locked', locked_by=_uid, locked_at=now(), lock_count=_v WHERE id=_ledger;
  PERFORM public.pm_audit('ledger',_ledger,CASE WHEN _v>1 THEN 'reclose_lock' ELSE 'close_lock' END,l.purchaser_user_id,l.shop_id,jsonb_build_object('status','open'),jsonb_build_object('status','locked','version',_v) || t || c,_note);
END $$;