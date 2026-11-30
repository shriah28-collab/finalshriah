-- Purchase Tax: a user can ask an Admin to reopen a closed (locked) day. A written reason is required.
-- The request appears on the Review page and as a push to every admin; approving it reopens the day at once.
ALTER TABLE public.entry_approvals DROP CONSTRAINT IF EXISTS entry_approvals_action_check;
ALTER TABLE public.entry_approvals ADD CONSTRAINT entry_approvals_action_check CHECK (action = ANY (ARRAY['create'::text, 'edit'::text, 'delete'::text, 'reopen'::text]));

CREATE OR REPLACE FUNCTION public.pt_request_reopen(_ledger uuid, _reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l pt_daily_ledgers; _id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF char_length(btrim(coalesce(_reason,''))) < 3 THEN RAISE EXCEPTION 'A reason is required to request reopening.'; END IF;
  SELECT * INTO l FROM pt_daily_ledgers WHERE id = _ledger;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF NOT (pt_can_shop('purchase_tax.entry.view', l.shop_id) OR pt_can_shop('purchase_tax.entry.create', l.shop_id)) THEN RAISE EXCEPTION 'permission denied'; END IF;
  IF l.status <> 'locked' THEN RAISE EXCEPTION 'This day is not locked.'; END IF;
  IF EXISTS (SELECT 1 FROM entry_approvals WHERE action='reopen' AND entry_id=_ledger AND status='pending') THEN RAISE EXCEPTION 'A reopen request for this day is already waiting for the Admin.'; END IF;
  INSERT INTO entry_approvals(requested_by, action, entry_id, entry_type, reason)
  VALUES (auth.uid(), 'reopen', _ledger, 'purchase_tax_day', left(btrim(_reason), 300)) RETURNING id INTO _id;
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.pt_request_reopen(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pt_request_reopen(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.review_approval_push() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE who text; shop text; d date; body text;
BEGIN
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id = NEW.requested_by;
  body := coalesce(who,'Someone') || ' asks to ' || NEW.action || coalesce(' · ' || NEW.entry_type,'');
  IF NEW.action = 'reopen' AND NEW.entry_type = 'purchase_tax_day' THEN
    SELECT s.name, l.business_date INTO shop, d FROM pt_daily_ledgers l LEFT JOIN shops s ON s.id = l.shop_id WHERE l.id = NEW.entry_id;
    body := coalesce(who,'Someone') || ' asks to reopen the closed day · ' || coalesce(shop,'') || ' ' || coalesce(to_char(d,'DD Mon'),'') || ' — ' || left(coalesce(NEW.reason,''), 120);
  END IF;
  BEGIN PERFORM public.push_enqueue_t('Review Needed','Created','Review needed', body, '/approvals', NEW.requested_by);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'review push failed: %', SQLERRM; END;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.er_decide_approval(_id uuid, _approve boolean, _hours integer DEFAULT 24) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r entry_approvals; l pt_daily_ledgers;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can decide'; END IF;
  UPDATE public.entry_approvals SET status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
    decided_by=auth.uid(), decided_at=now(), expires_at=CASE WHEN _approve THEN now()+make_interval(hours=>GREATEST(1,LEAST(_hours,168))) END
  WHERE id=_id AND status='pending' RETURNING * INTO r;
  IF FOUND THEN
    IF r.action = 'reopen' AND r.entry_type = 'purchase_tax_day' THEN
      IF _approve THEN
        SELECT * INTO l FROM pt_daily_ledgers WHERE id = r.entry_id FOR UPDATE;
        IF l.id IS NOT NULL AND l.status = 'locked' THEN
          UPDATE pt_daily_ledgers SET status='open', reopened_by=auth.uid(), reopened_at=now(), reopen_reason='Approved request: ' || coalesce(r.reason,'') WHERE id = l.id;
          INSERT INTO pt_audit (entry_id, action, old_data, new_data)
          VALUES (NULL, 'reopen', jsonb_build_object('ledger', l.id, 'status', 'locked'), jsonb_build_object('ledger', l.id, 'status', 'open', 'reason', r.reason, 'requested_by', r.requested_by));
        END IF;
        UPDATE entry_approvals SET status='used' WHERE id = r.id;
      END IF;
      PERFORM public.push_enqueue_to(r.requested_by,
        CASE WHEN _approve THEN 'Day reopened ✅' ELSE 'Reopen rejected ❌' END,
        CASE WHEN _approve THEN 'Admin reopened the closed day — you can edit it now.' ELSE 'Admin did not reopen the closed day.' END,
        '/purchase-tax', auth.uid());
    ELSE
      PERFORM public.push_enqueue_to(r.requested_by,
        CASE WHEN _approve THEN 'Approved ✅' ELSE 'Rejected ❌' END,
        CASE WHEN _approve THEN 'Admin approved your ' ELSE 'Admin rejected your ' END || coalesce(r.action,'request') || ' request' ||
          CASE WHEN _approve THEN ' — you can do it now.' ELSE '.' END,
        '/', auth.uid());
    END IF;
  END IF;
END $function$;
