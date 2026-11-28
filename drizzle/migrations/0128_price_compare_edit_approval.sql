-- Price Compare: edit also needs admin approval (rule edit_needs_approval); users with the delete-approval rule can reach the
-- approval flow even for rows they do not own; the written delete reason travels with the request.
UPDATE public.entry_rules SET rules = jsonb_set(rules, '{modules,price_compare,edit_needs_approval}', 'true'::jsonb, true) WHERE user_id IS NULL;

DO $$
DECLARE def text;
BEGIN
  def := pg_get_functiondef('public.er_module_trg'::regproc);
  IF def NOT LIKE '%edit_needs_approval%' THEN
    def := replace(def, E'  IF needs AND NOT public.er_use_approval(_u, act, rid, m, NULL) THEN',
      E'  IF act=''edit'' AND COALESCE((r->>''edit_needs_approval'')::boolean,false) THEN needs := true; why := ''Editing needs admin approval''; END IF;\n  IF needs AND NOT public.er_use_approval(_u, act, rid, m, NULL) THEN');
    EXECUTE def;
  END IF;
END $$;

DROP POLICY IF EXISTS "pc records delete" ON public.price_compare_records;
CREATE POLICY "pc records delete" ON public.price_compare_records FOR DELETE USING (
  (SELECT auth.uid()) = user_id OR has_role((SELECT auth.uid()), 'admin'::app_role) OR has_role((SELECT auth.uid()), 'super_admin'::app_role)
  OR (pc_can_access((SELECT auth.uid())) AND COALESCE((public.er_rules((SELECT auth.uid()))->'modules'->'price_compare'->>'delete_needs_approval')::boolean, false)));
DROP POLICY IF EXISTS "pc products delete" ON public.price_compare_products;
CREATE POLICY "pc products delete" ON public.price_compare_products FOR DELETE USING (
  (SELECT auth.uid()) = user_id OR has_role((SELECT auth.uid()), 'admin'::app_role) OR has_role((SELECT auth.uid()), 'super_admin'::app_role)
  OR (pc_can_access((SELECT auth.uid())) AND COALESCE((public.er_rules((SELECT auth.uid()))->'modules'->'price_compare'->>'delete_needs_approval')::boolean, false)));

CREATE OR REPLACE FUNCTION public.er_request_approval(_action text, _entry uuid, _type text, _amount numeric, _reason text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _id uuid; why text := _reason; dr text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF _entry IS NOT NULL THEN
    SELECT reason INTO dr FROM public.er_delete_reasons WHERE user_id = auth.uid() AND row_id = _entry ORDER BY created_at DESC LIMIT 1;
    IF dr IS NOT NULL AND btrim(dr) <> '' THEN why := 'Reason: ' || dr; END IF;
  END IF;
  SELECT id INTO _id FROM public.entry_approvals WHERE requested_by=auth.uid() AND action=_action AND status='pending'
    AND entry_id IS NOT DISTINCT FROM _entry AND entry_type IS NOT DISTINCT FROM _type LIMIT 1;
  IF _id IS NOT NULL THEN
    UPDATE public.entry_approvals SET amount=_amount, reason=left(why,300) WHERE id=_id;
    RETURN _id;
  END IF;
  INSERT INTO public.entry_approvals(requested_by,action,entry_id,entry_type,amount,reason)
  VALUES (auth.uid(),_action,_entry,_type,_amount,left(why,300)) RETURNING id INTO _id;
  RETURN _id;
END $function$;

-- policies must use a definer helper (authenticated cannot execute er_rules directly)
CREATE OR REPLACE FUNCTION public.er_pc_delete_needs() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.pc_can_access(auth.uid()) AND COALESCE((public.er_rules(auth.uid())->'modules'->'price_compare'->>'delete_needs_approval')::boolean, false)
$$;
GRANT EXECUTE ON FUNCTION public.er_pc_delete_needs() TO authenticated;
DROP POLICY IF EXISTS "pc records delete" ON public.price_compare_records;
CREATE POLICY "pc records delete" ON public.price_compare_records FOR DELETE USING (
  (SELECT auth.uid()) = user_id OR has_role((SELECT auth.uid()), 'admin'::app_role) OR has_role((SELECT auth.uid()), 'super_admin'::app_role) OR public.er_pc_delete_needs());
DROP POLICY IF EXISTS "pc products delete" ON public.price_compare_products;
CREATE POLICY "pc products delete" ON public.price_compare_products FOR DELETE USING (
  (SELECT auth.uid()) = user_id OR has_role((SELECT auth.uid()), 'admin'::app_role) OR has_role((SELECT auth.uid()), 'super_admin'::app_role) OR public.er_pc_delete_needs());
