-- Import from Invoice: drafts (resume an unfinished Check prices on any device) + owner's product-matching rules.
create table if not exists public.price_compare_import_drafts (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid(),
  company_id uuid references public.purchaser_companies(id) on delete set null,
  company_name text,
  invoice_no text,
  line_count int not null default 0,
  state jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists price_compare_import_drafts_user_idx on public.price_compare_import_drafts (created_by, updated_at desc);
alter table public.price_compare_import_drafts enable row level security;
create policy "pc drafts read" on public.price_compare_import_drafts for select to authenticated
  using (created_by = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'::public.app_role) or public.has_role((select auth.uid()), 'super_admin'::public.app_role));
create policy "pc drafts insert" on public.price_compare_import_drafts for insert to authenticated
  with check (created_by = (select auth.uid()) and public.pc_can_access((select auth.uid())));
create policy "pc drafts update" on public.price_compare_import_drafts for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy "pc drafts delete" on public.price_compare_import_drafts for delete to authenticated
  using (created_by = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'::public.app_role) or public.has_role((select auth.uid()), 'super_admin'::public.app_role));
grant select, insert, update, delete on public.price_compare_import_drafts to authenticated;
-- drafts older than 7 days are removed by the app when the list is loaded (see listDrafts)

create table if not exists public.price_compare_match_rules (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('same', 'ignore', 'must')),
  words text[] not null check (cardinality(words) >= 1),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.price_compare_match_rules enable row level security;
create policy "pc match rules read" on public.price_compare_match_rules for select to authenticated
  using (public.pc_can_access((select auth.uid())));
create policy "pc match rules write" on public.price_compare_match_rules for all to authenticated
  using (public.has_role((select auth.uid()), 'admin'::public.app_role) or public.has_role((select auth.uid()), 'super_admin'::public.app_role))
  with check (public.has_role((select auth.uid()), 'admin'::public.app_role) or public.has_role((select auth.uid()), 'super_admin'::public.app_role));
grant select, insert, update, delete on public.price_compare_match_rules to authenticated;

-- Starter matching rules (owner can remove them in Price Compare → ⋮ → Matching Rules)
insert into public.price_compare_match_rules (kind, words) values
  ('same', array['THOWEEL','TOWEL']), ('must', array['ZERO']), ('must', array['DIET']), ('must', array['LIGHT']),
  ('ignore', array['NEW']), ('ignore', array['OFFER']), ('ignore', array['PROMO']);
