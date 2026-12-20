-- Price Compare: Arabic-sound reading of a product name, written in Bangla letters.
-- AI fills it, the owner can edit it. Searchable whatever the app language is.
-- Additive: new nullable column; pc_save_product now also saves it.
alter table public.price_compare_products add column if not exists ar_reading text
  check (ar_reading is null or char_length(ar_reading) <= 200);

create or replace function public.pc_save_product(_request uuid, _id uuid, _product jsonb, _changes jsonb)
 returns public.price_compare_products
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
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
    insert into public.price_compare_products(id,user_id,name,barcode,category,brand,unit,notes,image_url,sale_price,sale_price_unit,pcs_per_ctn,ar_reading)
    values(pid,actor,trim(_product->>'name'),_product->>'barcode',_product->>'category',_product->>'brand',
      _product->>'unit',_product->>'notes',_product->>'image_url',(_product->>'sale_price')::numeric,
      coalesce(_product->>'sale_price_unit','ctn'),(_product->>'pcs_per_ctn')::int,nullif(trim(_product->>'ar_reading'),'')) returning * into strict p;
  elsif _product <> '{}'::jsonb then
    update public.price_compare_products set
      name=case when _product ? 'name' then trim(_product->>'name') else name end,
      barcode=case when _product ? 'barcode' then _product->>'barcode' else barcode end,
      image_url=case when _product ? 'image_url' then _product->>'image_url' else image_url end,
      sale_price=case when _product ? 'sale_price' then (_product->>'sale_price')::numeric else sale_price end,
      sale_price_unit=coalesce(_product->>'sale_price_unit',sale_price_unit),
      pcs_per_ctn=case when _product ? 'pcs_per_ctn' then (_product->>'pcs_per_ctn')::int else pcs_per_ctn end,
      ar_reading=case when _product ? 'ar_reading' then nullif(trim(_product->>'ar_reading'),'') else ar_reading end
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
      insert into public.price_compare_records(created_at,user_id,product_id,record_date,supplier_name,purchase_price,price_unit,image_url,invoice_no)
        values(clock_timestamp(),actor,pid,(item->>'record_date')::date,item->>'supplier_name',(item->>'purchase_price')::numeric,item->>'price_unit',item->>'image_url',nullif(trim(item->>'invoice_no'),''));
    else
      if item ? 'purchase_price' and coalesce((item->>'purchase_price')::numeric,0)<=0 then raise exception 'Invalid price'; end if;
      if item ? 'supplier_name' and nullif(trim(item->>'supplier_name'),'') is null then raise exception 'Invalid company'; end if;
      update public.price_compare_records set
        record_date=coalesce((item->>'record_date')::date,record_date),
        supplier_name=coalesce(item->>'supplier_name',supplier_name),
        purchase_price=coalesce((item->>'purchase_price')::numeric,purchase_price),
        image_url=case when item ? 'image_url' then item->>'image_url' else image_url end,
        invoice_no=case when item ? 'invoice_no' then nullif(trim(item->>'invoice_no'),'') else invoice_no end
        where id=rid and product_id=pid;
      if not found then raise exception 'Price not found or edit denied'; end if;
    end if;
  end loop;
  return p;
end $function$;
