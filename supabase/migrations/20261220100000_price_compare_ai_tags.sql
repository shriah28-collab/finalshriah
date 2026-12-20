-- Price Compare: AI multilingual search tags (100+ per product, generated in the background).
-- Additive only: no existing product, record, alias or voice-name row is changed or removed.

-- 1) Tag status on every product. Existing products start as 'pending' → the backfill picks them up.
alter table public.price_compare_products
  add column if not exists tag_status text not null default 'pending'
    check (tag_status in ('pending','processing','completed','failed')),
  add column if not exists tag_attempts int not null default 0,
  add column if not exists tag_error text,
  add column if not exists tag_started_at timestamptz,
  add column if not exists tags_done_at timestamptz;

-- Changing the name or an important attribute marks the product for regeneration (any path: form, import, bulk).
create or replace function public.pc_products_tags_dirty() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.name, new.brand, new.unit, new.barcode, new.category, new.notes)
     is distinct from (old.name, old.brand, old.unit, old.barcode, old.category, old.notes) then
    new.tag_status := 'pending';
    new.tag_attempts := 0;
    new.tag_error := null;
  end if;
  return new;
end $$;
drop trigger if exists pc_products_tags_dirty on public.price_compare_products;
create trigger pc_products_tags_dirty before update on public.price_compare_products
  for each row execute function public.pc_products_tags_dirty();

-- 2) Tags. source = 'ai' (generated, replaced on regenerate) or 'manual' (typed by a user, never touched by AI).
create table if not exists public.price_compare_ai_tags (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.price_compare_products(id) on delete cascade,
  tag text not null check (char_length(tag) between 1 and 120),
  tag_key text not null check (char_length(tag_key) between 1 and 120),
  lang text,
  source text not null default 'ai' check (source in ('ai','manual')),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (product_id, tag_key)
);
create index if not exists price_compare_ai_tags_key on public.price_compare_ai_tags (tag_key);
create index if not exists price_compare_ai_tags_product on public.price_compare_ai_tags (product_id);

alter table public.price_compare_ai_tags enable row level security;
grant select, insert, update, delete on public.price_compare_ai_tags to authenticated;

drop policy if exists pcat_read on public.price_compare_ai_tags;
drop policy if exists pcat_insert on public.price_compare_ai_tags;
drop policy if exists pcat_update on public.price_compare_ai_tags;
drop policy if exists pcat_delete on public.price_compare_ai_tags;
create policy pcat_read on public.price_compare_ai_tags for select to authenticated using (public.pc_can_access(auth.uid()));
create policy pcat_insert on public.price_compare_ai_tags for insert to authenticated with check (public.pc_can_access(auth.uid()));
create policy pcat_update on public.price_compare_ai_tags for update to authenticated
  using (public.pc_can_access(auth.uid())) with check (public.pc_can_access(auth.uid()));
create policy pcat_delete on public.price_compare_ai_tags for delete to authenticated using (public.pc_can_access(auth.uid()));
