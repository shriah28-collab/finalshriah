import { describe, it, expect } from 'vitest';
import { SHEETS_SCOPES, sheetsApiPath, sheetsApiError } from './google-sheets-api';
describe('Google Sheets API contract', () => {
  it('requests full spreadsheet access without unnecessary Drive access', () => expect(SHEETS_SCOPES).toEqual(['https://www.googleapis.com/auth/spreadsheets']));
  it('uses the actual Sheets host API prefix for existing export calls', () => expect(sheetsApiPath('/sheets/v4/spreadsheets/abc:batchUpdate')).toBe('/v4/spreadsheets/abc:batchUpdate'));
  it('rejects identity calls on the Sheets host', () => expect(() => sheetsApiPath('/oauth2/v2/userinfo')).toThrow());
  it('keeps valid spreadsheet creation paths', () => expect(sheetsApiPath('/v4/spreadsheets')).toBe('/v4/spreadsheets'));
  it('rejects non-API HTML instead of exposing it', () => { const error = sheetsApiError(400, '<html><body>secret raw response</body></html>', false); expect(error).not.toContain('<html>'); expect(error).toContain('HTML page'); });
  it('reports the exact scope requiring consent', () => expect(sheetsApiError(401, '{"type":"credential_scopes_stale"}', true)).toContain('https://www.googleapis.com/auth/spreadsheets'));
  it('explains provider API enablement errors', () => expect(sheetsApiError(403, '{"error":{"message":"Google Sheets API is disabled"}}', false)).toContain('Google Cloud project that owns your OAuth client'));
});