// Run with node scripts/test-price-compare.mjs. All data is in-memory.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const load = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const user = crypto.randomUUID();
await db.exec(`
  create role authenticated;
  create role anon;
  create schema auth;
  create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
  create function pc_can_access(uuid) returns boolean language sql as $$select true$$;
  create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text, name text);
  alter table storage.objects enable row level security;
  create table price_compare_imports(attachment_url text);
  create table price_compare_invoice_rules(sample_url text);
  grant usage on schema auth,storage to authenticated;
`);
const base = load("05_tables_functions_4.sql");
for (const table of ["price_compare_products", "price_compare_records"]) {
  const ddl = base.match(new RegExp("CREATE TABLE public[.]" + table + " [^;]+;"))[0];
  await db.exec(ddl + " alter table " + table + " add primary key(id);");
}
await db.exec(load("supabase/migrations/20261217213000_price_compare_carton_piece.sql"));
await db.exec("grant select,insert,update,delete on all tables in schema public to authenticated; grant select,insert on storage.objects to authenticated;");
await db.exec(load("supabase/migrations/20261218140000_price_compare_atomic_save.sql"));
await db.exec(load("supabase/migrations/20261218140100_price_compare_private_memos.sql"));
await db.exec("set role authenticated");
const save = async (request, productId, product, changes) => (await db.query(
  "select * from public.pc_save_product($1,$2,$3,$4)",
  [request, productId, JSON.stringify(product), JSON.stringify(changes)]
)).rows[0];
const request = crypto.randomUUID();
const price = {record_date:"2026-12-20",supplier_name:"Alpha",purchase_price:24,price_unit:"ctn"};
const read = async table => (await db.query("select * from " + table)).rows;
await assert.rejects(save(request, null, {name:"Test"}, [price, {...price,purchase_price:0}]), /Invalid company/);
for (const t of ["price_compare_products", "price_compare_records", "pc_save_receipts"]) assert.equal((await read(t)).length,0);
const {id} = await save(request,null,{name:"Test"},[price]);
assert.equal((await save(request,null,{name:"Test"},[price])).id,id);
assert.equal((await read("price_compare_products")).length,1);
assert.equal((await read("price_compare_records")).length,1);
await db.exec("update price_compare_records set selling_price=34, offer_price=28, market_name='Riyadh', notes='keep'");
const old = (await read("price_compare_records"))[0];
await save(crypto.randomUUID(),id,{name:"Mango"},[{id:old.id,purchase_price:18}]);
const current = (await read("price_compare_records"))[0];
assert.deepEqual(current,{...old,purchase_price:"18"});
await assert.rejects(save(crypto.randomUUID(),id,{name:"Bad"},[{id:crypto.randomUUID(),action:"delete"}]));
assert.equal((await read("price_compare_products"))[0].name,"Mango");
await db.exec("insert into storage.objects values ('pc-memos',auth.uid()::text || '/test.pdf')");
assert.equal((await read("storage.objects")).length,1);
await save(crypto.randomUUID(),id,{},[{id:old.id,action:"delete"}]);
assert.equal((await read("price_compare_records")).length,0);
await db.close();
console.log("PASS: rollback, retry, field preservation, scoped changes, private memo, delete");
