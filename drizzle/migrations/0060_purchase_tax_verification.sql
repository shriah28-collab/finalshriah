
-- Purchase Tax Management — Verification parity (Stage 2)
-- Own day-verification records, verify/reject/bulk/final RPCs. Admin-only like the rest of pt_*.

CREATE TABLE public.pt_day_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  business_date date NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'final_verified',
  image_path text NOT NULL,
  image_uploaded_at timestamptz,
  final_by uuid NOT NULL,
  final_at timestamptz NOT NULL DEFAULT now(),
  total_entries integer NOT NULL,
  snapshot jsonb NOT NULL DEFAULT '{}',
  reopened_by uuid,
  reopened_at timestamptz,
  reopen_reason text
);
GRANT SELECT, INSERT, UPDATE ON public.pt_day_verifications TO authenticated;
GRANT ALL ON public.pt_day_verifications TO service_role;
ALTER TABLE public.pt_day_verifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY pt_day_verifications_admin_select ON public.pt_day_verifications FOR SELECT TO authenticated USING (public.pt_is_admin());
CREATE POLICY pt_day_verifications_admin_insert ON public.pt_day_verifications FOR INSERT TO authenticated WITH CHECK (public.pt_is_admin());
CREATE POLICY pt_day_verifications_admin_update ON public.pt_day_verifications FOR UPDATE TO authenticated USING (public.pt_is_admin());

-- Counts of verification-eligible entries (purchases + cash received, not deleted) for a shop/day.
CREATE OR REPLACE FUNCTION public.pt_day_counts(_shop uuid, _date date)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'total', count(*),
    'verified', count(*) FILTER (WHERE status = 'verified'),
    'pending', count(*) FILTER (WHERE status = 'pending'),
    'rejected', count(*) FILTER (WHERE status = 'rejected'),
    'last_change', coalesce(max(updated_at), now())
  ) FROM public.pt_entries
  WHERE shop_id = _shop AND entry_date = _date AND NOT is_deleted
$$;

-- Individual verify / reject (purchases and cash received). One-click verify, reject needs a reason.
CREATE OR REPLACE FUNCTION public.pt_verify_one(_id uuid, _action text, _reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE e public.pt_entries;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied'; END IF;
  SELECT * INTO e FROM public.pt_entries WHERE id = _id AND NOT is_deleted FOR UPDATE;
  IF e.id IS NULL THEN RAISE EXCEPTION 'Entry not found.'; END IF;
  IF EXISTS (SELECT 1 FROM public.pt_daily_ledgers l WHERE l.id = e.ledger_id AND l.status = 'locked') THEN
    RAISE EXCEPTION 'This day is closed and locked. Reopen it first.'; END IF;
  IF _action = 'verify' THEN
    IF e.status <> 'pending' THEN RAISE EXCEPTION 'Only pending entries can be verified.'; END IF;
    UPDATE public.pt_entries SET status = 'verified', updated_at = now() WHERE id = e.id;
    INSERT INTO public.pt_audit(entry_id, action, old_data, new_data)
      VALUES (e.id, 'verify', jsonb_build_object('status', e.status), jsonb_build_object('status', 'verified'));
  ELSIF _action = 'reject' THEN
    IF coalesce(trim(_reason), '') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
    IF e.status <> 'pending' THEN RAISE EXCEPTION 'Only pending entries can be rejected.'; END IF;
    UPDATE public.pt_entries SET status = 'rejected', updated_at = now() WHERE id = e.id;
    INSERT INTO public.pt_audit(entry_id, action, old_data, new_data)
      VALUES (e.id, 'reject', jsonb_build_object('status', e.status), jsonb_build_object('status', 'rejected', 'reason', trim(_reason)));
  ELSE
    RAISE EXCEPTION 'Unknown action.';
  END IF;
END
$function$;

-- Bulk verify: every id checked on its own; ineligible entries are skipped with a reason.
CREATE OR REPLACE FUNCTION public.pt_bulk_verify(_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE e public.pt_entries; _verified int := 0; _skipped jsonb := '[]'::jsonb; _id uuid;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied'; END IF;
  FOREACH _id IN ARRAY _ids LOOP
    SELECT * INTO e FROM public.pt_entries WHERE id = _id AND NOT is_deleted;
    IF e.id IS NULL THEN
      _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Entry not found');
    ELSIF e.entry_type <> 'purchase' THEN
      _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Cash Received is verified individually');
    ELSIF e.status <> 'pending' THEN
      _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Already ' || e.status);
    ELSIF EXISTS (SELECT 1 FROM public.pt_daily_ledgers l WHERE l.id = e.ledger_id AND l.status = 'locked') THEN
      _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Day is locked');
    ELSE
      UPDATE public.pt_entries SET status = 'verified', updated_at = now() WHERE id = e.id;
      INSERT INTO public.pt_audit(entry_id, action, old_data, new_data)
        VALUES (e.id, 'verify', jsonb_build_object('status', e.status), jsonb_build_object('status', 'verified', 'bulk', true));
      _verified := _verified + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('verified', _verified, 'skipped', _skipped);
END
$function$;

-- Shared shop+date verification state (mirror of pm_day_verification).
CREATE OR REPLACE FUNCTION public.pt_day_verification(_shop uuid, _date date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c jsonb; f public.pt_day_verifications; _st text;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied'; END IF;
  c := public.pt_day_counts(_shop, _date);
  SELECT * INTO f FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date AND status = 'final_verified';
  _st := CASE WHEN f.id IS NOT NULL AND ((c->>'pending')::int > 0 OR (c->>'rejected')::int > 0 OR (c->>'total')::int <> f.total_entries OR (c->>'last_change')::timestamptz > f.final_at) THEN 'review_required'
              WHEN f.id IS NOT NULL THEN 'final_verified'
              WHEN (c->>'verified')::int > 0 THEN 'in_progress' ELSE 'pending' END;
  RETURN c || jsonb_build_object('status', _st, 'final', CASE WHEN f.id IS NULL THEN NULL ELSE to_jsonb(f) END,
    'can_final', public.pt_is_admin(), 'can_reopen', public.pt_is_admin(), 'can_view_image', public.pt_is_admin());
END
$function$;

-- Final Verify Day with one mandatory evidence image (bucket purchase-tax-verification).
CREATE OR REPLACE FUNCTION public.pt_final_verify_day(_shop uuid, _date date, _image text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $function$
DECLARE _uid uuid := auth.uid(); c jsonb; _id uuid; _rev int; _up timestamptz;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied: Complete Final Verification'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('pt_day_verify:' || _shop || ':' || _date));
  IF EXISTS (SELECT 1 FROM public.pt_daily_ledgers WHERE shop_id = _shop AND business_date = _date AND status = 'locked') THEN
    RAISE EXCEPTION 'This day is closed and locked. Reopen it first.'; END IF;
  IF EXISTS (SELECT 1 FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date AND status = 'final_verified') THEN
    RAISE EXCEPTION 'This shop and date are already Final Verified.'; END IF;
  IF coalesce(_image, '') = '' OR _image NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Attach a verification image first.'; END IF;
  SELECT o.created_at INTO _up FROM storage.objects o WHERE o.bucket_id = 'purchase-tax-verification' AND o.name = _image;
  IF _up IS NULL THEN RAISE EXCEPTION 'The verification image was not uploaded. Please upload it again.'; END IF;
  c := public.pt_day_counts(_shop, _date);
  IF (c->>'total')::int = 0 THEN RAISE EXCEPTION 'There are no entries to verify for this shop and date.'; END IF;
  IF (c->>'pending')::int > 0 THEN RAISE EXCEPTION 'Cannot finalize: % entries are still pending verification.', c->>'pending'; END IF;
  IF (c->>'rejected')::int > 0 THEN RAISE EXCEPTION 'Cannot finalize: % entries are rejected.', c->>'rejected'; END IF;
  SELECT coalesce(max(revision), 0) + 1 INTO _rev FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date;
  INSERT INTO public.pt_day_verifications(shop_id, business_date, revision, image_path, image_uploaded_at, final_by, total_entries, snapshot)
  VALUES (_shop, _date, _rev, _image, _up, _uid, (c->>'total')::int, c) RETURNING id INTO _id;
  INSERT INTO public.pt_audit(entry_id, action, old_data, new_data)
    VALUES (NULL, 'final_verify', NULL, c || jsonb_build_object('shop_id', _shop, 'business_date', _date, 'revision', _rev, 'image_path', _image));
  RETURN _id;
END
$function$;

-- Reopen a Final Verification (Admin, reason required). History is kept.
CREATE OR REPLACE FUNCTION public.pt_reopen_day_verification(_shop uuid, _date date, _reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f public.pt_day_verifications;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied: Reopen Final Verification'; END IF;
  IF coalesce(trim(_reason), '') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
  SELECT * INTO f FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date AND status = 'final_verified' FOR UPDATE;
  IF f.id IS NULL THEN RAISE EXCEPTION 'This day is not Final Verified.'; END IF;
  UPDATE public.pt_day_verifications SET status = 'reopened', reopened_by = auth.uid(), reopened_at = now(), reopen_reason = trim(_reason) WHERE id = f.id;
  INSERT INTO public.pt_audit(entry_id, action, old_data, new_data)
    VALUES (NULL, 'reopen_final', jsonb_build_object('status', 'final_verified'), jsonb_build_object('status', 'reopened', 'reason', trim(_reason), 'shop_id', _shop, 'business_date', _date));
END
$function$;

-- Evidence bucket policies (bucket itself is created via the storage tool).
CREATE POLICY pt_verification_evidence_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'purchase-tax-verification' AND public.pt_is_admin());
CREATE POLICY pt_verification_evidence_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'purchase-tax-verification' AND public.pt_is_admin());
