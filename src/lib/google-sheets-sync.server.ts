import { callAsAppUser, appUserReconnectRequired } from '@/integrations/lovable/appUserConnector';
import { getConnectionKeyForUser } from './appUserConnections.server';
import { encodeRecord, googleRowRequests, retryPlan, uniqueRecords, type SyncTarget, type SyncSource, type SyncJob } from './google-sheets-sync';

export const GOOGLE_SCOPES = ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/userinfo.profile'];
export const GATEWAY_BASE_URL = 'https://connector-gateway.lovable.dev';

export class SheetsError extends Error {
  constructor(message: string, public status: number, public retryAfter: string | null = null, public reconnect = false) { super(message); }
}
export async function sheetsCall(userId: string, path: string, body?: Record<string, unknown>) {
  const key = await getConnectionKeyForUser(userId, 'google_sheets');
  if (!key) throw new SheetsError('Connect your Google account before synchronization.', 401, null, true);
  const response = await callAsAppUser({ gatewayBaseUrl: GATEWAY_BASE_URL, connectorId: 'google_sheets', connectionAPIKey: key, path, requiredScopes: GOOGLE_SCOPES, init: { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(5000) } });
  const reconnect = await appUserReconnectRequired(response);
  const text = await response.text();
  if (!response.ok) {
    // Provider diagnostics only; never log request credentials, callback codes or record payloads.
    console.error(`Google Sheets failed [${response.status}]: ${text}`);
    throw new SheetsError(`Google Sheets [${response.status}]: ${text.slice(0, 3500)}`, response.status, response.headers.get('Retry-After'), reconnect);
  }
  return text ? JSON.parse(text) as Record<string, unknown> : {};
}

type Sheet = { properties: { sheetId: number; title: string; gridProperties?: { rowCount: number; columnCount: number } } };
export async function spreadsheetMetadata(userId: string, id: string) {
  const data = await sheetsCall(userId, `/sheets/v4/spreadsheets/${id}?fields=spreadsheetId,properties.title,sheets.properties`);
  return { id: String(data['spreadsheetId']), title: String((data['properties'] as { title: string }).title), sheets: (data['sheets'] ?? []) as Sheet[] };
}

/** One serialized module batch per callback; no in-process detached jobs. */
export async function processGoogleSheetsBatch() {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const lease = crypto.randomUUID();
  const claim = await db.rpc('gs_claim', { _lease: lease });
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
    const failure = error instanceof SheetsError ? error : new SheetsError(error instanceof Error ? error.message : 'Temporary synchronization failure.', 0);
    const attempts = Math.max(...jobs.map(job => job.attempts), 1);
    const plan = retryPlan(failure.status, attempts, failure.retryAfter);
    const result = await db.rpc('gs_finish', { _user: target.user_id, _lease: lease, _ok: false, _error: failure.message, _retry: plan.retryable && !failure.reconnect, _next: plan.nextAttemptAt, _reconnect: failure.reconnect });
    if (result.error) throw result.error;
    return { processed: 0, state: 'failed' };
  }
}