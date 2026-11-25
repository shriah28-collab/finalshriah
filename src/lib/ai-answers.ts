// Ask AI answers for the pages that are not shop money entries:
// wholesale stock/expense/sale, party statement, suppliers (Purchase Tax), Company Vault,
// Price Compare, Employees. Exact numbers come from the database, never from an AI guess.
import { supabase } from "@/integrations/supabase/client";
import { fuzzyScore, rankFuzzy, lev, soundKey } from "./ai-fuzzy";
import { AI_PAGES } from "./ai-pages";
import { riyadhToday, riyadhDateOf } from "@/lib/riyadh-time";

export type AnswerCard = {
  title: string;
  sub?: string;
  stats?: Array<{ label: string; value: string }>;
  rows?: Array<{ a: string; b?: string; c?: string }>;
  link?: { label: string; to: string; search?: Record<string, string> };
};
export type Bounds = { from: string | null; to: string | null };
const db = supabase as any;
const num = (v: any) => Number(v) || 0;
const fmt = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n);
const sar = (n: number) => `SAR ${fmt(n)}`;
const FILLER = /\b(total|today|yesterday|this|last|month|week|year|show|me|the|of|my|all|how|much|many|what|is|are|in|for|a|an|please|stock|price|prices|lowest|cheapest|cheap|rate|list|wholesale|expense|expenses|sale|sales|statement|due|balance|supplier|suppliers|document|documents|doc|docs|employee|employees|vault|find|search|details|info|customer|customers|money|receivable|receivables|who|owe|owes|with|outstanding|remaining|best|top|selling|sold|products|product|items|sellers|seller|dam|কত|আছে|দাম|স্টক|বাকি)\b/gi;
const subject = (t: string) => t.replace(FILLER, " ").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
const has = (t: string, re: RegExp) => re.test(t.toLowerCase());

async function loadAll(table: string, cols: string, extra?: (q: any) => any, limit = 5000): Promise<any[]> {
  let q = db.from(table).select(cols).limit(limit);
  if (extra) q = extra(q);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

/* ---------- Stock ---------- */
export async function answerStock(text: string): Promise<AnswerCard | null> {
  const items = await loadAll("shop_products", "id,name,name_ar,name_bn,item_code,barcode,search_keywords,stock,min_stock,price,purchase_price", (q) => q.eq("is_deleted", false));
  const sub = subject(text);
  if (!sub || has(text, /\btotal\b/)) {
    const units = items.reduce((s, x) => s + num(x.stock), 0);
    const cost = items.reduce((s, x) => s + num(x.stock) * num(x.purchase_price), 0);
    const low = items.filter((x) => num(x.min_stock) > 0 && num(x.stock) <= num(x.min_stock));
    const out = items.filter((x) => num(x.stock) <= 0);
    return {
      title: "Total stock", sub: `${items.length} products`,
      stats: [{ label: "Units in stock", value: fmt(units) }, { label: "Stock value (cost)", value: sar(cost) }, { label: "Low stock", value: String(low.length) }, { label: "Out of stock", value: String(out.length) }],
      rows: low.slice(0, 8).map((x) => ({ a: x.name, b: `${fmt(num(x.stock))} left`, c: `min ${fmt(num(x.min_stock))}` })),
      link: { label: "Open Low Stock", to: "/low-stock" },
    };
  }
  const hit = rankFuzzy(sub, items, (x) => `${x.name} ${x.name_ar ?? ""} ${x.name_bn ?? ""} ${x.item_code ?? ""} ${x.barcode ?? ""} ${x.search_keywords ?? ""}`, 8);
  if (!hit.length) return null;
  return {
    title: `Stock · ${sub}`, sub: `${hit.length} product${hit.length > 1 ? "s" : ""} found`,
    rows: hit.map((x) => ({ a: x.name, b: `${fmt(num(x.stock))} in stock`, c: `sell ${sar(num(x.price))}` })),
    link: { label: "Open Wholesale", to: "/store-admin" },
  };
}

/* ---------- Price Compare ---------- */

/* ---------- Price history ---------- */
const PRICE_HIST = /\b(history|historic|trend|trends|changed?|changes|increas\w*|decreas\w*|dropp?e?d?|went\s+(up|down)|gone\s+(up|down)|rise|rose|risen|hik\w*|raised|reduced|reduc\w*|over\s+time|timeline|previous\w*|earlier|movers?)\b/;
const HIST_STRIP = /\b(history|historic|trend|trends|changed?|changes|increased?|increases|increasing|decreased?|decreases|decreasing|dropped?|drops?|went|gone|up|down|rise|rose|risen|hiked?|hikes|raised|reduced|reduce|over|time|timeline|previous|previously|earlier|movers?|biggest|which|by|how|has|have|did|does|been|ever|since|ago|that|are|were|was|got|get|become|became|any|there|their|its|than|more|less|recent|recently|now|then|months?|years?|weeks?|days?|\d+)\b/gi;

function histFrom(t: string): { from: string | null; label: string } {
  const low = t.toLowerCase();
  const m = low.match(/(?:last|past|previous)\s+(\d+)\s+(day|week|month|year)s?/) || low.match(/\b(\d+)\s+(day|week|month|year)s?\b/);
  if (m) {
    const n = Number(m[1]), unit = m[2];
    const days = unit === "day" ? n : unit === "week" ? n * 7 : unit === "month" ? n * 30.4 : n * 365;
    return { from: riyadhDateOf(Date.now() - days * 86400000), label: `last ${n} ${unit}${n > 1 ? "s" : ""}` };
  }
  if (/\bthis\s+year\b/.test(low)) return { from: `${riyadhToday().slice(0, 4)}-01-01`, label: "this year" };
  if (/\blast\s+month\b/.test(low)) return { from: riyadhDateOf(Date.now() - 61 * 86400000), label: "last 2 months" };
  if (/\bthis\s+month\b/.test(low)) return { from: `${riyadhToday().slice(0, 7)}-01`, label: "this month" };
  return { from: null, label: "all time" };
}

export function priceHistoryCard(text: string, prods: any[], recs: any[]): AnswerCard | null {
  const low = text.toLowerCase();
  const { from, label } = histFrom(text);
  const up = /\b(increas\w*|rise|rose|risen|hik\w*|raised|went\s+up|gone\s+up|expensive|costlier)\b/.test(low);
  const down = /\b(decreas\w*|dropp?e?d?|reduc\w*|went\s+down|gone\s+down|cheaper)\b/.test(low);
  const sub = subject(text.replace(HIST_STRIP, " "));
  const valid = recs.filter((r) => num(r.purchase_price) > 0 && r.record_date);
  const keyOf = (r: any) => `${r.product_id}|${r.supplier_name || r.market_name || "—"}`;
  const nameOf = new Map(prods.map((p) => [p.id, p.name as string]));
  const pct = (a: number, b: number) => (a > 0 ? ((b - a) / a) * 100 : 0);
  const sign = (n: number) => (n > 0 ? "▲ +" : n < 0 ? "▼ " : "= ");
  const link = { label: "Open Price Compare", to: "/price-compare" };

  if (sub) {
    const hit = rankFuzzy(sub, prods, (p) => `${p.name} ${p.brand ?? ""} ${p.barcode ?? ""} ${p.category ?? ""}`, 3);
    if (!hit.length) return null;
    const p = hit[0];
    const all = valid.filter((r) => r.product_id === p.id).sort((a, b) => String(a.record_date).localeCompare(String(b.record_date)));
    if (!all.length) return { title: `Price history · ${p.name}`, sub: "No price recorded yet", link };
    const last = new Map<string, number>();
    const timeline = all.map((r) => {
      const k = keyOf(r), prev = last.get(k);
      last.set(k, num(r.purchase_price));
      return { r, prev };
    });
    const win = timeline.filter((x) => !from || String(x.r.record_date) >= from);
    if (!win.length) return { title: `Price history · ${p.name}`, sub: `No price records in ${label}`, link };
    const prices = win.map((x) => num(x.r.purchase_price));
    // Change is measured per supplier (first → latest price from the same supplier), then averaged.
    const bySup = new Map<string, number[]>();
    for (const x of win) { const k = keyOf(x.r); (bySup.get(k) ?? bySup.set(k, []).get(k)!).push(num(x.r.purchase_price)); }
    const changes = [...bySup.values()].filter((v) => v.length > 1).map((v) => pct(v[0], v[v.length - 1]));
    const avg = changes.length ? changes.reduce((x, y) => x + y, 0) / changes.length : null;
    const latestBySup = [...bySup.values()].map((v) => v[v.length - 1]);
    return {
      title: `Price history · ${p.name}`, sub: `${win.length} record${win.length > 1 ? "s" : ""} · ${bySup.size} supplier${bySup.size > 1 ? "s" : ""} · ${label}`,
      stats: [
        { label: "Lowest ever", value: sar(Math.min(...prices)) }, { label: "Highest ever", value: sar(Math.max(...prices)) },
        { label: "Latest range", value: latestBySup.length > 1 ? `${sar(Math.min(...latestBySup))} – ${sar(Math.max(...latestBySup))}` : sar(latestBySup[0]) },
        { label: "Avg change", value: avg == null ? "—" : `${avg > 0 ? "▲ +" : avg < 0 ? "▼ " : "= "}${avg.toFixed(1)}%` },
      ],
      rows: win.slice(-12).reverse().map((x) => {
        const price = num(x.r.purchase_price), d = x.prev != null ? price - x.prev : 0;
        return { a: `${x.r.record_date} · ${x.r.supplier_name || x.r.market_name || "—"}`, b: sar(price), c: x.prev == null ? "first price" : Math.abs(d) < 0.005 ? "no change" : `${sign(d)}${fmt(Math.abs(d) < 0.005 ? 0 : d)} (${pct(x.prev, price).toFixed(1)}%)`.replace("+-", "-") };
      }),
      link,
    };
  }

  // No product named: biggest movers (latest price vs the one before it, per product + supplier).
  const groups = new Map<string, any[]>();
  for (const r of valid) { const k = keyOf(r); (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
  const moves: Array<{ name: string; sup: string; from: number; to: number; pct: number; date: string }> = [];
  for (const [k, list] of groups) {
    list.sort((a, b) => String(a.record_date).localeCompare(String(b.record_date)));
    if (list.length < 2) continue;
    const b = list[list.length - 1], a = list[list.length - 2];
    if (from && String(b.record_date) < from) continue;
    const pa = num(a.purchase_price), pb = num(b.purchase_price);
    if (pa === pb) continue;
    moves.push({ name: nameOf.get(b.product_id) ?? "—", sup: k.split("|")[1], from: pa, to: pb, pct: pct(pa, pb), date: String(b.record_date) });
  }
  let list = moves;
  if (up && !down) list = moves.filter((m) => m.pct > 0);
  else if (down && !up) list = moves.filter((m) => m.pct < 0);
  list = list.sort((x, y) => (down && !up ? x.pct - y.pct : up && !down ? y.pct - x.pct : Math.abs(y.pct) - Math.abs(x.pct))).slice(0, 10);
  return {
    title: up && !down ? "Price increases" : down && !up ? "Price decreases" : "Biggest price changes",
    sub: `Latest price vs the one before · ${label}`,
    stats: [{ label: "Products changed", value: String(moves.length) }, { label: "Went up", value: String(moves.filter((m) => m.pct > 0).length) }, { label: "Went down", value: String(moves.filter((m) => m.pct < 0).length) }],
    rows: list.length ? list.map((m) => ({ a: `${m.name} · ${m.sup}`, b: `${sar(m.from)} → ${sar(m.to)}`, c: `${m.pct > 0 ? "▲ +" : "▼ "}${m.pct.toFixed(1)}% · ${m.date}` })) : [{ a: "No price changes found", b: "" }],
    link,
  };
}

export async function answerPrice(text: string): Promise<AnswerCard | null> {
  const [prods, recs] = await Promise.all([
    loadAll("price_compare_products", "id,name,brand,barcode,category,sale_price"),
    loadAll("price_compare_records", "product_id,record_date,market_name,supplier_name,purchase_price,selling_price,offer_price", undefined, 20000),
  ]);
  const hist = PRICE_HIST.test(text.toLowerCase());
  if (hist) {
    const card = priceHistoryCard(text, prods, recs);
    if (card) return card;
  }
  const sub = subject(text);
  if (!sub && prods.length) {
    // No product named: show who is cheapest overall, from the latest records.
    const bestBy = new Map<string, any>();
    for (const r of recs) {
      if (num(r.purchase_price) <= 0) continue;
      const cur = bestBy.get(r.product_id);
      if (!cur || num(r.purchase_price) < num(cur.purchase_price)) bestBy.set(r.product_id, r);
    }
    const wins = new Map<string, number>();
    for (const r of bestBy.values()) { const k = r.supplier_name || r.market_name || "—"; wins.set(k, (wins.get(k) ?? 0) + 1); }
    const top = [...wins.entries()].sort((a, c) => c[1] - a[1]).slice(0, 8);
    const suppliers = new Set(recs.map((r) => r.supplier_name || r.market_name).filter(Boolean));
    return {
      title: "Price Compare · cheapest suppliers", sub: "Number of products where each supplier has the lowest recorded price",
      stats: [{ label: "Products", value: String(prods.length) }, { label: "Price records", value: String(recs.length) }, { label: "Suppliers", value: String(suppliers.size) }],
      rows: top.map(([k, v]) => ({ a: k, b: `${v} product${v === 1 ? "" : "s"} cheapest` })),
      link: { label: "Open Price Compare", to: "/price-compare" },
    };
  }
  const hit = sub ? rankFuzzy(sub, prods, (p) => `${p.name} ${p.brand ?? ""} ${p.barcode ?? ""} ${p.category ?? ""}`, 5) : [];
  if (!hit.length) {
    // Nothing in Price Compare yet: fall back to the product list's own prices.
    const items = await loadAll("shop_products", "name,name_ar,name_bn,item_code,barcode,search_keywords,price,purchase_price", (q) => q.eq("is_deleted", false));
    const ph = sub ? rankFuzzy(sub, items, (x) => `${x.name} ${x.name_ar ?? ""} ${x.name_bn ?? ""} ${x.item_code ?? ""} ${x.barcode ?? ""} ${x.search_keywords ?? ""}`, 6) : [];
    if (!ph.length) return null;
    return { title: `Price · ${sub}`, sub: "From product list (no Price Compare records)", rows: ph.map((x) => ({ a: x.name, b: `Sell ${sar(num(x.price))}`, c: x.purchase_price ? `Buy ${sar(num(x.purchase_price))}` : "" })), link: { label: "Open Price Compare", to: "/price-compare" } };
  }
  const rows = hit.map((p) => {
    const rs = recs.filter((r) => r.product_id === p.id && num(r.purchase_price) > 0);
    if (!rs.length) return { a: p.name, b: "No price recorded" };
    const best = rs.reduce((m, r) => (num(r.purchase_price) < num(m.purchase_price) ? r : m));
    return { a: p.name, b: `Lowest ${sar(num(best.purchase_price))}`, c: `${best.supplier_name || best.market_name || "—"} · ${best.record_date ?? ""}` };
  });
  return { title: `Price · ${sub}`, sub: "Lowest recorded purchase price", rows, link: { label: "Open Price Compare", to: "/price-compare" } };
}

/* ---------- Company Vault ---------- */
export async function answerVault(text: string, strict = false): Promise<AnswerCard | null> {
  const docs = await loadAll("vault_documents", "id,name,doc_number,issued_by,expiry_date,tags,notes,shop_id", (q) => q.eq("is_deleted", false));
  const sub = subject(text);
  const today = riyadhToday();
  if (has(text, /\b(expir(y|ed|ing|es)|renew|মেয়াদ)\b/)) {
    const soon = riyadhDateOf(Date.now() + 60 * 86400000);
    const list = docs.filter((d) => d.expiry_date && d.expiry_date <= soon).sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
    return {
      title: "Documents expiring / expired", sub: "Within the next 60 days",
      rows: list.slice(0, 12).map((d) => ({ a: d.name, b: d.expiry_date, c: d.expiry_date < today ? "EXPIRED" : "soon" })),
      link: { label: "Open Company Vault", to: "/company-vault" },
    };
  }
  if (!sub) return null;
  const hit = rankFuzzy(sub, docs, (d) => `${d.name} ${(d.tags ?? []).join(" ")} ${d.doc_number ?? ""} ${d.issued_by ?? ""}`, 8);
  if (!hit.length) return strict ? null : null;
  return {
    title: `Documents · ${sub}`, sub: `${hit.length} found (name, tags, number)`,
    rows: hit.map((d) => ({ a: d.name, b: d.expiry_date ? `expires ${d.expiry_date}` : "no expiry", c: (d.tags ?? []).slice(0, 3).join(", ") })),
    link: { label: "Open Company Vault", to: "/company-vault" },
  };
}

/* ---------- Employees ---------- */
export async function answerEmployee(text: string): Promise<AnswerCard | null> {
  const emps = await loadAll("employees", "id,name,shop_name,mobile,iqama,monthly_salary,status,notes", (q) => q.eq("is_deleted", false));
  const sub = subject(text);
  if (!sub) {
    if (!has(text, /employee|salary/)) return null;
    const act = emps.filter((e) => (e.status ?? "active") !== "inactive");
    return { title: "Employees", sub: `${emps.length} total`, stats: [{ label: "Monthly salary total", value: sar(act.reduce((s, e) => s + num(e.monthly_salary), 0)) }], rows: emps.slice(0, 12).map((e) => ({ a: e.name, b: e.shop_name ?? "", c: e.monthly_salary ? sar(num(e.monthly_salary)) : "" })), link: { label: "Open Employees", to: "/employees" } };
  }
  const hit = rankFuzzy(sub, emps, (e) => `${e.name} ${e.mobile ?? ""} ${e.iqama ?? ""}`, 3);
  if (!hit.length) return null;
  const rows: NonNullable<AnswerCard["rows"]> = [];
  const stats: NonNullable<AnswerCard["stats"]> = [];
  for (const e of hit.slice(0, 1)) {
    const [ent, exp] = await Promise.all([
      loadAll("employee_entries", "entry_type,amount", (q) => q.eq("employee_id", e.id).eq("is_deleted", false)),
      loadAll("employee_expenses", "amount,status", (q) => q.eq("employee_id", e.id).eq("is_deleted", false)),
    ]);
    const given = ent.filter((x) => x.entry_type === "given").reduce((s, x) => s + num(x.amount), 0);
    const recv = ent.filter((x) => x.entry_type === "received").reduce((s, x) => s + num(x.amount), 0);
    stats.push({ label: "Given to employee", value: sar(given) }, { label: "Received from employee", value: sar(recv) }, { label: "Wallet expenses", value: sar(exp.reduce((s, x) => s + num(x.amount), 0)) }, { label: "Monthly salary", value: e.monthly_salary ? sar(num(e.monthly_salary)) : "—" });
    rows.push({ a: "Shop", b: e.shop_name ?? "—" }, { a: "Mobile", b: e.mobile ?? "—" }, { a: "Iqama", b: e.iqama ?? "—" }, { a: "Status", b: e.status ?? "active" });
  }
  return { title: hit[0].name, sub: hit.length > 1 ? `Also close: ${hit.slice(1).map((x) => x.name).join(", ")}` : "Employee", stats, rows, link: { label: "Open Employee", to: `/employees/${hit[0].id}` } };
}

/* ---------- Party statement (wholesale customers + suppliers) ---------- */
export async function answerParty(text: string): Promise<AnswerCard | null> {
  const sub = subject(text);
  if (!sub) return null;
  const [cust, parties] = await Promise.all([
    loadAll("pos_customers", "id,name,alias,name_ar,phone,tags,opening_due", (q) => q.eq("is_deleted", false)),
    loadAll("parties", "id,name,party_type,phone,opening_due,opening_advance,opening_payable", (q) => q.eq("is_deleted", false)),
  ]);
  const c = rankFuzzy(sub, cust, (x) => `${x.name} ${x.alias ?? ""} ${x.name_ar ?? ""} ${x.phone ?? ""} ${(x.tags ?? []).join?.(" ") ?? x.tags ?? ""}`, 3);
  if (c.length) {
    const { data } = await supabase.rpc("pos_customer_balance", { _customer_id: c[0].id });
    const r: any = Array.isArray(data) ? data[0] : data;
    return {
      title: `${c[0].name} · statement`, sub: c.length > 1 ? `Also close: ${c.slice(1).map((x) => x.name).join(", ")}` : "Wholesale customer",
      stats: [{ label: "Opening", value: sar(num(r?.opening)) }, { label: "Total sales", value: sar(num(r?.total_sales)) }, { label: "Total paid", value: sar(num(r?.total_paid)) }, { label: "Current due", value: sar(num(r?.current_due)) }],
      link: { label: "Open Wholesale", to: "/store-admin" },
    };
  }
  const p = rankFuzzy(sub, parties, (x) => `${x.name} ${x.phone ?? ""}`, 3);
  if (p.length) {
    const x = p[0];
    return { title: `${x.name}`, sub: x.party_type ?? "Party", stats: [{ label: "Opening due", value: sar(num(x.opening_due)) }, { label: "Opening advance", value: sar(num(x.opening_advance)) }, { label: "Opening payable", value: sar(num(x.opening_payable)) }], link: { label: "Open Wholesale", to: "/store-admin" } };
  }
  return null;
}

/* ---------- Purchase Tax suppliers ---------- */
export async function answerSupplier(text: string, b: Bounds): Promise<AnswerCard | null> {
  const comps = await loadAll("purchaser_companies", "id,name,legal_name,arabic_name,code,vat_number,phone,mobile_number,city,supplier_type,is_active");
  const sub = subject(text);
  const hit = sub ? rankFuzzy(sub, comps, (c) => `${c.name} ${c.legal_name ?? ""} ${c.arabic_name ?? ""} ${c.code ?? ""} ${c.vat_number ?? ""}`, 3) : [];
  let q = db.from("pt_entries").select("company_id,entry_type,gross_halalas,vat_halalas,outstanding_due_halalas,entry_date").eq("is_deleted", false).neq("status", "void").limit(20000);
  if (b.from) q = q.gte("entry_date", b.from);
  if (b.to) q = q.lte("entry_date", b.to);
  if (hit.length) q = q.eq("company_id", hit[0].id);
  const { data: ents } = await q;
  const list: any[] = ents ?? [];
  const gross = list.reduce((s, e) => s + num(e.gross_halalas), 0) / 100;
  const vat = list.reduce((s, e) => s + num(e.vat_halalas), 0) / 100;
  const due = list.reduce((s, e) => s + num(e.outstanding_due_halalas), 0) / 100;
  if (!hit.length && !has(text, /\b(supplier|suppliers|vat|invoice|invoices|purchase tax|tax|zatca|gross)\b/)) return null;
  const c = hit[0];
  return {
    title: c ? `${c.name}` : "Purchase Tax · all suppliers",
    sub: c ? [c.vat_number && `VAT ${c.vat_number}`, c.city, c.phone || c.mobile_number].filter(Boolean).join(" · ") || "Supplier" : `${comps.length} suppliers`,
    stats: [{ label: "Invoices", value: String(list.length) }, { label: "Gross total", value: sar(gross) }, { label: "VAT", value: sar(vat) }, { label: "Outstanding due", value: sar(due) }],
    link: { label: "Open Purchase Tax", to: "/purchase-tax" },
  };
}

/* ---------- Wholesale expense / sale ---------- */
export async function answerWholesale(text: string, b: Bounds): Promise<AnswerCard | null> {
  if (has(text, /expense/)) {
    let q = db.from("wholesale_expenses").select("amount,category,expense_date").eq("is_deleted", false).limit(20000);
    if (b.from) q = q.gte("expense_date", b.from);
    if (b.to) q = q.lte("expense_date", b.to);
    const { data } = await q;
    const list: any[] = data ?? [];
    const byCat = new Map<string, number>();
    list.forEach((e) => byCat.set(e.category || "Other", (byCat.get(e.category || "Other") ?? 0) + num(e.amount)));
    return { title: "Wholesale expense", sub: `${b.from ?? "start"} → ${b.to ?? "today"}`, stats: [{ label: "Total", value: sar(list.reduce((s, e) => s + num(e.amount), 0)) }, { label: "Entries", value: String(list.length) }], rows: [...byCat.entries()].sort((a, c) => c[1] - a[1]).map(([k, v]) => ({ a: k, b: sar(v) })), link: { label: "Open Wholesale Expenses", to: "/store-admin/expenses" } };
  }
  if (has(text, /sale/)) {
    let q = db.from("shop_sales").select("total,status,txn_date").eq("is_deleted", false).neq("status", "cancelled").limit(20000);
    if (b.from) q = q.gte("txn_date", b.from);
    if (b.to) q = q.lte("txn_date", b.to);
    const { data } = await q;
    const list: any[] = data ?? [];
    return { title: "Wholesale sale", sub: `${b.from ?? "start"} → ${b.to ?? "today"}`, stats: [{ label: "Total sale", value: sar(list.reduce((s, e) => s + num(e.total), 0)) }, { label: "Invoices", value: String(list.length) }], link: { label: "Open Wholesale", to: "/store-admin" } };
  }
  return null;
}

/* ---------- Wholesale: who owes money / best sellers ---------- */
export async function answerReceivables(): Promise<AnswerCard | null> {
  const cust = await loadAll("pos_customers", "id,name", (q) => q.eq("is_deleted", false).eq("is_active", true), 300);
  const rows = await Promise.all(cust.map(async (c) => {
    const { data } = await supabase.rpc("pos_customer_balance", { _customer_id: c.id });
    const r: any = Array.isArray(data) ? data[0] : data;
    return { name: c.name as string, due: num(r?.current_due) };
  }));
  const owing = rows.filter((r) => r.due > 0.005).sort((a, b) => b.due - a.due);
  const total = owing.reduce((s, r) => s + r.due, 0);
  return {
    title: "Customers who owe money", sub: "Wholesale · current due, biggest first",
    stats: [{ label: "Total receivable", value: sar(total) }, { label: "Customers", value: String(owing.length) }],
    rows: owing.slice(0, 12).map((r) => ({ a: r.name, b: sar(r.due) })),
    link: { label: "Open Wholesale", to: "/store-admin" },
  };
}

export async function answerTopProducts(b: Bounds): Promise<AnswerCard | null> {
  let q = db.from("shop_sales").select("items,txn_date,status").eq("is_deleted", false).neq("status", "cancelled").limit(20000);
  if (b.from) q = q.gte("txn_date", b.from);
  if (b.to) q = q.lte("txn_date", b.to);
  const { data } = await q;
  const m = new Map<string, { qty: number; amt: number }>();
  for (const sale of (data ?? []) as any[]) {
    for (const it of (Array.isArray(sale.items) ? sale.items : []) as any[]) {
      const name = String(it.name ?? "").trim();
      if (!name) continue;
      const chargeable = Math.max(0, num(it.qty) - num(it.free_qty));
      const e = m.get(name) ?? { qty: 0, amt: 0 };
      e.qty += num(it.qty); e.amt += chargeable * num(it.price); m.set(name, e);
    }
  }
  const list = [...m.entries()].sort((a, c) => c[1].amt - a[1].amt);
  return {
    title: "Best selling products", sub: `Wholesale · ${b.from ?? "start"} → ${b.to ?? "today"} · by sale value`,
    stats: [{ label: "Products sold", value: String(list.length) }],
    rows: list.slice(0, 10).map(([k, v]) => ({ a: k, b: sar(v.amt), c: `${fmt(v.qty)} units` })),
    link: { label: "Open Wholesale", to: "/store-admin" },
  };
}

/* ---------- Router ---------- */
/** Keyword routes (run BEFORE the shop ERP flow). */
export type KeywordRoute = "wh-expense" | "wh-sale" | "top" | "recv" | "stock" | "price" | "vault" | "supplier" | "party" | "employee" | "returns" | "orders" | "emps" | "company" | "activity" | null;

/** Pure: which keyword answer a question belongs to (tested offline). */
export function keywordRoute(text: string): KeywordRoute {
  const t = text.toLowerCase();
  const noWh = t.replace(/\bwholesale\b/g, " ");
  if (/\bwholesale\b/.test(t)) {
    if (/\bexpenses?\b/.test(noWh)) return "wh-expense";
    if (/\b(sales?|sold|turnover)\b/.test(noWh)) return "wh-sale";
    if (/\b(best|top)\b.*\b(selling|sold|products?|items?)\b|\bbest\s*sellers?\b/.test(noWh)) return "top";
    if (/\b(customers?|due|baki|statement|receivable|outstanding|owes?)\b/.test(noWh) && !subject(noWh)) return "recv";
  }
  if (/\b(best|top)\b.*\b(selling|sold)\b|\bbest\s*sellers?\b/.test(t)) return "top";
  if (/\b(receivable|receivables|who\s+owes?|owe\s+money|customers?\s+who\s+owes?|customers?\s+(with\s+)?(due|baki|outstanding|balance)|total\s+(due|baki))\b/.test(t) && !subject(t)) return "recv";
  if (/\b(sales?\s+returns?|returns?|refunds?|returned)\b/.test(t) && !/\bstock\s*count\b/.test(t) && !/\b(vat|tax|zatca)\b/.test(t)) return "returns";
  if (/\b(orders?)\b/.test(t) && !/\b(deliver\w*|purchase|payment)\b/.test(t)) return "orders";
  if (/\b(how\s+many|total|count|list|all|number\s+of)\s+(employees?|staff)\b|\b(employees?|staff)\s+(count|list|total)\b|\bwho\s+(works|are\s+the\s+staff)\b/.test(t)) return "emps";
  if (/\bcompany\s+(transactions?|balance|cash|money)\b/.test(t)) return "company";
  if (/\b(recent\s+changes?|last\s+changes?|who\s+(edited|deleted|changed|added)|activity\s*log|audit\s*log|what\s+changed|activity\s+(today|yesterday|now|recent))\b/.test(t)) return "activity";
  if (/\b(stock|inventory|reorder|স্টক)\b/.test(t) && !/\b(shop|azzouz|nujum)\b/.test(t)) return "stock";
  const taxy = /\b(vat|tax|zatca|gross(?!\s+profit)|invoices?|purchase\s*tax|verif\w*|rejected|before\s*tax|after\s*tax|audit(?!\s*log)|(cash|bank)\s*paid|cash\s*remaining)\b/;
  if (taxy.test(t) && !/\bsupplier\s*payments?\b/.test(t)) return "supplier";
  if (/\b(lowest|cheapest|cheap|price|prices|rate|dam|দাম|offers?|deals?|expensive)\b/.test(t)) return "price";
  if (/\bhow\s+much\s+(is|are|does|do)\b/.test(t) && !/\b(sale|sales|sold|expense|expenses|purchase|cash|bank|pos|profit|balance|due|salary|credit|withdraw|stock|vault|document)\b/.test(t)) return "price";
  if (/\b(document|documents|docs?|vault|licen[cs]e|expiring|expired|expiry|ruqsa|baladiya|iqama\s+expiry)\b/.test(t)) return "vault";
  if (/\b(supplier|suppliers|vat|invoice|invoices|purchase tax)\b/.test(t) && !/\bsupplier\s*payments?\b/.test(t)) return "supplier";
  if (/\b(statement|outstanding|baki|due|বাকি|পাওনা)\b/.test(t) && !/\bdue\s*payments?\b/.test(t)) return !subject(t) ? "recv" : "party";
  if (/\b(salary|iqama|mobile|phone)\b/.test(t)) return "employee";
  return null;
}

const inRange = (q: any, col: string, b: Bounds) => { if (b.from) q = q.gte(col, b.from); if (b.to) q = q.lte(col, b.to); return q; };
const rangeLabel = (b: Bounds) => (b.from || b.to ? `${b.from ?? "…"} → ${b.to ?? "…"}` : "all time");

export async function answerReturns(b: Bounds): Promise<AnswerCard | null> {
  let q = db.from("sales_returns").select("return_number,customer_name,return_value,refund_amount,created_at").order("created_at", { ascending: false }).limit(2000);
  if (b.from) q = q.gte("created_at", `${b.from}T00:00:00+03:00`);
  if (b.to) q = q.lte("created_at", `${b.to}T23:59:59+03:00`);
  const { data } = await q;
  const rows = (data ?? []) as any[];
  return {
    title: "Sales returns", sub: `Wholesale · ${rangeLabel(b)}`,
    stats: [{ label: "Returns", value: String(rows.length) }, { label: "Return value", value: sar(rows.reduce((s, r) => s + num(r.return_value), 0)) }, { label: "Refunded", value: sar(rows.reduce((s, r) => s + num(r.refund_amount), 0)) }],
    rows: rows.slice(0, 8).map((r) => ({ a: `${r.return_number ?? "Return"} · ${r.customer_name ?? "—"}`, b: sar(num(r.return_value)) })),
    link: { label: "Open Sales Return", to: "/sales-return" },
  };
}

export async function answerOrders(b: Bounds): Promise<AnswerCard | null> {
  let q = db.from("shop_orders").select("order_number,customer_name,total,status,created_at").eq("is_deleted", false).order("created_at", { ascending: false }).limit(3000);
  if (b.from) q = q.gte("created_at", `${b.from}T00:00:00+03:00`);
  if (b.to) q = q.lte("created_at", `${b.to}T23:59:59+03:00`);
  const { data } = await q;
  const rows = (data ?? []) as any[];
  const by = new Map<string, number>();
  for (const r of rows) by.set(String(r.status), (by.get(String(r.status)) ?? 0) + 1);
  return {
    title: "Website orders", sub: `Store Admin · ${rangeLabel(b)}`,
    stats: [{ label: "Orders", value: String(rows.length) }, { label: "Order value", value: sar(rows.reduce((s, r) => s + num(r.total), 0)) }, ...[...by.entries()].slice(0, 2).map(([k, v]) => ({ label: k, value: String(v) }))],
    rows: rows.slice(0, 8).map((r) => ({ a: `${r.order_number ?? "Order"} · ${r.customer_name ?? "—"} · ${r.status}`, b: sar(num(r.total)) })),
    link: { label: "Open Store Admin", to: "/store-admin" },
  };
}

export async function answerEmployeeList(): Promise<AnswerCard | null> {
  const { data } = await db.from("employees").select("name,shop_name,monthly_salary,status").eq("is_deleted", false).order("name").limit(500);
  const rows = (data ?? []) as any[];
  return {
    title: "Employees", sub: "Active staff list",
    stats: [{ label: "Employees", value: String(rows.length) }, { label: "Monthly salaries", value: sar(rows.reduce((s, r) => s + num(r.monthly_salary), 0)) }],
    rows: rows.slice(0, 15).map((r) => ({ a: `${r.name}${r.shop_name ? " · " + r.shop_name : ""}`, b: r.monthly_salary ? sar(num(r.monthly_salary)) : "—" })),
    link: { label: "Open Employees", to: "/employees" },
  };
}

export async function answerCompanyTxns(b: Bounds): Promise<AnswerCard | null> {
  const { data } = await inRange(db.from("company_transactions").select("txn_date,txn_type,category,amount").eq("is_deleted", false).order("txn_date", { ascending: false }).limit(5000), "txn_date", b);
  const rows = (data ?? []) as any[];
  const by = new Map<string, number>();
  for (const r of rows) by.set(String(r.txn_type), (by.get(String(r.txn_type)) ?? 0) + num(r.amount));
  return {
    title: "Company transactions", sub: `${rangeLabel(b)}`,
    stats: [{ label: "Entries", value: String(rows.length) }, ...[...by.entries()].slice(0, 3).map(([k, v]) => ({ label: k, value: sar(v) }))],
    rows: rows.slice(0, 8).map((r) => ({ a: `${r.txn_date} · ${r.txn_type}${r.category ? " · " + r.category : ""}`, b: sar(num(r.amount)) })),
    link: { label: "Open Company Transactions", to: "/company-transactions" },
  };
}

export async function answerActivity(): Promise<AnswerCard | null> {
  const { data } = await db.from("entity_history").select("entity_type,action,changed_at").order("changed_at", { ascending: false }).limit(10);
  const rows = (data ?? []) as any[];
  return {
    title: "Recent activity", sub: "Latest changes in the app",
    stats: [{ label: "Shown", value: String(rows.length) }],
    rows: rows.map((r) => ({ a: `${String(r.entity_type).replace(/_/g, " ")} · ${r.action}`, b: String(r.changed_at ?? "").slice(0, 16).replace("T", " ") })),
    link: { label: "Open Activity", to: "/activity" },
  };
}

export async function routeKeyword(text: string, b: Bounds): Promise<AnswerCard | null> {
  switch (keywordRoute(text)) {
    case "wh-expense": return answerWholesale("expense", b);
    case "wh-sale": return answerWholesale("sale", b);
    case "top": return answerTopProducts(b);
    case "recv": return answerReceivables();
    case "stock": return answerStock(text);
    case "price": return answerPrice(text);
    case "vault": return answerVault(text);
    case "supplier": return answerSupplier(text, b);
    case "party": return answerParty(text);
    case "employee": return answerEmployee(text);
    case "returns": return answerReturns(b);
    case "orders": return answerOrders(b);
    case "emps": return answerEmployeeList();
    case "company": return answerCompanyTxns(b);
    case "activity": return answerActivity();
    default: return null;
  }
}

/** Last chance: the typed words look like a name of something in the app. */
export async function routeEntity(text: string, b: Bounds): Promise<AnswerCard | null> {
  for (const fn of [() => answerVault(text, true), () => answerParty(text), () => answerEmployee(text), () => answerSupplier(text, b), () => answerStock(text), () => answerPrice(text)]) {
    try { const r = await fn(); if (r && (r.rows?.length || r.stats?.length)) return r; } catch { /* try next */ }
  }
  return null;
}

/** For "Do you mean …?": only things that really resemble the typed words. Empty list = nothing close. */
export async function didYouMean(text: string, shops: string[], cashiers: string[], employees: string[], parties: string[]): Promise<string[]> {
  const words = subject(text).split(" ").filter((w) => w.length >= 3);
  if (!words.length) return [];
  const cands: Array<{ label: string; match: string }> = [
    ...shops.map((n) => ({ label: `Today ${n} Sale`, match: `${n} sale sales` })),
    ...shops.map((n) => ({ label: `Today ${n} Expense`, match: `${n} expense expenses` })),
    ...cashiers.map((n) => ({ label: n, match: n })),
    ...employees.map((n) => ({ label: n, match: n })),
    ...parties.map((n) => ({ label: n, match: n })),
    ...AI_PAGES.map((p) => ({ label: p.label, match: p.label })),
  ];
  // Strict per-word closeness: same word, a prefix, or at most one typo per 4 letters.
  const close = (w: string, c: string): number => {
    const lw = w.toLowerCase(), lc = c.toLowerCase();
    if (lw === lc) return 4;
    if (lw.length >= 4 && (lc.startsWith(lw) || (lc.length >= 4 && lw.startsWith(lc)))) return 3;
    if (lw[0] === lc[0] && lw.length >= 5 && soundKey(lw) === soundKey(lc)) return 3;
    return lev(lw, lc) <= (Math.min(lw.length, lc.length) >= 6 ? 2 : 1) && lw[0] === lc[0] ? 2 : 0;
  };
  const scored: Array<[number, string]> = [];
  for (const c of cands) {
    const toks = c.match.toLowerCase().split(/[^a-z0-9ঀ-৿؀-ۿ]+/).filter(Boolean);
    let total = 0;
    for (const w of words) total += Math.max(0, ...toks.map((t) => close(w, t)));
    if (total > 0) scored.push([total - c.label.length / 1000, c.label]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const top = scored[0]?.[0] ?? 0;
  return [...new Set(scored.filter((x) => x[0] >= top * 0.6).map((x) => x[1]))].slice(0, 4);
}
export { fuzzyScore };
