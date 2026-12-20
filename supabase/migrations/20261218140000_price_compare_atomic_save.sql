-- One transaction per product (including each invoice line). Existing RLS and
-- approval triggers run as the caller. Keep only the request identity for retries.
create table public.pc_save_receipts (
  user_id uuid not null default auth.uid(),
  request_id uuid not null,
  product_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, request_id)
);
alter table public.pc_save_receipts enable row level security;
revoke all on public.pc_save_receipts from public, anon, authenticated;
grant select, insert on public.pc_save_receipts to authenticated;
create policy pc_receipt_read on public.pc_save_receipts for select to authenticated using (user_id = auth.uid());
create policy pc_receipt_insert on public.pc_save_receipts for insert to authenticated with check (user_id = auth.uid());

create or replace function public.pc_save_product(
  _request uuid, _id uuid, _product jsonb, _changes jsonb
) returns public.price_compare_products
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  actor uuid := auth.uid();
  pid uuid := coalesce(_id, gen_random_uuid());
  p public.price_compare_products;
  item jsonb;
  rid uuid;
begin
  if actor is null or _request is null or jsonb_typeof(_changes) is distinct from 'array'
    or jsonb_typeof(_product) is distinct from 'object' then
    raise exception 'Invalid save request';
  end if;
  insert into public.pc_save_receipts(user_id,request_id,product_id)
    values(actor,_request,pid) on conflict do nothing;
  if not found then
    select product_id into strict pid from public.pc_save_receipts where user_id=actor and request_id=_request;
    select * into strict p from public.price_compare_products where id=pid;
    return p;
  end if;
  if _id is null then
    insert into public.price_compare_products(id,user_id,name,barcode,category,brand,unit,notes,image_url,sale_price,sale_price_unit,pcs_per_ctn)
    values(pid,actor,trim(_product->>'name'),_product->>'barcode',_product->>'category',_product->>'brand',
      _product->>'unit',_product->>'notes',_product->>'image_url',(_product->>'sale_price')::numeric,
      coalesce(_product->>'sale_price_unit','ctn'),(_product->>'pcs_per_ctn')::int) returning * into strict p;
  elsif _product <> '{}'::jsonb then
    update public.price_compare_products set
      name=case when _product ? 'name' then trim(_product->>'name') else name end,
      barcode=case when _product ? 'barcode' then _product->>'barcode' else barcode end,
      image_url=case when _product ? 'image_url' then _product->>'image_url' else image_url end,
      sale_price=case when _product ? 'sale_price' then (_product->>'sale_price')::numeric else sale_price end,
      sale_price_unit=coalesce(_product->>'sale_price_unit',sale_price_unit),
      pcs_per_ctn=case when _product ? 'pcs_per_ctn' then (_product->>'pcs_per_ctn')::int else pcs_per_ctn end
      where id=pid returning * into strict p;
  else
    select * into strict p from public.price_compare_products where id=pid;
  end if;
  if nullif(trim(p.name),'') is null or p.sale_price < 0 then raise exception 'Invalid product or sale price'; end if;
  for item in select value from jsonb_array_elements(_changes) loop
    rid := (item->>'id')::uuid;
    if item->>'action' = 'delete' then
      delete from public.price_compare_records where id=rid and product_id=pid;
      if not found then raise exception 'Price not found or delete denied'; end if;
    elsif rid is null then
      if nullif(trim(item->>'supplier_name'),'') is null or coalesce((item->>'purchase_price')::numeric,0)<=0
        then raise exception 'Invalid company price'; end if;
      insert into public.price_compare_records(created_at,user_id,product_id,record_date,supplier_name,purchase_price,price_unit,image_url)
        values(clock_timestamp(),actor,pid,(item->>'record_date')::date,item->>'supplier_name',(item->>'purchase_price')::numeric,item->>'price_unit',item->>'image_url');
    else
      if item ? 'purchase_price' and coalesce((item->>'purchase_price')::numeric,0)<=0 then raise exception 'Invalid price'; end if;
      if item ? 'supplier_name' and nullif(trim(item->>'supplier_name'),'') is null then raise exception 'Invalid company'; end if;
      update public.price_compare_records set
        record_date=coalesce((item->>'record_date')::date,record_date),
        supplier_name=coalesce(item->>'supplier_name',supplier_name),
        purchase_price=coalesce((item->>'purchase_price')::numeric,purchase_price),
        image_url=case when item ? 'image_url' then item->>'image_url' else image_url end
        where id=rid and product_id=pid;
      if not found then raise exception 'Price not found or edit denied'; end if;
    end if;
  end loop;
  return p;
end $$;
revoke all on function public.pc_save_product(uuid,uuid,jsonb,jsonb) from public, anon;
grant execute on function public.pc_save_product(uuid,uuid,jsonb,jsonb) to authenticated;
