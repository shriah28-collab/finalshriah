-- Data cleanup (owner's request, 17 Dec 2026): keep only the 11 products from Harafain invoice 378071; delete the other 12 products and their price records.
delete from price_compare_records where product_id in (
  'ffdcd7b0-e012-473e-91e7-ef318ad292e0','0a1cd265-31a0-4368-ac08-fe7c9c7bc522','2962f15e-e4bf-4b29-a22d-c82c7127d1f4','510af611-bd0c-4498-b4b3-3aec860e889c',
  '9c003c69-46ca-428c-8624-65e9cc2c1de3','60286f6a-b4c3-4ec7-9cae-55582d5f0f28','be10dd86-135a-40ff-8d87-5fdf8a470308','19c8c93b-15f2-4fc8-b30a-cce6fcc5d4cd',
  'c5b8d5d1-c284-46d1-8fff-36770d4e530b','bcc7afbc-4232-4fbf-bc6e-e97277ea74fb','8c6ac05c-0daf-4249-8dc6-fc785b9bc587','d6c61c01-bd28-49bf-a83e-59c39d784399');
delete from price_compare_name_aliases where product_id in (
  'ffdcd7b0-e012-473e-91e7-ef318ad292e0','0a1cd265-31a0-4368-ac08-fe7c9c7bc522','2962f15e-e4bf-4b29-a22d-c82c7127d1f4','510af611-bd0c-4498-b4b3-3aec860e889c',
  '9c003c69-46ca-428c-8624-65e9cc2c1de3','60286f6a-b4c3-4ec7-9cae-55582d5f0f28','be10dd86-135a-40ff-8d87-5fdf8a470308','19c8c93b-15f2-4fc8-b30a-cce6fcc5d4cd',
  'c5b8d5d1-c284-46d1-8fff-36770d4e530b','bcc7afbc-4232-4fbf-bc6e-e97277ea74fb','8c6ac05c-0daf-4249-8dc6-fc785b9bc587','d6c61c01-bd28-49bf-a83e-59c39d784399');
delete from price_compare_products where id in (
  'ffdcd7b0-e012-473e-91e7-ef318ad292e0','0a1cd265-31a0-4368-ac08-fe7c9c7bc522','2962f15e-e4bf-4b29-a22d-c82c7127d1f4','510af611-bd0c-4498-b4b3-3aec860e889c',
  '9c003c69-46ca-428c-8624-65e9cc2c1de3','60286f6a-b4c3-4ec7-9cae-55582d5f0f28','be10dd86-135a-40ff-8d87-5fdf8a470308','19c8c93b-15f2-4fc8-b30a-cce6fcc5d4cd',
  'c5b8d5d1-c284-46d1-8fff-36770d4e530b','bcc7afbc-4232-4fbf-bc6e-e97277ea74fb','8c6ac05c-0daf-4249-8dc6-fc785b9bc587','d6c61c01-bd28-49bf-a83e-59c39d784399');
