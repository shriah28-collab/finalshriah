-- Data fix (owner's request, 17 Dec 2026): Freshly invoice 2400661631 was saved twice at 12:13 KSA (double save),
-- creating duplicate products. Keep one product per name, move the cinnamon 15-Dec price to the older cinnamon product,
-- re-point invoice-name links, delete the duplicates (their price records go with them) and the second import log row.
do $$
declare
  pairs text[][] := array[
    ['9432be57-3b5c-4762-8e1b-3eeffb55f0c5','bfe890a7-e563-4439-94ec-49fffcf7d83a'], -- French Fry Seasoning
    ['17757e04-5579-4d09-8c5b-c5e1e32fc650','ab70fd7e-ac0c-4848-b804-fcc0661612b8'], -- Nacho Jalapeno
    ['598ab72d-060a-49f7-bbdc-50ff13ee0f0a','052e7dcb-41b2-485e-877a-f0894c24c3e2'], -- Dressing French 8oz
    ['519ca0aa-ac88-4f7e-ba79-fca2290c0cdf','42bf2259-c601-49b6-bc0c-d6e8d02d8a24'], -- Dressing Ranch 16oz
    ['78009c16-55dc-4c57-8ad7-fe5c3bf3d139','3e3179f8-7583-4e0a-aa74-668f7ccc8720'], -- Dressing Ranch 8oz
    ['911346f6-0c6b-48dc-9edf-bc4806da75e4','8b3f1ca3-3d91-4b38-89cf-f4ff48448ed9'], -- Italian Seasoning
    ['f67825e2-8ab3-4ca7-84c2-916f533daf68','3e5fc7b6-6017-4130-bed6-32a3f3433ddc'], -- Peep Peanut Butter
    ['df0f3e6e-0f87-43af-8f29-e5f805a13e71','9ded47a1-2a45-4d57-831a-42851e17ce92'], -- Cinnamon (keep 12:10 product)
    ['df0f3e6e-0f87-43af-8f29-e5f805a13e71','37bea2e7-0a76-4572-bdc9-cf9c94727b6e']  -- Cinnamon 2nd copy
  ];
  p text[];
  keep uuid; dup uuid;
begin
  -- cinnamon: keep one 15-Dec price on the older product
  update price_compare_records set product_id = 'df0f3e6e-0f87-43af-8f29-e5f805a13e71' where id = 'b8b971fb-34f3-4db4-9b41-3c773cec69fd';
  foreach p slice 1 in array pairs loop
    keep := p[1]::uuid; dup := p[2]::uuid;
    delete from price_compare_name_aliases d where d.product_id = dup
      and exists (select 1 from price_compare_name_aliases k where k.company_id = d.company_id and (k.invoice_name = d.invoice_name or (d.item_code is not null and k.item_code = d.item_code)) and k.product_id = keep);
    update price_compare_name_aliases set product_id = keep where product_id = dup;
    delete from price_compare_products where id = dup;
  end loop;
  delete from price_compare_imports where id = (
    select id from price_compare_imports where invoice_no = '2400661631' order by created_at desc limit 1)
    and (select count(*) from price_compare_imports where invoice_no = '2400661631') > 1;
end $$;
