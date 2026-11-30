-- Restore chosen tables from a backup file (called only by the server for a Super Admin).
-- _data = { table: [rows...] } for the chosen tables. _replace=true empties the table first; false only adds missing rows.
-- Triggers and foreign-key checks are switched off during the load so old data goes back exactly as saved.
CREATE OR REPLACE FUNCTION public.restore_tables(_data jsonb, _tables text[], _replace boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE t text; cols text; n bigint; res jsonb := '{}'::jsonb; seq record;
BEGIN
  IF coalesce(array_length(_tables,1),0) = 0 THEN RAISE EXCEPTION 'Nothing selected'; END IF;
  PERFORM public.wipe_guard(_tables);
  SET LOCAL session_replication_role = replica;
  FOREACH t IN ARRAY _tables LOOP
    IF jsonb_typeof(_data->t) IS DISTINCT FROM 'array' THEN CONTINUE; END IF;
    SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum) INTO cols
      FROM pg_attribute a WHERE a.attrelid = format('public.%I', t)::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '';
    IF _replace THEN EXECUTE format('DELETE FROM public.%I', t); END IF;
    EXECUTE format('INSERT INTO public.%1$I (%2$s) OVERRIDING SYSTEM VALUE SELECT %2$s FROM jsonb_populate_recordset(null::public.%1$I, $1) ON CONFLICT DO NOTHING', t, cols) USING (_data->t);
    GET DIAGNOSTICS n = ROW_COUNT;
    res := res || jsonb_build_object(t, n);
    -- keep numbering going after the highest restored id
    FOR seq IN SELECT a.attname, pg_get_serial_sequence(format('public.%I', t), a.attname) AS s FROM pg_attribute a
               WHERE a.attrelid = format('public.%I', t)::regclass AND a.attnum > 0 AND NOT a.attisdropped
                 AND (a.attidentity <> '' OR EXISTS (SELECT 1 FROM pg_attrdef d WHERE d.adrelid=a.attrelid AND d.adnum=a.attnum AND pg_get_expr(d.adbin,d.adrelid) LIKE 'nextval%')) LOOP
      IF seq.s IS NOT NULL THEN EXECUTE format('SELECT setval(%L, greatest(coalesce((SELECT max(%I) FROM public.%I),0),1), (SELECT count(*)>0 FROM public.%I))', seq.s, seq.attname, t, t); END IF;
    END LOOP;
  END LOOP;
  RETURN res;
END $function$;
REVOKE ALL ON FUNCTION public.restore_tables(jsonb, text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_tables(jsonb, text[], boolean) TO service_role;

-- Which of these tables can be restored (exist and are not protected), with the rows they hold right now.
CREATE OR REPLACE FUNCTION public.restore_candidates(_tables text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE t text; n bigint; res jsonb := '{}'::jsonb;
BEGIN
  FOREACH t IN ARRAY _tables LOOP
    BEGIN
      PERFORM public.wipe_guard(ARRAY[t]);
      EXECUTE format('select count(*) from public.%I', t) INTO n;
      res := res || jsonb_build_object(t, n);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END LOOP;
  RETURN res;
END $function$;
REVOKE ALL ON FUNCTION public.restore_candidates(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_candidates(text[]) TO service_role;
