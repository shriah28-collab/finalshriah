import { describe, expect, it } from 'vitest';
import { toSyncFailure, SheetsError } from './google-sheets-sync.server';
describe('toSyncFailure', () => {
  it('keeps the real database error instead of a generic message', () => {
    const f = toSyncFailure({ message: 'column "x" does not exist', code: '42703', details: null, hint: null });
    expect(f.message).toBe('Database error (42703): column "x" does not exist');
    expect(f.code).toBe('42703');
  });
  it('passes Google errors through with their HTTP status', () => {
    const f = toSyncFailure(new SheetsError('Google Sheets (403): forbidden', 403));
    expect(f.status).toBe(403);
  });
});
