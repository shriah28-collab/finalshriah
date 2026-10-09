CREATE TABLE public.purchaser_shop_verifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id),
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, user_id)
);
GRANT SELECT ON public.purchaser_shop_verifiers TO authenticated;
GRANT ALL ON public.purchaser_shop_verifiers TO service_role;
ALTER TABLE public.purchaser_shop_verifiers ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.purchaser_day_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id),
  business_date date NOT NULL,
  revision int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'final_verified' CHECK (status IN ('final_verified','reopened')),
  image_path text NOT NULL,
  image_uploaded_at timestamptz,
  final_by uuid NOT NULL, final_at timestamptz NOT NULL DEFAULT now(),
  total_entries int NOT NULL, snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  reopened_by uuid, reopened_at timestamptz, reopen_reason text,
  UNIQUE (shop_id, business_date, revision)
);
CREATE UNIQUE INDEX purchaser_day_verifications_one_final ON public.purchaser_day_verifications(shop_id, business_date) WHERE status='final_verified';
GRANT SELECT ON public.purchaser_day_verifications TO authenticated;
GRANT ALL ON public.purchaser_day_verifications TO service_role;
ALTER TABLE public.purchaser_day_verifications ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.pm_all_keys()
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT string_to_array('view,view_all,overview.view,overview.view_financial,overview.view_cash_received,overview.view_purchase,overview.view_remaining,overview.view_company,overview.view_closing,daily.view,daily.view_details,daily.view_payment_type,daily.view_edit_history,daily.share_entry,daily.export_entry,daily.view_invoice,daily.upload_invoice,daily.view_same_shop_entries,daily.view_same_shop_balance,daily_export.export_pdf,daily_export.export_images,daily_export.share_statement,purchases.create_cash,purchases.create_bank,purchases.create_due,purchases.create,purchases.edit,purchases.edit_others,purchases.change_payment,purchases.edit_amount,purchases.edit_date,purchases.void,purchases.void_others,cash.view,cash.create_own,cash.request,cash.give,cash.confirm,cash.dispute,returns.view,returns.create,returns.confirm,returns.dispute,verification.view,verification.view_queue,verification.view_reconciliation,verification.verify_purchase,verification.verify_cash,verification.verify_return,verification.verify,verification.bulk,verification.reject,verification.request_correction,verification.override,verification.assigned_only,verification.view_assigned_shops,verification.upload_evidence,verification.final_verify,verification.view_image,verification.reopen_final,verification.manage_verifiers,closing.view_status,closing.review,closing.close,closing.view_locked,closing.reopen,history.view,history.view_transactions,history.view_own,history.view_others,history.view_edit,history.view_verification,history.view_closing,history.export_pdf,history.export_images,history.share_transaction,history.share_statement,history.print,audit.view,management.view,companies.view,companies.create,companies.edit,companies.status,assignments.view,assignments.assign_purchaser,assignments.assign_manager,assignments.assign_verifier,assignments.create,assignments.edit,assignments.deactivate,shop_scope.view,shop_scope.manage,settings.view,settings.manage,profile.view_own,purchasers.view_assigned_purchasers,purchasers.view_all_purchasers,ledger.view_all', ',')
$$;

CREATE OR REPLACE FUNCTION public.pm_shop_verifier(_uid uuid, _shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT _uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.purchaser_shop_verifiers WHERE user_id=_uid AND shop_id=_shop AND is_active)
$$;

CREATE OR REPLACE FUNCTION public.pm_day_ok(_uid uuid, _shop uuid, _key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.pm_is_admin(_uid) OR (public.pm_has(_uid,_key)
    AND (public.pm_shop_verifier(_uid,_shop) OR public.pm_role_shop_ok(_uid,'verification.verify_purchase',_shop,'verify')
         OR public.pm_role_shop_ok(_uid,'verification.verify_cash',_shop,'verify')))
$$;

CREATE POLICY "pm shop verifiers read" ON public.purchaser_shop_verifiers FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.pm_is_admin(auth.uid()) OR public.pm_has(auth.uid(),'verification.manage_verifiers') OR public.pm_has(auth.uid(),'verification.view'));
CREATE POLICY "pm day verifications read" ON public.purchaser_day_verifications FOR SELECT TO authenticated
  USING (public.pm_day_ok(auth.uid(), shop_id, 'verification.view') OR public.pm_shared_member(auth.uid(), shop_id));

CREATE OR REPLACE FUNCTION public.pm_can_verify(_uid uuid, _p uuid, _shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.pm_is_admin(_uid)
    OR (public.pm_has(_uid,'verification.verify') AND _uid <> _p AND public.user_can_access_shop(_uid,_shop)
        AND EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p))
    OR (_uid <> _p AND public.pm_role_shop_ok(_uid,'verification.verify_purchase',_shop,'verify')
        AND (NOT public.rba_has(_uid,'purchaser_mgmt.verification.assigned_only')
             OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p)))
    OR (_uid <> _p AND public.pm_shop_verifier(_uid,_shop)
        AND (public.pm_has(_uid,'verification.verify') OR public.pm_has(_uid,'verification.verify_purchase') OR public.pm_has(_uid,'verification.verify_cash')))
$$;

CREATE OR REPLACE FUNCTION public.pm_can_view_ledger(_uid uuid, _p uuid, _shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.pm_can_view_ledger_base(_uid,_p,_shop)
    OR (_uid IS NOT NULL AND _uid <> _p AND public.pm_role_shop_ok(_uid,'daily.view_same_shop_entries',_shop,'entry'))
    OR (public.pm_shop_verifier(_uid,_shop) AND public.pm_has(_uid,'verification.view'))
$$;

CREATE OR REPLACE FUNCTION public.pm_set_shop_verifier(_shop uuid, _user uuid, _on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT (public.pm_is_admin(auth.uid()) OR public.pm_has(auth.uid(),'verification.manage_verifiers')) THEN RAISE EXCEPTION 'permission denied: Manage Shop Verifiers'; END IF;
  INSERT INTO public.purchaser_shop_verifiers(shop_id,user_id,is_active,created_by) VALUES (_shop,_user,_on,auth.uid())
  ON CONFLICT (shop_id,user_id) DO UPDATE SET is_active=_on, updated_at=now();
  PERFORM public.pm_audit('shop_verifier',_shop,CASE WHEN _on THEN 'assign' ELSE 'remove' END,_user,_shop,NULL,jsonb_build_object('user_id',_user),NULL);
END $$;

CREATE OR REPLACE FUNCTION public.pm_day_counts(_shop uuid, _date date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  WITH e AS (
    SELECT verification_status vs, greatest(created_at, coalesce(updated_at, created_at)) ts FROM public.purchaser_purchase_entries WHERE shop_id=_shop AND business_date=_date AND status='valid'
    UNION ALL
    SELECT coalesce(verification_status,'pending'), created_at FROM public.purchaser_cash_transfers WHERE shop_id=_shop AND business_date=_date AND status='confirmed' AND entry_method='self_recorded'
  )
  SELECT jsonb_build_object('total',count(*),'verified',count(*) FILTER (WHERE vs='verified'),'pending',count(*) FILTER (WHERE vs='pending'),
    'rejected',count(*) FILTER (WHERE vs NOT IN ('verified','pending')),'last_change',max(ts)) FROM e
$$;

CREATE OR REPLACE FUNCTION public.pm_day_verification(_shop uuid, _date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c jsonb; f public.purchaser_day_verifications; _st text;
BEGIN
  IF NOT (public.pm_day_ok(auth.uid(),_shop,'verification.view') OR public.pm_shared_member(auth.uid(),_shop)) THEN RAISE EXCEPTION 'permission denied'; END IF;
  c := public.pm_day_counts(_shop,_date);
  SELECT * INTO f FROM public.purchaser_day_verifications WHERE shop_id=_shop AND business_date=_date AND status='final_verified';
  _st := CASE WHEN f.id IS NOT NULL AND ((c->>'pending')::int > 0 OR (c->>'rejected')::int > 0 OR (c->>'total')::int <> f.total_entries OR (c->>'last_change')::timestamptz > f.final_at) THEN 'review_required'
              WHEN f.id IS NOT NULL THEN 'final_verified'
              WHEN (c->>'verified')::int > 0 THEN 'in_progress' ELSE 'pending' END;
  RETURN c || jsonb_build_object('status',_st,'final', CASE WHEN f.id IS NULL THEN NULL ELSE to_jsonb(f) END,
    'can_final', public.pm_day_ok(auth.uid(),_shop,'verification.final_verify'),
    'can_reopen', public.pm_is_admin(auth.uid()) OR public.pm_day_ok(auth.uid(),_shop,'verification.reopen_final'),
    'can_view_image', public.pm_day_ok(auth.uid(),_shop,'verification.view_image') OR public.pm_day_ok(auth.uid(),_shop,'verification.final_verify'));
END $$;

CREATE OR REPLACE FUNCTION public.pm_final_verify_day(_shop uuid, _date date, _image text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, storage AS $$
DECLARE _uid uuid := auth.uid(); c jsonb; _id uuid; _rev int; _up timestamptz;
BEGIN
  IF NOT public.pm_day_ok(_uid,_shop,'verification.final_verify') THEN RAISE EXCEPTION 'permission denied: Complete Final Verification'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('pm_day_verify:'||_shop||':'||_date));
  IF EXISTS (SELECT 1 FROM public.purchaser_day_verifications WHERE shop_id=_shop AND business_date=_date AND status='final_verified') THEN
    RAISE EXCEPTION 'This shop and date are already Final Verified.'; END IF;
  IF coalesce(_image,'') = '' OR _image NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Attach a verification image first.'; END IF;
  SELECT o.created_at INTO _up FROM storage.objects o WHERE o.bucket_id='purchaser-verification' AND o.name=_image;
  IF _up IS NULL THEN RAISE EXCEPTION 'The verification image was not uploaded. Please upload it again.'; END IF;
  c := public.pm_day_counts(_shop,_date);
  IF (c->>'total')::int = 0 THEN RAISE EXCEPTION 'There are no entries to verify for this shop and date.'; END IF;
  IF (c->>'pending')::int > 0 THEN RAISE EXCEPTION 'Cannot finalize: % entries are still pending verification.', c->>'pending'; END IF;
  IF (c->>'rejected')::int > 0 THEN RAISE EXCEPTION 'Cannot finalize: % entries are rejected or need correction.', c->>'rejected'; END IF;
  SELECT coalesce(max(revision),0)+1 INTO _rev FROM public.purchaser_day_verifications WHERE shop_id=_shop AND business_date=_date;
  INSERT INTO public.purchaser_day_verifications(shop_id,business_date,revision,image_path,image_uploaded_at,final_by,total_entries,snapshot)
  VALUES (_shop,_date,_rev,_image,_up,_uid,(c->>'total')::int,c) RETURNING id INTO _id;
  PERFORM public.pm_audit('day_verification',_id,'evidence_upload',NULL,_shop,NULL,jsonb_build_object('image_path',_image,'uploaded_at',_up),NULL);
  PERFORM public.pm_audit('day_verification',_id,'final_verify',NULL,_shop,NULL,c || jsonb_build_object('business_date',_date,'revision',_rev),NULL);
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.pm_reopen_day_verification(_shop uuid, _date date, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE f public.purchaser_day_verifications;
BEGIN
  IF NOT (public.pm_is_admin(auth.uid()) OR public.pm_day_ok(auth.uid(),_shop,'verification.reopen_final')) THEN RAISE EXCEPTION 'permission denied: Reopen Final Verification'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
  SELECT * INTO f FROM public.purchaser_day_verifications WHERE shop_id=_shop AND business_date=_date AND status='final_verified' FOR UPDATE;
  IF f.id IS NULL THEN RAISE EXCEPTION 'This day is not Final Verified.'; END IF;
  UPDATE public.purchaser_day_verifications SET status='reopened', reopened_by=auth.uid(), reopened_at=now(), reopen_reason=trim(_reason) WHERE id=f.id;
  PERFORM public.pm_audit('day_verification',f.id,'reopen',NULL,_shop,jsonb_build_object('status','final_verified'),jsonb_build_object('status','reopened'),_reason);
END $$;

GRANT EXECUTE ON FUNCTION public.pm_set_shop_verifier(uuid,uuid,boolean), public.pm_day_verification(uuid,date), public.pm_final_verify_day(uuid,date,text), public.pm_reopen_day_verification(uuid,date,text) TO authenticated;

CREATE POLICY "pm verification upload own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='purchaser-verification' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "pm verification read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='purchaser-verification' AND ((storage.foldername(name))[1] = auth.uid()::text
    OR EXISTS (SELECT 1 FROM public.purchaser_day_verifications d WHERE d.image_path = objects.name
      AND (public.pm_day_ok(auth.uid(), d.shop_id, 'verification.view_image') OR public.pm_day_ok(auth.uid(), d.shop_id, 'verification.final_verify')))));