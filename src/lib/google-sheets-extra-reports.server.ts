import { sheetsCall, SheetsError } from './google-sheets-sync.server';
import { colLetter, expectedTotals, extraRows, type ExtraRow, type ExtraSpec } from './google-sheets-extra-reports';

const theme = { ink: { red: .08, green: .16, blue: .22 }, paper: { red: 1, green: 1, blue: 1 }, stripe: { red: .95, green: .97, blue: .98 }, total: { red: .84, green: .94, blue: .88 }, border: { red: .75, green: .8, blue: .83 } };
const cell = (v: string | number) => ({ userEnteredValue: typeof v === 'number' ? { numberValue: v } : { stringValue: v } });
const update = (sheetId: number, rowIndex: number, columnIndex: number, rows: (string | number)[][]) => ({ updateCells: { start: { sheetId, rowIndex, columnIndex }, rows: rows.map(r => ({ values: r.map(cell) })), fields: 'userEnteredValue' } });
type Values = { values?: (string | number)[][] };
type Sheet = { properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } }; developerMetadata?: { metadataKey: string; metadataValue: string }[]; basicFilter?: Record<string, unknown>; conditionalFormats?: unknown[]; slicers?: { slicerId: number; spec?: { columnIndex?: number } }[] };
const HEADER_ROW = 6; // zero-based; data starts on sheet row 8

/**
 * Writes one owned report worksheet from a full ERP snapshot. Only the worksheet marked with this user's
 * developer metadata is written; a same-named sheet that is not owned is never overwritten.
 */
export async function writeExtraReport(user: string, id: string, spec: ExtraSpec, raw: ExtraRow[]) {
  const rows = extraRows(spec, raw), shown = rows.length, n = spec.headers.length, idCol = n + 1; // one blank spacer column, then hidden ERP ids
  const first = HEADER_ROW + 1, lastData = HEADER_ROW + shown, totalRow = HEADER_ROW + 1 + Math.max(shown, 1); // zero-based; one spare row when empty so SUBTOTAL never references itself
  const path = `/v4/spreadsheets/${id}`, q = `'${spec.sheetTitle}'`, needed = totalRow + 12, cols = idCol + 1;
  const meta = await sheetsCall(user, `${path}?fields=sheets(properties,developerMetadata,basicFilter,conditionalFormats,slicers)`);
  const sheets = (meta['sheets'] ?? []) as Sheet[];
  let sheet = sheets.find(s => s.developerMetadata?.some(m => m.metadataKey === spec.metadataKey && m.metadataValue === user));
  if (!sheet) {
    if (sheets.some(s => s.properties.title === spec.sheetTitle)) throw new SheetsError(`An unowned "${spec.sheetTitle}" worksheet exists; no existing data was overwritten.`, 400);
    const ids = new Set(sheets.map(s => s.properties.sheetId));
    let sid = Math.floor(Math.random() * 2000000000); while (ids.has(sid)) sid = Math.floor(Math.random() * 2000000000);
    await sheetsCall(user, `${path}:batchUpdate`, { requests: [{ addSheet: { properties: { sheetId: sid, title: spec.sheetTitle, gridProperties: { rowCount: Math.max(500, needed + 50), columnCount: Math.max(cols, 20) } } } }, { createDeveloperMetadata: { developerMetadata: { metadataKey: spec.metadataKey, metadataValue: user, visibility: 'DOCUMENT', location: { sheetId: sid } } } }] });
    sheet = { properties: { sheetId: sid, title: spec.sheetTitle, gridProperties: { rowCount: Math.max(500, needed + 50), columnCount: Math.max(cols, 20) } } };
  }
  if (sheet.properties.title !== spec.sheetTitle) throw new SheetsError(`Restore the owned worksheet name "${spec.sheetTitle}" before retrying.`, 400);
  const sid = sheet.properties.sheetId, grid = sheet.properties.gridProperties;
  const range = (r0: number, r1: number, c0 = 0, c1 = n) => ({ sheetId: sid, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 });
  const requests: Record<string, unknown>[] = [];
  if (needed > grid.rowCount) requests.push({ appendDimension: { sheetId: sid, dimension: 'ROWS', length: needed - grid.rowCount + 100 } });
  if (cols > grid.columnCount) requests.push({ appendDimension: { sheetId: sid, dimension: 'COLUMNS', length: cols - grid.columnCount } });
  // Clear the whole previous snapshot (values only) then rewrite it atomically in this one batch.
  requests.push({ updateCells: { range: { sheetId: sid, startRowIndex: 0, endRowIndex: Math.max(grid.rowCount, needed), startColumnIndex: 0, endColumnIndex: Math.max(grid.columnCount, cols) }, fields: 'userEnteredValue' } });
  requests.push(update(sid, 0, 0, [['SHRIAH GROUP ERP']]), update(sid, 1, 0, [[spec.title]]), update(sid, 2, 0, [[`SAR · Last synchronized: ${new Date().toISOString()} · ${shown} record${shown === 1 ? '' : 's'}`]]), update(sid, HEADER_ROW, 0, [spec.headers]));
  if (shown) {
    requests.push({ updateCells: { start: { sheetId: sid, rowIndex: first, columnIndex: 0 }, rows: rows.map(r => ({ values: r.values.map(cell) })), fields: 'userEnteredValue' } });
    requests.push({ updateCells: { start: { sheetId: sid, rowIndex: first, columnIndex: idCol }, rows: rows.map(r => ({ values: [cell(r.id)] })), fields: 'userEnteredValue' } });
  }
  requests.push(update(sid, HEADER_ROW, idCol, [['erp_record_id']]), update(sid, totalRow, 0, [['Grand Total']]));
  const sumEnd = totalRow; // sheet row number of the last range row (row above the total)
  for (const c of spec.totals) requests.push({ updateCells: { start: { sheetId: sid, rowIndex: totalRow, columnIndex: c }, rows: [{ values: [{ userEnteredValue: { formulaValue: `=SUBTOTAL(109,${colLetter(c)}8:${colLetter(c)}${sumEnd})` } }] }], fields: 'userEnteredValue' } });
  // Formatting (presentation only)
  requests.push({ repeatCell: { range: range(0, needed), cell: { userEnteredFormat: { backgroundColor: theme.paper, textFormat: { fontFamily: 'Arial', fontSize: 11, foregroundColor: theme.ink }, verticalAlignment: 'MIDDLE', wrapStrategy: 'CLIP' } }, fields: 'userEnteredFormat' } });
  // Title block text must flow across the empty cells to its right instead of being clipped by column A.
  requests.push({ repeatCell: { range: range(0, 3, 0, Math.max(n, 12)), cell: { userEnteredFormat: { wrapStrategy: 'OVERFLOW_CELL' } }, fields: 'userEnteredFormat.wrapStrategy' } });
  for (const [a, b] of [[0, 2], [HEADER_ROW, HEADER_ROW + 1]]) requests.push({ repeatCell: { range: range(a, b), cell: { userEnteredFormat: { backgroundColor: theme.ink, textFormat: { bold: true, foregroundColor: theme.paper } } }, fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold,userEnteredFormat.textFormat.foregroundColor' } });
  requests.push({ repeatCell: { range: range(totalRow, totalRow + 1), cell: { userEnteredFormat: { backgroundColor: theme.total, textFormat: { bold: true } } }, fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold' } });
  for (const c of spec.money) requests.push({ repeatCell: { range: range(first, totalRow + 1, c, c + 1), cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '"SAR "#,##0.00;[Red]-"SAR "#,##0.00' }, horizontalAlignment: 'RIGHT' } }, fields: 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment' } });
  for (const c of spec.counts ?? []) requests.push({ repeatCell: { range: range(first, totalRow + 1, c, c + 1), cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0;[Red]-#,##0' }, horizontalAlignment: 'RIGHT' } }, fields: 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment' } });
  for (const c of spec.dates ?? []) requests.push({ repeatCell: { range: range(first, totalRow, c, c + 1), cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' }, horizontalAlignment: 'LEFT' } }, fields: 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment' } });
  const border = { style: 'SOLID', color: theme.border };
  requests.push({ updateBorders: { range: range(HEADER_ROW, totalRow + 1), top: border, bottom: border, left: border, right: border, innerHorizontal: border, innerVertical: border } });
  requests.push({ updateSheetProperties: { properties: { sheetId: sid, gridProperties: { frozenRowCount: HEADER_ROW + 1, hideGridlines: true } }, fields: 'gridProperties.frozenRowCount,gridProperties.hideGridlines' } });
  requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: n, endIndex: idCol + 1 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } });
  for (const [i, base] of spec.widths.entries()) { const pixelSize = Math.max(base, spec.headers[i]!.length * 9 + 44); requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize }, fields: 'pixelSize' } }); }
  requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'ROWS', startIndex: 0, endIndex: needed }, properties: { pixelSize: 32 }, fields: 'pixelSize' } });
  for (let i = (sheet.conditionalFormats?.length ?? 0) - 1; i >= 0; i--) requests.push({ deleteConditionalFormatRule: { sheetId: sid, index: i } });
  requests.push({ addConditionalFormatRule: { index: 0, rule: { ranges: [range(first, Math.max(lastData + 1, first))], booleanRule: { condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: '=ISEVEN(ROW())' }] }, format: { backgroundColor: theme.stripe } } } } });
  // A fresh basic filter (no criteria) over the header + data keeps native filtering and removes stale criteria.
  requests.push({ setBasicFilter: { filter: { range: range(HEADER_ROW, Math.max(lastData + 1, first + 1)) } } });
  // Slicer filter buttons above the table (selections are kept; only the data range is refreshed).
  const widths = spec.widths.map((base, i) => Math.max(base, spec.headers[i]!.length * 9 + 44));
  const dataRange = { sheetId: sid, startRowIndex: HEADER_ROW, endRowIndex: totalRow, startColumnIndex: 0, endColumnIndex: n };
  const existing = sheet.slicers ?? [];
  for (const old of existing) if (!spec.slicers.includes(old.spec?.columnIndex ?? -1)) requests.push({ deleteEmbeddedObject: { objectId: old.slicerId } });
  for (const [k, col] of spec.slicers.entries()) {
    const have = existing.find(x => x.spec?.columnIndex === col);
    let x = k * 212 + 6, anchor = 0; while (anchor < widths.length - 1 && x >= widths[anchor]!) { x -= widths[anchor]!; anchor++; }
    const position = { overlayPosition: { anchorCell: { sheetId: sid, rowIndex: 3, columnIndex: anchor }, offsetXPixels: x, offsetYPixels: 8, widthPixels: 204, heightPixels: 80 } };
    if (have) { requests.push({ updateSlicerSpec: { slicerId: have.slicerId, spec: { dataRange }, fields: 'dataRange' } }, { updateEmbeddedObjectPosition: { objectId: have.slicerId, newPosition: position, fields: 'anchorCell,offsetXPixels,offsetYPixels,widthPixels,heightPixels' } }); continue; }
    requests.push({ addSlicer: { slicer: { spec: { dataRange, columnIndex: col, title: spec.headers[col], applyToPivotTables: false }, position } } });
  }
  await sheetsCall(user, `${path}:batchUpdate`, { requests });

  // Readback gate: ids, order and values must equal the ERP snapshot; totals must equal the ERP sums; no formula errors.
  const lastCol = colLetter(n - 1), idLetter = colLetter(idCol);
  const read = await sheetsCall(user, `${path}/values:batchGet?ranges=${q}!A${first + 1}:${lastCol}${totalRow + 1}&ranges=${q}!${idLetter}${first + 1}:${idLetter}${Math.max(lastData, first) + 1}&valueRenderOption=UNFORMATTED_VALUE`);
  const out = (read['valueRanges'] ?? []) as Values[], visible = out[0]?.values ?? [], ids = (out[1]?.values ?? []).map(r => String(r[0] ?? ''));
  if (visible.some(r => r.some(v => typeof v === 'string' && /^#(REF!|ERROR!|VALUE!|N\/A|DIV\/0!)/.test(v)))) throw new SheetsError(`${spec.title} worksheet formulas failed readback.`, 502);
  for (const [i, r] of rows.entries()) {
    const got = visible[i] ?? [];
    if (ids[i] !== r.id) throw new SheetsError(`${spec.title} Google readback order/IDs differ from the ERP snapshot.`, 502);
    for (const [c, v] of r.values.entries()) {
      const g = got[c] ?? '';
      const numeric = spec.money.includes(c) || (spec.counts ?? []).includes(c) || ((spec.dates ?? []).includes(c) && v !== '');
      const same = numeric ? Math.abs(Number(g || 0) - Number(v)) < 0.005 : String(g) === String(v);
      if (!same) throw new SheetsError(`${spec.title} Google readback differs from the ERP snapshot (row ${i + 1}, ${spec.headers[c]}).`, 502);
    }
  }
  if (shown && ids.filter(Boolean).length !== shown) throw new SheetsError(`${spec.title} Google readback row count differs from the ERP snapshot.`, 502);
  const totalValues = visible[totalRow - first] ?? [];
  // SUBTOTAL ignores rows hidden by the user's header filters / slicers, so compare against the visible rows only.
  const gridMeta = await sheetsCall(user, `${path}?ranges=${q}!A${first + 1}:A${totalRow + 1}&includeGridData=true&fields=sheets(data(startRow,rowMetadata.hiddenByFilter))`);
  const blocks = (gridMeta['sheets'] as { data?: { startRow?: number; rowMetadata?: { hiddenByFilter?: boolean }[] }[] }[] | undefined)?.[0]?.data ?? [];
  const hidden = new Set<number>();
  for (const block of blocks) for (const [i, row] of (block.rowMetadata ?? []).entries()) if (row.hiddenByFilter) hidden.add((block.startRow ?? first) + i);
  expectedTotals(spec, rows.filter((_, i) => !hidden.has(first + i))).forEach((exp, i) => {
    if (Math.abs(Number(totalValues[spec.totals[i]!] ?? 0) - exp) > 0.01) throw new SheetsError(`${spec.title} Grand Total does not match the ERP records.`, 502);
  });
  return { verified: true, report: spec.key, records: shown, sheetId: sid };
}
