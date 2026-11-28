-- Price Compare entry rules: can_add / can_edit / can_delete (missing = allowed). Non-admins only.
DO $$
DECLARE def text;
BEGIN
  def := pg_get_functiondef('public.er_module_trg'::regproc);
  IF def NOT LIKE '%can_add%' THEN
    def := replace(def, E'  rid := (COALESCE(o,n)->>''id'')::uuid;\n',
      E'  rid := (COALESCE(o,n)->>''id'')::uuid;\n  IF m = ''price_compare'' AND COALESCE((r->>(CASE act WHEN ''create'' THEN ''can_add'' WHEN ''edit'' THEN ''can_edit'' ELSE ''can_delete'' END))::boolean, true) = false THEN\n    RAISE EXCEPTION ''ER_BLOCKED: You are not allowed to % in Price Compare'', CASE act WHEN ''create'' THEN ''add'' ELSE act END USING ERRCODE=''42501'';\n  END IF;\n');
    EXECUTE def;
  END IF;
END $$;
