// Purchaser Management — Step 4 history/report data + PDF. Reads go through RLS (only authorized rows are returned);
// filters run in the database query. Totals use the same rules as the ledger: confirmed transfers, valid purchases, confirmed returns.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { supabase } from "@/integrations/supabase/client";
import { formatSAR, riyadhToday } from "@/lib/purchaser/money";
import type { CashReturn, Ledger, Purchase, Transfer } from "@/lib/purchaser/ledger-api";

const sb = supabase as any;
export const PM_REPORT_LIMIT = 5000;

export type RangeKey = "today" | "yesterday" | "last7" | "week" | "month" | "lastmonth" | "custom";
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export function rangeFor(k: RangeKey, from: string, to: string): { from: string; to: string; label: string } {
  const t = riyadhToday();
  const dow = new Date(t + "T00:00:00Z").getUTCDay(); // 0 Sun
  const ym = t.slice(0, 7);
  switch (k) {
    case "today": return { from: t, to: t, label: `Today (${t})` };
    case "yesterday": { const y = addDays(t, -1); return { from: y, to: y, label: `Yesterday (${y})` }; }
    case "last7": return { from: addDays(t, -6), to: t, label: `Last 7 days (${addDays(t, -6)} – ${t})` };
    case "week": { const s = addDays(t, -((dow + 1) % 7)); return { from: s, to: t, label: `This week (${s} – ${t})` }; } // week starts Saturday
    case "month": return { from: `${ym}-01`, to: t, label: `This month (${ym})` };
    case "lastmonth": { const e = addDays(`${ym}-01`, -1); return { from: `${e.slice(0, 7)}-01`, to: e, label: `Last month (${e.slice(0, 7)})` }; }
    default: return { from: from || t, to: to || t, label: `${from || t} – ${to || t}` };
  }
}

export type ReportFilters = { from: string; to: string; owner?: string; shop?: string; company?: string; status?: string; createdBy?: string; verifiedBy?: string };

export type HistoryData = { transfers: Transfer[]; purchases: Purchase[]; returns: CashReturn[]; ledgers: Ledger[]; truncated: boolean };

export async function fetchHistory(f: ReportFilters): Promise<HistoryData> {
  const q = (t: string, dateCol = "business_date") => {
    let x = sb.from(t).select("*").gte(dateCol, f.from).lte(dateCol, f.to).order(dateCol, { ascending: false }).limit(PM_REPORT_LIMIT);
    if (f.owner) x = x.eq("purchaser_user_id", f.owner);
    if (f.shop) x = x.eq("shop_id", f.shop);
    return x;
  };
  let p = q("purchaser_purchase_entries");
  if (f.company) p = p.eq("company_id", f.company);
  if (f.verifiedBy) p = p.eq("verified_by", f.verifiedBy);
  let t = q("purchaser_cash_transfers"), r = q("purchaser_cash_returns");
  if (f.createdBy) { p = p.eq("created_by", f.createdBy); t = t.eq("created_by", f.createdBy); r = r.eq("created_by", f.createdBy); }
  const [a, b, c, d] = await Promise.all([t, p, r, q("purchaser_daily_ledgers")]);
  for (const x of [a, b, c, d]) if (x.error) throw x.error;
  const truncated = [a, b, c].some((x) => (x.data?.length ?? 0) >= PM_REPORT_LIMIT);
  return { transfers: a.data ?? [], purchases: b.data ?? [], returns: c.data ?? [], ledgers: d.data ?? [], truncated };
}

export type Row = {
  id: string; kind: "transfer" | "purchase" | "return"; at: string; date: string; amount: number; owner: string; ownerType: string; shop: string;
  party: string; partyId: string | null; ref: string; notes: string; createdBy: string; status: string; vstatus: string; counts: boolean;
  locked: boolean; hasInvoice: boolean; raw: any;
};

export function buildRows(d: HistoryData, names: { user: (id?: string | null) => string; company: (id: string) => string }): Row[] {
  const lockedL = new Set(d.ledgers.filter((l) => l.status === "locked").map((l) => l.id));
  const rows: Row[] = [];
  for (const t of d.transfers) rows.push({ id: t.id, kind: "transfer", at: t.created_at, date: t.business_date, amount: t.amount_halalas, owner: t.purchaser_user_id, ownerType: t.owner_type ?? "purchaser", shop: t.shop_id,
    party: t.manager_user_id === t.purchaser_user_id ? "Admin direct funding" : names.user(t.manager_user_id), partyId: t.manager_user_id, ref: t.reference ?? "", notes: t.note ?? "", createdBy: t.created_by,
    status: t.status, vstatus: t.status === "confirmed" ? "confirmed" : t.status, counts: t.status === "confirmed", locked: lockedL.has(t.ledger_id), hasInvoice: false, raw: t });
  for (const p of d.purchases) rows.push({ id: p.id, kind: "purchase", at: p.created_at, date: p.business_date, amount: p.amount_halalas, owner: p.purchaser_user_id, ownerType: p.owner_type ?? "purchaser", shop: p.shop_id,
    party: names.company(p.company_id), partyId: p.company_id, ref: p.invoice_number ?? "", notes: p.notes ?? "", createdBy: p.created_by, status: p.status,
    vstatus: p.status === "voided" ? "voided" : p.admin_override && p.verification_status === "verified" ? "override" : p.verification_status, counts: p.status === "valid", locked: lockedL.has(p.ledger_id), hasInvoice: !!p.invoice_path, raw: p });
  for (const r of d.returns) rows.push({ id: r.id, kind: "return", at: r.created_at, date: r.business_date, amount: r.amount_halalas, owner: r.purchaser_user_id, ownerType: r.owner_type ?? "purchaser", shop: r.shop_id,
    party: r.manager_user_id === r.purchaser_user_id ? "Admin own return" : names.user(r.manager_user_id), partyId: r.manager_user_id, ref: r.reference ?? "", notes: r.note ?? "", createdBy: r.created_by,
    status: r.status, vstatus: r.status, counts: r.status === "confirmed", locked: lockedL.has(r.ledger_id), hasInvoice: false, raw: r });
  return rows;
}

export const KIND_LABEL = { transfer: "Cash Received", purchase: "Purchase", return: "Cash Returned" } as const;
export const VS_LABEL: Record<string, string> = {
  pending: "Pending", verified: "Verified", override: "Admin Override Verified", rejected: "Rejected", correction_requested: "Correction Required", voided: "Voided",
  confirmed: "Confirmed", disputed: "Disputed", cancelled: "Cancelled",
};

export function totals(rows: Row[]) {
  const s = (k: Row["kind"]) => rows.filter((r) => r.kind === k && r.counts).reduce((a, r) => a + r.amount, 0);
  const pur = rows.filter((r) => r.kind === "purchase" && r.counts);
  const received = s("transfer"), purchases = s("purchase"), returned = s("return");
  return {
    received, purchases, returned, remaining: received - purchases - returned, count: rows.length,
    verified: pur.filter((r) => r.vstatus === "verified" || r.vstatus === "override").length,
    pending: pur.filter((r) => r.vstatus === "pending").length,
    rejected: pur.filter((r) => r.vstatus === "rejected" || r.vstatus === "correction_requested").length,
    pendingCash: rows.filter((r) => r.kind !== "purchase" && (r.status === "pending" || r.status === "disputed")).reduce((a, r) => a + r.amount, 0),
  };
}

export function companyReport(rows: Row[], code: (id: string) => string) {
  const m = new Map<string, { id: string; name: string; code: string; count: number; amount: number; verified: number; pendingAmt: number; owners: Set<string>; shops: Set<string>; rows: Row[] }>();
  for (const r of rows) if (r.kind === "purchase" && r.counts) {
    const k = r.partyId!; if (!m.has(k)) m.set(k, { id: k, name: r.party, code: code(k), count: 0, amount: 0, verified: 0, pendingAmt: 0, owners: new Set(), shops: new Set(), rows: [] });
    const c = m.get(k)!; c.count++; c.amount += r.amount; c.owners.add(r.owner); c.shops.add(r.shop); c.rows.push(r);
    if (r.vstatus === "verified" || r.vstatus === "override") c.verified++; else c.pendingAmt += r.amount;
  }
  return [...m.values()];
}

export function purchaserReport(rows: Row[], ledgers: Ledger[]) {
  const m = new Map<string, { key: string; owner: string; admin: boolean; shops: Set<string>; received: number; purchases: number; returned: number; entries: number; verified: number; pending: number; closed: number; unclosed: number }>();
  const get = (o: string, admin: boolean) => { const k = o + (admin ? ":a" : ""); if (!m.has(k)) m.set(k, { key: k, owner: o, admin, shops: new Set(), received: 0, purchases: 0, returned: 0, entries: 0, verified: 0, pending: 0, closed: 0, unclosed: 0 }); return m.get(k)!; };
  for (const r of rows) {
    const g = get(r.owner, r.ownerType === "admin"); g.shops.add(r.shop);
    if (!r.counts) continue;
    if (r.kind === "transfer") g.received += r.amount; else if (r.kind === "return") g.returned += r.amount;
    else { g.purchases += r.amount; g.entries++; if (r.vstatus === "verified" || r.vstatus === "override") g.verified++; else g.pending++; }
  }
  for (const l of ledgers) { const g = get(l.purchaser_user_id, l.owner_type === "admin"); g.shops.add(l.shop_id); l.status === "locked" ? g.closed++ : g.unclosed++; }
  return [...m.values()];
}

// ---------------- PDF ----------------
export type PdfInput = {
  title: string; subtitle: string; filters: string[]; summary: [string, string][]; status?: string;
  head: string[]; body: (string | number)[][]; rightCols?: number[]; fileName: string;
};

export function buildPmPdf(i: PdfInput): Blob {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const gen = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" }).format(new Date());
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text("ShRiAh Group · Purchaser Management", 40, 42);
  doc.setFontSize(12); doc.text(i.title, 40, 62);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text(`Generated: ${gen} (Asia/Riyadh)`, W - 40, 42, { align: "right" });
  let y = 78;
  for (const line of doc.splitTextToSize(i.subtitle, W - 80) as string[]) { doc.text(line, 40, y); y += 12; }
  if (i.filters.length) { for (const line of doc.splitTextToSize(`Filters: ${i.filters.join(" · ")}`, W - 80) as string[]) { doc.text(line, 40, y); y += 12; } }
  if (i.status) {
    doc.setFont("helvetica", "bold"); doc.setTextColor(i.status.startsWith("Verified") ? 21 : 180, i.status.startsWith("Verified") ? 128 : 83, i.status.startsWith("Verified") ? 61 : 9);
    doc.text(`Statement status: ${i.status}`, 40, y + 2); doc.setTextColor(0); doc.setFont("helvetica", "normal"); y += 14;
  }
  autoTable(doc, { startY: y + 4, body: i.summary, theme: "grid", styles: { fontSize: 9, cellPadding: 4 }, columnStyles: { 0: { fontStyle: "bold", cellWidth: 200 }, 1: { halign: "right" } }, margin: { left: 40, right: 40 } });
  const right: Record<number, any> = {}; for (const c of i.rightCols ?? []) right[c] = { halign: "right" };
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 14, head: [i.head], body: i.body.length ? i.body : [[{ content: "No records for these filters.", colSpan: i.head.length, styles: { halign: "center" } } as any]],
    showHead: "everyPage", rowPageBreak: "avoid", styles: { fontSize: 8, cellPadding: 3, overflow: "linebreak" },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 }, columnStyles: right, margin: { left: 40, right: 40, bottom: 40, top: 40 },
  });
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) { doc.setPage(p); doc.setFontSize(8); doc.setTextColor(120); doc.text(`${i.title} · All amounts in SAR`, 40, H - 20); doc.text(`Page ${p} of ${n}`, W - 40, H - 20, { align: "right" }); doc.setTextColor(0); }
  return doc.output("blob");
}

export const safeName = (s: string) => s.replace(/[^\w\-]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");

/** Draws the statement as readable PNG pages (about 22 rows per image) for image sharing. */
export async function statementImages(i: PdfInput, owner: string, range: string, base: string): Promise<File[]> {
  const per = 22, pages = Math.max(1, Math.ceil(i.body.length / per)), files: File[] = [];
  const W = 1080, rowH = 64;
  for (let p = 0; p < pages; p++) {
    const rows = i.body.slice(p * per, p * per + per);
    const sumH = p === 0 ? i.summary.length * 40 + 20 : 0;
    const H = 260 + sumH + (rows.length + 1) * rowH + 80;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d")!; g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#1e293b"; g.fillRect(0, 0, W, 150);
    g.fillStyle = "#ffffff"; g.font = "bold 40px sans-serif"; g.fillText(i.title, 40, 64);
    g.font = "26px sans-serif"; g.fillText(`${owner} · ${range}`.slice(0, 70), 40, 110);
    let y = 200;
    g.fillStyle = "#0f172a";
    if (i.status) { g.font = "bold 26px sans-serif"; g.fillStyle = i.status.startsWith("Verified") ? "#15803d" : "#b45309"; g.fillText(i.status, 40, y); y += 40; g.fillStyle = "#0f172a"; }
    if (p === 0) for (const [k, v] of i.summary) { g.font = "26px sans-serif"; g.fillText(k, 40, y); g.font = "bold 26px sans-serif"; g.textAlign = "right"; g.fillText(v, W - 40, y); g.textAlign = "left"; y += 40; }
    y += 10; g.fillStyle = "#e2e8f0"; g.fillRect(30, y, W - 60, 2); y += 40;
    for (const r of rows) {
      const cells = r.map(String);
      g.fillStyle = "#0f172a"; g.font = "bold 24px sans-serif"; g.fillText(`${cells[1] ?? ""} · ${cells[2] ?? ""}`.slice(0, 48), 40, y);
      g.textAlign = "right"; g.fillText(cells.filter((x) => x.startsWith("SAR")).join(" / ") || "", W - 40, y); g.textAlign = "left";
      g.font = "20px sans-serif"; g.fillStyle = "#64748b"; g.fillText(`${cells[0] ?? ""} · ${cells.slice(3).filter((x) => x && !x.startsWith("SAR")).join(" · ")}`.slice(0, 80), 40, y + 26);
      y += rowH;
    }
    g.font = "20px sans-serif"; g.fillStyle = "#94a3b8"; g.fillText(`Page ${p + 1} of ${pages} · amounts in SAR`, 40, H - 30);
    const b: Blob = await new Promise((res) => c.toBlob((x) => res(x!), "image/png"));
    files.push(new File([b], `${base}_page${p + 1}.png`, { type: "image/png" }));
  }
  return files;
}

export { formatSAR };
