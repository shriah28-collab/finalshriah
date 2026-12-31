-- Third round of review fixes for the 31 Dec 2026 audit. One new read-only function: no data, policy or permission changes.
-- Apply after 20261231090000_review_fixes_2.sql.
--
-- Employees without a shop (office staff) are hidden from some logins by the table policies. The app then gets an empty
-- list, not an error, and adds up a wrong total. This tells the page only "complete" or "not complete", never who or how much.
--   _day IS NULL : is Employee Outstanding (Home) complete for this login?
--   _day given   : are the employee payments of that day (Daily Closing) complete for this login?
CREATE OR REPLACE FUNCTION public.employee_figures_complete(_day date DEFAULT NULL)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.can_read_employees() AND (
    public.has_role(auth.uid(), 'admin')
    OR CASE WHEN _day IS NULL THEN
      -- only a balance above zero counts in Employee Outstanding
      NOT EXISTS (
        SELECT 1 FROM public.employees e JOIN public.employee_entries x ON x.employee_id = e.id
         WHERE e.shop_id IS NULL AND NOT COALESCE(e.is_deleted, false) AND NOT COALESCE(x.is_deleted, false)
           AND e.user_id IS DISTINCT FROM auth.uid()
         GROUP BY e.id
        HAVING SUM(CASE WHEN x.entry_type = 'given' THEN x.amount ELSE -x.amount END) > 0)
    ELSE
      NOT EXISTS (
        SELECT 1 FROM public.employees e JOIN public.employee_entries x ON x.employee_id = e.id
         WHERE e.shop_id IS NULL AND NOT COALESCE(x.is_deleted, false) AND x.txn_date = _day
           AND e.user_id IS DISTINCT FROM auth.uid()
           AND x.created_by IS DISTINCT FROM auth.uid())
    END)
$function$;
REVOKE ALL ON FUNCTION public.employee_figures_complete(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.employee_figures_complete(date) TO authenticated, service_role;
