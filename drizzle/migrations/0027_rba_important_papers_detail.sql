-- Important Papers: detailed Rules By Ahsan permissions with per-assignment shop scope.
CREATE OR REPLACE FUNCTION public.vault_rba_doc_ok(_key text, _shop uuid, _created_by uuid, _ownable boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT NOT public.rba_controlled(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.rba_user_roles ur
    JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
    JOIN public.rba_role_permissions rp ON rp.role_id=r.id
    WHERE ur.user_id=auth.uid() AND ur.status='active'
      AND (rp.permission_key=_key OR (_ownable AND rp.permission_key=_key||'_own' AND _created_by IS NOT NULL AND _created_by=auth.uid()))
      AND (_shop IS NULL OR ur.shop_scope='all_view'
           OR (ur.shop_scope='specific' AND EXISTS (SELECT 1 FROM public.rba_role_shop_scope s WHERE s.user_role_id=ur.id AND s.shop_id=_shop))))
$$;

CREATE OR REPLACE FUNCTION public.rba_vault_key(_cap text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT 'important_papers.' || CASE _cap
    WHEN 'add_documents' THEN 'documents.create' WHEN 'edit_documents' THEN 'documents.edit' WHEN 'delete_documents' THEN 'documents.delete'
    WHEN 'download' THEN 'documents.download' WHEN 'share' THEN 'documents.share'
    WHEN 'view_transactions' THEN 'transactions_view' WHEN 'add_transactions' THEN 'transactions_create'
    WHEN 'edit_transactions' THEN 'transactions_edit' WHEN 'manage_categories' THEN 'categories_manage'
    WHEN 'manage_folders' THEN 'folders_manage' ELSE _cap END
$$;

CREATE OR REPLACE FUNCTION public.vault_can(_cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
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

CREATE OR REPLACE FUNCTION public.vault_doc_visible(_doc uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.vault_can('view') AND EXISTS (
    SELECT 1 FROM public.vault_documents d WHERE d.id = _doc
      AND public.vault_rba_doc_ok('important_papers.documents.view', d.shop_id, d.created_by, true)
      AND (NOT d.is_sensitive OR public.vault_can('view_sensitive') OR d.created_by = auth.uid()
        OR auth.uid() = ANY(d.allowed_users)
        OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text = ANY(d.allowed_roles))));
$$;

DROP POLICY IF EXISTS "rba vault doc read" ON public.vault_documents;
CREATE POLICY "rba vault doc read" ON public.vault_documents AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.vault_rba_doc_ok('important_papers.documents.view', shop_id, created_by, true));
DROP POLICY IF EXISTS "rba vault doc insert" ON public.vault_documents;
CREATE POLICY "rba vault doc insert" ON public.vault_documents AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.vault_rba_doc_ok('important_papers.documents.create', shop_id, auth.uid()));
DROP POLICY IF EXISTS "rba vault doc update" ON public.vault_documents;
CREATE POLICY "rba vault doc update" ON public.vault_documents AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.vault_rba_doc_ok('important_papers.documents.edit', shop_id, created_by, true)
      OR public.vault_rba_doc_ok('important_papers.documents.delete', shop_id, created_by, true)
      OR public.vault_rba_doc_ok('important_papers.attachment.replace', shop_id, created_by)
      OR public.vault_rba_doc_ok('important_papers.attachment.upload', shop_id, created_by));

CREATE OR REPLACE FUNCTION public.vault_touch() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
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
END $function$;

CREATE OR REPLACE FUNCTION public.vault_add_version(_doc uuid, _file_path text, _file_name text, _mime text, _issue date, _expiry date, _cost numeric, _notes text, _label text, _kind text, _create_txn boolean, _txn_method text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
END $function$;

CREATE OR REPLACE FUNCTION public.vault_log_event(_doc uuid, _action text, _info jsonb DEFAULT '{}'::jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_shop uuid; v_by uuid;
BEGIN
  IF NOT public.vault_doc_visible(_doc) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _action NOT IN ('download','share','preview') THEN RAISE EXCEPTION 'Invalid action'; END IF;
  SELECT shop_id, created_by INTO v_shop, v_by FROM public.vault_documents WHERE id = _doc;
  IF _action = 'download' AND NOT (public.vault_can('download') AND public.vault_rba_doc_ok('important_papers.documents.download', v_shop, v_by)) THEN RAISE EXCEPTION 'You are not allowed to download documents'; END IF;
  IF _action = 'share' AND NOT (public.vault_can('share') AND public.vault_rba_doc_ok('important_papers.documents.share', v_shop, v_by)) THEN RAISE EXCEPTION 'You are not allowed to share documents'; END IF;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('vault_documents', _doc, _action, _info, auth.uid());
END $function$;

DROP POLICY IF EXISTS "rba vault files read" ON storage.objects;
CREATE POLICY "rba vault files read" ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
  USING (bucket_id <> 'company-vault' OR NOT public.rba_controlled(auth.uid())
    OR EXISTS (SELECT 1 FROM public.vault_document_versions v WHERE v.file_path = storage.objects.name AND public.vault_doc_visible(v.document_id))
    OR EXISTS (SELECT 1 FROM public.vault_transactions t WHERE t.receipt_path = storage.objects.name AND public.vault_can('view_transactions') AND (t.document_id IS NULL OR public.vault_doc_visible(t.document_id))));

INSERT INTO public.rba_role_permissions(role_id, permission_key)
SELECT DISTINCT rp.role_id, m.nk FROM public.rba_role_permissions rp
JOIN (VALUES
  ('important_papers.view','important_papers.documents.view'), ('important_papers.view','important_papers.documents.view_details'),
  ('important_papers.create','important_papers.documents.create'), ('important_papers.create','important_papers.attachment.upload'),
  ('important_papers.edit','important_papers.documents.edit'), ('important_papers.edit','important_papers.attachment.replace'),
  ('important_papers.delete','important_papers.documents.delete'),
  ('important_papers.share','important_papers.documents.share'), ('important_papers.download','important_papers.documents.download')
) AS m(ok, nk) ON m.ok = rp.permission_key
ON CONFLICT DO NOTHING;
DELETE FROM public.rba_role_permissions WHERE permission_key IN ('important_papers.create','important_papers.edit','important_papers.delete','important_papers.share','important_papers.download');