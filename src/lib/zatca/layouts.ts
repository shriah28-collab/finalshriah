// A4 human-readable layout for ZATCA documents. The 88mm option is the existing "80mm by AM" (not here).
// No calculations here — values come only from the stored record. Appearance settings are display-only.
import QRCode from "qrcode";
import { fmt, STATUS_LABEL, type ZatcaInvoiceRecord } from "./engine";
import type { SharedInvoiceSettings, ColPref } from "@/lib/invoice-shared-settings";

/** Live presentation from Shared Invoice Settings. Never changes amounts, QR, XML or legal seller data. */
export type A4Live = {
  st: SharedInvoiceSettings;
  /** Account balance (informational, not part of the tax total). */
  balance?: { previous: number; current: number; outstanding: number } | null;
  /** Per line no → product display info. */
  info?: Map<number, { sku?: string; description?: string }>;
};

export type A4Display = {
  show_logo?: boolean; show_name_ar?: boolean; show_phone?: boolean; show_email?: boolean; show_website?: boolean;
  col_unit?: boolean; col_taxable?: boolean; col_vat_pct?: boolean; col_vat?: boolean;
  qr_position?: "left" | "right"; footer_text?: string; show_signature?: boolean; show_stamp?: boolean;
  show_bank?: boolean; show_terms?: boolean; show_instructions?: boolean;
};
/** Snapshot stored on each document at issue time, so later setting changes never alter issued documents. */
export type DocDisplay = {
  a4: A4Display; due_date?: string | null; payment_instructions?: string | null;
  bank_name?: string | null; bank_account_name?: string | null; iban?: string | null;
  note?: string | null; terms?: string | null;
  seller_extra?: { phone?: string | null; email?: string | null; website?: string | null; logo_url?: string | null };
};

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const nl = (s: unknown) => esc(s).replace(/\n/g, "<br>");

async function qrUrl(tlv: string | null) {
  if (!tlv) return "";
  try { return await QRCode.toDataURL(tlv, { errorCorrectionLevel: "M", margin: 1, width: 360 }); } catch { return ""; }
}

function titles(r: ZatcaInvoiceRecord) {
  const std = r.invoice_type === "standard";
  const map = {
    invoice: std ? ["TAX INVOICE", "فاتورة ضريبية"] : ["SIMPLIFIED TAX INVOICE", "فاتورة ضريبية مبسطة"],
    credit: std ? ["TAX CREDIT NOTE", "إشعار دائن"] : ["SIMPLIFIED CREDIT NOTE", "إشعار دائن مبسط"],
    debit: std ? ["TAX DEBIT NOTE", "إشعار مدين"] : ["SIMPLIFIED DEBIT NOTE", "إشعار مدين مبسط"],
  } as const;
  return map[r.doc_type];
}

const addr = (o: any) => [o.building_no, o.street, o.district, o.city, o.postal_code].filter(Boolean).join(", ");
const dt = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString("en-GB")} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`; };

export async function buildA4Html(r: ZatcaInvoiceRecord & { display?: DocDisplay | null }, originalNumber?: string, fallback?: DocDisplay, live?: A4Live) {
  const disp: DocDisplay = (r.display as DocDisplay) ?? fallback ?? { a4: {} };
  const L = live?.st;
  const a = { show_logo: true, show_name_ar: true, show_phone: true, show_email: true, col_unit: true, col_taxable: true, col_vat_pct: true, col_vat: true, qr_position: "left", show_bank: true, show_terms: true, show_instructions: true, ...disp.a4,
    ...(L ? {
      show_phone: L.footer_show_phone, show_email: L.footer_show_email, show_website: L.footer_show_website,
      show_bank: L.show_footer && L.footer_show_bank, show_terms: L.show_footer && L.footer_show_terms, show_instructions: L.show_footer && L.footer_show_instructions,
      show_signature: L.show_footer && L.footer_show_signature, show_stamp: L.show_footer && L.footer_show_stamp,
      footer_text: L.show_footer ? (L.footer_text ?? "") : "",
    } : {}) } as Required<A4Display>;
  const [en, ar] = titles(r);
  const qr = await qrUrl(r.qr_tlv);
  const s = r.seller, b = r.buyer, t = r.totals;
  const ex = { ...(s as any), ...(disp.seller_extra ?? {}) };
  const contact = [a.show_phone && ex.phone, a.show_email && ex.email, a.show_website && ex.website].filter(Boolean).map(esc).join(" · ");
  // Name, quantity and line total are always shown; other columns are optional display.
  const inf = (l: any) => live?.info?.get(l.no) ?? {};
  const DEF: Record<string, [string, string, (l: any) => string]> = {
    no: ["c", "#", (l) => String(l.no)],
    name: ["", "Item / الصنف", (l) => `${esc(l.name)}${l.free_qty ? `<div class="free">+${l.free_qty} free</div>` : ""}`],
    sku: ["", "SKU", (l) => esc(inf(l).sku ?? "—")],
    description: ["", "Description", (l) => esc(inf(l).description ?? "")],
    qty: ["c", "Qty / الكمية", (l) => (l.by_amount ? "—" : String(l.qty - l.free_qty))],
    unit: ["c", "Unit", (l) => esc(l.unit ?? "")],
    unit_price: ["r", "Unit price (excl.)", (l) => fmt(l.unit_price_excl)],
    discount: ["r", "Discount", () => "0.00"],
    taxable: ["r", "Taxable / الخاضع", (l) => fmt(l.net)],
    vat_pct: ["c", "VAT %", (l) => `${l.vat_rate}%`],
    vat: ["r", "VAT / الضريبة", (l) => fmt(l.vat)],
    total: ["r b", "Total (incl.) / الإجمالي", (l) => fmt(l.total)],
  };
  // Name, quantity and line total are always shown; other columns are optional display.
  const prefs: ColPref[] = L?.a4_columns ?? [
    { key: "no", on: true }, { key: "name", on: true }, { key: "qty", on: true }, { key: "unit_price", on: a.col_unit }, { key: "taxable", on: a.col_taxable },
    { key: "vat_pct", on: a.col_vat_pct }, { key: "vat", on: a.col_vat }, { key: "total", on: true },
  ];
  const cols: [boolean, string, string, (l: any) => string][] = prefs.filter((p) => DEF[p.key]).map((p) => [p.on || ["name", "qty", "total"].includes(p.key), ...DEF[p.key]]);
  const shown = cols.filter((c) => c[0]);
  const head = shown.map(([, c, h]) => `<th class="${c.split(" ")[0]}">${h}</th>`).join("");
  const rows = r.lines.map((l) => `<tr>${shown.map(([, c, , f], i) => `<td class="${c}${shown[i][2].startsWith("Item") ? " nm" : ""}">${f(l)}</td>`).join("")}</tr>`).join("");
  const logo = a.show_logo && ex.logo_url ? `<img class="logo" src="${esc(ex.logo_url)}" alt="">` : "";
  const qrBlock = `<div class="qr">${qr ? `<img src="${qr}" alt="QR">` : ""}<div class="st">${esc(STATUS_LABEL[r.zatca_status] ?? r.zatca_status)}${r.validation?.signed ? "" : " · QR without digital signature"}</div></div>`;
  const totals = `<div class="tot box" style="padding:0">
      <div class="kv"><span>Total (excl. VAT) / الإجمالي غير شامل الضريبة</span><b>${fmt(t.line_net)}</b></div>
      ${t.discount ? `<div class="kv"><span>Discount / خصم</span><b>-${fmt(t.discount)}</b></div>` : ""}
      <div class="kv"><span>Taxable amount / المبلغ الخاضع للضريبة</span><b>${fmt(t.taxable)}</b></div>
      <div class="kv"><span>VAT 15% / ضريبة القيمة المضافة</span><b>${fmt(t.vat)}</b></div>
      ${t.rounding ? `<div class="kv"><span>Rounding / التقريب</span><b>${fmt(t.rounding)}</b></div>` : ""}
      <div class="kv g"><span>${r.doc_type === "invoice" ? "Total SAR / الإجمالي" : "Total adjustment SAR / إجمالي التعديل"}</span><span>${fmt(t.total)}</span></div>
      ${r.doc_type === "invoice" ? `<div class="kv"><span>Paid / المدفوع</span><b>${fmt(t.paid)}</b></div><div class="kv"><span>Due / المتبقي</span><b>${fmt(t.due)}</b></div>` : ""}</div>`;
  const bal = r.doc_type === "invoice" && L?.show_old_balance && live?.balance ? `<div class="box" style="margin-top:4mm;page-break-inside:avoid">
      <h4>Customer account / حساب العميل</h4>
      <div class="kv"><span>${esc(L.old_balance_label)} / الرصيد السابق</span><b>${fmt(Math.round(live.balance.previous * 100))}</b></div>
      <div class="kv"><span>Current Invoice / الفاتورة الحالية</span><b>${fmt(t.total)}</b></div>
      ${L.show_total_outstanding ? `<div class="kv"><span>${esc(L.outstanding_label)} / إجمالي المستحق</span><b>${fmt(Math.round(live.balance.outstanding * 100))}</b></div>` : ""}
      <div class="mut" style="margin-top:1mm">Account information only — not part of this tax invoice's taxable amount or VAT.</div></div>` : "";
  const bank = a.show_bank && (disp.bank_name || disp.iban) ? `<div><b>Bank / البنك:</b> ${esc(disp.bank_name)}${disp.bank_account_name ? ` · ${esc(disp.bank_account_name)}` : ""}${disp.iban ? ` · IBAN ${esc(disp.iban)}` : ""}</div>` : "";
  const footer = [
    disp.note ? `<div>${nl(disp.note)}</div>` : "",
    a.show_instructions && disp.payment_instructions ? `<div><b>Payment / الدفع:</b> ${nl(disp.payment_instructions)}</div>` : "",
    bank,
    a.show_terms && disp.terms ? `<div><b>Terms / الشروط:</b> ${nl(disp.terms)}</div>` : "",
    a.footer_text ? `<div class="ft">${nl(a.footer_text)}</div>` : "",
  ].join("");
  const sign = a.show_signature || a.show_stamp ? `<div class="sig">${a.show_signature ? `<div>Signature / التوقيع</div>` : ""}${a.show_stamp ? `<div>Stamp / الختم</div>` : ""}</div>` : "";

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.invoice_number)}</title><style>
  @page{size:A4 portrait;margin:12mm 12mm 18mm;@bottom-center{content:"${esc(r.invoice_number)} · Page " counter(page) " of " counter(pages);font-size:8pt;color:#555}}
  *{box-sizing:border-box}body{margin:0;font-family:Arial,"Noto Sans Arabic",sans-serif;color:#111;font-size:9.5pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .hd{display:flex;justify-content:space-between;gap:6mm;border-bottom:2px solid #111;padding-bottom:4mm;align-items:flex-start}
  .logo{max-height:20mm;max-width:40mm;object-fit:contain}
  .hd .ar{direction:rtl;text-align:right}.big{font-size:15pt;font-weight:800}.mut{color:#555;font-size:8.5pt;line-height:1.5}
  .ttl{text-align:center;margin:4mm 0;font-size:14pt;font-weight:800;letter-spacing:.5px}.ttl span{display:block;font-size:12pt;direction:rtl}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:4mm}.box{border:1px solid #ccc;border-radius:2mm;padding:3mm}
  .box h4{margin:0 0 1.5mm;font-size:9pt;text-transform:uppercase;color:#444}.kv{display:flex;justify-content:space-between;gap:3mm}
  table{width:100%;border-collapse:collapse;margin-top:4mm;table-layout:auto}thead{display:table-header-group}tr{page-break-inside:avoid;break-inside:avoid}
  th{background:#111;color:#fff;padding:2mm;font-size:8.5pt;text-align:left}td{padding:1.8mm 2mm;border-bottom:1px solid #ddd;vertical-align:top}
  .c{text-align:center}.r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.b{font-weight:700}.nm{word-break:break-word;overflow-wrap:anywhere;unicode-bidi:plaintext}.free{color:#0a7;font-size:8pt}
  .end{display:grid;grid-template-columns:${a.qr_position === "right" ? "75mm 1fr" : "1fr 75mm"};gap:6mm;margin-top:5mm;page-break-inside:avoid;break-inside:avoid}
  .tot .kv{padding:1.5mm 3mm;border-bottom:1px solid #eee}.tot .g{background:#111;color:#fff;font-weight:800;font-size:11pt}
  .qr{${a.qr_position === "right" ? "text-align:right" : ""}}.qr img{width:34mm;height:34mm}.st{font-size:8pt;color:#a60;margin-top:2mm}
  .foot{margin-top:5mm;font-size:8.5pt;color:#333;line-height:1.5;border-top:1px solid #ddd;padding-top:3mm;break-inside:avoid}.foot>div{margin-bottom:1.5mm}.ft{color:#555;text-align:center}
  .sig{display:flex;gap:10mm;margin-top:8mm;break-inside:avoid}.sig>div{flex:1;border-top:1px solid #111;padding-top:1.5mm;text-align:center;font-size:8.5pt;margin-top:14mm}
  </style></head><body>
  <div class="hd"><div style="display:flex;gap:4mm">${logo}<div><div class="big">${esc(s.legal_name)}</div><div class="mut">${esc(addr(s))}<br>VAT: <b>${esc(s.vat_number)}</b>${s.cr_number ? ` · CR: ${esc(s.cr_number)}` : ""}${contact ? `<br>${contact}` : ""}</div></div></div>
  <div class="ar">${a.show_name_ar && s.legal_name_ar ? `<div class="big">${esc(s.legal_name_ar)}</div>` : ""}<div class="mut">الرقم الضريبي: ${esc(s.vat_number)}</div></div></div>
  <div class="ttl">${en}<span>${ar}</span></div>
  ${r.doc_type !== "invoice" ? `<div class="box" style="margin-bottom:4mm;border-color:#111"><div class="kv"><span>Original invoice / الفاتورة الأصلية</span><b>${esc(originalNumber ?? "")}</b></div><div class="kv"><span>Reason / السبب</span><b>${esc(r.note_reason ?? "")}</b></div></div>` : ""}
  <div class="grid">
    <div class="box"><h4>${r.doc_type === "invoice" ? "Invoice / الفاتورة" : "Note / الإشعار"}</h4>
      <div class="kv"><span>Number</span><b>${esc(r.invoice_number)}</b></div>
      <div class="kv"><span>Issue date</span><b>${dt(r.issued_at)}</b></div>
      ${r.supply_date ? `<div class="kv"><span>Supply date</span><b>${esc(r.supply_date)}</b></div>` : ""}
      ${r.doc_type === "invoice" && disp.due_date ? `<div class="kv"><span>Due date</span><b>${esc(disp.due_date)}</b></div>` : ""}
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
  <table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>
  <div class="end">${a.qr_position === "right" ? totals + qrBlock : qrBlock + totals}</div>
  ${bal}
  ${footer ? `<div class="foot">${footer}</div>` : ""}${sign}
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
