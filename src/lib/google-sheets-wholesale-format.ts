/** Google worksheet presentation tokens; never used for ERP accounting or synchronization decisions. */
export const WHOLESALE_REPORT_COLORS = {
  navy: { red: 0.09, green: 0.17, blue: 0.28 },
  ink: { red: 0.16, green: 0.20, blue: 0.27 },
  paper: { red: 1, green: 1, blue: 1 },
  secondary: { red: 0.43, green: 0.48, blue: 0.54 },
  panel: { red: 0.95, green: 0.96, blue: 0.98 },
  stripe: { red: 0.975, green: 0.98, blue: 0.985 },
  border: { red: 0.84, green: 0.87, blue: 0.90 },
  received: { red: 0.92, green: 0.97, blue: 0.94 },
  outstanding: { red: 0.99, green: 0.94, blue: 0.94 },
  credit: { red: 0.13, green: 0.43, blue: 0.30 },
  debit: { red: 0.64, green: 0.23, blue: 0.28 },
};
export type WholesaleConditionalRule = {
  ranges?: Record<string, unknown>[];
  booleanRule?: { condition: { type: string; values?: { userEnteredValue: string }[] }; format: Record<string, unknown> };
  [key: string]: unknown;
};

/** Formatting only: no values, formulas, merges, validations, filters, record visibility or worksheet identities. */
export function wholesaleLedgerFormatting(sheetId: number, rowCount: number, rules: WholesaleConditionalRule[] = []): Record<string, unknown>[] {
  const c = WHOLESALE_REPORT_COLORS;
  const range = (startRowIndex: number, endRowIndex: number, startColumnIndex = 0, endColumnIndex = 8) => ({ sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex });
  const repeat = (r: Record<string, number>, format: Record<string, unknown>, fields = 'userEnteredFormat') => ({ repeatCell: { range: r, cell: { userEnteredFormat: format }, fields } });
  const money = { type: 'NUMBER', pattern: '"SAR "#,##0.00;-"SAR "#,##0.00' };
  const border = { style: 'SOLID', color: c.border };
  const requests: Record<string, unknown>[] = [
    repeat(range(0, rowCount), { backgroundColor: c.paper, textFormat: { fontFamily: 'Arial', fontSize: 10, bold: false, foregroundColor: c.ink }, verticalAlignment: 'MIDDLE', horizontalAlignment: 'LEFT', wrapStrategy: 'WRAP' }, 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat,userEnteredFormat.verticalAlignment,userEnteredFormat.horizontalAlignment,userEnteredFormat.wrapStrategy'),
    repeat(range(0, 2), { backgroundColor: c.navy, textFormat: { fontFamily: 'Arial', fontSize: 12, bold: true, foregroundColor: c.paper } }, 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'),
    repeat(range(1, 2), { textFormat: { fontSize: 20, bold: true, foregroundColor: c.paper } }, 'userEnteredFormat.textFormat'),
    repeat(range(2, 3), { textFormat: { fontSize: 9, foregroundColor: c.secondary } }, 'userEnteredFormat.textFormat'),
    repeat(range(3, 6), { backgroundColor: c.panel, textFormat: { fontSize: 9, bold: true, foregroundColor: c.secondary } }, 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'),
    repeat(range(4, 6, 1, 4), { backgroundColor: c.paper, textFormat: { fontSize: 10, bold: false, foregroundColor: c.ink } }, 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'),
    repeat(range(4, 6, 7, 8), { backgroundColor: c.paper, textFormat: { fontSize: 10, bold: false, foregroundColor: c.ink } }, 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'),
    repeat(range(7, 9), { backgroundColor: c.panel, textFormat: { fontSize: 10, bold: true, foregroundColor: c.ink } }, 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'),
    repeat(range(7, 9, 3, 6), { backgroundColor: c.received }, 'userEnteredFormat.backgroundColor'),
    repeat(range(7, 9, 6, 8), { backgroundColor: c.outstanding }, 'userEnteredFormat.backgroundColor'),
    repeat(range(8, 9), { numberFormat: money, horizontalAlignment: 'RIGHT', textFormat: { fontSize: 18, bold: true, foregroundColor: c.navy } }, 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment,userEnteredFormat.textFormat'),
    repeat(range(8, 9, 3, 6), { textFormat: { fontSize: 18, bold: true, foregroundColor: c.credit } }, 'userEnteredFormat.textFormat'),
    repeat(range(8, 9, 6, 8), { textFormat: { fontSize: 18, bold: true, foregroundColor: c.debit } }, 'userEnteredFormat.textFormat'),
    repeat(range(9, 12), { backgroundColor: c.panel, textFormat: { fontSize: 9, foregroundColor: c.secondary } }, 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'),
    repeat(range(10, 11), { numberFormat: money, horizontalAlignment: 'RIGHT', textFormat: { fontSize: 14, bold: true, foregroundColor: c.navy } }, 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment,userEnteredFormat.textFormat'),
    repeat(range(10, 11, 3, 8), { textFormat: { fontSize: 14, bold: true, foregroundColor: c.credit } }, 'userEnteredFormat.textFormat'),
    repeat(range(11, 12, 7, 8), { numberFormat: money, horizontalAlignment: 'RIGHT', textFormat: { fontSize: 12, bold: true, foregroundColor: c.debit } }, 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment,userEnteredFormat.textFormat'),
    repeat(range(12, 14), { textFormat: { fontSize: 9, foregroundColor: c.secondary } }, 'userEnteredFormat.textFormat'),
    repeat(range(14, 15), { backgroundColor: c.panel, textFormat: { fontSize: 10, bold: true, foregroundColor: c.navy } }, 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'),
    repeat(range(14, 15, 5, 7), { numberFormat: money, horizontalAlignment: 'RIGHT' }, 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment'),
    repeat(range(15, 17), { backgroundColor: c.navy, textFormat: { fontSize: 10, bold: true, foregroundColor: c.paper } }, 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'),
    repeat(range(17, rowCount, 1, 2), { numberFormat: { type: 'DATE', pattern: 'dd mmm yyyy' }, horizontalAlignment: 'CENTER' }, 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment'),
    repeat(range(17, rowCount, 3, 4), { horizontalAlignment: 'CENTER', textFormat: { fontFamily: 'Arial', fontSize: 9, foregroundColor: c.secondary } }, 'userEnteredFormat.horizontalAlignment,userEnteredFormat.textFormat'),
    repeat(range(17, rowCount, 5, 8), { numberFormat: money, horizontalAlignment: 'RIGHT' }, 'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment'),
    repeat(range(17, rowCount, 5, 6), { textFormat: { foregroundColor: c.debit } }, 'userEnteredFormat.textFormat.foregroundColor'),
    repeat(range(17, rowCount, 6, 7), { textFormat: { foregroundColor: c.credit } }, 'userEnteredFormat.textFormat.foregroundColor'),
    repeat(range(17, rowCount, 7, 8), { textFormat: { bold: true, foregroundColor: c.ink } }, 'userEnteredFormat.textFormat'),
  ];
  for (const [index, pixelSize] of [200, 124, 174, 188, 330, 160, 160, 180].entries()) requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: index, endIndex: index + 1 }, properties: { pixelSize }, fields: 'pixelSize' } });
  for (const [startIndex, endIndex, pixelSize] of [[0, 1, 28], [1, 2, 44], [2, 3, 24], [3, 4, 28], [4, 6, 40], [6, 7, 12], [7, 8, 30], [8, 9, 48], [9, 10, 34], [10, 11, 42], [11, 12, 34], [12, 14, 28], [14, 15, 36], [15, 16, 30], [16, 17, 56], [17, rowCount, 56]]) requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'ROWS', startIndex, endIndex }, properties: { pixelSize }, fields: 'pixelSize' } });
  for (const [r, end, col, last] of [[3, 6, 0, 8], [7, 9, 0, 3], [7, 9, 3, 6], [7, 9, 6, 8], [9, 11, 0, 3], [9, 11, 3, 5], [9, 11, 5, 8], [14, 15, 0, 8], [16, rowCount, 0, 8]]) requests.push({ updateBorders: { range: range(r, end, col, last), top: border, bottom: border, left: border, right: border, innerHorizontal: border, innerVertical: border } });
  rules.forEach((rule, index) => {
    const boolean = rule.booleanRule;
    if (!boolean) return;
    const condition = boolean.condition.values?.[0]?.userEnteredValue ?? '';
    const format = condition === '=$F18>0' ? { backgroundColor: c.outstanding }
      : condition === '=$G18<0' ? { backgroundColor: c.received }
      : condition === '=$C18="Opening Balance"' ? { backgroundColor: c.panel, textFormat: { bold: true } }
      : condition === '=AND($A18<>"",ISEVEN(ROW()))' ? { backgroundColor: c.stripe } : null;
    if (format) requests.push({ updateConditionalFormatRule: { sheetId, index, rule: { ...rule, booleanRule: { ...boolean, format } } } });
  });
  return requests;
}
