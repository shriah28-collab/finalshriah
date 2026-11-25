import { getGoogleAccessToken, serviceAccountProject, serviceAccountEmail } from './google-auth.server';
import { encodeRecord, googleRowRequests, retryPlan, uniqueRecords, type SyncTarget, type SyncSource, type SyncJob } from './google-sheets-sync';
import { SHEETS_SCOPES, sheetsApiPath, sheetsApiError } from './google-sheets-api';

export const GOOGLE_SCOPES = SHEETS_SCOPES;
export const GOOGLE_API_BASE = 'https://sheets.googleapis.com';

export class SheetsError extends Error {
  constructor(message: string, public status: number, public retryAfter: string | null = null, public reconnect = false) { super(message); }
}
/** Convert any thrown value (Sheets, database or runtime) into a failure with its real reason. */
export function toSyncFailure(error: unknown): SheetsError & { code?: string } {
  if (error instanceof SheetsError) return error;
  const e = (error ?? {}) as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown; status?: unknown; name?: unknown };
  const parts = [typeof e.message === 'string' && e.message ? e.message : null, typeof e.details === 'string' && e.details ? `Details: ${e.details}` : null, typeof e.hint === 'string' && e.hint ? `Hint: ${e.hint}` : null].filter(Boolean);
  const code = typeof e.code === 'string' && e.code ? e.code : (e.name === 'TimeoutError' ? 'timeout' : undefined);
  const prefix = code && /^[0-9A-Z]{5}$/.test(code) ? 'Database error' : e.name === 'TimeoutError' ? 'Google Sheets request timed out' : 'Synchronization error';
  const message = parts.length ? `${prefix}${code ? ` (${code})` : ''}: ${parts.join(' ')}` : `${prefix}: ${typeof error === 'string' ? error : JSON.stringify(error) ?? 'unknown error'}`;
  const failure = new SheetsError(message, typeof e.status === 'number' ? e.status : 0) as SheetsError & { code?: string };
  if (code) failure.code = code;
  return failure;
}
export async function sheetsCall(_userId: string, path: string, body?: Record<string, unknown>) {
  let token: string;
  try { token = await getGoogleAccessToken(); }
  catch (error) { throw new SheetsError(error instanceof Error ? error.message : 'Google sign-in failed.', 401, null, true); }
  const apiPath = sheetsApiPath(path);
  const method = body ? 'POST' : 'GET';
  const response = await fetch(`${GOOGLE_API_BASE}${apiPath}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
  const text = await response.text();
  if (!response.ok) {
    // Provider diagnostics only; never log credentials or record payloads.
    console.error('Google Sheets request failed', { method, path: apiPath, status: response.status, body: text.slice(0, 500) });
    const reconnect = response.status === 401;
    const creating = method === 'POST' && apiPath === '/v4/spreadsheets';
    const hint = response.status === 403 && /PERMISSION_DENIED|does not have permission|caller does not/i.test(text)
      ? (creating ? ` Key belongs to Google Cloud project "${serviceAccountProject() ?? 'unknown'}" (${serviceAccountEmail() ?? ''}). Google says: ${(() => { try { const j = JSON.parse(text); return [j.error?.status, j.error?.message, ...(j.error?.details ?? []).map((d: any) => d.reason ?? d.metadata?.consumer)].filter(Boolean).join(' | '); } catch { return text.slice(0, 200); } })()}. Easiest fix: create the sheet yourself and use "I have a spreadsheet".` : ' Share the spreadsheet with the service account email as Editor.')
      : '';
    throw new SheetsError(sheetsApiError(response.status, text, reconnect) + hint, response.status, response.headers.get('Retry-After'), reconnect);
  }
  try { return text ? JSON.parse(text) as Record<string, unknown> : {}; }
  catch { throw new SheetsError(sheetsApiError(response.status, text, false), 502); }
}

/** Give a person (your own Google account) edit access to a spreadsheet the service account created. */
export async function shareSpreadsheet(id: string, email: string) {
  const token = await getGoogleAccessToken();
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/permissions?sendNotificationEmail=false`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'user', role: 'writer', emailAddress: email }), signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const text = await response.text();
    console.error('Drive share failed', { status: response.status, body: text.slice(0, 300) });
    const hint = /SERVICE_DISABLED|has not been used|accessNotConfigured/i.test(text) ? 'Enable "Google Drive API" in the same Google Cloud project, wait a minute, then try again.' : 'Google did not allow sharing with that email.';
    throw new SheetsError(`Spreadsheet was created but could not be shared: ${hint}`, response.status);
  }
}

/** Harmless isolated worksheet; verify readback before any export can start. */
export async function verifySheetsWrite(userId: string, id: string) {
  const title = `ERP Connection Test ${crypto.randomUUID().slice(0, 8)}`;
  const token = crypto.randomUUID();
  const created = await sheetsCall(userId, `/v4/spreadsheets/${id}:batchUpdate`, { requests: [{ addSheet: { properties: { title } } }] });
  const replies = created['replies'] as { addSheet?: { properties?: { sheetId?: number } } }[] | undefined;
  const sheetId = replies?.[0]?.addSheet?.properties?.sheetId;
  if (typeof sheetId !== 'number') throw new SheetsError('Google did not confirm the test worksheet.', 502);
  await sheetsCall(userId, `/v4/spreadsheets/${id}/values:batchUpdate`, { valueInputOption: 'RAW', data: [{ range: `'${title}'!A1:B2`, values: [['ShRiAh ERP connection test', 'verification'], ['No ERP records exported', token]] }] });
  const read = await sheetsCall(userId, `/v4/spreadsheets/${id}/values/'${title}'!A1:B2`);
  const values = read['values'] as string[][] | undefined;
  if (values?.[1]?.[1] !== token) throw new SheetsError('Google did not return the written test row. Export remains blocked.', 502);
  await sheetsCall(userId, `/v4/spreadsheets/${id}:batchUpdate`, { requests: [{ deleteSheet: { sheetId } }] });
  return { read: true, write: true, readback: true };
}

type Sheet = { properties: { sheetId: number; title: string; gridProperties?: { rowCount: number; columnCount: number } } };
export async function spreadsheetMetadata(userId: string, id: string) {
  const data = await sheetsCall(userId, `/sheets/v4/spreadsheets/${id}?fields=spreadsheetId,properties.title,sheets.properties`);
  return { id: String(data['spreadsheetId']), title: String((data['properties'] as { title: string }).title), sheets: (data['sheets'] ?? []) as Sheet[] };
}

/** One serialized module batch per callback; no in-process detached jobs. */
export async function processGoogleSheetsBatch(reportUser?: string) {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const lease = crypto.randomUUID();
  const inventory = await db.rpc('gs_claim_stock_inventory', { _lease: lease, ...(reportUser ? { _user: reportUser } : {}) });
  if (inventory.error) throw inventory.error;
  const wholesale = inventory.data ? inventory : await db.rpc('gs_claim_wholesale_summary', { _lease: lease, ...(reportUser ? { _user: reportUser } : {}) });
  if (wholesale.error) throw wholesale.error;
  const extra = wholesale.data ? wholesale : await db.rpc('gs_claim_extra_report', { _lease: lease, ...(reportUser ? { _user: reportUser } : {}) });
  if (extra.error) throw extra.error;
  const claim = extra.data ? extra : reportUser ? await db.rpc('gs_claim_shop_report', { _lease: lease, _user: reportUser }) : await db.rpc('gs_claim', { _lease: lease });
  if (claim.error) throw claim.error;
  if (!claim.data) return { processed: 0, state: 'idle' };
  const { target, source, jobs, backfill } = claim.data as unknown as { target: SyncTarget; source: SyncSource | null; jobs: SyncJob[]; backfill: boolean };
  if (backfill) {
    const seeded = await db.rpc('gs_seed_next_page', { _user: target.user_id, _lease: lease });
    if (seeded.error) throw seeded.error;
    return { processed: 0, queued: seeded.data, state: 'historical' };
  }
  try {
    if (!source || !target.spreadsheet_id) throw new SheetsError('Missing spreadsheet or worksheet configuration.', 400);
    const extraSpec = (await import('./google-sheets-extra-reports')).EXTRA_BY_TITLE[source.title];
    if (extraSpec) {
      const snapshot = await db.rpc('gs_extra_snapshot', { _key: extraSpec.key });
      if (snapshot.error) throw snapshot.error;
      const { writeExtraReport } = await import('./google-sheets-extra-reports.server');
      let snapRows = snapshot.data as unknown as import('./google-sheets-extra-reports').ExtraRow[];
      const monthFilter = (target as { month_filter?: string | null }).month_filter;
      if (monthFilter && Array.isArray(snapRows)) snapRows = snapRows.filter(r => String(r[1] ?? '').startsWith(monthFilter));
      const ptMeta = extraSpec.key === 'purchase_tax' ? await db.rpc('gs_purchase_tax_meta') : null;
      const result = await writeExtraReport(target.user_id, target.spreadsheet_id, extraSpec, snapRows, (ptMeta?.data ?? null) as never);
      const finished = await db.rpc('gs_finish', { _user: target.user_id, _lease: lease, _ok: true, _error: '', _retry: true, _next: new Date().toISOString(), _reconnect: false, _worksheet: source.title });
      if (finished.error) throw finished.error;
      for (const name of ['gs_dispatch_shop_report', 'gs_dispatch_wholesale_summary', 'gs_dispatch_stock_inventory', 'gs_dispatch_extra_report'] as const) {
        const wake = await db.rpc(name);
        if (wake.error) console.error('Report follow-up wake failed; durable job retained', wake.error.message);
      }
      return { processed: jobs.length, state: 'successful', ...result };
    }
    if (source.title === 'Wholesale Stock Inventory') {
      const snapshot = await db.rpc('gs_stock_inventory_snapshot');
      if (snapshot.error) throw snapshot.error;
      const { writeStockInventory } = await import('./google-sheets-stock-inventory.server');
      const result = await writeStockInventory(target.user_id, target.spreadsheet_id, snapshot.data as unknown as import('./google-sheets-stock-inventory').InventoryProduct[]);
      const finished = await db.rpc('gs_finish', { _user: target.user_id, _lease: lease, _ok: true, _error: '', _retry: true, _next: new Date().toISOString(), _reconnect: false, _worksheet: source.title });
      if (finished.error) throw finished.error;
      for (const name of ['gs_dispatch_shop_report', 'gs_dispatch_wholesale_summary', 'gs_dispatch_stock_inventory', 'gs_dispatch_extra_report'] as const) {
        const wake = await db.rpc(name);
        if (wake.error) console.error('Inventory follow-up wake failed; durable job retained', wake.error.message);
      }
      return { processed: jobs.length, state: 'successful', ...result };
    }
    if (source.title === 'Wholesale Invoice Summary') {
      const snapshot = await db.rpc('gs_wholesale_summary_snapshot');
      if (snapshot.error) throw snapshot.error;
      const { writeWholesaleSummary } = await import('./google-sheets-wholesale.server');
      const result = await writeWholesaleSummary(target.user_id, target.spreadsheet_id, snapshot.data as unknown as import('./google-sheets-wholesale').WholesaleSnapshot);
      const finished = await db.rpc('gs_finish', { _user: target.user_id, _lease: lease, _ok: true, _error: '', _retry: true, _next: new Date().toISOString(), _reconnect: false, _worksheet: source.title });
      if (finished.error) throw finished.error;
      for (const name of ['gs_dispatch_shop_report', 'gs_dispatch_wholesale_summary', 'gs_dispatch_stock_inventory', 'gs_dispatch_extra_report'] as const) {
        const wake = await db.rpc(name);
        if (wake.error) console.error('Summary follow-up wake failed; durable job retained', wake.error.message);
      }
      return { processed: jobs.length, state: 'successful', ...result };
    }
    if (target.report_only) {
      if (jobs.some(j => j.source_table !== 'shops' || j.record_id !== 'shop-daily-report')) throw new SheetsError('Unexpected record in Shop report-only batch.', 400);
      const snapshot = await db.rpc('gs_shop_report_snapshot');
      if (snapshot.error) throw snapshot.error;
      const { writeShopDailyReport } = await import('./google-sheets-shop-report.server');
      const shopSnap = snapshot.data as unknown as import('./google-sheets-shop-report').ShopReportSnapshot;
      const shopMonth = (target as { month_filter?: string | null }).month_filter;
      if (shopMonth) { shopSnap.entries = shopSnap.entries.filter(e => String(e.txn_date ?? '').startsWith(shopMonth)); shopSnap.deliveries = (shopSnap.deliveries ?? []).filter(d => String(d.entry_date ?? '').startsWith(shopMonth)); }
      const result = await writeShopDailyReport(target.user_id, target.spreadsheet_id, shopSnap);
      const finished = await db.rpc('gs_finish', { _user: target.user_id, _lease: lease, _ok: true, _error: '', _retry: true, _next: new Date().toISOString(), _reconnect: false, _worksheet: 'Shop Daily Report' });
      if (finished.error) throw finished.error;
      const wake = await db.rpc('gs_dispatch_shop_report');
      if (wake.error) console.error('Shop report follow-up wake failed; durable job retained', wake.error.message);
      const wholesaleWake = await db.rpc('gs_dispatch_wholesale_summary');
      if (wholesaleWake.error) console.error('Wholesale follow-up wake failed; durable job retained', wholesaleWake.error.message);
      const inventoryWake = await db.rpc('gs_dispatch_stock_inventory');
      if (inventoryWake.error) console.error('Inventory follow-up wake failed; durable job retained', inventoryWake.error.message);
      const extraWake = await db.rpc('gs_dispatch_extra_report');
      if (extraWake.error) console.error('Report follow-up wake failed; durable job retained', extraWake.error.message);
      return { processed: jobs.length, state: 'successful', ...result };
    }
    const recordsResult = await db.rpc('gs_read_records', { _source: source.table_name, _ids: uniqueRecords(jobs) });
    if (recordsResult.error) throw recordsResult.error;
    const actual = recordsResult.data as Record<string, Record<string, unknown>>;
    const records: Record<string, Record<string, unknown> | null> = {};
    for (const id of uniqueRecords(jobs)) records[id] = actual[id] ?? null;
    const metadata = await spreadsheetMetadata(target.user_id, target.spreadsheet_id);
    let sheet = metadata.sheets.find(s => s.properties.title === source.title);
    if (!sheet) {
      const created = await sheetsCall(target.user_id, `/sheets/v4/spreadsheets/${target.spreadsheet_id}:batchUpdate`, { requests: [{ addSheet: { properties: { title: source.title, gridProperties: { rowCount: 250, columnCount: source.columns.length + 4, frozenRowCount: 1 } } } }] });
      const replies = created['replies'] as { addSheet?: Sheet }[];
      sheet = replies[0]?.addSheet;
      if (!sheet) throw new SheetsError('Google did not confirm worksheet creation.', 502);
    }
    const title = `'${source.title.replace(/'/g, "''")}'`;
    // Read IDs and header only, never re-upload or download the full worksheet on each change.
    const values = await sheetsCall(target.user_id, `/sheets/v4/spreadsheets/${target.spreadsheet_id}/values:batchGet?ranges=${title}!A:A&ranges=${title}!1:1`);
    const ranges = values['valueRanges'] as { values?: string[][] }[];
    const keys = (ranges[0]?.values ?? []).map(row => row[0] ?? '');
    const oldHeaders = ranges[1]?.values?.[0] ?? [];
    if (keys.length && oldHeaders[0] !== 'record_id') throw new SheetsError(`Worksheet ${source.title} is not an ERP-owned worksheet; rename it before retrying.`, 400);
    if (!keys.length) keys.push('record_id');
    const headers = oldHeaders.length ? [...oldHeaders] : ['record_id', ...source.columns, 'erp_shop_name', 'erp_created_by_name'];
    for (const record of Object.values(records)) if (record) for (const key of Object.keys(encodeRecord(record))) if (!headers.includes(key)) headers.push(key);
    const plan = googleRowRequests(sheet.properties.sheetId, keys, records, headers);
    const requests: Record<string, unknown>[] = [];
    const existingRows = sheet.properties.gridProperties?.rowCount ?? 250;
    const existingColumns = sheet.properties.gridProperties?.columnCount ?? source.columns.length + 4;
    const maxRows = keys.length + Object.values(records).filter(Boolean).length + 1;
    if (maxRows > existingRows) requests.push({ appendDimension: { sheetId: sheet.properties.sheetId, dimension: 'ROWS', length: Math.max(250, maxRows - existingRows) } });
    if (headers.length > existingColumns) requests.push({ appendDimension: { sheetId: sheet.properties.sheetId, dimension: 'COLUMNS', length: headers.length - existingColumns } });
    requests.push({ updateCells: { range: { sheetId: sheet.properties.sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: headers.length }, rows: [{ values: headers.map(header => ({ userEnteredValue: { stringValue: header } })) }], fields: 'userEnteredValue' } }, ...plan.requests);
    // Google structural batchUpdate is atomic: retries re-read stable IDs after unknown outcomes.
    await sheetsCall(target.user_id, `/sheets/v4/spreadsheets/${target.spreadsheet_id}:batchUpdate`, { requests });
    const finished = await db.rpc('gs_finish', { _user: target.user_id, _lease: lease, _ok: true, _error: '', _retry: true, _next: new Date().toISOString(), _reconnect: false });
    if (finished.error) throw finished.error;
    return { processed: jobs.length, state: 'successful' };
  } catch (error) {
    const failure = toSyncFailure(error);
    const attempts = Math.max(...jobs.map(job => job.attempts), 1);
    const plan = retryPlan(failure.status, attempts, failure.retryAfter);
    const result = await db.rpc('gs_finish', { _user: target.user_id, _lease: lease, _ok: false, _error: failure.message, _retry: plan.retryable && !failure.reconnect, _next: plan.nextAttemptAt, _reconnect: failure.reconnect, ...(failure.status ? { _status: failure.status } : {}), ...(failure.code ? { _code: failure.code } : {}), ...(source ? { _worksheet: source.title } : {}) });
    if (result.error) throw result.error;
    return { processed: 0, state: 'failed' };
  }
}