-- Audit part 5 (sales, delivery, returns). No data rows are changed.
-- Apply after 20261231110000_review_fixes_4.sql. A missing anchor stops the whole migration.
CREATE OR REPLACE FUNCTION pg_temp.patch(_fn text, _old text, _new text) RETURNS void LANGUAGE plpgsql AS $p$
DECLARE d text := pg_get_functiondef(_fn::regprocedure);
BEGIN
  IF strpos(d, _old) = 0 THEN RAISE EXCEPTION 'anchor not found in %: %', _fn, _old; END IF;
  EXECUTE replace(d, _old, _new);
END $p$;

-- 1. PERMISSION: a Rules By Ahsan role that may create sale returns (for example Wholesaler) was always refused here,
--    because only the old roles and page grants were read. The rba_gate_* triggers on sales_returns, shop_sales and
--    pos_payments still check every write this function makes.
SELECT pg_temp.patch('public.process_sales_return(uuid,jsonb,text,text,text)',
  $o$WHERE user_id = auth.uid() AND page_key = 'sales-return'$o$,
  $n$WHERE user_id = auth.uid() AND page_key = 'sales-return'
      UNION ALL
      SELECT 1 WHERE public.rba_controlled(auth.uid())
        AND (public.rba_has(auth.uid(), 'wholesale.sale_return.create') OR public.rba_has(auth.uid(), 'sales_return.create'))$n$);

-- 2. Saudi day, not UTC: between 00:00 and 03:00 the cash refund and the return number got yesterday's date.
SELECT pg_temp.patch('public.process_sales_return(uuid,jsonb,text,text,text)',
  $o$to_char(now(), 'YYYYMMDD')$o$, $n$to_char(now() AT TIME ZONE 'Asia/Riyadh', 'YYYYMMDD')$n$);
SELECT pg_temp.patch('public.process_sales_return(uuid,jsonb,text,text,text)',
  $o$auth.uid(), now());$o$, $n$auth.uid(), (now() AT TIME ZONE 'Asia/Riyadh')::date);$n$);

-- 3. The return row is first written with 0 and filled in at the end, so the phone alert always said "0 SAR" and every new
--    return was also logged as "Edited". Now the alert is sent at the end with the real value, and the fill-in is not logged.
DROP TRIGGER IF EXISTS gs_push_created ON public.sales_returns;
SELECT pg_temp.patch('public.process_sales_return(uuid,jsonb,text,text,text)',
  $o$ALTER TABLE public.sales_returns DISABLE TRIGGER sr_no_update;$o$,
  $n$ALTER TABLE public.sales_returns DISABLE TRIGGER sr_no_update;
  ALTER TABLE public.sales_returns DISABLE TRIGGER gs_log_change;$n$);
SELECT pg_temp.patch('public.process_sales_return(uuid,jsonb,text,text,text)',
  $o$ALTER TABLE public.sales_returns ENABLE TRIGGER sr_no_update;$o$,
  $n$ALTER TABLE public.sales_returns ENABLE TRIGGER sr_no_update;
  ALTER TABLE public.sales_returns ENABLE TRIGGER gs_log_change;
  BEGIN
    PERFORM public.push_enqueue(public.push_module_label('sales_returns'), 'Created',
      public.push_money(v_return_value) || E'\n' || COALESCE(v_processed_name, 'Someone'),
      public.push_url('sales_returns', v_return_id::text, 'Created'), auth.uid());
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push failed; return kept: %', SQLERRM;
  END;$n$);

-- 4. Shop sale alert: Total Sale = cash + bank + credit - due_receivable, like everywhere else in the app.
SELECT pg_temp.patch('public.push_shop_entry_title(jsonb)',
  $o$WHEN 'sale' THEN coalesce($o$,
  $n$WHEN 'sale' THEN -coalesce(nullif(_n->>'due_receivable','')::numeric,0)+coalesce($n$);
