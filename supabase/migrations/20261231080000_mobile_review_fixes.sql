-- Fixes from the review of the 31 Dec 2026 audit changes. Only functions: no data rows are changed.
-- Apply after 20261231070000_security_audit_fixes.sql. A missing anchor stops the whole migration.
CREATE OR REPLACE FUNCTION pg_temp.patch(_fn text, _old text, _new text) RETURNS void LANGUAGE plpgsql AS $p$
DECLARE d text := pg_get_functiondef(_fn::regprocedure);
BEGIN
  IF strpos(d, _old) = 0 THEN RAISE EXCEPTION 'anchor not found in %: %', _fn, _old; END IF;
  EXECUTE replace(d, _old, _new);
END $p$;

-- 1. Closed month: a record can no longer be moved OUT of it by changing its date.
SELECT pg_temp.patch('public.enforce_month_lock()',
  'v_date := COALESCE(NEW.txn_date, OLD.txn_date);',
  $n$v_date := COALESCE(NEW.txn_date, OLD.txn_date);
    IF OLD.txn_date IS DISTINCT FROM NEW.txn_date AND public.is_month_closed(OLD.txn_date) THEN
      RAISE EXCEPTION 'MONTH_CLOSED: % is inside a closed month (%). Reopen the month to make changes.',
        TG_TABLE_NAME, to_char(OLD.txn_date,'YYYY-MM');
    END IF;$n$);

-- 2. Old-style logins that were given the Reports or Daily Closing page by hand keep the employee figures there.
--    A role default is not enough on purpose: that would open salaries to every staff login.
CREATE OR REPLACE FUNCTION public.can_read_employees()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.selected_module_read('employees', ARRAY['employees.view','reports.view','summary.view','daily_closing.view'])
      OR (NOT public.rba_controlled(auth.uid())
          AND (public.has_role(auth.uid(), 'accountant')
            OR EXISTS (SELECT 1 FROM public.user_page_access p
                        WHERE p.user_id = auth.uid() AND p.page_key IN ('reports','daily-closing'))))
$function$;
REVOKE ALL ON FUNCTION public.can_read_employees() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_employees() TO authenticated, service_role;

-- 3. Stock Count: a counted quantity cannot be below zero.
SELECT pg_temp.patch('public.save_stock_count_item(uuid,numeric)',
  $o$RAISE EXCEPTION 'Not authenticated'; END IF;$o$,
  $n$RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _qty < 0 THEN RAISE EXCEPTION 'Quantity cannot be negative'; END IF;$n$);

-- 4. FIFO: only a line taken in this same save counts as "already taken". Before, movements from the first save
--    of an edited or restored sale also counted, so stock without a layer was not picked up.
SELECT pg_temp.patch('public.fifo_consume(uuid,text,uuid,numeric,text,uuid,text,boolean)',
  'x.product_id = _product) THEN',
  'x.product_id = _product AND x.qty < 0 AND x.created_at = now()) THEN');
