CREATE OR REPLACE FUNCTION public.gs_read_records(_source text,_ids text[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.gs_sync_sources; a jsonb; v jsonb; result jsonb:='{}'::jsonb; shopname text; creator text; supplier text; customer text; employee text; product text;
BEGIN
 SELECT * INTO s FROM public.gs_sync_sources WHERE table_name=_source;
 IF s.table_name IS NULL OR cardinality(_ids)>50 THEN RAISE EXCEPTION 'Invalid source or batch'; END IF;
 EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(q)),''[]''::jsonb) FROM public.%I q WHERE %I::text=ANY($1)',s.table_name,s.key_column) INTO a USING _ids;
 FOR v IN SELECT value FROM jsonb_array_elements(a) LOOP
 shopname:=NULL;creator:=NULL;supplier:=NULL;customer:=NULL;employee:=NULL;product:=NULL;
 SELECT name INTO shopname FROM public.shops WHERE id::text=v->>'shop_id';
 SELECT full_name INTO creator FROM public.profiles WHERE id::text=coalesce(v->>'created_by',v->>'actor',v->>'user_id',v->>'salesman_id');
 SELECT name INTO supplier FROM public.purchaser_companies WHERE id::text=v->>'company_id';
 SELECT name INTO employee FROM public.employees WHERE id::text=v->>'employee_id';
 IF _source LIKE 'website_%' THEN SELECT name INTO customer FROM public.website_customers WHERE id::text=v->>'customer_id';
 ELSIF _source LIKE 'salesman_%' THEN SELECT name INTO customer FROM public.parties WHERE id::text=v->>'customer_id';
 ELSE SELECT name INTO customer FROM public.pos_customers WHERE id::text=v->>'customer_id'; END IF;
 SELECT name INTO product FROM public.shop_products WHERE id::text=v->>'product_id';
 result:=result || jsonb_build_object(v->>s.key_column,v || jsonb_build_object('erp_shop_name',shopname,'erp_created_by_name',creator,'erp_supplier_name',coalesce(supplier,v->>'supplier_name'),'erp_customer_name',coalesce(customer,v->>'customer_name'),'erp_employee_name',employee,'erp_product_name',product));
 END LOOP;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.gs_read_records(text,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_read_records(text,text[]) TO service_role;