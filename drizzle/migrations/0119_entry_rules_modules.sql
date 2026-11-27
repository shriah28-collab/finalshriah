-- Entry Rules for Price Compare, Purchase Tax Management and Company Vault.
-- Rules live in entry_rules.rules->'modules'->'<module>'.

-- Defaults for the new module rules
UPDATE public.entry_rules SET rules = rules || jsonb_build_object('modules', jsonb_build_object(
  'price_compare', jsonb_build_object('delete_reason', false),
  'purchase_tax',  jsonb_build_object('edit_days', NULL, 'delete_days', NULL, 'max_amount', NULL, 'can_report', true, 'can_export', true),
  'company_vault', jsonb_build_object('delete_reason', false, 'delete_needs_approval', false, 'visible_categories', NULL)
)) WHERE user_id IS NULL AND NOT (rules ? 'modules');

-- Deep merge of module rules (defaults + one user's own)
CREATE OR REPLACE FUNCTION public.er_rules(_u uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  WITH d AS (SELECT COALESCE((SELECT rules FROM public.entry_rules WHERE user_id IS NULL),'{}'::jsonb) v),
       u AS (SELECT COALESCE((SELECT rules FROM public.entry_rules WHERE user_id=_u),'{}'::jsonb) v)
  SELECT jsonb_set(d.v || u.v, '{modules}', COALESCE(d.v->'modules','{}'::jsonb) || COALESCE(u.v->'modules','{}'::jsonb))
  FROM d, u
$$;
REVOKE ALL ON FUNCTION public.er_rules(uuid) FROM PUBLIC, anon, authenticated;

-- Save a part of the rules without touching the rest (admin only)
CREATE OR REPLACE FUNCTION public.er_save_rules(_user uuid, _patch jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cur jsonb; newr jsonb;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can change rules' USING ERRCODE='42501'; END IF;
  SELECT rules INTO cur FROM public.entry_rules WHERE user_id IS NOT DISTINCT FROM _user;
  cur := COALESCE(cur,'{}'::jsonb);
  newr := cur || (_patch - 'modules');
  IF _patch ? 'modules' THEN
    newr := jsonb_set(newr, '{modules}', COALESCE(cur->'modules','{}'::jsonb) || (_patch->'modules'));
  END IF;
  IF EXISTS (SELECT 1 FROM public.entry_rules WHERE user_id IS NOT DISTINCT FROM _user) THEN
    UPDATE public.entry_rules SET rules=newr, updated_by=auth.uid(), updated_at=now() WHERE user_id IS NOT DISTINCT FROM _user;
  ELSE
    INSERT INTO public.entry_rules(user_id, rules, updated_by) VALUES (_user, newr, auth.uid());
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.er_save_rules(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.er_save_rules(uuid,jsonb) TO authenticated;

-- Delete reasons (written just before a delete, checked by the trigger)
CREATE TABLE IF NOT EXISTS public.er_delete_reasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL, table_name text NOT NULL, row_id uuid NOT NULL, reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.er_delete_reasons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS er_reasons_read ON public.er_delete_reasons;
CREATE POLICY er_reasons_read ON public.er_delete_reasons FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.er_is_admin(auth.uid()));
GRANT SELECT ON public.er_delete_reasons TO authenticated;
REVOKE ALL ON public.er_delete_reasons FROM anon;

CREATE OR REPLACE FUNCTION public.er_log_delete_reason(_table text, _row uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF length(trim(COALESCE(_reason,''))) < 3 THEN RAISE EXCEPTION 'Please write a reason (at least 3 letters)'; END IF;
  INSERT INTO public.er_delete_reasons(user_id, table_name, row_id, reason) VALUES (auth.uid(), _table, _row, left(trim(_reason), 300));
END $$;
REVOKE ALL ON FUNCTION public.er_log_delete_reason(text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.er_log_delete_reason(text,uuid,text) TO authenticated;

-- Generic module trigger. Args: module, date column, amount column, amount divisor
CREATE OR REPLACE FUNCTION public.er_module_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  _u uuid := auth.uid(); m text := TG_ARGV[0]; dcol text := NULLIF(TG_ARGV[1],''); acol text := NULLIF(TG_ARGV[2],'');
  adiv numeric := COALESCE(NULLIF(TG_ARGV[3],'')::numeric,1);
  r jsonb; o jsonb; n jsonb; act text; rid uuid; lim numeric; amt numeric; oldamt numeric; d date;
  today date := (timezone('Asia/Riyadh', now()))::date; needs boolean := false; why text := '';
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN COALESCE(NEW, OLD); END IF;
  r := COALESCE(public.er_rules(_u)->'modules'->m, '{}'::jsonb);
  o := CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  n := CASE WHEN TG_OP='DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND COALESCE((n->>'is_deleted')::boolean,false) AND NOT COALESCE((o->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSIF TG_OP='UPDATE' THEN act := 'edit'; ELSE act := 'create'; END IF;
  IF act='edit' AND COALESCE((o->>'is_deleted')::boolean,false) THEN RETURN NEW; END IF;
  rid := (COALESCE(o,n)->>'id')::uuid;

  IF act='delete' AND COALESCE((r->>'delete_reason')::boolean,false)
     AND NOT EXISTS (SELECT 1 FROM public.er_delete_reasons WHERE user_id=_u AND table_name=TG_TABLE_NAME AND row_id=rid AND created_at > now() - interval '10 minutes') THEN
    RAISE EXCEPTION 'ER_BLOCKED: Please write a reason for deleting' USING ERRCODE='42501';
  END IF;

  IF act IN ('edit','delete') AND dcol IS NOT NULL THEN
    lim := NULLIF(r->>(CASE WHEN act='delete' THEN 'delete_days' ELSE 'edit_days' END),'')::numeric;
    d := NULLIF(o->>dcol,'')::date;
    IF lim IS NOT NULL AND d IS NOT NULL AND (today - d) > lim THEN needs := true; why := format('This entry is older than %s day(s). Admin approval needed', lim::int); END IF;
  END IF;
  IF act='delete' AND COALESCE((r->>'delete_needs_approval')::boolean,false) THEN needs := true; why := 'Deleting needs admin approval'; END IF;
  IF needs AND NOT public.er_use_approval(_u, act, rid, m, NULL) THEN
    RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%||%', act, rid, m, why USING ERRCODE='42501';
  END IF;

  IF act IN ('create','edit') AND acol IS NOT NULL AND NULLIF(r->>'max_amount','') IS NOT NULL THEN
    amt := COALESCE(NULLIF(n->>acol,'')::numeric,0) / adiv;
    oldamt := CASE WHEN act='edit' THEN COALESCE(NULLIF(o->>acol,'')::numeric,0) / adiv ELSE 0 END;
    IF amt > (r->>'max_amount')::numeric AND (act='create' OR amt > oldamt) THEN
      IF NOT public.er_use_approval(_u, act, CASE WHEN act='create' THEN NULL ELSE rid END, m, amt) THEN
        RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%|%|Amount % is above your limit (%). Admin approval needed', act, CASE WHEN act='create' THEN '' ELSE rid::text END, m, amt, amt, (r->>'max_amount') USING ERRCODE='42501';
      END IF;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
REVOKE ALL ON FUNCTION public.er_module_trg() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_er_module ON public.price_compare_products;
CREATE TRIGGER trg_er_module BEFORE INSERT OR UPDATE OR DELETE ON public.price_compare_products FOR EACH ROW EXECUTE FUNCTION public.er_module_trg('price_compare','','','1');
DROP TRIGGER IF EXISTS trg_er_module ON public.price_compare_records;
CREATE TRIGGER trg_er_module BEFORE INSERT OR UPDATE OR DELETE ON public.price_compare_records FOR EACH ROW EXECUTE FUNCTION public.er_module_trg('price_compare','','','1');
DROP TRIGGER IF EXISTS trg_er_module ON public.pt_entries;
CREATE TRIGGER trg_er_module BEFORE INSERT OR UPDATE OR DELETE ON public.pt_entries FOR EACH ROW EXECUTE FUNCTION public.er_module_trg('purchase_tax','entry_date','gross_halalas','100');
DROP TRIGGER IF EXISTS trg_er_module ON public.vault_documents;
CREATE TRIGGER trg_er_module BEFORE INSERT OR UPDATE OR DELETE ON public.vault_documents FOR EACH ROW EXECUTE FUNCTION public.er_module_trg('company_vault','','','1');

-- Company Vault: staff see only the document types the admin allowed
CREATE OR REPLACE FUNCTION public.er_vault_ok(_cat uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE _u uuid := auth.uid(); ids jsonb;
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN true; END IF;
  ids := public.er_rules(_u)->'modules'->'company_vault'->'visible_categories';
  IF ids IS NULL OR jsonb_typeof(ids) <> 'array' OR jsonb_array_length(ids) = 0 THEN RETURN true; END IF;
  RETURN _cat IS NOT NULL AND ids ? _cat::text;
END $$;
REVOKE ALL ON FUNCTION public.er_vault_ok(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.er_vault_ok(uuid) TO authenticated;
DROP POLICY IF EXISTS er_vault_types ON public.vault_documents;
CREATE POLICY er_vault_types ON public.vault_documents AS RESTRICTIVE FOR SELECT TO authenticated USING (public.er_vault_ok(category_id));

-- Users who can open a page (for the Entry Rules user list)
CREATE OR REPLACE FUNCTION public.er_page_users(_page text)
RETURNS TABLE(id uuid, full_name text, email text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE rkey text; roles text[];
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins' USING ERRCODE='42501'; END IF;
  rkey := CASE _page WHEN 'shop' THEN 'shop.view' WHEN 'price-compare' THEN 'price_compare.view' WHEN 'purchase-tax' THEN 'purchase_tax.view' WHEN 'company-vault' THEN 'important_papers.view' END;
  IF rkey IS NULL THEN RAISE EXCEPTION 'Unknown page'; END IF;
  roles := CASE _page WHEN 'shop' THEN ARRAY['manager','cashier','staff']
                      WHEN 'price-compare' THEN ARRAY['manager','accountant','cashier','purchaser','verifier','deliveryman','sales_delivery','salesman','staff']
                      ELSE ARRAY['manager'] END;
  RETURN QUERY
  SELECT p.id, p.full_name, p.email FROM public.profiles p
  WHERE NOT COALESCE(p.is_disabled,false) AND NOT public.er_is_admin(p.id)
    AND (CASE WHEN public.rba_controlled(p.id) THEN public.rba_has(p.id, rkey)
         ELSE EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p.id AND ur.role::text = ANY(roles))
           OR EXISTS (SELECT 1 FROM public.user_page_access a WHERE a.user_id=p.id AND a.page_key=_page) END)
  ORDER BY p.full_name;
END $$;
REVOKE ALL ON FUNCTION public.er_page_users(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.er_page_users(text) TO authenticated;
