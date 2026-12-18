-- One rule for stock value everywhere (app, dashboard, snapshot, Google Sheet):
-- negative stock and negative cost count as zero.
CREATE OR REPLACE FUNCTION public.gs_stock_inventory_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'purchase_price',coalesce(purchase_price,0),'sale_price',coalesce(price,0),'stock',coalesce(stock,0),'stock_value',greatest(0,coalesce(stock,0))*greatest(0,coalesce(purchase_price,0))) ORDER BY name,id),'[]'::jsonb) FROM shop_products WHERE NOT coalesce(is_deleted,false);
$function$;
