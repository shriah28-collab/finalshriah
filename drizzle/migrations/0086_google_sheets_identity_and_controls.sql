UPDATE public.gs_sync_sources SET key_column='product_id' WHERE table_name='wholesale_stock_checks';
CREATE FUNCTION public.gs_control(_user uuid,_action text,_job bigint DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.gs_sync_targets;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets WHERE user_id=_user FOR UPDATE;
 IF NOT (public.has_role(_user,'admin') OR public.has_role(_user,'super_admin')) THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
 IF t.lease_until>now() THEN RAISE EXCEPTION 'A synchronization batch is running. Try again shortly.'; END IF;
 IF _action='pause' THEN UPDATE public.gs_sync_targets SET paused=true WHERE user_id=_user;
 ELSIF _action='resume' THEN UPDATE public.gs_sync_targets SET paused=false,next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='initial' THEN
 IF t.spreadsheet_id IS NULL THEN RAISE EXCEPTION 'Choose a spreadsheet first'; END IF;
 UPDATE public.gs_sync_targets SET initial_requested=true,initial_completed=false,initial_source=0,initial_cursor=NULL,next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='retry' THEN
 UPDATE public.gs_sync_jobs SET status='pending',auto_retry=true,next_attempt_at=now(),error=NULL WHERE user_id=_user AND id=_job AND status='failed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Failed synchronization job not found'; END IF;
 UPDATE public.gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='reconnecting' THEN
 UPDATE public.gs_sync_targets SET reconnect_required=true WHERE user_id=_user;
 ELSIF _action='stop' THEN
 UPDATE public.gs_sync_targets SET enabled=false,paused=true WHERE user_id=_user;
 ELSE RAISE EXCEPTION 'Unknown synchronization control'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.gs_control(uuid,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_control(uuid,text,bigint) TO service_role;

CREATE OR REPLACE FUNCTION public.gs_read_records(_source text,_ids text[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.gs_sync_sources; a jsonb; v jsonb; result jsonb:='{}'::jsonb; shopname text; creator text; supplier text; customer text; employee text; product text;
BEGIN
 SELECT * INTO s FROM public.gs_sync_sources WHERE table_name=_source;
 IF s.table_name IS NULL OR cardinality(_ids)>50 THEN RAISE EXCEPTION 'Invalid source or batch'; END IF;
 EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(q)),''[]''::jsonb) FROM public.%I q WHERE %I::text=ANY($1)',s.table_name,s.key_column) INTO a USING _ids;
 FOR v IN SELECT value FROM jsonb_array_elements(a) LOOP
 shopname:=NULL;creator:=NULL;supplier:=NULL;customer:=NULL;employee:=NULL;product:=NULL;
 SELECT name INTO shopname FROM public.shops WHERE id::text=v->>'shop_id';
 SELECT name INTO creator FROM public.profiles WHERE id::text=coalesce(v->>'created_by',v->>'actor',v->>'user_id',v->>'salesman_id');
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