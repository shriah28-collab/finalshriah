/** Browser-safe synchronization contracts and lossless row encoding. */
export type SyncStatus = 'pending' | 'processing' | 'successful' | 'failed';
export type SyncJob = { id: number; source_table: string; record_id: string; transaction_number: string | null; operation: string; status: SyncStatus; attempts: number; error: string | null; created_at: string; completed_at: string | null; error_status?: number | null; error_code?: string | null; spreadsheet_id?: string | null; worksheet_name?: string | null; first_failed_at?: string | null; last_attempt_at?: string | null; next_attempt_at?: string | null; auto_retry?: boolean };
export type SyncSource = { table_name: string; title: string; columns: string[]; key_column: string };
export type SyncTarget = { user_id: string; spreadsheet_id: string | null; spreadsheet_title: string | null; account_email: string | null; enabled: boolean; paused: boolean; reconnect_required: boolean; last_success_at: string | null; initial_requested: boolean; initial_completed: boolean; initial_source: number; initial_cursor: string | null; sync_create?: boolean; sync_update?: boolean; sync_delete?: boolean; sync_immediate?: boolean; report_only?: boolean; report_revision?: number; wholesale_summary_enabled?: boolean; stock_inventory_enabled?: boolean };
export type SyncOverview = { configured: boolean; connected: boolean; serviceAccountEmail?: string | null; allowed: boolean; target: SyncTarget | null; sources: SyncSource[]; jobs: SyncJob[]; counts: Record<SyncStatus, number> };

export function spreadsheetId(input: string): string {
  const value = input.trim();
  const match = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(value);
  const id = match?.[1] ?? value;
  if (!/^[a-zA-Z0-9_-]{20,150}$/.test(id)) throw new Error('Enter a valid Google spreadsheet link or ID.');
  return id;
}

/** JSON is retained per source column; large cells use numbered continuation columns. */
export function encodeRecord(record: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [column, value] of Object.entries(record)) {
    if (/password|access_token|refresh_token|private_key|client_secret|connection_key/i.test(column)) continue;
    const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    // Use code points so Arabic and emoji are never split into invalid surrogate pairs.
    const chars = Array.from(text);
    const chunks = Math.max(1, Math.ceil(chars.length / 20000));
    for (let i = 0; i < chunks; i++) result[i === 0 ? column : `${column}__part_${i + 1}`] = chars.slice(i * 20000, (i + 1) * 20000).join('');
  }
  return result;
}

export function retryPlan(status: number, attempts: number, retryAfter: string | null, now = Date.now()) {
  const retryable = status === 0 || status === 429 || status >= 500;
  const seconds = retryAfter ? Number(retryAfter) : NaN;
  const dateDelay = retryAfter ? Date.parse(retryAfter) - now : NaN;
  const serverDelay = Number.isFinite(seconds) ? seconds * 1000 : Number.isFinite(dateDelay) ? dateDelay : 0;
  const delay = Math.max(serverDelay, Math.min(3600000, 60000 * 2 ** Math.min(attempts, 6)));
  return { retryable, nextAttemptAt: new Date(now + delay).toISOString() };
}

/** Last event wins within a batch; the worker additionally reads the current database row. */
export function uniqueRecords(jobs: Pick<SyncJob, 'record_id'>[]): string[] {
  return [...new Set(jobs.map(job => job.record_id))];
}

export function columnLetter(index: number): string {
  let n = index + 1, name = '';
  while (n > 0) { n--; name = String.fromCharCode(65 + n % 26) + name; n = Math.floor(n / 26); }
  return name;
}

export function googleRowRequests(sheetId: number, keys: string[], records: Record<string, Record<string, unknown> | null>, headers: string[]) {
  const requests: Record<string, unknown>[] = [];
  const rows = [...keys];
  for (const [id, record] of Object.entries(records)) {
    const row = rows.indexOf(id);
    if (record === null) {
      if (row > 0) { requests.push({ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: row, endIndex: row + 1 } } }); rows.splice(row, 1); }
      continue;
    }
    const encoded = encodeRecord({ ...record, record_id: id });
    const index = row > 0 ? row : rows.length;
    if (row <= 0) rows.push(id);
    // stringValue, not USER_ENTERED: text beginning '=' cannot execute as a formula.
    requests.push({ updateCells: { range: { sheetId, startRowIndex: index, endRowIndex: index + 1, startColumnIndex: 0, endColumnIndex: headers.length }, rows: [{ values: headers.map(header => ({ userEnteredValue: { stringValue: encoded[header] ?? '' } })) }], fields: 'userEnteredValue' } });
  }
  return { requests, rowCount: rows.length };
}