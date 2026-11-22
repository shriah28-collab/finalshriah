-- 14_rules_redesign.sql
-- Rules redesign: Purchase Tax and Daily Report become permission-controlled (Rules By Ahsan),
-- and every non-admin user automatically gets the "Basic" role (Price Compare + My Wallet).
-- Safe to run more than once.

-- 1) Permission helpers (admins always pass) -----------------------------------------
CREATE OR REPLACE FUNCTION public.pt_can(_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND (public.pt_is_admin() OR public.rba_has(auth.uid(), _key))
$$;

CREATE OR REPLACE FUNCTION public.pt_can_shop(_key text, _shop uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.pt_is_admin() OR EXISTS (
      SELECT 1 FROM public.rba_user_roles ur
      JOIN public.rba_roles r ON r.id = ur.role_id AND r.status = 'active'
      JOIN public.rba_role_permissions rp ON rp.role_id = r.id AND rp.permission_key = _key
      WHERE ur.user_id = auth.uid() AND ur.status = 'active'
        AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)))   -- cashier scope applies to Shop entries only
$$;

REVOKE ALL ON FUNCTION public.pt_can(text), public.pt_can_shop(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pt_can(text), public.pt_can_shop(text, uuid) TO authenticated, service_role;

-- 2) Purchase Tax row-level security ---------------------------------------------------
DROP POLICY IF EXISTS pt_entries_admin_sel ON public.pt_entries;
DROP POLICY IF EXISTS pt_entries_admin_ins ON public.pt_entries;
DROP POLICY IF EXISTS pt_entries_admin_upd ON public.pt_entries;
CREATE POLICY pt_entries_sel ON public.pt_entries FOR SELECT TO authenticated
  USING (public.pt_can_shop('purchase_tax.entry.view', shop_id) OR public.pt_can_shop('purchase_tax.verify.view', shop_id));
CREATE POLICY pt_entries_ins ON public.pt_entries FOR INSERT TO authenticated
  WITH CHECK (public.pt_can_shop('purchase_tax.entry.create', shop_id));
CREATE POLICY pt_entries_upd ON public.pt_entries FOR UPDATE TO authenticated
  USING (public.pt_can_shop('purchase_tax.entry.edit', shop_id) OR public.pt_can_shop('purchase_tax.entry.delete', shop_id))
  WITH CHECK (public.pt_can_shop('purchase_tax.entry.edit', shop_id) OR public.pt_can_shop('purchase_tax.entry.delete', shop_id));

DROP POLICY IF EXISTS pt_ledgers_admin_sel ON public.pt_daily_ledgers;
CREATE POLICY pt_ledgers_sel ON public.pt_daily_ledgers FOR SELECT TO authenticated
  USING (public.pt_can_shop('purchase_tax.view', shop_id));

DROP POLICY IF EXISTS pt_day_verifications_admin_select ON public.pt_day_verifications;
CREATE POLICY pt_day_verifications_sel ON public.pt_day_verifications FOR SELECT TO authenticated
  USING (public.pt_can_shop('purchase_tax.verify.view', shop_id));

DROP POLICY IF EXISTS pt_att_sel ON public.pt_entry_attachments;
DROP POLICY IF EXISTS pt_att_ins ON public.pt_entry_attachments;
DROP POLICY IF EXISTS pt_att_del ON public.pt_entry_attachments;
CREATE POLICY pt_att_sel ON public.pt_entry_attachments FOR SELECT TO authenticated
  USING (public.pt_can('purchase_tax.entry.view') OR public.pt_can('purchase_tax.verify.view'));
CREATE POLICY pt_att_ins ON public.pt_entry_attachments FOR INSERT TO authenticated
  WITH CHECK (public.pt_can('purchase_tax.entry.create') AND created_by = auth.uid());
CREATE POLICY pt_att_del ON public.pt_entry_attachments FOR DELETE TO authenticated
  USING (public.pt_can('purchase_tax.entry.edit'));

DROP POLICY IF EXISTS pt_audit_admin_sel ON public.pt_audit;
CREATE POLICY pt_audit_sel ON public.pt_audit FOR SELECT TO authenticated USING (public.pt_can('purchase_tax.view'));

DROP POLICY IF EXISTS pt_closings_admin_sel ON public.pt_ledger_closings;
CREATE POLICY pt_closings_sel ON public.pt_ledger_closings FOR SELECT TO authenticated
  USING (public.pt_can_shop('purchase_tax.view', shop_id));

DROP POLICY IF EXISTS pt_settings_admin_sel ON public.pt_settings;
CREATE POLICY pt_settings_sel ON public.pt_settings FOR SELECT TO authenticated USING (public.pt_can('purchase_tax.view'));

DROP POLICY IF EXISTS pt_supplier_read_perm ON public.purchaser_companies;
CREATE POLICY pt_supplier_read_perm ON public.purchaser_companies FOR SELECT TO authenticated
  USING (public.pt_can('purchase_tax.suppliers.view'));

-- 3) Purchase Tax functions -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pt_list_shops() RETURNS TABLE(id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT s.id, s.name FROM public.shops s
  WHERE coalesce(s.is_deleted, false) = false AND public.pt_can_shop('purchase_tax.view', s.id)
  ORDER BY s.name
$$;

CREATE OR REPLACE FUNCTION public.pt_verify_one(_id uuid, _action text, _reason text DEFAULT NULL::text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE e public.pt_entries;
BEGIN
  SELECT * INTO e FROM public.pt_entries WHERE id = _id AND NOT is_deleted FOR UPDATE;
  IF e.id IS NULL THEN RAISE EXCEPTION 'Entry not found.'; END IF;
  IF NOT public.pt_can_shop('purchase_tax.verify.verify', e.shop_id) THEN RAISE EXCEPTION 'permission denied'; END IF;
  IF EXISTS (SELECT 1 FROM public.pt_daily_ledgers l WHERE l.id = e.ledger_id AND l.status = 'locked') THEN RAISE EXCEPTION 'This day is closed and locked. Reopen it first.'; END IF;
  IF _action = 'verify' THEN
    IF e.status <> 'pending' THEN RAISE EXCEPTION 'Only pending entries can be verified.'; END IF;
    UPDATE public.pt_entries SET status = 'verified', updated_at = now() WHERE id = e.id;
    INSERT INTO public.pt_audit(entry_id, action, old_data, new_data) VALUES (e.id, 'verify', jsonb_build_object('status', e.status), jsonb_build_object('status', 'verified'));
  ELSIF _action = 'reject' THEN
    IF coalesce(trim(_reason), '') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
    IF e.status <> 'pending' THEN RAISE EXCEPTION 'Only pending entries can be rejected.'; END IF;
    UPDATE public.pt_entries SET status = 'rejected', updated_at = now() WHERE id = e.id;
    INSERT INTO public.pt_audit(entry_id, action, old_data, new_data) VALUES (e.id, 'reject', jsonb_build_object('status', e.status), jsonb_build_object('status', 'rejected', 'reason', trim(_reason)));
  ELSE RAISE EXCEPTION 'Unknown action.'; END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.pt_bulk_verify(_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE e public.pt_entries; _verified int := 0; _skipped jsonb := '[]'::jsonb; _id uuid;
BEGIN
  IF NOT public.pt_can('purchase_tax.verify.verify') THEN RAISE EXCEPTION 'permission denied'; END IF;
  FOREACH _id IN ARRAY _ids LOOP
    SELECT * INTO e FROM public.pt_entries WHERE id = _id AND NOT is_deleted;
    IF e.id IS NULL THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Entry not found');
    ELSIF NOT public.pt_can_shop('purchase_tax.verify.verify', e.shop_id) THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'No access to this shop');
    ELSIF e.entry_type <> 'purchase' THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Cash Received is verified individually');
    ELSIF e.status <> 'pending' THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Already ' || e.status);
    ELSIF EXISTS (SELECT 1 FROM public.pt_daily_ledgers l WHERE l.id = e.ledger_id AND l.status = 'locked') THEN _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Day is locked');
    ELSE
      UPDATE public.pt_entries SET status = 'verified', updated_at = now() WHERE id = e.id;
      INSERT INTO public.pt_audit(entry_id, action, old_data, new_data) VALUES (e.id, 'verify', jsonb_build_object('status', e.status), jsonb_build_object('status', 'verified', 'bulk', true));
      _verified := _verified + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('verified', _verified, 'skipped', _skipped);
END $function$;

-- pt_day_verification: view check per shop; final/reopen flags follow permissions.
CREATE OR REPLACE FUNCTION public.pt_day_verification(_shop uuid, _date date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c jsonb; f public.pt_day_verifications; _st text;
BEGIN
  IF NOT public.pt_can_shop('purchase_tax.verify.view', _shop) THEN RAISE EXCEPTION 'permission denied'; END IF;
  c := public.pt_day_counts(_shop, _date);
  SELECT * INTO f FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date AND status = 'final_verified';
  _st := CASE
    WHEN f.id IS NOT NULL AND ((c->>'pending')::int > 0 OR (c->>'rejected')::int > 0 OR (c->>'total')::int <> f.total_entries OR (c->>'last_change')::timestamptz > f.final_at) THEN 'review_required'
    WHEN f.id IS NOT NULL THEN 'final_verified'
    WHEN (c->>'verified')::int > 0 THEN 'in_progress'
    ELSE 'pending' END;
  RETURN c || jsonb_build_object('status', _st, 'final', CASE WHEN f.id IS NULL THEN NULL ELSE to_jsonb(f) END,
    'can_final', public.pt_can_shop('purchase_tax.verify.final_verify', _shop),
    'can_reopen', public.pt_is_admin(),
    'can_view_image', public.pt_can_shop('purchase_tax.verify.view', _shop));
END $function$;

CREATE OR REPLACE FUNCTION public.pt_final_verify_day(_shop uuid, _date date, _image text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'storage' AS $function$
DECLARE _uid uuid := auth.uid(); c jsonb; _id uuid; _rev int; _up timestamptz;
BEGIN
  IF NOT public.pt_can_shop('purchase_tax.verify.final_verify', _shop) THEN RAISE EXCEPTION 'permission denied: Complete Final Verification'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('pt_day_verify:' || _shop || ':' || _date));
  IF EXISTS (SELECT 1 FROM public.pt_daily_ledgers WHERE shop_id = _shop AND business_date = _date AND status = 'locked') THEN RAISE EXCEPTION 'This day is closed and locked. Reopen it first.'; END IF;
  IF EXISTS (SELECT 1 FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date AND status = 'final_verified') THEN RAISE EXCEPTION 'This shop and date are already Final Verified.'; END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION public.pt_close_day(_ledger uuid, _note text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _uid uuid := auth.uid(); l public.pt_daily_ledgers; b jsonb; _v int; _pend int; _rej int;
BEGIN
  SELECT * INTO l FROM public.pt_daily_ledgers WHERE id = _ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF NOT public.pt_can_shop('purchase_tax.close.close', l.shop_id) THEN RAISE EXCEPTION 'permission denied: Close & Lock'; END IF;
  IF l.status = 'locked' THEN RAISE EXCEPTION 'This day is already locked.'; END IF;
  b := public.pt_balance(l.shop_id, l.business_date);
  _pend := (b->>'pending')::int; _rej := (b->>'rejected')::int;
  IF _rej > 0 THEN RAISE EXCEPTION 'Cannot close: % rejected entries must be corrected first.', _rej; END IF;
  IF _pend > 0 THEN RAISE EXCEPTION 'Cannot close: % purchase entries are not verified.', _pend; END IF;
  _v := l.lock_count + 1;
  INSERT INTO public.pt_ledger_closings (ledger_id, version, shop_id, business_date, final_balance_halalas, totals, verification_snapshot, note, closed_by)
    VALUES (_ledger, _v, l.shop_id, l.business_date, (b->>'cash_remaining')::bigint, b,
      jsonb_build_object('pending', _pend, 'verified', (b->>'verified')::int, 'rejected', _rej), nullif(trim(_note), ''), _uid);
  UPDATE public.pt_daily_ledgers SET status = 'locked', locked_by = _uid, locked_at = now(), lock_count = _v WHERE id = _ledger;
  INSERT INTO public.pt_audit (entry_id, action, old_data, new_data)
    VALUES (NULL, CASE WHEN _v > 1 THEN 'reclose_lock' ELSE 'close_lock' END, jsonb_build_object('ledger', _ledger, 'status', 'open'),
      jsonb_build_object('ledger', _ledger, 'status', 'locked', 'version', _v) || b);
END $function$;

-- 4) Everyone (except admins) automatically has the "Basic" role --------------------------
INSERT INTO public.rba_roles (name, description, icon, status)
SELECT 'Basic', 'Everyone gets this automatically: Price Compare and My Wallet.', 'shield', 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.rba_roles WHERE name = 'Basic');

-- Permission keys (kept in sync with src/lib/rba/registry.ts; the app upserts the full catalogue too)
INSERT INTO public.rba_permissions (permission_key, module, section, feature, action, description) VALUES
  ('price_compare.view',        'price_compare', NULL,    NULL,                         'view',   'Price Compare · View page'),
  ('price_compare.create',      'price_compare', NULL,    'Products & prices',          'create', 'Price Compare · Products & prices · Create'),
  ('price_compare.edit',        'price_compare', NULL,    'Products & prices',          'edit',   'Price Compare · Products & prices · Edit'),
  ('price_compare.delete',      'price_compare', NULL,    'Products & prices',          'delete', 'Price Compare · Products & prices · Delete'),
  ('price_compare.export',      'price_compare', NULL,    'Products & prices',          'export', 'Price Compare · Products & prices · Export'),
  ('my_wallet.view',            'my_wallet',     NULL,    NULL,                         'view',   'My Wallet · View page'),
  ('my_wallet.entry.create',    'my_wallet',     'entry', 'Expense Entries',            'create', 'My Wallet · Expense Entries · Create'),
  ('my_wallet.entry.edit',      'my_wallet',     'entry', 'Expense Entries',            'edit',   'My Wallet · Expense Entries · Edit'),
  ('my_wallet.entry.delete',    'my_wallet',     'entry', 'Expense Entries',            'delete', 'My Wallet · Expense Entries · Delete'),
  ('my_wallet.entry.export',    'my_wallet',     'entry', 'Expense Entries',            'export', 'My Wallet · Expense Entries · Export'),
  ('purchase_tax.view',         'purchase_tax',  NULL,    NULL,                         'view',   'Purchase Tax Management · View page'),
  ('purchase_tax.entry.view',   'purchase_tax',  'entry', 'Purchase Entries',           'view',   'Purchase Tax Management · Purchase Entries · View'),
  ('purchase_tax.entry.create', 'purchase_tax',  'entry', 'Purchase Entries',           'create', 'Purchase Tax Management · Purchase Entries · Create'),
  ('purchase_tax.entry.edit',   'purchase_tax',  'entry', 'Purchase Entries',           'edit',   'Purchase Tax Management · Purchase Entries · Edit'),
  ('purchase_tax.entry.delete', 'purchase_tax',  'entry', 'Purchase Entries',           'delete', 'Purchase Tax Management · Purchase Entries · Delete'),
  ('purchase_tax.verify.view',  'purchase_tax',  'verify','Verification',               'view',   'Purchase Tax Management · Verification · View'),
  ('purchase_tax.verify.verify','purchase_tax',  'verify','Verification',               'verify', 'Purchase Tax Management · Verification · Verify / Reject'),
  ('purchase_tax.verify.final_verify','purchase_tax','verify','Verification',           'final_verify','Purchase Tax Management · Verification · Final Verify Day'),
  ('purchase_tax.close.close',  'purchase_tax',  'close', 'Day Closing',                'close',  'Purchase Tax Management · Day Closing · Close Day'),
  ('purchase_tax.suppliers.view','purchase_tax', 'suppliers','Suppliers',               'view',   'Purchase Tax Management · Suppliers · View'),
  ('daily_report.view',         'daily_report',  NULL,    NULL,                         'view',   'Daily Report · View page')
ON CONFLICT (permission_key) DO NOTHING;

INSERT INTO public.rba_role_permissions (role_id, permission_key)
SELECT r.id, k FROM public.rba_roles r,
  unnest(ARRAY['price_compare.view','price_compare.create','price_compare.edit','price_compare.delete','price_compare.export',
               'my_wallet.view','my_wallet.entry.create','my_wallet.entry.edit','my_wallet.entry.delete','my_wallet.entry.export']) AS k
WHERE r.name = 'Basic'
ON CONFLICT (role_id, permission_key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.rba_assign_basic(_uid uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _role uuid;
BEGIN
  SELECT id INTO _role FROM public.rba_roles WHERE name = 'Basic' LIMIT 1;
  IF _role IS NULL OR _uid IS NULL THEN RETURN; END IF;
  IF public.has_role(_uid, 'admin') OR public.has_role(_uid, 'super_admin') THEN RETURN; END IF;
  INSERT INTO public.rba_user_roles (user_id, role_id, status, all_shops, shop_scope)
  SELECT _uid, _role, 'active', false, 'hide'
  WHERE NOT EXISTS (SELECT 1 FROM public.rba_user_roles WHERE user_id = _uid AND role_id = _role);
END $$;
REVOKE ALL ON FUNCTION public.rba_assign_basic(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rba_assign_basic(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.rba_basic_on_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rba_assign_basic(NEW.id); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS rba_basic_on_profile ON public.profiles;
CREATE TRIGGER rba_basic_on_profile AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.rba_basic_on_profile();

-- Existing non-admin users
SELECT public.rba_assign_basic(p.id) FROM public.profiles p;
