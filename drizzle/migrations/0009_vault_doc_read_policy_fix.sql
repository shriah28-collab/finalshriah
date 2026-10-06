-- The read policy looked the row up by id, which fails for a row being inserted
-- (INSERT ... RETURNING), so saving a document always failed. Check the row's own columns instead.
CREATE OR REPLACE FUNCTION public.vault_row_visible(_sensitive boolean, _created_by uuid, _users uuid[], _roles text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.vault_can('view') AND (
    NOT COALESCE(_sensitive,false) OR public.vault_can('view_sensitive') OR _created_by = auth.uid()
    OR auth.uid() = ANY(COALESCE(_users,'{}'))
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text = ANY(COALESCE(_roles,'{}')))
  );
$$;
DROP POLICY IF EXISTS "vault doc read" ON public.vault_documents;
CREATE POLICY "vault doc read" ON public.vault_documents FOR SELECT TO authenticated
  USING (public.vault_row_visible(is_sensitive, created_by, allowed_users, allowed_roles::text[]));
DROP POLICY IF EXISTS "vault doc update" ON public.vault_documents;
CREATE POLICY "vault doc update" ON public.vault_documents FOR UPDATE TO authenticated
  USING (public.vault_row_visible(is_sensitive, created_by, allowed_users, allowed_roles::text[]) AND (public.vault_can('edit_documents') OR public.vault_can('delete_documents')))
  WITH CHECK (true);