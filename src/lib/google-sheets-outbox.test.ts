import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import schema from './google-sheets-sync.schema-fixture.json';

const admin = '10000000-0000-0000-0000-000000000001';
const other = '10000000-0000-0000-0000-000000000002';
const lease = '20000000-0000-0000-0000-000000000001';
let db: PGlite;
type Source = {table_name:string;key_column:string};
let sources: Source[] = [];
beforeAll(async()=>{
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid',true),'')::uuid$$; CREATE FUNCTION public.has_role(u uuid,r text) RETURNS boolean LANGUAGE sql AS $$ SELECT u='${admin}'::uuid AND r='admin' $$;`);
  for (const [table,columns] of Object.entries(schema)) await db.exec(`CREATE TABLE public."${table}" (${columns.map(column=>`"${column}" text`).join(',')});`);
  await db.exec(readFileSync(new URL('../../drizzle/migrations/0085_google_sheets_transaction_outbox.sql',import.meta.url),'utf8'));
  await db.exec(readFileSync(new URL('../../drizzle/migrations/0086_google_sheets_identity_and_controls.sql',import.meta.url),'utf8'));
  await db.exec(readFileSync(new URL('../../drizzle/migrations/0090_google_sheets_profile_name.sql',import.meta.url),'utf8'));
  sources=(await db.query<Source>('SELECT table_name,key_column FROM gs_sync_sources ORDER BY table_name')).rows;
  await db.exec(`INSERT INTO gs_sync_targets(user_id,spreadsheet_id,enabled) VALUES ('${admin}','test-spreadsheet',true); INSERT INTO app_user_connections(user_id,connector_id,connection_key_ciphertext) VALUES ('${admin}','google_sheets','isolated-ciphertext-fixture');`);
},30000);
afterAll(async()=>{await db?.close();});

describe('isolated ERP database synchronization',()=>{
  it('enriches Cashiers using profiles.full_name without changing the source record',async()=>{
    await db.exec(`INSERT INTO profiles(id,full_name) VALUES ('creator-name-test','Actual Creator'); INSERT INTO shops(id,name) VALUES ('shop-name-test','Actual Shop'); INSERT INTO cashiers(id,name,shop_id,created_by) VALUES ('cashier-name-test','Actual Cashier','shop-name-test','creator-name-test');`);
    const result=(await db.query<{data:Record<string,Record<string,string>>}>(`SELECT gs_read_records('cashiers',ARRAY['cashier-name-test']) AS data`)).rows[0]?.data;
    expect(result?.['cashier-name-test']?.['name']).toBe('Actual Cashier');
    expect(result?.['cashier-name-test']?.['erp_created_by_name']).toBe('Actual Creator');
    expect(result?.['cashier-name-test']?.['erp_shop_name']).toBe('Actual Shop');
    await db.exec(`DELETE FROM cashiers WHERE id='cashier-name-test'; DELETE FROM gs_sync_jobs WHERE record_id='cashier-name-test';`);
  });
  it('reads a nonempty record through all 107 sources with the actual profile column',async()=>{
    expect(sources).toHaveLength(107);
    for (const source of sources) {
      await db.query(`INSERT INTO "${source.table_name}"("${source.key_column}") VALUES ($1)`,['enrichment-schema-test']);
      const result=(await db.query<{data:Record<string,Record<string,string>>}>('SELECT gs_read_records($1,ARRAY[$2]) AS data',[source.table_name,'enrichment-schema-test'])).rows[0]?.data;
      expect(result?.['enrichment-schema-test']?.[source.key_column]).toBe('enrichment-schema-test');
      await db.query(`DELETE FROM "${source.table_name}" WHERE "${source.key_column}"=$1`,['enrichment-schema-test']);
    }
    await db.exec(`DELETE FROM gs_sync_jobs WHERE record_id='enrichment-schema-test';`);
  });
  it('captures actual create, edit, soft delete, and permanent delete for every registered source',async()=>{
    expect(sources.length).toBe(107);
    for (const source of sources) {
      const columns = schema[source.table_name as keyof typeof schema];
      if (!columns) throw new Error(`Missing schema ${source.table_name}`);
      await db.exec(`INSERT INTO "${source.table_name}"("${source.key_column}") VALUES ('record-1'); UPDATE "${source.table_name}" SET "${source.key_column}"='record-1' WHERE "${source.key_column}"='record-1';`);
      if (columns.includes('is_deleted')) await db.exec(`UPDATE "${source.table_name}" SET is_deleted='true' WHERE "${source.key_column}"='record-1';`);
      await db.exec(`DELETE FROM "${source.table_name}" WHERE "${source.key_column}"='record-1';`);
      const rows=(await db.query<{operation:string;record_id:string}>(`SELECT operation,record_id FROM gs_sync_jobs WHERE source_table=$1 AND record_id='record-1' ORDER BY id`,[source.table_name])).rows;
      expect(rows.map(row=>row.operation)).toEqual(columns.includes('is_deleted')?['Create','Update','Update','Delete']:['Create','Update','Delete']);
      expect(rows.every(row=>row.record_id==='record-1')).toBe(true);
    }
  });
  it('rolls back queue events together with a failed ERP transaction',async()=>{
    const before=(await db.query<{count:number}>('SELECT count(*)::int AS count FROM gs_sync_jobs')).rows[0]?.count;
    await db.exec(`BEGIN; INSERT INTO transactions(id) VALUES ('rolled-back'); ROLLBACK;`);
    expect((await db.query<{count:number}>('SELECT count(*)::int AS count FROM gs_sync_jobs')).rows[0]?.count).toBe(before);
  });
  it('serializes workers and refuses conflicting pause controls',async()=>{
    const claimed=(await db.query<{data:{jobs:unknown[]}}>('SELECT gs_claim($1) AS data',[lease])).rows[0]?.data;
    expect(claimed?.jobs.length).toBeGreaterThan(0);
    expect((await db.query<{data:unknown}>('SELECT gs_claim($1) AS data',[other])).rows[0]?.data).toBeNull();
    await expect(db.query('SELECT gs_control($1,$2)',[admin,'pause'])).rejects.toThrow('batch is running');
    await db.query('SELECT gs_finish($1,$2,true,$3,true,now(),false)',[admin,lease,'']);
  });
  it('keeps failed deliveries and leaves ERP source records unchanged',async()=>{
    await db.exec(`INSERT INTO transactions(id,amount) VALUES ('retained','123.45');`);
    await db.query('SELECT gs_claim($1)',[lease]);
    await db.query('SELECT gs_finish($1,$2,false,$3,true,now()+interval \'10 minutes\',false)',[admin,lease,'quota error']);
    expect((await db.query<{amount:string}>(`SELECT amount FROM transactions WHERE id='retained'`)).rows[0]?.amount).toBe('123.45');
    expect((await db.query<{count:number}>(`SELECT count(*)::int AS count FROM gs_sync_jobs WHERE status='failed' AND error='quota error'`)).rows[0]?.count).toBeGreaterThan(0);
  });
  it('pages historical data in chunks and does not duplicate pending record jobs',async()=>{
    // Only this isolated database is reset; no external database connection exists in this test.
    await db.exec('DELETE FROM gs_sync_jobs;');
    await db.exec(`UPDATE gs_sync_targets SET initial_requested=true,initial_source=0,initial_cursor=NULL,next_attempt_at=now(),lease_id=NULL,lease_until=NULL; INSERT INTO cash_handovers(id) SELECT 'historical-'||lpad(i::text,4,'0') FROM generate_series(1,450) i; DELETE FROM gs_sync_jobs;`);
    const one=(await db.query<{data:{backfill:boolean}}>('SELECT gs_claim($1) AS data',[lease])).rows[0]?.data;
    expect(one?.backfill).toBe(true);
    expect((await db.query<{n:number}>('SELECT gs_seed_next_page($1,$2) AS n',[admin,lease])).rows[0]?.n).toBe(200);
    expect((await db.query<{count:number}>(`SELECT count(*)::int AS count FROM gs_sync_jobs WHERE source_table='cash_handovers'`)).rows[0]?.count).toBe(200);
    await db.exec(`UPDATE gs_sync_targets SET lease_id='${lease}',lease_until=now()+interval '2 minutes',initial_source=0,initial_cursor=NULL;`);
    await db.query('SELECT gs_seed_next_page($1,$2)',[admin,lease]);
    expect((await db.query<{count:number}>(`SELECT count(*)::int AS count FROM gs_sync_jobs WHERE source_table='cash_handovers'`)).rows[0]?.count).toBe(200);
  });
  it('does not let ordinary users list connections, jobs or invoke privileged queue functions',async()=>{
    await db.exec(`SET ROLE authenticated; SELECT set_config('test.uid','${other}',false);`);
    expect((await db.query('SELECT * FROM gs_sync_sources')).rows).toEqual([]);
    expect((await db.query('SELECT * FROM gs_sync_targets')).rows).toEqual([]);
    expect((await db.query('SELECT * FROM gs_sync_jobs')).rows).toEqual([]);
    await expect(db.query('SELECT * FROM app_user_connections')).rejects.toThrow('permission denied');
    await expect(db.query('SELECT gs_claim($1)',[lease])).rejects.toThrow('permission denied');
    await db.exec('RESET ROLE;');
  });
  it('returns current payment fields and product lines without recalculation',async()=>{
    await db.exec(`INSERT INTO shop_sales(id,paid_amount,due_amount,items) VALUES ('sale-accuracy','50','75','[{"qty":10,"free_qty":2}]');`);
    const result=(await db.query<{data:Record<string,Record<string,string>>}>(`SELECT gs_read_records('shop_sales',ARRAY['sale-accuracy']) AS data`)).rows[0]?.data;
    expect(result?.['sale-accuracy']?.['paid_amount']).toBe('50');
    expect(result?.['sale-accuracy']?.['due_amount']).toBe('75');
    expect(result?.['sale-accuracy']?.['items']).toBe('[{"qty":10,"free_qty":2}]');
  });
  it('denies full ERP export controls when administrator authority is revoked',async()=>{
    await expect(db.query('SELECT gs_control($1,$2)',[other,'resume'])).rejects.toThrow('Administrator access required');
  });
  it('keeps queued changes while paused and resumes without resetting history',async()=>{
    await db.query('SELECT gs_control($1,$2)',[admin,'pause']);
    await db.exec(`INSERT INTO transactions(id,amount) VALUES ('while-paused','80');`);
    expect((await db.query<{count:number}>(`SELECT count(*)::int AS count FROM gs_sync_jobs WHERE record_id='while-paused'`)).rows[0]?.count).toBe(1);
    expect((await db.query<{data:unknown}>('SELECT gs_claim($1) AS data',[lease])).rows[0]?.data).toBeNull();
    await db.query('SELECT gs_control($1,$2)',[admin,'resume']);
    expect((await db.query<{count:number}>(`SELECT count(*)::int AS count FROM gs_sync_jobs WHERE record_id='while-paused'`)).rows[0]?.count).toBe(1);
  });
});