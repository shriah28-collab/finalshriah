-- Review queue: suppliers added/edited by staff are saved at once but stay "pending" until an admin approves.
-- Entries cannot be added to a supplier that is not approved. Admin sees everything on /approvals; push alert "Review Needed".
ALTER TABLE public.purchaser_companies
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'approved' CHECK (review_status IN ('approved','pending','rejected')),
  ADD COLUMN IF NOT EXISTS reviewed_by uuid, ADD COLUMN IF NOT EXISTS reviewed_at timestamptz, ADD COLUMN IF NOT EXISTS review_note text;

CREATE TABLE IF NOT EXISTS public.review_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,               -- 'supplier'
  ref_id uuid NOT NULL,
  title text NOT NULL,
  detail text,
  requested_by uuid,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by uuid, decided_at timestamptz, note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS review_requests_status_idx ON public.review_requests(status, created_at DESC);
ALTER TABLE public.review_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS review_requests_read ON public.review_requests;
CREATE POLICY review_requests_read ON public.review_requests FOR SELECT USING (public.er_is_admin(auth.uid()) OR requested_by = auth.uid());

-- Guard: staff add / edit freely (if the Suppliers rules allow); with "needs review" the supplier goes to pending.
CREATE OR REPLACE FUNCTION public.pt_supplier_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _u uuid := auth.uid(); act text; flag text; skip text[] := ARRAY['is_active','updated_at','updated_by','review_status','reviewed_by','reviewed_at','review_note'];
BEGIN
  IF current_setting('app.review_bypass', true) = '1' THEN RETURN NEW; END IF;
  IF public.rba_can_manage() THEN
    IF TG_OP = 'INSERT' THEN NEW.review_status := 'approved'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN act := 'create'; flag := 'add';
  ELSIF COALESCE(OLD.is_active, true) AND NOT COALESCE(NEW.is_active, true) AND (to_jsonb(NEW) - skip) = (to_jsonb(OLD) - skip) THEN act := 'delete'; flag := 'delete';
  ELSE act := 'edit'; flag := 'edit'; END IF;
  IF _u IS NULL OR NOT public.er_pt_sup(flag) THEN
    RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to % suppliers', CASE act WHEN 'create' THEN 'add' ELSE act END USING ERRCODE='42501';
  END IF;
  -- staff can never set the review fields themselves
  IF TG_OP = 'UPDATE' THEN NEW.review_status := OLD.review_status; NEW.reviewed_by := OLD.reviewed_by; NEW.reviewed_at := OLD.reviewed_at; NEW.review_note := OLD.review_note;
  ELSE NEW.review_status := 'approved'; NEW.reviewed_by := NULL; NEW.reviewed_at := NULL; NEW.review_note := NULL; END IF;
  IF act <> 'delete' AND public.er_pt_sup('needs_approval') THEN NEW.review_status := 'pending'; END IF;
  RETURN NEW;
END $function$;

-- A pending / rejected supplier cannot get entries.
CREATE OR REPLACE FUNCTION public.pt_entry_supplier_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE st text;
BEGIN
  IF NEW.company_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id THEN RETURN NEW; END IF;
  SELECT review_status INTO st FROM public.purchaser_companies WHERE id = NEW.company_id;
  IF st IS NOT NULL AND st <> 'approved' THEN
    RAISE EXCEPTION 'ER_BLOCKED: This supplier is waiting for admin review. Entries can be added after approval.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS a0_pt_entry_supplier_review ON public.pt_entries;
CREATE TRIGGER a0_pt_entry_supplier_review BEFORE INSERT OR UPDATE OF company_id ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.pt_entry_supplier_review();

-- Queue row + push alert whenever a supplier becomes pending.
CREATE OR REPLACE FUNCTION public.review_supplier_pending() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE who text; d text; rid uuid; act text;
BEGIN
  IF NEW.review_status <> 'pending' THEN RETURN NULL; END IF;
  act := CASE WHEN TG_OP = 'INSERT' THEN 'New supplier' ELSE 'Supplier edited' END;
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id = coalesce(NEW.updated_by, NEW.created_by);
  d := act || ' · ' || coalesce(who, 'someone') || coalesce(' · VAT ' || nullif(NEW.vat_number,''), '');
  SELECT id INTO rid FROM review_requests WHERE kind='supplier' AND ref_id=NEW.id AND status='pending' LIMIT 1;
  IF rid IS NULL THEN
    INSERT INTO review_requests(kind, ref_id, title, detail, requested_by) VALUES ('supplier', NEW.id, NEW.name, d, coalesce(NEW.updated_by, NEW.created_by, auth.uid()));
  ELSE
    UPDATE review_requests SET title = NEW.name, detail = d WHERE id = rid;
  END IF;
  BEGIN PERFORM public.push_enqueue_t('Review Needed','Created','Review needed', NEW.name || ' · ' || d, '/approvals', coalesce(NEW.updated_by, NEW.created_by));
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'review push failed: %', SQLERRM; END;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_review_supplier_pending ON public.purchaser_companies;
CREATE TRIGGER trg_review_supplier_pending AFTER INSERT OR UPDATE OF review_status, name, vat_number ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION public.review_supplier_pending();

-- Permission requests (entry_approvals) also raise the same push alert.
CREATE OR REPLACE FUNCTION public.review_approval_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE who text;
BEGIN
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id = NEW.requested_by;
  BEGIN PERFORM public.push_enqueue_t('Review Needed','Created','Review needed', coalesce(who,'Someone') || ' asks to ' || NEW.action || coalesce(' · ' || NEW.entry_type,''), '/approvals', NEW.requested_by);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'review push failed: %', SQLERRM; END;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_review_approval_push ON public.entry_approvals;
CREATE TRIGGER trg_review_approval_push AFTER INSERT ON public.entry_approvals FOR EACH ROW EXECUTE FUNCTION public.review_approval_push();

CREATE OR REPLACE FUNCTION public.review_decide_supplier(_req uuid, _approve boolean, _note text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r review_requests;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can decide'; END IF;
  SELECT * INTO r FROM review_requests WHERE id = _req AND kind = 'supplier' AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE review_requests SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, decided_by = auth.uid(), decided_at = now(), note = left(_note, 300) WHERE id = _req;
  PERFORM set_config('app.review_bypass', '1', true);
  UPDATE purchaser_companies SET review_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(_note, 300) WHERE id = r.ref_id;
END $$;
GRANT EXECUTE ON FUNCTION public.review_decide_supplier(uuid, boolean, text) TO authenticated;

GRANT SELECT ON public.review_requests TO authenticated;
