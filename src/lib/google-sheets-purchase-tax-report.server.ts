import { sheetsCall, SheetsError } from './google-sheets-sync.server';
import { colLetter, type ExtraSpec } from './google-sheets-extra-reports';

/**
 * "Purchase Tax Report" worksheet: the in-sheet equivalent of the ERP "Customize Tax Ledger PDF" builder.
 * Every option (language, columns + order, grouping, sorting, sections, subtotals, shop information, filters)
 * is a cell in this sheet and the report is made of live formulas over the "Purchase Tax VAT" register, so
 * changing an option re-draws the report at once. The user's choices are read back and kept on every sync.
 */
export const REPORT_TITLE = 'Purchase Tax Report', REPORT_KEY = 'shriah_extra_purchase_tax_report_v1';
export const SUMM_TITLE = 'Report Summary', SUMM_KEY = 'shriah_extra_purchase_tax_report_summary_v1';
// The control panel lives on its own worksheet so the report sheet stays clean for print / PDF.
export const CTRL_TITLE = 'Report Controls', CTRL_KEY = 'shriah_extra_purchase_tax_report_controls_v1';
const CTRL_REF = `'${CTRL_TITLE}'!`;
/** Settings live on the controls sheet: every reference into its A:G panel is prefixed with the sheet name. */
const ctl = (f: string) => f.replace(/(\$[A-G]\$\d+)(:\$[A-G]\$\d+)?/g, m => CTRL_REF + m);
type Sheet = { properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } }; developerMetadata?: { metadataKey: string; metadataValue: string }[]; conditionalFormats?: unknown[] };
export type PtMeta = { shops?: Record<string, string>[]; seller?: Record<string, string> } | null;

const INK = { red: .08, green: .16, blue: .22 }, WHITE = { red: 1, green: 1, blue: 1 }, GREEN = { red: .84, green: .94, blue: .88 }, INPUT = { red: 1, green: .95, blue: .7 }, GREY = { red: .45, green: .5, blue: .55 };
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
const V = (v: unknown) => typeof v === 'boolean' ? { userEnteredValue: { boolValue: v } } : typeof v === 'number' ? { userEnteredValue: { numberValue: v } } : typeof v === 'string' && v.startsWith('=') ? { userEnteredValue: { formulaValue: v.replace(/\$([A-G])\$(\d+)(?::\$([A-G])\$(\d+))?/g, m => `${CTRL_REF}${m}`) } } : v === '' || v == null ? {} : { userEnteredValue: { stringValue: String(v) } };

export async function writePurchaseTaxReport(user: string, id: string, spec: ExtraSpec, regRows: (string | number)[][], meta: PtMeta) {
  const path = `/v4/spreadsheets/${id}`;
  const info = await sheetsCall(user, `${path}?fields=sheets(properties,developerMetadata,conditionalFormats)`);
  const sheets = (info['sheets'] ?? []) as Sheet[];
  const owned = (key: string) => sheets.find(s => s.developerMetadata?.some(m => m.metadataKey === key && m.metadataValue === user));
  const ROWS = 3000, COLSN = 64;
  let sheet = owned(REPORT_KEY), ctrl = owned(CTRL_KEY);
  // The user's choices live on the controls sheet; on the first run after the split they are read from the old combined sheet.
  let kept: unknown[][] = [];
  const readKept = async (title: string) => { const cur = await sheetsCall(user, `${path}/values/${encodeURIComponent(`'${title}'!A1:G40`)}?valueRenderOption=UNFORMATTED_VALUE`); return (cur['values'] ?? []) as unknown[][]; };
  try { if (ctrl) kept = await readKept(CTRL_TITLE); else if (sheet) kept = await readKept(REPORT_TITLE); } catch { /* first run */ }
  const ids = new Set(sheets.map(s => s.properties.sheetId));
  const ensure = async (existing: Sheet | undefined, title: string, key: string): Promise<Sheet> => {
    if (!existing) {
      if (sheets.some(s => s.properties.title === title)) throw new SheetsError(`An unowned "${title}" worksheet exists; no existing data was overwritten.`, 400);
      let nid = Math.floor(Math.random() * 2000000000); while (ids.has(nid)) nid = Math.floor(Math.random() * 2000000000);
      ids.add(nid);
      await sheetsCall(user, `${path}:batchUpdate`, { requests: [{ addSheet: { properties: { sheetId: nid, title, gridProperties: { rowCount: ROWS, columnCount: COLSN, hideGridlines: true } } } }, { createDeveloperMetadata: { developerMetadata: { metadataKey: key, metadataValue: user, visibility: 'DOCUMENT', location: { sheetId: nid } } } }] });
      return { properties: { sheetId: nid, title, gridProperties: { rowCount: ROWS, columnCount: COLSN } } };
    }
    if (existing.properties.title !== title) throw new SheetsError(`Restore the owned worksheet name "${title}" before retrying.`, 400);
    return existing;
  };
  ctrl = await ensure(ctrl, CTRL_TITLE, CTRL_KEY);
  sheet = await ensure(sheet, REPORT_TITLE, REPORT_KEY);
  const summ = await ensure(owned(SUMM_KEY), SUMM_TITLE, SUMM_KEY);
  const ssid = summ.properties.sheetId;
  const csid = ctrl.properties.sheetId;
  const sid = sheet.properties.sheetId;
  const H = (name: string) => spec.headers.indexOf(name) + 1; // 1-based
  const uniq = (name: string) => [...new Set(regRows.map(r => String(r[H(name) - 1] ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const shops = (meta?.shops ?? []) as Record<string, string>[];
  const shopNames = [...new Set([...shops.map(s => s['key'] ?? ''), ...uniq('Shop')].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const lists = { shop: ['All Shops', ...shopNames], supplier: ['All Suppliers', ...uniq('Supplier')], purchaser: ['All Purchasers', ...uniq('Purchaser')] };

  // ---- the user's previous choices survive every sync ----
  const at = (r: number, c: number) => kept[r - 1]?.[c];
  const pickList = (r: number, opts: string[], dflt: string) => { const v = at(r, 1); return typeof v === 'string' && opts.includes(v) ? v : dflt; };
  const pickBool = (r: number, dflt: boolean) => { const v = at(r, 1); return typeof v === 'boolean' ? v : dflt; };
  const pickDate = (r: number) => (typeof at(r, 1) === 'number' ? (at(r, 1) as number) : '');
  const settings = {
    lang: pickList(4, LANGS, LANGS[0]!), group: pickList(5, GROUPS, 'Supplier'), sort: pickList(6, SORTS, 'Oldest first'), sub: pickBool(7, true), cnt: pickBool(8, true),
    from: pickDate(9), to: pickDate(10), shop: pickList(11, lists.shop, 'All Shops'), supplier: pickList(12, lists.supplier, 'All Suppliers'), purchaser: pickList(13, lists.purchaser, 'All Purchasers'),
  };
  const sections = SECTIONS.map((_, i) => pickBool(16 + i, true));
  const savedInfo = SHOP_FIELDS.map((_, i) => pickBool(28 + i, true));
  const oldDefault = savedInfo.every((v, i) => v === [0, 3, 5].includes(i));
  const shopInfo = oldDefault ? SHOP_FIELDS.map(() => true) : savedInfo;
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
 q_body,IF(q_grp=1,VSTACK(q_hdr,q_sel),REDUCE(q_hdr,UNIQUE(q_gkv),LAMBDA(q_acc,q_k,LET(q_m,FILTER(q_sel,q_gkv=q_k),IF($B$7=TRUE,VSTACK(q_acc,q_m,q_tot(q_m,"Σ "&${L('Subtotal', 'المجموع الفرعي')}&" — "&q_k&q_cnt(q_m))),VSTACK(q_acc,q_m)))))),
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
  const shopPart = (flag: number, label: string, expr: string) => `IF($B$${flag}=TRUE,IF(${expr}="","","${label}: "&${expr}),"")`;
  const specific = `$B$11<>"All Shops"`;
  const shopLine1 = `=IFERROR(IF($B$11="All Shops",CHOOSE(${LANG},"All shops","كل المحلات","All shops | كل المحلات"),IF($B$28=TRUE,TEXTJOIN(" | ",TRUE,${dir('AP')},${dir('AQ')}),"")),"")`;
  const shopLine2 = `=IFERROR(IF(${specific},TEXTJOIN("   •   ",TRUE,${shopPart(29, 'Legal Name', dir('AR'))},${shopPart(30, 'الاسم القانوني', dir('AS'))}),""),"")`;
  const shopLine3 = `=IFERROR(IF(${specific},TEXTJOIN("   •   ",TRUE,${shopPart(31, 'VAT No', dir('AT'))},${shopPart(32, 'CR No', dir('AU'))}),""),"")`;
  const shopLine4 = `=IFERROR(IF(${specific},TEXTJOIN("   •   ",TRUE,${shopPart(33, 'Address', `TEXTJOIN(" | ",TRUE,${dir('AV')},${dir('AW')})`)},${shopPart(34, 'Mobile', dir('AX'))}),""),"")`;
  const sellerName = `CHOOSE(lang,$AO$4,IF($AP$4="",$AO$4,$AP$4),$AO$4&IF($AP$4="",""," | "&$AP$4))`;
  const bizLine = `=IF($B$16=TRUE,IFERROR(LET(lang,${LANG},TEXTJOIN("   •   ",TRUE,${sellerName},IF($AQ$4="","",CHOOSE(lang,"VAT No: ","الرقم الضريبي: ","VAT No | الرقم الضريبي: ")&$AQ$4),IF($AR$4="","",CHOOSE(lang,"CR No: ","السجل التجاري: ","CR No | السجل التجاري: ")&$AR$4))),""),"")`;
  const periodLine = `=IF($B$17=TRUE,LET(lang,${LANG},${L('Period', 'الفترة')}&": "&IF($B$9="","—",TEXT($B$9,"yyyy-mm-dd"))&" → "&IF($B$10="","—",TEXT($B$10,"yyyy-mm-dd"))&"   •   "&${L('Shop', 'المحل')}&": "&$B$11&"   •   "&${L('Supplier', 'المورد')}&": "&$B$12&"   •   "&${L('Purchaser', 'المشتري')}&": "&$B$13),"")`;
  const stamp = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', hour12: false });
  const footerLine = `=IF($B$25=TRUE,LET(lang,${LANG},${L('Generated from SHRIAH GROUP ERP', 'تم الإنشاء من نظام شريعة')}&" • ${stamp} (Riyadh)"),"")`;
  const titleLine = `=LET(lang,${LANG},"SHRIAH GROUP ERP — "&${L('Purchase VAT Ledger', 'دفتر ضريبة المشتريات')})`;

  // ---- write ----
  const tools = (sh: number) => {
    const cells = (r: number, c: number, rows: unknown[][]) => ({ updateCells: { start: { sheetId: sh, rowIndex: r, columnIndex: c }, rows: rows.map(row => ({ values: row.map(V) })), fields: 'userEnteredValue' } });
    const fmt = (r0: number, r1: number, c0: number, c1: number, format: Record<string, unknown>, fields: string) => ({ repeatCell: { range: { sheetId: sh, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 }, cell: { userEnteredFormat: format }, fields: fields.split(',').map(f => `userEnteredFormat.${f}`).join(',') } });
    const hdrFmt = (r: number, c0: number, c1: number) => fmt(r, r + 1, c0, c1, { backgroundColor: INK, textFormat: { bold: true, foregroundColor: WHITE }, wrapStrategy: 'WRAP', verticalAlignment: 'MIDDLE' }, 'backgroundColor,textFormat,wrapStrategy,verticalAlignment');
    const oneOf = (r0: number, r1: number, c: number, values: string[]) => ({ setDataValidation: { range: { sheetId: sh, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c, endColumnIndex: c + 1 }, rule: { condition: { type: 'ONE_OF_LIST', values: values.slice(0, 500).map(userEnteredValue => ({ userEnteredValue })) }, showCustomUi: true, strict: true } } });
    const checkbox = (r0: number, r1: number, c: number) => ({ setDataValidation: { range: { sheetId: sh, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c, endColumnIndex: c + 1 }, rule: { condition: { type: 'BOOLEAN' } } } });
    const width = (c0: number, c1: number, px: number) => ({ updateDimensionProperties: { range: { sheetId: sh, dimension: 'COLUMNS', startIndex: c0, endIndex: c1 }, properties: { pixelSize: px }, fields: 'pixelSize' } });
    const hide = (c0: number, c1: number) => ({ updateDimensionProperties: { range: { sheetId: sh, dimension: 'COLUMNS', startIndex: c0, endIndex: c1 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } });
    const rule = (r0: number, r1: number, c0: number, c1: number, formula: string, format: Record<string, unknown>) => ({ addConditionalFormatRule: { index: 0, rule: { ranges: [{ sheetId: sh, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 }], booleanRule: { condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: formula }] }, format } } } });
    const base = (g: Sheet) => [
      ...(g.properties.gridProperties.rowCount < ROWS ? [{ appendDimension: { sheetId: sh, dimension: 'ROWS', length: ROWS - g.properties.gridProperties.rowCount } }] : []),
      ...(g.properties.gridProperties.columnCount < COLSN ? [{ appendDimension: { sheetId: sh, dimension: 'COLUMNS', length: COLSN - g.properties.gridProperties.columnCount } }] : []),
      ...Array.from({ length: g.conditionalFormats?.length ?? 0 }, () => ({ deleteConditionalFormatRule: { sheetId: sh, index: 0 } })),
      { updateCells: { range: { sheetId: sh, startRowIndex: 0, endRowIndex: ROWS, startColumnIndex: 0, endColumnIndex: COLSN }, fields: 'userEnteredValue,userEnteredFormat,dataValidation' } },
      { repeatCell: { range: { sheetId: sh, startRowIndex: 0, endRowIndex: ROWS, startColumnIndex: 0, endColumnIndex: COLSN }, cell: { userEnteredFormat: { textFormat: { fontFamily: 'Arial', fontSize: 10, foregroundColor: INK }, verticalAlignment: 'MIDDLE' } }, fields: 'userEnteredFormat' } },
    ];
    return { cells, fmt, hdrFmt, oneOf, checkbox, width, hide, rule, base };
  };
  const R = tools(sid), C = tools(csid), S = tools(ssid);
  const ifData = (cond: string, en: string, ar: string) => `=IF(${cond}="","",CHOOSE(${LANG},"${en}","${ar}","${en} | ${ar}"))`;
  const NUM = { type: 'NUMBER', pattern: '#,##0.00' }, INT = { type: 'NUMBER', pattern: '0' };
  const ctrlRequests: Record<string, unknown>[] = [
    ...C.base(ctrl),
    C.cells(0, 0, [['SHRIAH GROUP ERP — Purchase Tax Report Controls'], ['Change any yellow cell. The finished report is on the "Purchase Tax Report" sheet — print it or save that sheet as PDF. Your choices are kept on every sync.']]),
    C.cells(2, 0, [['REPORT SETTINGS', '']]),
    C.cells(3, 0, [['Report Language', settings.lang], ['Grouping', settings.group], ['Sorting', settings.sort], ['Show Subtotals', settings.sub], ['Show Transaction Count', settings.cnt], ['Date From', settings.from], ['Date To', settings.to], ['Shop', settings.shop], ['Supplier', settings.supplier], ['Purchaser', settings.purchaser]]),
    C.cells(14, 0, [['REPORT SECTIONS', '']]),
    C.cells(15, 0, SECTIONS.map((x, i) => [x[0], sections[i]])),
    C.cells(26, 0, [['SHOP INFORMATION (shown when one shop is selected)', '']]),
    C.cells(27, 0, SHOP_FIELDS.map((x, i) => [x[0], shopInfo[i]])),
    C.cells(2, 3, [['Report Column', 'العمود', 'Show', 'Order']]),
    C.cells(3, 3, COLS.map((x, i) => [x[1], x[2], shown[i], order[i]])),
    C.oneOf(3, 4, 1, LANGS), C.oneOf(4, 5, 1, GROUPS), C.oneOf(5, 6, 1, SORTS), C.checkbox(6, 8, 1),
    C.oneOf(10, 11, 1, lists.shop), C.oneOf(11, 12, 1, lists.supplier), C.oneOf(12, 13, 1, lists.purchaser),
    { setDataValidation: { range: { sheetId: csid, startRowIndex: 8, endRowIndex: 10, startColumnIndex: 1, endColumnIndex: 2 }, rule: { condition: { type: 'DATE_IS_VALID' }, strict: true } } },
    C.checkbox(15, 25, 1), C.checkbox(27, 34, 1), C.checkbox(3, 29, 5),
    { setDataValidation: { range: { sheetId: csid, startRowIndex: 3, endRowIndex: 29, startColumnIndex: 6, endColumnIndex: 7 }, rule: { condition: { type: 'NUMBER_BETWEEN', values: [{ userEnteredValue: '1' }, { userEnteredValue: '99' }] }, strict: true } } },
    C.fmt(0, 2, 0, 8, { backgroundColor: INK, textFormat: { bold: true, foregroundColor: WHITE }, wrapStrategy: 'OVERFLOW_CELL' }, 'backgroundColor,textFormat,wrapStrategy'),
    C.fmt(1, 2, 0, 8, { textFormat: { italic: true, foregroundColor: WHITE } }, 'textFormat'),
    C.hdrFmt(2, 0, 2), C.hdrFmt(14, 0, 2), C.hdrFmt(26, 0, 2), C.hdrFmt(2, 3, 7),
    C.fmt(3, 13, 1, 2, { backgroundColor: INPUT, textFormat: { bold: true } }, 'backgroundColor,textFormat'),
    C.fmt(15, 25, 1, 2, { backgroundColor: INPUT }, 'backgroundColor'), C.fmt(27, 34, 1, 2, { backgroundColor: INPUT }, 'backgroundColor'),
    C.fmt(3, 29, 5, 7, { backgroundColor: INPUT, horizontalAlignment: 'CENTER' }, 'backgroundColor,horizontalAlignment'),
    C.fmt(8, 10, 1, 2, { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' }, horizontalAlignment: 'LEFT' }, 'numberFormat,horizontalAlignment'),
    C.width(0, 1, 250), C.width(1, 2, 190), C.width(2, 3, 20), C.width(3, 5, 210), C.width(5, 7, 60),
  ];
  const BLOCKS: [number, number, string][] = [[8, 14, 'I11'], [15, 20, 'P11'], [21, 26, 'V11'], [27, 29, 'AB11']];
  const lookups = (T: ReturnType<typeof tools>) => [
    T.cells(2, 40, [['Seller (from ERP)']]), T.cells(3, 40, [[meta?.seller?.['legal_name'] ?? '', meta?.seller?.['legal_name_ar'] ?? '', meta?.seller?.['vat'] ?? '', meta?.seller?.['cr'] ?? '']]),
    T.cells(6, 40, [['key', 'name', 'name_ar', 'legal_name', 'legal_name_ar', 'vat', 'cr', 'address', 'address_ar', 'mobile']]),
    ...(shops.length ? [T.cells(7, 40, shops.slice(0, 190).map(x => ['key', 'name', 'name_ar', 'legal_name', 'legal_name_ar', 'vat', 'cr', 'address', 'address_ar', 'mobile'].map(k => x[k] ?? '')))] : []),
    T.cells(2, 51, [['dictionary']]), T.cells(3, 51, DICT.map(d => [...d])),
  ];
  // Main sheet: the detailed transaction table sits right under the header lines; nothing else is on it.
  const DR = 8; // zero-based row of the details header
  const reportRequests: Record<string, unknown>[] = [
    ...R.base(sheet),
    R.cells(0, 8, [[titleLine]]), R.cells(1, 8, [[bizLine]]), R.cells(2, 8, [[shopLine1]]), R.cells(3, 8, [[shopLine2]]), R.cells(4, 8, [[shopLine3]]), R.cells(5, 8, [[shopLine4]]), R.cells(6, 8, [[periodLine]]),
    R.cells(7, 8, [[footerLine]]),
    R.cells(DR, 8, [[detail]]),
    ...lookups(R),
    R.fmt(0, 1, 8, 40, { textFormat: { bold: true, fontSize: 14 } }, 'textFormat'), R.fmt(1, 7, 8, 40, { textFormat: { bold: true } }, 'textFormat'),
    R.fmt(7, 8, 8, 20, { textFormat: { italic: true, foregroundColor: GREY } }, 'textFormat'),
    R.fmt(DR + 1, ROWS, 8, 40, { numberFormat: NUM }, 'numberFormat'),
    R.rule(DR, DR + 1, 8, 40, `=I${DR + 1}<>""`, { backgroundColor: INK, textFormat: { bold: true, foregroundColor: WHITE } }),
    R.rule(DR + 1, ROWS, 8, 40, `=OR(LEFT($I${DR + 2},1)="Σ",LEFT($I${DR + 2},1)="★")`, { backgroundColor: GREEN, textFormat: { bold: true } }),
    R.hide(0, 8), R.width(8, 40, 135), R.hide(40, 55),
  ];
  // Summary sheet: KPI strip + the four summary tables; headers appear only when their table has data.
  const summRequests: Record<string, unknown>[] = [
    ...S.base(summ),
    S.cells(0, 8, [[titleLine.replace('Purchase VAT Ledger', 'Purchase VAT Summary').replace('دفتر ضريبة المشتريات', 'ملخص ضريبة المشتريات')]]), S.cells(3, 8, [[periodLine]]),
    S.cells(5, 8, [[ifData('$I$7', 'Transactions', 'عدد المعاملات'), ifData('$I$7', 'Before Tax', 'قبل الضريبة'), ifData('$I$7', 'Input VAT', 'ضريبة المدخلات'), ifData('$I$7', 'After Tax', 'بعد الضريبة'), ifData('$I$7', 'Recoverable VAT', 'القابلة للاسترداد'), ifData('$I$7', 'Non-recoverable VAT', 'غير القابلة للاسترداد'), ifData('$I$7', 'Paid', 'المدفوع'), ifData('$I$7', 'Outstanding', 'المستحق')]]),
    S.cells(6, 8, [[finBlock]]),
    S.cells(8, 8, [[ifData('I11', 'Supplier-wise Summary', 'ملخص الموردين')]]), S.cells(8, 15, [[ifData('P11', 'VAT Treatment Summary', 'ملخص المعاملة الضريبية')]]), S.cells(8, 21, [[ifData('V11', 'Payment Summary', 'ملخص المدفوعات')]]), S.cells(8, 27, [[ifData('AB11', 'Input VAT Reconciliation', 'تسوية ضريبة المدخلات')]]),
    S.cells(9, 8, [[['Supplier', 'المورد', 'I11'], ['Invoices', 'الفواتير', 'I11'], ['Before Tax', 'قبل الضريبة', 'I11'], ['VAT', 'الضريبة', 'I11'], ['After Tax', 'بعد الضريبة', 'I11'], ['Due', 'المستحق', 'I11']].map(([en, ar, c]) => ifData(c!, en!, ar!))]),
    S.cells(9, 15, [[['VAT Treatment', 'المعاملة الضريبية', 'P11'], ['Invoices', 'الفواتير', 'P11'], ['Before Tax', 'قبل الضريبة', 'P11'], ['VAT', 'الضريبة', 'P11'], ['After Tax', 'بعد الضريبة', 'P11']].map(([en, ar, c]) => ifData(c!, en!, ar!))]),
    S.cells(9, 21, [[['Payment Status', 'حالة الدفع', 'V11'], ['Invoices', 'الفواتير', 'V11'], ['After Tax', 'بعد الضريبة', 'V11'], ['Paid', 'المدفوع', 'V11'], ['Due', 'المستحق', 'V11']].map(([en, ar, c]) => ifData(c!, en!, ar!))]),
    S.cells(9, 27, [[['Item', 'البند', 'AB11'], ['Amount', 'المبلغ', 'AB11']].map(([en, ar, c]) => ifData(c!, en!, ar!))]),
    S.cells(10, 8, [[supplierBlock]]), S.cells(10, 15, [[treatBlock]]), S.cells(10, 21, [[payBlock]]), S.cells(10, 27, [[reconBlock]]),
    S.cells(22, 8, [[footerLine]]),
    ...lookups(S),
    S.fmt(0, 1, 8, 40, { textFormat: { bold: true, fontSize: 14 } }, 'textFormat'), S.fmt(3, 4, 8, 40, { textFormat: { bold: true } }, 'textFormat'),
    S.fmt(6, 7, 8, 16, { numberFormat: NUM }, 'numberFormat'), S.fmt(6, 7, 8, 9, { numberFormat: INT }, 'numberFormat'),
    ...BLOCKS.flatMap(([a, b]) => [S.fmt(8, 9, a, b, { textFormat: { bold: true, fontSize: 11 } }, 'textFormat'), S.fmt(10, 22, a, b, { numberFormat: NUM }, 'numberFormat')]),
    S.fmt(10, 22, 9, 10, { numberFormat: INT }, 'numberFormat'), S.fmt(10, 22, 16, 17, { numberFormat: INT }, 'numberFormat'), S.fmt(10, 22, 22, 23, { numberFormat: INT }, 'numberFormat'),
    S.fmt(22, 23, 8, 20, { textFormat: { italic: true, foregroundColor: GREY } }, 'textFormat'),
    S.rule(5, 6, 8, 16, '=I6<>""', { backgroundColor: INK, textFormat: { bold: true, foregroundColor: WHITE } }),
    S.rule(6, 7, 8, 16, '=I7<>""', { backgroundColor: GREEN, textFormat: { bold: true } }),
    ...BLOCKS.map(([a, b]) => S.rule(9, 10, a, b, `=${colLetter(a)}10<>""`, { backgroundColor: INK, textFormat: { bold: true, foregroundColor: WHITE } })),
    S.hide(0, 8), S.width(8, 40, 135), S.hide(40, 55),
  ];
  const requests = [...ctrlRequests, ...reportRequests, ...summRequests];
  await sheetsCall(user, `${path}:batchUpdate`, { requests });
  // readback: the first rows of every formula block must not be an error value
  const chk = await sheetsCall(user, `${path}/values:batchGet?ranges=${encodeURIComponent(`'${SUMM_TITLE}'!I1:P7`)}&ranges=${encodeURIComponent(`'${REPORT_TITLE}'!I9:N12`)}&valueRenderOption=UNFORMATTED_VALUE`);
  const bad = JSON.stringify(chk['valueRanges'] ?? []).match(/#(REF!|ERROR!|VALUE!|N\/A|DIV\/0!|NAME\?)/);
  if (bad) throw new SheetsError(`${REPORT_TITLE} formulas failed readback (${bad[0]}).`, 502);
}
