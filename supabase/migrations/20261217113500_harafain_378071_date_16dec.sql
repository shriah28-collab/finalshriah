-- Data fix (owner's request, 17 Dec 2026): Harafain invoice 378071 (imported 10:59 KSA) prices dated 16 Dec 2026.
update price_compare_records set record_date = '2026-12-16'
 where created_at between '2026-12-17 07:59+00' and '2026-12-17 08:01+00'
   and supplier_name = 'Al Harafain Golden Food Trading co.';
