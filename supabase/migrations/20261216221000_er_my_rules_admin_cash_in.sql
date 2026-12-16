-- Admins get no Entry Rules limits, but the Purchase Tax "Cash Received entry" switch (default rule)
-- now also decides for admins whether Cash Received / Cash Remaining show (owner's choice, 16 Dec 2026).
CREATE OR REPLACE FUNCTION public.er_my_rules()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT CASE WHEN auth.uid() IS NULL OR public.er_is_admin(auth.uid())
  THEN jsonb_build_object('admin', true, 'admin_cash_in',
         COALESCE((SELECT (rules->'modules'->'purchase_tax'->>'can_cash_in')::boolean FROM public.entry_rules WHERE user_id IS NULL), true))
  ELSE public.er_rules(auth.uid()) END $function$;
