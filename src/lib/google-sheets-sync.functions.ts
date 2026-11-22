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
const filters = z.object({ module: z.string().optional(), status: z.enum(['pending','processing','successful','failed']).optional(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), page: z.number().int().min(0).max(100000).default(0) });
export const getSheetsOverview = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((data: unknown) => filters.parse(data)).handler(async ({ context, data }): Promise<SyncOverview> => {
  const roles = await context.supabase.from('user_roles').select('role').eq('user_id',context.userId);
  const allowed = !roles.error && !!roles.data?.some(row => row.role === 'admin' || row.role === 'super_admin');
  const counts = { pending: 0, processing: 0, successful: 0, failed: 0 };
  if (!allowed) return { allowed: false, configured: false, connected: false, target: null, sources: [], jobs: [], counts };
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const [connection, target, sources] = await Promise.all([admin.from('app_user_connections').select('id').eq('user_id',context.userId).eq('connector_id','google_sheets').maybeSingle(), context.supabase.from('gs_sync_targets').select('*').eq('user_id',context.userId).maybeSingle(), context.supabase.from('gs_sync_sources').select('*').order('table_name')]);
  for (const result of [connection,target,sources]) if (result.error) throw result.error;
  let query = context.supabase.from('gs_sync_jobs').select('*').eq('user_id',context.userId);
  if (data.module) query = query.eq('source_table',data.module);
  if (data.status) query = query.eq('status',data.status);
  if (data.from) query = query.gte('created_at',`${data.from}T00:00:00Z`);
  if (data.to) query = query.lt('created_at',new Date(Date.parse(`${data.to}T00:00:00Z`)+86400000).toISOString());
  const [history, totals] = await Promise.all([query.order('id',{ ascending:false }).range(data.page*50,data.page*50+49), Promise.all((Object.keys(counts) as SyncStatus[]).map(async status => { const result = await context.supabase.from('gs_sync_jobs').select('id',{count:'exact',head:true}).eq('user_id',context.userId).eq('status',status); if (result.error) throw result.error; return [status,result.count ?? 0] as const; }))]);
  if (history.error) throw history.error;
  for (const [status,count] of totals) counts[status]=count;
  return { allowed:true, configured:!!process.env['GOOGLE_SHEETS_APP_USER_CONNECTOR_CLIENT_API_KEY'],connected:!!connection.data,target:target.data,sources:sources.data ?? [],jobs:(history.data ?? []) as SyncJob[],counts };
});

export const startSheetsConnect = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  await requireAdmin(context.supabase,context.userId);
  const clientKey = process.env['GOOGLE_SHEETS_APP_USER_CONNECTOR_CLIENT_API_KEY'];
  if (!clientKey) throw new Error('A workspace administrator must configure Google Sheets in App User Connectors.');
  const { authorizeAppUserOAuth } = await import('@/integrations/lovable/appUserConnector');
  const { GOOGLE_SCOPES,GATEWAY_BASE_URL } = await import('./google-sheets-sync.server');
  const { createHash,randomBytes } = await import('node:crypto');
  const nonce = randomBytes(24).toString('hex');
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const suspended = await admin.rpc('gs_control',{_user:context.userId,_action:'reconnecting'});
  if (suspended.error) throw suspended.error;
  const pending = await admin.from('gs_oauth_pending').upsert({ user_id:context.userId,nonce_hash:createHash('sha256').update(nonce).digest('hex'),expires_at:new Date(Date.now()+600000).toISOString() });
  if (pending.error) throw pending.error;
  const request = getRequest(), url = new URL(request.url);
  const sandboxHost = url.hostname === 'localhost' ? request.headers.get('x-forwarded-host') : null;
  const returnUrl = new URL('/api/public/google-sheets/return',sandboxHost ? `https://${sandboxHost}` : url.origin);
  returnUrl.searchParams.set('nonce',nonce);
  return authorizeAppUserOAuth({gatewayBaseUrl:GATEWAY_BASE_URL,connectorId:'google_sheets',appUserId:context.userId,clientAPIKey:clientKey,returnUrl:returnUrl.toString(),credentialsConfiguration:{scopes:GOOGLE_SCOPES}});
});

export const completeSheetsConnect = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({code:z.string().min(1).max(2048),nonce:z.string().regex(/^[a-f0-9]{48}$/)}).parse(input)).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const { createHash } = await import('node:crypto');
  // Consume the owner-bound challenge atomically, before redeeming the single-use OAuth code.
  const pending = await admin.from('gs_oauth_pending').delete().eq('user_id',context.userId).eq('nonce_hash',createHash('sha256').update(data.nonce).digest('hex')).gt('expires_at',new Date().toISOString()).select('user_id');
  if (pending.error || !pending.data?.length) throw new Error('Google connection expired. Start Connect again.');
  const { exchangeAppUserOAuthCode } = await import('@/integrations/lovable/appUserConnector');
  const result = await exchangeAppUserOAuthCode('https://connector-gateway.lovable.dev',data.code);
  if (result.connectorId !== 'google_sheets') throw new Error('Google returned an unexpected connector.');
  const { saveConnectionKeyForUser } = await import('./appUserConnections.server');
  await saveConnectionKeyForUser(context.userId,'google_sheets',result.connectionAPIKey);
  const current = await admin.from('gs_sync_targets').select('user_id').eq('user_id',context.userId).maybeSingle();
  if (current.error) throw current.error;
  // Replace the encrypted handle on every consent; preserve destination/account settings.
  // The worker stays suspended until the genuine Sheets write/readback test succeeds.
  const connectionFields = {reconnect_required:true,next_attempt_at:new Date().toISOString()};
  const saved = current.data
    ? await admin.from('gs_sync_targets').update(connectionFields).eq('user_id',context.userId)
    : await admin.from('gs_sync_targets').insert({user_id:context.userId,...connectionFields});
  if (saved.error) throw saved.error;
  const retries = await admin.from('gs_sync_jobs').update({status:'pending',auto_retry:true,next_attempt_at:new Date().toISOString(),error:null}).eq('user_id',context.userId).eq('status','failed');
  if (retries.error) throw retries.error;
  return {ok:true};
});

export const chooseSheetsSpreadsheet = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({id:z.string().max(300).optional(),title:z.string().min(1).max(120).optional()}).refine(value => !!value.id !== !!value.title,'Choose an existing spreadsheet or create a new one.').parse(input)).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  const existing = await admin.from('gs_sync_targets').select('*').eq('user_id',context.userId).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data?.spreadsheet_id) throw new Error('Disconnect the current export before selecting another spreadsheet.');
  const {sheetsCall,spreadsheetMetadata,verifySheetsWrite} = await import('./google-sheets-sync.server');
  const created = data.title ? await sheetsCall(context.userId,'/sheets/v4/spreadsheets',{properties:{title:data.title}}) : null;
  const id = created ? String(created['spreadsheetId']) : spreadsheetId(data.id ?? '');
  const metadata = await spreadsheetMetadata(context.userId,id);
  await verifySheetsWrite(context.userId,id);
  const saved = await admin.from('gs_sync_targets').upsert({user_id:context.userId,spreadsheet_id:id,spreadsheet_title:metadata.title,enabled:true,paused:false,reconnect_required:false,initial_requested:true,initial_completed:false,initial_source:0,initial_cursor:null,next_attempt_at:new Date().toISOString()});
  if (saved.error) throw saved.error;
  return {id,title:metadata.title};
});

export const sheetsSyncAction = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({action:z.enum(['pause','resume','initial','retry','retry_all','disconnect']),jobId:z.number().int().positive().optional()}).parse(input)).handler(async ({context,data}) => {
  await requireAdmin(context.supabase,context.userId);
  const {supabaseAdmin:admin} = await import('@/integrations/supabase/client.server');
  if (data.action==='disconnect') {
    // Stop new worker claims atomically before revoking the external credential.
    const stopped = await admin.rpc('gs_control',{_user:context.userId,_action:'stop'});
    if (stopped.error) throw stopped.error;
    const {getConnectionKeyForUser} = await import('./appUserConnections.server');
    const key = await getConnectionKeyForUser(context.userId,'google_sheets');
    if (key) { const {disconnectAppUser} = await import('@/integrations/lovable/appUserConnector'); await disconnectAppUser({gatewayBaseUrl:'https://connector-gateway.lovable.dev',connectorId:'google_sheets',connectionAPIKey:key}); }
    const deleted = await admin.from('app_user_connections').delete().eq('user_id',context.userId).eq('connector_id','google_sheets');
    if (deleted.error) throw deleted.error;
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
    const created = target.data?.spreadsheet_id ? null : await sheetsCall(context.userId,'/v4/spreadsheets',{properties:{title:'ShRiAh ERP — Connection Test'}});
    const id = target.data?.spreadsheet_id ?? created?.['spreadsheetId'];
    if (typeof id !== 'string') throw new Error('Google did not return a spreadsheet ID.');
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
