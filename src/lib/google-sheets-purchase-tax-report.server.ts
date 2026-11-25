import { sheetsCall, SheetsError } from './google-sheets-sync.server';
import { colLetter, type ExtraSpec } from './google-sheets-extra-reports';

/**
 * "Purchase Tax Report" worksheet: the in-sheet equivalent of the ERP "Customize Tax Ledger PDF" builder.
 * Every option (language, columns + order, grouping, sorting, sections, subtotals, shop information, filters)
 * is a cell in this sheet and the report is made of live formulas over the "Purchase Tax VAT" register, so
 * changing an option re-draws the report at once. The user's choices are read back and kept on every sync.
 */
export const REPORT_TITLE = 'Purchase Tax Report', REPORT_KEY = 'shriah_extra_purchase_tax_report_v1';
type Sheet = { properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } }; developerMetadata?: { metadataKey: string; metadataValue: string }[]; conditionalFormats?: unknown[] };
export type PtMeta = { shops?: Record<string, string>[]; seller?: Record<string, string> } | null;

const INK = { red: .08, green: .16, blue: .22 }, WHITE = { red: 1, green: 1, blue: 1 }, GREEN = { red: .84, green: .94, blue: .88 }, BLUE = { red: .88, green: .93, blue: .98 }, INPUT = { red: 1, green: .95, blue: .7 }, GREY = { red: .45, green: .5, blue: .55 };
const LANGS = ['English', 'Arabic', 'English + Arabic'];
const GROUPS = ['None', 'Supplier', 'Date', 'Shop', 'VAT Treatment', 'Purchaser'];
const SORTS = ['Newest first', 'Oldest first', 'Supplier A-Z', 'Supplier Z-A', 'Gross (high-low)', 'VAT (high-low)'];
// [id, English, Arabic] — same 26 columns and order as the ERP builder
const COLS: [string, string, string][] = [['date', 'Date', 'التاريخ'], ['invoiceDate', 'Invoice Date', 'تاريخ الفاتورة'], ['invoice', 'Invoice No', 'رقم الفاتورة'], ['reference', 'Reference', 'المرجع'], ['verification', 'Verification', 'التحقق'], ['supplier', 'Supplier', 'المورد'], ['legal', 'Supplier Legal Name', 'الاسم القانوني للمورد'], ['arabic', 'Supplier Arabic Legal Name', 'الاسم العربي للمورد'], ['vatNumber', 'Supplier VAT No', 'الرقم الضريبي للمورد'], ['cr', 'Supplier CR No', 'السجل التجاري للمورد'], ['net', 'Before Tax', 'قبل الضريبة'], ['rate', 'VAT Rate', 'نسبة الضريبة'], ['vat', 'VAT', 'الضريبة'], ['gross', 'After Tax', 'بعد الضريبة'], ['treatment', 'VAT Treatment', 'المعاملة الضريبية'], ['classification', 'Classification', 'التصنيف'], ['recoverability', 'Recoverability', 'قابلية الاسترداد'], ['eligible', 'Recoverable VAT', 'الضريبة القابلة للاسترداد'], ['nonRecoverable', 'Non-recoverable VAT', 'الضريبة غير القابلة للاسترداد'], ['cash', 'Cash Paid', 'المدفوع نقداً'], ['bank', 'Bank Paid', 'المدفوع بنكياً'], ['due', 'Outstanding Due', 'المستحق'], ['payment', 'Payment Status', 'حالة الدفع'], ['shop', 'Shop', 'المحل'], ['purchaser', 'Purchaser', 'المشتري'], ['notes', 'Notes', 'ملاحظات']];
const DEFAULT_SHOWN = ['date', 'invoice', 'supplier', 'vatNumber', 'net', 'rate', 'vat', 'gross'];
const SECTIONS: [string, string][] = [['Business Information', 'بيانات المنشأة'], ['Report Period & Applied Filters', 'الفترة والفلاتر المطبقة'], ['Financial Summary', 'الملخص المالي'], ['Detailed Transaction Table', 'جدول المعاملات التفصيلي'], ['Supplier-wise Summary', 'ملخص الموردين'], ['VAT Treatment Summary', 'ملخص المعاملة الضريبية'], ['Input VAT Reconciliation', 'تسوية ضريبة المدخلات'], ['Payment Summary', 'ملخص المدفوعات'], ['Grand Total', 'الإجمالي العام'], ['Report Footer', 'تذييل التقرير']];
const SHOP_FIELDS: [string, string, string][] = [['Shop Name', 'اسم المحل', 'AP'], ['Shop English Legal Name', 'الاسم القانوني الإنجليزي للمحل', 'AR'], ['Shop Arabic Legal Name', 'الاسم القانوني العربي للمحل', 'AS'], ['Shop VAT Number', 'الرقم الضريبي للمحل', 'AT'], ['Shop CR Number', 'رقم السجل التجاري للمحل', 'AU'], ['Shop Address', 'عنوان المحل', 'AV'], ['Shop Mobile Number', 'رقم جوال المحل', 'AX']];
const DICT: [string, string, string][] = [['standard', 'Standard-rated', 'خاضع للنسبة الأساسية'], ['zero', 'Zero-rated', 'خاضع لنسبة الصفر'], ['exempt', 'Exempt', 'معفى'], ['out_of_scope', 'Out of scope', 'خارج النطاق'], ['domestic', 'Domestic', 'محلي'], ['import', 'Import — customs VAT not determined', 'استيراد — ضريبة الجمارك غير محددة'], ['reverse_charge', 'Reverse charge', 'الاحتساب العكسي'], ['verified', 'Verified', 'تم التحقق'], ['fully_paid', 'Fully Paid', 'مدفوع بالكامل'], ['partially_paid', 'Partially Paid', 'مدفوع جزئياً'], ['fully_due', 'Fully Due', 'مستحق بالكامل'], ['Yes', 'Recoverable', 'قابل للاسترداد'], ['No', 'Non-recoverable', 'غير قابل للاسترداد']];

const LANG = `MATCH($B$4,{"English","Arabic","English + Arabic"},0)`;
const hl = (en: string, ar: string) => `=CHOOSE(${LANG},"${en}","${ar}","${en} | ${ar}")`;
const V = (v: unknown) => typeof v === 'boolean' ? { userEnteredValue: { boolValue: v } } : typeof v === 'number' ? { userEnteredValue: { numberValue: v } } : typeof v === 'string' && v.startsWith('=') ? { userEnteredValue: { formulaValue: v } } : v === '' || v == null ? {} : { userEnteredValue: { stringValue: String(v) } };

export async function writePurchaseTaxReport(user: string, id: string, spec: ExtraSpec, regRows: (string | number)[][], meta: PtMeta) {
  const path = `/v4/spreadsheets/${id}`;
  const info = await sheetsCall(user, `${path}?fields=sheets(properties,developerMetadata,conditionalFormats)`);
  const sheets = (info['sheets'] ?? []) as Sheet[];
  let sheet = sheets.find(s => s.developerMetadata?.some(m => m.metadataKey === REPORT_KEY && m.metadataValue === user));
  const ROWS = 3000, COLSN = 64;
  if (!sheet) {
    if (sheets.some(s => s.properties.title === REPORT_TITLE)) throw new SheetsError(`An unowned "${REPORT_TITLE}" worksheet exists; no existing data was overwritten.`, 400);
    const ids = new Set(sheets.map(s => s.properties.sheetId));
    let sid = Math.floor(Math.random() * 2000000000); while (ids.has(sid)) sid = Math.floor(Math.random() * 2000000000);
    await sheetsCall(user, `${path}:batchUpdate`, { requests: [{ addSheet: { properties: { sheetId: sid, title: REPORT_TITLE, gridProperties: { rowCount: ROWS, columnCount: COLSN, hideGridlines: true } } } }, { createDeveloperMetadata: { developerMetadata: { metadataKey: REPORT_KEY, metadataValue: user, visibility: 'DOCUMENT', location: { sheetId: sid } } } }] });
    sheet = { properties: { sheetId: sid, title: REPORT_TITLE, gridProperties: { rowCount: ROWS, columnCount: COLSN } } };
  }
  if (sheet.properties.title !== REPORT_TITLE) throw new SheetsError(`Restore the owned worksheet name "${REPORT_TITLE}" before retrying.`, 400);
  const sid = sheet.properties.sheetId;
  const H = (name: string) => spec.headers.indexOf(name) + 1; // 1-based
  const uniq = (name: string) => [...new Set(regRows.map(r => String(r[H(name) - 1] ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const shops = (meta?.shops ?? []) as Record<string, string>[];
  const shopNames = [...new Set([...shops.map(s => s['key'] ?? ''), ...uniq('Shop')].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const lists = { shop: ['All Shops', ...shopNames], supplier: ['All Suppliers', ...uniq('Supplier')], purchaser: ['All Purchasers', ...uniq('Purchaser')] };

  // ---- the user's previous choices survive every sync ----
  let kept: unknown[][] = [];
  try { const cur = await sheetsCall(user, `${path}/values/${encodeURIComponent(`'${REPORT_TITLE}'!A1:G40`)}?valueRenderOption=UNFORMATTED_VALUE`); kept = (cur['values'] ?? []) as unknown[][]; } catch { /* first run */ }
  const at = (r: number, c: number) => kept[r - 1]?.[c];
  const pickList = (r: number, opts: string[], dflt: string) => { const v = at(r, 1); return typeof v === 'string' && opts.includes(v) ? v : dflt; };
  const pickBool = (r: number, dflt: boolean) => { const v = at(r, 1); return typeof v === 'boolean' ? v : dflt; };
  const pickDate = (r: number) => (typeof at(r, 1) === 'number' ? (at(r, 1) as number) : '');
  const settings = {
    lang: pickList(4, LANGS, LANGS[0]!), group: pickList(5, GROUPS, 'Supplier'), sort: pickList(6, SORTS, 'Oldest first'), sub: pickBool(7, true), cnt: pickBool(8, true),
    from: pickDate(9), to: pickDate(10), shop: pickList(11, lists.shop, 'All Shops'), supplier: pickList(12, lists.supplier, 'All Suppliers'), purchaser: pickList(13, lists.purchaser, 'All Purchasers'),
  };
  const sections = SECTIONS.map((_, i) => pickBool(16 + i, true));
  const shopInfo = SHOP_FIELDS.map((_, i) => pickBool(28 + i, [0, 3, 5].includes(i)));
  const shown = COLS.map((c, i) => { const v = at(4 + i, 5); return typeof v === 'boolean' ? v : DEFAULT_SHOWN.includes(c[0]); });
  const order = COLS.map((_, i) => { const v = at(4 + i, 6); return typeof v === 'number' && Number.isFinite(v) ? v : i + 1; });

  // ---- formula building blocks over the register ----
  const src = `'${spec.sheetTitle}'`, last = colLetter(spec.headers.length - 1);
  const rg = (name: string) => `${src}!${colLetter(H(name) - 1)}8:${colLetter(H(name) - 1)}`;
  const col = (name: string) => `INDEX(regd,0,${H(name)})`;
  const DICTR = '$AZ$4:$BB$40';
  const tr = (e: string) => `ARRAYFORMULA(IFERROR(IF(lang=3,VLOOKUP(${e},${DICTR},2,0)&" | "&VLOOKUP(${e},${DICTR},3,0),VLOOKUP(${e},${DICTR},IF(lang=2,3,2),0)),${e}))`;
  const dt = (e: string) => `ARRAYFORMULA(IF(${e}="","",TEXT(${e},"yyyy-mm-dd")))`;
  const AR = col('Supplier Arabic Name'), LEG = col('Supplier Legal Name'), SUP = col('Supplier');
  const sup = `ARRAYFORMULA(IF(lang=2,IF(${AR}<>"",${AR},IF(${LEG}<>"",${LEG},${SUP})),IF(lang=3,IF(${AR}<>"",IF(${LEG}<>"",${LEG},${SUP})&" | "&${AR},IF(${LEG}<>"",${LEG},${SUP})),IF(${LEG}<>"",${LEG},${SUP}))))`;
  const FILTERS = [`${rg('Status')}<>""`, `${rg('Entry Date')}>=N($B$9)`, `(($B$10="")+(${rg('Entry Date')}<=N($B$10))>0)`, `(($B$11="All Shops")+(${rg('Shop')}=$B$11)>0)`, `(($B$12="All Suppliers")+(${rg('Supplier')}=$B$12)>0)`, `(($B$13="All Purchasers")+(${rg('Purchaser')}=$B$13)>0)`];
  const P0 = `lang,${LANG},regd,FILTER(${src}!A8:${last},${FILTERS.join(',')})`;
  const L = (en: string, ar: string) => `CHOOSE(lang,"${en}","${ar}","${en} | ${ar}")`;
  const xs: Record<string, string> = {
    date: dt(col('Entry Date')), invoiceDate: dt(col('Invoice Date')), invoice: col('Invoice No'), reference: col('Bank Reference'), verification: tr(col('Status')), supplier: sup, legal: LEG, arabic: AR, vatNumber: col('Supplier VAT No'), cr: col('Supplier CR No'),
    net: col('Before Tax'), rate: col('VAT Rate'), vat: col('VAT'), gross: col('After Tax'), treatment: tr(col('VAT Treatment')), classification: tr(col('Classification')), recoverability: tr(col('VAT Recoverable')),
    eligible: `ARRAYFORMULA(IF(${col('VAT Recoverable')}="Yes",${col('VAT')},0))`, nonRecoverable: `ARRAYFORMULA(IF(${col('VAT Recoverable')}="Yes",0,${col('VAT')}))`,
    cash: col('Cash Paid'), bank: col('Bank Paid'), due: col('Outstanding Due'), payment: tr(col('Payment Status')), shop: col('Shop'), purchaser: col('Purchaser'), notes: col('Notes'),
  };
  const xv = COLS.map((c, i) => `xc_${i + 1},${xs[c[0]]}`).join(',');
  const detail = `=IF($B$19=TRUE,IFERROR(LET(${P0},${xv},
 q_grp,MATCH($B$5,{${GROUPS.map(g => `"${g}"`).join(',')}},0),q_smode,MATCH($B$6,{${SORTS.map(g => `"${g}"`).join(',')}},0),
 q_gkey,ARRAYFORMULA(IF(q_grp=1,"",IF(q_grp=2,xc_6&"",IF(q_grp=3,xc_1&"",IF(q_grp=4,xc_24&"",IF(q_grp=5,xc_15&"",xc_25&"")))))),
 q_skey,IF(q_smode<=2,${col('Entry Date')},IF(q_smode<=4,ARRAYFORMULA(LOWER(xc_6&"")),IF(q_smode=5,xc_14,xc_13))),
 q_srt,SORT(HSTACK(${COLS.map((_, i) => `xc_${i + 1}`).join(',')},q_gkey,q_skey),27,TRUE,28,OR(q_smode=2,q_smode=3)),
 q_idx,SORT(FILTER(SEQUENCE(26),$F$4:$F$29=TRUE),FILTER($G$4:$G$29,$F$4:$F$29=TRUE),TRUE),
 q_pick,"select "&TEXTJOIN(",",TRUE,ARRAYFORMULA("Col"&q_idx)),
 q_sel,QUERY(q_srt,q_pick,0),
 q_hdrall,IF(lang=2,TRANSPOSE($E$4:$E$29),IF(lang=3,TRANSPOSE($D$4:$D$29&" | "&$E$4:$E$29),TRANSPOSE($D$4:$D$29))),
 q_hdr,QUERY(q_hdrall,q_pick,0),
 q_ncol,COLUMNS(q_sel),q_gkv,INDEX(q_srt,0,27),
 q_tot,LAMBDA(q_m,q_lab,MAKEARRAY(1,q_ncol,LAMBDA(q_r,q_c,IF(q_c=1,q_lab,LET(q_v,INDEX(q_m,0,q_c),IF(COUNT(q_v)>0,SUM(q_v),"")))))),
 q_cnt,LAMBDA(q_m,IF($B$8=TRUE," ("&ROWS(q_m)&")","")),
 q_body,IF(q_grp=1,VSTACK(q_hdr,q_sel),REDUCE(q_hdr,UNIQUE(q_gkv),LAMBDA(q_acc,q_k,LET(q_m,FILTER(q_sel,q_gkv=q_k),q_lab,MAKEARRAY(1,q_ncol,LAMBDA(q_r,q_c,IF(q_c=1,"▸ "&q_k,""))),IF($B$7=TRUE,VSTACK(q_acc,q_lab,q_m,q_tot(q_m,"Σ "&${L('Subtotal', 'المجموع الفرعي')}&" — "&q_k&q_cnt(q_m))),VSTACK(q_acc,q_lab,q_m)))))),
 IF($B$24=TRUE,VSTACK(q_body,q_tot(q_sel,"★ "&${L('Grand Total', 'الإجمالي العام')}&q_cnt(q_sel))),q_body)),
 ${L('No records match the selected filters', 'لا توجد سجلات مطابقة للفلاتر')}),"")`.replace(/\n/g, '');

  const blk = (flag: number, inner: string) => `=IF($B$${flag}=TRUE,IFERROR(LET(${P0},${inner}),""),"")`;
  const q = (cols: string[], aggs: string, order: string, labels: number) => `QUERY({${cols.join(',')}},"select ${aggs} group by Col1 order by ${order} limit 12 label ${Array.from({ length: labels }, (_, i) => `${aggs.includes(`count(Col2)`) && i === 0 ? 'count(Col2)' : ''}`).join('')}",0)`;
  void q;
  const sumLabels = (items: string[]) => items.map(i => `${i} ''`).join(', ');
  const supplierBlock = blk(20, `QUERY({${sup},${col('Status')},${col('Before Tax')},${col('VAT')},${col('After Tax')},${col('Outstanding Due')}},"select Col1,count(Col2),sum(Col3),sum(Col4),sum(Col5),sum(Col6) group by Col1 order by sum(Col5) desc limit 12 label ${sumLabels(['count(Col2)', 'sum(Col3)', 'sum(Col4)', 'sum(Col5)', 'sum(Col6)'])}",0)`);
  const treatBlock = blk(21, `QUERY({${tr(col('VAT Treatment'))},${col('Status')},${col('Before Tax')},${col('VAT')},${col('After Tax')}},"select Col1,count(Col2),sum(Col3),sum(Col4),sum(Col5) group by Col1 order by sum(Col5) desc limit 12 label ${sumLabels(['count(Col2)', 'sum(Col3)', 'sum(Col4)', 'sum(Col5)'])}",0)`);
  const payBlock = blk(23, `QUERY({${tr(col('Payment Status'))},${col('Status')},${col('After Tax')},${col('Paid')},${col('Outstanding Due')}},"select Col1,count(Col2),sum(Col3),sum(Col4),sum(Col5) group by Col1 order by sum(Col3) desc limit 12 label ${sumLabels(['count(Col2)', 'sum(Col3)', 'sum(Col4)', 'sum(Col5)'])}",0)`);
  const elig = `SUMPRODUCT((${col('VAT Recoverable')}="Yes")*${col('VAT')})`;
  const reconBlock = blk(22, `{${L('Total Before Tax', 'الإجمالي قبل الضريبة')},SUM(${col('Before Tax')});${L('Total Input VAT', 'إجمالي ضريبة المدخلات')},SUM(${col('VAT')});${L('Recoverable Input VAT', 'ضريبة المدخلات القابلة للاسترداد')},${elig};${L('Non-recoverable VAT', 'الضريبة غير القابلة للاسترداد')},SUM(${col('VAT')})-${elig};${L('Total After Tax', 'الإجمالي بعد الضريبة')},SUM(${col('After Tax')});${L('Check (should be 0)', 'فحص (يجب أن يكون 0)')},ROUND(SUM(${col('VAT')})-${elig}-(SUM(${col('VAT')})-${elig}),2)}`);
  const finBlock = blk(18, `{ROWS(regd),SUM(${col('Before Tax')}),SUM(${col('VAT')}),SUM(${col('After Tax')}),${elig},SUM(${col('VAT')})-${elig},SUM(${col('Paid')}),SUM(${col('Outstanding Due')})}`);
  const shopRow = `MATCH($B$11,$AO$8:$AO$200,0)`;
  const dir = (c: string) => `INDEX($${c}$8:$${c}$200,${shopRow})`;
  const shopVal = (i: number) => {
    const [en, ar, c] = SHOP_FIELDS[i]!;
    const v = i === 0 ? `CHOOSE(lang,${dir('AP')},IF(${dir('AQ')}="",${dir('AP')},${dir('AQ')}),${dir('AP')}&IF(${dir('AQ')}="",""," | "&${dir('AQ')}))` : i === 5 ? `CHOOSE(lang,${dir('AV')},IF(${dir('AW')}="",${dir('AV')},${dir('AW')}),${dir('AV')}&IF(${dir('AW')}="",""," | "&${dir('AW')}))` : dir(c);
    return `IF($B$${28 + i}=TRUE,IF(${v}="","",CHOOSE(lang,"${en}","${ar}","${en} | ${ar}")&": "&${v}),"")`;
  };
  const shopLine = `=IFERROR(LET(lang,${LANG},IF($B$11="All Shops",CHOOSE(lang,"All shops","كل المحلات","All shops | كل المحلات"),TEXTJOIN("   •   ",TRUE,${SHOP_FIELDS.map((_, i) => shopVal(i)).join(',')}))),"")`;
  const sellerName = `CHOOSE(lang,$AO$4,IF($AP$4="",$AO$4,$AP$4),$AO$4&IF($AP$4="",""," | "&$AP$4))`;
  const bizLine = `=IF($B$16=TRUE,IFERROR(LET(lang,${LANG},TEXTJOIN("   •   ",TRUE,${sellerName},IF($AQ$4="","",CHOOSE(lang,"VAT No: ","الرقم الضريبي: ","VAT No | الرقم الضريبي: ")&$AQ$4),IF($AR$4="","",CHOOSE(lang,"CR No: ","السجل التجاري: ","CR No | السجل التجاري: ")&$AR$4))),""),"")`;
  const periodLine = `=IF($B$17=TRUE,LET(lang,${LANG},${L('Period', 'الفترة')}&": "&IF($B$9="","—",TEXT($B$9,"yyyy-mm-dd"))&" → "&IF($B$10="","—",TEXT($B$10,"yyyy-mm-dd"))&"   •   "&${L('Shop', 'المحل')}&": "&$B$11&"   •   "&${L('Supplier', 'المورد')}&": "&$B$12&"   •   "&${L('Purchaser', 'المشتري')}&": "&$B$13),"")`;
  const stamp = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', hour12: false });
  const footerLine = `=IF($B$25=TRUE,LET(lang,${LANG},${L('Generated from SHRIAH GROUP ERP', 'تم الإنشاء من نظام شريعة')}&" • ${stamp} (Riyadh)"),"")`;
  const titleLine = `=LET(lang,${LANG},"SHRIAH GROUP ERP — "&${L('Purchase VAT Ledger', 'دفتر ضريبة المشتريات')})`;

  // ---- write ----
  const cells = (r: number, c: number, rows: unknown[][]) => ({ updateCells: { start: { sheetId: sid, rowIndex: r, columnIndex: c }, rows: rows.map(row => ({ values: row.map(V) })), fields: 'userEnteredValue' } });
  const fmt = (r0: number, r1: number, c0: number, c1: number, format: Record<string, unknown>, fields: string) => ({ repeatCell: { range: { sheetId: sid, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 }, cell: { userEnteredFormat: format }, fields: fields.split(',').map(f => `userEnteredFormat.${f}`).join(',') } });
  const hdrFmt = (r: number, c0: number, c1: number) => fmt(r, r + 1, c0, c1, { backgroundColor: INK, textFormat: { bold: true, foregroundColor: WHITE }, wrapStrategy: 'WRAP', verticalAlignment: 'MIDDLE' }, 'backgroundColor,textFormat,wrapStrategy,verticalAlignment');
  const oneOf = (r0: number, r1: number, c: number, values: string[]) => ({ setDataValidation: { range: { sheetId: sid, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c, endColumnIndex: c + 1 }, rule: { condition: { type: 'ONE_OF_LIST', values: values.slice(0, 500).map(userEnteredValue => ({ userEnteredValue })) }, showCustomUi: true, strict: true } } });
  const checkbox = (r0: number, r1: number, c: number) => ({ setDataValidation: { range: { sheetId: sid, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c, endColumnIndex: c + 1 }, rule: { condition: { type: 'BOOLEAN' } } } });
  const full = { sheetId: sid, startRowIndex: 0, endRowIndex: ROWS, startColumnIndex: 0, endColumnIndex: COLSN };
  const requests: Record<string, unknown>[] = [
    ...(sheet.properties.gridProperties.rowCount < ROWS ? [{ appendDimension: { sheetId: sid, dimension: 'ROWS', length: ROWS - sheet.properties.gridProperties.rowCount } }] : []),
    ...(sheet.properties.gridProperties.columnCount < COLSN ? [{ appendDimension: { sheetId: sid, dimension: 'COLUMNS', length: COLSN - sheet.properties.gridProperties.columnCount } }] : []),
    ...Array.from({ length: sheet.conditionalFormats?.length ?? 0 }, () => ({ deleteConditionalFormatRule: { sheetId: sid, index: 0 } })),
    { updateCells: { range: full, fields: 'userEnteredValue,userEnteredFormat,dataValidation' } },
    { repeatCell: { range: full, cell: { userEnteredFormat: { textFormat: { fontFamily: 'Arial', fontSize: 10, foregroundColor: INK }, verticalAlignment: 'MIDDLE' } }, fields: 'userEnteredFormat' } },
    cells(0, 0, [['SHRIAH GROUP ERP — Purchase Tax Report Builder'], ['Change any yellow cell: the report on the right (column I) redraws instantly. Your choices are kept on every sync.']]),
    cells(2, 0, [['REPORT SETTINGS', '']]),
    cells(3, 0, [['Report Language', settings.lang], ['Grouping', settings.group], ['Sorting', settings.sort], ['Show Subtotals', settings.sub], ['Show Transaction Count', settings.cnt], ['Date From', settings.from], ['Date To', settings.to], ['Shop', settings.shop], ['Supplier', settings.supplier], ['Purchaser', settings.purchaser]]),
    cells(14, 0, [['REPORT SECTIONS', '']]),
    cells(15, 0, SECTIONS.map((s, i) => [s[0], sections[i]])),
    cells(26, 0, [['SHOP INFORMATION (shown when one shop is selected)', '']]),
    cells(27, 0, SHOP_FIELDS.map((s, i) => [s[0], shopInfo[i]])),
    cells(2, 3, [['Report Column', 'العمود', 'Show', 'Order']]),
    cells(3, 3, COLS.map((c, i) => [c[1], c[2], shown[i], order[i]])),
    cells(0, 8, [[titleLine]]), cells(1, 8, [[bizLine]]), cells(2, 8, [[shopLine]]), cells(3, 8, [[periodLine]]),
    cells(5, 8, [[hl('Transactions', 'عدد المعاملات'), hl('Before Tax', 'قبل الضريبة'), hl('Input VAT', 'ضريبة المدخلات'), hl('After Tax', 'بعد الضريبة'), hl('Recoverable VAT', 'القابلة للاسترداد'), hl('Non-recoverable VAT', 'غير القابلة للاسترداد'), hl('Paid', 'المدفوع'), hl('Outstanding', 'المستحق')]]),
    cells(6, 8, [[finBlock]]),
    cells(8, 8, [[hl('Supplier-wise Summary', 'ملخص الموردين')]]), cells(8, 15, [[hl('VAT Treatment Summary', 'ملخص المعاملة الضريبية')]]), cells(8, 21, [[hl('Payment Summary', 'ملخص المدفوعات')]]), cells(8, 27, [[hl('Input VAT Reconciliation', 'تسوية ضريبة المدخلات')]]),
    cells(9, 8, [[hl('Supplier', 'المورد'), hl('Invoices', 'الفواتير'), hl('Before Tax', 'قبل الضريبة'), hl('VAT', 'الضريبة'), hl('After Tax', 'بعد الضريبة'), hl('Due', 'المستحق')]]),
    cells(9, 15, [[hl('VAT Treatment', 'المعاملة الضريبية'), hl('Invoices', 'الفواتير'), hl('Before Tax', 'قبل الضريبة'), hl('VAT', 'الضريبة'), hl('After Tax', 'بعد الضريبة')]]),
    cells(9, 21, [[hl('Payment Status', 'حالة الدفع'), hl('Invoices', 'الفواتير'), hl('After Tax', 'بعد الضريبة'), hl('Paid', 'المدفوع'), hl('Due', 'المستحق')]]),
    cells(9, 27, [[hl('Item', 'البند'), hl('Amount', 'المبلغ')]]),
    cells(10, 8, [[supplierBlock]]), cells(10, 15, [[treatBlock]]), cells(10, 21, [[payBlock]]), cells(10, 27, [[reconBlock]]),
    cells(22, 8, [[footerLine]]),
    cells(24, 8, [[detail]]),
    // hidden lookup tables used by the formulas (seller, shop directory, enum dictionary)
    cells(2, 40, [['Seller (from ERP)']]), cells(3, 40, [[meta?.seller?.['legal_name'] ?? '', meta?.seller?.['legal_name_ar'] ?? '', meta?.seller?.['vat'] ?? '', meta?.seller?.['cr'] ?? '']]),
    cells(6, 40, [['key', 'name', 'name_ar', 'legal_name', 'legal_name_ar', 'vat', 'cr', 'address', 'address_ar', 'mobile']]),
    ...(shops.length ? [cells(7, 40, shops.slice(0, 190).map(s => ['key', 'name', 'name_ar', 'legal_name', 'legal_name_ar', 'vat', 'cr', 'address', 'address_ar', 'mobile'].map(k => s[k] ?? '')))] : []),
    cells(2, 51, [['dictionary']]), cells(3, 51, DICT.map(d => [...d])),
    // dropdowns / checkboxes
    oneOf(3, 4, 1, LANGS), oneOf(4, 5, 1, GROUPS), oneOf(5, 6, 1, SORTS), checkbox(6, 8, 1),
    oneOf(10, 11, 1, lists.shop), oneOf(11, 12, 1, lists.supplier), oneOf(12, 13, 1, lists.purchaser),
    { setDataValidation: { range: { sheetId: sid, startRowIndex: 8, endRowIndex: 10, startColumnIndex: 1, endColumnIndex: 2 }, rule: { condition: { type: 'DATE_IS_VALID' }, strict: true } } },
    checkbox(15, 25, 1), checkbox(27, 34, 1), checkbox(3, 29, 5),
    { setDataValidation: { range: { sheetId: sid, startRowIndex: 3, endRowIndex: 29, startColumnIndex: 6, endColumnIndex: 7 }, rule: { condition: { type: 'NUMBER_BETWEEN', values: [{ userEnteredValue: '1' }, { userEnteredValue: '99' }] }, strict: true } } },
    // look
    fmt(0, 2, 0, 8, { backgroundColor: INK, textFormat: { bold: true, foregroundColor: WHITE }, wrapStrategy: 'OVERFLOW_CELL' }, 'backgroundColor,textFormat,wrapStrategy'), hdrFmt(2, 0, 2), hdrFmt(14, 0, 2), hdrFmt(26, 0, 2), hdrFmt(2, 3, 7),
    fmt(1, 2, 0, 8, { textFormat: { italic: true, foregroundColor: WHITE } }, 'textFormat'),
    fmt(3, 13, 1, 2, { backgroundColor: INPUT, textFormat: { bold: true } }, 'backgroundColor,textFormat'),
    fmt(15, 25, 1, 2, { backgroundColor: INPUT }, 'backgroundColor'), fmt(27, 34, 1, 2, { backgroundColor: INPUT }, 'backgroundColor'),
    fmt(3, 29, 5, 7, { backgroundColor: INPUT, horizontalAlignment: 'CENTER' }, 'backgroundColor,horizontalAlignment'),
    fmt(8, 10, 1, 2, { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' }, horizontalAlignment: 'LEFT' }, 'numberFormat,horizontalAlignment'),
    fmt(0, 1, 8, 40, { textFormat: { bold: true, fontSize: 14 } }, 'textFormat'), fmt(1, 4, 8, 40, { textFormat: { bold: true } }, 'textFormat'),
    hdrFmt(5, 8, 16), fmt(6, 7, 8, 16, { numberFormat: { type: 'NUMBER', pattern: '#,##0.00' }, backgroundColor: GREEN, textFormat: { bold: true } }, 'numberFormat,backgroundColor,textFormat'),
    fmt(6, 7, 8, 9, { numberFormat: { type: 'NUMBER', pattern: '0' } }, 'numberFormat'),
    ...[[8, 14], [15, 20], [21, 26], [27, 29]].flatMap(([a, b]) => [hdrFmt(9, a!, b!), fmt(8, 9, a!, b!, { textFormat: { bold: true, fontSize: 11 } }, 'textFormat'), fmt(10, 22, a!, b!, { numberFormat: { type: 'NUMBER', pattern: '#,##0.00' } }, 'numberFormat')]),
    fmt(10, 22, 9, 10, { numberFormat: { type: 'NUMBER', pattern: '0' } }, 'numberFormat'), fmt(10, 22, 16, 17, { numberFormat: { type: 'NUMBER', pattern: '0' } }, 'numberFormat'), fmt(10, 22, 22, 23, { numberFormat: { type: 'NUMBER', pattern: '0' } }, 'numberFormat'),
    fmt(22, 23, 8, 20, { textFormat: { italic: true, foregroundColor: GREY } }, 'textFormat'),
    fmt(25, ROWS, 8, 40, { numberFormat: { type: 'NUMBER', pattern: '#,##0.00' } }, 'numberFormat'),
    { addConditionalFormatRule: { index: 0, rule: { ranges: [{ sheetId: sid, startRowIndex: 24, endRowIndex: 25, startColumnIndex: 8, endColumnIndex: 40 }], booleanRule: { condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: '=I25<>""' }] }, format: { backgroundColor: INK, textFormat: { bold: true, foregroundColor: WHITE } } } } } },
    { addConditionalFormatRule: { index: 0, rule: { ranges: [{ sheetId: sid, startRowIndex: 25, endRowIndex: ROWS, startColumnIndex: 8, endColumnIndex: 40 }], booleanRule: { condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: '=LEFT($I26,1)="▸"' }] }, format: { backgroundColor: BLUE, textFormat: { bold: true } } } } } },
    { addConditionalFormatRule: { index: 0, rule: { ranges: [{ sheetId: sid, startRowIndex: 25, endRowIndex: ROWS, startColumnIndex: 8, endColumnIndex: 40 }], booleanRule: { condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: '=OR(LEFT($I26,1)="Σ",LEFT($I26,1)="★")' }] }, format: { backgroundColor: GREEN, textFormat: { bold: true } } } } } },
    { updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 250 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 1, endIndex: 2 }, properties: { pixelSize: 190 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 2, endIndex: 3 }, properties: { pixelSize: 20 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 3, endIndex: 5 }, properties: { pixelSize: 210 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 5, endIndex: 7 }, properties: { pixelSize: 60 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 7, endIndex: 8 }, properties: { pixelSize: 24 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 8, endIndex: 40 }, properties: { pixelSize: 135 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId: sid, dimension: 'COLUMNS', startIndex: 40, endIndex: 55 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } },
  ];
  await sheetsCall(user, `${path}:batchUpdate`, { requests });
  // readback: the first rows of every formula block must not be an error value
  const chk = await sheetsCall(user, `${path}/values:batchGet?ranges=${encodeURIComponent(`'${REPORT_TITLE}'!I1:P7`)}&ranges=${encodeURIComponent(`'${REPORT_TITLE}'!I25:N27`)}&valueRenderOption=UNFORMATTED_VALUE`);
  const bad = JSON.stringify(chk['valueRanges'] ?? []).match(/#(REF!|ERROR!|VALUE!|N\/A|DIV\/0!|NAME\?)/);
  if (bad) throw new SheetsError(`${REPORT_TITLE} formulas failed readback (${bad[0]}).`, 502);
}
