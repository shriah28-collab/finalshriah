import { sheetsCall, SheetsError } from './google-sheets-sync.server';
import { colLetter, expectedTotals, extraRows, type ExtraRow, type ExtraSpec } from './google-sheets-extra-reports';

const theme = { ink: { red: .08, green: .16, blue: .22 }, paper: { red: 1, green: 1, blue: 1 }, stripe: { red: .95, green: .97, blue: .98 }, total: { red: .84, green: .94, blue: .88 }, border: { red: .75, green: .8, blue: .83 } };
const cell = (v: string | number) => ({ userEnteredValue: typeof v === 'number' ? { numberValue: v } : { stringValue: v } });
const update = (sheetId: number, rowIndex: number, columnIndex: number, rows: (string | number)[][]) => ({ updateCells: { start: { sheetId, rowIndex, columnIndex }, rows: rows.map(r => ({ values: r.map(cell) })), fields: 'userEnteredValue' } });
type Values = { values?: (string | number)[][] };
type Sheet = { properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } }; developerMetadata?: { metadataKey: string; metadataValue: string }[]; basicFilter?: Record<string, unknown>; conditionalFormats?: unknown[]; slicers?: { slicerId: number; spec?: { columnIndex?: number; title?: string; dataRange?: { startRowIndex?: number; endRowIndex?: number; startColumnIndex?: number; endColumnIndex?: number } } }[] };
const HEADER_ROW = 6; // zero-based; data starts on sheet row 8

/**
 * Writes one owned report worksheet from a full ERP snapshot. Only the worksheet marked with this user's
 * developer metadata is written; a same-named sheet that is not owned is never overwritten.
 */
export async function writeExtraReport(user: string, id: string, spec: ExtraSpec, raw: ExtraRow[], ptMeta?: import('./google-sheets-purchase-tax-report.server').PtMeta) {
  const rows = extraRows(spec, raw), shown = rows.length, n = spec.headers.length, idCol = n + 1; // one blank spacer column, then hidden ERP ids
  const first = HEADER_ROW + 1, lastData = HEADER_ROW + shown, totalRow = HEADER_ROW + 1 + Math.max(shown, 1); // zero-based; one spare row when empty so SUBTOTAL never references itself
  const path = `/v4/spreadsheets/${id}`, q = `'${spec.sheetTitle}'`, needed = totalRow + 12, cols = idCol + 13; // 12 spare columns to the right of the hidden id column are the user's own area
  const meta = await sheetsCall(user, `${path}?fields=sheets(properties,developerMetadata,basicFilter,conditionalFormats,slicers)`);
  const sheets = (meta['sheets'] ?? []) as Sheet[];
  let sheet = sheets.find(s => s.developerMetadata?.some(m => m.metadataKey === spec.metadataKey && m.metadataValue === user));
  const existed = !!sheet;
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
  // The user's own columns (right of the hidden id column) are never cleared: their cells follow each record by ERP id.
  const userStart = idCol + 1, userCols = Math.max(grid.columnCount - userStart, 0);
  const keep = existed && userCols > 0 ? await readUserArea(user, path, q, first, idCol, userStart, grid.columnCount, grid.rowCount) : null;
  const userEnd = keep?.usedCols.length ? Math.max(...keep.usedCols) + 1 : n; // exclusive end column of the filtered block (includes the user's own columns)
  const requests: Record<string, unknown>[] = [];
  if (needed > grid.rowCount) requests.push({ appendDimension: { sheetId: sid, dimension: 'ROWS', length: needed - grid.rowCount + 100 } });
  if (cols > grid.columnCount) requests.push({ appendDimension: { sheetId: sid, dimension: 'COLUMNS', length: cols - grid.columnCount } });
  // Clear the whole previous snapshot (values only) then rewrite it atomically in this one batch.
  requests.push({ updateCells: { range: { sheetId: sid, startRowIndex: 0, endRowIndex: Math.max(grid.rowCount, needed), startColumnIndex: 0, endColumnIndex: userStart }, fields: 'userEnteredValue' } });
  if (userCols > 0) requests.push({ updateCells: { range: { sheetId: sid, startRowIndex: first, endRowIndex: Math.max(grid.rowCount, needed), startColumnIndex: userStart, endColumnIndex: Math.max(grid.columnCount, cols) }, fields: 'userEnteredValue' } });
  requests.push(update(sid, 0, 0, [['SHRIAH GROUP ERP']]), update(sid, 1, 0, [[spec.title]]), update(sid, 2, 0, [[`SAR · Last synchronized: ${new Date().toISOString()} · ${shown} record${shown === 1 ? '' : 's'}`]]), update(sid, HEADER_ROW, 0, [spec.headers]));
  if (shown) {
    requests.push({ updateCells: { start: { sheetId: sid, rowIndex: first, columnIndex: 0 }, rows: rows.map(r => ({ values: r.values.map(cell) })), fields: 'userEnteredValue' } });
    requests.push({ updateCells: { start: { sheetId: sid, rowIndex: first, columnIndex: idCol }, rows: rows.map(r => ({ values: [cell(r.id)] })), fields: 'userEnteredValue' } });
  }
  requests.push(update(sid, HEADER_ROW, idCol, [['erp_record_id']]), update(sid, totalRow, 0, [['Grand Total']]));
  const sumEnd = totalRow; // sheet row number of the last range row (row above the total)
  for (const c of spec.totals) requests.push({ updateCells: { start: { sheetId: sid, rowIndex: totalRow, columnIndex: c }, rows: [{ values: [{ userEnteredValue: { formulaValue: `=SUBTOTAL(109,${colLetter(c)}8:${colLetter(c)}${sumEnd})` } }] }], fields: 'userEnteredValue' } });
  if (keep) for (const req of remapUserArea(keep, rows.map(r => r.id), sid, first, userStart, totalRow)) requests.push(req);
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
  // A report that gained columns may still have an old hidden id column inside the visible block: show 0..n first, then hide spacer + id.
  requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 0, endIndex: n }, properties: { hiddenByUser: false }, fields: 'hiddenByUser' } });
  requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: n, endIndex: idCol + 1 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } });
  for (const [i, base] of spec.widths.entries()) { const pixelSize = Math.max(base, spec.headers[i]!.length * 9 + 44); requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize }, fields: 'pixelSize' } }); }
  requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'ROWS', startIndex: 0, endIndex: needed }, properties: { pixelSize: 32 }, fields: 'pixelSize' } });
  for (let i = (sheet.conditionalFormats?.length ?? 0) - 1; i >= 0; i--) requests.push({ deleteConditionalFormatRule: { sheetId: sid, index: i } });
  requests.push({ addConditionalFormatRule: { index: 0, rule: { ranges: [range(first, Math.max(lastData + 1, first))], booleanRule: { condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: '=ISEVEN(ROW())' }] }, format: { backgroundColor: theme.stripe } } } } });
  // A fresh basic filter (no criteria) over the header + data keeps native filtering and removes stale criteria.
  requests.push({ setBasicFilter: { filter: { range: range(HEADER_ROW, Math.max(lastData + 1, first + 1), 0, userEnd) } } });
  // Slicer filter buttons above the table (selections are kept; only the data range is refreshed).
  const widths = spec.widths.map((base, i) => Math.max(base, spec.headers[i]!.length * 9 + 44));
  const dataRange = { sheetId: sid, startRowIndex: HEADER_ROW, endRowIndex: totalRow, startColumnIndex: 0, endColumnIndex: userEnd };
  const existing = sheet.slicers ?? [];
  // A slicer is reusable only if it still points at the same column with the same title (the report layout may have changed).
  const reusable = (x: { spec?: { columnIndex?: number; title?: string } }) => spec.slicers.includes(x.spec?.columnIndex ?? -1) && x.spec?.title === spec.headers[x.spec?.columnIndex ?? -1];
  for (const old of existing) if (!reusable(old)) requests.push({ deleteEmbeddedObject: { objectId: old.slicerId } });
  const positions = spec.slicers.map((col, k) => {
    let x = k * 212 + 6, anchor = 0; while (anchor < widths.length - 1 && x >= widths[anchor]!) { x -= widths[anchor]!; anchor++; }
    return { col, position: { overlayPosition: { anchorCell: { sheetId: sid, rowIndex: 3, columnIndex: anchor }, offsetXPixels: x, offsetYPixels: 8, widthPixels: 204, heightPixels: 80 } } };
  });
  // Kept slicers must always share one identical data range (Google rejects partial overlaps). When the range changed, park every
  // kept slicer on its own disjoint spare row at the bottom of the grid first, then move them all onto the new range one by one.
  const kept = positions.map(p => ({ ...p, have: existing.find(x => reusable(x) && x.spec?.columnIndex === p.col) })).filter(p => p.have);
  const same = kept.every(p => { const r = p.have!.spec?.dataRange; return r?.startRowIndex === dataRange.startRowIndex && r?.endRowIndex === dataRange.endRowIndex && (r?.startColumnIndex ?? 0) === 0 && r?.endColumnIndex === dataRange.endColumnIndex; });
  if (!same) kept.forEach((p, i) => requests.push({ updateSlicerSpec: { slicerId: p.have!.slicerId, spec: { dataRange: { sheetId: sid, startRowIndex: Math.max(grid.rowCount, needed) - 2 - i, endRowIndex: Math.max(grid.rowCount, needed) - 1 - i, startColumnIndex: 0, endColumnIndex: userEnd } }, fields: 'dataRange' } }));
  for (const p of kept) {
    if (!same) requests.push({ updateSlicerSpec: { slicerId: p.have!.slicerId, spec: { dataRange }, fields: 'dataRange' } });
    requests.push({ updateEmbeddedObjectPosition: { objectId: p.have!.slicerId, newPosition: p.position, fields: 'anchorCell,offsetXPixels,offsetYPixels,widthPixels,heightPixels' } });
  }
  for (const { col, position } of positions) {
    if (existing.some(x => reusable(x) && x.spec?.columnIndex === col)) continue;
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
  if (spec.key === 'purchase_tax') {
    await writePurchaseTaxSummary(user, id, spec, rows.map(r => r.values));
    // The report builder is an add-on: a problem there is logged, it never fails the register sync.
    try { await (await import('./google-sheets-purchase-tax-report.server')).writePurchaseTaxReport(user, id, spec, rows.map(r => r.values), ptMeta ?? null); } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('Purchase Tax Report sheet failed', msg);
      // Leave a visible note on the owned report sheet so a problem is never silent.
      try { await sheetsCall(user, `/v4/spreadsheets/${id}/values:batchUpdate`, { valueInputOption: 'RAW', data: [{ range: "'Purchase Tax Report'!A1", values: [[`Report builder sync problem: ${msg.slice(0, 500)}`]] }] }); } catch { /* sheet may not exist yet */ }
    }
    try { await (await import('./google-sheets-purchase-tax-statement.server')).writePurchaseTaxStatement(user, id, spec, rows.map(r => r.values), ptMeta ?? null); } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('Purchase VAT Statement sheet failed', msg);
      try { await sheetsCall(user, `/v4/spreadsheets/${id}/values:batchUpdate`, { valueInputOption: 'RAW', data: [{ range: "'Purchase VAT Statement'!A6", values: [[`Statement sync problem: ${msg.slice(0, 400)}`]] }] }); } catch { /* sheet may not exist yet */ }
    }
  }
  return { verified: true, report: spec.key, records: shown, sheetId: sid };
}

type KeptArea = { ids: string[]; rows: (string | number | boolean | undefined)[][]; total: (string | number | boolean | undefined)[] | null; oldTotalRow: number; usedCols: number[] };

/** Reads the user's own area (columns right of the hidden id column), keyed by the ERP id on each row. */
async function readUserArea(user: string, path: string, q: string, first: number, idCol: number, userStart: number, colCount: number, rowCount: number): Promise<KeptArea> {
  const idL = colLetter(idCol), aL = 'A', uL = colLetter(userStart), uEnd = colLetter(colCount - 1);
  const res = await sheetsCall(user, `${path}/values:batchGet?ranges=${q}!${aL}${first + 1}:${aL}${rowCount}&ranges=${q}!${idL}${first + 1}:${idL}${rowCount}&ranges=${q}!${uL}1:${uEnd}${rowCount}&valueRenderOption=FORMULA`);
  const vr = (res['valueRanges'] ?? []) as { values?: (string | number | boolean)[][] }[];
  const colA = (vr[0]?.values ?? []).map(r => String(r[0] ?? '')), idsRaw = (vr[1]?.values ?? []).map(r => String(r[0] ?? '')), user2d = vr[2]?.values ?? [];
  const totalIdx = colA.findIndex(v => v === 'Grand Total');
  const dataCount = totalIdx >= 0 ? totalIdx : idsRaw.filter(Boolean).length;
  const usedCols = new Set<number>();
  user2d.forEach(r => r.forEach((v, j) => { if (v !== '' && v != null) usedCols.add(userStart + j); }));
  const at = (rowIdx: number) => user2d[first + rowIdx] ?? [];
  return { ids: idsRaw.slice(0, dataCount), rows: Array.from({ length: dataCount }, (_, i) => at(i)), total: totalIdx >= 0 ? at(totalIdx) : null, oldTotalRow: totalIdx >= 0 ? first + totalIdx : -1, usedCols: [...usedCols] };
}

const rowRef = (formula: string, from: number, to: number) => formula.replace(/(\$?[A-Z]{1,3}\$?)(\d+)(?![\d(])/g, (m, c: string, r: string) => Number(r) === from ? `${c}${to}` : m);
const userCell = (v: string | number | boolean | undefined, fromRow: number, toRow: number) => {
  if (v === undefined || v === '') return {};
  if (typeof v === 'string' && v.startsWith('=')) return { userEnteredValue: { formulaValue: rowRef(v, fromRow, toRow) } };
  if (typeof v === 'number') return { userEnteredValue: { numberValue: v } };
  if (typeof v === 'boolean') return { userEnteredValue: { boolValue: v } };
  return { userEnteredValue: { stringValue: String(v) } };
};

/** Rewrites the user's own cells so each follows its ERP record to the record's new row (formulas keep pointing at their own row). */
function remapUserArea(keep: KeptArea, newIds: string[], sid: number, first: number, userStart: number, totalRow: number): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [], byId = new Map(keep.ids.map((id, i) => [id, i]));
  const width = Math.max(0, ...keep.rows.map(r => r.length), keep.total?.length ?? 0);
  if (!width) return out;
  const rows = newIds.map((id, k) => { const old = byId.get(id); return { values: Array.from({ length: width }, (_, j) => old === undefined ? {} : userCell(keep.rows[old]?.[j], first + old + 1, first + k + 1)) }; });
  if (rows.length) out.push({ updateCells: { start: { sheetId: sid, rowIndex: first, columnIndex: userStart }, rows, fields: 'userEnteredValue' } });
  if (keep.total) {
    // Totals formulas such as SUM(X8:X13) must keep spanning exactly the data rows after the table grows or shrinks.
    const oldLast = keep.oldTotalRow, newLast = totalRow;
    out.push({ updateCells: { start: { sheetId: sid, rowIndex: totalRow, columnIndex: userStart }, rows: [{ values: Array.from({ length: width }, (_, j) => userCell(keep.total![j], oldLast, newLast)) }], fields: 'userEnteredValue' } });
  }
  return out;
}

const SUMMARY_TITLE = 'Purchase Tax Summary', SUMMARY_KEY = 'shriah_extra_purchase_tax_summary_v1';

/** Live formula summary (VAT return style) with its own dropdown filters (row 4). Only formulas/validation are written. */
async function writePurchaseTaxSummary(user: string, id: string, spec: ExtraSpec, regRows: (string | number)[][]) {
  const path = `/v4/spreadsheets/${id}`;
  const meta = await sheetsCall(user, `${path}?fields=sheets(properties,developerMetadata)`);
  const sheets = (meta['sheets'] ?? []) as Sheet[];
  let sheet = sheets.find(s => s.developerMetadata?.some(m => m.metadataKey === SUMMARY_KEY && m.metadataValue === user));
  const H = (name: string) => spec.headers.indexOf(name);
  const uniq = (name: string) => [...new Set(regRows.map(r => String(r[H(name)] ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const filters = [
    { label: 'Shop', all: 'All Shops', col: 'Shop' }, { label: 'Supplier', all: 'All Suppliers', col: 'Supplier' },
    { label: 'Status', all: 'All Status', col: 'Status' }, { label: 'Payment Type', all: 'All Payment Types', col: 'Payment Type' },
  ].map(f => ({ ...f, options: [f.all, ...uniq(f.col)] }));
  // The user's last filter choices (row 4) survive every sync as long as the value still exists.
  let kept: unknown[] = [];
  if (sheet) { try { const cur = await sheetsCall(user, `${path}/values/${encodeURIComponent(`'${SUMMARY_TITLE}'!A4:F4`)}?valueRenderOption=UNFORMATTED_VALUE`); kept = ((cur['values'] ?? [[]]) as unknown[][])[0] ?? []; } catch { /* defaults */ } }
  if (!sheet) {
    if (sheets.some(s => s.properties.title === SUMMARY_TITLE)) throw new SheetsError(`An unowned "${SUMMARY_TITLE}" worksheet exists; no existing data was overwritten.`, 400);
    const ids = new Set(sheets.map(s => s.properties.sheetId));
    let sid = Math.floor(Math.random() * 2000000000); while (ids.has(sid)) sid = Math.floor(Math.random() * 2000000000);
    await sheetsCall(user, `${path}:batchUpdate`, { requests: [{ addSheet: { properties: { sheetId: sid, title: SUMMARY_TITLE, gridProperties: { rowCount: 400, columnCount: 64, hideGridlines: true } } } }, { createDeveloperMetadata: { developerMetadata: { metadataKey: SUMMARY_KEY, metadataValue: user, visibility: 'DOCUMENT', location: { sheetId: sid } } } }] });
    sheet = { properties: { sheetId: sid, title: SUMMARY_TITLE, gridProperties: { rowCount: 400, columnCount: 64 } } };
  }
  if (sheet.properties.title !== SUMMARY_TITLE) throw new SheetsError(`Restore the owned worksheet name "${SUMMARY_TITLE}" before retrying.`, 400);
  const sid = sheet.properties.sheetId, src = `'${spec.sheetTitle}'`, last = colLetter(spec.headers.length - 1);
  const col = (name: string) => colLetter(H(name));
  const rng = (name: string) => `${src}!${col(name)}8:${col(name)}`;
  const pick = filters.map((f, i) => { const v = kept[i]; return typeof v === 'string' && f.options.includes(v) ? v : f.all; });
  const dateKept = (i: number) => (typeof kept[i] === 'number' ? (kept[i] as number) : '');
  // Row filter (array of 1/0) built from the dropdowns: A4 shop, B4 supplier, C4 status, D4 payment type, E4/F4 dates.
  const flt = `(${rng('Status')}<>"")*((($A$4="All Shops")+(${rng('Shop')}=$A$4))>0)*((($B$4="All Suppliers")+(${rng('Supplier')}=$B$4))>0)*((($C$4="All Status")+(${rng('Status')}=$C$4))>0)*((($D$4="All Payment Types")+(${rng('Payment Type')}=$D$4))>0)*(${rng('Entry Date')}>=N($E$4))*((($F$4="")+(${rng('Entry Date')}<=N($F$4)))>0)`;
  const sum = (name: string, extra = '') => `=IFERROR(ARRAYFORMULA(SUMPRODUCT(${flt}${extra},${rng(name)})),0)`;
  const fd = `FILTER(${src}!A8:${last},${flt}=1)`;
  const c = (name: string) => `Col${H(name) + 1}`;
  const grp = (key: string, label: string) => ({ label, formula: `=IFERROR(QUERY(${fd},"select ${c(key)}, count(${c('Status')}), sum(${c('Before Tax')}), sum(${c('VAT')}), sum(${c('After Tax')}), sum(${c('Outstanding Due')}) where ${c('Status')} is not null group by ${c(key)} order by sum(${c('After Tax')}) desc label count(${c('Status')}) '', sum(${c('Before Tax')}) '', sum(${c('VAT')}) '', sum(${c('After Tax')}) '', sum(${c('Outstanding Due')}) ''",0),"")` });
  const sections = [grp('Supplier', 'By Supplier'), grp('Shop', 'By Shop'), grp('Status', 'By Status'), grp('Payment Type', 'By Payment Type'), grp('VAT Rate', 'By VAT Rate'), grp('Classification', 'By Classification')];
  const monthly = `=IFERROR(LET(d,${fd},QUERY({ARRAYFORMULA(TEXT(INDEX(d,0,${H('Entry Date') + 1}),"yyyy-mm")),INDEX(d,0,${H('Status') + 1}),INDEX(d,0,${H('Before Tax') + 1}),INDEX(d,0,${H('VAT') + 1}),INDEX(d,0,${H('After Tax') + 1}),INDEX(d,0,${H('Outstanding Due') + 1})},"select Col1, count(Col2), sum(Col3), sum(Col4), sum(Col5), sum(Col6) group by Col1 order by Col1 desc label count(Col2) '', sum(Col3) '', sum(Col4) '', sum(Col5) '', sum(Col6) ''",0)),"")`;
  const f = (v: string | number) => (typeof v === 'number' ? { userEnteredValue: { numberValue: v } } : v.startsWith('=') ? { userEnteredValue: { formulaValue: v } } : { userEnteredValue: { stringValue: v } });
  const put = (r: number, c0: number, vals: (string | number)[]) => ({ updateCells: { start: { sheetId: sid, rowIndex: r, columnIndex: c0 }, rows: [{ values: vals.map(f) }], fields: 'userEnteredValue' } });
  const money = '"SAR "#,##0.00;[Red]-"SAR "#,##0.00';
  const FR = 2; // filter label row (zero-based); controls on FR+1; KPI header FR+2; KPI values FR+3; section title FR+5; headers FR+6; data FR+7
  const requests: Record<string, unknown>[] = [
    ...(sheet.properties.gridProperties.columnCount < 64 ? [{ appendDimension: { sheetId: sid, dimension: 'COLUMNS', length: 64 - sheet.properties.gridProperties.columnCount } }] : []),
    ...(sheet.properties.gridProperties.rowCount < 400 ? [{ appendDimension: { sheetId: sid, dimension: 'ROWS', length: 400 - sheet.properties.gridProperties.rowCount } }] : []),
    { updateCells: { range: { sheetId: sid, startRowIndex: 0, endRowIndex: 400, startColumnIndex: 0, endColumnIndex: 60 }, fields: 'userEnteredValue,userEnteredFormat' } },
    { repeatCell: { range: { sheetId: sid, startRowIndex: 0, endRowIndex: 400, startColumnIndex: 0, endColumnIndex: 60 }, cell: { userEnteredFormat: { textFormat: { fontFamily: 'Arial', fontSize: 11, foregroundColor: theme.ink }, verticalAlignment: 'MIDDLE' } }, fields: 'userEnteredFormat' } },
    put(0, 0, ['SHRIAH GROUP ERP']), put(1, 0, ['Purchase Tax / VAT Summary (live formulas from the Purchase Tax VAT register)']),
    put(FR, 0, ['Shop', 'Supplier', 'Status', 'Payment Type', 'Date From', 'Date To', '', 'Choose from the dropdowns below; every table on this sheet follows them. Dates: type 2026-11-01.']),
    put(FR + 1, 0, [...pick, ...[dateKept(4), dateKept(5)]]),
    put(FR + 2, 0, ['Total Before Tax', 'Total VAT (Input)', 'Total After Tax', 'Total Paid', 'Total Outstanding', 'Recoverable VAT', 'Non-recoverable VAT', 'Records']),
    put(FR + 3, 0, [sum('Before Tax'), sum('VAT'), sum('After Tax'), sum('Paid'), sum('Outstanding Due'), sum('VAT', `*(${rng('VAT Recoverable')}="Yes")`), sum('VAT', `*(${rng('VAT Recoverable')}="No")`), `=IFERROR(ARRAYFORMULA(SUM(${flt})),0)`]),
    put(FR + 5, 0, ['By Month']), put(FR + 6, 0, ['Month', 'Invoices', 'Before Tax', 'VAT', 'After Tax', 'Outstanding Due']), put(FR + 7, 0, [monthly]),
  ];
  filters.forEach((fl, i) => requests.push({ setDataValidation: { range: { sheetId: sid, startRowIndex: FR + 1, endRowIndex: FR + 2, startColumnIndex: i, endColumnIndex: i + 1 }, rule: { condition: { type: 'ONE_OF_LIST', values: fl.options.slice(0, 500).map(v => ({ userEnteredValue: v })) }, showCustomUi: true, strict: true } } }));
  requests.push({ setDataValidation: { range: { sheetId: sid, startRowIndex: FR + 1, endRowIndex: FR + 2, startColumnIndex: 4, endColumnIndex: 6 }, rule: { condition: { type: 'DATE_IS_VALID' }, strict: true } } });
  requests.push({ repeatCell: { range: { sheetId: sid, startRowIndex: FR + 1, endRowIndex: FR + 2, startColumnIndex: 4, endColumnIndex: 6 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' }, horizontalAlignment: 'LEFT' } }, fields: 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment' } });
  sections.forEach((sec, i) => {
    const c0 = 8 + i * 7;
    requests.push(put(FR + 5, c0, [sec.label]), put(FR + 6, c0, [sec.label.replace('By ', ''), 'Invoices', 'Before Tax', 'VAT', 'After Tax', 'Outstanding Due']), put(FR + 7, c0, [sec.formula]));
  });
  const hdr = (r: number, c0: number, c1: number) => ({ repeatCell: { range: { sheetId: sid, startRowIndex: r, endRowIndex: r + 1, startColumnIndex: c0, endColumnIndex: c1 }, cell: { userEnteredFormat: { backgroundColor: theme.ink, textFormat: { bold: true, foregroundColor: theme.paper } } }, fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold,userEnteredFormat.textFormat.foregroundColor' } });
  requests.push(hdr(0, 0, 14), hdr(1, 0, 14), hdr(FR + 2, 0, 8), hdr(FR + 6, 0, 6));
  requests.push({ repeatCell: { range: { sheetId: sid, startRowIndex: FR, endRowIndex: FR + 1, startColumnIndex: 0, endColumnIndex: 6 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });
  requests.push({ repeatCell: { range: { sheetId: sid, startRowIndex: FR + 1, endRowIndex: FR + 2, startColumnIndex: 0, endColumnIndex: 6 }, cell: { userEnteredFormat: { backgroundColor: { red: 1, green: 0.95, blue: 0.7 }, textFormat: { bold: true } } }, fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold' } });
  sections.forEach((_, i) => requests.push(hdr(FR + 6, 8 + i * 7, 14 + i * 7)));
  requests.push({ repeatCell: { range: { sheetId: sid, startRowIndex: FR + 3, endRowIndex: FR + 4, startColumnIndex: 0, endColumnIndex: 7 }, cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: money }, textFormat: { bold: true }, backgroundColor: theme.total } }, fields: 'userEnteredFormat.numberFormat,userEnteredFormat.textFormat.bold,userEnteredFormat.backgroundColor' } });
  requests.push({ repeatCell: { range: { sheetId: sid, startRowIndex: FR + 7, endRowIndex: 400, startColumnIndex: 2, endColumnIndex: 6 }, cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: money } } }, fields: 'userEnteredFormat.numberFormat' } });
  sections.forEach((_, i) => requests.push({ repeatCell: { range: { sheetId: sid, startRowIndex: FR + 7, endRowIndex: 400, startColumnIndex: 10 + i * 7, endColumnIndex: 14 + i * 7 }, cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: money } } }, fields: 'userEnteredFormat.numberFormat' } }));
  for (let k = 0; k < 56; k++) requests.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: k, endIndex: k + 1 }, properties: { pixelSize: k >= 8 && (k - 8) % 7 === 0 ? 190 : k < 8 ? 170 : 130 }, fields: 'pixelSize' } });
  await sheetsCall(user, `${path}:batchUpdate`, { requests });
  const chk = await sheetsCall(user, `${path}/values/${encodeURIComponent(`'${SUMMARY_TITLE}'!A${FR + 4}:H${FR + 4}`)}?valueRenderOption=UNFORMATTED_VALUE`);
  const row = ((chk['values'] ?? [[]]) as unknown[][])[0] ?? [];
  if (row.some(v => typeof v === 'string' && /^#(REF!|ERROR!|VALUE!|N\/A|DIV\/0!|NAME\?)/.test(v))) throw new SheetsError(`${SUMMARY_TITLE} formulas failed readback.`, 502);
}
