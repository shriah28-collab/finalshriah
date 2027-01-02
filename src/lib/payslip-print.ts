// Envelope pay slip (115 × 225 mm, landscape). Plain black & white so it prints well.
import { withInlineProbeImg } from "@/lib/capture-fix";
export type PayslipRow = {
  id: string; employee_name: string; iqama: string | null; shop_id: string | null; shop_name: string | null; month: string;
  basic: number; absent_days: number; absence_deduction: number; overtime_hours: number; overtime_amount: number;
  bonus: number; advance_deduction: number; penalty: number; net: number; status: string; pay_method: string | null;
  advance_due_after?: number | null; advance_prev_due?: number | null; employee_id?: string;
  layout?: "manual"; this_due?: number; old_due?: number;
};
export type ShopLite = { id: string; name: string };

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const f = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f0 = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

export function monthLabel(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}
export function payDateLabel(iso: string) {
  const d = new Date(iso + "T00:00:00"); d.setMonth(d.getMonth() + 1, 1);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function manualSlipHtml(p: PayslipRow, shops: ShopLite[]) {
  const box = (s: ShopLite) => {
    const on = s.id === p.shop_id || (!p.shop_id && s.name === p.shop_name);
    return `<div class="shop"><span class="cb">${on ? "&#10003;" : ""}</span>${esc(s.name)}</div>`;
  };
  const row = (l: string, v: number, extra = "") => `<div class="r"><span>${l}${extra}</span><span>${f(v)}</span></div>`;
  const earn = p.basic + p.overtime_amount + p.bonus;
  const thisDue = p.this_due ?? 0, oldDue = p.old_due ?? 0, total = thisDue + oldDue;
  const cut = p.advance_deduction;
  const still = Math.max(0, Math.round((total - cut) * 100) / 100);
  const cols = shops.length > 6 ? 4 : 3;
  return `<section class="page">
  <div class="top"><div><div class="co">ShRiAh Group</div></div>
    <div class="c"><div class="k">Pay slip</div><div class="m">${esc(monthLabel(p.month))}</div></div>
    <div class="rt"><div class="k">Pay date</div><div class="d">${esc(payDateLabel(p.month))}</div></div></div>
  <div class="shops" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${shops.map(box).join("")}</div>
  <div class="who"><div><span class="k">Employee </span><b>${esc(p.employee_name)}</b></div><div><span class="k">Iqama no. </span>${esc(p.iqama || "-")}</div></div>
  <div class="cols3">
    <div class="card fill"><div class="h">Earnings</div>${row("Basic salary", p.basic)}${row("Overtime", p.overtime_amount)}${row("Bonus", p.bonus)}<div class="t"><span>Total</span><span>${f(earn)}</span></div></div>
    <div class="card fill"><div class="h">Deduction</div>${row("This month due", thisDue)}${row("Old due", oldDue)}<div class="r" style="font-weight:700"><span>Total due</span><span>${f(total)}</span></div>${row("Deduction from total due", cut).replace("<span>" + f(cut) + "</span>", "<span>&minus; " + f(cut) + "</span>")}<div class="t"><span>Advance still due</span><span>${f(still)}</span></div></div>
    <div class="net"><div class="k">Cash in envelope</div><div class="v">SAR ${f0(p.net)}</div><div class="k">${f0(earn)} &minus; ${f0(cut)}</div></div>
  </div>
  <div class="rem">Remarks:</div>
  <div class="sig"><div><i></i>Employee signature</div><div><i></i>Manager signature</div></div>
</section>`;
}

function slipHtml(p: PayslipRow, shops: ShopLite[]) {
  if (p.layout === "manual") return manualSlipHtml(p, shops);
  const box = (s: ShopLite) => {
    const on = s.id === p.shop_id || (!p.shop_id && s.name === p.shop_name);
    return `<div class="shop"><span class="cb">${on ? "&#10003;" : ""}</span>${esc(s.name)}</div>`;
  };
  const row = (l: string, v: number, extra = "") => `<div class="r"><span>${l}${extra}</span><span>${f(v)}</span></div>`;
  const earn = p.basic + p.overtime_amount + p.bonus;
  const ded = p.absence_deduction + p.advance_deduction + p.penalty;
  const cols = shops.length > 6 ? 4 : 3;
  const after = p.advance_due_after;
  const prev = p.advance_prev_due ?? (after != null ? after + p.advance_deduction : null);
  const acct = after != null && prev != null
    ? `<div class="card acct"><div class="h">Advance account</div>${row("Previous due", prev)}${row("Deducted now", p.advance_deduction)}<div class="t"><span>Still due</span><span>${f(after)}</span></div></div>` : "";
  return `<section class="page">
  <div class="top"><div><div class="co">ShRiAh Group</div></div>
    <div class="c"><div class="k">Pay slip</div><div class="m">${esc(monthLabel(p.month))}</div></div>
    <div class="rt"><div class="k">Pay date</div><div class="d">${esc(payDateLabel(p.month))}</div></div></div>
  <div class="shops" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${shops.map(box).join("")}</div>
  <div class="who"><div><span class="k">Employee </span><b>${esc(p.employee_name)}</b></div><div><span class="k">Iqama no. </span>${esc(p.iqama || "-")}</div></div>
  <div class="cols">
    <div class="left">
      <div class="card big"><div class="two">
        <div><div class="h">Earnings</div>${row("Basic salary", p.basic)}${row("Overtime", p.overtime_amount, p.overtime_hours ? ` (${f0(p.overtime_hours)} h)` : "")}${row("Bonus", p.bonus)}</div>
        <div><div class="h">Deductions</div>${row("Absence", p.absence_deduction, p.absent_days ? ` (${f0(p.absent_days)} d)` : "")}${row("Advance deducted", p.advance_deduction)}${row("Penalty", p.penalty)}</div>
      </div><div class="tt"><div class="t"><span>Total</span><span>${f(earn)}</span></div><div class="t"><span>Total</span><span>${f(ded)}</span></div></div></div>
      <div class="rem">Remarks:</div>
    </div>
    <div class="right">
      <div class="net"><div class="k">Net pay (${esc(p.pay_method === "bank" ? "bank" : "cash in envelope")})</div><div class="v">SAR ${f0(p.net)}</div><div class="k">${f0(earn)} &minus; ${f0(ded)}</div></div>
      ${acct}
    </div>
  </div>
  <div class="sig"><div><i></i>Employee signature</div><div><i></i>Manager signature</div></div>
</section>`;
}

const SLIP_CSS = `
  .slipwrap *{box-sizing:border-box}
  .slipwrap{font-family:Arial,Helvetica,sans-serif;color:#111}
  .page{width:225mm;height:115mm;padding:8mm 13mm 9mm;display:flex;flex-direction:column;gap:2mm;overflow:hidden}
  .top,.shops,.who,.sig{flex-shrink:0}
  .top{display:flex;justify-content:space-between;align-items:center}
  .co{font-size:16pt;font-weight:700}
  .k{font-size:6.5pt;letter-spacing:.1em;text-transform:uppercase;color:#555}
  .c{text-align:center}.m{font-size:12pt;font-weight:700}.rt{text-align:right}.d{font-size:10pt;font-weight:600}
  .shops{display:grid;gap:1.6mm 2mm}
  .shop{position:relative;height:5.8mm;border:.25mm solid #888;border-radius:1.2mm;padding:0 1.5mm 0 7mm;font-size:8pt;line-height:5.3mm;white-space:nowrap;overflow:hidden}
  .cb{position:absolute;left:1.8mm;top:.95mm;width:3.4mm;height:3.4mm;border:.35mm solid #111;border-radius:.7mm;text-align:center;font-size:7pt;font-weight:700;line-height:3mm}
  .who{display:grid;grid-template-columns:1fr 1fr;border:.25mm solid #888;border-radius:1.2mm;font-size:9.5pt}
  .who>div{padding:1.2mm 2.4mm}.who>div:first-child{border-right:.25mm solid #888}
  .cols{display:grid;grid-template-columns:1.7fr 1fr;gap:3mm;flex:1;min-height:0}
  .left,.right{display:flex;flex-direction:column;gap:2mm;min-height:0}
  .card{border:.25mm solid #888;border-radius:1.2mm;display:flex;flex-direction:column;font-size:8.5pt;overflow:hidden}
  .big{flex:1;min-height:0}
  .two{display:grid;grid-template-columns:1fr 1fr;flex:1;min-height:0}
  .two>div{display:flex;flex-direction:column}.two>div:first-child{border-right:.25mm solid #888}
  .two>div .r{flex:1 1 0;min-height:0;padding-top:0;padding-bottom:0;align-items:center}
  .tt{display:grid;grid-template-columns:1fr 1fr;border-top:.25mm solid #888}.tt .t{border-top:0}.tt .t:first-child{border-right:.25mm solid #888}
  .h{background:#eee;padding:1mm 2.4mm;font-size:6.5pt;font-weight:700;letter-spacing:.1em;text-transform:uppercase;border-bottom:.25mm solid #888}
  .r{display:flex;justify-content:space-between;padding:1.3mm 2.4mm;border-bottom:.2mm solid #bbb}
  .t{display:flex;justify-content:space-between;padding:1.3mm 2.4mm;background:#eee;border-top:.25mm solid #888;font-weight:700}
  .rem{border:.25mm solid #888;border-radius:1.2mm;height:8mm;flex-shrink:0;display:flex;align-items:center;padding:0 2.4mm;font-size:8pt;color:#555}
  .net{flex:1;min-height:0;border:.5mm solid #111;border-radius:1.2mm;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:.8mm;text-align:center;padding:1.5mm}
  .net .v{font-size:17pt;font-weight:700}
  .acct{flex-shrink:0}
  .cols3{display:grid;grid-template-columns:1fr 1.5fr 1fr;gap:3mm;flex:1;min-height:0}
  .card.fill{flex:1;min-height:0}.card.fill .r{flex:1 1 0;min-height:0;padding-top:0;padding-bottom:0;align-items:center}.card.fill .t{flex:none;padding-top:1mm;padding-bottom:1mm}.card.fill .h{flex:none}
  .cols3 .net .v{font-size:19pt}
  .sig{display:grid;grid-template-columns:1fr 1fr;gap:20mm;font-size:6.5pt;color:#555;padding-top:3mm}
  .sig i{display:block;height:0;border-top:.25mm solid #111;margin-bottom:.8mm}
  `;

/** Renders the slips (one 225 × 115 mm page each) into a PDF file. */
export async function payslipsPdfBlob(rows: PayslipRow[], shops: ShopLite[]): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:225mm;background:#fff";
  host.className = "slipwrap";
  host.innerHTML = `<style>${SLIP_CSS}</style>` + rows.map((r) => slipHtml(r, shops)).join("");
  document.body.appendChild(host);
  try {
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: [115, 225] });
    const pages = Array.from(host.querySelectorAll<HTMLElement>(".page"));
    for (let i = 0; i < pages.length; i++) {
      const canvas = await withInlineProbeImg(() => html2canvas(pages[i], { scale: 3, backgroundColor: "#ffffff", onclone: (d) => { d.querySelectorAll("style,link[rel=stylesheet]").forEach((s) => { if (!s.closest(".sm,.slipwrap")) s.remove(); }); } }));
      if (i > 0) doc.addPage([115, 225], "landscape");
      doc.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 225, 115);
    }
    return doc.output("blob");
  } finally { host.remove(); }
}

/** Builds a PDF of the slips and shares / saves / prints it. Works inside the Android app (no browser popup). */
export async function printPayslips(rows: PayslipRow[], shops: ShopLite[], fileName = "payslips.pdf") {
  if (!rows.length) return;
  const blob = await payslipsPdfBlob(rows, shops);
  {
    const file = new File([blob], fileName, { type: "application/pdf" });
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || !!(window as any).Capacitor?.isNativePlatform?.();
    if (!mobile) {
      // Desktop: open the print dialog straight away (it also offers "Save as PDF") instead of the Windows share sheet.
      const url = URL.createObjectURL(blob);
      const iframe = document.createElement("iframe");
      iframe.style.cssText = "position:fixed;right:-10000px;width:1px;height:1px";
      iframe.src = url;
      iframe.onload = () => { try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); } catch { window.open(url, "_blank"); } };
      document.body.appendChild(iframe);
      setTimeout(() => { iframe.remove(); URL.revokeObjectURL(url); }, 120_000);
      return;
    }
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: "Pay slips" }); return; }
      catch (e: any) { if (e?.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  }
}
/** Renders one slip as a PNG picture (for WhatsApp). */
export async function payslipImageBlob(row: PayslipRow, shops: ShopLite[]): Promise<Blob> {
  const { default: html2canvas } = await import("html2canvas");
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:225mm;background:#fff";
  host.className = "slipwrap";
  host.innerHTML = `<style>${SLIP_CSS}</style>` + slipHtml(row, shops);
  document.body.appendChild(host);
  try {
    const page = host.querySelector<HTMLElement>(".page")!;
    const canvas = await withInlineProbeImg(() => html2canvas(page, { scale: 3, backgroundColor: "#ffffff", onclone: (d) => { d.querySelectorAll("style,link[rel=stylesheet]").forEach((s) => { if (!s.closest(".sm,.slipwrap")) s.remove(); }); } }));
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not make picture"))), "image/png"));
  } finally { host.remove(); }
}

/** Sends one slip to an employee on WhatsApp as a picture: share sheet on phones; on a computer the picture is copied (paste with Ctrl+V) and the chat opens. */
export async function whatsappPayslip(row: PayslipRow, shops: ShopLite[], phone: string, fileName: string): Promise<"shared" | "copied" | "saved"> {
  const blob = await payslipImageBlob(row, shops);
  const file = new File([blob], fileName, { type: "image/png" });
  const text = `Pay slip - ${row.employee_name} - ${monthLabel(row.month)}`;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || !!(window as any).Capacitor?.isNativePlatform?.();
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const digits = phone.replace(/\D/g, "");
  const num = digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? "966" + digits.slice(1) : digits.length === 9 && digits.startsWith("5") ? "966" + digits : digits;
  if (mobile && nav.share && nav.canShare?.({ files: [file] })) {
    // `phone` is used by the Android app to open that chat directly; browsers ignore it.
    try { await nav.share({ files: [file], text, title: "Pay slip", phone: num } as ShareData); return "shared"; }
    catch (e: any) { if (e?.name === "AbortError") return "shared"; }
  }
  let result: "copied" | "saved" = "saved";
  try {
    await (navigator.clipboard as any).write([new (window as any).ClipboardItem({ "image/png": blob })]);
    result = "copied";
  } catch {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  }
  window.open(`https://wa.me/${num}?text=${encodeURIComponent(text)}`, "_blank");
  return result;
}
