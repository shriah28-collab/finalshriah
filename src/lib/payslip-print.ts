// Envelope pay slip (115 × 225 mm, landscape). Plain black & white so it prints well.
export type PayslipRow = {
  id: string; employee_name: string; iqama: string | null; shop_id: string | null; shop_name: string | null; month: string;
  basic: number; absent_days: number; absence_deduction: number; overtime_hours: number; overtime_amount: number;
  bonus: number; advance_deduction: number; penalty: number; net: number; status: string; pay_method: string | null;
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

function slipHtml(p: PayslipRow, shops: ShopLite[]) {
  const box = (s: ShopLite) => {
    const on = s.id === p.shop_id || (!p.shop_id && s.name === p.shop_name);
    return `<div class="shop"><span class="cb">${on ? "&#10003;" : ""}</span>${esc(s.name)}</div>`;
  };
  const row = (l: string, v: number, extra = "") => `<div class="r"><span>${l}${extra}</span><span>${f(v)}</span></div>`;
  const earn = p.basic + p.overtime_amount + p.bonus;
  const ded = p.absence_deduction + p.advance_deduction + p.penalty;
  return `<section class="page">
  <div class="top"><div><div class="co">ShRiAh Group</div></div>
    <div class="c"><div class="k">Pay slip</div><div class="m">${esc(monthLabel(p.month))}</div></div>
    <div class="rt"><div class="k">Pay date</div><div class="d">${esc(payDateLabel(p.month))}</div></div></div>
  <div class="shops" style="grid-template-columns:repeat(${Math.max(1, Math.min(shops.length, 6))},minmax(0,1fr))">${shops.map(box).join("")}</div>
  <div class="who"><div><span class="k">Employee </span><b>${esc(p.employee_name)}</b></div><div><span class="k">Iqama no. </span>${esc(p.iqama || "-")}</div></div>
  <div class="cols">
    <div class="card"><div class="h">Earnings</div>${row("Basic salary", p.basic)}${row("Overtime", p.overtime_amount, p.overtime_hours ? ` (${f0(p.overtime_hours)} h)` : "")}${row("Bonus", p.bonus)}<div class="sp"></div><div class="t"><span>Total</span><span>${f(earn)}</span></div></div>
    <div class="card"><div class="h">Deductions</div>${row("Absence", p.absence_deduction, p.absent_days ? ` (${f0(p.absent_days)} d)` : "")}${row("Advance", p.advance_deduction)}${row("Penalty", p.penalty)}<div class="sp"></div><div class="t"><span>Total</span><span>${f(ded)}</span></div></div>
    <div class="net"><div class="k">Net pay (${esc(p.pay_method === "bank" ? "bank" : "cash in envelope")})</div><div class="v">SAR ${f0(p.net)}</div><div class="k">${f0(earn)} &minus; ${f0(ded)}</div></div>
  </div>
  <div class="sig"><div><i></i>Employee signature</div><div><i></i>Manager signature</div></div>
</section>`;
}

export function printPayslips(rows: PayslipRow[], shops: ShopLite[]) {
  if (!rows.length) return;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Pay slips</title><style>
  @page{size:225mm 115mm;margin:0}
  *{box-sizing:border-box}
  body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .page{width:225mm;height:115mm;padding:6mm 8mm 5mm;display:flex;flex-direction:column;gap:2.2mm;page-break-after:always;overflow:hidden}
  .page:last-child{page-break-after:auto}
  .top{display:flex;justify-content:space-between;align-items:center}
  .co{font-size:17pt;font-weight:700}
  .k{font-size:6.5pt;letter-spacing:.1em;text-transform:uppercase;color:#555}
  .c{text-align:center}.m{font-size:13pt;font-weight:700}.rt{text-align:right}.d{font-size:10pt;font-weight:600}
  .shops{display:grid;gap:2mm}
  .shop{display:flex;align-items:center;gap:1.6mm;border:.25mm solid #888;border-radius:1.2mm;padding:1.2mm 1.8mm;font-size:8pt}
  .cb{width:3.4mm;height:3.4mm;border:.35mm solid #111;border-radius:.7mm;display:inline-flex;align-items:center;justify-content:center;font-size:9pt;font-weight:700;line-height:1;flex-shrink:0}
  .who{display:grid;grid-template-columns:1fr 1fr;border:.25mm solid #888;border-radius:1.2mm;font-size:9.5pt}
  .who>div{padding:1.4mm 2.4mm}.who>div:first-child{border-right:.25mm solid #888}
  .cols{display:grid;grid-template-columns:1fr 1fr 1fr;gap:3mm;flex:1;min-height:0}
  .card{border:.25mm solid #888;border-radius:1.2mm;display:flex;flex-direction:column;font-size:8.5pt;overflow:hidden}
  .h{background:#eee;padding:1.2mm 2.4mm;font-size:6.5pt;font-weight:700;letter-spacing:.1em;text-transform:uppercase;border-bottom:.25mm solid #888}
  .r{display:flex;justify-content:space-between;padding:1.5mm 2.4mm;border-bottom:.2mm solid #bbb}
  .sp{flex:1}.t{display:flex;justify-content:space-between;padding:1.5mm 2.4mm;background:#eee;border-top:.25mm solid #888;font-weight:700}
  .net{border:.5mm solid #111;border-radius:1.2mm;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:1mm;text-align:center;padding:2mm}
  .net .v{font-size:19pt;font-weight:700}
  .sig{display:grid;grid-template-columns:1fr 1fr;gap:16mm;font-size:6.5pt;color:#555}
  .sig i{display:block;height:0;border-top:.25mm solid #111;margin-bottom:.8mm}
  </style></head><body>${rows.map((r) => slipHtml(r, shops)).join("")}
  <script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`;
  const w = window.open("", "_blank", "noopener,noreferrer,width=900,height=600");
  if (!w) {
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "payslips.html"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return;
  }
  w.document.open(); w.document.write(html); w.document.close();
}
