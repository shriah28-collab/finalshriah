-- Removes ONLY the test data added on 2026-11-25 for training the AI. Every test row has "[TEST]" in its name or notes.
-- Run in Supabase SQL editor. First run the SELECT at the bottom to see counts.
begin;
delete from pos_payments where customer_id in (select id from pos_customers where name like '[TEST]%');
delete from shop_sales where notes like '[TEST]%' or customer_name like '[TEST]%';
delete from pos_customers where name like '[TEST]%';
delete from warehouse_ledger where notes like '[TEST]%';
delete from parties where name like '[TEST]%';
delete from pt_entries where notes like '[TEST]%';
delete from purchaser_companies where name like '[TEST]%';
delete from price_compare_records where notes like '[TEST]%';
delete from price_compare_products where name like '[TEST]%';
delete from shop_deliveries where notes like '[TEST]%';
delete from shop_delivery_men where name like '[TEST]%';
delete from employee_entries where notes like '[TEST]%';
delete from employees where name like '[TEST]%';
delete from wholesale_expenses where notes like '[TEST]%';
delete from vault_documents where name like '[TEST]%';
delete from shop_entries where notes like '[TEST]%';
delete from shop_products where name like '[TEST]%';
commit;
-- check (should all be 0 after cleanup):
select (select count(*) from shop_entries where notes like '[TEST]%') shop_entries,
       (select count(*) from pos_customers where name like '[TEST]%') customers,
       (select count(*) from employees where name like '[TEST]%') employees,
       (select count(*) from vault_documents where name like '[TEST]%') vault,
       (select count(*) from pt_entries where notes like '[TEST]%') pt_entries;
