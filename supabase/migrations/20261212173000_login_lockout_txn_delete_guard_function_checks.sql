-- Security fixes (2026-12-12)
-- 1. Login: 3 wrong passwords in a row lock that account for 5 minutes and alert every admin.
-- 2. Transactions: staff can no longer hard-delete a money entry through the API (only the Recycle Bin soft delete);
--    every remaining hard delete of a hand-made entry is written to entity_history with the full row.
-- 3. Five database functions now check who is calling them.

-- ===== 1. Login lockout =====
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS login_locked_until timestamptz;
UPDATE public.profiles SET failed_login_count = 0 WHERE COALESCE(failed_login_count, 0) <> 0;

CREATE OR REPLACE FUNCTION public.erp_login_match(_identifier text)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p.id FROM public.profiles p
  WHERE _identifier IS NOT NULL AND length(trim(_identifier)) > 0
    AND (
      lower(p.email) = lower(trim(_identifier))
      OR lower(p.username) = lower(trim(_identifier))
      OR p.mobile = trim(_identifier)
      OR (
        length(regexp_replace(trim(_identifier), '\D', '', 'g')) > 0
        AND regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = regexp_replace(trim(_identifier), '\D', '', 'g')
      )
    );
$function$;

CREATE OR REPLACE FUNCTION public.erp_login_locked_until(_identifier text)
 RETURNS timestamptz
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT max(p.login_locked_until) FROM public.profiles p
  WHERE p.id IN (SELECT public.erp_login_match(_identifier)) AND p.login_locked_until > now();
$function$;

CREATE OR REPLACE FUNCTION public.erp_login_failed(_identifier text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  p record; v_count int; v_until timestamptz; v_left int := NULL; v_name text;
BEGIN
  FOR p IN SELECT pr.id, pr.failed_login_count, pr.last_failed_at,
                  coalesce(nullif(pr.full_name,''), nullif(pr.username,''), split_part(coalesce(pr.email,''),'@',1)) AS nm
             FROM public.profiles pr WHERE pr.id IN (SELECT public.erp_login_match(_identifier)) FOR UPDATE
  LOOP
    -- Wrong tries older than one hour do not count towards a lock.
    v_count := CASE WHEN p.last_failed_at IS NULL OR p.last_failed_at < now() - interval '1 hour'
                    THEN 0 ELSE COALESCE(p.failed_login_count, 0) END + 1;
    IF v_count >= 3 THEN
      v_until := now() + interval '5 minutes';
      UPDATE public.profiles SET failed_login_count = 0, last_failed_at = now(), login_locked_until = v_until WHERE id = p.id;
      v_name := coalesce(p.nm, 'A user');
      BEGIN
        INSERT INTO public.push_outbox (module, action, title, body, url, actor, target)
        SELECT 'Login Locked', 'Created', 'Login locked: ' || v_name,
               v_name || ' entered a wrong password 3 times. Login is blocked for 5 minutes (until '
                 || to_char(v_until AT TIME ZONE 'Asia/Riyadh', 'HH12:MI AM') || ').',
               '/settings?section=security', p.id, ur.user_id
          FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role IN ('admin', 'super_admin')) ur;
        PERFORM public.push_dispatch();
      EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Login lock alert failed: %', SQLERRM;
      END;
      BEGIN
        INSERT INTO public.app_operation_audit (user_id, module, action, status, details)
        VALUES (p.id, 'login-security', 'login_locked', 'success', jsonb_build_object('until', v_until, 'attempts', 3));
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    ELSE
      UPDATE public.profiles SET failed_login_count = v_count, last_failed_at = now() WHERE id = p.id;
      v_left := LEAST(COALESCE(v_left, 3 - v_count), 3 - v_count);
    END IF;
  END LOOP;
  RETURN jsonb_build_object('locked_until', v_until, 'tries_left', v_left);
END $function$;

-- Old name kept so nothing that still calls it breaks.
CREATE OR REPLACE FUNCTION public.bump_failed_login(_identifier text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT public.erp_login_failed(_identifier); $function$;

CREATE OR REPLACE FUNCTION public.reset_failed_login()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  UPDATE public.profiles
    SET failed_login_count = 0, last_failed_at = NULL, login_locked_until = NULL
  WHERE id = auth.uid() AND auth.uid() IS NOT NULL;
$function$;

REVOKE EXECUTE ON FUNCTION public.erp_login_match(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.erp_login_locked_until(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.erp_login_failed(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.bump_failed_login(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reset_failed_login() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_login_match(text), public.erp_login_locked_until(text), public.erp_login_failed(text), public.bump_failed_login(text) TO service_role;

-- Login & Security page shows the lock.
DROP FUNCTION IF EXISTS public.settings_security_users();
CREATE FUNCTION public.settings_security_users()
 RETURNS TABLE(user_id uuid, email text, full_name text, last_sign_in_at timestamp with time zone, sessions integer, last_agent text, last_ip text, last_active timestamp with time zone, failed_logins integer, last_failed_at timestamp with time zone, banned boolean, devices jsonb, has_password_copy boolean, locked_until timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select u.id, u.email::text, p.full_name::text, u.last_sign_in_at,
    (select count(*)::int from auth.sessions s where s.user_id=u.id),
    (select s.user_agent::text from auth.sessions s where s.user_id=u.id order by coalesce(s.refreshed_at, s.updated_at, s.created_at) desc limit 1),
    (select s.ip::text from auth.sessions s where s.user_id=u.id order by coalesce(s.refreshed_at, s.updated_at, s.created_at) desc limit 1),
    greatest(p.last_active_at, (select max(coalesce(s.refreshed_at, s.updated_at, s.created_at)) from auth.sessions s where s.user_id=u.id), u.last_sign_in_at),
    coalesce(p.failed_login_count,0)::int, p.last_failed_at,
    (u.banned_until is not null and u.banned_until > now()),
    coalesce((select jsonb_agg(jsonb_build_object('agent', s.user_agent, 'ip', s.ip::text, 'since', s.created_at, 'last', coalesce(s.refreshed_at, s.updated_at, s.created_at)) order by coalesce(s.refreshed_at, s.updated_at, s.created_at) desc) from auth.sessions s where s.user_id=u.id), '[]'::jsonb),
    exists(select 1 from public.erp_password_copies c where c.user_id=u.id),
    case when p.login_locked_until > now() then p.login_locked_until end
  from auth.users u left join public.profiles p on p.id = u.id
  order by 8 desc nulls last;
$function$;
REVOKE EXECUTE ON FUNCTION public.settings_security_users() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settings_security_users() TO service_role;

-- ===== 2. Transactions: no silent hard delete =====
CREATE OR REPLACE FUNCTION public.guard_transaction_hard_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Rows mirrored from shop/employee/warehouse/expense entries are rebuilt by their own triggers (nested); leave those alone.
  IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Transactions cannot be permanently deleted. Use Delete (it goes to the Recycle Bin).';
  END IF;
  INSERT INTO public.entity_history (entity_type, entity_id, action, changes, changed_by)
  VALUES ('transactions', OLD.id, 'hard_delete', jsonb_build_object('deleted_row', to_jsonb(OLD)), auth.uid());
  RETURN OLD;
END $function$;

DROP TRIGGER IF EXISTS trg_guard_transaction_hard_delete ON public.transactions;
CREATE TRIGGER trg_guard_transaction_hard_delete BEFORE DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.guard_transaction_hard_delete();
REVOKE EXECUTE ON FUNCTION public.guard_transaction_hard_delete() FROM PUBLIC, anon, authenticated;

-- ===== 3. Caller checks =====
CREATE OR REPLACE FUNCTION public.start_stock_count_session(_session_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_count integer; v_shop uuid; v_status text;
BEGIN
  SELECT shop_id, status INTO v_shop, v_status FROM public.stock_count_sessions
   WHERE id = _session_id AND COALESCE(is_deleted, false) = false FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF auth.uid() IS NULL OR NOT public.user_can_access_shop(auth.uid(), v_shop) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  -- Starting again wipes counted items, so only a new (draft) session may be started; admins may restart any unapproved one.
  IF v_status = 'approved' OR (NOT public.has_role(auth.uid(), 'admin') AND (v_status <> 'draft'
      OR EXISTS (SELECT 1 FROM public.stock_count_items i WHERE i.session_id = _session_id AND i.physical_qty IS NOT NULL))) THEN
    RAISE EXCEPTION 'This stock count has already started';
  END IF;

  DELETE FROM public.stock_count_items WHERE session_id = _session_id;

  INSERT INTO public.stock_count_items
    (session_id, product_id, barcode, name, category, purchase_price, frozen_qty)
  SELECT _session_id, p.id, NULLIF(p.barcode,''), p.name, NULL, COALESCE(p.purchase_price, 0), COALESCE(p.stock, 0)
  FROM public.shop_products p
  WHERE COALESCE(p.is_deleted, false) = false;

  SELECT count(*) INTO v_count FROM public.stock_count_items WHERE session_id = _session_id;

  UPDATE public.stock_count_sessions
     SET total_products = v_count, counted_products = 0, updated_at = now()
   WHERE id = _session_id;

  RETURN v_count;
END $function$;

CREATE OR REPLACE FUNCTION public.refresh_stock_count_progress(_session_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_counted integer;
  v_total integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.stock_count_sessions s
     WHERE s.id = _session_id AND public.user_can_access_shop(auth.uid(), s.shop_id)) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT COUNT(*), COUNT(physical_qty) INTO v_total, v_counted
  FROM public.stock_count_items
  WHERE session_id = _session_id;

  UPDATE public.stock_count_sessions
     SET counted_products = COALESCE(v_counted, 0),
         total_products = COALESCE(v_total, total_products),
         status = CASE
           WHEN status = 'approved' THEN status
           WHEN COALESCE(v_total, 0) > 0 AND COALESCE(v_counted, 0) >= COALESCE(v_total, 0) THEN 'completed'
           ELSE 'in_progress'
         END,
         updated_at = now()
   WHERE id = _session_id;
END $function$;

-- Only used inside other database functions and the scheduler, never by the app directly.
REVOKE EXECUTE ON FUNCTION public.pt_get_ledger(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.push_alert_tick() FROM PUBLIC, anon, authenticated;

-- Only creates the single settings row if it is missing; a signed-in user is required.
CREATE OR REPLACE FUNCTION public.ensure_app_settings()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  INSERT INTO public.app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
END $function$;
REVOKE EXECUTE ON FUNCTION public.ensure_app_settings() FROM PUBLIC, anon;
