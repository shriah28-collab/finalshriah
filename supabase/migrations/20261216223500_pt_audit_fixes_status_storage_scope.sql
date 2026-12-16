-- Purchase Tax audit fixes (16 Dec 2026, reviews/purchase-tax-audit-2026-12-16.md)
-- 1) Verification status can only be changed by a Verifier/Admin; new entries start pending; created_by is the caller.
-- 5) No future business / invoice date on the server.
-- 2) Staff can upload/view invoice photos and Final Verification evidence for their own shops.
-- 3) Audit history and attachment links are scoped to the user's shops; no attachment changes on locked days
--    or on other people's verified entries.

CREATE OR REPLACE FUNCTION public.pt_try_uuid(_t text)
 RETURNS uuid LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$ BEGIN RETURN _t::uuid; EXCEPTION WHEN others THEN RETURN NULL; END $$;

-- 1 + 5 ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pt_entries_status_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _u uuid := auth.uid(); _today date := (timezone('Asia/Riyadh', now()))::date;
BEGIN
  IF _u IS NULL THEN RETURN NEW; END IF;  -- server jobs
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := _u;
    IF NEW.status IS DISTINCT FROM 'pending' AND NOT public.pt_can_shop('purchase_tax.verify.verify', NEW.shop_id) THEN
      NEW.status := 'pending';   -- the Entry Rules auto-verify trigger still runs after this
    END IF;
  ELSE
    NEW.created_by := OLD.created_by;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT public.pt_can_shop('purchase_tax.verify.verify', OLD.shop_id) THEN
      RAISE EXCEPTION 'Only a Verifier can change the verification status' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.entry_date IS DISTINCT FROM OLD.entry_date) AND NEW.entry_date > _today THEN
    RAISE EXCEPTION 'Business date cannot be in the future';
  END IF;
  IF NEW.invoice_date IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.invoice_date IS DISTINCT FROM OLD.invoice_date) AND NEW.invoice_date > _today THEN
    RAISE EXCEPTION 'Tax Invoice Date cannot be in the future';
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS a1_pt_entries_status_guard ON public.pt_entries;
CREATE TRIGGER a1_pt_entries_status_guard BEFORE INSERT OR UPDATE ON public.pt_entries
  FOR EACH ROW EXECUTE FUNCTION public.pt_entries_status_guard();

-- 3: attachments -------------------------------------------------------------
-- _mode: 'view' | 'add' | 'remove'
CREATE OR REPLACE FUNCTION public.pt_att_entry_ok(_entry uuid, _mode text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.pt_is_admin() OR EXISTS (
    SELECT 1 FROM public.pt_entries e
    WHERE e.id = _entry AND (
      CASE _mode
        WHEN 'view' THEN public.pt_can_shop('purchase_tax.entry.view', e.shop_id) OR public.pt_can_shop('purchase_tax.verify.view', e.shop_id)
        ELSE NOT e.is_deleted
          AND public.pt_can_shop(CASE WHEN _mode = 'add' THEN 'purchase_tax.entry.create' ELSE 'purchase_tax.entry.edit' END, e.shop_id)
          AND (e.status = 'pending' OR e.created_by = auth.uid())
          AND NOT EXISTS (SELECT 1 FROM public.pt_daily_ledgers l WHERE l.id = e.ledger_id AND l.status = 'locked')
      END)))
$function$;

DROP POLICY IF EXISTS pt_att_sel ON public.pt_entry_attachments;
DROP POLICY IF EXISTS pt_att_ins ON public.pt_entry_attachments;
DROP POLICY IF EXISTS pt_att_del ON public.pt_entry_attachments;
CREATE POLICY pt_att_sel ON public.pt_entry_attachments FOR SELECT TO authenticated
  USING (public.pt_att_entry_ok(entry_id, 'view'));
CREATE POLICY pt_att_ins ON public.pt_entry_attachments FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND public.pt_att_entry_ok(entry_id, 'add'));
CREATE POLICY pt_att_del ON public.pt_entry_attachments FOR DELETE TO authenticated
  USING (public.pt_att_entry_ok(entry_id, 'remove') OR (created_by = (SELECT auth.uid()) AND public.pt_att_entry_ok(entry_id, 'add')));

-- 3: audit history -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pt_audit_visible(_entry uuid, _old jsonb, _new jsonb)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (public.pt_is_admin() OR CASE
    WHEN _entry IS NOT NULL THEN EXISTS (SELECT 1 FROM public.pt_entries e WHERE e.id = _entry AND public.pt_can_shop('purchase_tax.view', e.shop_id))
    ELSE COALESCE((
      SELECT public.pt_can_shop('purchase_tax.view', x.s) FROM (SELECT COALESCE(
        public.pt_try_uuid(_new->>'shop_id'),
        (SELECT l.shop_id FROM public.pt_daily_ledgers l WHERE l.id = public.pt_try_uuid(COALESCE(_new->>'ledger', _old->>'ledger')))) AS s) x
      WHERE x.s IS NOT NULL), false)
  END)
$function$;

DROP POLICY IF EXISTS pt_audit_sel ON public.pt_audit;
CREATE POLICY pt_audit_sel ON public.pt_audit FOR SELECT TO authenticated
  USING (public.pt_audit_visible(entry_id, old_data, new_data));

-- 2: storage -----------------------------------------------------------------
-- Invoice photos: path = <entry id>/<file>
DROP POLICY IF EXISTS pt_invoice_att_staff_insert ON storage.objects;
DROP POLICY IF EXISTS pt_invoice_att_staff_select ON storage.objects;
DROP POLICY IF EXISTS pt_invoice_att_staff_delete ON storage.objects;
CREATE POLICY pt_invoice_att_staff_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'pt-invoice-attachments' AND public.pt_att_entry_ok(public.pt_try_uuid(split_part(name, '/', 1)), 'add'));
CREATE POLICY pt_invoice_att_staff_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'pt-invoice-attachments' AND public.pt_att_entry_ok(public.pt_try_uuid(split_part(name, '/', 1)), 'view'));
CREATE POLICY pt_invoice_att_staff_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'pt-invoice-attachments' AND (public.pt_att_entry_ok(public.pt_try_uuid(split_part(name, '/', 1)), 'remove')
    OR (owner_id = (SELECT auth.uid())::text AND public.pt_att_entry_ok(public.pt_try_uuid(split_part(name, '/', 1)), 'add'))));

-- Final Verification evidence: path = <user id>/<shop id>/<date>/<file>
DROP POLICY IF EXISTS pt_verification_evidence_staff_insert ON storage.objects;
DROP POLICY IF EXISTS pt_verification_evidence_staff_select ON storage.objects;
CREATE POLICY pt_verification_evidence_staff_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'purchase-tax-verification' AND split_part(name, '/', 1) = (SELECT auth.uid())::text
    AND public.pt_try_uuid(split_part(name, '/', 2)) IS NOT NULL
    AND public.pt_can_shop('purchase_tax.verify.final_verify', public.pt_try_uuid(split_part(name, '/', 2))));
CREATE POLICY pt_verification_evidence_staff_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'purchase-tax-verification' AND public.pt_try_uuid(split_part(name, '/', 2)) IS NOT NULL
    AND public.pt_can_shop('purchase_tax.verify.view', public.pt_try_uuid(split_part(name, '/', 2))));
