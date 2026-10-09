-- One definition of "this user may review this shop's entries": Manage Verifiers assignment or the role's
-- Shop-wise Verification Access, always together with the Verification View permission.
CREATE OR REPLACE FUNCTION public.pm_verify_scope(_uid uuid, _shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _uid IS NOT NULL AND _shop IS NOT NULL AND (
       (public.pm_shop_verifier(_uid,_shop) AND public.pm_has(_uid,'verification.view'))
    OR public.pm_role_shop_ok(_uid,'verification.view',_shop,'verify')
    OR public.pm_role_shop_ok(_uid,'verification.verify_purchase',_shop,'verify')
    OR public.pm_role_shop_ok(_uid,'verification.verify_cash',_shop,'verify')
    OR public.pm_role_shop_ok(_uid,'verification.verify_return',_shop,'verify'))
$$;
GRANT EXECUTE ON FUNCTION public.pm_verify_scope(uuid,uuid) TO authenticated, service_role;

-- Read access: authorized verifiers read every entry of their verification shops (any creator), nothing else.
CREATE OR REPLACE FUNCTION public.pm_can_view_ledger(_uid uuid, _p uuid, _shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.pm_can_view_ledger_base(_uid,_p,_shop)
    OR (_uid IS NOT NULL AND _uid <> _p AND public.pm_role_shop_ok(_uid,'daily.view_same_shop_entries',_shop,'entry'))
    OR public.pm_verify_scope(_uid,_shop)
$$;

-- Verify action: "Verify Only Assigned Purchasers" restricts to mapped purchasers only when the user actually
-- has purchaser mappings; otherwise the shop assignment (Manage Verifiers / role verification shops) is the scope.
CREATE OR REPLACE FUNCTION public.pm_can_verify(_uid uuid, _p uuid, _shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.pm_is_admin(_uid)
    OR (public.pm_has(_uid,'verification.verify') AND _uid <> _p AND public.user_can_access_shop(_uid,_shop)
        AND EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p))
    OR (_uid <> _p AND public.pm_role_shop_ok(_uid,'verification.verify_purchase',_shop,'verify')
        AND (NOT public.rba_has(_uid,'purchaser_mgmt.verification.assigned_only')
             OR NOT EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid)
             OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p)))
    OR (_uid <> _p AND public.pm_shop_verifier(_uid,_shop)
        AND (public.pm_has(_uid,'verification.verify') OR public.pm_has(_uid,'verification.verify_purchase') OR public.pm_has(_uid,'verification.verify_cash')))
$$;

-- Day-level checks (progress, final verify, image) use the same shop scope.
CREATE OR REPLACE FUNCTION public.pm_day_ok(_uid uuid, _shop uuid, _key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.pm_is_admin(_uid) OR (public.pm_has(_uid,_key) AND public.pm_verify_scope(_uid,_shop))
$$;

-- Names: a verifier may see the people who work in the shops they review (creators, ledger owners, managers, assigned purchasers).
CREATE OR REPLACE FUNCTION public.pm_can_see_user(_viewer uuid, _subject uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _viewer IS NOT NULL AND (
    _viewer = _subject
    OR public.pm_has(_viewer,'assignments.view')
    OR public.pm_has(_viewer,'purchasers.view_all_purchasers')
    OR public.pm_has(_viewer,'view_all')
    OR EXISTS (SELECT 1 FROM public.purchaser_manager_mappings m WHERE m.is_active AND
               ((m.manager_user_id=_viewer AND m.purchaser_user_id=_subject) OR (m.purchaser_user_id=_viewer AND m.manager_user_id=_subject)))
    OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND
               ((v.verifier_user_id=_viewer AND v.purchaser_user_id=_subject) OR (v.purchaser_user_id=_viewer AND v.verifier_user_id=_subject)))
    OR EXISTS (SELECT 1 FROM public.shops s WHERE NOT coalesce(s.is_deleted,false) AND public.pm_verify_scope(_viewer,s.id) AND (
         EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers l WHERE l.shop_id=s.id AND l.purchaser_user_id=_subject)
      OR EXISTS (SELECT 1 FROM public.purchaser_purchase_entries e WHERE e.shop_id=s.id AND e.created_by=_subject)
      OR EXISTS (SELECT 1 FROM public.purchaser_cash_transfers t WHERE t.shop_id=s.id AND (t.created_by=_subject OR t.manager_user_id=_subject))
      OR EXISTS (SELECT 1 FROM public.purchaser_assignment_shops pas JOIN public.purchaser_assignments a ON a.id=pas.assignment_id
                 WHERE pas.shop_id=s.id AND a.user_id=_subject AND a.is_active)))
  )
$$;

-- Company names on entries a verifier reviews.
CREATE POLICY "pm_companies_select_verifiers" ON public.purchaser_companies FOR SELECT TO authenticated
  USING (public.pm_has(auth.uid(),'verification.view'));

-- Expose the shops this user may review so the Verification shop filter lists only those.
CREATE OR REPLACE FUNCTION public.pm_my_access()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'is_admin', public.pm_is_admin(auth.uid()),
    'responsibilities', coalesce((SELECT jsonb_agg(DISTINCT responsibility) FROM public.purchaser_assignments WHERE user_id=auth.uid() AND is_active), '[]'::jsonb),
    'keys', coalesce((SELECT jsonb_agg(k) FROM unnest(public.pm_all_keys()) k WHERE public.pm_has(auth.uid(), k)), '[]'::jsonb),
    'typed_create', public.pm_typed_create(auth.uid()),
    'entry_shops', jsonb_build_object(
      'cash', to_jsonb(public.pm_role_shops(auth.uid(),'purchases.create_cash','entry')),
      'bank', to_jsonb(public.pm_role_shops(auth.uid(),'purchases.create_bank','entry')),
      'due',  to_jsonb(public.pm_role_shops(auth.uid(),'purchases.create_due','entry'))),
    'verify_shops', to_jsonb(public.pm_role_shops(auth.uid(),'verification.verify_purchase','verify')),
    'review_shops', coalesce((SELECT jsonb_agg(s.id ORDER BY s.name) FROM public.shops s WHERE NOT coalesce(s.is_deleted,false) AND public.pm_verify_scope(auth.uid(), s.id)), '[]'::jsonb)
  )
$$;