-- HIGH-07: a normal user may only edit his own display fields, never his permissions or login lock.
create or replace function public.guard_profile_self_update() returns trigger
language plpgsql set search_path to 'public' as $$
declare own text[] := array['full_name','avatar_url','mobile','landing_page','last_active_at'];
begin
  if current_user in ('authenticated','anon') and not public.has_role(auth.uid(), 'admin') then
    if (to_jsonb(new) - own) is distinct from (to_jsonb(old) - own) then
      raise exception 'Not allowed to change account permissions';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_profile_self_update on public.profiles;
create trigger guard_profile_self_update before update on public.profiles
  for each row execute function public.guard_profile_self_update();
drop policy if exists "self insert profile" on public.profiles;

-- HIGH-08: report snapshots and shared invoices are not readable by every login.
drop policy if exists "Authenticated can read owner snapshots" on storage.objects;
create policy "Authenticated can read owner snapshots" on storage.objects for select to authenticated
  using (bucket_id = 'owner-snapshots' and (public.has_role(auth.uid(), 'admin') or owner_id = auth.uid()::text));
drop policy if exists "wa_invoices staff read" on storage.objects;
create policy "wa_invoices staff read" on storage.objects for select to authenticated
  using (bucket_id = 'wa-invoices' and (public.has_role(auth.uid(), 'admin') or owner_id = auth.uid()::text));
drop policy if exists "Authenticated can view snapshots" on public.owner_report_snapshots;
create policy "Authenticated can view snapshots" on public.owner_report_snapshots for select to authenticated
  using (coalesce(is_deleted, false) = false and (created_by = auth.uid() or public.has_role(auth.uid(), 'admin')));

-- HIGH-09: old warehouse tables (the app no longer writes them), shops and parties.
drop policy if exists "auth insert wh_ledger" on public.warehouse_ledger;
create policy "auth insert wh_ledger" on public.warehouse_ledger for insert to authenticated
  with check (auth.uid() = created_by and (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager')));
drop policy if exists "auth update wh_ledger" on public.warehouse_ledger;
create policy "auth update wh_ledger" on public.warehouse_ledger for update to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager'));
drop policy if exists "auth write wh" on public.warehouse_items;
create policy "auth write wh" on public.warehouse_items for insert to authenticated
  with check (auth.uid() = created_by and (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager')));
drop policy if exists "auth write shops" on public.shops;
create policy "auth write shops" on public.shops for insert to authenticated
  with check (auth.uid() = created_by and public.has_role(auth.uid(),'admin'));
drop policy if exists "auth insert parties" on public.parties;
create policy "auth insert parties" on public.parties for insert to authenticated
  with check (auth.uid() = created_by and (
    public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'manager')
    or public.rba_allows(auth.uid(),'wholesale.suppliers.create')
    or public.rba_allows(auth.uid(),'wholesale.customers.create')));

create or replace function public.guard_cf_verify() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('authenticated','anon') and not public.cf_can_verify(auth.uid()) then
    if tg_op = 'INSERT' then
      if new.verified_by is not null or new.verified_at is not null then raise exception 'Not allowed to verify'; end if;
    elsif row(new.verify_status, new.verified_by, new.verified_at) is distinct from row(old.verify_status, old.verified_by, old.verified_at) then
      raise exception 'Not allowed to verify';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_cf_verify on public.cash_flow_purchases;
create trigger guard_cf_verify before insert or update on public.cash_flow_purchases
  for each row execute function public.guard_cf_verify();

create or replace function pg_temp.patch(_fn text, _old text, _new text) returns void language plpgsql as $$
declare def text;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = _fn;
  if position(_old in def) = 0 then raise exception 'patch anchor not found in %: %', _fn, _old; end if;
  execute replace(def, _old, _new);
end $$;

-- HIGH-09: stock count hides purchase cost from users who may not see cost.
select pg_temp.patch('stock_count_items_page', 'f.category, f.purchase_price,', 'f.category, case when public.can_view_cost() then f.purchase_price end,');
select pg_temp.patch('stock_count_summary', 'COALESCE(i.purchase_price, 0)', 'COALESCE(CASE WHEN public.can_view_cost() THEN i.purchase_price END, 0)');

-- HIGH-12: Total Sale = cash + bank + credit - due receivable (POS is the same money, never added).
select pg_temp.patch('gs_extra_snapshot_v1',
  'round(sum(coalesce(e.cash_sale,0)+coalesce(e.pos_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)),2),',
  'round(sum(coalesce(e.cash_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)-coalesce(e.due_receivable,0)),2),');
select pg_temp.patch('gs_extra_snapshot_v1',
  'round(sum(coalesce(e.cash_sale,0)+coalesce(e.pos_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)-coalesce(e.purchase_amount,0)-coalesce(e.expense_amount,0)),2)',
  'round(sum(coalesce(e.cash_sale,0)+coalesce(e.bank_sale,0)+coalesce(e.credit_sale,0)-coalesce(e.due_receivable,0)-coalesce(e.purchase_amount,0)-coalesce(e.expense_amount,0)),2)');

-- HIGH-06: keys and password copies stay out of the backup file.
select pg_temp.patch('backup_snapshot', E'c.relname not like ''\\_%''', E'c.relname not like ''\\_%'' and c.relname not in (''push_vapid'',''image_search_providers'',''erp_password_copies'')');
select pg_temp.patch('backup_table_list', 'AND c.relkind=''r'' ORDER BY', 'AND c.relkind=''r'' AND c.relname NOT IN (''push_vapid'',''image_search_providers'',''erp_password_copies'') ORDER BY');
