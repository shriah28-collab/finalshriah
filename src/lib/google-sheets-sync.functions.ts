import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { spreadsheetId, type SyncOverview, type SyncStatus, type SyncJob } from './google-sheets-sync';

async function requireAdmin(db: SupabaseClient<Database>, userId: string) {
  const result = await db.from('user_roles').select('role').eq('user_id', userId);
  if (result.error || !result.data.some(row => row.role === 'admin' || row.role === 'super_admin')) throw new Error('Administrator access required for full ERP exports.');
}
type Admin = Awaited<typeof import('@/integrations/supabase/client.server')>['supabaseAdmin'];
/** Remember a Google file so it can be switched to later with one tap. */
async function rememberFile(admin: Admin, userId: string, id: string | null | undefined, title: string | null | undefined, month: string | null | undefined) {
  if (!id) return;
  try { const r = await (admin as unknown as SupabaseClient).from('gs_month_files').upsert({ user_id: userId, spreadsheet_id: id, title: title ?? null, month: month ?? null }, { onConflict: 'user_id,spreadsheet_id' }); if (r.error) console.error('rememberFile failed', r.error.message); }
  catch (error) { console.error('Could not remember Google file', error instanceof Error ? error.message : 'unknown'); }
}
const filters = z.object({ module: z.string().optional(), status: z.enum(['pending','processing','successful','failed']).optional(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), page: z.number().int().min(0).max(100000).default(0) });
export const getSheetsOverview = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((data: unknown) => filters.parse(data)).handler(async ({ context, data }): Promise<SyncOverview> => {
  const roles = await context.supabase.from('user_roles').select('role').eq('user_id',context.userId);
  const allowed = !roles.error && !!roles.data?.some(row => row.role === 'admin' || row.role === 'super_admin');
  const counts = { pending: 0, processing: 0, successful: 0, failed: 0 };
  if (!allowed) return { allowed: false, configured: false, connected: false, target: null, sources: [], jobs: [], counts };
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const [connection, target, sources] = await Promise.all([Promise.resolve({data:{id:'service-account'},error:null}), context.supabase.from('gs_sync_targets').select('*').eq('user_id',context.userId).maybeSingle(), context.supabase.from('gs_sync_sources').select('*').order('table_name')]);
  for (const result of [connection,target,sources]) if (result.error) throw result.error;
  let query = context.supabase.from('gs_sync_jobs').select('*').eq('user_id',context.userId);
  if (data.module) query = query.eq('source_table',data.module);
  if (data.status) query = query.eq('status',data.status);
  if (data.from) query = query.gte('created_at',`${data.from}T00:00:00Z`);
  if (data.to) query = query.lt('created_at',new Date(Date.parse(`${data.to}T00:00:00Z`)+86400000).toISOString());
  const [history, totals] = await Promise.all([query.order('id',{ ascending:false }).range(data.page*50,data.page*50+49), Promise.all((Object.keys(counts) as SyncStatus[]).map(async status => { const result = await context.supabase.from('gs_sync_jobs').select('id',{count:'exact',head:true}).eq('user_id',context.userId).eq('status',status); if (result.error) throw result.error; return [status,result.count ?? 0] as const; }))]);
  if (history.error) throw history.error;
  for (const [status,count] of totals) counts[status]=count;
  return { allowed:true, configured:!!process.env['GOOGLE_SERVICE_ACCOUNT_JSON'],connected:!!process.env['GOOGLE_SERVICE_ACCOUNT_JSON'],serviceAccountEmail:(await import('./google-auth.server')).serviceAccountEmail(),target:target.data,sources:sources.data ?? [],jobs:(history.data ?? []) as SyncJob[],counts };
});

export const connectSheetsServiceAccount = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  await requireAdmin(context.supabase,context.userId);
  const { serviceAccountEmail } = await import('./google-auth.server');
  const email = serviceAccountEmail();
  if (!email) throw new Error('Google service account key is not added yet (secret GOOGLE_SERVICE_ACCOUNT_JSON).');
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const current = await admin.from('gs_sync_targets').select('user_id').eq('user_id',context.userId).maybeSingle();
  if (current.error) throw current.error;
  // The worker stays suspended until the genuine Sheets write/readback test succeeds.
  const fields = {account_email:email,reconnect_required:true,next_attempt_at:new Date().toISOString()};
  const saved = current.data
    ? await admin.from('gs_sync_targets').update(fields).eq('user_id',context.userId)
    : await admin.from('gs_sync_targets').insert({user_id:context.userId,...fields});
  if (saved.error) throw saved.error;
  return {ok:true,email};
});

export const chooseSheetsSpreadsheet = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({id:z.string().max(300).optional(),title:z.string().min(1).max(120).optional(),email:z.string().trim().email().max(200).optional()}).refine(value => !!value.id !== !!value.title,'Choose an existing spreadsheet or create a new one.').refine(value => !value.title || !!value.email,'Enter your Google email so the new spreadsheet can be shared with you.').parse(input)).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const existing = await admin.from('gs_sync_targets').select('*').eq('user_id',context.userId).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data?.spreadsheet_id) throw new Error('Disconnect the current export before selecting another spreadsheet.');
  const {sheetsCall,spreadsheetMetadata,verifySheetsWrite} = await import('./google-sheets-sync.server');
  let id: string;
  if (data.title) {
    const created = await sheetsCall(context.userId,'/v4/spreadsheets',{properties:{title:data.title}});
    id = String(created['spreadsheetId']);
    const {shareSpreadsheet} = await import('./google-sheets-sync.server');
    await shareSpreadsheet(id,data.email!);
  } else id = spreadsheetId(data.id ?? '');
  const metadata = await spreadsheetMetadata(context.userId,id);
  await verifySheetsWrite(context.userId,id);
  const saved = await admin.from('gs_sync_targets').upsert({user_id:context.userId,spreadsheet_id:id,spreadsheet_title:metadata.title,enabled:false,paused:false,reconnect_required:false,initial_requested:false,initial_completed:false,initial_source:0,initial_cursor:null,next_attempt_at:new Date().toISOString()});
  if (saved.error) throw saved.error;
  return {id,title:metadata.title};
});

export const switchSheetsSpreadsheet = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({id:z.string().max(300).optional(),title:z.string().trim().min(1).max(120).optional(),email:z.string().trim().email().max(200).optional(),month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullable().optional()}).refine(v => !!v.id !== !!v.title,'Paste an existing spreadsheet link or create a new one.').refine(v => !v.title || !!v.email,'Enter your Google email so the new spreadsheet can be shared with you.').parse(input)).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const existing = await admin.from('gs_sync_targets').select('*').eq('user_id',context.userId).single();
  if (existing.error) throw existing.error;
  const t = existing.data;
  if (!t.spreadsheet_id) throw new Error('Connect a Google spreadsheet first.');
  const {sheetsCall,spreadsheetMetadata,verifySheetsWrite,shareSpreadsheet} = await import('./google-sheets-sync.server');
  let id: string;
  if (data.title) {
    const created = await sheetsCall(context.userId,'/v4/spreadsheets',{properties:{title:data.title}});
    id = String(created['spreadsheetId']);
    await shareSpreadsheet(id,data.email!);
  } else id = spreadsheetId(data.id ?? '');
  const metadata = await spreadsheetMetadata(context.userId,id);
  await verifySheetsWrite(context.userId,id);
  const now = new Date().toISOString();
  const changed = await admin.from('gs_sync_targets').update({spreadsheet_id:id,spreadsheet_title:metadata.title,month_filter:data.month ?? null,prev_spreadsheet_id:t.spreadsheet_id,prev_spreadsheet_title:t.spreadsheet_title,prev_month_filter:t.month_filter,reconnect_required:false,lease_id:null,lease_until:null,next_attempt_at:now}).eq('user_id',context.userId).or(`lease_until.is.null,lease_until.lt.${now}`).select('user_id');
  if (changed.error) throw changed.error;
  if (!changed.data.length) throw new Error('A synchronization batch is running. Try again in a minute.');
  await rememberFile(admin,context.userId,t.spreadsheet_id,t.spreadsheet_title,t.month_filter);
  await rememberFile(admin,context.userId,id,metadata.title,data.month ?? null);
  const out = await requeueAll(admin,context.userId,t);
  return {id,title:metadata.title,queued:out.queued,failed:out.failed};
});

type TargetRow = Database['public']['Tables']['gs_sync_targets']['Row'];
/** Fill the (new) file from scratch: every enabled report is queued again. */
async function requeueAll(admin: Awaited<typeof import('@/integrations/supabase/client.server')>['supabaseAdmin'], userId: string, t: Pick<TargetRow,'report_only'|'wholesale_summary_enabled'|'stock_inventory_enabled'|'extra_reports'>) {
  const queue: Array<[string,Record<string,unknown>]> = [];
  if (t.report_only) queue.push(['gs_queue_shop_report',{_user:userId}]);
  if (t.wholesale_summary_enabled) queue.push(['gs_queue_wholesale_summary',{_user:userId}]);
  if (t.stock_inventory_enabled) queue.push(['gs_queue_stock_inventory',{_user:userId}]);
  for (const key of t.extra_reports ?? []) queue.push(['gs_queue_extra_report',{_user:userId,_key:key}]);
  const failed: string[] = [];
  for (const [name,args] of queue) { const r = await (admin.rpc as unknown as (n:string,a:unknown)=>Promise<{error:{message:string}|null}>)(name,args); if (r.error) failed.push(name); }
  return {queued:queue.length-failed.length,failed};
}

/** Swap back to the file used before the last switch (nothing is deleted anywhere). */
export const revertSheetsSpreadsheet = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const existing = await admin.from('gs_sync_targets').select('*').eq('user_id',context.userId).single();
  if (existing.error) throw existing.error;
  const t = existing.data;
  if (!t.prev_spreadsheet_id) throw new Error('There is no previous file to go back to.');
  const {spreadsheetMetadata,verifySheetsWrite} = await import('./google-sheets-sync.server');
  const metadata = await spreadsheetMetadata(context.userId,t.prev_spreadsheet_id);
  await verifySheetsWrite(context.userId,t.prev_spreadsheet_id);
  const now = new Date().toISOString();
  const changed = await admin.from('gs_sync_targets').update({spreadsheet_id:t.prev_spreadsheet_id,spreadsheet_title:metadata.title,month_filter:t.prev_month_filter,prev_spreadsheet_id:t.spreadsheet_id,prev_spreadsheet_title:t.spreadsheet_title,prev_month_filter:t.month_filter,reconnect_required:false,lease_id:null,lease_until:null,next_attempt_at:now}).eq('user_id',context.userId).or(`lease_until.is.null,lease_until.lt.${now}`).select('user_id');
  if (changed.error) throw changed.error;
  if (!changed.data.length) throw new Error('A synchronization batch is running. Try again in a minute.');
  await rememberFile(admin,context.userId,t.spreadsheet_id,t.spreadsheet_title,t.month_filter);
  await rememberFile(admin,context.userId,t.prev_spreadsheet_id,metadata.title,t.prev_month_filter);
  const out = await requeueAll(admin,context.userId,t);
  return {title:metadata.title,queued:out.queued,failed:out.failed};
});

/** Every Google file used so far (newest month first), so switching months needs no pasted link. */
export const listMonthFiles = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const target = await admin.from('gs_sync_targets').select('spreadsheet_id,spreadsheet_title,month_filter').eq('user_id',context.userId).maybeSingle();
  if (target.data?.spreadsheet_id) await rememberFile(admin,context.userId,target.data.spreadsheet_id,target.data.spreadsheet_title,target.data.month_filter);
  const rows = await (admin as unknown as SupabaseClient).from('gs_month_files').select('spreadsheet_id,title,month,created_at').eq('user_id',context.userId).order('month',{ascending:false,nullsFirst:false}).order('created_at',{ascending:false}).limit(60);
  if (rows.error) throw rows.error;
  return {currentId:target.data?.spreadsheet_id ?? null,files:(rows.data ?? []) as Array<{spreadsheet_id:string;title:string|null;month:string|null;created_at:string}>};
});

/** Turn the month filter on / off for the current file. */
export const setMonthFilter = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullable()}).parse(input)).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const existing = await admin.from('gs_sync_targets').select('*').eq('user_id',context.userId).single();
  if (existing.error) throw existing.error;
  if (!existing.data.spreadsheet_id) throw new Error('Connect a Google spreadsheet first.');
  const now = new Date().toISOString();
  const changed = await admin.from('gs_sync_targets').update({month_filter:data.month,next_attempt_at:now}).eq('user_id',context.userId).or(`lease_until.is.null,lease_until.lt.${now}`).select('user_id');
  if (changed.error) throw changed.error;
  if (!changed.data.length) throw new Error('A synchronization batch is running. Try again in a minute.');
  const out = await requeueAll(admin,context.userId,existing.data);
  return {queued:out.queued,failed:out.failed};
});

export const listChangeLog = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({limit:z.number().int().min(1).max(200).default(50)}).parse(input ?? {})).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const rows = await (admin.rpc as unknown as (n:string,a:unknown)=>Promise<{data:Record<string,unknown>[]|null;error:{message:string}|null}>)('gs_change_log_rows',{_limit:data.limit});
  if (rows.error) throw new Error(rows.error.message);
  const total = await (admin as unknown as {from:(t:string)=>{select:(c:string,o:{count:'exact';head:true})=>Promise<{count:number|null;error:{message:string}|null}>}}).from('gs_change_log').select('id',{count:'exact',head:true});
  return {rows:(rows.data ?? []) as {id:number;day:string;time:string;action:string;module:string;rec_date:string;amount:number;who:string;details:string;record_id:string}[],total:total.count ?? 0};
});

/** Permanent removal: the row leaves the database log and (through the DB trigger + sync) the Google worksheet. */
export const purgeChangeLog = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ids:z.array(z.number().int().positive()).max(500).optional(),all:z.boolean().optional()}).refine(v => !!v.all !== !!v.ids?.length,'Choose entries or everything.').parse(input)).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const table = (admin as unknown as {from:(t:string)=>{delete:(o?:{count:'exact'})=>{in:(c:string,v:number[])=>Promise<{count:number|null;error:{message:string}|null}>;gt:(c:string,v:number)=>Promise<{count:number|null;error:{message:string}|null}>}}}).from('gs_change_log');
  const result = data.all ? await table.delete({count:'exact'}).gt('id',0) : await table.delete({count:'exact'}).in('id',data.ids!);
  if (result.error) throw new Error(result.error.message);
  return {removed:result.count ?? 0};
});

export const sheetsSyncAction = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({action:z.enum(['pause','resume','initial','retry','retry_all','disconnect']),jobId:z.number().int().positive().optional()}).parse(input)).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  if (data.action==='disconnect') {
    // Stop new worker claims atomically before revoking the external credential.
    const stopped = await admin.rpc('gs_control',{_user:context.userId,_action:'stop'});
    if (stopped.error) throw stopped.error;
    const cleared = await admin.from('gs_sync_targets').update({reconnect_required:false,account_email:null,spreadsheet_id:null,spreadsheet_title:null,initial_requested:false}).eq('user_id',context.userId);
    if (cleared.error) throw cleared.error;
  } else {
    if (data.action === 'initial') {
      const current = await admin.from('gs_sync_targets').select('report_only').eq('user_id', context.userId).single();
      if (current.error) throw current.error;
      if (current.data.report_only) {
        const queued = await admin.rpc('gs_queue_shop_report', { _user: context.userId });
        if (queued.error) throw queued.error;
        return { ok: true };
      }
    }
    if (data.action==='resume' || data.action==='initial') {
      const target = await admin.from('gs_sync_targets').select('spreadsheet_id').eq('user_id',context.userId).single();
      if (target.error) throw target.error;
      if (!target.data.spreadsheet_id) throw new Error('Choose a spreadsheet first.');
      const { verifySheetsWrite } = await import('./google-sheets-sync.server');
      await verifySheetsWrite(context.userId,target.data.spreadsheet_id);
    }
    const updated = await admin.rpc('gs_control',{_user:context.userId,_action:data.action,...(data.jobId?{_job:data.jobId}:{})});
    if (updated.error) throw updated.error;
  }
  return {ok:true};
});
export const updateSheetsSyncSettings = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({sync_create:z.boolean().optional(),sync_update:z.boolean().optional(),sync_delete:z.boolean().optional(),sync_immediate:z.boolean().optional()}).strict().parse(input)).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const saved = await admin.from('gs_sync_targets').update(data).eq('user_id',context.userId).select('user_id');
  if (saved.error) throw saved.error;
  if (!saved.data?.length) throw new Error('Connect Google Sheets before changing sync settings.');
  return {ok:true};
});
export const enableShopReportSync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requireAdmin(context.supabase, context.userId);
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const current = await admin.from('gs_sync_targets').select('*').eq('user_id', context.userId).single();
  if (current.error) throw current.error;
  if (!current.data.spreadsheet_id) throw new Error('Select your existing master spreadsheet first.');
  if (current.data.lease_until && Date.parse(current.data.lease_until) > Date.now()) throw new Error('A synchronization batch is running. Try again shortly.');
  const { verifySheetsWrite } = await import('./google-sheets-sync.server');
  await verifySheetsWrite(context.userId, current.data.spreadsheet_id);
  const changed = await admin.from('gs_sync_targets').update({ report_only: true, enabled: true, reconnect_required: false, next_attempt_at: new Date().toISOString() }).eq('user_id', context.userId).or(`lease_until.is.null,lease_until.lt.${new Date().toISOString()}`).select('user_id');
  if (changed.error) throw changed.error;
  if (!changed.data.length) throw new Error('A synchronization batch started. Try again shortly.');
  const queued = await admin.rpc('gs_queue_shop_report', { _user: context.userId });
  if (queued.error) throw queued.error;
  return { ok: true };
});

export const testSheetsConnection = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const target = await admin.from('gs_sync_targets').select('spreadsheet_id').eq('user_id',context.userId).maybeSingle();
  if (target.error) throw target.error;
  const {sheetsCall,spreadsheetMetadata,verifySheetsWrite,SheetsError} = await import('./google-sheets-sync.server');
  try {
    if (!target.data?.spreadsheet_id) {
      const { getGoogleAccessToken } = await import('./google-auth.server');
      await getGoogleAccessToken();
      const ok = await admin.from('gs_sync_targets').update({reconnect_required:false}).eq('user_id',context.userId);
      if (ok.error) throw ok.error;
      return {ok:true as const,message:'Google sign-in works. Now paste the link of the spreadsheet you shared with the service account.',spreadsheetId:''};
    }
    const created = null as null | Record<string,unknown>;
    const id = target.data.spreadsheet_id;
    const metadata = await spreadsheetMetadata(context.userId,id);
    await verifySheetsWrite(context.userId,id);
    const verified = await admin.from('gs_sync_targets').update({reconnect_required:false}).eq('user_id',context.userId);
    if (verified.error) throw verified.error;
    return {ok:true as const,message:`Verified Google Sheets: ${created?'spreadsheet created; ':''}test row written and read back in "${metadata.title}". Test worksheet removed. ${created?'No ERP export started.':''}`,spreadsheetId:id};
  } catch (error) {
    await admin.from('gs_sync_targets').update({reconnect_required:true}).eq('user_id',context.userId);
    return {ok:false as const,message:error instanceof SheetsError ? error.message : 'Google Sheets verification failed. Export remains suspended. Check server diagnostics and retry.'};
  }
});

export const enableWholesaleSummarySync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requireAdmin(context.supabase, context.userId);
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const target = await admin.from('gs_sync_targets').select('*').eq('user_id', context.userId).single();
  if (target.error) throw target.error;
  if (!target.data.spreadsheet_id || target.data.reconnect_required) throw new Error('Verify your existing Google spreadsheet connection first.');
  if (!target.data.report_only) throw new Error('Enable the existing focused Shop report mode before adding Wholesale summaries; full ERP exports are not changed by this action.');
  const changed = await admin.from('gs_sync_targets').update({ wholesale_summary_enabled: true }).eq('user_id', context.userId).or(`lease_until.is.null,lease_until.lt.${new Date().toISOString()}`).select('user_id');
  if (changed.error) throw changed.error;
  if (!changed.data.length) throw new Error('A synchronization batch is running. Try again shortly.');
  const queued = await admin.rpc('gs_queue_wholesale_summary', { _user: context.userId });
  if (queued.error) throw queued.error;
  return { ok: true };
});

export const enableStockInventorySync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requireAdmin(context.supabase, context.userId);
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const target = await admin.from('gs_sync_targets').select('*').eq('user_id', context.userId).single();
  if (target.error) throw target.error;
  if (!target.data.spreadsheet_id || target.data.reconnect_required) throw new Error('Verify the existing Google spreadsheet connection first.');
  if (!target.data.report_only) throw new Error('The inventory worksheet uses the existing focused report integration.');
  const changed = await admin.from('gs_sync_targets').update({ stock_inventory_enabled: true }).eq('user_id', context.userId).or(`lease_until.is.null,lease_until.lt.${new Date().toISOString()}`).select('user_id');
  if (changed.error) throw changed.error;
  if (!changed.data.length) throw new Error('A synchronization batch is running. Try again shortly.');
  const queued = await admin.rpc('gs_queue_stock_inventory', { _user: context.userId });
  if (queued.error) throw queued.error;
  return { ok: true };
});

const extraKeys = z.enum(['purchase_tax', 'daily_closing', 'monthly_summary', 'employee_statements', 'my_wallet', 'company_txn', 'shop_delivery', 'change_log']);
/** Turns one additional report worksheet on or off. Turning off only stops updates; the Google worksheet and ERP records are kept. */
export const setExtraReportSync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ key: extraKeys, enabled: z.boolean() }).strict().parse(input)).handler(async ({ context, data }) => {
  await requireAdmin(context.supabase, context.userId);
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const target = await admin.from('gs_sync_targets').select('*').eq('user_id', context.userId).single();
  if (target.error) throw target.error;
  if (!target.data.spreadsheet_id || target.data.reconnect_required) throw new Error('Verify the existing Google spreadsheet connection first.');
  if (!target.data.report_only) throw new Error('Report worksheets use the existing focused report integration.');
  const current = target.data.extra_reports ?? [];
  const next = data.enabled ? Array.from(new Set([...current, data.key])) : current.filter(k => k !== data.key);
  if (data.enabled) { const { verifySheetsWrite } = await import('./google-sheets-sync.server'); await verifySheetsWrite(context.userId, target.data.spreadsheet_id); }
  const changed = await admin.from('gs_sync_targets').update({ extra_reports: next }).eq('user_id', context.userId).or(`lease_until.is.null,lease_until.lt.${new Date().toISOString()}`).select('user_id');
  if (changed.error) throw changed.error;
  if (!changed.data.length) throw new Error('A synchronization batch is running. Try again shortly.');
  if (data.enabled) {
    const queued = await admin.rpc('gs_queue_extra_report', { _user: context.userId, _key: data.key });
    if (queued.error) throw queued.error;
  }
  return { ok: true };
});

/** Stops updates for Customer Statements or Stock Inventory. Tabs and ERP records are never deleted. */
export const setLegacyReportSync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ which: z.enum(['wholesale', 'stock']), enabled: z.literal(false) }).strict().parse(input)).handler(async ({ context, data }) => {
  await requireAdmin(context.supabase, context.userId);
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const patch = data.which === 'wholesale' ? { wholesale_summary_enabled: false } : { stock_inventory_enabled: false };
  const changed = await admin.from('gs_sync_targets').update(patch).eq('user_id', context.userId).or(`lease_until.is.null,lease_until.lt.${new Date().toISOString()}`).select('user_id');
  if (changed.error) throw changed.error;
  if (!changed.data.length) throw new Error('A synchronization batch is running. Try again shortly.');
  return { ok: true };
});
