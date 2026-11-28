-- (Applied live as vault_entry_rules_shop.)
-- Company Vault entry rules: shop scope (all / own shops only) and add / edit / delete switches. Non-admins only.
-- modules.company_vault: { shop_scope: 'all'|'own', can_add, can_edit, can_delete }  (missing = allowed)
CREATE OR REPLACE FUNCTION public.er_vault_shop_ok(_shop uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid();
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN true; END IF;
  IF COALESCE(public.er_rules(_u)->'modules'->'company_vault'->>'shop_scope','all') <> 'own' THEN RETURN true; END IF;
  RETURN _shop IS NOT NULL AND public.user_can_access_shop(_u, _shop);
END $$;
REVOKE ALL ON FUNCTION public.er_vault_shop_ok(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.er_vault_shop_ok(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.er_vault_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid := auth.uid(); r jsonb; act text; o jsonb; n jsonb;
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN COALESCE(NEW, OLD); END IF;
  r := COALESCE(public.er_rules(_u)->'modules'->'company_vault', '{}'::jsonb);
  o := CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  n := CASE WHEN TG_OP='DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND COALESCE((n->>'is_deleted')::boolean,false) AND NOT COALESCE((o->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSIF TG_OP='UPDATE' THEN act := 'edit'; ELSE act := 'create'; END IF;
  IF act='create' AND COALESCE((r->>'can_add')::boolean,true) = false THEN RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to add here' USING ERRCODE='42501'; END IF;
  IF act='edit' AND COALESCE((r->>'can_edit')::boolean,true) = false THEN RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to edit here' USING ERRCODE='42501'; END IF;
  IF act='delete' AND COALESCE((r->>'can_delete')::boolean,true) = false THEN RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to delete here' USING ERRCODE='42501'; END IF;
  IF COALESCE(r->>'shop_scope','all') = 'own' THEN
    IF act='create' AND NOT public.er_vault_shop_ok(NEW.shop_id) THEN RAISE EXCEPTION 'ER_BLOCKED: You can add only for your own shop' USING ERRCODE='42501'; END IF;
    IF act IN ('edit','delete') AND NOT public.er_vault_shop_ok(OLD.shop_id) THEN RAISE EXCEPTION 'ER_BLOCKED: This belongs to another shop' USING ERRCODE='42501'; END IF;
    IF act='edit' AND NOT public.er_vault_shop_ok(NEW.shop_id) THEN RAISE EXCEPTION 'ER_BLOCKED: You can use only your own shop' USING ERRCODE='42501'; END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

DROP TRIGGER IF EXISTS trg_er_vault ON public.vault_documents;
CREATE TRIGGER trg_er_vault BEFORE INSERT OR UPDATE OR DELETE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION public.er_vault_trg();
DROP TRIGGER IF EXISTS trg_er_vault ON public.vault_transactions;
CREATE TRIGGER trg_er_vault BEFORE INSERT OR UPDATE OR DELETE ON public.vault_transactions FOR EACH ROW EXECUTE FUNCTION public.er_vault_trg();

DROP POLICY IF EXISTS er_vault_shop ON public.vault_documents;
CREATE POLICY er_vault_shop ON public.vault_documents AS RESTRICTIVE FOR SELECT TO authenticated USING (public.er_vault_shop_ok(shop_id));
DROP POLICY IF EXISTS er_vault_shop ON public.vault_transactions;
CREATE POLICY er_vault_shop ON public.vault_transactions AS RESTRICTIVE FOR SELECT TO authenticated USING (public.er_vault_shop_ok(shop_id));
