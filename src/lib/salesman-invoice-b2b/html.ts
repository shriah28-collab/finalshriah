// Salesman B2B Tax Invoice — 80mm HTML builder.
// Mirrors the ORIGINAL Wholesale am80 receipt layout exactly.
// Only adds the minimum B2B fields:
//   • Title: "TAX INVOICE" / "فاتورة ضريبية"
//   • Seller CR line in header
//   • Customer VAT (below mobile)
//   • Customer CR (if available)
//   • Short invoice number is provided by caller (SM-000001)
//   • ZATCA Phase-2 QR (same position as original)

import QRCode from "qrcode";
import { zatcaV2TlvBase64, toIsoTimestamp } from "@/lib/invoice-v2/zatca-qr";
import { SALESMAN_B2B_COMPANY } from "./types";
import type { SalesmanB2BCompany, SalesmanB2BInvoice } from "./types";
import { amountInWordsEnSAR, amountInWordsArSAR } from "./words";

const WIDTH_PX = 302;
const PAD_PX = 10;
const FONT_MAIN = 'Inter, Roboto, Arial, sans-serif';
const FONT_AR = 'Cairo, Tajawal, "Noto Sans Arabic", sans-serif';

const money = (n: number) => (Number.isFinite(n) ? n : 0).toFixed(2);
const esc = (s: string) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c] as string));

async function qrPng(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: "M", margin: 1, width: 360,
    color: { dark: "#000000", light: "#ffffff" },
  });
}

function splitNameAr(raw: string): { en: string; ar?: string } {
  if (!raw) return { en: "" };
  const s = String(raw);
  const m = s.match(/^(.*?)\s*[|/\n،]\s*(.+)$/);
  if (m) {
    const a = m[1].trim(); const b = m[2].trim();
    if (/[\u0600-\u06FF]/.test(b)) return { en: a, ar: b };
    if (/[\u0600-\u06FF]/.test(a)) return { en: b, ar: a };
  }
  return { en: s };
}

function computeTotals(items: SalesmanB2BInvoice["items"]) {
  let subtotal = 0, discount = 0, taxable = 0, vat = 0;
  for (const it of items) {
    const gross = it.qty * it.unitPriceExVat;
    const d = it.discount ?? 0;
    const tax = Math.max(0, gross - d);
    const v = tax * (it.vatRate / 100);
    subtotal += gross; discount += d; taxable += tax; vat += v;
  }
  return { subtotal, discount, taxable, vat, total: taxable + vat };
}

export async function buildSalesmanB2BNode(
  inv: SalesmanB2BInvoice,
  company: SalesmanB2BCompany = SALESMAN_B2B_COMPANY,
): Promise<{ node: HTMLDivElement; widthPx: number; heightPx: number; qrDataUrl: string }> {
  const t = computeTotals(inv.items);
  const iso = toIsoTimestamp(inv.timestamp);
  const qrDataUrl = await qrPng(zatcaV2TlvBase64({
    sellerName: company.name,
    vatNumber: company.vatNumber,
    isoTimestamp: iso,
    totalInclVat: money(t.total),
    vatAmount: money(t.vat),
  }));

  const prev = inv.previousDue ?? 0;
  const paid = inv.paidAmount ?? 0;
  const newDue = inv.newDue ?? Math.max(0, prev + t.total - paid);

  const itemsHtml = inv.items.map((it) => {
    const { en, ar } = splitNameAr(it.name);
    const gross = it.qty * it.unitPriceExVat;
    const d = it.discount ?? 0;
    const lineTotal = Math.max(0, gross - d);
    return `
      <div class="am-item">
        <div class="am-item-name">${esc(en || "—")}</div>
        ${ar ? `<div class="am-item-name-ar">${esc(ar)}</div>` : ""}
        <table class="am-item-row">
          <colgroup>
            <col style="width:46%"><col style="width:16%"><col style="width:18%"><col style="width:20%">
          </colgroup>
          <tbody><tr>
            <td></td>
            <td class="num c qty-col">${Number(it.qty).toFixed(2)}</td>
            <td class="num r rate-col">${money(it.unitPriceExVat)}</td>
            <td class="num r b total-col">${money(lineTotal)}</td>
          </tr></tbody>
        </table>
      </div>
      <div class="am-divider-dashed"></div>
    `;
  }).join("");

  const node = document.createElement("div");
  node.setAttribute("data-am80-root", "true");
  node.className = "am80-receipt";
  node.dir = "ltr";
  node.innerHTML = `
<style>
  .am80-receipt {
    width: ${WIDTH_PX}px; box-sizing: border-box; background: #fff; color: #000;
    font-family: ${FONT_MAIN}; font-size: 12.5px; line-height: 1.4; padding: ${PAD_PX}px;
    -webkit-font-smoothing: antialiased; text-rendering: geometricPrecision;
    font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1, "lnum" 1;
  }
  .am80-receipt * { box-sizing: border-box; }
  .am80-receipt .ar { font-family: ${FONT_AR}; direction: rtl; }
  .am80-receipt .c { text-align: center; }
  .am80-receipt .r { text-align: right; }
  .am80-receipt .l { text-align: left; }
  .am80-receipt .b { font-weight: 700; }
  .am80-receipt .num { font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1, "lnum" 1; }
  .am80-receipt .am-divider { border: 0; border-top: 1px solid #000; margin: 6px 0; }
  .am80-receipt .am-divider-dashed { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
  .am80-receipt .am-title { text-align: center; font-weight: 700; font-size: 12.5px; letter-spacing: 0.4px; line-height: 1.3; padding: 1px 0; }
  .am80-receipt .am-title.ar { font-size: 12.5px; }
  .am80-receipt .am-header { text-align: center; }
  .am80-receipt .am-header .company-en { font-size: 15px; font-weight: 800; letter-spacing: 0.3px; }
  .am80-receipt .am-header .company-ar { font-size: 14.5px; font-weight: 800; margin-top: 1px; }
  .am80-receipt .am-header .addr { font-size: 11.5px; margin-top: 2px; }
  .am80-receipt .am-info, .am80-receipt .am-summary { width: 100%; border-collapse: collapse; }
  .am80-receipt .am-info td { padding: 2px 0; font-size: 12px; vertical-align: top; }
  .am80-receipt .am-info td.label { padding-bottom: 0; }
  .am80-receipt .am-info td.value { padding-top: 1px; }
  .am80-receipt .am-info td.r { text-align: right; }
  .am80-receipt .am-cols { width: 100%; border-collapse: collapse; font-weight: 700; font-size: 11.5px; letter-spacing: 0.3px; }
  .am80-receipt .am-cols td { padding: 2px 0; vertical-align: top; }
  .am80-receipt .am-cols td.qty-col { padding-left: 4px; }
  .am80-receipt .am-cols td.rate-col { padding-left: 6px; }
  .am80-receipt .am-cols td.total-col { padding-left: 6px; }
  .am80-receipt .am-item-name { font-weight: 700; font-size: 12.5px; word-break: break-word; line-height: 1.3; }
  .am80-receipt .am-item-name-ar { font-family: ${FONT_AR}; direction: rtl; font-size: 12px; font-weight: 600; line-height: 1.4; }
  .am80-receipt .am-item-row { width: 100%; border-collapse: collapse; margin-top: 1px; }
  .am80-receipt .am-item-row td { padding: 1px 0; font-size: 12.5px; }
  .am80-receipt .am-item-row td.qty-col { padding-left: 4px; }
  .am80-receipt .am-item-row td.rate-col { padding-left: 6px; }
  .am80-receipt .am-item-row td.total-col { padding-left: 6px; }
  .am80-receipt .am-summary td { padding: 2px 0; font-size: 12.5px; vertical-align: top; }
  .am80-receipt .am-summary td.r { text-align: right; }
  .am80-receipt .am-summary .grand td { font-size: 13.5px; font-weight: 800; padding-top: 4px; padding-bottom: 4px; border-top: 1px solid #000; border-bottom: 1px solid #000; }
  .am80-receipt .am-words { font-size: 11px; font-style: italic; text-align: center; margin: 4px 0; line-height: 1.4; }
  .am80-receipt .am-words .ar { font-style: normal; font-size: 11px; display: block; margin-top: 1px; }
  .am80-receipt .am-qr { text-align: center; margin: 6px 0 4px; }
  .am80-receipt .am-qr img { width: 130px; height: 130px; display: inline-block; }
  .am80-receipt .am-qr .label { font-size: 9.5px; margin-top: 2px; letter-spacing: 0.4px; }
  .am80-receipt .am-qr .label .ar { display: inline; margin-left: 4px; font-size: 9.5px; }
  .am80-receipt .am-footer { text-align: center; margin-top: 4px; }
  .am80-receipt .am-footer .ty { font-size: 13px; font-weight: 800; letter-spacing: 0.5px; }
  .am80-receipt .am-footer .ty-ar { font-size: 13px; font-weight: 800; }
  .am80-receipt .am-footer .visit { font-size: 11.5px; margin-top: 1px; }
</style>

<!-- HEADER -->
<div class="am-header">
  ${company.logoDataUrl ? `<img src="${company.logoDataUrl}" alt="logo" style="max-width:120px;max-height:60px;margin-bottom:2px;" />` : ""}
  <div class="company-ar ar">${esc(company.name)}</div>
  <div class="company-en">${esc(company.name)}</div>
  <div class="addr ar">${esc(company.address)}</div>
  <div class="addr">${esc(company.address)}</div>
  <div class="addr">Mobile / <span class="ar">رقم الجوال</span>: ${esc(company.phone)}</div>
  <div class="addr">VAT / <span class="ar">الرقم الضريبي</span>: ${esc(company.vatNumber)}</div>
  ${company.crNumber ? `<div class="addr">CR / <span class="ar">السجل التجاري</span>: ${esc(company.crNumber)}</div>` : ""}
</div>

<hr class="am-divider" />
<div class="am-title">TAX INVOICE</div>
<div class="am-title ar">فاتورة ضريبية</div>
<hr class="am-divider" />

<!-- INVOICE INFO -->
<table class="am-info">
  <tbody>
    <tr>
      <td class="l label">Invoice # / <span class="ar">رقم الفاتورة</span>:</td>
      <td class="r label">Pay / <span class="ar">الدفع</span>:</td>
    </tr>
    <tr>
      <td class="l value"><b>${esc(String(inv.invoiceNumber))}</b></td>
      <td class="r value"><b>${esc(inv.paymentMethod || "—")}</b></td>
    </tr>
    <tr>
      <td class="l label">Date / <span class="ar">التاريخ</span>:</td>
      <td class="r label">Time / <span class="ar">الوقت</span>:</td>
    </tr>
    <tr>
      <td class="l value">${esc(inv.date)}</td>
      <td class="r value">${esc(new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}</td>
    </tr>
    <tr>
      <td class="l label" colspan="2">Customer / <span class="ar">العميل</span>:</td>
    </tr>
    <tr>
      <td class="l value" colspan="2"><b>${esc(inv.customer.name || "Walk-in")}</b></td>
    </tr>
    ${inv.customer.mobile ? `<tr><td class="l label" colspan="2">Mobile / <span class="ar">الجوال</span>:</td></tr><tr><td class="l value" colspan="2">${esc(inv.customer.mobile)}</td></tr>` : ""}
    ${inv.customer.vatNumber ? `<tr><td class="l label" colspan="2">Cust. VAT / <span class="ar">الرقم الضريبي للعميل</span>:</td></tr><tr><td class="l value" colspan="2">${esc(inv.customer.vatNumber)}</td></tr>` : ""}
    ${inv.customer.crNumber ? `<tr><td class="l label" colspan="2">Cust. CR / <span class="ar">السجل التجاري للعميل</span>:</td></tr><tr><td class="l value" colspan="2">${esc(inv.customer.crNumber)}</td></tr>` : ""}
  </tbody>
</table>

<hr class="am-divider" />

<!-- PRODUCT TABLE -->
<table class="am-cols">
  <colgroup>
    <col style="width:46%"><col style="width:16%"><col style="width:18%"><col style="width:20%">
  </colgroup>
  <tbody><tr>
    <td class="l">Item<br/><span class="ar" style="font-size:10px;">الصنف</span></td>
    <td class="c qty-col">QTY<br/><span class="ar" style="font-size:10px;">الكمية</span></td>
    <td class="r rate-col">RATE<br/><span class="ar" style="font-size:10px;">السعر</span></td>
    <td class="r total-col">TOTAL<br/><span class="ar" style="font-size:10px;">الإجمالي</span></td>
  </tr></tbody>
</table>
<div class="am-divider-dashed"></div>
${itemsHtml || `<div class="am-title">No items / لا توجد أصناف</div><div class="am-divider-dashed"></div>`}

<!-- SUMMARY -->
<table class="am-summary">
  <tbody>
    <tr><td class="l">Subtotal <span class="ar">المجموع الفرعي</span></td><td class="r">SAR ${money(t.subtotal)}</td></tr>
    ${t.discount > 0 ? `<tr><td class="l">Discount <span class="ar">الخصم</span></td><td class="r">- SAR ${money(t.discount)}</td></tr>` : ""}
    <tr><td class="l">VAT 15% <span class="ar">ضريبة القيمة المضافة ١٥٪</span></td><td class="r">SAR ${money(t.vat)}</td></tr>
    <tr class="grand"><td class="l">Grand Total <span class="ar">الإجمالي النهائي</span></td><td class="r">SAR ${money(t.total)}</td></tr>
  </tbody>
</table>

${`
<hr class="am-divider-dashed" />
<table class="am-summary">
  <tbody>
    <tr><td class="l">Old Balance <span class="ar">الرصيد السابق</span></td><td class="r">SAR ${money(prev)}</td></tr>
    <tr><td class="l">Received <span class="ar">المبلغ المستلم</span></td><td class="r">SAR ${money(paid)}</td></tr>
    <tr><td class="l b">New Balance <span class="ar">الرصيد الجديد</span></td><td class="r b">SAR ${money(newDue)}</td></tr>
  </tbody>
</table>
`}


<hr class="am-divider-dashed" />
<div class="am-words">
  Amount in Words: ${esc(amountInWordsEnSAR(t.total))}
  <span class="ar">${esc(amountInWordsArSAR(t.total))}</span>
</div>
<hr class="am-divider-dashed" />

<!-- QR -->
<div class="am-qr">
  <img src="${qrDataUrl}" alt="ZATCA QR" />
  <div class="label">ZATCA QR <span class="ar">رمز الاستجابة السريعة</span></div>
</div>

<hr class="am-divider" />

<!-- FOOTER -->
<div class="am-footer">
  <div class="ty">THANK YOU</div>
  <div class="ty-ar ar">شكراً لكم</div>
  <div class="visit">Visit Again</div>
  <div class="visit ar">نتمنى زيارتكم مرة أخرى</div>
  ${inv.notes ? `<div class="visit" style="margin-top:3px;opacity:0.75;">${esc(inv.notes)}</div>` : ""}
</div>
`;

  const wrapper = document.createElement("div");
  wrapper.style.cssText = `position:fixed;left:-10000px;top:0;width:${WIDTH_PX}px;background:#fff;z-index:0;pointer-events:none;`;
  wrapper.appendChild(node);
  document.body.appendChild(wrapper);
  (node as any).__wrapper = wrapper;

  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 250)));
  try { const f: any = (document as any).fonts; if (f?.ready) await f.ready; } catch {}

  return { node, widthPx: WIDTH_PX, heightPx: node.offsetHeight, qrDataUrl };
}
