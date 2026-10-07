// Human-readable layouts for the SAME ZATCA invoice record: A4 and 88mm.
// No calculations here — values come only from the stored record.
import QRCode from "qrcode";
import { fmt, type ZatcaInvoiceRecord } from "./engine";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function qrUrl(tlv: string | null) {
  if (!tlv) return "";
  try { return await QRCode.toDataURL(tlv, { errorCorrectionLevel: "M", margin: 1, width: 360 }); } catch { return ""; }
}

function titles(r: ZatcaInvoiceRecord) {
  const std = r.invoice_type === "standard";
  const map = {
    invoice: std ? ["Tax Invoice", "فاتورة ضريبية"] : ["Simplified Tax Invoice", "فاتورة ضريبية مبسطة"],
    credit: std ? ["Credit Note", "إشعار دائن"] : ["Simplified Credit Note", "إشعار دائن مبسط"],
    debit: std ? ["Debit Note", "إشعار مدين"] : ["Simplified Debit Note", "إشعار مدين مبسط"],
  } as const;
  return map[r.doc_type];
}

const addr = (o: any) => [o.building_no, o.street, o.district, o.city, o.postal_code].filter(Boolean).join(", ");
const dt = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString("en-GB")} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`; };

export async function buildA4Html(r: ZatcaInvoiceRecord) {
  const [en, ar] = titles(r);
  const qr = await qrUrl(r.qr_tlv);
  const s = r.seller, b = r.buyer, t = r.totals;
  const rows = r.lines.map((l) => `<tr>
    <td class="c">${l.no}</td><td class="nm">${esc(l.name)}${l.free_qty ? `<div class="free">+${l.free_qty} free</div>` : ""}</td>
    <td class="c">${l.qty - l.free_qty}</td><td class="r">${fmt(l.unit_price_excl)}</td><td class="r">${fmt(l.net)}</td>
    <td class="c">${l.vat_rate}%</td><td class="r">${fmt(l.vat)}</td><td class="r b">${fmt(l.total)}</td></tr>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.invoice_number)}</title><style>
  @page{size:A4 portrait;margin:12mm 12mm 16mm}
  *{box-sizing:border-box}body{margin:0;font-family:Arial,"Noto Sans Arabic",sans-serif;color:#111;font-size:9.5pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .hd{display:flex;justify-content:space-between;gap:8mm;border-bottom:2px solid #111;padding-bottom:4mm}
  .hd .ar{direction:rtl;text-align:right}.big{font-size:15pt;font-weight:800}.mut{color:#555;font-size:8.5pt;line-height:1.5}
  .ttl{text-align:center;margin:4mm 0;font-size:14pt;font-weight:800}.ttl span{display:block;font-size:12pt;direction:rtl}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:4mm}.box{border:1px solid #ccc;border-radius:2mm;padding:3mm}
  .box h4{margin:0 0 1.5mm;font-size:9pt;text-transform:uppercase;color:#444}.kv{display:flex;justify-content:space-between;gap:3mm}
  table{width:100%;border-collapse:collapse;margin-top:4mm}thead{display:table-header-group}tr{page-break-inside:avoid;break-inside:avoid}
  th{background:#111;color:#fff;padding:2mm;font-size:8.5pt;text-align:left}td{padding:1.8mm 2mm;border-bottom:1px solid #ddd;vertical-align:top}
  .c{text-align:center}.r{text-align:right;font-variant-numeric:tabular-nums}.b{font-weight:700}.nm{word-break:break-word}.free{color:#0a7;font-size:8pt}
  .end{display:grid;grid-template-columns:1fr 75mm;gap:6mm;margin-top:5mm;page-break-inside:avoid;break-inside:avoid}
  .tot .kv{padding:1.5mm 3mm;border-bottom:1px solid #eee}.tot .g{background:#111;color:#fff;font-weight:800;font-size:11pt}
  .qr img{width:34mm;height:34mm}.st{font-size:8pt;color:#a60;margin-top:2mm}
  </style></head><body>
  <div class="hd"><div><div class="big">${esc(s.legal_name)}</div><div class="mut">${esc(addr(s))}<br>VAT: <b>${esc(s.vat_number)}</b>${s.cr_number ? ` · CR: ${esc(s.cr_number)}` : ""}${s.phone ? ` · ${esc(s.phone)}` : ""}</div></div>
  <div class="ar"><div class="big">${esc(s.legal_name_ar)}</div><div class="mut">الرقم الضريبي: ${esc(s.vat_number)}</div></div></div>
  <div class="ttl">${en}<span>${ar}</span></div>
  <div class="grid">
    <div class="box"><h4>Invoice / الفاتورة</h4>
      <div class="kv"><span>Number</span><b>${esc(r.invoice_number)}</b></div>
      <div class="kv"><span>Issue date</span><b>${dt(r.issued_at)}</b></div>
      ${r.supply_date ? `<div class="kv"><span>Supply date</span><b>${esc(r.supply_date)}</b></div>` : ""}
      <div class="kv"><span>Payment</span><b>${esc(r.payment_means ?? "")}</b></div>
      <div class="kv"><span>UUID</span><span style="font-size:7pt">${esc(r.uuid)}</span></div></div>
    <div class="box"><h4>Customer / العميل</h4>
      <div class="kv"><span>Name</span><b>${esc(b.name)}</b></div>
      ${b.name_ar ? `<div class="kv"><span>الاسم</span><b>${esc(b.name_ar)}</b></div>` : ""}
      ${b.mobile ? `<div class="kv"><span>Mobile</span><b>${esc(b.mobile)}</b></div>` : ""}
      ${b.vat_number ? `<div class="kv"><span>VAT No.</span><b>${esc(b.vat_number)}</b></div>` : ""}
      ${b.cr_number ? `<div class="kv"><span>CR No.</span><b>${esc(b.cr_number)}</b></div>` : ""}
      ${addr(b) ? `<div class="kv"><span>Address</span><b style="text-align:right">${esc(addr(b))}</b></div>` : ""}</div>
  </div>
  <table><thead><tr><th class="c">#</th><th>Item / الصنف</th><th class="c">Qty</th><th class="r">Unit (excl.)</th><th class="r">Taxable</th><th class="c">VAT %</th><th class="r">VAT</th><th class="r">Total (incl.)</th></tr></thead>
  <tbody>${rows}</tbody></table>
  <div class="end"><div>
    <div class="qr">${qr ? `<img src="${qr}" alt="QR">` : ""}</div>
    <div class="st">${r.zatca_status === "not_submitted" ? "Not yet reported/cleared with ZATCA" : esc(r.zatca_status)}</div></div>
    <div class="tot box" style="padding:0">
      <div class="kv"><span>Total (excl. VAT) / الإجمالي غير شامل</span><b>${fmt(t.line_net)}</b></div>
      ${t.discount ? `<div class="kv"><span>Discount / خصم</span><b>-${fmt(t.discount)}</b></div>` : ""}
      <div class="kv"><span>Taxable amount / المبلغ الخاضع</span><b>${fmt(t.taxable)}</b></div>
      <div class="kv"><span>VAT 15% / ضريبة القيمة المضافة</span><b>${fmt(t.vat)}</b></div>
      <div class="kv g"><span>Total SAR / الإجمالي</span><span>${fmt(t.total)}</span></div>
      <div class="kv"><span>Paid / المدفوع</span><b>${fmt(t.paid)}</b></div>
      <div class="kv"><span>Due / المتبقي</span><b>${fmt(t.due)}</b></div></div></div>
  </body></html>`;
}

export async function build88Html(r: ZatcaInvoiceRecord) {
  const [en, ar] = titles(r);
  const qr = await qrUrl(r.qr_tlv);
  const s = r.seller, b = r.buyer, t = r.totals;
  const rows = r.lines.map((l) => `<div class="ln"><div class="nm">${l.no}. ${esc(l.name)}</div>
    <div class="kv"><span>${l.qty - l.free_qty}${l.free_qty ? ` (+${l.free_qty} free)` : ""} × ${fmt(Math.round(l.total / Math.max(1, l.qty - l.free_qty)))}</span><b>${fmt(l.total)}</b></div></div>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.invoice_number)}</title><style>
  @page{size:88mm auto;margin:3mm}*{box-sizing:border-box}
  body{margin:0;width:82mm;font-family:Arial,"Noto Sans Arabic",sans-serif;font-size:9pt;color:#000}
  .c{text-align:center}.big{font-size:12pt;font-weight:800}.ar{direction:rtl}.hr{border-top:1px dashed #000;margin:2mm 0}
  .kv{display:flex;justify-content:space-between;gap:2mm}.ln{padding:1mm 0;border-bottom:1px dotted #999;break-inside:avoid}.nm{font-weight:700;word-break:break-word}
  .g{font-size:11pt;font-weight:800}img{width:38mm;height:38mm;display:block;margin:2mm auto}
  </style></head><body>
  <div class="c"><div class="big">${esc(s.legal_name)}</div><div class="ar">${esc(s.legal_name_ar)}</div>
  <div>VAT: ${esc(s.vat_number)}</div>${addr(s) ? `<div>${esc(addr(s))}</div>` : ""}</div>
  <div class="hr"></div><div class="c"><b>${en}</b><div class="ar">${ar}</div></div><div class="hr"></div>
  <div class="kv"><span>No.</span><b>${esc(r.invoice_number)}</b></div>
  <div class="kv"><span>Date</span><b>${dt(r.issued_at)}</b></div>
  <div class="kv"><span>Customer</span><b>${esc(b.name)}</b></div>
  ${b.vat_number ? `<div class="kv"><span>Cust. VAT</span><b>${esc(b.vat_number)}</b></div>` : ""}
  <div class="hr"></div>${rows}<div class="hr"></div>
  <div class="kv"><span>Total excl. VAT</span><b>${fmt(t.line_net)}</b></div>
  ${t.discount ? `<div class="kv"><span>Discount</span><b>-${fmt(t.discount)}</b></div>` : ""}
  <div class="kv"><span>VAT 15%</span><b>${fmt(t.vat)}</b></div>
  <div class="kv g"><span>TOTAL SAR</span><span>${fmt(t.total)}</span></div>
  <div class="kv"><span>Paid</span><b>${fmt(t.paid)}</b></div><div class="kv"><span>Due</span><b>${fmt(t.due)}</b></div>
  ${qr ? `<img src="${qr}" alt="QR">` : ""}<div class="c" style="font-size:7.5pt">${esc(r.uuid)}</div>
  </body></html>`;
}

/** Print through a hidden frame (must be called from a click). */
export function printHtml(html: string) {
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const d = f.contentDocument!;
  d.open(); d.write(html); d.close();
  const go = () => { f.contentWindow?.focus(); f.contentWindow?.print(); setTimeout(() => f.remove(), 60000); };
  const imgs = Array.from(d.images);
  if (!imgs.length) setTimeout(go, 200);
  else Promise.all(imgs.map((i) => i.complete ? 0 : new Promise((res) => { i.onload = i.onerror = res; }))).then(() => setTimeout(go, 100));
}
