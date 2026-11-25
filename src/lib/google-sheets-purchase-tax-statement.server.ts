import { sheetsCall, SheetsError } from './google-sheets-sync.server';
import { colLetter, type ExtraSpec } from './google-sheets-extra-reports';
import type { PtMeta } from './google-sheets-purchase-tax-report.server';

/** "Purchase VAT Statement": a compact, ready-to-print purchase VAT list (formulas over the Purchase Tax VAT register). */
export const STATEMENT_TITLE = 'Purchase VAT Statement', STATEMENT_KEY = 'shriah_extra_purchase_tax_statement_v1';
type Sheet = { properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } }; developerMetadata?: { metadataKey: string; metadataValue: string }[]; conditionalFormats?: unknown[] };
const INK = { red: .08, green: .16, blue: .22 }, WHITE = { red: 1, green: 1, blue: 1 }, GREEN = { red: .84, green: .94, blue: .88 }, INPUT = { red: 1, green: .95, blue: .7 }, GREY = { red: .93, green: .95, blue: .96 };
const V = (v: unknown) => typeof v === 'number' ? { userEnteredValue: { numberValue: v } } : typeof v === 'string' && v.startsWith('=') ? { userEnteredValue: { formulaValue: v } } : v === '' || v == null ? {} : { userEnteredValue: { stringValue: String(v) } };

export async function writePurchaseTaxStatement(user: string, id: string, spec: ExtraSpec, regRows: (string | number)[][], meta: PtMeta) {
  const path = `/v4/spreadsheets/${id}`;
  const info = await sheetsCall(user, `${path}?fields=sheets(properties,developerMetadata,conditionalFormats)`);
  const sheets = (info['sheets'] ?? []) as Sheet[];
  let sheet = sheets.find(s => s.developerMetadata?.some(m => m.metadataKey === STATEMENT_KEY && m.metadataValue === user));
  const ROWS = 3000, COLSN = 40;
  if (!sheet) {
    if (sheets.some(s => s.properties.title === STATEMENT_TITLE)) throw new SheetsError(`An unowned "${STATEMENT_TITLE}" worksheet exists; no existing data was overwritten.`, 400);
    const ids = new Set(sheets.map(s => s.properties.sheetId));
    let sid = Math.floor(Math.random() * 2000000000); while (ids.has(sid)) sid = Math.floor(Math.random() * 2000000000);
    await sheetsCall(user, `${path}:batchUpdate`, { requests: [{ addSheet: { properties: { sheetId: sid, title: STATEMENT_TITLE, gridProperties: { rowCount: ROWS, columnCount: COLSN, hideGridlines: true } } } }, { createDeveloperMetadata: { developerMetadata: { metadataKey: STATEMENT_KEY, metadataValue: user, visibility: 'DOCUMENT', location: { sheetId: sid } } } }] });
    sheet = { properties: { sheetId: sid, title: STATEMENT_TITLE, gridProperties: { rowCount: ROWS, columnCount: COLSN } } };
  }
  if (sheet.properties.title !== STATEMENT_TITLE) throw new SheetsError(`Restore the owned worksheet name "${STATEMENT_TITLE}" before retrying.`, 400);
  const sid = sheet.properties.sheetId;
  const H = (name: string) => spec.headers.indexOf(name) + 1;
  const uniq = (name: string) => [...new Set(regRows.map(r => String(r[H(name) - 1] ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const shops = (meta?.shops ?? []) as Record<string, string>[];
  const shopList = ['All Shops', ...[...new Set([...shops.map(s => s['key'] ?? ''), ...uniq('Shop')].filter(Boolean))].sort((a, b) => a.localeCompare(b))];
  const supList = ['All Suppliers', ...uniq('Supplier')];

  let kept: unknown[] = [];
  try { const cur = await sheetsCall(user, `${path}/values/${encodeURIComponent(`'${STATEMENT_TITLE}'!A8:D8`)}?valueRenderOption=UNFORMATTED_VALUE`); kept = ((cur['values'] ?? [[]]) as unknown[][])[0] ?? []; } catch { /* first run */ }
  const num = (i: number) => (typeof kept[i] === 'number' ? (kept[i] as number) : '');
  const pick = (i: number, opts: string[], d: string) => (typeof kept[i] === 'string' && opts.includes(kept[i] as string) ? (kept[i] as string) : d);
  const controls = [num(0), num(1), pick(2, shopList, 'All Shops'), pick(3, supList, 'All Suppliers')];

  const src = `'${spec.sheetTitle}'`, last = colLetter(spec.headers.length - 1);
  const rg = (n: string) => `${src}!${colLetter(H(n) - 1)}8:${colLetter(H(n) - 1)}`;
  const c = (n: string) => `INDEX(q_reg,0,${H(n)})`;
  const stmtDate = `ARRAYFORMULA(IF(${rg('Invoice Date')}="",${rg('Entry Date')},${rg('Invoice Date')}))`;
  const FILTERS = [`${rg('Status')}<>""`, `${stmtDate}>=N($A$8)`, `(($B$8="")+(${stmtDate}<=N($B$8))>0)`, `(($C$8="All Shops")+(${rg('Shop')}=$C$8)>0)`, `(($D$8="All Suppliers")+(${rg('Supplier')}=$D$8)>0)`];
  const dnum = `ARRAYFORMULA(IF(${c('Invoice Date')}="",${c('Entry Date')},${c('Invoice Date')}))`;
  const table = `=IFERROR(LET(q_reg,FILTER(${src}!A8:${last},${FILTERS.join(',')}),q_d,${dnum},q_srt,SORT(HSTACK(ARRAYFORMULA(TEXT(q_d,"yyyy-mm-dd")),${c('Invoice No')},${c('Supplier')},${c('Supplier Arabic Name')},${c('Supplier VAT No')},${c('VAT Rate')},${c('Before Tax')},${c('VAT')},${c('After Tax')},q_d),10,TRUE,2,TRUE),q_body,CHOOSECOLS(q_srt,1,2,3,4,5,6,7,8,9),VSTACK(q_body,{"★ Grand Total ("&ROWS(q_body)&")","","","","","",SUM(INDEX(q_body,0,7)),SUM(INDEX(q_body,0,8)),SUM(INDEX(q_body,0,9))})),"No records match the selected filters")`;

  const row = `MATCH($C$8,$U$8:$U$200,0)`;
  const dir = (col: string) => `INDEX($${col}$8:$${col}$200,${row})`;
  const join = (...p: string[]) => `TEXTJOIN("   •   ",TRUE,${p.join(',')})`;
  const lab = (l: string, v: string) => `IF(${v}="","","${l}: "&${v})`;
  const one = (shopF: string, sellerF: string) => `=IFERROR(IF($C$8="All Shops",${sellerF},${shopF}),"")`;
  const headerLines = [
    one(dir('AC'), `IF($U$4="","All Shops",$U$4)`),
    one(join(`IF(${dir('V')}="","",${dir('V')})`, lab('Legal', dir('W')), lab('الاسم القانوني', dir('X'))), `$V$4`),
    one(join(lab('VAT No', dir('Y')), lab('CR No', dir('Z'))), join(lab('VAT No', '$W$4'), lab('CR No', '$X$4'))),
    one(join(lab('Address', dir('AA')), lab('Mobile', dir('AD'))), `""`),
  ];
  const requests: Record<string, unknown>[] = [];
  const cells = (r: number, c0: number, rows: unknown[][]) => requests.push({ updateCells: { start: { sheetId: sid, rowIndex: r, columnIndex: c0 }, rows: rows.map(x => ({ values: x.map(V) })), fields: 'userEnteredValue' } });
  const fmt = (r0: number, r1: number, c0: number, c1: number, format: Record<string, unknown>, fields: string) => requests.push({ repeatCell: { range: { sheetId: sid, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 }, cell: { userEnteredFormat: format }, fields: fields.split(',').map(f => `userEnteredFormat.${f}`).join(',') } });
  const full = { sheetId: sid, startRowIndex: 0, endRowIndex: ROWS, startColumnIndex: 0, endColumnIndex: COLSN };
  const cf = (formula: string, format: Record<string, unknown>) => requests.push({ addConditionalFormatRule: { index: 0, rule: { ranges: [{ sheetId: sid, startRowIndex: 10, endRowIndex: ROWS, startColumnIndex: 0, endColumnIndex: 9 }], booleanRule: { condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: formula }] }, format } } } });
  requests.push(...Array.from({ length: sheet.conditionalFormats?.length ?? 0 }, () => ({ deleteConditionalFormatRule: { sheetId: sid, index: 0 } })));
  requests.push({ updateCells: { range: full, fields: 'userEnteredValue,userEnteredFormat,dataValidation' } });
  requests.push({ repeatCell: { range: full, cell: { userEnteredFormat: { textFormat: { fontFamily: 'Arial', fontSize: 10, foregroundColor: INK }, verticalAlignment: 'MIDDLE' } }, fields: 'userEnteredFormat' } });
  cells(0, 0, [['SHRIAH GROUP ERP — Purchase VAT Statement']]);
  cells(1, 0, headerLines.map(f => [f]));
  cells(6, 0, [['Date From', 'Date To', 'Shop', 'Supplier']]);
  cells(7, 0, [controls]);
  cells(9, 0, [['Invoice Date', 'Invoice Number', 'Supplier Short Name', 'Supplier Arabic Name', 'Supplier VAT Number', 'VAT Rate', 'Before VAT', 'VAT Amount', 'After VAT']]);
  cells(10, 0, [[table]]);
  // hidden lookup: seller (U4:X4) and shop directory (U8:AD…)
  cells(3, 20, [[meta?.seller?.['legal_name'] ?? '', meta?.seller?.['legal_name_ar'] ?? '', meta?.seller?.['vat'] ?? '', meta?.seller?.['cr'] ?? '']]);
  if (shops.length) cells(7, 20, shops.slice(0, 190).map(s => ['key', 'name_ar', 'legal_name', 'legal_name_ar', 'vat', 'cr', 'address', 'address_ar', 'name', 'mobile'].map(k => s[k] ?? '')));
  requests.push({ setDataValidation: { range: { sheetId: sid, startRowIndex: 7, endRowIndex: 8, startColumnIndex: 0, endColumnIndex: 2 }, rule: { condition: { type: 'DATE_IS_VALID' }, strict: true } } });
  requests.push({ setDataValidation: { range: { sheetId: sid, startRowIndex: 7, endRowIndex: 8, startColumnIndex: 2, endColumnIndex: 3 }, rule: { condition: { type: 'ONE_OF_LIST', values: shopList.slice(0, 500).map(userEnteredValue => ({ userEnteredValue })) }, showCustomUi: true, strict: true } } });
  requests.push({ setDataValidation: { range: { sheetId: sid, startRowIndex: 7, endRowIndex: 8, startColumnIndex: 3, endColumnIndex: 4 }, rule: { condition: { type: 'ONE_OF_LIST', values: supList.slice(0, 500).map(userEnteredValue => ({ userEnteredValue })) }, showCustomUi: true, strict: true } } });
  fmt(0, 1, 0, 9, { backgroundColor: INK, textFormat: { bold: true, fontSize: 14, foregroundColor: WHITE }, wrapStrategy: 'OVERFLOW_CELL' }, 'backgroundColor,textFormat,wrapStrategy');
  fmt(1, 2, 0, 9, { textFormat: { bold: true, fontSize: 12 }, wrapStrategy: 'OVERFLOW_CELL' }, 'textFormat,wrapStrategy');
  fmt(2, 5, 0, 9, { wrapStrategy: 'OVERFLOW_CELL' }, 'wrapStrategy');
  fmt(6, 7, 0, 4, { textFormat: { bold: true } }, 'textFormat');
  fmt(7, 8, 0, 4, { backgroundColor: INPUT, textFormat: { bold: true } }, 'backgroundColor,textFormat');
  fmt(7, 8, 0, 2, { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' }, horizontalAlignment: 'LEFT' }, 'numberFormat,horizontalAlignment');
  fmt(9, 10, 0, 9, { backgroundColor: INK, textFormat: { bold: true, foregroundColor: WHITE }, wrapStrategy: 'WRAP' }, 'backgroundColor,textFormat,wrapStrategy');
  fmt(10, ROWS, 6, 9, { numberFormat: { type: 'NUMBER', pattern: '#,##0.00' }, horizontalAlignment: 'RIGHT' }, 'numberFormat,horizontalAlignment');
  fmt(10, ROWS, 5, 6, { horizontalAlignment: 'CENTER' }, 'horizontalAlignment');
  cf('=AND($A11<>"",ISEVEN(ROW()))', { backgroundColor: GREY });
  cf('=LEFT($A11,1)="★"', { backgroundColor: GREEN, textFormat: { bold: true } });
  [[0, 105], [1, 150], [2, 190], [3, 200], [4, 150], [5, 80], [6, 120], [7, 120], [8, 120]].forEach(([i, w]) => requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: i, endIndex: i! + 1 }, properties: { pixelSize: w }, fields: 'pixelSize' } }));
  requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 20, endIndex: 32 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } });
  await sheetsCall(user, `${path}:batchUpdate`, { requests });
  const chk = await sheetsCall(user, `${path}/values:batchGet?ranges=${encodeURIComponent(`'${STATEMENT_TITLE}'!A2:A5`)}&ranges=${encodeURIComponent(`'${STATEMENT_TITLE}'!A11:I13`)}&valueRenderOption=UNFORMATTED_VALUE`);
  const bad = JSON.stringify(chk['valueRanges'] ?? []).match(/#(REF!|ERROR!|VALUE!|N\/A|DIV\/0!|NAME\?)/);
  if (bad) throw new SheetsError(`${STATEMENT_TITLE} formulas failed readback (${bad[0]}).`, 502);
}
