import { sheetsCall, SheetsError } from './google-sheets-sync.server';
import { INVENTORY_TITLE, INVENTORY_HEADERS, inventoryDelta, inventoryRows, inventorySearchFormula, type InventoryProduct } from './google-sheets-stock-inventory';

const theme = { ink: { red: .08, green: .16, blue: .22 }, paper: { red: 1, green: 1, blue: 1 }, stripe: { red: .95, green: .97, blue: .98 }, total: { red: .84, green: .94, blue: .88 }, border: { red: .75, green: .8, blue: .83 } };
const cell = (v: string | number) => ({ userEnteredValue: typeof v === 'number' ? { numberValue: v } : { stringValue: v } });
const update = (sheetId: number, rowIndex: number, columnIndex: number, rows: (string | number)[][]) => ({ updateCells: { start: { sheetId, rowIndex, columnIndex }, rows: rows.map(r => ({ values: r.map(cell) })), fields: 'userEnteredValue' } });
type Values = { values?: (string | number)[][] };
type Sheet = { properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } }; developerMetadata?: { metadataKey: string; metadataValue: string }[]; basicFilter?: Record<string, unknown>; conditionalFormats?: unknown[] };

/** Only the independently owned inventory sheet is writable; sibling worksheets are read-only here. */
export async function writeStockInventory(user: string, id: string, products: InventoryProduct[]) {
  const rows = inventoryRows(products), path = `/v4/spreadsheets/${id}`, q = `'${INVENTORY_TITLE}'`;
  const meta = await sheetsCall(user, `${path}?fields=sheets(properties,developerMetadata,basicFilter,conditionalFormats)`);
  const sheets = (meta['sheets'] ?? []) as Sheet[];
  let sheet = sheets.find(s => s.developerMetadata?.some(m => m.metadataKey === 'shriah_stock_inventory_v1' && m.metadataValue === user));
  if (!sheet) {
    if (sheets.some(s => s.properties.title === INVENTORY_TITLE)) throw new SheetsError('An unowned Wholesale Stock Inventory worksheet exists; no existing data was overwritten.', 400);
    const ids = new Set(sheets.map(s => s.properties.sheetId));
    let sid = Math.floor(Math.random() * 2000000000); while (ids.has(sid)) sid = Math.floor(Math.random() * 2000000000);
    await sheetsCall(user, `${path}:batchUpdate`, { requests: [{ addSheet: { properties: { sheetId: sid, title: INVENTORY_TITLE, gridProperties: { rowCount: Math.max(500, rows.length + 50), columnCount: 18 } } } }, { createDeveloperMetadata: { developerMetadata: { metadataKey: 'shriah_stock_inventory_v1', metadataValue: user, visibility: 'DOCUMENT', location: { sheetId: sid } } } }] });
    sheet = { properties: { sheetId: sid, title: INVENTORY_TITLE, gridProperties: { rowCount: Math.max(500, rows.length + 50), columnCount: 18 } } };
  }
  if (sheet.properties.title !== INVENTORY_TITLE) throw new SheetsError('Restore the owned inventory worksheet name before retrying.', 400);
  const sid = sheet.properties.sheetId;
  const existing = await sheetsCall(user, `${path}/values/${q}!G7:L?valueRenderOption=UNFORMATTED_VALUE`);
  const delta = inventoryDelta((existing['values'] ?? []) as (string | number)[][], products);
  const last = Math.max(8, delta.lastRow + 7), shown = Math.max(1, rows.length), totalRow = shown + 7, needed = Math.max(last + 5, totalRow + 5);
  const range = (start: number, end: number, from = 0, to = 5) => ({ sheetId: sid, startRowIndex: start, endRowIndex: end, startColumnIndex: from, endColumnIndex: to });
  const formula = (rowIndex: number, columnIndex: number, value: string) => ({ updateCells: { start: { sheetId: sid, rowIndex, columnIndex }, rows: [{ values: [{ userEnteredValue: { formulaValue: value } }] }], fields: 'userEnteredValue' } });
  const requests: Record<string, unknown>[] = [];
  if (needed > sheet.properties.gridProperties.rowCount) requests.push({ appendDimension: { sheetId: sid, dimension: 'ROWS', length: needed - sheet.properties.gridProperties.rowCount + 100 } });
  if (sheet.properties.gridProperties.columnCount < 18) requests.push({ appendDimension: { sheetId: sid, dimension: 'COLUMNS', length: 18 - sheet.properties.gridProperties.columnCount } });
  requests.push(update(sid, 0, 0, [['SHRIAH GROUP ERP']]), update(sid, 1, 0, [[INVENTORY_TITLE]]), update(sid, 2, 0, [[`SAR · Last synchronized: ${new Date().toISOString()}`]]), update(sid, 3, 0, [['Product Search']]), update(sid, 6, 0, [INVENTORY_HEADERS]), update(sid, 6, 6, [['erp_product_id', ...INVENTORY_HEADERS]]), ...delta.changes.map(d => update(sid, d.row + 6, 6, [d.values])));
  // Search cell B4 is never reset. Stable IDs remain hidden within this same worksheet.
  requests.push({ updateCells: { range: { sheetId: sid, startRowIndex: 7, startColumnIndex: 13, endColumnIndex: 18 }, fields: 'userEnteredValue' } }, formula(7, 13, inventorySearchFormula(last)), { updateCells: { range: { sheetId: sid, startRowIndex: 7, startColumnIndex: 0, endColumnIndex: 5 }, fields: 'userEnteredValue' } });
  requests.push({ updateCells: { start: { sheetId: sid, rowIndex: 7, columnIndex: 0 }, rows: Array.from({ length: shown }, (_, i) => ({ values: Array.from({ length: 5 }, (_, c) => ({ userEnteredValue: { formulaValue: `=IFERROR(INDEX($N$8:$R$${Math.max(last, totalRow)},${i + 1},${c + 1}),"")` } })) })), fields: 'userEnteredValue' } }, update(sid, totalRow, 0, [['Grand Total']]), formula(totalRow, 3, `=SUBTOTAL(109,D8:D${totalRow})`), formula(totalRow, 4, `=SUBTOTAL(109,E8:E${totalRow})`));
  requests.push({ repeatCell: { range: { sheetId: sid, startColumnIndex: 0, endColumnIndex: 5 }, cell: { userEnteredFormat: { backgroundColor: theme.paper, textFormat: { fontFamily: 'Arial', fontSize: 11, foregroundColor: theme.ink }, verticalAlignment: 'MIDDLE', wrapStrategy: 'WRAP' } }, fields: 'userEnteredFormat' } });
  for (const [a, b] of [[0, 2], [6, 7]]) requests.push({ repeatCell: { range: range(a, b), cell: { userEnteredFormat: { backgroundColor: theme.ink, textFormat: { bold: true, foregroundColor: theme.paper } } }, fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold,userEnteredFormat.textFormat.foregroundColor' } });
  requests.push({ repeatCell: { range: range(totalRow, totalRow + 1), cell: { userEnteredFormat: { backgroundColor: theme.total, textFormat: { bold: true } } }, fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold' } }, { repeatCell: { range: range(3, 4, 1, 5), cell: { userEnteredFormat: { backgroundColor: theme.stripe } }, fields: 'userEnteredFormat.backgroundColor' } });
  for (const [a, b] of [[1, 3], [4, 5]]) requests.push({ repeatCell: { range: range(7, totalRow + 1, a, b), cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '"SAR "#,##0.00;[Red]-"SAR "#,##0.00' }, horizontalAlignment: 'RIGHT' } }, fields: 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment' } });
  requests.push({ repeatCell: { range: range(7, totalRow + 1, 3, 4), cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0.##;[Red]-#,##0.##' }, horizontalAlignment: 'RIGHT' } }, fields: 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment' } });
  const border = { style: 'SOLID', color: theme.border };
  requests.push({ updateBorders: { range: range(6, totalRow + 1), top: border, bottom: border, left: border, right: border, innerHorizontal: border, innerVertical: border } }, { updateSheetProperties: { properties: { sheetId: sid, gridProperties: { frozenRowCount: 7, hideGridlines: true } }, fields: 'gridProperties.frozenRowCount,gridProperties.hideGridlines' } }, { updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 5, endIndex: 18 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } });
  for (const [index, pixelSize] of [390, 165, 165, 130, 190].entries()) requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: index, endIndex: index + 1 }, properties: { pixelSize }, fields: 'pixelSize' } });
  requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'ROWS', startIndex: 0, endIndex: needed }, properties: { pixelSize: 36 }, fields: 'pixelSize' } });
  for (let i = (sheet.conditionalFormats?.length ?? 0) - 1; i >= 0; i--) requests.push({ deleteConditionalFormatRule: { sheetId: sid, index: i } });
  requests.push({ addConditionalFormatRule: { index: 0, rule: { ranges: [range(7, totalRow)], booleanRule: { condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: '=AND($A8<>"",ISEVEN(ROW()))' }] }, format: { backgroundColor: theme.stripe } } } } }, { setBasicFilter: { filter: { ...sheet.basicFilter, range: range(6, totalRow) } } });
  await sheetsCall(user, `${path}:batchUpdate`, { requests });
  const read = await sheetsCall(user, `${path}/values:batchGet?ranges=${q}!G7:L${last}&ranges=${q}!N8:R${last}&ranges=${q}!A8:E${totalRow + 1}&valueRenderOption=UNFORMATTED_VALUE`);
  const out = (read['valueRanges'] ?? []) as Values[], active = (out[0]?.values ?? []).slice(1).filter(r => r[0]), byId = new Map(active.map(r => [String(r[0]), r]));
  if (active.length !== rows.length || byId.size !== rows.length || rows.some(r => r.values.some((v, c) => String(v) !== String(byId.get(r.key)?.[c + 1])))) throw new SheetsError('Inventory Google readback differs from the ERP product snapshot.', 502);
  const visible = out[2]?.values ?? [];
  if (visible.some(r => r.some(v => typeof v === 'string' && /^#(REF!|ERROR!|VALUE!|N\/A|DIV\/0!)/.test(v)))) throw new SheetsError('Inventory worksheet formulas failed readback.', 502);
  const filtered = (out[1]?.values ?? []).filter(r => r[0]);
  for (let i = 0; i < filtered.length; i++) if (filtered[i]?.some((v, c) => String(v ?? '') !== String(visible[i]?.[c] ?? ''))) throw new SheetsError('Visible inventory differs from the ERP-backed search results.', 502);
  // SUBTOTAL respects both search and native filters; inspect native hidden rows before validating totals.
  const grid = await sheetsCall(user, `${path}?ranges=${q}!A8:E${totalRow + 1}&includeGridData=true&fields=sheets(data(startRow,rowMetadata.hiddenByFilter))`);
  const blocks = (grid['sheets'] as { data?: { startRow?: number; rowMetadata?: { hiddenByFilter?: boolean }[] }[] }[] | undefined)?.[0]?.data ?? [];
  const hidden = new Set<number>();
  for (const block of blocks) for (const [i, row] of (block.rowMetadata ?? []).entries()) if (row.hiddenByFilter) hidden.add((block.startRow ?? 7) + i);
  for (const col of [3, 4]) {
    const expected = visible.slice(0, shown).reduce((sum, row, i) => sum + (hidden.has(i + 7) ? 0 : Number(row[col] ?? 0)), 0);
    if (Math.abs(Number(visible[shown]?.[col] ?? 0) - expected) > 0.000001) throw new SheetsError('Inventory Grand Total does not match the visible ERP stock quantities or values.', 502);
  }
  return { verified: true, products: rows.length, changedProducts: delta.changes.length, sheetId: sid, stockQty: products.reduce((n, p) => n + Number(p.stock), 0), stockValue: products.reduce((n, p) => n + Number(p.stock_value), 0) };
}