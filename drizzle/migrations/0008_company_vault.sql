
ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS vault_permissions jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.vault_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));
$$;

CREATE OR REPLACE FUNCTION public.vault_can(_cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.vault_is_admin()
    OR EXISTS (
      SELECT 1 FROM public.app_settings s, public.user_roles ur
      WHERE s.id = 1 AND ur.user_id = auth.uid()
        AND COALESCE(s.vault_permissions->_cap, '[]'::jsonb) ? ur.role::text
    )
  );
$$;

CREATE TABLE public.vault_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  parent_id uuid REFERENCES public.vault_categories(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'document' CHECK (kind IN ('document','transaction')),
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vault_categories TO authenticated;
GRANT ALL ON public.vault_categories TO service_role;
ALTER TABLE public.vault_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vault cat read" ON public.vault_categories FOR SELECT TO authenticated USING (public.vault_can('view'));
CREATE POLICY "vault cat write" ON public.vault_categories FOR ALL TO authenticated USING (public.vault_can('manage_categories')) WITH CHECK (public.vault_can('manage_categories'));

CREATE TABLE public.vault_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vault_folders TO authenticated;
GRANT ALL ON public.vault_folders TO service_role;
ALTER TABLE public.vault_folders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vault folder read" ON public.vault_folders FOR SELECT TO authenticated USING (public.vault_can('view'));
CREATE POLICY "vault folder write" ON public.vault_folders FOR ALL TO authenticated USING (public.vault_can('manage_folders')) WITH CHECK (public.vault_can('manage_folders'));

CREATE TABLE public.vault_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category_id uuid REFERENCES public.vault_categories(id) ON DELETE SET NULL,
  folder_id uuid REFERENCES public.vault_folders(id) ON DELETE SET NULL,
  doc_number text,
  issued_by text,
  issue_date date,
  expiry_date date,
  renewal_date date,
  responsible_user_id uuid,
  tags text[] NOT NULL DEFAULT '{}',
  notes text,
  reminder_days int[] NOT NULL DEFAULT '{30,7}',
  custom_reminders date[] NOT NULL DEFAULT '{}',
  is_sensitive boolean NOT NULL DEFAULT false,
  allowed_roles text[] NOT NULL DEFAULT '{}',
  allowed_users uuid[] NOT NULL DEFAULT '{}',
  renewal_fee_pending boolean NOT NULL DEFAULT false,
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  archived_by uuid,
  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_deleted boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  deleted_by uuid
);

CREATE OR REPLACE FUNCTION public.vault_doc_visible(_doc uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.vault_can('view') AND EXISTS (
    SELECT 1 FROM public.vault_documents d WHERE d.id = _doc AND (
      NOT d.is_sensitive OR public.vault_can('view_sensitive') OR d.created_by = auth.uid()
      OR auth.uid() = ANY(d.allowed_users)
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text = ANY(d.allowed_roles))
    ));
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vault_documents TO authenticated;
GRANT ALL ON public.vault_documents TO service_role;
ALTER TABLE public.vault_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vault doc read" ON public.vault_documents FOR SELECT TO authenticated USING (public.vault_doc_visible(id));
CREATE POLICY "vault doc insert" ON public.vault_documents FOR INSERT TO authenticated WITH CHECK (public.vault_can('add_documents'));
CREATE POLICY "vault doc update" ON public.vault_documents FOR UPDATE TO authenticated USING (public.vault_doc_visible(id) AND (public.vault_can('edit_documents') OR public.vault_can('delete_documents'))) WITH CHECK (true);
CREATE POLICY "vault doc delete" ON public.vault_documents FOR DELETE TO authenticated USING (public.vault_is_admin());

CREATE TABLE public.vault_document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.vault_documents(id) ON DELETE CASCADE,
  version_label text,
  file_path text,
  file_name text,
  mime text,
  issue_date date,
  expiry_date date,
  renewal_cost numeric,
  notes text,
  is_current boolean NOT NULL DEFAULT true,
  kind text NOT NULL DEFAULT 'upload',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.vault_document_versions(document_id);
GRANT SELECT, INSERT, UPDATE ON public.vault_document_versions TO authenticated;
GRANT ALL ON public.vault_document_versions TO service_role;
ALTER TABLE public.vault_document_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vault ver read" ON public.vault_document_versions FOR SELECT TO authenticated USING (public.vault_doc_visible(document_id));
CREATE POLICY "vault ver insert" ON public.vault_document_versions FOR INSERT TO authenticated WITH CHECK (public.vault_doc_visible(document_id) AND (public.vault_can('add_documents') OR public.vault_can('edit_documents')));
CREATE POLICY "vault ver update" ON public.vault_document_versions FOR UPDATE TO authenticated USING (public.vault_doc_visible(document_id) AND public.vault_can('edit_documents'));

CREATE TABLE public.vault_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  txn_type text NOT NULL DEFAULT 'payment' CHECK (txn_type IN ('payment','receipt')),
  category_id uuid REFERENCES public.vault_categories(id) ON DELETE SET NULL,
  amount numeric NOT NULL CHECK (amount >= 0),
  txn_date date NOT NULL DEFAULT CURRENT_DATE,
  party text,
  payment_method text NOT NULL DEFAULT 'cash',
  reference text,
  document_id uuid REFERENCES public.vault_documents(id) ON DELETE SET NULL,
  version_id uuid REFERENCES public.vault_document_versions(id) ON DELETE SET NULL,
  notes text,
  receipt_path text,
  receipt_mime text,
  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_deleted boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  deleted_by uuid
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vault_transactions TO authenticated;
GRANT ALL ON public.vault_transactions TO service_role;
ALTER TABLE public.vault_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vault txn read" ON public.vault_transactions FOR SELECT TO authenticated USING (public.vault_can('view_transactions') AND (document_id IS NULL OR public.vault_doc_visible(document_id)));
CREATE POLICY "vault txn insert" ON public.vault_transactions FOR INSERT TO authenticated WITH CHECK (public.vault_can('add_transactions'));
CREATE POLICY "vault txn update" ON public.vault_transactions FOR UPDATE TO authenticated USING (public.vault_can('edit_transactions')) WITH CHECK (true);
CREATE POLICY "vault txn delete" ON public.vault_transactions FOR DELETE TO authenticated USING (public.vault_is_admin());

CREATE TABLE public.vault_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.vault_documents(id) ON DELETE CASCADE,
  action_type text NOT NULL,
  due_date date,
  responsible_user_id uuid,
  notes text,
  is_done boolean NOT NULL DEFAULT false,
  done_at timestamptz,
  done_by uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vault_actions TO authenticated;
GRANT ALL ON public.vault_actions TO service_role;
ALTER TABLE public.vault_actions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vault act read" ON public.vault_actions FOR SELECT TO authenticated USING (public.vault_doc_visible(document_id));
CREATE POLICY "vault act write" ON public.vault_actions FOR ALL TO authenticated USING (public.vault_doc_visible(document_id) AND public.vault_can('edit_documents')) WITH CHECK (public.vault_doc_visible(document_id) AND public.vault_can('edit_documents'));

CREATE TABLE public.vault_favorites (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  document_id uuid NOT NULL REFERENCES public.vault_documents(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, document_id)
);
GRANT SELECT, INSERT, DELETE ON public.vault_favorites TO authenticated;
GRANT ALL ON public.vault_favorites TO service_role;
ALTER TABLE public.vault_favorites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vault fav own" ON public.vault_favorites FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.vault_doc_visible(document_id));

CREATE OR REPLACE FUNCTION public.vault_touch() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
  IF TG_TABLE_NAME = 'vault_documents' THEN
    IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted AND NOT public.vault_can('delete_documents') THEN
      RAISE EXCEPTION 'You are not allowed to delete documents';
    END IF;
    IF NEW.is_archived AND NOT OLD.is_archived THEN NEW.archived_at := now(); NEW.archived_by := auth.uid(); END IF;
    IF NOT NEW.is_archived THEN NEW.archived_at := NULL; NEW.archived_by := NULL; END IF;
    IF NEW.is_deleted IS NOT DISTINCT FROM OLD.is_deleted AND auth.uid() IS NOT NULL AND NOT public.vault_can('edit_documents') THEN
      RAISE EXCEPTION 'You are not allowed to edit documents';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_vault_doc_touch BEFORE UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION public.vault_touch();
CREATE TRIGGER trg_vault_txn_touch BEFORE UPDATE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION public.vault_touch();

CREATE OR REPLACE FUNCTION public.vault_log_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES (TG_TABLE_NAME, NEW.id, 'create', to_jsonb(NEW), auth.uid());
  RETURN NEW;
END $$;
CREATE TRIGGER trg_vault_doc_log_ins AFTER INSERT ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION public.vault_log_insert();
CREATE TRIGGER trg_vault_txn_log_ins AFTER INSERT ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION public.vault_log_insert();
CREATE TRIGGER trg_log_vault_documents AFTER UPDATE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();
CREATE TRIGGER trg_log_vault_transactions AFTER UPDATE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION public.log_entity_changes();

CREATE OR REPLACE FUNCTION public.vault_log_event(_doc uuid, _action text, _info jsonb DEFAULT '{}'::jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.vault_doc_visible(_doc) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _action NOT IN ('download','share','preview') THEN RAISE EXCEPTION 'Invalid action'; END IF;
  IF _action = 'download' AND NOT public.vault_can('download') THEN RAISE EXCEPTION 'You are not allowed to download documents'; END IF;
  IF _action = 'share' AND NOT public.vault_can('share') THEN RAISE EXCEPTION 'You are not allowed to share documents'; END IF;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('vault_documents', _doc, _action, _info, auth.uid());
END $$;

CREATE OR REPLACE FUNCTION public.vault_add_version(
  _doc uuid, _file_path text, _file_name text, _mime text,
  _issue date, _expiry date, _cost numeric, _notes text, _label text,
  _kind text, _create_txn boolean, _txn_method text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_name text;
BEGIN
  IF NOT public.vault_doc_visible(_doc) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF NOT (public.vault_can('edit_documents') OR (_kind = 'initial' AND public.vault_can('add_documents'))) THEN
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

CREATE OR REPLACE FUNCTION public.is_soft_deletable_table(_table_name text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _table_name = ANY (ARRAY[
    'transactions','shop_entries','warehouse_ledger','warehouse_items',
    'ai_scans','categories','sub_categories','parties','cashiers','shops',
    'employees','employee_entries','employee_expenses',
    'shop_sales','shop_purchases','shop_orders','shop_products','pos_customers',
    'vault_documents','vault_transactions'
  ]);
$function$;

CREATE POLICY "vault files read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'company-vault' AND public.vault_can('view'));
CREATE POLICY "vault files upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'company-vault' AND (public.vault_can('add_documents') OR public.vault_can('edit_documents') OR public.vault_can('add_transactions') OR public.vault_can('edit_transactions')));
