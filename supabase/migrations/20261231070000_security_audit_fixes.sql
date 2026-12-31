-- Security audit fixes (HIGH / MEDIUM). Only policies, functions and triggers: no data rows are changed.
-- Apply after 20261231060000_stock_audit_fixes.sql. "Manager" = login role `admin`; Super Admin = `super_admin` + `admin`.

-- ===== 1. Account levels: only a Super Admin gives or removes them =====
-- The app changes levels through the server (service role), which already checks for a Super Admin.
DROP POLICY IF EXISTS "admin manage roles" ON public.user_roles;
DROP POLICY IF EXISTS "super admin manage roles" ON public.user_roles;
CREATE POLICY "super admin manage roles" ON public.user_roles FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'super_admin'))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'super_admin'));

-- ===== 2. Profiles: the login fields (email, username, disabled...) are changed by the server only =====
-- Reading stays with "self or admin read profiles".
DROP POLICY IF EXISTS "admin manage profiles" ON public.profiles;
DROP POLICY IF EXISTS "admin update profiles" ON public.profiles;
CREATE POLICY "admin update profiles" ON public.profiles FOR UPDATE TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin') OR public.has_role((SELECT auth.uid()), 'super_admin'))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin') OR public.has_role((SELECT auth.uid()), 'super_admin'));
DROP POLICY IF EXISTS "super admin manage profiles" ON public.profiles;
CREATE POLICY "super admin manage profiles" ON public.profiles FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'super_admin'))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'super_admin'));

CREATE OR REPLACE FUNCTION public.guard_profile_self_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE own text[] := ARRAY['full_name','avatar_url','mobile','landing_page','last_active_at'];
BEGIN
  IF current_user IN ('authenticated','anon') AND NOT public.has_role(auth.uid(), 'super_admin') THEN
    IF (to_jsonb(NEW) - own) IS DISTINCT FROM (to_jsonb(OLD) - own) THEN
      RAISE EXCEPTION 'Not allowed to change account permissions';
    END IF;
    IF OLD.id IS DISTINCT FROM auth.uid()
       AND (public.has_role(OLD.id, 'admin') OR public.has_role(OLD.id, 'super_admin')) THEN
      RAISE EXCEPTION 'Only a Super Admin can change a Manager or Super Admin account';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

-- ===== 3. My Wallet: staff cannot verify their own deposit =====
-- Own expenses stay verified by the person who adds them (owner's rule).
CREATE OR REPLACE FUNCTION public.guard_own_deposit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR public.has_role(uid, 'admin') OR public.has_role(uid, 'super_admin') OR public.has_role(uid, 'manager') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'This entry cannot be moved to another employee';
    END IF;
    NEW.created_at := OLD.created_at;  -- the 24-hour edit limit counts from here
    -- Nothing about the money or the verification changed (for example a delete): leave the status as it is.
    IF OLD.kind = 'deposit'
       AND (NEW.kind, NEW.status, NEW.amount, NEW.txn_date, NEW.verified_by, NEW.verified_at)
           IS NOT DISTINCT FROM (OLD.kind, OLD.status, OLD.amount, OLD.txn_date, OLD.verified_by, OLD.verified_at) THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.kind = 'deposit' THEN
    IF NEW.status IS DISTINCT FROM 'pending' THEN
      RAISE EXCEPTION 'A deposit must be verified by an admin';
    END IF;
    NEW.verified_by := NULL;
    NEW.verified_at := NULL;
  END IF;
  RETURN NEW;
END $function$;
REVOKE EXECUTE ON FUNCTION public.guard_own_deposit() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_own_deposit ON public.employee_expenses;
CREATE TRIGGER guard_own_deposit BEFORE INSERT OR UPDATE ON public.employee_expenses
  FOR EACH ROW EXECUTE FUNCTION public.guard_own_deposit();

-- ===== 4. Salary, Iqama and advances: shop access alone is not enough =====
-- Kept for the pages that show them: Employees, Reports, Home and Daily Closing. Everyone still reads their own record.
CREATE OR REPLACE FUNCTION public.can_read_employees()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.selected_module_read('employees', ARRAY['employees.view','reports.view','summary.view','daily_closing.view'])
      OR (NOT public.rba_controlled(auth.uid()) AND public.has_role(auth.uid(), 'accountant'))
$function$;
REVOKE ALL ON FUNCTION public.can_read_employees() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_employees() TO authenticated, service_role;

DROP POLICY IF EXISTS "scoped read employees" ON public.employees;
CREATE POLICY "scoped read employees" ON public.employees FOR SELECT TO authenticated
  USING ((SELECT public.can_read_employees()) AND public.user_can_access_shop((SELECT auth.uid()), shop_id));

DROP POLICY IF EXISTS "auth read employee_entries" ON public.employee_entries;
CREATE POLICY "auth read employee_entries" ON public.employee_entries FOR SELECT TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin')
    OR created_by = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.employees e
                WHERE e.id = employee_entries.employee_id
                  AND (e.user_id = (SELECT auth.uid())
                    OR ((SELECT public.can_read_employees()) AND e.shop_id IS NOT NULL
                        AND public.user_can_access_shop((SELECT auth.uid()), e.shop_id)))));

-- ===== 5. Transactions: staff rows come only from shop / employee / expense entries =====
-- Those entries write here through their own database triggers, which these policies do not touch.
DROP POLICY IF EXISTS "scoped insert txn" ON public.transactions;
CREATE POLICY "scoped insert txn" ON public.transactions FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = created_by
    AND (public.has_role((SELECT auth.uid()), 'admin') OR public.has_role((SELECT auth.uid()), 'manager'))
    AND public.user_can_access_shop((SELECT auth.uid()), shop_id));
DROP POLICY IF EXISTS "scoped update txn" ON public.transactions;
CREATE POLICY "scoped update txn" ON public.transactions FOR UPDATE TO authenticated
  USING ((public.has_role((SELECT auth.uid()), 'admin')
      OR (public.has_role((SELECT auth.uid()), 'manager') AND created_by = (SELECT auth.uid())))
    AND public.user_can_access_shop((SELECT auth.uid()), shop_id));

-- ===== 6. Stock Count: needs the Stock Count permission =====
-- A wholesale count has no shop. Before, that let every old-style login in and kept Rules By Ahsan users out.
CREATE OR REPLACE FUNCTION public.can_count_stock(_user uuid, _shop uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(_user = auth.uid()
    AND public.selected_module_read('store-admin', ARRAY['wholesale.more_menu.stock_count'])
    AND (_shop IS NULL OR public.user_can_access_shop(_user, _shop)), false)
$function$;
REVOKE ALL ON FUNCTION public.can_count_stock(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_count_stock(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION pg_temp.use_count_permission(_fn text) RETURNS void LANGUAGE plpgsql AS $p$
DECLARE d text := pg_get_functiondef(_fn::regprocedure);
BEGIN
  IF strpos(d, 'public.user_can_access_shop(') = 0 THEN RAISE EXCEPTION 'anchor not found in %', _fn; END IF;
  EXECUTE replace(d, 'public.user_can_access_shop(', 'public.can_count_stock(');
END $p$;
SELECT pg_temp.use_count_permission(f) FROM unnest(ARRAY[
  'public.start_stock_count_session(uuid)', 'public.reset_stock_count_session(uuid)',
  'public.refresh_stock_count_progress(uuid)', 'public.stock_count_summary(uuid)',
  'public.stock_count_items_page(uuid,integer,integer,text,text)',
  'public.save_stock_count_item(uuid,numeric)', 'public.stock_count_item_by_code(uuid,text)',
  'public.approve_stock_count(uuid,jsonb)', 'public.end_stock_count_session(uuid)', 'public.reapply_stock_count(uuid)']) f;

DROP POLICY IF EXISTS sc_items_all ON public.stock_count_items;
CREATE POLICY sc_items_all ON public.stock_count_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.stock_count_sessions s
                  WHERE s.id = stock_count_items.session_id AND public.can_count_stock((SELECT auth.uid()), s.shop_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stock_count_sessions s
                  WHERE s.id = stock_count_items.session_id AND public.can_count_stock((SELECT auth.uid()), s.shop_id)));
DROP POLICY IF EXISTS sc_adj_select ON public.stock_count_adjustments;
CREATE POLICY sc_adj_select ON public.stock_count_adjustments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.stock_count_sessions s
                  WHERE s.id = stock_count_adjustments.session_id AND public.can_count_stock((SELECT auth.uid()), s.shop_id)));
DROP POLICY IF EXISTS sc_sessions_insert ON public.stock_count_sessions;
CREATE POLICY sc_sessions_insert ON public.stock_count_sessions FOR INSERT TO authenticated
  WITH CHECK (public.can_count_stock((SELECT auth.uid()), shop_id));
DROP POLICY IF EXISTS sc_sessions_select ON public.stock_count_sessions;
CREATE POLICY sc_sessions_select ON public.stock_count_sessions FOR SELECT TO authenticated
  USING (public.can_count_stock((SELECT auth.uid()), shop_id));
DROP POLICY IF EXISTS sc_sessions_update ON public.stock_count_sessions;
CREATE POLICY sc_sessions_update ON public.stock_count_sessions FOR UPDATE TO authenticated
  USING (public.can_count_stock((SELECT auth.uid()), shop_id))
  WITH CHECK (public.can_count_stock((SELECT auth.uid()), shop_id));

-- ===== 7. Customer statement in Google Sheets: returns with their own date =====
DO $do$
DECLARE d text := pg_get_functiondef('public.gs_wholesale_summary_snapshot()'::regprocedure);
BEGIN
  IF strpos(d, $a$'allocations',(SELECT$a$) = 0 THEN RAISE EXCEPTION 'anchor not found in gs_wholesale_summary_snapshot'; END IF;
  EXECUTE replace(d, $a$'allocations',(SELECT$a$,
    $n$'returns',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at,r.id),'[]'::jsonb) FROM (SELECT sr.id,sr.sale_id,sr.created_at,sr.return_value,sr.refund_amount FROM sales_returns sr)r),
 'allocations',(SELECT$n$);
END $do$;
