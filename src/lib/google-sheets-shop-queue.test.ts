import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import schema from './google-sheets-sync.schema-fixture.json';
const admin = '10000000-0000-0000-0000-000000000001', lease = '20000000-0000-0000-0000-000000000001';
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$; CREATE FUNCTION public.has_role(u uuid,r text) RETURNS boolean LANGUAGE sql AS $$SELECT u='${admin}'::uuid AND r='admin'$$;`);
  for (const [table, columns] of Object.entries(schema)) await db.exec(`CREATE TABLE "${table}" (${columns.map(c => `"${c}" ${c === 'is_deleted' ? 'boolean DEFAULT false' : 'text'}`).join(',')});`);
  for (const name of ['0085_google_sheets_transaction_outbox','0086_google_sheets_identity_and_controls','0087_google_sheets_sync_preferences','0089_google_sheets_error_details','0090_google_sheets_profile_name','0091_shop_daily_report_sync_scope']) await db.exec(readFileSync(new URL(`../../drizzle/migrations/${name}.sql`, import.meta.url), 'utf8'));
  await db.exec(`INSERT INTO gs_sync_targets(user_id,spreadsheet_id,enabled,report_only,initial_requested) VALUES ('${admin}','retained-master',true,true,true); INSERT INTO app_user_connections(user_id,connector_id,connection_key_ciphertext) VALUES ('${admin}','google_sheets','isolated');`);
}, 30000);
afterAll(async () => { await db?.close(); });
describe('report-only existing queue', () => {
  it('queues only Shop/cashier/entry changes and coalesces pending refreshes', async () => {
    await db.exec(`INSERT INTO transactions(id) VALUES ('unrelated'); INSERT INTO shops(id,name) VALUES ('s','متجر'); INSERT INTO cashiers(id,name) VALUES ('c','Anwer'); INSERT INTO shop_entries(id,shop_id,cashier_id,txn_date) VALUES ('e','s','c','2026-10-05'); UPDATE shop_entries SET txn_date='2026-10-06' WHERE id='e';`);
    const jobs = (await db.query<{source_table:string;record_id:string}>('SELECT source_table,record_id FROM gs_sync_jobs')).rows;
    expect(jobs).toEqual([{ source_table:'shops', record_id:'shop-daily-report' }]);
    expect((await db.query<{revision:number}>('SELECT report_revision::int AS revision FROM gs_sync_targets')).rows[0]?.revision).toBe(4);
  });
  it('claims report instead of 107-source historical export and retains in-flight changes', async () => {
    const claim = (await db.query<{data:{backfill:boolean;target:{report_only:boolean};jobs:unknown[]}}>('SELECT gs_claim($1) AS data',[lease])).rows[0]?.data;
    expect(claim?.backfill).toBe(false); expect(claim?.target.report_only).toBe(true); expect(claim?.jobs).toHaveLength(1);
    await db.exec(`UPDATE shop_entries SET is_deleted=true WHERE id='e';`);
    expect((await db.query<{count:number}>(`SELECT count(*)::int AS count FROM gs_sync_jobs WHERE status='pending'`)).rows[0]?.count).toBe(1);
    await db.query('SELECT gs_finish($1,$2,true,$3,true,now(),false)',[admin,lease,'']);
  });
  it('keeps failed history and retries same jobs without new queue records', async () => {
    await db.query('SELECT gs_claim($1)',[lease]);
    await db.query('SELECT gs_finish($1,$2,false,$3,false,now(),false,429,$4,$5)',[admin,lease,'quota','quota','Shop Daily Report']);
    const before=(await db.query<{count:number}>('SELECT count(*)::int AS count FROM gs_sync_jobs')).rows[0]?.count;
    const job=(await db.query<{id:number}>(`SELECT id FROM gs_sync_jobs WHERE status='failed' LIMIT 1`)).rows[0];
    if(!job) throw new Error('Missing failed job');
    await db.query('SELECT gs_control($1,$2,$3)',[admin,'retry',job.id]);
    expect((await db.query<{count:number}>('SELECT count(*)::int AS count FROM gs_sync_jobs')).rows[0]?.count).toBe(before);
    expect((await db.query<{error:string}>('SELECT error FROM gs_sync_jobs WHERE id=$1',[job.id])).rows[0]?.error).toBe('quota');
  });
  it('never loses ERP history and excludes deleted transaction rows',async()=>{
    const result=(await db.query<{data:{entries:unknown[];shops:{name:string}[]}}>('SELECT gs_shop_report_snapshot() AS data')).rows[0]?.data;
    expect(result?.entries).toEqual([]); expect(result?.shops[0]?.name).toBe('متجر');
    expect((await db.query<{count:number}>('SELECT count(*)::int AS count FROM shop_entries')).rows[0]?.count).toBe(1);
  });
  it('denies report snapshot and queue execution to ordinary users',async()=>{
    await db.exec('SET ROLE authenticated;');
    await expect(db.query('SELECT gs_shop_report_snapshot()')).rejects.toThrow('permission denied');
    await expect(db.query('SELECT gs_queue_shop_report($1)',[admin])).rejects.toThrow('permission denied');
    await db.exec('RESET ROLE;');
  });
});