-- Audit CRIT-02: the delivery fee shown at checkout is now saved in the order total (computed on the server).
-- The browser still sends the items total, so older open pages keep working.
create or replace function public.public_delivery_fee(_items_total numeric)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select case
    when coalesce(nullif(settings->>'freeDeliveryLimit','')::numeric, 0) > 0
     and _items_total >= (settings->>'freeDeliveryLimit')::numeric then 0
    else greatest(coalesce(nullif(settings->>'deliveryCharge','')::numeric, 0), 0)
  end
  from (select coalesce((select w.settings from public.website_settings w where w.id = 1), '{}'::jsonb) as settings) s
$$;
revoke all on function public.public_delivery_fee(numeric) from public, anon, authenticated;

create or replace function pg_temp.patch(_fn text, _old text, _new text) returns void language plpgsql as $$
declare def text;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = _fn;
  if position(_old in def) = 0 then raise exception 'patch anchor not found in %: %', _fn, _old; end if;
  execute replace(def, _old, _new);
end $$;

select pg_temp.patch('create_public_shop_order', E'    _items,\n    _total,\n    order_status::public.shop_order_status,\n    NULL,\n    false\n  )\n  RETURNING', E'    _items,\n    _total + public.public_delivery_fee(_total),\n    order_status::public.shop_order_status,\n    NULL,\n    false\n  )\n  RETURNING');
select pg_temp.patch('update_public_shop_order', 'total = _total,', 'total = _total + public.public_delivery_fee(_total),');

-- Audit CRIT-07: a return also reduces the line's quantity and profit, not only its cost.
select pg_temp.patch('fifo_restore_return', 'v_layer_cost numeric;', E'v_layer_cost numeric;\n  v_before     numeric;\n  v_cost       numeric;');
select pg_temp.patch('fifo_restore_return', E'    new_layers := ''[]''::jsonb;\n', E'    new_layers := ''[]''::jsonb;\n    v_before := v_remaining;\n');
select pg_temp.patch('fifo_restore_return', E'    UPDATE public.sale_line_costs\n       SET layers_used = new_layers,\n           fifo_cost = COALESCE((\n             SELECT SUM((e->>''qty'')::numeric * (e->>''unit_cost'')::numeric)\n             FROM jsonb_array_elements(new_layers) e\n           ), 0)\n     WHERE id = snap.id;', E'    v_cost := COALESCE((SELECT SUM((e->>''qty'')::numeric * (e->>''unit_cost'')::numeric)\n                          FROM jsonb_array_elements(new_layers) e), 0);\n    UPDATE public.sale_line_costs\n       SET layers_used = new_layers,\n           fifo_cost = v_cost,\n           qty = greatest(snap.qty - (v_before - v_remaining), 0),\n           profit = snap.profit - (v_before - v_remaining) * snap.selling_price + (snap.fifo_cost - v_cost)\n     WHERE id = snap.id;');

-- Audit CRIT-10: page the backup fallback in primary key order (ctid order moves when a row is edited).
create or replace function public.backup_page(_table text, _offset integer, _limit integer)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare res jsonb; ord text;
begin
  if not exists (select 1 from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relname=_table) then
    raise exception 'Unknown table';
  end if;
  select string_agg(quote_ident(a.attname), ', ' order by k.n) into ord
    from pg_index i
    cross join lateral unnest(i.indkey) with ordinality k(attnum, n)
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
   where i.indrelid = format('public.%I', _table)::regclass and i.indisprimary;
  execute format('select coalesce(jsonb_agg(to_jsonb(q)), ''[]''::jsonb) from (select * from public.%I order by %s offset %s limit %s) q',
    _table, coalesce(ord, 'ctid'), greatest(_offset,0), least(greatest(_limit,1),5000)) into res;
  return res;
end $$;
