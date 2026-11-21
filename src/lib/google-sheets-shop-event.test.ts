import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import schema from './google-sheets-sync.schema-fixture.json';
const admin = '10000000-0000-0000-0000-000000000001';
const lease = '20000000-0000-0000-0000-000000000001';
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$; CREATE FUNCTION public.has_role(u uuid,r text) RETURNS boolean LANGUAGE sql AS $$SELECT u='${admin}'::uuid AND r='admin'$$;
  CREATE SCHEMA net; CREATE TABLE public.test_delivery_requests(body jsonb);
  CREATE FUNCTION net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer) RETURNS bigint LANGUAGE plpgsql AS $$BEGIN INSERT INTO public.test_delivery_requests VALUES(body); RETURN 1; END$$;`);
  for (const [table, columns] of Object.entries(schema)) await db.exec(`CREATE TABLE "${table}" (${columns.map(c => `"${c}" ${c === 'is_deleted' ? 'boolean DEFAULT false' : 'text'}`).join(',')});`);
  for (const name of ['0085_google_sheets_transaction_outbox','0086_google_sheets_identity_and_controls','0087_google_sheets_sync_preferences','0089_google_sheets_error_details','0090_google_sheets_profile_name','0091_shop_daily_report_sync_scope','0092_shop_report_event_delivery']) await db.exec(readFileSync(new URL(`../../drizzle/migrations/${name}.sql`, import.meta.url), 'utf8'));
  await db.exec(`INSERT INTO gs_sync_targets(user_id,spreadsheet_id,enabled,report_only) VALUES('${admin}','existing-master',true,true); INSERT INTO app_user_connections(user_id,connector_id,connection_key_ciphertext) VALUES('${admin}','google_sheets','isolated');`);
}, 30000);
afterAll(async () => { await db?.close(); });
describe('committed queue event wakeups', () => {
  it('wakes automatically on entry creation and coalesces rapid edits', async () => {
    await db.exec(`INSERT INTO shop_entries(id,shop_id,cashier_id,txn_date) VALUES('e','s','c','2026-11-21'); UPDATE shop_entries SET cash_sale='20' WHERE id='e';`);
    expect((await db.query<{count:number}>('SELECT count(*)::int AS count FROM test_delivery_requests')).rows[0]?.count).toBe(1);
    expect((await db.query<{count:number}>(`SELECT count(*)::int AS count FROM gs_sync_jobs WHERE status='pending'`)).rows[0]?.count).toBe(1);
  });
  it('atomically consumes one-use tickets, rejects guesses and replay', async () => {
    const ticket = (await db.query<{ticket:string}>(`SELECT body->>'ticket' AS ticket FROM test_delivery_requests LIMIT 1`)).rows[0]?.ticket;
    if (!ticket) throw new Error('No event was dispatched');
    expect((await db.query<{u:string}>('SELECT gs_consume_report_ticket($1) AS u',[ticket])).rows[0]?.u).toBe(admin);
    expect((await db.query<{u:null}>('SELECT gs_consume_report_ticket($1) AS u',[ticket])).rows[0]?.u).toBeNull();
    expect((await db.query<{u:null}>('SELECT gs_consume_report_ticket($1) AS u',['a'.repeat(72)])).rows[0]?.u).toBeNull();
  });
  it('keeps in-flight edits as a follow-up job and respects exclusive leases', async () => {
    expect((await db.query<{data:{jobs:unknown[]}}>('SELECT gs_claim_shop_report($1,$2) AS data',[lease,admin])).rows[0]?.data.jobs).toHaveLength(1);
    expect((await db.query<{data:null}>('SELECT gs_claim_shop_report($1,$2) AS data',[lease,admin])).rows[0]?.data).toBeNull();
    await db.exec(`UPDATE shop_entries SET is_deleted=true WHERE id='e';`);
    expect((await db.query<{count:number}>(`SELECT count(*)::int AS count FROM gs_sync_jobs WHERE status='pending'`)).rows[0]?.count).toBe(1);
    await db.query('SELECT gs_finish($1,$2,true,$3,true,now(),false)',[admin,lease,'']);
    await db.exec('SELECT gs_dispatch_shop_report();');
    expect((await db.query<{count:number}>('SELECT count(*)::int AS count FROM test_delivery_requests')).rows[0]?.count).toBe(2);
  });
  it('expires unused tickets and denies ordinary users access to tickets and dispatch', async () => {
    const ticket = (await db.query<{ticket:string}>(`SELECT body->>'ticket' AS ticket FROM test_delivery_requests OFFSET 1 LIMIT 1`)).rows[0]?.ticket;
    if (!ticket) throw new Error('Missing follow-up event');
    await db.exec(`UPDATE gs_report_delivery_tickets SET expires_at=now()-interval '1 second';`);
    expect((await db.query<{u:null}>('SELECT gs_consume_report_ticket($1) AS u',[ticket])).rows[0]?.u).toBeNull();
    await db.exec('SET ROLE authenticated;');
    await expect(db.query('SELECT * FROM gs_report_delivery_tickets')).rejects.toThrow('permission denied');
    await expect(db.query('SELECT gs_dispatch_shop_report()')).rejects.toThrow('permission denied');
    await expect(db.query('SELECT gs_consume_report_ticket($1)',[ticket])).rejects.toThrow('permission denied');
    await db.exec('RESET ROLE;');
  });
});