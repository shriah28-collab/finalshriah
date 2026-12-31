// ShRiAh AI — extra question types: VAT by month, overdue invoices, shop rankings / "which shop…",
// "why …" explanations, and several questions in one message.
// Pure helpers are exported so they can be tested offline; numbers always come from the database.
import { saleTotal } from "@/lib/sale-total";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { riyadhToday, addDaysYmd, monthStartYmd } from "@/lib/riyadh-time";
import type { AnswerCard, Bounds } from "@/lib/ai-answers";
import type { CompareIntent } from "@/lib/ai-compare";

const db = supabase as any;
const num = (v: any) => Number(v) || 0;
const fmt = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n);
const sar = (n: number) => `SAR ${fmt(n)}`;

export type Metric = "sale" | "expense" | "purchase" | "withdraw" | "difference";

export function metricOf(t: string): Metric | null {
  const s = t.toLowerCase();
  if (/\b(plus\s*\/?\s*minus|difference|short(age)?|excess|mismatch)\b|পার্থক্য/.test(s)) return "difference";
  if (/\b(sales?|sold|sell|selling|turnover|income)\b|বিক্রি/.test(s)) return "sale";
  if (/\b(expenses?|spend|spent|spending)\b|খরচ/.test(s)) return "expense";
  if (/\b(purchases?|bought|buying)\b|কেনা|ক্রয়/.test(s)) return "purchase";
  if (/\bwithdraw(al|als|n)?\b/.test(s)) return "withdraw";
  return null;
}

/** Shop names (from Shop Management) that appear in the text, in text order. */
export function shopsInText(text: string, shops: string[]): string[] {
  const low = text.toLowerCase();
  return shops
    .map((n) => ({ n, i: low.search(new RegExp(`(^|[^a-z0-9])${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`)) }))
    .filter((x) => x.i >= 0)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.n);
}

/* ---------------- routing ---------------- */
export type ExtraRoute =
  | { kind: "vat-month" }
  | { kind: "overdue"; days: number }
  | { kind: "shop-rank"; metric: Metric; order: "desc" | "asc" }
  | { kind: "pair"; a: string; b: string }
  | { kind: "why"; metric: Metric; shop: string | null; profit?: boolean };

export function extraRoute(text: string, shops: string[]): ExtraRoute | null {
  const t = text.toLowerCase();
  const named = shopsInText(text, shops);

  // 1) why …
  if (/\bwhy\b|কেন|কী কারণে|কি কারণে/.test(t)) {
    const profit = /\b(profit|loss|margin)\b/.test(t);
    const m = profit ? "sale" : metricOf(t) ?? (/\b(low|less|drop|down)\b/.test(t) ? "sale" : null);
    if (m) return { kind: "why", metric: m, shop: named[0] ?? null, profit };
  }

  // 2) VAT month by month
  if (/\b(vat|tax)\b/.test(t) && /\b(by|per|each|every)\s+month\b|\bmonthly\b|\bmonth[\s-]*wise\b|\bmonth\s+by\s+month\b|\bmonths\b/.test(t)) return { kind: "vat-month" };

  // 3) overdue invoices
  if (/\boverdue\b|\bpast\s+due\b|\blate\s+(invoices?|payments?)\b|\bunpaid\s+invoices?\b|\bold\s+(due|invoices?)\b|বকেয়া\s*ইনভয়েস/.test(t)) {
    const d = t.match(/\b(\d{1,3})\s*(?:\+\s*)?days?\b/);
    return { kind: "overdue", days: d ? Math.min(365, Math.max(1, Number(d[1]))) : 30 };
  }

  // 4) "which shop sold more", "shop wise sale", "best shop"
  const metric = metricOf(t);
  const rankWords = /\b(which|what)\s+shop\b|\bshop[\s-]*wise\b|\beach\s+shop\b|\bper\s+shop\b|\bby\s+shop\b|\b(all\s+)?shops?\s+(comparison|ranking|compare)\b|\bcompare\s+(all\s+)?shops\b|\b(best|top|worst|weakest|strongest)\s+shops?\b|\brank\s+(the\s+)?shops\b/;
  if (rankWords.test(t) && !/\bwhy\b/.test(t)) {
    const asc = /\b(lowest|least|less|worst|weakest|minimum|min|fewest)\b/.test(t);
    return { kind: "shop-rank", metric: metric ?? "sale", order: asc ? "asc" : "desc" };
  }

  // 5) "Azzouz or Nujum — who sold more", "Azzouz better than Nujum"
  if (named.length === 2 && /\b(or|than|better|more|higher|lower|less|beat|ahead|bigger)\b/.test(t) && !/\b(vs|versus|compare)\b/.test(t)) {
    return { kind: "pair", a: named[0], b: named[1] };
  }
  return null;
}

/* ---------------- several questions in one message ---------------- */
const INTENT_WORD = /\b(sales?|sold|expenses?|purchases?|withdraw\w*|stock|due|vat|tax|invoices?|salary|report|profit|delivery|cash|bank|credit|price|summary|balance|compare|vs|statement|documents?|expiring|overdue|returns?|orders?|why|which|how)\b|বিক্রি|খরচ|বাকি|স্টক/i;

export function splitQuestions(text: string): string[] {
  const raw = text.trim();
  if (raw.length < 12) return [raw];
  const parts = raw
    .split(/\s*\?\s+(?=\S)|\s*;\s*|\s+(?:and then|then|and also|also)\s+|\s+(?:and|&|এবং|আর)\s+/i)
    .map((p) => p.trim().replace(/[?]+$/, "").trim())
    .filter(Boolean);
  if (parts.length < 2 || parts.length > 4) return [raw];
  // every piece must stand on its own: ≥2 words and carry a question word
  if (!parts.every((p) => p.split(/\s+/).length >= 2 && INTENT_WORD.test(p))) return [raw];
  // "Azzouz expense and Nujum expense this month": the time phrase at the end belongs to every piece.
  const TIME = /\b(today|yesterday|this\s+(?:week|month|year)|last\s+(?:week|month|year)|this\s+\d{4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*)\b\s*$/i;
  const tail = parts[parts.length - 1].match(TIME);
  if (tail) {
    const anyTime = /\b(today|yesterday|week|month|year|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i;
    return parts.map((p, i) => (i < parts.length - 1 && !anyTime.test(p) ? `${p} ${tail[1]}` : p));
  }
  return parts;
}

/* ---------------- aggregations (pure) ---------------- */
export type EntryRow = {
  shop_id: string; shop_name?: string; txn_date: string; entry_type: string;
  cash_sale?: any; pos_sale?: any; bank_sale?: any; credit_sale?: any; due_receivable?: any;
  purchase_amount?: any; expense_amount?: any; withdraw_amount?: any; difference?: any;
};

export function metricValue(r: EntryRow, m: Metric): number {
  if (m === "sale") return r.entry_type === "sale" ? saleTotal(r) : 0;
  if (m === "expense") return r.entry_type === "expense" ? num(r.expense_amount) : 0;
  if (m === "purchase") return r.entry_type === "purchase" ? num(r.purchase_amount) : 0;
  if (m === "withdraw") return r.entry_type === "withdraw" ? num(r.withdraw_amount) : 0;
  return r.entry_type === "sale" ? num(r.difference) : 0;
}

export function sumByShop(rows: EntryRow[], m: Metric): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) {
    const v = metricValue(r, m);
    if (!v) continue;
    const k = r.shop_name ?? r.shop_id;
    out.set(k, (out.get(k) ?? 0) + v);
  }
  return out;
}

export function previousBounds(b: Bounds, today = riyadhToday()): { cur: { from: string; to: string }; prev: { from: string; to: string }; label: string } {
  let from = b.from, to = b.to;
  if (!from || !to) { from = monthStartYmd(today); to = today; }
  const [y1, m1, d1] = from.split("-").map(Number), [y2, m2, d2] = to.split("-").map(Number);
  const days = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) + 1;
  const pTo = addDaysYmd(from, -1);
  const pFrom = addDaysYmd(pTo, -(days - 1));
  return { cur: { from, to }, prev: { from: pFrom, to: pTo }, label: `${days} day${days > 1 ? "s" : ""}` };
}

export function groupVatByMonth(list: Array<{ entry_date: string; gross_halalas: any; vat_halalas: any }>) {
  const m = new Map<string, { vat: number; gross: number; n: number }>();
  for (const e of list) {
    const k = String(e.entry_date ?? "").slice(0, 7);
    if (!k) continue;
    const x = m.get(k) ?? { vat: 0, gross: 0, n: 0 };
    x.vat += num(e.vat_halalas) / 100; x.gross += num(e.gross_halalas) / 100; x.n += 1;
    m.set(k, x);
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

export function ageDays(from: string, today = riyadhToday()): number {
  const [y1, m1, d1] = from.slice(0, 10).split("-").map(Number), [y2, m2, d2] = today.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

/* ---------------- answers ---------------- */
const NAME: Record<Metric, string> = { sale: "Sale", expense: "Expense", purchase: "Purchase", withdraw: "Withdraw", difference: "Plus/Minus" };

async function shopRows(b: { from: string; to: string }): Promise<EntryRow[]> {
  const { data, error } = await fetchAllRows(() => db.from("shop_entries")
    .select("shop_id,txn_date,entry_type,cash_sale,pos_sale,bank_sale,credit_sale,due_receivable,purchase_amount,expense_amount,withdraw_amount,difference,shops(name)")
    .eq("is_deleted", false).gte("txn_date", b.from).lte("txn_date", b.to));
  if (error) throw error;
  return ((data ?? []) as any[]).map((r) => ({ ...r, shop_name: r.shops?.name ?? undefined }));
}

export async function answerVatByMonth(b: Bounds): Promise<AnswerCard> {
  const today = riyadhToday();
  const from = b.from ?? `${today.slice(0, 4)}-01-01`;
  const to = b.to ?? today;
  const { data, error } = await fetchAllRows(() => db.from("pt_entries").select("entry_date,gross_halalas,vat_halalas")
    // Verified only, like the Tax Ledger, so both show the same VAT.
    .eq("is_deleted", false).eq("status", "verified").eq("entry_type", "purchase").gte("entry_date", from).lte("entry_date", to));
  if (error) throw error;
  const months = groupVatByMonth((data ?? []) as any[]);
  const vat = months.reduce((s, [, x]) => s + x.vat, 0), gross = months.reduce((s, [, x]) => s + x.gross, 0);
  return {
    title: "VAT by month · Purchase Tax",
    sub: `${from} → ${to} · verified invoices`,
    stats: [{ label: "Total VAT", value: sar(vat) }, { label: "Gross", value: sar(gross) }, { label: "Months", value: String(months.length) }],
    rows: months.map(([k, x]) => ({ a: k, b: sar(x.vat), c: `${x.n} inv · gross ${sar(x.gross)}` })),
    link: { label: "Open Purchase Tax", to: "/purchase-tax" },
  };
}

export async function answerOverdue(days: number): Promise<AnswerCard> {
  const today = riyadhToday();
  const { data, error } = await fetchAllRows(() => db.from("pt_entries")
    .select("company_id,invoice_no,invoice_date,entry_date,outstanding_due_halalas")
    .eq("is_deleted", false).neq("status", "rejected").eq("entry_type", "purchase").gt("outstanding_due_halalas", 0));
  if (error) throw error;
  const late = ((data ?? []) as any[])
    .map((e) => ({ ...e, age: ageDays(e.invoice_date || e.entry_date, today) }))
    .filter((e) => e.age >= days);
  const ids = [...new Set(late.map((e) => e.company_id).filter(Boolean))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: cs } = await db.from("purchaser_companies").select("id,name").in("id", ids);
    for (const c of (cs ?? []) as any[]) names.set(c.id, c.name);
  }
  const by = new Map<string, { due: number; n: number; oldest: number }>();
  for (const e of late) {
    const k = names.get(e.company_id) ?? "Unknown supplier";
    const x = by.get(k) ?? { due: 0, n: 0, oldest: 0 };
    x.due += num(e.outstanding_due_halalas) / 100; x.n += 1; x.oldest = Math.max(x.oldest, e.age);
    by.set(k, x);
  }
  const list = [...by.entries()].sort((a, b) => b[1].due - a[1].due);
  return {
    title: `Overdue supplier invoices · ${days}+ days`,
    sub: "Unpaid balance on invoices older than that (by invoice date)",
    stats: [
      { label: "Invoices", value: String(late.length) },
      { label: "Outstanding", value: sar(list.reduce((s, [, x]) => s + x.due, 0)) },
      { label: "Oldest", value: late.length ? `${Math.max(...late.map((e) => e.age))} days` : "—" },
    ],
    rows: list.slice(0, 12).map(([k, x]) => ({ a: k, b: sar(x.due), c: `${x.n} inv · oldest ${x.oldest}d` })),
    link: { label: "Open Purchase Tax", to: "/purchase-tax" },
  };
}

export async function answerShopRank(metric: Metric, order: "desc" | "asc", b: Bounds, shopNames: string[]): Promise<AnswerCard> {
  const { cur } = previousBounds(b);
  const range = b.from && b.to ? { from: b.from, to: b.to } : cur;
  const rows = await shopRows(range);
  const sums = sumByShop(rows, metric);
  const list = shopNames.map((n) => [n, sums.get(n) ?? 0] as [string, number]);
  list.sort((a, c) => (order === "desc" ? c[1] - a[1] : a[1] - c[1]));
  const total = list.reduce((s, [, v]) => s + v, 0);
  const lead = list[0];
  return {
    title: `${order === "desc" ? "Highest" : "Lowest"} ${NAME[metric]} by shop`,
    sub: `${range.from} → ${range.to} · from Shop Management`,
    stats: [{ label: order === "desc" ? "Top shop" : "Lowest shop", value: lead ? `${lead[0]} · ${sar(lead[1])}` : "—" }, { label: `Total ${NAME[metric]}`, value: sar(total) }],
    rows: list.map(([n, v], i) => ({ a: `${i + 1}. ${n}`, b: sar(v), c: total ? `${Math.round((v / total) * 100)}%` : "0%" })),
    link: { label: "Open Reports", to: "/reports" },
  };
}

export function pairIntent(a: string, b: string, raw: string): CompareIntent { return { kind: "shop", a, b, raw }; }

export async function answerWhy(metric: Metric, shop: string | null, b: Bounds, profit = false): Promise<AnswerCard> {
  const { cur, prev, label } = previousBounds(b);
  const rows = (await shopRows({ from: prev.from, to: cur.to })).filter((r) => !shop || (r.shop_name ?? "").toLowerCase() === shop.toLowerCase());
  const inR = (r: EntryRow, x: { from: string; to: string }) => r.txn_date >= x.from && r.txn_date <= x.to;
  const now = rows.filter((r) => inR(r, cur)), before = rows.filter((r) => inR(r, prev));
  const sNow = sumByShop(now, metric), sBefore = sumByShop(before, metric);
  const tNow = [...sNow.values()].reduce((s, v) => s + v, 0), tBefore = [...sBefore.values()].reduce((s, v) => s + v, 0);
  const diff = tNow - tBefore;
  const pct = tBefore ? Math.round((diff / Math.abs(tBefore)) * 100) : null;
  const names = [...new Set([...sNow.keys(), ...sBefore.keys()])];
  const deltas = names.map((n) => [n, (sNow.get(n) ?? 0) - (sBefore.get(n) ?? 0)] as [string, number]).sort((a, c) => Math.abs(c[1]) - Math.abs(a[1]));
  const byDay = new Map<string, number>();
  for (const r of now) { const v = metricValue(r, metric); if (v) byDay.set(r.txn_date, (byDay.get(r.txn_date) ?? 0) + v); }
  const days = [...byDay.entries()].sort((a, c) => (metric === "difference" ? Math.abs(c[1]) - Math.abs(a[1]) : c[1] - a[1])).slice(0, 3);
  const scope = shop ?? "All shops";
  const dir = diff === 0 ? "unchanged" : diff > 0 ? "higher" : "lower";
  const extraStats: Array<{ label: string; value: string }> = [];
  const extraRows: Array<{ a: string; b?: string; c?: string }> = [];
  if (profit) {
    const eNow = [...sumByShop(now, "expense").values()].reduce((s, v) => s + v, 0);
    const eBefore = [...sumByShop(before, "expense").values()].reduce((s, v) => s + v, 0);
    const ed = eNow - eBefore;
    extraStats.push({ label: "Expense change", value: `${ed >= 0 ? "+" : "−"}${sar(Math.abs(ed))}` });
    extraRows.push({ a: "Profit is not stored per entry — showing how sale and expense moved", b: "", c: "" });
  }
  return {
    title: `Why ${profit ? "profit moved (sale & expense)" : `${NAME[metric]} changed`} · ${scope}`,
    sub: `${cur.from} → ${cur.to} vs the ${label} before (${prev.from} → ${prev.to}) · facts from your entries`,
    stats: [
      { label: "This period", value: sar(tNow) },
      { label: "Before", value: sar(tBefore) },
      { label: "Change", value: `${diff >= 0 ? "+" : "−"}${sar(Math.abs(diff))}${pct === null ? "" : ` (${pct >= 0 ? "+" : ""}${pct}%)`}` },
      ...extraStats,
    ],
    rows: [
      ...extraRows,
      { a: `${NAME[metric]} is ${dir} than the period before`, b: "", c: "" },
      ...deltas.slice(0, 5).map(([n, v]) => ({ a: `${n}`, b: `${v >= 0 ? "+" : "−"}${sar(Math.abs(v))}`, c: "vs before" })),
      ...days.map(([d, v]) => ({ a: `Biggest day ${d}`, b: sar(v), c: "" })),
    ],
    link: { label: "Open Reports", to: "/reports" },
  };
}
