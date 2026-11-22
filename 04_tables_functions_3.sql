SET check_function_bodies = false;
SET client_min_messages = warning;
SELECT pg_catalog.set_config('search_path', '', false);

CREATE FUNCTION public.pt_entries_cash_check() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pt_entries_compute() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE r int;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'verified' AND NEW.is_deleted = OLD.is_deleted
     AND (NEW.entered_halalas, NEW.amount_mode, NEW.vat_treatment, NEW.vat_rate_bp, NEW.company_id, NEW.invoice_no, NEW.shop_id, NEW.entry_date)
      IS DISTINCT FROM (OLD.entered_halalas, OLD.amount_mode, OLD.vat_treatment, OLD.vat_rate_bp, OLD.company_id, OLD.invoice_no, OLD.shop_id, OLD.entry_date) THEN
    RAISE EXCEPTION 'Verified entries cannot be edited; record an adjustment instead';
  END IF;
  IF NEW.entry_type = 'cash_in' THEN
    NEW.vat_rate_bp := 0; NEW.net_halalas := NEW.entered_halalas; NEW.vat_halalas := 0; NEW.gross_halalas := NEW.entered_halalas;
    NEW.payment_type := NULL; NEW.recoverable := false;
  ELSE
    IF NEW.company_id IS NULL THEN RAISE EXCEPTION 'Company is required'; END IF;
    IF NEW.payment_type IS NULL THEN RAISE EXCEPTION 'Payment type is required'; END IF;
    IF NEW.supplier_vat_no IS NOT NULL AND NEW.supplier_vat_no <> '' AND NEW.supplier_vat_no !~ '^3[0-9]{13}3$' THEN
      RAISE EXCEPTION 'Supplier VAT number must be 15 digits starting and ending with 3';
    END IF;
    IF NEW.vat_treatment = 'standard' THEN
      IF NEW.vat_rate_bp IS NULL OR NEW.vat_rate_bp <= 0 OR NEW.vat_rate_bp > 10000 THEN
        SELECT standard_rate_bp INTO r FROM pt_settings WHERE id = 1;
      ELSE r := NEW.vat_rate_bp; END IF;
    ELSE r := 0; END IF;
    NEW.vat_rate_bp := COALESCE(r, 1500);
    IF NEW.amount_mode = 'inclusive' THEN
      NEW.gross_halalas := NEW.entered_halalas;
      NEW.net_halalas := round(NEW.entered_halalas * 10000.0 / (10000 + NEW.vat_rate_bp));
      NEW.vat_halalas := NEW.gross_halalas - NEW.net_halalas;
    ELSE
      NEW.net_halalas := NEW.entered_halalas;
      NEW.vat_halalas := round(NEW.entered_halalas * NEW.vat_rate_bp / 10000.0);
      NEW.gross_halalas := NEW.net_halalas + NEW.vat_halalas;
    END IF;
    IF NEW.vat_halalas = 0 THEN NEW.recoverable := false; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $_$;

CREATE FUNCTION public.pt_entries_ledger_link() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pt_entries_lock_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _l uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.ledger_id ELSE NEW.ledger_id END;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'verified' AND NEW.is_deleted AND NOT OLD.is_deleted THEN
    RAISE EXCEPTION 'Verified entries cannot be deleted; record an adjustment instead';
  END IF;
  IF _l IS NOT NULL AND EXISTS (SELECT 1 FROM public.pt_daily_ledgers WHERE id = _l AND status = 'locked') THEN
    RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE FUNCTION public.pt_entries_partial() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pt_entries_require_invoice() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.entry_type = 'purchase' THEN
    NEW.invoice_no := nullif(btrim(NEW.invoice_no), '');
    IF NEW.invoice_no IS NULL AND (TG_OP = 'INSERT' OR OLD.invoice_no IS NOT NULL) THEN
      RAISE EXCEPTION 'Tax Invoice Number is required.';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.pt_entries_supplier_vat() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.entry_type <> 'purchase' THEN RETURN NEW; END IF;
  -- Keep the historical snapshot on edits unless the supplier itself changes.
  IF TG_OP = 'UPDATE' AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id THEN
    NEW.supplier_vat_no := OLD.supplier_vat_no;
    RETURN NEW;
  END IF;
  SELECT NULLIF(btrim(c.vat_number), '') INTO NEW.supplier_vat_no
    FROM public.purchaser_companies c WHERE c.id = NEW.company_id;
  RETURN NEW;
END $$;

CREATE FUNCTION public.pt_final_verify_day(_shop uuid, _date date, _image text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'storage'
    AS $$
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
$$;

CREATE FUNCTION public.pt_get_ledger(_shop uuid, _date date) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _id uuid;
BEGIN
  INSERT INTO public.pt_daily_ledgers (shop_id, business_date) VALUES (_shop, _date)
  ON CONFLICT (shop_id, business_date) DO NOTHING RETURNING id INTO _id;
  IF _id IS NULL THEN SELECT id INTO _id FROM public.pt_daily_ledgers WHERE shop_id = _shop AND business_date = _date; END IF;
  RETURN _id;
END $$;

CREATE FUNCTION public.pt_is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin')
$$;

CREATE FUNCTION public.pt_list_shops() RETURNS TABLE(id uuid, name text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT s.id, s.name FROM public.shops s
  WHERE coalesce(s.is_deleted, false) = false AND public.pt_is_admin()
  ORDER BY s.name
$$;

CREATE TABLE public.pt_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid NOT NULL,
    entry_date date NOT NULL,
    entry_type text NOT NULL,
    company_id uuid,
    supplier_vat_no text,
    invoice_no text,
    invoice_date date,
    amount_mode text DEFAULT 'inclusive'::text NOT NULL,
    vat_treatment text DEFAULT 'standard'::text NOT NULL,
    classification text DEFAULT 'domestic'::text NOT NULL,
    recoverable boolean DEFAULT true NOT NULL,
    vat_rate_bp integer DEFAULT 0 NOT NULL,
    entered_halalas bigint NOT NULL,
    net_halalas bigint DEFAULT 0 NOT NULL,
    vat_halalas bigint DEFAULT 0 NOT NULL,
    gross_halalas bigint DEFAULT 0 NOT NULL,
    payment_type text,
    attachment_path text,
    notes text,
    status text DEFAULT 'pending'::text NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    ledger_id uuid,
    void_reason text,
    paid_halalas bigint,
    cash_paid_halalas bigint,
    bank_paid_halalas bigint,
    original_due_halalas bigint,
    outstanding_due_halalas bigint,
    payment_status text,
    bank_payment_method text,
    bank_account text,
    bank_reference text,
    CONSTRAINT pt_entries_amount_mode_check CHECK ((amount_mode = ANY (ARRAY['inclusive'::text, 'exclusive'::text]))),
    CONSTRAINT pt_entries_classification_check CHECK ((classification = ANY (ARRAY['domestic'::text, 'import'::text, 'reverse_charge'::text]))),
    CONSTRAINT pt_entries_entered_halalas_check CHECK ((entered_halalas > 0)),
    CONSTRAINT pt_entries_entry_type_check CHECK ((entry_type = ANY (ARRAY['purchase'::text, 'cash_in'::text]))),
    CONSTRAINT pt_entries_payment_type_check CHECK ((payment_type = ANY (ARRAY['cash'::text, 'bank'::text, 'due'::text, 'partial'::text]))),
    CONSTRAINT pt_entries_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text]))),
    CONSTRAINT pt_entries_vat_treatment_check CHECK ((vat_treatment = ANY (ARRAY['standard'::text, 'zero'::text, 'exempt'::text, 'out_of_scope'::text])))
);

CREATE FUNCTION public.pt_payment_bank(e public.pt_entries) RETURNS bigint
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$ SELECT COALESCE(e.bank_paid_halalas, CASE e.payment_type WHEN 'bank' THEN e.gross_halalas ELSE 0 END) $$;

CREATE FUNCTION public.pt_payment_cash(e public.pt_entries) RETURNS bigint
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$ SELECT COALESCE(e.cash_paid_halalas, CASE e.payment_type WHEN 'cash' THEN e.gross_halalas WHEN 'partial' THEN COALESCE(e.paid_halalas,0) ELSE 0 END) $$;

CREATE FUNCTION public.pt_reopen_day(_ledger uuid, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pt_reopen_day_verification(_shop uuid, _date date, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;

CREATE FUNCTION public.pt_set_default_report_template(template_id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
 IF NOT public.pt_is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Permission denied'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 78));
 IF NOT EXISTS (SELECT 1 FROM public.pt_report_templates WHERE id = template_id AND user_id = auth.uid()) THEN RAISE EXCEPTION 'Template not found'; END IF;
 UPDATE public.pt_report_templates SET is_default = false WHERE user_id = auth.uid() AND is_default;
 UPDATE public.pt_report_templates SET is_default = true WHERE id = template_id AND user_id = auth.uid();
END;
$$;

CREATE FUNCTION public.pt_supplier_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ BEGIN IF NOT public.rba_can_manage() THEN RAISE EXCEPTION 'You are not allowed to edit suppliers'; END IF; RETURN NEW; END $$;

CREATE FUNCTION public.pt_supplier_touch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$ BEGIN NEW.updated_at := now(); NEW.updated_by := coalesce(auth.uid(), NEW.updated_by); IF TG_OP = 'UPDATE' THEN NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at; END IF; RETURN NEW; END $$;

CREATE FUNCTION public.pt_verify_one(_id uuid, _action text, _reason text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;

CREATE FUNCTION public.rba_access_of(_uid uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NULL OR (_uid <> auth.uid() AND NOT public.rba_can_manage()) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'controlled', public.rba_controlled(_uid),
    'assignments', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', ur.id, 'role_id', r.id, 'role_name', r.name, 'all_shops', ur.all_shops, 'shop_scope', ur.shop_scope,
        'keys', COALESCE((SELECT jsonb_agg(rp.permission_key) FROM public.rba_role_permissions rp WHERE rp.role_id=r.id), '[]'::jsonb),
        'shop_ids', CASE WHEN ur.shop_scope='specific' THEN COALESCE((SELECT jsonb_agg(s.shop_id) FROM public.rba_role_shop_scope s WHERE s.user_role_id=ur.id), '[]'::jsonb) ELSE '[]'::jsonb END,
        'cashier_ids', COALESCE((SELECT jsonb_agg(c.cashier_id) FROM public.rba_role_cashier_scope c WHERE c.user_role_id=ur.id), '[]'::jsonb)))
      FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
      WHERE ur.user_id=_uid AND ur.status='active'), '[]'::jsonb));
END $$;

CREATE FUNCTION public.rba_allows(_uid uuid, _key text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true ELSE public.rba_has(_uid,_key) END
$$;

CREATE FUNCTION public.rba_allows_shop(_uid uuid, _key text, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true ELSE public.rba_has_scoped(_uid,_key,_shop,NULL) END
$$;

CREATE FUNCTION public.rba_can_manage() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')
$$;

CREATE FUNCTION public.rba_can_read_entry(_uid uuid, _type text, _shop uuid, _created_by uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true
    ELSE public.rba_shop_ok(_uid,_shop) AND (public.rba_has(_uid,'shop.view') OR public.rba_has(_uid,'shop.'||public.rba_entry_section(_type)||'.view')) END
$$;

CREATE FUNCTION public.rba_can_read_entry2(_uid uuid, _type text, _shop uuid, _cashier uuid, _created_by uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN NOT public.rba_controlled(_uid) THEN true
    ELSE public.rba_entry_ok(_uid, public.rba_entry_section(_type), 'view', _shop, _cashier, _created_by) END
$$;

CREATE FUNCTION public.rba_controlled(_uid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _uid IS NOT NULL
    AND NOT (public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin'))
    AND EXISTS (SELECT 1 FROM public.rba_user_roles WHERE user_id=_uid AND status='active')
$$;

CREATE FUNCTION public.rba_enforce_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE k text; act text;
BEGIN
  act := CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'UPDATE' THEN 'edit' ELSE 'delete' END;
  k := TG_ARGV[0] || '.' || act;
  IF NOT public.rba_allows(auth.uid(), k) THEN
    RAISE EXCEPTION 'Permission denied: you are not allowed to % this record (%)', act, k USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.rba_entry_ok(_uid uuid, _section text, _verb text, _shop uuid, _cashier uuid, _created_by uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id
    WHERE ur.user_id=_uid AND ur.status='active'
      AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)
      AND (
        rp.permission_key = 'shop.'||_section||'.'||_verb||'_all'
        OR (rp.permission_key = 'shop.'||_section||'.'||_verb||'_own' AND _created_by = _uid)
        OR (rp.permission_key = 'shop.'||_section||'.'||_verb||'_assigned' AND _cashier IS NOT NULL AND public.rba_ur_cashier_ok(ur.id, _cashier))
      ))
$$;

CREATE FUNCTION public.rba_entry_section(_t text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT CASE _t WHEN 'sale' THEN 'sale' WHEN 'purchase' THEN 'purchase' WHEN 'expense' THEN 'expense' WHEN 'withdraw' THEN 'withdraw' ELSE _t END
$$;

CREATE FUNCTION public.rba_gate_any_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE uid uuid := auth.uid(); act text; i int; ok boolean := false;
BEGIN
  IF uid IS NULL OR NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP='INSERT' THEN act := 'create';
  ELSIF TG_OP='DELETE' OR (COALESCE((to_jsonb(NEW)->>'is_deleted')::boolean,false) AND NOT COALESCE((to_jsonb(OLD)->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSE act := 'edit'; END IF;
  FOR i IN 0..TG_NARGS-1 LOOP
    IF public.rba_has(uid, TG_ARGV[i]||'.'||act) THEN ok := true; EXIT; END IF;
  END LOOP;
  IF NOT ok THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.rba_gate_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE uid uuid := auth.uid(); act text; p text := TG_ARGV[0];
BEGIN
  IF uid IS NULL OR NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP='INSERT' THEN act := 'create';
  ELSIF TG_OP='DELETE' OR (COALESCE((to_jsonb(NEW)->>'is_deleted')::boolean,false) AND NOT COALESCE((to_jsonb(OLD)->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSE act := 'edit'; END IF;
  IF NOT public.rba_has(uid, p||'.'||act) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.rba_has(_uid uuid, _key text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key=_key
    WHERE ur.user_id=_uid AND ur.status='active')
$$;

CREATE FUNCTION public.rba_has_any_shop_perm(_uid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key LIKE 'shop.%'
    WHERE ur.user_id=_uid AND ur.status='active')
$$;

CREATE FUNCTION public.rba_has_scoped(_uid uuid, _key text, _shop uuid, _cashier uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key=_key
    WHERE ur.user_id=_uid AND ur.status='active'
      AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)
      AND public.rba_ur_cashier_ok(ur.id, _cashier))
$$;

CREATE FUNCTION public.rba_read_ok(_prefix text, _created_by uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT CASE WHEN auth.uid() IS NULL OR NOT public.rba_controlled(auth.uid()) THEN true
    ELSE public.rba_has(auth.uid(), _prefix||'.view')
      AND (public.rba_has(auth.uid(), _prefix||'.view_all') OR _created_by = auth.uid()) END
$$;

CREATE FUNCTION public.rba_role_shop_scope_log() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_uid uuid; v_role text;
BEGIN
  SELECT ur.user_id, r.name INTO v_uid, v_role FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id = ur.role_id
  WHERE ur.id = COALESCE(NEW.user_role_id, OLD.user_role_id);
  IF v_uid IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('rba_user_roles', v_uid, CASE TG_OP WHEN 'INSERT' THEN 'shop_added' ELSE 'shop_removed' END,
    jsonb_build_object('role', v_role, 'shop', (SELECT name FROM public.shops WHERE id = COALESCE(NEW.shop_id, OLD.shop_id))), auth.uid());
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.rba_shop_entries_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR NOT public.rba_controlled(uid) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP='INSERT' THEN
    IF NOT public.rba_has_scoped(uid, 'shop.'||public.rba_entry_section(NEW.entry_type)||'.create', NEW.shop_id, NEW.cashier_id) THEN
      RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' OR (NEW.is_deleted IS TRUE AND OLD.is_deleted IS NOT TRUE) THEN
    IF NOT public.rba_entry_ok(uid, public.rba_entry_section(OLD.entry_type), 'delete', OLD.shop_id, OLD.cashier_id, OLD.created_by) THEN
      RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     OR (OLD.is_deleted IS TRUE AND NEW.is_deleted IS NOT TRUE)
     OR NOT public.rba_entry_ok(uid, public.rba_entry_section(OLD.entry_type), 'edit', OLD.shop_id, OLD.cashier_id, OLD.created_by)
     OR NOT public.rba_entry_ok(uid, public.rba_entry_section(NEW.entry_type), 'edit', NEW.shop_id, NEW.cashier_id, NEW.created_by)
     OR NOT public.rba_has_scoped(uid, 'shop.'||public.rba_entry_section(NEW.entry_type)||'.view', NEW.shop_id, NEW.cashier_id) AND NOT public.rba_entry_ok(uid, public.rba_entry_section(NEW.entry_type), 'edit', NEW.shop_id, NEW.cashier_id, NEW.created_by) THEN
    RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.rba_shop_ok(_uid uuid, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    WHERE ur.user_id=_uid AND ur.status='active'
      AND public.rba_ur_shop_ok(ur.id, ur.all_shops, _shop)
      AND EXISTS (SELECT 1 FROM public.rba_role_permissions rp WHERE rp.role_id=r.id AND rp.permission_key LIKE 'shop.%'))
$$;

CREATE FUNCTION public.rba_ur_cashier_ok(_ur uuid, _cashier uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.rba_role_cashier_scope WHERE user_role_id=_ur)
      OR (_cashier IS NOT NULL AND EXISTS (SELECT 1 FROM public.rba_role_cashier_scope WHERE user_role_id=_ur AND cashier_id=_cashier))
$$;

CREATE FUNCTION public.rba_ur_shop_ok(_ur uuid, _all boolean, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _shop IS NOT NULL AND (_all OR EXISTS (
    SELECT 1 FROM public.rba_role_shop_scope s JOIN public.rba_user_roles ur ON ur.id=s.user_role_id
    WHERE s.user_role_id=_ur AND s.shop_id=_shop AND ur.shop_scope='specific'))
$$;

CREATE FUNCTION public.rba_user_roles_log() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_role text; v_act text; v_uid uuid := COALESCE(NEW.user_id, OLD.user_id);
BEGIN
  SELECT name INTO v_role FROM public.rba_roles WHERE id = COALESCE(NEW.role_id, OLD.role_id);
  v_act := CASE TG_OP WHEN 'INSERT' THEN 'role_assigned' WHEN 'DELETE' THEN 'role_removed'
    ELSE CASE WHEN NEW.status IS DISTINCT FROM OLD.status THEN 'role_' || NEW.status ELSE 'shop_scope_changed' END END;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('rba_user_roles', v_uid, v_act, jsonb_build_object(
    'role', v_role, 'user_id', v_uid,
    'employee', (SELECT name FROM public.employees WHERE user_id = v_uid AND NOT is_deleted LIMIT 1),
    'previous', CASE WHEN TG_OP <> 'INSERT' THEN jsonb_build_object('status', OLD.status, 'shop_scope', OLD.shop_scope) END,
    'new', CASE WHEN TG_OP <> 'DELETE' THEN jsonb_build_object('status', NEW.status, 'shop_scope', NEW.shop_scope) END), auth.uid());
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.rba_user_roles_scope_sync() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.all_shops := (NEW.shop_scope = 'all_view');
  RETURN NEW;
END $$;

CREATE FUNCTION public.rba_vault_key(_cap text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT 'important_papers.' || CASE _cap
    WHEN 'add_documents' THEN 'documents.create' WHEN 'edit_documents' THEN 'documents.edit' WHEN 'delete_documents' THEN 'documents.delete'
    WHEN 'download' THEN 'documents.download' WHEN 'share' THEN 'documents.share'
    WHEN 'view_transactions' THEN 'transactions_view' WHEN 'add_transactions' THEN 'transactions_create'
    WHEN 'edit_transactions' THEN 'transactions_edit' WHEN 'manage_categories' THEN 'categories_manage'
    WHEN 'manage_folders' THEN 'folders_manage' ELSE _cap END
$$;

CREATE FUNCTION public.reapply_stock_count(_session_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text;
  v_shop uuid;
  v_applied boolean;
  v_rows integer := 0;
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(v_uid, 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;

  SELECT status, shop_id, stock_applied
    INTO v_status, v_shop, v_applied
  FROM public.stock_count_sessions
  WHERE id = _session_id AND COALESCE(is_deleted,false) = false
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_status <> 'approved' THEN RAISE EXCEPTION 'Only approved sessions can be re-applied'; END IF;
  IF COALESCE(v_applied,false) THEN RAISE EXCEPTION 'Stock already applied for this session'; END IF;
  IF NOT public.user_can_access_shop(v_uid, v_shop) THEN RAISE EXCEPTION 'Not authorized'; END IF;

  FOR r IN
    SELECT i.product_id, i.physical_qty
    FROM public.stock_count_items i
    WHERE i.session_id = _session_id
      AND i.physical_qty IS NOT NULL
  LOOP
    UPDATE public.shop_products
      SET stock = r.physical_qty,
          updated_at = now()
    WHERE id = r.product_id;
    v_rows := v_rows + 1;
  END LOOP;

  UPDATE public.stock_count_sessions
    SET stock_applied = true,
        stock_applied_at = now(),
        stock_applied_by = v_uid,
        updated_at = now()
  WHERE id = _session_id;

  RETURN jsonb_build_object('applied', v_rows);
END $$;

CREATE FUNCTION public.refresh_stock_count_progress(_session_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_counted integer;
  v_total integer;
BEGIN
  SELECT COUNT(*), COUNT(physical_qty) INTO v_total, v_counted
  FROM public.stock_count_items
  WHERE session_id = _session_id;

  UPDATE public.stock_count_sessions
     SET counted_products = COALESCE(v_counted, 0),
         total_products = COALESCE(v_total, total_products),
         status = CASE
           WHEN status = 'approved' THEN status
           WHEN COALESCE(v_total, 0) > 0 AND COALESCE(v_counted, 0) >= COALESCE(v_total, 0) THEN 'completed'
           ELSE 'in_progress'
         END,
         updated_at = now()
   WHERE id = _session_id;
END $$;

CREATE FUNCTION public.reject_stock_transfer(_transfer_id uuid, _reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_t RECORD;
  v_name TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _reason IS NULL OR length(trim(_reason)) = 0 THEN RAISE EXCEPTION 'Reason is required'; END IF;

  SELECT * INTO v_t FROM public.stock_transfers WHERE id = _transfer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF v_t.salesman_id <> v_uid AND NOT (public.has_role(v_uid,'admin') OR public.has_role(v_uid,'manager')) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;
  IF v_t.status <> 'pending' THEN RAISE EXCEPTION 'Only pending transfers can be rejected'; END IF;

  UPDATE public.stock_transfers
     SET status = 'rejected',
         rejected_by = v_uid,
         rejected_at = now(),
         reject_reason = _reason,
         updated_at = now()
   WHERE id = _transfer_id;

  SELECT COALESCE(full_name, email) INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.stock_transfer_audit(transfer_id, action, actor, actor_name, meta)
  VALUES (_transfer_id, 'rejected', v_uid, v_name, jsonb_build_object('reason', _reason));

  RETURN jsonb_build_object('ok', true, 'status', 'rejected');
END $$;

CREATE FUNCTION public.reset_failed_login() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  UPDATE public.profiles
    SET failed_login_count = 0, last_failed_at = NULL
  WHERE id = auth.uid();
$$;

CREATE FUNCTION public.reset_stock_count_session(_session_id uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_status text;
  v_shop uuid;
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT status, shop_id INTO v_status, v_shop
    FROM public.stock_count_sessions
   WHERE id = _session_id AND COALESCE(is_deleted,false)=false FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_status = 'approved' THEN RAISE EXCEPTION 'Cannot reset an ended session'; END IF;
  IF NOT public.user_can_access_shop(v_uid, v_shop) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN public.start_stock_count_session(_session_id);
END $$;

CREATE FUNCTION public.restore_record(_table_name text, _record_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF NOT public.is_soft_deletable_table(_table_name) THEN RAISE EXCEPTION 'Table not restorable: %', _table_name; END IF;
  EXECUTE format('UPDATE public.%I SET is_deleted=false, deleted_at=null, deleted_by=null WHERE id=$1 AND is_deleted=true', _table_name) USING _record_id;
END $_$;

CREATE FUNCTION public.sc_items_freeze_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.frozen_qty IS DISTINCT FROM OLD.frozen_qty
     OR NEW.product_id <> OLD.product_id
     OR NEW.session_id <> OLD.session_id THEN
    RAISE EXCEPTION 'Frozen stock count fields are immutable';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.sd_can(_key text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((public.sd_perm(_key))::text = 'true', false)
$$;

CREATE FUNCTION public.sd_enforce_permissions() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _u uuid := auth.uid();
  _it jsonb; _pid uuid; _price numeric; _list numeric; _stock numeric; _qty numeric; _ld numeric;
  _max numeric; _sub numeric; _free numeric; _gross numeric; _itemdisc numeric;
BEGIN
  IF NOT public.sd_is_restricted(_u) THEN RETURN COALESCE(NEW, OLD); END IF;

  IF TG_TABLE_NAME = 'shop_sales' THEN
    IF TG_OP = 'UPDATE' THEN
      -- Status / due bookkeeping from returns and payments is not an invoice edit.
      IF NEW.items IS NOT DISTINCT FROM OLD.items AND NEW.total IS NOT DISTINCT FROM OLD.total
         AND NEW.discount IS NOT DISTINCT FROM OLD.discount AND NEW.txn_date IS NOT DISTINCT FROM OLD.txn_date
         AND NEW.is_deleted IS NOT DISTINCT FROM OLD.is_deleted
         AND COALESCE(NEW.due_amount,0) <= COALESCE(OLD.due_amount,0) THEN
        RETURN NEW;
      END IF;
      IF NEW.is_deleted AND NOT COALESCE(OLD.is_deleted,false) THEN
        IF NOT public.sd_can('allow_invoice_delete') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to delete invoices'; END IF;
        RETURN NEW;
      END IF;
      IF NOT public.sd_can('allow_invoice_edit') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to edit invoices'; END IF;
    END IF;
    IF NEW.txn_date < CURRENT_DATE AND NOT public.sd_can('allow_backdated') THEN
      RAISE EXCEPTION 'Permission denied: backdated sales are not allowed';
    END IF;
    IF COALESCE(NEW.due_amount,0) > 0.009 AND NOT public.sd_can('allow_credit_sale') THEN
      RAISE EXCEPTION 'Permission denied: credit / due sales are not allowed. Full payment is required';
    END IF;
    _max := COALESCE((public.sd_perm('max_discount_pct'))::text::numeric, 0);
    _sub := 0; _gross := 0; _itemdisc := 0;
    FOR _it IN SELECT * FROM jsonb_array_elements(COALESCE(NEW.items,'[]'::jsonb)) LOOP
      _price := COALESCE((_it->>'price')::numeric, 0);
      _qty := COALESCE((_it->>'qty')::numeric, 0);
      _free := COALESCE((_it->>'free_qty')::numeric, 0);
      _ld := COALESCE((_it->>'discount')::numeric, 0);
      IF _free < 0 OR _free > _qty THEN
        RAISE EXCEPTION 'Free quantity must be between 0 and the item quantity (%)', _it->>'name';
      END IF;
      IF _free > 0 AND NOT public.sd_can('allow_free_products') THEN
        RAISE EXCEPTION 'Permission denied: free products are not allowed (%)', _it->>'name';
      END IF;
      IF _price <= 0 AND NOT public.sd_can('allow_free_products') THEN
        RAISE EXCEPTION 'Permission denied: free products are not allowed (%)', _it->>'name';
      END IF;
      _sub := _sub + (_qty - _free) * _price;
      _gross := _gross + (_qty - _free) * _price;
      _itemdisc := _itemdisc + _ld;
      BEGIN _pid := NULLIF(_it->>'product_id','')::uuid; EXCEPTION WHEN others THEN _pid := NULL; END;
      IF _pid IS NOT NULL THEN
        SELECT price, stock INTO _list, _stock FROM public.shop_products WHERE id = _pid;
        IF _list IS NOT NULL AND _price > 0 AND abs(_price - _list) > 0.009 AND NOT public.sd_can('allow_price_change') THEN
          RAISE EXCEPTION 'Permission denied: sale price change is not allowed (%)', _it->>'name';
        END IF;
        IF TG_OP = 'INSERT' AND _stock IS NOT NULL AND _qty > _stock AND NOT public.sd_can('allow_negative_stock') THEN
          RAISE EXCEPTION 'Not enough stock for % (available %)', _it->>'name', _stock;
        END IF;
      END IF;
    END LOOP;
    IF abs(COALESCE(NEW.subtotal,0) - _sub) > 0.05 THEN
      RAISE EXCEPTION 'Invoice subtotal does not match the items';
    END IF;
    IF (_itemdisc + COALESCE(NEW.discount,0)) > 0.009
       AND (_gross <= 0 OR (_itemdisc + COALESCE(NEW.discount,0)) / _gross * 100 > _max + 0.0001) THEN
      RAISE EXCEPTION 'Discount exceeds the maximum allowed (% %%)', _max;
    END IF;
  ELSIF TG_TABLE_NAME = 'pos_customers' THEN
    IF TG_OP = 'INSERT' AND NOT public.sd_can('allow_customer_create') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to create customers'; END IF;
    IF TG_OP = 'UPDATE' AND NOT public.sd_can('allow_customer_edit') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to edit customers'; END IF;
  ELSIF TG_TABLE_NAME = 'pos_payments' THEN
    IF TG_OP = 'INSERT' AND NEW.sale_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.wholesale_expenses we WHERE we.id = NEW.wh_expense_id AND we.paid_from = 'customer' AND we.customer_id = NEW.customer_id AND we.amount = NEW.amount AND NOT we.is_deleted) AND NOT public.sd_can('allow_due_collection') THEN
      RAISE EXCEPTION 'Permission denied: you are not allowed to collect dues';
    END IF;
  ELSIF TG_TABLE_NAME = 'employee_expenses' THEN
    IF TG_OP IN ('INSERT','UPDATE') AND NOT public.sd_can('allow_expense') THEN RAISE EXCEPTION 'Permission denied: you are not allowed to add expenses'; END IF;
  ELSIF TG_TABLE_NAME = 'sales_returns' THEN
    IF NOT public.sd_can('allow_sales_return') THEN RAISE EXCEPTION 'Permission denied: sales returns are not allowed'; END IF;
    IF NEW.sale_id IS NULL AND NOT public.sd_can('allow_return_without_invoice') THEN RAISE EXCEPTION 'Permission denied: returns without an invoice are not allowed'; END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE FUNCTION public.sd_is_restricted(_u uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _u IS NOT NULL AND public.has_sales_delivery_role(_u)
    AND NOT public.has_role(_u,'admin') AND NOT public.has_role(_u,'super_admin') AND NOT public.has_role(_u,'manager')
$$;

CREATE FUNCTION public.sd_log_settings_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.sales_delivery_permissions IS DISTINCT FROM OLD.sales_delivery_permissions THEN
    INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by, changed_at)
    VALUES ('sales_delivery_permissions', '00000000-0000-0000-0000-000000000001', 'update',
      jsonb_build_object('old', OLD.sales_delivery_permissions, 'new', NEW.sales_delivery_permissions), auth.uid(), now());
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.sd_perm(_key text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE(
    (SELECT sales_delivery_permissions -> _key FROM public.app_settings ORDER BY id LIMIT 1),
    ('{"allow_price_change":false,"max_discount_pct":0,"allow_negative_stock":false,"allow_credit_sale":false,
       "allow_customer_create":true,"allow_customer_edit":false,"allow_invoice_edit":false,"allow_invoice_delete":false,
       "allow_backdated":false,"allow_sales_return":false,"allow_return_without_invoice":false,"allow_free_products":false,
       "view_purchase_rate":false,"view_other_sales":false,"allow_expense":false,"allow_due_collection":true}'::jsonb) -> _key)
$$;

CREATE FUNCTION public.selected_attachment_matches(_url text, _bucket text, _name text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
SELECT _url=_name OR split_part(split_part(_url,'/object/public/'||_bucket||'/',2),'?',1)=_name OR split_part(split_part(_url,'/object/sign/'||_bucket||'/',2),'?',1)=_name;
$$;

CREATE FUNCTION public.selected_attachment_parent_read(_name text) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
SELECT auth.uid() IS NOT NULL AND (
 EXISTS(SELECT 1 FROM public.shop_entries e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name) AND public.user_can_access_shop(auth.uid(),e.shop_id)) OR
 EXISTS(SELECT 1 FROM public.employees e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.employee_entries e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.employee_expenses e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.overview_entries e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.ai_scans e WHERE public.selected_attachment_matches(e.file_url,'attachments',_name) AND e.created_by=auth.uid()) OR
 EXISTS(SELECT 1 FROM public.salesman_expenses e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.salesman_cash_deposits e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name)) OR
 EXISTS(SELECT 1 FROM public.shop_purchases e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name) AND public.selected_module_read('store-admin',ARRAY['wholesale.purchase.view']) AND public.rba_read_ok('wholesale.purchase',e.created_by)) OR
 EXISTS(SELECT 1 FROM public.website_purchases e WHERE public.selected_attachment_matches(e.attachment_url,'attachments',_name))
); $$;

CREATE FUNCTION public.selected_module_read(_page text, _keys text[]) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
SELECT auth.uid() IS NOT NULL AND (
 public.rba_can_manage() OR CASE WHEN public.rba_controlled(auth.uid()) THEN EXISTS(SELECT 1 FROM unnest(_keys) k WHERE public.rba_has(auth.uid(),k)) ELSE
 public.has_role(auth.uid(),'manager') OR EXISTS(SELECT 1 FROM public.user_page_access p WHERE p.user_id=auth.uid() AND p.page_key=_page) OR EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=auth.uid() AND (
 (_page IN ('summary','reports') AND u.role IN ('staff','accountant')) OR
 (_page='daily-closing' AND u.role='accountant') OR
 (_page='store-admin' AND u.role IN ('deliveryman','sales_delivery')) OR
 (_page='shop' AND u.role IN ('cashier','staff')) OR
 (_page='salesman' AND u.role='salesman')
 )) END
); $$;

CREATE FUNCTION public.send_stock_transfer(_transfer_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_t RECORD;
  v_name TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT (public.has_role(v_uid,'admin') OR public.has_role(v_uid,'manager')) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  SELECT * INTO v_t FROM public.stock_transfers WHERE id = _transfer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF v_t.status <> 'draft' THEN RAISE EXCEPTION 'Only draft transfers can be sent'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id = _transfer_id) THEN
    RAISE EXCEPTION 'Add at least one product before sending';
  END IF;

  UPDATE public.stock_transfers
     SET status = 'pending', sent_by = v_uid, sent_at = now(), updated_at = now()
   WHERE id = _transfer_id;

  SELECT COALESCE(full_name, email) INTO v_name FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.stock_transfer_audit(transfer_id, action, actor, actor_name, meta)
  VALUES (_transfer_id, 'sent', v_uid, v_name, jsonb_build_object('transfer_no', v_t.transfer_no));

  BEGIN
    INSERT INTO public.salesman_notifications(user_id, title, message, type, priority, created_by)
    VALUES (v_t.salesman_id, 'New Stock Transfer',
      'Transfer ' || v_t.transfer_no || ' is ready for acceptance',
      'info', 'high', v_uid);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  RETURN jsonb_build_object('ok', true, 'status', 'pending');
END $$;

CREATE FUNCTION public.set_ai_scans_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE FUNCTION public.set_company_aliases_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE FUNCTION public.set_erp_user_password(_user_id uuid, _password text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'User is required';
  END IF;
  IF _password IS NULL OR length(_password) < 1 OR length(_password) > 128 THEN
    RAISE EXCEPTION 'Password must be 1 to 128 characters';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id) THEN
    RAISE EXCEPTION 'User profile not found';
  END IF;

  INSERT INTO public.erp_user_credentials (user_id, password_hash, updated_at, updated_by)
  VALUES (_user_id, extensions.crypt(_password, extensions.gen_salt('bf')), now(), auth.uid())
  ON CONFLICT (user_id) DO UPDATE
    SET password_hash = EXCLUDED.password_hash,
        updated_at = now(),
        updated_by = auth.uid();
END;
$$;

CREATE FUNCTION public.set_salesman_invoice_number() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.invoice_number IS NULL OR length(trim(NEW.invoice_number)) = 0 THEN
    NEW.invoice_number := public.next_salesman_invoice_number(NEW.salesman_id);
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.shop_ad_track(_ad_id uuid, _kind text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  UPDATE public.shop_ads
  SET view_count  = view_count  + CASE WHEN _kind = 'view'  THEN 1 ELSE 0 END,
      click_count = click_count + CASE WHEN _kind = 'click' THEN 1 ELSE 0 END
  WHERE id = _ad_id;
$$;

CREATE FUNCTION public.shop_purchases_sync_supplier() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_name text;
BEGIN
  v_name := NULLIF(trim(COALESCE(NEW.supplier_name, '')), '');
  IF v_name IS NULL THEN
    RETURN NEW;
  END IF;

  -- Skip if a matching supplier/mixed party already exists (case-insensitive)
  IF EXISTS (
    SELECT 1 FROM public.parties
     WHERE COALESCE(is_deleted, false) = false
       AND party_type IN ('supplier','mixed')
       AND lower(name) = lower(v_name)
  ) THEN
    -- Optionally fill missing phone on the existing party
    UPDATE public.parties
       SET phone = COALESCE(NULLIF(phone, ''), NEW.supplier_mobile)
     WHERE COALESCE(is_deleted, false) = false
       AND party_type IN ('supplier','mixed')
       AND lower(name) = lower(v_name)
       AND (phone IS NULL OR phone = '')
       AND NEW.supplier_mobile IS NOT NULL;
    RETURN NEW;
  END IF;

  INSERT INTO public.parties (name, party_type, phone, created_by)
  VALUES (v_name, 'supplier', NULLIF(trim(COALESCE(NEW.supplier_mobile,'')), ''), NEW.created_by);

  RETURN NEW;
END $$;

CREATE FUNCTION public.shops_touch_updated() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.soft_delete_record(_table_name text, _record_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF NOT public.is_soft_deletable_table(_table_name) THEN RAISE EXCEPTION 'Table not soft deletable: %', _table_name; END IF;
  EXECUTE format('UPDATE public.%I SET is_deleted=true, deleted_at=now(), deleted_by=$1 WHERE id=$2 AND is_deleted=false', _table_name) USING auth.uid(), _record_id;
END $_$;

CREATE FUNCTION public.spp_seed_opening_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.opening_stock IS NOT NULL AND NEW.opening_stock <> 0 THEN
    INSERT INTO public.salesman_personal_stock_movements
      (salesman_id, product_id, type, qty, unit_cost, note, created_by)
    VALUES
      (NEW.salesman_id, NEW.id, 'opening', NEW.opening_stock, NEW.purchase_price,
       'Opening stock', NEW.salesman_id);
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.start_stock_count_session(_session_id uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_count integer;
BEGIN
  DELETE FROM public.stock_count_items WHERE session_id = _session_id;

  INSERT INTO public.stock_count_items
    (session_id, product_id, barcode, name, category, purchase_price, frozen_qty)
  SELECT _session_id,
         p.id,
         NULLIF(p.barcode,''),
         p.name,
         NULL,
         COALESCE(p.purchase_price, 0),
         COALESCE(p.stock, 0)
  FROM public.shop_products p
  WHERE COALESCE(p.is_deleted, false) = false;

  SELECT count(*) INTO v_count FROM public.stock_count_items WHERE session_id = _session_id;

  UPDATE public.stock_count_sessions
     SET total_products = v_count,
         counted_products = 0,
         updated_at = now()
   WHERE id = _session_id;

  RETURN v_count;
END $$;

CREATE FUNCTION public.stock_count_items_page(_session_id uuid, _limit integer DEFAULT 100, _offset integer DEFAULT 0, _filter text DEFAULT 'all'::text, _search text DEFAULT NULL::text) RETURNS TABLE(id uuid, session_id uuid, product_id uuid, barcode text, name text, category text, purchase_price numeric, frozen_qty numeric, physical_qty numeric, counted_at timestamp with time zone, counted_by uuid, total_count bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_shop uuid;
  v_limit integer := LEAST(GREATEST(COALESCE(_limit, 100), 1), 100);
  v_offset integer := GREATEST(COALESCE(_offset, 0), 0);
  v_filter text := COALESCE(NULLIF(_filter, ''), 'all');
  v_search text := NULLIF(TRIM(COALESCE(_search, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT s.shop_id INTO v_shop
  FROM public.stock_count_sessions s
  WHERE s.id = _session_id AND COALESCE(s.is_deleted, false) = false;

  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.user_can_access_shop(auth.uid(), v_shop) THEN
    RAISE EXCEPTION 'Not authorized for this shop';
  END IF;

  RETURN QUERY
  WITH filtered AS (
    SELECT i.*
    FROM public.stock_count_items i
    WHERE i.session_id = _session_id
      AND (
        v_filter = 'all'
        OR (v_filter = 'counted' AND i.physical_qty IS NOT NULL)
        OR (v_filter = 'not_counted' AND i.physical_qty IS NULL)
        OR (v_filter = 'diff' AND i.physical_qty IS NOT NULL AND i.physical_qty <> i.frozen_qty)
        OR (v_filter = 'pos' AND i.physical_qty IS NOT NULL AND i.physical_qty > i.frozen_qty)
        OR (v_filter = 'neg' AND i.physical_qty IS NOT NULL AND i.physical_qty < i.frozen_qty)
        OR (v_filter = 'nodiff' AND i.physical_qty IS NOT NULL AND i.physical_qty = i.frozen_qty)
      )
      AND (
        v_search IS NULL
        OR i.name ILIKE '%' || v_search || '%'
        OR COALESCE(i.barcode,'') ILIKE '%' || v_search || '%'
      )
  ), counted AS (
    SELECT count(*)::bigint AS n FROM filtered
  )
  SELECT f.id, f.session_id, f.product_id, f.barcode, f.name, f.category, f.purchase_price,
         f.frozen_qty, f.physical_qty, f.counted_at, f.counted_by,
         (SELECT n FROM counted)
  FROM filtered f
  ORDER BY f.name ASC
  LIMIT v_limit OFFSET v_offset;
END $$;

CREATE FUNCTION public.stock_count_summary(_session_id uuid) RETURNS TABLE(total bigint, counted bigint, diff_count bigint, missing_qty numeric, extra_qty numeric, diff_value numeric, prev_total_qty numeric, curr_total_qty numeric, prev_total_value numeric, curr_total_value numeric, extra_products bigint, missing_products bigint, nodiff_products bigint, extra_value numeric, missing_value numeric)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_shop uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT s.shop_id INTO v_shop
  FROM public.stock_count_sessions s
  WHERE s.id = _session_id AND COALESCE(s.is_deleted, false) = false;

  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF NOT public.user_can_access_shop(auth.uid(), v_shop) THEN
    RAISE EXCEPTION 'Not authorized for this shop';
  END IF;

  RETURN QUERY
  SELECT
    COUNT(*)::bigint,
    COUNT(i.physical_qty)::bigint,
    COUNT(*) FILTER (WHERE i.physical_qty IS NOT NULL AND i.physical_qty <> i.frozen_qty)::bigint,
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL AND i.physical_qty < i.frozen_qty THEN i.frozen_qty - i.physical_qty ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL AND i.physical_qty > i.frozen_qty THEN i.physical_qty - i.frozen_qty ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL THEN (i.physical_qty - i.frozen_qty) * COALESCE(i.purchase_price, 0) ELSE 0 END), 0),
    COALESCE(SUM(i.frozen_qty), 0),
    COALESCE(SUM(COALESCE(i.physical_qty, i.frozen_qty)), 0),
    COALESCE(SUM(i.frozen_qty * COALESCE(i.purchase_price, 0)), 0),
    COALESCE(SUM(COALESCE(i.physical_qty, i.frozen_qty) * COALESCE(i.purchase_price, 0)), 0),
    COUNT(*) FILTER (WHERE i.physical_qty IS NOT NULL AND i.physical_qty > i.frozen_qty)::bigint,
    COUNT(*) FILTER (WHERE i.physical_qty IS NOT NULL AND i.physical_qty < i.frozen_qty)::bigint,
    COUNT(*) FILTER (WHERE i.physical_qty IS NOT NULL AND i.physical_qty = i.frozen_qty)::bigint,
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL AND i.physical_qty > i.frozen_qty THEN (i.physical_qty - i.frozen_qty) * COALESCE(i.purchase_price, 0) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN i.physical_qty IS NOT NULL AND i.physical_qty < i.frozen_qty THEN (i.frozen_qty - i.physical_qty) * COALESCE(i.purchase_price, 0) ELSE 0 END), 0)
  FROM public.stock_count_items i
  WHERE i.session_id = _session_id;
END $$;

CREATE FUNCTION public.strip_sale_item_cost() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.items IS NOT NULL AND jsonb_typeof(NEW.items) = 'array' AND NOT public.can_view_cost() THEN
    NEW.items := COALESCE((SELECT jsonb_agg(CASE WHEN jsonb_typeof(e) = 'object' THEN e - 'cost' - 'purchase_price' ELSE e END)
                           FROM jsonb_array_elements(NEW.items) e), '[]'::jsonb);
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.sv2_validate_record() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.sale_amount < 0 THEN
    RAISE EXCEPTION 'Sale amount cannot be negative';
  END IF;
  IF COALESCE(NEW.cash_amount,0) < 0 OR COALESCE(NEW.bank_amount,0) < 0 OR COALESCE(NEW.credit_amount,0) < 0 THEN
    RAISE EXCEPTION 'Payment amounts cannot be negative';
  END IF;
  IF NEW.photo_url IS NULL OR btrim(NEW.photo_url) = '' THEN
    RAISE EXCEPTION 'Camera capture is required';
  END IF;
  IF NEW.lat IS NULL OR NEW.lng IS NULL THEN
    RAISE EXCEPTION 'Current location is required';
  END IF;
  IF NEW.customer_id IS NULL OR NEW.salesman_id IS NULL THEN
    RAISE EXCEPTION 'Customer and salesman are required';
  END IF;
  IF NEW.payment_type NOT IN ('cash','bank','credit','partial','no_sale') THEN
    RAISE EXCEPTION 'Invalid payment type';
  END IF;

  IF NEW.sale_amount = 0 THEN
    NEW.payment_type := 'no_sale';
    NEW.is_zero_sale := true;
    NEW.cash_amount := 0;
    NEW.bank_amount := 0;
    NEW.credit_amount := 0;
    IF NEW.notes IS NULL OR btrim(NEW.notes) = '' THEN
      RAISE EXCEPTION 'No sale was made. Please enter a reason in Notes.';
    END IF;
  ELSE
    NEW.is_zero_sale := false;
    IF NEW.payment_type = 'no_sale' THEN
      RAISE EXCEPTION 'Payment type is required when sale amount is above zero';
    END IF;
    IF round(COALESCE(NEW.cash_amount,0) + COALESCE(NEW.bank_amount,0) + COALESCE(NEW.credit_amount,0), 2)
       <> round(NEW.sale_amount, 2) THEN
      RAISE EXCEPTION 'Payment breakdown must equal the sale amount';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.sync_employee_expense_to_entry() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_note text;
  v_new_entry_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_note := '[EXP:' || COALESCE(NEW.category, 'Other') || '] ' || COALESCE(NEW.note, '');
    INSERT INTO public.employee_entries
      (employee_id, entry_type, amount, txn_date, notes, attachment_url, created_by, kind)
    VALUES
      (NEW.employee_id, 'received', NEW.amount, NEW.txn_date, v_note, NEW.attachment_url,
       COALESCE(NEW.created_by, auth.uid()), 'expense_reimbursement')
    RETURNING id INTO v_new_entry_id;
    NEW.linked_entry_id := v_new_entry_id;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF COALESCE(NEW.is_deleted, false) AND NOT COALESCE(OLD.is_deleted, false) THEN
      IF NEW.linked_entry_id IS NOT NULL THEN
        UPDATE public.employee_entries SET is_deleted = true, deleted_at = now(), deleted_by = auth.uid()
          WHERE id = NEW.linked_entry_id;
      END IF;
    ELSIF NOT COALESCE(NEW.is_deleted, false) AND NEW.linked_entry_id IS NOT NULL THEN
      v_note := '[EXP:' || COALESCE(NEW.category, 'Other') || '] ' || COALESCE(NEW.note, '');
      UPDATE public.employee_entries
        SET amount = NEW.amount,
            txn_date = NEW.txn_date,
            notes = v_note,
            attachment_url = NEW.attachment_url,
            is_deleted = false,
            deleted_at = NULL,
            deleted_by = NULL
        WHERE id = NEW.linked_entry_id;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.linked_entry_id IS NOT NULL THEN
      DELETE FROM public.employee_entries WHERE id = OLD.linked_entry_id;
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION public.sync_employee_to_transactions() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_emp_name text;
  v_txn_type public.txn_type;
  v_prefix text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions WHERE source = 'employee' AND source_ref_id = OLD.id;
    RETURN OLD;
  END IF;

  DELETE FROM public.transactions WHERE source = 'employee' AND source_ref_id = NEW.id;

  IF COALESCE(NEW.is_deleted, false) THEN
    RETURN NEW;
  END IF;

  -- Skip company cash sync for non-cash entries (e.g. expense reimbursement mirrors).
  IF COALESCE(NEW.kind, 'cash') <> 'cash' THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_emp_name FROM public.employees WHERE id = NEW.employee_id;

  IF NEW.entry_type = 'given' THEN
    v_txn_type := 'cash_out';
    v_prefix := 'Employee: ' || COALESCE(v_emp_name,'') || ' (Given)';
  ELSE
    v_txn_type := 'cash_in';
    v_prefix := 'Employee: ' || COALESCE(v_emp_name,'') || ' (Received)';
  END IF;

  IF COALESCE(NEW.notes,'') <> '' THEN
    v_prefix := v_prefix || ' — ' || NEW.notes;
  END IF;

  IF NEW.amount > 0 THEN
    INSERT INTO public.transactions
      (type, amount, payment_method, txn_date, notes, attachment_url, created_by, source, source_ref_id, category)
    VALUES
      (v_txn_type, NEW.amount, 'cash', NEW.txn_date, v_prefix, NEW.attachment_url, NEW.created_by, 'employee', NEW.id, 'Employee');
  END IF;

  RETURN NEW;
END $$;

CREATE FUNCTION public.sync_shop_to_transactions() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_shop_name text;
  v_cashier_name text;
  v_prefix text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions WHERE source = 'shop' AND source_ref_id = OLD.id;
    RETURN OLD;
  END IF;

  DELETE FROM public.transactions WHERE source = 'shop' AND source_ref_id = NEW.id;

  IF COALESCE(NEW.is_deleted, false) THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = NEW.shop_id;
  IF NEW.cashier_id IS NOT NULL THEN
    SELECT name INTO v_cashier_name FROM public.cashiers WHERE id = NEW.cashier_id;
  END IF;

  v_prefix := 'Shop: ' || COALESCE(v_shop_name,'') ||
              CASE WHEN v_cashier_name IS NOT NULL THEN ' / ' || v_cashier_name ELSE '' END ||
              CASE WHEN NEW.notes IS NOT NULL AND NEW.notes <> '' THEN ' — ' || NEW.notes ELSE '' END;

  IF NEW.entry_type = 'sale' THEN
    IF COALESCE(NEW.cash_sale,0) > 0 THEN
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes,
        attachment_url, created_by, source, source_ref_id, category, shop_id, cashier)
      VALUES ('cash_in', NEW.cash_sale, 'cash', NEW.txn_date, v_prefix || ' (Cash Sale)',
        NEW.attachment_url, NEW.created_by, 'shop', NEW.id, 'Shop Sale', NEW.shop_id, v_cashier_name);
    END IF;
  ELSIF NEW.entry_type = 'purchase' THEN
    IF COALESCE(NEW.purchase_amount,0) > 0 THEN
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes,
        attachment_url, created_by, source, source_ref_id, category, shop_id)
      VALUES ('purchase', NEW.purchase_amount, 'cash', NEW.txn_date, v_prefix || ' (Purchase)',
        NEW.attachment_url, NEW.created_by, 'shop', NEW.id, 'Shop Purchase', NEW.shop_id);
    END IF;
  ELSIF NEW.entry_type = 'withdraw' THEN
    IF COALESCE(NEW.withdraw_amount,0) > 0 THEN
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes,
        attachment_url, created_by, source, source_ref_id, category, shop_id)
      VALUES ('bank_withdraw', NEW.withdraw_amount, 'cash', NEW.txn_date, v_prefix || ' (Bank Withdraw)',
        NEW.attachment_url, NEW.created_by, 'shop', NEW.id, 'Bank Withdraw', NEW.shop_id);
    END IF;
  ELSIF NEW.entry_type = 'expense' THEN
    IF COALESCE(NEW.expense_amount,0) > 0 THEN
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes,
        attachment_url, created_by, source, source_ref_id, category, shop_id)
      VALUES ('cash_out', NEW.expense_amount, 'cash', NEW.txn_date, v_prefix || ' (Created from Shop Expense)',
        NEW.attachment_url, NEW.created_by, 'shop', NEW.id, 'Shop Expense', NEW.shop_id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION public.sync_warehouse_to_transactions() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_txn_type public.txn_type;
  v_amount numeric := 0;
  v_should_sync boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions WHERE source = 'warehouse' AND source_ref_id = OLD.id;
    RETURN OLD;
  END IF;

  DELETE FROM public.transactions WHERE source = 'warehouse' AND source_ref_id = NEW.id;

  IF COALESCE(NEW.is_deleted, false) THEN
    RETURN NEW;
  END IF;

  IF NEW.entry_type = 'warehouse_sale' THEN
    v_txn_type := 'cash_in';
    IF NEW.payment_status = 'cash' THEN
      v_amount := NEW.amount; v_should_sync := true;
    ELSIF NEW.payment_status = 'partial' THEN
      v_amount := NEW.paid_amount; v_should_sync := v_amount > 0;
    END IF;
  ELSIF NEW.entry_type = 'warehouse_purchase' THEN
    v_txn_type := 'purchase';
    IF NEW.payment_status = 'cash' THEN
      v_amount := NEW.amount; v_should_sync := true;
    ELSIF NEW.payment_status = 'partial' THEN
      v_amount := NEW.paid_amount; v_should_sync := v_amount > 0;
    END IF;
  ELSIF NEW.entry_type = 'payment_received' THEN
    v_txn_type := 'cash_in'; v_amount := NEW.amount; v_should_sync := v_amount > 0;
  ELSIF NEW.entry_type = 'supplier_payment' THEN
    v_txn_type := 'cash_out'; v_amount := NEW.amount; v_should_sync := v_amount > 0;
  ELSE
    v_should_sync := false;
  END IF;

  IF v_should_sync THEN
    INSERT INTO public.transactions (
      type, amount, payment_method, txn_date, notes,
      attachment_url, created_by, source, source_ref_id, category
    ) VALUES (
      v_txn_type, v_amount, 'cash', NEW.txn_date,
      COALESCE('Warehouse: ' || NEW.party_name ||
        CASE WHEN NEW.notes IS NOT NULL THEN ' — ' || NEW.notes ELSE '' END, NEW.party_name),
      NEW.attachment_url, NEW.created_by, 'warehouse', NEW.id, 'Warehouse Ledger'
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION public.sync_wh_expense_to_transactions() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions WHERE source = 'wholesale_expense' AND source_ref_id = OLD.id;
    DELETE FROM public.pos_payments WHERE wh_expense_id = OLD.id;
    RETURN OLD;
  END IF;
  -- Reverse any previous effect, then apply the current one (atomic within the statement).
  DELETE FROM public.transactions WHERE source = 'wholesale_expense' AND source_ref_id = NEW.id;
  DELETE FROM public.pos_payments WHERE wh_expense_id = NEW.id;
  IF NOT NEW.is_deleted THEN
    IF NEW.paid_from = 'customer' THEN
      INSERT INTO public.pos_payments (customer_id, amount, method, txn_date, notes, kind, created_by, wh_expense_id)
      VALUES (NEW.customer_id, NEW.amount, 'adjustment', NEW.expense_date,
        'W. Expense Adjustment — ' || NEW.category || ' (WEXP-' || upper(left(NEW.id::text, 8)) || ')',
        'payment_in', NEW.created_by, NEW.id);
    ELSE
      INSERT INTO public.transactions (type, amount, payment_method, txn_date, notes, created_by,
        source, source_ref_id, category, subcategory)
      VALUES ('expense', NEW.amount, NEW.payment_method, NEW.expense_date,
        'Wholesale expense — ' || NEW.category || COALESCE(' — ' || NULLIF(NEW.bank_account,''), '') || COALESCE(' — ' || NULLIF(NEW.notes,''), ''),
        NEW.created_by, 'wholesale_expense', NEW.id, 'Wholesale Expense', NEW.category);
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.trace_cash(_handover_id uuid) RETURNS TABLE(level integer, id uuid, from_user uuid, to_user uuid, amount numeric, status public.cash_handover_status, day_date date, parent_handover_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH RECURSIVE chain AS (
    SELECT 0 AS level, h.id, h.from_user, h.to_user, h.amount, h.status,
           h.day_date, h.parent_handover_id
    FROM public.cash_handovers h WHERE h.id = _handover_id
    UNION ALL
    SELECT c.level + 1, h.id, h.from_user, h.to_user, h.amount, h.status,
           h.day_date, h.parent_handover_id
    FROM public.cash_handovers h
    JOIN chain c ON h.id = c.parent_handover_id
  )
  SELECT * FROM chain ORDER BY level;
$$;

CREATE FUNCTION public.update_public_shop_order(_order_id uuid, _customer_mobile text, _items jsonb, _total numeric, _notes text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_status public.shop_order_status;
  v_mobile text;
  v_name text;
  v_address text;
BEGIN
  IF _order_id IS NULL OR _customer_mobile IS NULL OR length(trim(_customer_mobile)) = 0 THEN
    RAISE EXCEPTION 'Invalid request';
  END IF;

  SELECT status, customer_mobile, customer_name, customer_address
    INTO v_status, v_mobile, v_name, v_address
  FROM public.shop_orders
  WHERE id = _order_id AND COALESCE(is_deleted,false) = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF regexp_replace(coalesce(v_mobile,''), '\D', '', 'g')
     <> regexp_replace(trim(_customer_mobile), '\D', '', 'g')
     OR length(regexp_replace(trim(_customer_mobile), '\D', '', 'g')) = 0 THEN
    RAISE EXCEPTION 'Mobile number does not match';
  END IF;

  IF v_status <> 'pending'::public.shop_order_status THEN
    RAISE EXCEPTION 'This order can no longer be edited';
  END IF;

  -- Reuse existing validator (validates item shape, totals, product visibility)
  IF NOT public.is_valid_public_shop_order(
    v_name,
    v_mobile,
    v_address,
    _items,
    _total,
    'pending'::public.shop_order_status,
    _notes,
    NULL,
    false
  ) THEN
    RAISE EXCEPTION 'Invalid order details';
  END IF;

  UPDATE public.shop_orders
    SET items = _items,
        total = _total,
        notes = NULLIF(trim(coalesce(_notes,'')), ''),
        admin_notes = CASE
          WHEN admin_notes IS NULL OR admin_notes = '' THEN '[Customer edited ' || to_char(now(),'YYYY-MM-DD HH24:MI') || ']'
          ELSE admin_notes || E'\n[Customer edited ' || to_char(now(),'YYYY-MM-DD HH24:MI') || ']'
        END,
        updated_at = now()
  WHERE id = _order_id;
END;
$$;

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE FUNCTION public.user_can_access_shop(_user uuid, _shop_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _user IS NOT NULL AND (
    CASE WHEN public.rba_controlled(_user)
      THEN public.rba_shop_ok(_user, _shop_id)
    ELSE (
      public.has_role(_user, 'admin'::public.app_role)
      OR public.has_role(_user, 'manager'::public.app_role)
      OR _shop_id IS NULL
      OR EXISTS (SELECT 1 FROM public.user_shop_access usa WHERE usa.user_id = _user AND usa.shop_id = _shop_id)
    ) END)
$$;

CREATE FUNCTION public.user_has_any_shop(_uid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.has_role(_uid, 'admin') OR EXISTS (SELECT 1 FROM public.shops s WHERE public.user_can_access_shop(_uid, s.id))
$$;

CREATE FUNCTION public.vault_add_version(_doc uuid, _file_path text, _file_name text, _mime text, _issue date, _expiry date, _cost numeric, _notes text, _label text, _kind text, _create_txn boolean, _txn_method text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_id uuid; v_name text; v_shop uuid; v_by uuid; v_ok boolean;
BEGIN
  IF NOT public.vault_doc_visible(_doc) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF public.rba_controlled(auth.uid()) THEN
    SELECT shop_id, created_by INTO v_shop, v_by FROM public.vault_documents WHERE id = _doc;
    IF _kind = 'initial' THEN
      v_ok := public.vault_rba_doc_ok('important_papers.documents.create', v_shop, v_by)
           OR public.vault_rba_doc_ok('important_papers.attachment.upload', v_shop, v_by);
    ELSIF _kind = 'renewal' THEN
      v_ok := public.vault_rba_doc_ok('important_papers.documents.edit', v_shop, v_by, true);
    ELSE
      v_ok := public.vault_rba_doc_ok('important_papers.attachment.replace', v_shop, v_by);
    END IF;
    IF NOT v_ok THEN
      RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501';
    END IF;
  ELSIF NOT (public.vault_can('edit_documents') OR (_kind = 'initial' AND public.vault_can('add_documents'))) THEN
    RAISE EXCEPTION 'You are not allowed to update documents';
  END IF;
  IF _create_txn AND COALESCE(_cost,0) > 0 AND NOT public.vault_can('add_transactions') THEN
    RAISE EXCEPTION 'You are not allowed to add transactions';
  END IF;
  UPDATE public.vault_document_versions SET is_current = false WHERE document_id = _doc AND is_current;
  INSERT INTO public.vault_document_versions(document_id, version_label, file_path, file_name, mime, issue_date, expiry_date, renewal_cost, notes, is_current, kind)
  VALUES (_doc, _label, _file_path, _file_name, _mime, _issue, _expiry, _cost, _notes, true, COALESCE(_kind,'upload'))
  RETURNING id INTO v_id;
  IF _kind = 'renewal' THEN
    UPDATE public.vault_documents SET issue_date = COALESCE(_issue, issue_date), expiry_date = _expiry,
      renewal_date = CURRENT_DATE, renewal_fee_pending = false
    WHERE id = _doc;
    SELECT name INTO v_name FROM public.vault_documents WHERE id = _doc;
    IF _create_txn AND COALESCE(_cost,0) > 0 THEN
      INSERT INTO public.vault_transactions(title, amount, txn_date, payment_method, document_id, version_id, notes)
      VALUES (v_name || ' Renewal Fee', _cost, CURRENT_DATE, COALESCE(_txn_method,'cash'), _doc, v_id, _notes);
    END IF;
  END IF;
  IF _kind <> 'initial' THEN
    INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
    VALUES ('vault_documents', _doc, CASE WHEN _kind='renewal' THEN 'renew' ELSE 'new_version' END,
            jsonb_build_object('file', _file_name, 'issue_date', _issue, 'expiry_date', _expiry, 'cost', _cost), auth.uid());
  END IF;
  RETURN v_id;
END $$;

CREATE FUNCTION public.vault_can(_cap text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.vault_is_admin()
    OR CASE WHEN public.rba_controlled(auth.uid()) THEN
      public.rba_has(auth.uid(), public.rba_vault_key(_cap))
      OR (_cap IN ('edit_documents','delete_documents') AND public.rba_has(auth.uid(), public.rba_vault_key(_cap)||'_own'))
      OR (_cap = 'add_documents' AND public.rba_has(auth.uid(), 'important_papers.attachment.upload'))
      OR (_cap = 'edit_documents' AND public.rba_has(auth.uid(), 'important_papers.attachment.replace'))
    ELSE EXISTS (
      SELECT 1 FROM public.app_settings s, public.user_roles ur
      WHERE s.id = 1 AND ur.user_id = auth.uid()
        AND COALESCE(s.vault_permissions->_cap, '[]'::jsonb) ? ur.role::text
    ) END
  );
$$;

CREATE FUNCTION public.vault_doc_visible(_doc uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.vault_can('view') AND EXISTS (
    SELECT 1 FROM public.vault_documents d WHERE d.id = _doc
      AND public.vault_rba_doc_ok('important_papers.documents.view', d.shop_id, d.created_by, true)
      AND (NOT d.is_sensitive OR public.vault_can('view_sensitive') OR d.created_by = auth.uid()
        OR auth.uid() = ANY(d.allowed_users)
        OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text = ANY(d.allowed_roles))));
$$;

CREATE FUNCTION public.vault_is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));
$$;

CREATE FUNCTION public.vault_log_event(_doc uuid, _action text, _info jsonb DEFAULT '{}'::jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_shop uuid; v_by uuid;
BEGIN
  IF NOT public.vault_doc_visible(_doc) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _action NOT IN ('download','share','preview') THEN RAISE EXCEPTION 'Invalid action'; END IF;
  SELECT shop_id, created_by INTO v_shop, v_by FROM public.vault_documents WHERE id = _doc;
  IF _action = 'download' AND NOT (public.vault_can('download') AND public.vault_rba_doc_ok('important_papers.documents.download', v_shop, v_by)) THEN RAISE EXCEPTION 'You are not allowed to download documents'; END IF;
  IF _action = 'share' AND NOT (public.vault_can('share') AND public.vault_rba_doc_ok('important_papers.documents.share', v_shop, v_by)) THEN RAISE EXCEPTION 'You are not allowed to share documents'; END IF;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('vault_documents', _doc, _action, _info, auth.uid());
END $$;

CREATE FUNCTION public.vault_log_insert() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES (TG_TABLE_NAME, NEW.id, 'create', to_jsonb(NEW), auth.uid());
  RETURN NEW;
END $$;

CREATE FUNCTION public.vault_rba_doc_ok(_key text, _shop uuid, _created_by uuid, _ownable boolean DEFAULT false) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT NOT public.rba_controlled(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id
    WHERE ur.user_id=auth.uid() AND ur.status='active'
      AND (rp.permission_key=_key OR (_ownable AND rp.permission_key=_key||'_own' AND _created_by IS NOT NULL AND _created_by=auth.uid()))
      AND (_shop IS NULL OR ur.shop_scope='all_view'
           OR (ur.shop_scope='specific' AND EXISTS (SELECT 1 FROM public.rba_role_shop_scope s WHERE s.user_role_id=ur.id AND s.shop_id=_shop))))
$$;

CREATE FUNCTION public.vault_row_visible(_sensitive boolean, _created_by uuid, _users uuid[], _roles text[]) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.vault_can('view') AND (
    NOT COALESCE(_sensitive,false) OR public.vault_can('view_sensitive') OR _created_by = auth.uid()
    OR auth.uid() = ANY(COALESCE(_users,'{}'))
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text = ANY(COALESCE(_roles,'{}')))
  );
$$;

CREATE FUNCTION public.vault_touch() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_meta boolean; v_file_ok boolean;
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
  IF TG_TABLE_NAME = 'vault_documents' THEN
    IF public.rba_controlled(auth.uid()) THEN
      IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN RAISE EXCEPTION 'You don''t have permission to perform this action.' USING ERRCODE='42501'; END IF;
      IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted THEN
        IF NOT public.vault_rba_doc_ok('important_papers.documents.delete', OLD.shop_id, OLD.created_by, true) THEN
          RAISE EXCEPTION 'You are not allowed to delete documents' USING ERRCODE='42501'; END IF;
      ELSE
        v_meta := (to_jsonb(NEW) - ARRAY['updated_at','updated_by','issue_date','expiry_date','renewal_date','renewal_fee_pending'])
              IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['updated_at','updated_by','issue_date','expiry_date','renewal_date','renewal_fee_pending']);
        v_file_ok := public.vault_rba_doc_ok('important_papers.attachment.replace', OLD.shop_id, OLD.created_by)
              OR public.vault_rba_doc_ok('important_papers.attachment.upload', OLD.shop_id, OLD.created_by);
        IF (v_meta OR NOT v_file_ok) AND NOT (public.vault_rba_doc_ok('important_papers.documents.edit', OLD.shop_id, OLD.created_by, true)
                AND public.vault_rba_doc_ok('important_papers.documents.edit', NEW.shop_id, OLD.created_by, true)) THEN
          RAISE EXCEPTION 'You are not allowed to edit documents' USING ERRCODE='42501'; END IF;
      END IF;
    ELSE
      IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted AND NOT public.vault_can('delete_documents') THEN
        RAISE EXCEPTION 'You are not allowed to delete documents';
      END IF;
      IF NEW.is_deleted IS NOT DISTINCT FROM OLD.is_deleted AND auth.uid() IS NOT NULL AND NOT public.vault_can('edit_documents') THEN
        RAISE EXCEPTION 'You are not allowed to edit documents';
      END IF;
    END IF;
    IF NEW.is_archived AND NOT OLD.is_archived THEN NEW.archived_at := now(); NEW.archived_by := auth.uid(); END IF;
    IF NOT NEW.is_archived THEN NEW.archived_at := NULL; NEW.archived_by := NULL; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.verify_erp_login(_identifier text, _password text) RETURNS TABLE(user_id uuid, email text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF _identifier IS NULL OR length(trim(_identifier)) = 0 OR _password IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p.id, p.email
  FROM public.profiles p
  JOIN public.erp_user_credentials c ON c.user_id = p.id
  WHERE COALESCE(p.is_disabled, false) = false
    AND (
      lower(p.email) = lower(trim(_identifier))
      OR lower(p.username) = lower(trim(_identifier))
      OR p.mobile = trim(_identifier)
      OR (
        length(regexp_replace(trim(_identifier), '\D', '', 'g')) > 0
        AND regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = regexp_replace(trim(_identifier), '\D', '', 'g')
      )
    )
    AND c.password_hash = extensions.crypt(_password, c.password_hash)
  LIMIT 1;
END;
$$;

CREATE FUNCTION public.website_settings_touch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.wh_customer_due(_customer uuid, _exclude_expense uuid DEFAULT NULL::uuid) RETURNS numeric
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT opening_due FROM pos_customers WHERE id = _customer), 0)
       + COALESCE((SELECT sum(due_amount) FROM shop_sales WHERE customer_id = _customer AND NOT is_deleted AND status <> 'cancelled'), 0)
       - COALESCE((SELECT sum(amount) FROM pos_payments WHERE customer_id = _customer AND kind = 'payment_in'
                    AND (wh_expense_id IS NULL OR _exclude_expense IS NULL OR wh_expense_id <> _exclude_expense)), 0)
$$;

CREATE FUNCTION public.wh_expense_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE d numeric;
BEGIN
  IF public.sd_is_restricted(auth.uid()) AND NOT public.sd_can('allow_expense') THEN
    RAISE EXCEPTION 'Permission denied: you are not allowed to create expenses';
  END IF;
  IF TG_OP = 'INSERT' AND public.sd_is_restricted(auth.uid())
     AND NEW.expense_date < CURRENT_DATE AND NOT public.sd_can('allow_backdated') THEN
    RAISE EXCEPTION 'Permission denied: backdated expenses are not allowed';
  END IF;
  IF NEW.paid_from = 'customer' THEN
    IF NEW.customer_id IS NULL THEN RAISE EXCEPTION 'Select a customer for this expense.'; END IF;
    NEW.payment_method := 'other';
    NEW.bank_account := NULL;
    IF NOT NEW.is_deleted THEN
      d := public.wh_customer_due(NEW.customer_id, NEW.id);
      IF d <= 0 THEN RAISE EXCEPTION 'No outstanding due available: this customer currently has no outstanding due to adjust.'; END IF;
      IF NEW.amount > d THEN RAISE EXCEPTION 'Expense amount cannot exceed the customer''s outstanding due (maximum %).', round(d, 2); END IF;
    END IF;
  ELSE
    NEW.customer_id := NULL;
    NEW.payment_method := NEW.paid_from::pay_method;
    IF NEW.paid_from = 'cash' THEN NEW.bank_account := NULL; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE FUNCTION public.zatca_invoice_before_insert() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE o public.zatca_invoices; credited bigint; st public.invoice_settings; yr text; n bigint;
BEGIN
  SELECT * INTO st FROM public.invoice_settings WHERE id = 1;
  yr := CASE WHEN coalesce(st.year_in_number,false) THEN to_char(now() AT TIME ZONE 'Asia/Riyadh','YYYY') || '-' ELSE '' END;
  NEW.icv := nextval('public.zatca_icv_seq');
  NEW.uuid := gen_random_uuid();
  NEW.invoice_hash := NULL; NEW.signed_xml := NULL; NEW.previous_hash := NULL;
  NEW.zatca_status := 'ready_for_validation'; NEW.zatca_response := NULL; NEW.submitted_at := NULL;
  IF NEW.doc_type = 'invoice' THEN
    NEW.original_invoice_id := NULL;
    n := nextval('public.zatca_inv_no_seq');
    NEW.invoice_number := coalesce(st.inv_prefix,'INV-') || yr || lpad(n::text, coalesce(st.number_digits,6), '0');
  ELSE
    IF NEW.original_invoice_id IS NULL THEN RAISE EXCEPTION 'A credit or debit note must reference an original invoice.'; END IF;
    SELECT * INTO o FROM public.zatca_invoices WHERE id = NEW.original_invoice_id;
    IF NOT FOUND OR o.doc_type <> 'invoice' THEN RAISE EXCEPTION 'Original invoice not found.'; END IF;
    IF coalesce(btrim(NEW.note_reason),'') = '' THEN RAISE EXCEPTION 'A reason is required for credit and debit notes.'; END IF;
    NEW.invoice_type := o.invoice_type; NEW.sale_id := o.sale_id; NEW.seller := o.seller; NEW.buyer := o.buyer;
    IF coalesce((NEW.totals->>'total')::bigint,0) <= 0 THEN RAISE EXCEPTION 'Note amount must be more than zero.'; END IF;
    IF NEW.doc_type = 'credit' THEN
      SELECT coalesce(sum((totals->>'total')::bigint),0) INTO credited FROM public.zatca_invoices
        WHERE original_invoice_id = o.id AND doc_type = 'credit';
      IF credited + (NEW.totals->>'total')::bigint > (o.totals->>'total')::bigint
         + coalesce((SELECT sum((totals->>'total')::bigint) FROM public.zatca_invoices WHERE original_invoice_id=o.id AND doc_type='debit'),0) THEN
        RAISE EXCEPTION 'Total credit would be more than the remaining invoice value.';
      END IF;
      IF NOT coalesce(st.allow_partial_credit, true) AND credited + (NEW.totals->>'total')::bigint <> (o.totals->>'total')::bigint THEN
        RAISE EXCEPTION 'Partial credit notes are turned off in Invoice Settings. Credit the full remaining amount.';
      END IF;
      n := nextval('public.zatca_cn_no_seq');
      NEW.invoice_number := coalesce(st.cn_prefix,'CN-') || yr || lpad(n::text, coalesce(st.number_digits,6), '0');
    ELSE
      n := nextval('public.zatca_dn_no_seq');
      NEW.invoice_number := coalesce(st.dn_prefix,'DN-') || yr || lpad(n::text, coalesce(st.number_digits,6), '0');
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.zatca_invoice_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Issued invoices cannot be deleted. Issue a credit note instead.'; END IF;
  IF NEW.uuid <> OLD.uuid OR NEW.icv <> OLD.icv OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number
     OR NEW.invoice_type <> OLD.invoice_type OR NEW.doc_type <> OLD.doc_type
     OR NEW.issued_at <> OLD.issued_at OR NEW.seller <> OLD.seller OR NEW.buyer <> OLD.buyer
     OR NEW.lines <> OLD.lines OR NEW.totals <> OLD.totals OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
     OR NEW.original_invoice_id IS DISTINCT FROM OLD.original_invoice_id
     OR NEW.note_reason IS DISTINCT FROM OLD.note_reason OR NEW.display IS DISTINCT FROM OLD.display THEN
    RAISE EXCEPTION 'Issued invoices cannot be changed. Issue a credit or debit note instead.';
  END IF;
  IF OLD.invoice_hash IS NOT NULL AND (NEW.invoice_hash IS DISTINCT FROM OLD.invoice_hash
     OR NEW.previous_hash IS DISTINCT FROM OLD.previous_hash OR NEW.qr_tlv IS DISTINCT FROM OLD.qr_tlv) THEN
    RAISE EXCEPTION 'Invoice hash, chain and QR are permanent once generated.';
  END IF;
  IF OLD.signed_xml IS NOT NULL AND OLD.zatca_status IN ('cleared','reported','warning')
     AND NEW.signed_xml IS DISTINCT FROM OLD.signed_xml THEN
    RAISE EXCEPTION 'Accepted electronic documents cannot be replaced.';
  END IF;
  IF OLD.zatca_status IN ('cleared','reported','warning') AND NEW.zatca_status <> OLD.zatca_status THEN
    RAISE EXCEPTION 'ZATCA-accepted documents keep their status.';
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE public.ai_scans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    file_url text,
    file_type text,
    raw_text text,
    extracted jsonb,
    status text DEFAULT 'draft'::text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE public.app_admin_operation_attempts (
    user_id uuid NOT NULL,
    failed_count integer DEFAULT 0 NOT NULL,
    last_failed_at timestamp with time zone,
    locked_until timestamp with time zone
);

CREATE TABLE public.app_operation_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    module text NOT NULL,
    action text NOT NULL,
    status text DEFAULT 'success'::text NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.app_settings (
    id integer DEFAULT 1 NOT NULL,
    currency text DEFAULT 'SAR'::text NOT NULL,
    opening_warehouse_balance numeric DEFAULT 0 NOT NULL,
    opening_stock_value numeric DEFAULT 0 NOT NULL,
    opening_cash_received numeric DEFAULT 0 NOT NULL,
    opening_due_receivable numeric DEFAULT 0 NOT NULL,
    opening_supplier_payable numeric DEFAULT 0 NOT NULL,
    opening_bank_balance numeric DEFAULT 0 NOT NULL,
    opening_company_balance numeric DEFAULT 0 NOT NULL,
    cf_require_attachment boolean DEFAULT false NOT NULL,
    store_whatsapp text,
    stock_validation_mode text DEFAULT 'allow_negative'::text NOT NULL,
    salesman_request_show_oos boolean DEFAULT true NOT NULL,
    sales_delivery_permissions jsonb DEFAULT '{}'::jsonb NOT NULL,
    vault_permissions jsonb DEFAULT '{}'::jsonb NOT NULL,
    presentation_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT app_settings_id_check CHECK ((id = 1)),
    CONSTRAINT app_settings_stock_validation_mode_chk CHECK ((stock_validation_mode = ANY (ARRAY['block'::text, 'allow_negative'::text])))
);

CREATE TABLE public.app_user_connections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    connector_id text NOT NULL,
    connection_key_ciphertext text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.app_user_preferences (
    user_id uuid NOT NULL,
    preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.cash_flow_cash_in (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid,
    day_date date DEFAULT CURRENT_DATE NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    source text,
    notes text,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    recipient_user_id uuid,
    CONSTRAINT cash_flow_cash_in_amount_check CHECK ((amount >= (0)::numeric))
);

CREATE TABLE public.cash_flow_day_locks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid,
    day_date date NOT NULL,
    is_locked boolean DEFAULT true NOT NULL,
    locked_by uuid,
    locked_at timestamp with time zone DEFAULT now() NOT NULL,
    unlocked_by uuid,
    unlocked_at timestamp with time zone,
    notes text
);

CREATE TABLE public.cash_flow_purchases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid,
    day_date date DEFAULT CURRENT_DATE NOT NULL,
    company text NOT NULL,
    cash_amount numeric DEFAULT 0 NOT NULL,
    due_amount numeric DEFAULT 0 NOT NULL,
    credit_amount numeric DEFAULT 0 NOT NULL,
    notes text,
    attachment_url text,
    verify_status public.cf_verify_status DEFAULT 'pending'::public.cf_verify_status NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    reject_reason text,
    cash_in_ref uuid,
    purchaser uuid,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    ocr_confidence text,
    ocr_meta jsonb,
    CONSTRAINT cash_flow_purchases_cash_amount_check CHECK ((cash_amount >= (0)::numeric)),
    CONSTRAINT cash_flow_purchases_credit_amount_check CHECK ((credit_amount >= (0)::numeric)),
    CONSTRAINT cash_flow_purchases_due_amount_check CHECK ((due_amount >= (0)::numeric))
);

CREATE TABLE public.cash_handovers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    from_user uuid NOT NULL,
    to_user uuid NOT NULL,
    shop_id uuid,
    amount numeric NOT NULL,
    purpose text,
    notes text,
    attachment_url text,
    status public.cash_handover_status DEFAULT 'pending'::public.cash_handover_status NOT NULL,
    parent_handover_id uuid,
    day_date date DEFAULT CURRENT_DATE NOT NULL,
    reject_reason text,
    accepted_at timestamp with time zone,
    rejected_at timestamp with time zone,
    closed_at timestamp with time zone,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    CONSTRAINT cash_handovers_amount_check CHECK ((amount > (0)::numeric))
);

CREATE TABLE public.cash_in_hand_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    snapshot_date date NOT NULL,
    cash_in_hand numeric DEFAULT 0 NOT NULL,
    cash_in_app numeric DEFAULT 0 NOT NULL,
    difference numeric DEFAULT 0 NOT NULL,
    holders jsonb,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.cash_returns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    from_user uuid NOT NULL,
    to_user uuid,
    related_handover_id uuid,
    shop_id uuid,
    amount numeric NOT NULL,
    notes text,
    attachment_url text,
    day_date date DEFAULT CURRENT_DATE NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    CONSTRAINT cash_returns_amount_check CHECK ((amount > (0)::numeric))
);

CREATE TABLE public.cashiers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid NOT NULL,
    name text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    txn_type text NOT NULL,
    icon text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    CONSTRAINT categories_txn_type_check CHECK ((txn_type = ANY (ARRAY['cash_in'::text, 'cash_out'::text])))
);

CREATE TABLE public.cf_activity_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    action text NOT NULL,
    target_table text,
    target_id uuid,
    meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    actor uuid DEFAULT auth.uid() NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.cf_closing_proofs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    day_date date NOT NULL,
    shop_id uuid,
    storage_path text NOT NULL,
    mime text,
    notes text,
    uploaded_by uuid NOT NULL,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.cf_purchase_attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchase_id uuid NOT NULL,
    storage_path text NOT NULL,
    mime text,
    kind text DEFAULT 'receipt'::text,
    notes text,
    uploaded_by uuid DEFAULT auth.uid() NOT NULL,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.company_aliases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    alias text NOT NULL,
    alias_normalized text NOT NULL,
    canonical text NOT NULL,
    usage_count integer DEFAULT 1 NOT NULL,
    source text DEFAULT 'manual'::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.company_opening_balances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month date NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    notes text,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.company_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    txn_type text NOT NULL,
    category text NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    notes text,
    attachment_url text,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    CONSTRAINT company_transactions_txn_type_check CHECK ((txn_type = ANY (ARRAY['income'::text, 'expense'::text])))
);

CREATE TABLE public.daily_closings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    closing_date date NOT NULL,
    opening_cash numeric DEFAULT 0 NOT NULL,
    cash_sale numeric DEFAULT 0 NOT NULL,
    withdraw numeric DEFAULT 0 NOT NULL,
    purchase numeric DEFAULT 0 NOT NULL,
    expense numeric DEFAULT 0 NOT NULL,
    expected_cash numeric DEFAULT 0 NOT NULL,
    counted_cash numeric DEFAULT 0 NOT NULL,
    difference numeric DEFAULT 0 NOT NULL,
    status text DEFAULT 'matched'::text NOT NULL,
    notes text,
    holders jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    distribution jsonb DEFAULT '[]'::jsonb NOT NULL,
    distribution_total numeric DEFAULT 0 NOT NULL
);

CREATE TABLE public.employee_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    entry_type public.employee_entry_type NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    notes text,
    attachment_url text,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    kind text DEFAULT 'cash'::text NOT NULL,
    CONSTRAINT employee_entries_amount_check CHECK ((amount >= (0)::numeric))
);

CREATE TABLE public.employee_expense_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid
);

CREATE TABLE public.employee_expenses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    user_id uuid,
    amount numeric NOT NULL,
    category text,
    note text NOT NULL,
    attachment_url text,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    linked_entry_id uuid,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    kind text DEFAULT 'expense'::text NOT NULL,
    status text DEFAULT 'verified'::text NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    CONSTRAINT employee_expenses_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT employee_expenses_kind_category_chk CHECK (((kind = 'deposit'::text) OR ((category IS NOT NULL) AND (length(btrim(category)) > 0)))),
    CONSTRAINT employee_expenses_kind_chk CHECK ((kind = ANY (ARRAY['expense'::text, 'deposit'::text]))),
    CONSTRAINT employee_expenses_status_chk CHECK ((status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text])))
);

CREATE TABLE public.employee_wallets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.employees (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    shop_id uuid,
    shop_name text,
    mobile text,
    iqama text,
    notes text,
    attachment_url text,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    monthly_salary numeric DEFAULT 0 NOT NULL,
    user_id uuid,
    status text DEFAULT 'active'::text NOT NULL,
    CONSTRAINT employees_status_check CHECK ((status = ANY (ARRAY['active'::text, 'inactive'::text])))
);

CREATE TABLE public.entity_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid NOT NULL,
    action text NOT NULL,
    changes jsonb DEFAULT '{}'::jsonb NOT NULL,
    changed_by uuid,
    changed_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.entry_warning_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    user_name text,
    shop_id uuid,
    shop_name text,
    transaction_type text NOT NULL,
    warning_type text NOT NULL,
    action_taken text NOT NULL,
    existing_entry_id uuid,
    new_entry_id uuid,
    txn_date date,
    cashier_id uuid,
    amount numeric,
    meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.erp_user_credentials (
    user_id uuid NOT NULL,
    password_hash text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid
);

CREATE TABLE public.gs_oauth_pending (
    user_id uuid NOT NULL,
    nonce_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL
);

CREATE TABLE public.gs_report_delivery_tickets (
    token_hash text NOT NULL,
    user_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone
);

CREATE TABLE public.gs_sync_jobs (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    source_table text NOT NULL,
    record_id text NOT NULL,
    transaction_number text,
    operation text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    auto_retry boolean DEFAULT true NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    lease_id uuid,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    error_status integer,
    error_code text,
    spreadsheet_id text,
    worksheet_name text,
    first_failed_at timestamp with time zone,
    last_attempt_at timestamp with time zone,
    CONSTRAINT gs_sync_jobs_operation_check CHECK ((operation = ANY (ARRAY['Create'::text, 'Update'::text, 'Delete'::text, 'Initial'::text]))),
    CONSTRAINT gs_sync_jobs_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'successful'::text, 'failed'::text])))
);

ALTER TABLE public.gs_sync_jobs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.gs_sync_jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.gs_sync_sources (
    table_name text NOT NULL,
    title text NOT NULL,
    columns text[] NOT NULL,
    key_column text NOT NULL
);

CREATE TABLE public.gs_sync_targets (
    user_id uuid NOT NULL,
    spreadsheet_id text,
    spreadsheet_title text,
    account_email text,
    enabled boolean DEFAULT false NOT NULL,
    paused boolean DEFAULT false NOT NULL,
    reconnect_required boolean DEFAULT false NOT NULL,
    last_success_at timestamp with time zone,
    last_attempt_at timestamp with time zone,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    lease_id uuid,
    lease_until timestamp with time zone,
    initial_requested boolean DEFAULT false NOT NULL,
    initial_completed boolean DEFAULT false NOT NULL,
    initial_source integer DEFAULT 0 NOT NULL,
    initial_cursor text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sync_create boolean DEFAULT true NOT NULL,
    sync_update boolean DEFAULT true NOT NULL,
    sync_delete boolean DEFAULT true NOT NULL,
    sync_immediate boolean DEFAULT true NOT NULL,
    report_only boolean DEFAULT false NOT NULL,
    report_revision bigint DEFAULT 0 NOT NULL,
    wholesale_summary_enabled boolean DEFAULT false NOT NULL,
    stock_inventory_enabled boolean DEFAULT false NOT NULL
);

CREATE TABLE public.inventory_layers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    owner_type text NOT NULL,
    owner_id uuid,
    purchase_date timestamp with time zone DEFAULT now() NOT NULL,
    unit_cost numeric DEFAULT 0 NOT NULL,
    original_qty numeric NOT NULL,
    available_qty numeric NOT NULL,
    source_type text NOT NULL,
    source_ref_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_layers_owner_type_check CHECK ((owner_type = ANY (ARRAY['shop'::text, 'salesman'::text])))
);

CREATE TABLE public.inventory_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    layer_id uuid,
    product_id uuid NOT NULL,
    owner_type text NOT NULL,
    owner_id uuid,
    qty numeric NOT NULL,
    unit_cost numeric DEFAULT 0 NOT NULL,
    running_available numeric,
    ref_type text NOT NULL,
    ref_id uuid,
    ref_line_key text,
    shortage boolean DEFAULT false NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.invoice_settings (
    id integer DEFAULT 1 NOT NULL,
    inv_prefix text DEFAULT 'INV-'::text NOT NULL,
    cn_prefix text DEFAULT 'CN-'::text NOT NULL,
    dn_prefix text DEFAULT 'DN-'::text NOT NULL,
    number_digits integer DEFAULT 6 NOT NULL,
    year_in_number boolean DEFAULT false NOT NULL,
    a4 jsonb DEFAULT '{"col_vat": true, "col_unit": true, "show_bank": true, "show_logo": true, "show_email": true, "show_phone": true, "show_stamp": false, "show_terms": true, "col_taxable": true, "col_vat_pct": true, "footer_text": "", "qr_position": "left", "show_name_ar": true, "show_website": false, "show_signature": false, "show_instructions": true}'::jsonb NOT NULL,
    payment_terms_days integer DEFAULT 0 NOT NULL,
    payment_instructions text,
    bank_name text,
    bank_account_name text,
    iban text,
    default_note text,
    default_terms text,
    credit_reasons text[] DEFAULT ARRAY['Goods returned'::text, 'Invoice cancellation'::text, 'Price reduction'::text, 'Correction of invoiced amount'::text] NOT NULL,
    debit_reasons text[] DEFAULT ARRAY['Additional quantity'::text, 'Price correction'::text, 'Additional consideration'::text, 'Correction of invoiced amount'::text] NOT NULL,
    allow_partial_credit boolean DEFAULT true NOT NULL,
    auto_submit boolean DEFAULT false NOT NULL,
    failure_alert boolean DEFAULT true NOT NULL,
    cert_expiry_warning boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    default_format text DEFAULT 'am80'::text NOT NULL,
    show_footer boolean DEFAULT true NOT NULL,
    footer_text text,
    footer_show_phone boolean DEFAULT true NOT NULL,
    footer_show_email boolean DEFAULT true NOT NULL,
    footer_show_website boolean DEFAULT false NOT NULL,
    footer_show_bank boolean DEFAULT true NOT NULL,
    footer_show_terms boolean DEFAULT true NOT NULL,
    footer_show_instructions boolean DEFAULT true NOT NULL,
    footer_show_signature boolean DEFAULT false NOT NULL,
    footer_show_stamp boolean DEFAULT false NOT NULL,
    show_old_balance boolean DEFAULT true NOT NULL,
    show_total_outstanding boolean DEFAULT true NOT NULL,
    old_balance_label text DEFAULT 'Previous Balance'::text NOT NULL,
    outstanding_label text DEFAULT 'Total Outstanding'::text NOT NULL,
    a4_columns jsonb DEFAULT '[{"on": true, "key": "no"}, {"on": true, "key": "name"}, {"on": false, "key": "sku"}, {"on": false, "key": "description"}, {"on": true, "key": "qty"}, {"on": false, "key": "unit"}, {"on": true, "key": "unit_price"}, {"on": false, "key": "discount"}, {"on": true, "key": "taxable"}, {"on": true, "key": "vat_pct"}, {"on": true, "key": "vat"}, {"on": true, "key": "total"}]'::jsonb NOT NULL,
    am80_fields jsonb DEFAULT '[{"on": true, "key": "name"}, {"on": false, "key": "sku"}, {"on": true, "key": "qty"}, {"on": true, "key": "unit_price"}, {"on": false, "key": "vat"}, {"on": true, "key": "total"}]'::jsonb NOT NULL,
    CONSTRAINT invoice_settings_id_check CHECK ((id = 1)),
    CONSTRAINT invoice_settings_number_digits_check CHECK (((number_digits >= 4) AND (number_digits <= 10))),
    CONSTRAINT invoice_settings_payment_terms_days_check CHECK (((payment_terms_days >= 0) AND (payment_terms_days <= 365))),
    CONSTRAINT invoice_settings_prefix_chk CHECK (((inv_prefix ~ '^[A-Za-z0-9-]{1,10}$'::text) AND (cn_prefix ~ '^[A-Za-z0-9-]{1,10}$'::text) AND (dn_prefix ~ '^[A-Za-z0-9-]{1,10}$'::text) AND (inv_prefix <> cn_prefix) AND (inv_prefix <> dn_prefix) AND (cn_prefix <> dn_prefix))),
    CONSTRAINT invoice_settings_shared_chk CHECK (((default_format = ANY (ARRAY['a4'::text, 'am80'::text])) AND ((char_length(btrim(old_balance_label)) >= 1) AND (char_length(btrim(old_balance_label)) <= 40)) AND ((char_length(btrim(outstanding_label)) >= 1) AND (char_length(btrim(outstanding_label)) <= 40)) AND ((footer_text IS NULL) OR (char_length(footer_text) <= 1000)) AND (jsonb_typeof(a4_columns) = 'array'::text) AND (jsonb_typeof(am80_fields) = 'array'::text)))
);

CREATE TABLE public.invoice_v3_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid DEFAULT auth.uid() NOT NULL,
    name text NOT NULL,
    blocks jsonb DEFAULT '[]'::jsonb NOT NULL,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.monthly_closings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month date NOT NULL,
    status text DEFAULT 'closed'::text NOT NULL,
    closed_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_by uuid,
    reopened_at timestamp with time zone,
    reopened_by uuid,
    snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    total_shop_income numeric DEFAULT 0 NOT NULL,
    total_shop_expense numeric DEFAULT 0 NOT NULL,
    total_shop_profit numeric DEFAULT 0 NOT NULL,
    company_income numeric DEFAULT 0 NOT NULL,
    company_expense numeric DEFAULT 0 NOT NULL,
    final_business_profit numeric DEFAULT 0 NOT NULL,
    bank_balance numeric DEFAULT 0 NOT NULL,
    total_shop_cash_position numeric DEFAULT 0 NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT monthly_closings_status_check CHECK ((status = ANY (ARRAY['closed'::text, 'reopened'::text])))
);

CREATE TABLE public.monthly_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month date NOT NULL,
    label text NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_hard_close boolean DEFAULT false NOT NULL,
    notes text,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.notification_email_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid,
    recipient_email text NOT NULL,
    subject text,
    status text NOT NULL,
    error text,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    event_type text,
    module text,
    action text,
    record_id text,
    payload jsonb
);

CREATE TABLE public.notification_recipients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    label text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    event_flags jsonb DEFAULT '{}'::jsonb NOT NULL
);

CREATE TABLE public.notification_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    category text DEFAULT 'general'::text NOT NULL,
    notification_type text DEFAULT 'announcement'::text NOT NULL,
    priority text DEFAULT 'normal'::text NOT NULL,
    title text NOT NULL,
    message text DEFAULT ''::text NOT NULL,
    variables text[] DEFAULT '{}'::text[] NOT NULL,
    ack_required boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    is_builtin boolean DEFAULT false NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_templates_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'critical'::text])))
);
