
-- Purchase Tax Management is Admin-only; its shop selector must not depend on Purchaser Management permissions.
CREATE OR REPLACE FUNCTION public.pt_list_shops()
RETURNS TABLE(id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT s.id, s.name FROM public.shops s
  WHERE coalesce(s.is_deleted, false) = false AND public.pt_is_admin()
  ORDER BY s.name
$function$;
