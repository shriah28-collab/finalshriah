import { sheetsCall, spreadsheetMetadata, SheetsError } from './google-sheets-sync.server';
import { shopReportDelta } from './google-sheets-shop-delta';
import { groupShopReport, identityOption, shopReportFormula, SHOP_REPORT_HEADERS, SHOP_REPORT_COLS, SHOP_REPORT_TITLE, type ShopReportSnapshot } from './google-sheets-shop-report';

type Layout = { report: number; data: number; lists: number; dataTitle: string; listsTitle: string; fresh: boolean };
type Cell = { userEnteredValue: { stringValue: string } | { numberValue: number } | { formulaValue: string } };
const cell = (value: string | number): Cell => ({ userEnteredValue: typeof value === 'number' ? { numberValue: value } : { stringValue: value } });
const update = (sheetId: number, row: number, col: number, values: (string | number)[][]) => ({ updateCells: { start: { sheetId, rowIndex: row, columnIndex: col }, rows: values.map(v => ({ values: v.map(cell) })), fields: 'userEnteredValue' } });
const range = (sheetId: number, row: number, endRow: number, col = 0, endCol = SHOP_REPORT_COLS) => ({ sheetId, startRowIndex: row, endRowIndex: endRow, startColumnIndex: col, endColumnIndex: endCol });
// Google formatting roles are isolated from the ERP theme and never change workbook-wide settings.
const palette = { ink: { red: 0.08, green: 0.15, blue: 0.18 }, brand: { red: 0.04, green: 0.4, blue: 0.34 }, paper: { red: 1, green: 1, blue: 1 }, muted: { red: 0.91, green: 0.96, blue: 0.94 }, stripe: { red: 0.96, green: 0.98, blue: 0.99 }, border: { red: 0.78, green: 0.83, blue: 0.85 } };

/** Presentation-only A4:L7 panel; existing values, merges and validations stay in place. */
export function shopReportFilterRequests(sheetId: number): Record<string, unknown>[] {
  const requests: Record<string, unknown>[] = [
    { repeatCell: { range: range(sheetId, 3, 6), cell: { userEnteredFormat: { backgroundColor: palette.muted, verticalAlignment: 'MIDDLE', textFormat: { fontFamily: 'Arial', fontSize: 10, foregroundColor: palette.ink }, wrapStrategy: 'WRAP' } }, fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.verticalAlignment,userEnteredFormat.textFormat,userEnteredFormat.wrapStrategy' } },
    update(sheetId, 3, 0, [['REPORT FILTERS']]),
    { repeatCell: { range: range(sheetId, 3, 4), cell: { userEnteredFormat: { textFormat: { bold: true, fontSize: 9, foregroundColor: palette.brand } } }, fields: 'userEnteredFormat.textFormat' } },
    { updateBorders: { range: range(sheetId, 3, 6), top: { style: 'SOLID', color: palette.border }, bottom: { style: 'SOLID', color: palette.border }, left: { style: 'SOLID', color: palette.border }, right: { style: 'SOLID', color: palette.border } } },
  ];
  for (const [row, col, label] of [[4, 0, 'SHOP NAME'], [4, 3, 'CASHIER NAME'], [4, 6, 'DATE PRESET'], [5, 0, 'DATE FROM'], [5, 3, 'DATE TO']] as const) {
    requests.push(update(sheetId, row, col, [[label]]), { repeatCell: { range: range(sheetId, row, row + 1, col, col + 1), cell: { userEnteredFormat: { textFormat: { bold: true, fontSize: 9, foregroundColor: palette.ink }, horizontalAlignment: 'LEFT' } }, fields: 'userEnteredFormat.textFormat,userEnteredFormat.horizontalAlignment' } });
  }
  for (const [row, col] of [[4, 1], [4, 4], [4, 7], [5, 1], [5, 4]] as const) {
    const control = range(sheetId, row, row + 1, col, col + 2);
    const border = { style: 'SOLID', color: palette.border };
    requests.push({ repeatCell: { range: control, cell: { userEnteredFormat: { backgroundColor: palette.paper, horizontalAlignment: 'LEFT', textFormat: { fontFamily: 'Arial', fontSize: 10, bold: false, foregroundColor: palette.ink } } }, fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.horizontalAlignment,userEnteredFormat.textFormat' } }, { updateBorders: { range: control, top: border, bottom: border, left: border, right: border } });
    if (row === 5) requests.push({ repeatCell: { range: control, cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'dd mmm yyyy' } } }, fields: 'userEnteredFormat.numberFormat' } });
  }
  for (const [start, end, height] of [[3, 4, 24], [4, 6, 40], [6, 7, 12]] as const) requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'ROWS', startIndex: start, endIndex: end }, properties: { pixelSize: height }, fields: 'pixelSize' } });
  return requests;
}

async function ensureLayout(userId: string, id: string): Promise<Layout> {
  const meta = await sheetsCall(userId, `/v4/spreadsheets/${id}?fields=sheets(properties,developerMetadata)`);
  type Sheet = { properties: { sheetId: number; title: string }; developerMetadata?: { metadataKey: string; metadataValue: string }[] };
  const sheets = (meta['sheets'] ?? []) as Sheet[];
  const owned = (role: string) => sheets.find(s => s.developerMetadata?.some(m => m.metadataKey === 'shriah_shop_report_v1' && m.metadataValue === `${userId}:${role}`));
  const report = owned('report'), data = owned('data'), lists = owned('lists');
  if (report && data && lists) return { report: report.properties.sheetId, data: data.properties.sheetId, lists: lists.properties.sheetId, dataTitle: data.properties.title, listsTitle: lists.properties.title, fresh: false };
  if (report || data || lists) throw new SheetsError('A Shop report helper worksheet is missing. Restore it from the spreadsheet history before retrying.', 400);
  const ids = new Set(sheets.map(s => s.properties.sheetId));
  const newId = () => { let value = Math.floor(Math.random() * 2000000000); while (ids.has(value)) value = Math.floor(Math.random() * 2000000000); ids.add(value); return value; };
  const original = sheets.find(s => s.properties.title === SHOP_REPORT_TITLE);
  const reportId = original?.properties.sheetId ?? newId(), dataId = newId(), listsId = newId();
  const suffix = crypto.randomUUID().slice(0, 8), dataTitle = `_Shop Daily Data ${suffix}`, listsTitle = `_Shop Daily Lists ${suffix}`;
  const requests: Record<string, unknown>[] = [];
  if (original) requests.push({ duplicateSheet: { sourceSheetId: reportId, newSheetId: newId(), newSheetName: `Shop Daily Report Backup ${suffix}` } });
  else requests.push({ addSheet: { properties: { sheetId: reportId, title: SHOP_REPORT_TITLE, gridProperties: { rowCount: 1000, columnCount: SHOP_REPORT_COLS } } } });
  requests.push({ addSheet: { properties: { sheetId: dataId, title: dataTitle, hidden: true, gridProperties: { rowCount: 1000, columnCount: SHOP_REPORT_COLS + 3 } } } }, { addSheet: { properties: { sheetId: listsId, title: listsTitle, hidden: true, gridProperties: { rowCount: 1000, columnCount: 2 } } } });
  // Structure and ownership markers commit atomically. Unknown responses are safe to re-discover.
  for (const [sheetId, role] of [[reportId, 'report'], [dataId, 'data'], [listsId, 'lists']] as const) requests.push({ createDeveloperMetadata: { developerMetadata: { metadataKey: 'shriah_shop_report_v1', metadataValue: `${userId}:${role}`, visibility: 'DOCUMENT', location: { sheetId } } } });
  await sheetsCall(userId, `/v4/spreadsheets/${id}:batchUpdate`, { requests });
  return { report: reportId, data: dataId, lists: listsId, dataTitle, listsTitle, fresh: true };
}

export async function writeShopDailyReport(userId: string, id: string, snapshot: ShopReportSnapshot) {
  const rows = groupShopReport(snapshot);
  const layout = await ensureLayout(userId, id), meta = await spreadsheetMetadata(userId, id);
  const before = await sheetsCall(userId, `/v4/spreadsheets/${id}/values/'${layout.dataTitle}'!A:Q?valueRenderOption=UNFORMATTED_VALUE`);
  const delta = shopReportDelta((before['values'] ?? []) as (string | number)[][], rows);
  const shopOptions = ['All Shops', ...new Set([...snapshot.shops.map(identityOption), ...rows.map(r => r.shopOption)])];
  const cashierOptions = ['All Cashiers', ...new Set([...snapshot.cashiers.map(identityOption), ...rows.map(r => r.cashierOption)])];
  const requests: Record<string, unknown>[] = [];
  for (const [sheetId, requiredRows, cols] of [[layout.report, rows.length + 12, SHOP_REPORT_COLS], [layout.data, delta.endRow + 1, SHOP_REPORT_COLS + 3], [layout.lists, Math.max(shopOptions.length, cashierOptions.length) + 1, 2]] as const) {
    const props = meta.sheets.find(s => s.properties.sheetId === sheetId)?.properties.gridProperties;
    if (!props) throw new SheetsError('Google did not return report worksheet dimensions.', 502);
    if (requiredRows > props.rowCount) requests.push({ appendDimension: { sheetId, dimension: 'ROWS', length: requiredRows - props.rowCount + 100 } });
    if (cols > props.columnCount) requests.push({ appendDimension: { sheetId, dimension: 'COLUMNS', length: cols - props.columnCount } });
  }
  // Only changed grouped helper rows are written; stable slots survive retries/deletes.
  requests.push({ updateCells: { range: { sheetId: layout.lists }, fields: 'userEnteredValue' } });
  requests.push(update(layout.data, 0, 0, [['group_key', ...SHOP_REPORT_HEADERS, 'shop_option', 'cashier_option']]), ...delta.changes.map(change => update(layout.data, change.row, 0, [change.values])), update(layout.lists, 0, 0, Array.from({ length: Math.max(shopOptions.length, cashierOptions.length) }, (_, i) => [shopOptions[i] ?? '', cashierOptions[i] ?? ''])));
  // A2 is the initialized-layout marker, written in the same atomic data/layout batch.
  const initialized = await sheetsCall(userId, `/v4/spreadsheets/${id}/values/'${SHOP_REPORT_TITLE}'!A2`);
  const fresh = layout.fresh || (initialized['values'] as string[][] | undefined)?.[0]?.[0] !== 'SHOP DAILY TRANSACTION REPORT' || (await sheetsCall(userId, `/v4/spreadsheets/${id}/values/'${SHOP_REPORT_TITLE}'!N8`).then(r => String((r['values'] as string[][] | undefined)?.[0]?.[0] ?? ''), () => '')) !== 'Delivery Amount';
  if (fresh) {
    requests.push({ unmergeCells: { range: { sheetId: layout.report } } }, { updateCells: { range: { sheetId: layout.report }, fields: 'userEnteredValue,userEnteredFormat,dataValidation' } });
    requests.push(update(layout.report, 0, 0, [['SHRIAH GROUP'], ['SHOP DAILY TRANSACTION REPORT']]), update(layout.report, 4, 0, [['Shop Name', 'All Shops', '', 'Cashier Name', 'All Cashiers', '', 'Date Preset', 'Custom Date']]), update(layout.report, 5, 0, [['Date From', '', '', 'Date To', '']]));
    for (const [row, col, end] of [[0, 0, SHOP_REPORT_COLS], [1, 0, SHOP_REPORT_COLS], [2, 0, SHOP_REPORT_COLS], [4, 1, 3], [4, 4, 6], [4, 7, 9], [5, 1, 3], [5, 4, 6]] as const) requests.push({ mergeCells: { range: range(layout.report, row, row + 1, col, end), mergeType: 'MERGE_ALL' } });
    requests.push({ updateSheetProperties: { properties: { sheetId: layout.report, gridProperties: { frozenRowCount: 8, hideGridlines: true } }, fields: 'gridProperties.frozenRowCount,gridProperties.hideGridlines' } });
    requests.push({ repeatCell: { range: { sheetId: layout.report }, cell: { userEnteredFormat: { textFormat: { fontFamily: 'Arial', fontSize: 10, foregroundColor: palette.ink }, verticalAlignment: 'MIDDLE' } }, fields: 'userEnteredFormat' } });
    for (const [start, end, width] of [[0, 2, 190], [2, 3, 120], [3, SHOP_REPORT_COLS, 125]] as const) requests.push({ updateDimensionProperties: { range: { sheetId: layout.report, dimension: 'COLUMNS', startIndex: start, endIndex: end }, properties: { pixelSize: width }, fields: 'pixelSize' } });
    requests.push({ updateDimensionProperties: { range: { sheetId: layout.report, dimension: 'ROWS', startIndex: 0, endIndex: 8 }, properties: { pixelSize: 34 }, fields: 'pixelSize' } });
    requests.push({ repeatCell: { range: range(layout.report, 0, 2), cell: { userEnteredFormat: { backgroundColor: palette.brand, textFormat: { foregroundColor: palette.paper, bold: true, fontSize: 16 } } }, fields: 'userEnteredFormat' } });
    requests.push({ repeatCell: { range: range(layout.report, 7, 8), cell: { userEnteredFormat: { backgroundColor: palette.ink, textFormat: { foregroundColor: palette.paper, bold: true }, wrapStrategy: 'WRAP' } }, fields: 'userEnteredFormat' } });
    for (const col of [1, 4]) requests.push({ setDataValidation: { range: range(layout.report, 5, 6, col, col + 1), rule: { condition: { type: 'DATE_IS_VALID' }, strict: true, showCustomUi: true } } });
  }
  // Conditional formatting follows spill/filter movement and covers future rows.
  const formatting = await sheetsCall(userId, `/v4/spreadsheets/${id}?fields=sheets(properties.sheetId,conditionalFormats,basicFilter)`);
  type Rule = { booleanRule?: { condition?: { values?: { userEnteredValue?: string }[] } } };
  const reportSheet = ((formatting['sheets'] ?? []) as { properties: { sheetId: number }; conditionalFormats?: Rule[]; basicFilter?: Record<string, unknown> }[]).find(s => s.properties.sheetId === layout.report);
  const reportRules = reportSheet?.conditionalFormats ?? [];
  const managed = ['=$A9="Grand Total"', '=AND($A9<>"",$A9<>"Grand Total",ISEVEN(ROW()))'];
  for (let i = reportRules.length - 1; i >= 0; i--) if (managed.includes(reportRules[i]?.booleanRule?.condition?.values?.[0]?.userEnteredValue ?? '')) requests.push({ deleteConditionalFormatRule: { sheetId: layout.report, index: i } });
  for (const [formula, format] of [[managed[1], { backgroundColor: palette.stripe }], [managed[0], { backgroundColor: palette.muted, textFormat: { bold: true } }]] as const) requests.push({ addConditionalFormatRule: { index: 0, rule: { ranges: [{ sheetId: layout.report, startRowIndex: 8, endColumnIndex: SHOP_REPORT_COLS }], booleanRule: { condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: formula }] }, format } } } });
  const border = { style: 'SOLID', color: palette.border };
  requests.push({ updateBorders: { range: { sheetId: layout.report, startRowIndex: 8, endColumnIndex: SHOP_REPORT_COLS }, top: border, bottom: border, left: border, right: border, innerHorizontal: border, innerVertical: border } });
  // The report subtitle/timestamp, headers, formulas and validation may refresh; selections may not.
  requests.push(update(layout.report, 2, 0, [[`All Shop daily transactions · SAR · Last synchronized: ${new Date().toISOString()}`]]), update(layout.report, 7, 0, [SHOP_REPORT_HEADERS]));
  for (const [col, listCol, count] of [[1, 'A', shopOptions.length], [4, 'B', cashierOptions.length]] as const) requests.push({ setDataValidation: { range: range(layout.report, 4, 5, col, col + 1), rule: { condition: { type: 'ONE_OF_RANGE', values: [{ userEnteredValue: `='${layout.listsTitle}'!$${listCol}$1:$${listCol}$${count}` }] }, strict: true, showCustomUi: true } } });
  requests.push({ setDataValidation: { range: range(layout.report, 4, 5, 7, 8), rule: { condition: { type: 'ONE_OF_LIST', values: ['Today', 'Yesterday', 'This Month', 'Last Month', 'Custom Date'].map(userEnteredValue => ({ userEnteredValue })) }, strict: true, showCustomUi: true } } });
  requests.push({ repeatCell: { range: { sheetId: layout.report, startRowIndex: 8, startColumnIndex: 3, endColumnIndex: SHOP_REPORT_COLS }, cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0.00;[Red]-#,##0.00' }, horizontalAlignment: 'RIGHT' } }, fields: 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment' } });
  requests.push({ repeatCell: { range: { sheetId: layout.report, startRowIndex: 8, startColumnIndex: 2, endColumnIndex: 3 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' } } }, fields: 'userEnteredFormat.numberFormat' } });
  requests.push(...shopReportFilterRequests(layout.report));
  // Native header filter buttons on the data header row (row 8); existing filter choices are kept on refresh.
  requests.push({ setBasicFilter: { filter: { ...(reportSheet?.basicFilter ?? {}), range: { sheetId: layout.report, startRowIndex: 7, startColumnIndex: 0, endColumnIndex: SHOP_REPORT_COLS } } } });
  requests.push({ updateCells: { start: { sheetId: layout.report, rowIndex: 8, columnIndex: 0 }, rows: [{ values: [{ userEnteredValue: { formulaValue: shopReportFormula(layout.dataTitle, delta.endRow) } }] }], fields: 'userEnteredValue' } });
  await sheetsCall(userId, `/v4/spreadsheets/${id}:batchUpdate`, { requests });
  const read = await sheetsCall(userId, `/v4/spreadsheets/${id}/values/'${layout.dataTitle}'!A1:Q${delta.endRow}?valueRenderOption=UNFORMATTED_VALUE`);
  const actual = (read['values'] ?? []) as (string | number)[][];
  const active = actual.slice(1).filter(r => r[0]);
  const byKey = new Map(active.map(r => [String(r[0]), r]));
  if (active.length !== rows.length || byKey.size !== rows.length || rows.some(r => r.values.some((value, col) => String(value) !== String(byKey.get(r.key)?.[col + 1])))) throw new SheetsError('Shop report Google readback did not match the ERP snapshot. Retry is required.', 502);
  const visible = await sheetsCall(userId, `/v4/spreadsheets/${id}/values/'${SHOP_REPORT_TITLE}'!A9:N${rows.length + 10}`);
  const output = (visible['values'] ?? []) as (string | number)[][];
  if (!output.some(r => r[0] === 'Grand Total') || output.some(r => String(r[0]).startsWith('#'))) throw new SheetsError('Shop report filter formula did not calculate successfully in Google Sheets.', 502);
  return { groups: rows.length, changedGroups: delta.changes.length, sheetId: layout.report, verified: true };
}