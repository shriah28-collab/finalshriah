export function normalizeBackupPayload(payload: unknown): Record<string, Record<string, unknown>[]> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Backup must contain a data object');
  const object = payload as Record<string, unknown>;
  const source = 'data' in object ? object.data : object;
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('Backup data is invalid');
  const result: Record<string, Record<string, unknown>[]> = {};
  for (const [name, rows] of Object.entries(source)) {
    if (['app', 'version', 'generated_at', 'config', 'attachments_metadata', 'module', 'formulas'].includes(name)) continue;
    if (!Array.isArray(rows)) throw new Error(`${name}: expected a record list`);
    const seen = new Set<unknown>();
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error(`${name}: invalid record`);
      if ('id' in row) {
        if (seen.has(row.id)) throw new Error(`${name}: duplicate record ID`);
        seen.add(row.id);
      }
    }
    result[name] = rows;
  }
  return result;
}

export const recoveryBlockReason = 'In-app restoration is turned off. A full restore is done by the developer from the Google Drive backup file into a new database (see supabase/README.md).';
export const purgeBlockReason = 'Permanent deletion is unavailable until a verified recoverable backup and isolated dependency tests are supplied.';