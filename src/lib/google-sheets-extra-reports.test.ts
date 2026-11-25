import { describe, expect, it } from 'vitest';
import { EXTRA_BY_KEY, EXTRA_BY_TITLE, EXTRA_REPORTS, colLetter, expectedTotals, extraRows, isoToSheetDate } from './google-sheets-extra-reports';

describe('extra Google Sheets reports', () => {
  it('has unique titles/keys and money/total columns inside the header range', () => {
    expect(new Set(EXTRA_REPORTS.map(r => r.sheetTitle)).size).toBe(EXTRA_REPORTS.length);
    for (const r of EXTRA_REPORTS) {
      expect(r.widths).toHaveLength(r.headers.length);
      expect(r.money.every(c => c < r.headers.length)).toBe(true);
      expect(r.totals.every(c => r.money.includes(c) || (r.counts ?? []).includes(c))).toBe(true);
      expect(r.slicers.every(c => c < r.headers.length)).toBe(true);
      expect((r.dates ?? []).every(c => c < r.headers.length)).toBe(true);
      expect(EXTRA_BY_TITLE[r.sheetTitle]).toBe(r);
    }
  });
  it('validates snapshot rows and rejects duplicate ids / bad amounts / wrong width', () => {
    const s = EXTRA_BY_KEY.company_txn;
    const ok = ['a', '2026-11-25', 'income', 'Sales', 10, 0, ''];
    expect(extraRows(s, [ok])[0]!.values).toEqual([46351, 'income', 'Sales', 10, 0, '']);
    expect(() => extraRows(s, [ok, ok])).toThrow(/duplicate/);
    expect(() => extraRows(s, [['b', 'x', 'y', 'z', 'NaN', 0, '']])).toThrow(/invalid ERP amount/);
    expect(() => extraRows(s, [['c', 'x']])).toThrow(/row shape/);
  });
  it('sums total columns', () => {
    const s = EXTRA_BY_KEY.company_txn;
    const rows = extraRows(s, [['a', 'd', 'income', 'c', 10, 0, ''], ['b', 'd', 'expense', 'c', 0, 4.5, '']]);
    expect(expectedTotals(s, rows)).toEqual([10, 4.5]);
  });
  it('converts ISO dates to Google serial days', () => { expect(isoToSheetDate('1970-01-01')).toBe(25569); expect(isoToSheetDate('')).toBe(''); expect(() => isoToSheetDate('bad')).toThrow(); });
  it('column letters', () => { expect(colLetter(0)).toBe('A'); expect(colLetter(25)).toBe('Z'); expect(colLetter(26)).toBe('AA'); });
});
