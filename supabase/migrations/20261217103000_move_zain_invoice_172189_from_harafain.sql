-- Data fix (owner's request, 17 Dec 2026): Zain invoice 172189 was imported at 09:44 KSA under Harafain by mistake.
-- Move its 16 price records, 16 invoice-name links and the import log row to ZAIN ADVANCED.
do $$
declare
  har uuid := '017363cd-0845-4956-b216-c93235242a9b';
  zain uuid := '64b4927f-49c3-4c8e-94b2-933d888d0dec';
  t0 timestamptz := '2026-12-17 06:44:00+00';
  t1 timestamptz := '2026-12-17 06:45:30+00';
begin
  update price_compare_records set supplier_name = 'Zain Advanced trading co.'
   where supplier_name = 'Al Harafain Golden Food Trading co.' and created_at between t0 and t1;

  -- links: drop ones Zain already has, move the rest
  delete from price_compare_name_aliases a
   where a.company_id = har and a.created_at between t0 and t1
     and exists (select 1 from price_compare_name_aliases z where z.company_id = zain
                  and (z.invoice_name = a.invoice_name or (a.item_code is not null and z.item_code = a.item_code)));
  update price_compare_name_aliases set company_id = zain
   where company_id = har and created_at between t0 and t1;

  update price_compare_imports set company_id = zain, company_name = 'Zain Advanced trading co.'
   where invoice_no = '172189' and company_id = har;
end $$;
