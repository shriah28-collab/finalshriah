import { describe, expect, it } from 'vitest';
import { generalSchema, appearanceSchema, userPreferenceSchema, permittedLanding, formatPresentationDate, formatPresentationMoney, defaultGeneral } from './global-preferences';
import { isOfflinePreview } from './offline-support';
import { normalizeBackupPayload } from './backup-validation';
import { validateDataScope, PROTECTED_SCOPES } from './data-management';

describe('Presentation preferences preserve business values', () => {
  it('keeps default display timezone Riyadh without altering supplied timestamp', () => { const value = '2026-11-01T16:16:00Z'; expect(formatPresentationDate(value, generalSchema.parse({ timeFormat: '24' }))).toBe('01/11/2026, 19:16'); expect(value).toBe('2026-11-01T16:16:00Z'); });
  it('supports Dhaka display without changing monetary values', () => { expect(formatPresentationDate('2026-11-01T16:16:00Z', generalSchema.parse({ timezone: 'Asia/Dhaka', timeFormat: '24' }))).toBe('01/11/2026, 22:16'); expect(formatPresentationMoney(12345.67, defaultGeneral)).toContain('12,345.67'); });
  it('rejects invalid timezones', () => expect(generalSchema.safeParse({ timezone: 'Not/AZone' }).success).toBe(false));
  it('individual allowed landing page takes precedence', () => expect(permittedLanding('shop', 'summary', ['shop', 'summary'])).toBe('/shop'));
  it('global landing never bypasses permissions', () => expect(permittedLanding(null, 'team', ['shop'])).toBeNull());
  it('invalid individual landing falls back to permitted global choice', () => expect(permittedLanding('team', 'shop', ['shop'])).toBe('/shop'));
  it('supports light dark and system', () => { for (const mode of ['light', 'dark', 'system']) expect(appearanceSchema.parse({ mode }).mode).toBe(mode); });
  it('allows only defined page sizes', () => { expect(appearanceSchema.safeParse({ pageSize: 500 }).success).toBe(false); expect(appearanceSchema.parse({ pageSize: 100 }).pageSize).toBe(100); });
  it('offline editing is not enabled by default', () => expect(userPreferenceSchema.parse({}).offline).toBe(false));
});
describe('Safe export validation', () => {
  it('extracts records from existing export envelope, not metadata strings', () => expect(normalizeBackupPayload({ app: 'ShRiAh', version: '1.0', data: { shops: [{ id: 'one' }] } })).toEqual({ shops: [{ id: 'one' }] }));
  it('rejects invalid record arrays', () => expect(() => normalizeBackupPayload({ data: { shops: 'bad' } })).toThrow());
  it('rejects duplicate record IDs', () => expect(() => normalizeBackupPayload({ data: { shops: [{ id: 'one' }, { id: 'one' }] } })).toThrow());
});
describe('Offline registration boundaries', () => {
  it('refuses editor and built previews', () => { for (const host of ['id-preview--abc.lovable.app', 'preview-2--abc.gpt-eng.com', 'project--abc-dev.lovable.app', 'draft.lovableproject.com', 'beta.lovable.dev']) expect(isOfflinePreview(host, false, true, false)).toBe(true); });
  it('allows published and custom domains', () => { expect(isOfflinePreview('finalshriah.lovable.app', false, true, false)).toBe(false); expect(isOfflinePreview('preview-v2--shop.example.com', false, true, false)).toBe(false); });
  it('refuses dev, iframes and kill switch', () => { expect(isOfflinePreview('example.com', false, false, false)).toBe(true); expect(isOfflinePreview('example.com', true, true, false)).toBe(true); expect(isOfflinePreview('example.com', false, true, true)).toBe(true); });
});
describe('Data-management scopes', () => {
  it('rejects arbitrary table names and protected auth infrastructure', () => { for (const key of PROTECTED_SCOPES) expect(() => validateDataScope([key])).toThrow(); });
  it('rejects retired and nonexistent modules', () => expect(() => validateDataScope(['purchaser-management'])).toThrow());
  it('does not include unrelated modules in a preview', () => expect(validateDataScope(['price-compare']).map(scope => scope.key)).toEqual(['price-compare']));
  it('rejects duplicate and empty scopes', () => { expect(() => validateDataScope([])).toThrow(); expect(() => validateDataScope(['price-compare', 'price-compare'])).toThrow(); });
});