CREATE OR REPLACE FUNCTION public.pm_list_shops()
 RETURNS TABLE(id uuid, name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT s.id, s.name FROM public.shops s
  WHERE coalesce(s.is_deleted,false) = false AND public.pm_has(auth.uid(),'view')
    AND (public.pm_is_admin(auth.uid()) OR public.user_can_access_shop(auth.uid(), s.id)
      OR EXISTS (SELECT 1 FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
                 JOIN public.rba_role_pm_shops ps ON ps.role_id=r.id AND ps.shop_id=s.id
                 WHERE ur.user_id=auth.uid() AND ur.status='active'))
  ORDER BY s.name
$function$;