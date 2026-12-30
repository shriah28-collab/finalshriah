import { fetchAllRows } from "@/lib/fetch-all-rows";
import { requireDeleteReason } from "@/lib/entry-rules";
// Price Compare — INDEPENDENT module.
// Uses its own tables: price_compare_products + price_compare_records.
// No dependency on shop_products, shop_purchases, warehouse, or any existing module.

import { supabase } from "@/integrations/supabase/client";

export type PCProduct = {
  id: string;
  name: string;
  barcode: string | null;
  category: string | null;
  brand: string | null;
  unit: string | null;
  notes: string | null;
  image_url: string | null;
  sale_price: number | null;
  /** Pieces in one carton (owner sets it); null = not known. */
  pcs_per_ctn?: number | null;
  /** Unit of sale_price. */
  sale_price_unit?: PUnit;
  /** Arabic-sound reading in Bangla letters (AI, editable). */
  ar_reading?: string | null;
  user_id: string;
  created_by_name?: string | null;
  created_by_role?: string | null;
  created_at?: string | null;
};

export type PCProductInput = Omit<PCProduct, "id" | "user_id" | "created_by_name" | "created_by_role" | "created_at">;
export type PUnit = "ctn" | "pc";


export type PCRecord = {
  id: string;
  product_id: string;
  record_date: string;      // yyyy-mm-dd
  market_name: string | null;
  supplier_name: string | null;
  purchase_price: number;
  /** Invoice number of this price (one company can have several invoices). Null for older records. */
  invoice_no?: string | null;
  /** Unit the price was entered in (old prices: carton). */
  price_unit: PUnit;
  /** Set by viewRecords: the price as entered, before converting to the view unit. */
  entered_price?: number;
  /** Set by viewRecords: could not be converted (pieces per carton unknown) — shown as entered, left out of lowest/highest. */
  unit_off?: boolean;
  selling_price: number | null;
  offer_price: number | null;
  notes: string | null;
  image_url: string | null;
  created_at: string;
  /** Who added this price. */
  user_id?: string | null;
  /** Who last changed it (saved from 12 Dec 2026). */
  updated_by?: string | null;
  updated_at?: string | null;
};

export type PCRecordInput = Omit<PCRecord, "id" | "created_at" | "user_id" | "updated_by" | "updated_at" | "entered_price" | "unit_off">;

export type PCFilters = {
  from: string | null;
  to: string | null;
  supplier: string | null;
};

/* ---------- Products CRUD ---------- */

function mapProduct(r: any): PCProduct {
  return {
    id: r.id,
    name: r.name,
    barcode: r.barcode ?? null,
    category: r.category ?? null,
    brand: r.brand ?? null,
    unit: r.unit ?? null,
    notes: r.notes ?? null,
    image_url: r.image_url ?? null,
    sale_price: r.sale_price == null ? null : Number(r.sale_price),
    pcs_per_ctn: r.pcs_per_ctn == null ? null : Number(r.pcs_per_ctn),
    sale_price_unit: r.sale_price_unit === "pc" ? "pc" : "ctn",
    ar_reading: r.ar_reading ?? null,
    user_id: r.user_id,
    created_by_name: r.created_by_name ?? null,
    created_by_role: r.created_by_role ?? null,
    created_at: r.created_at ?? null,
  };
}

export type PriceChange = Partial<Pick<PCRecord, "id" | "record_date" | "supplier_name" | "purchase_price" | "price_unit" | "image_url" | "invoice_no">> & { action?: "delete" };

export function changedFields<T extends object>(before: Partial<Record<keyof T, unknown>>, after: T): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (before[key] !== after[key]) patch[key] = after[key];
  }
  return patch;
}

export async function saveProductPrices(request: string, id: string | null, product: Partial<PCProductInput>, changes: PriceChange[]) {
  for (const change of changes) {
    if (change.action === "delete" && change.id) await requireDeleteReason("price_compare_records", change.id, "price_compare");
  }
  const { data, error } = await supabase.rpc("pc_save_product", {
    _request: request, _id: id, _product: product, _changes: changes,
  });
  if (error) throw error;
  return mapProduct(Array.isArray(data) ? data[0] : data);
}

export async function searchProducts(opts: {
  q: string;
  category?: string | null;
  limit?: number;
  offset?: number;
}): Promise<PCProduct[]> {
  const limit = opts.limit ?? 40;
  const offset = opts.offset ?? 0;
  const result: PCProduct[] = [];
  while (result.length < limit) {
    const size = Math.min(1000, limit - result.length);
    const start = offset + result.length;
    let qb = supabase
      .from("price_compare_products")
      .select("id,name,barcode,category,brand,unit,notes,image_url,sale_price,pcs_per_ctn,sale_price_unit,ar_reading,user_id,created_by_name,created_by_role,created_at")
      .order("name", { ascending: true }).order("id")
      .range(start, start + size - 1);
    const term = opts.q.trim();
    if (term) qb = qb.or(`name.ilike.%${term}%,barcode.ilike.%${term}%,brand.ilike.%${term}%`);
    if (opts.category) qb = qb.eq("category", opts.category);
    const { data, error } = await qb;
    if (error) throw error;
    result.push(...(data ?? []).map(mapProduct));
    if (!data || data.length < size) break;
  }
  return result;
}

export async function findProductByBarcode(code: string): Promise<PCProduct | null> {
  const { data, error } = await supabase
    .from("price_compare_products")
    .select("id,name,barcode,category,brand,unit,notes,image_url,sale_price,pcs_per_ctn,sale_price_unit,ar_reading,user_id,created_by_name,created_by_role,created_at")
    .eq("barcode", code)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? mapProduct(data) : null;
}

export async function getProductById(id: string): Promise<PCProduct | null> {
  const { data, error } = await supabase
    .from("price_compare_products")
    .select("id,name,barcode,category,brand,unit,notes,image_url,sale_price,pcs_per_ctn,sale_price_unit,ar_reading,user_id,created_by_name,created_by_role,created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? mapProduct(data) : null;
}

export async function listCategories(): Promise<string[]> {
  const { data } = await supabase
    .from("price_compare_products")
    .select("category")
    .not("category", "is", null)
    .limit(2000);
  const set = new Set<string>();
  for (const r of (data ?? []) as any[]) if (r.category) set.add(r.category);
  return [...set].sort();
}

export async function createProduct(input: PCProductInput): Promise<PCProduct> {
  const { data: userData } = await supabase.auth.getUser();
  const user_id = userData.user?.id;
  if (!user_id) throw new Error("Not signed in");
  const { data, error } = await (supabase as any)
    .from("price_compare_products")
    .insert({ ...input, user_id })
    .select("id,name,barcode,category,brand,unit,notes,image_url,sale_price,pcs_per_ctn,sale_price_unit,ar_reading,user_id,created_by_name,created_by_role,created_at")
    .single();
  if (error) throw error;
  return mapProduct(data);
}

export async function updateProduct(id: string, input: Partial<PCProductInput>): Promise<PCProduct> {
  const { data, error } = await (supabase as any)
    .from("price_compare_products")
    .update(input)
    .eq("id", id)
    .select("id,name,barcode,category,brand,unit,notes,image_url,sale_price,pcs_per_ctn,sale_price_unit,ar_reading,user_id,created_by_name,created_by_role,created_at")
    .single();
  if (error) throw error;
  return mapProduct(data);
}

export async function deleteProduct(id: string): Promise<void> {
  await requireDeleteReason("price_compare_products", id, "price_compare");
  const { error } = await supabase.from("price_compare_products").delete().eq("id", id);
  if (error) throw error;
}

/* ---------- Invoice layout rules (per company) ---------- */

export type InvoiceFingerprint = { vat_number: string | null; seller_name: string | null; columns: string[] };

export type InvoiceImportRule = {
  id: string;
  company_id: string;
  /** Plain-English instructions the scanner follows for this company. */
  instructions: string;
  /** The sample invoice picture the rules were learned from. */
  sample_url: string | null;
  /** What the taught sample looked like: VAT no., printed seller name, table columns. */
  fingerprint: InvoiceFingerprint | null;
  updated_by: string | null;
  updated_at: string | null;
};

export function mapRule(r: any): InvoiceImportRule {
  return {
    id: r.id,
    company_id: r.company_id,
    instructions: r.instructions ?? "",
    sample_url: r.sample_url ?? null,
    fingerprint: r.fingerprint ?? null,
    updated_by: r.updated_by ?? null,
    updated_at: r.updated_at ?? null,
  };
}

/** All saved invoice rules (one row per company; the table stays small). */
export async function loadInvoiceRules(): Promise<Map<string, InvoiceImportRule>> {
  const out = new Map<string, InvoiceImportRule>();
  const { data, error } = await (supabase as any).from("price_compare_invoice_rules").select("*");
  if (error) throw error;
  for (const r of (data ?? []) as any[]) out.set(r.company_id, mapRule(r));
  return out;
}

export async function saveInvoiceRule(companyId: string, input: { instructions: string; sample_url: string | null; fingerprint: InvoiceFingerprint | null }): Promise<InvoiceImportRule> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Not signed in");
  const { data, error } = await (supabase as any)
    .from("price_compare_invoice_rules")
    .upsert({ company_id: companyId, instructions: input.instructions, sample_url: input.sample_url, fingerprint: input.fingerprint, updated_by: userData.user.id }, { onConflict: "company_id" })
    .select("*")
    .single();
  if (error) throw error;
  return mapRule(data);
}

export async function deleteInvoiceRule(companyId: string): Promise<void> {
  const { error } = await (supabase as any).from("price_compare_invoice_rules").delete().eq("company_id", companyId);
  if (error) throw error;
}

/* ---------- Name memory: invoice line name → product (per company) ---------- */

export const aliasKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** invoice_name (normalized) → product_id, and "#code:<item code>" → product_id, for one company. */
export async function loadNameAliases(companyId: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const { data, error } = await (supabase as any)
    .from("price_compare_name_aliases").select("invoice_name, product_id, item_code").eq("company_id", companyId);
  if (error) throw error;
  for (const r of (data ?? []) as any[]) {
    out.set(r.invoice_name, r.product_id);
    if (r.item_code) out.set(codeKey(r.item_code), r.product_id);
  }
  return out;
}
export const codeKey = (c: string) => "#code:" + c.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Remember "this invoice line (name and/or item code) = this product" for the company. */
export async function saveNameAlias(companyId: string, invoiceName: string, productId: string, itemCode?: string | null): Promise<void> {
  const k = aliasKey(invoiceName);
  if (!k) return;
  const code = itemCode ? itemCode.toLowerCase().replace(/[^a-z0-9]/g, "") || null : null;
  if (code) await (supabase as any).from("price_compare_name_aliases").delete().eq("company_id", companyId).eq("item_code", code).neq("invoice_name", k);
  const { error } = await (supabase as any).from("price_compare_name_aliases")
    .upsert({ company_id: companyId, invoice_name: k, product_id: productId, item_code: code }, { onConflict: "company_id,invoice_name" });
  if (error) throw error;
}

/* ---------- Corrections (learning) ---------- */
export type PCCorrection = { field: "name" | "price"; ai_value: string | null; final_value: string | null; line_text: string | null };
export async function saveCorrections(companyId: string, list: PCCorrection[]): Promise<void> {
  if (!list.length) return;
  const { error } = await (supabase as any).from("price_compare_import_corrections").insert(list.map((c) => ({ ...c, company_id: companyId })));
  if (error) throw error;
}
/** Latest corrections of one company, as short example lines for the AI. */
export async function correctionExamples(companyId: string, limit = 12): Promise<string[]> {
  const { data, error } = await (supabase as any).from("price_compare_import_corrections")
    .select("field, ai_value, final_value, line_text").eq("company_id", companyId).order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return ((data ?? []) as any[]).map((c) => c.field === "price"
    ? `Line "${c.line_text}": you read unit price ${c.ai_value}, correct was ${c.final_value}.`
    : `You read name "${c.ai_value}", printed name is "${c.final_value}".`);
}
/** Per company: lines imported vs lines the owner had to fix (last N days). */
export async function importAccuracy(days = 30): Promise<Map<string, { total: number; fixed: number }>> {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const { data, error } = await (supabase as any).from("price_compare_imports")
    .select("company_id, lines_total, lines_corrected").gte("created_at", since);
  if (error) throw error;
  const out = new Map<string, { total: number; fixed: number }>();
  for (const r of (data ?? []) as any[]) {
    if (!r.company_id) continue;
    const o = out.get(r.company_id) ?? { total: 0, fixed: 0 };
    o.total += r.lines_total ?? 0; o.fixed += r.lines_corrected ?? 0;
    out.set(r.company_id, o);
  }
  return out;
}

export type NameAlias = { id: string; invoice_name: string; product_id: string; product_name: string | null };
export async function listNameAliases(companyId: string): Promise<NameAlias[]> {
  const { data, error } = await (supabase as any).from("price_compare_name_aliases")
    .select("id, invoice_name, product_id, price_compare_products(name)").eq("company_id", companyId).order("invoice_name");
  if (error) throw error;
  return ((data ?? []) as any[]).map((r) => ({ id: r.id, invoice_name: r.invoice_name, product_id: r.product_id, product_name: r.price_compare_products?.name ?? null }));
}
export async function deleteNameAlias(id: string): Promise<void> {
  const { error } = await (supabase as any).from("price_compare_name_aliases").delete().eq("id", id);
  if (error) throw error;
}

/* ---------- Import history ---------- */

export type PCImport = {
  id: string; company_id: string | null; company_name: string | null; invoice_no: string | null; invoice_date: string | null;
  total: number | null; lines_saved: number; lines_skipped: number; lines_total?: number; lines_corrected?: number; attachment_url: string | null; created_by: string | null; created_at: string;
};
export async function logImport(row: Omit<PCImport, "id" | "created_by" | "created_at">): Promise<void> {
  const { data: u } = await supabase.auth.getUser();
  const { error } = await (supabase as any).from("price_compare_imports").insert({ ...row, created_by: u.user?.id });
  if (error) throw error;
}
export async function findImport(companyId: string, invoiceNo: string): Promise<PCImport | null> {
  const { data, error } = await (supabase as any).from("price_compare_imports").select("*")
    .eq("company_id", companyId).eq("invoice_no", invoiceNo.trim()).order("created_at", { ascending: false }).limit(1);
  if (error) throw error;
  return ((data ?? [])[0] as PCImport) ?? null;
}
export async function listImports(limit = 20): Promise<PCImport[]> {
  const { data, error } = await (supabase as any).from("price_compare_imports").select("*").order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []) as PCImport[];
}

/* ---------- Records CRUD ---------- */

function mapRecord(r: any): PCRecord {
  return {
    id: r.id,
    product_id: r.product_id,
    record_date: r.record_date,
    market_name: r.market_name ?? null,
    supplier_name: r.supplier_name ?? null,
    purchase_price: Number(r.purchase_price) || 0,
    invoice_no: r.invoice_no ?? null,
    price_unit: r.price_unit === "pc" ? "pc" : "ctn",
    selling_price: r.selling_price == null ? null : Number(r.selling_price),
    offer_price: r.offer_price == null ? null : Number(r.offer_price),
    notes: r.notes ?? null,
    image_url: r.image_url ?? null,
    created_at: r.created_at,
    user_id: r.user_id ?? null,
    updated_by: r.updated_by ?? null,
    updated_at: r.updated_at ?? null,
  };
}

export async function loadRecords(productId: string, f: PCFilters): Promise<PCRecord[]> {
  const { data, error } = await fetchAllRows(() => {
    let qb = supabase.from("price_compare_records").select("*").eq("product_id", productId)
      .order("record_date", { ascending: false }).order("created_at", { ascending: false });
    if (f.from) qb = qb.gte("record_date", f.from);
    if (f.to) qb = qb.lte("record_date", f.to);
    if (f.supplier) qb = qb.eq("supplier_name", f.supplier);
    return qb;
  });
  if (error) throw error;
  return (data ?? []).map(mapRecord).sort(newestFirst);
}

export async function listSuppliers(): Promise<string[]> {
  const { data, error } = await fetchAllRows(() => supabase.from("price_compare_records")
    .select("supplier_name").not("supplier_name", "is", null));
  if (error) throw error;
  const set = new Set<string>();
  for (const r of (data ?? []) as any[]) if (r.supplier_name) set.add(r.supplier_name);
  // Companies from Purchase Tax Management → Companies are always in the list too.
  const { data: companies } = await (supabase as any).rpc("price_compare_company_names");
  for (const n of (companies ?? []) as any[]) { const name = typeof n === "string" ? n : n?.price_compare_company_names; if (name) set.add(name); }
  return [...set].sort((a, b) => a.localeCompare(b));
}

export async function createRecord(input: PCRecordInput): Promise<PCRecord> {
  const { data: userData } = await supabase.auth.getUser();
  const user_id = userData.user?.id;
  if (!user_id) throw new Error("Not signed in");
  const { data, error } = await (supabase as any)
    .from("price_compare_records")
    .insert({ ...input, user_id })
    .select("*")
    .single();
  if (error) throw error;
  return mapRecord(data);
}

export async function updateRecord(id: string, input: Partial<PCRecordInput>): Promise<PCRecord> {
  const { data, error } = await (supabase as any)
    .from("price_compare_records")
    .update(input)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return mapRecord(data);
}

export async function deleteRecord(id: string): Promise<void> {
  await requireDeleteReason("price_compare_records", id, "price_compare");
  const { error } = await supabase.from("price_compare_records").delete().eq("id", id);
  if (error) throw error;
}

export type PCProductSummary = {
  lowest: number;
  companies: number;
  lastDate: string;
  records: number;
  lowestCompany: string | null;
  lowestMarket: string | null;
  lowestCompanyLastDate: string | null;
  latestUserId: string | null;
  /** Unit of `lowest`. */
  unit: PUnit;
};

/** Aggregate records for many products in a single query (read-only helper). */
export async function loadProductSummaries(ids: string[], units?: { pcs: Map<string, number | null>; view: PUnit }): Promise<Map<string, PCProductSummary>> {
  const out = new Map<string, PCProductSummary>();
  if (!ids.length) return out;
  // Keep the URL bounded even when the user requests several pages.
  const data: PCRecord[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const page = await fetchAllRows(() => supabase.from("price_compare_records")
      .select("id,created_at,product_id,purchase_price,price_unit,supplier_name,market_name,record_date,user_id")
      .in("product_id", chunk));
    if (page.error) throw page.error;
    data.push(...(page.data ?? []).map(mapRecord));
  }
  const byProd = new Map<string, PCRecord[]>();
  for (const r of data) {
    const group = byProd.get(r.product_id) ?? [];
    group.push(r);
    byProd.set(r.product_id, group);
  }
  for (const [pid, raw] of byProd) {
    const view = units?.view ?? "ctn";
    const converted = viewRecords(raw, units?.pcs.get(pid), view);
    const comparable = converted.filter(r => !r.unit_off);
    const rows = (comparable.length ? comparable : raw).sort(newestFirst);
    const best = rows.filter(r => r.purchase_price > 0).sort(cheapestFirst)[0];
    out.set(pid, {
      lowest: best?.purchase_price ?? 0,
      companies: new Set(rows.map(r => r.supplier_name || r.market_name).filter(Boolean)).size,
      lastDate: rows[0].record_date,
      records: rows.length,
      lowestCompany: best?.supplier_name ?? null,
      lowestMarket: best?.market_name ?? null,
      lowestCompanyLastDate: best?.record_date ?? null,
      latestUserId: rows[0].user_id ?? null,
      unit: comparable.length ? view : rows[0].price_unit,
    });
  }
  return out;
}


/* ---------- Derived aggregates ---------- */

export type PCSummary = {
  currentPurchase: number;
  lastPurchase: number;
  lowest: number;
  highest: number;
  average: number;
  totalRecords: number;
  currentSell: number;
  currentOffer: number;
};

export function newestFirst(a: PCRecord, b: PCRecord) {
  return b.record_date.localeCompare(a.record_date) || (b.created_at ?? "").localeCompare(a.created_at ?? "") || b.id.localeCompare(a.id);
}

export function cheapestFirst(a: PCRecord, b: PCRecord) {
  return a.purchase_price - b.purchase_price || newestFirst(a, b);
}

export function computeSummary(rows: PCRecord[], sale = 0): PCSummary {
  if (!rows.length) {
    return { currentPurchase: 0, lastPurchase: 0, lowest: 0, highest: 0, average: 0, totalRecords: 0, currentSell: sale, currentOffer: 0 };
  }
  const sorted = [...rows].sort(newestFirst);
  const prices = sorted.map((l) => l.purchase_price).filter((p) => p > 0);
  const avg = prices.length ? prices.reduce((s, p) => s + p, 0) / prices.length : 0;
  return {
    currentPurchase: sorted[0]?.purchase_price ?? 0,
    lastPurchase: sorted[1]?.purchase_price ?? sorted[0]?.purchase_price ?? 0,
    lowest: prices.length ? Math.min(...prices) : 0,
    highest: prices.length ? Math.max(...prices) : 0,
    average: avg,
    totalRecords: rows.length,
    currentSell: sorted[0]?.selling_price ?? sale,
    currentOffer: sorted[0]?.offer_price ?? 0,
  };
}

export type PCSupplierRow = {
  supplier: string;
  last: number;
  lowest: number;
  highest: number;
  average: number;
  count: number;
  lastDate: string;
};

export function bySupplier(rows: PCRecord[]): PCSupplierRow[] {
  const map = new Map<string, PCRecord[]>();
  for (const l of rows) {
    const key = l.supplier_name || l.market_name || "—";
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(l);
  }
  const out: PCSupplierRow[] = [];
  for (const [supplier, ls] of map) {
    const sorted = [...ls].sort(newestFirst);
    const prices = ls.map((l) => l.purchase_price).filter((p) => p > 0);
    const avg = prices.length ? prices.reduce((s, p) => s + p, 0) / prices.length : 0;
    out.push({
      supplier,
      last: sorted[0]?.purchase_price ?? 0,
      lowest: prices.length ? Math.min(...prices) : 0,
      highest: prices.length ? Math.max(...prices) : 0,
      average: avg,
      count: ls.length,
      lastDate: sorted[0]?.record_date ?? "",
    });
  }
  return out.sort((a, b) => (a.lowest || Infinity) - (b.lowest || Infinity));
}

export type PCHistoryRow = PCRecord & { prev: number; delta: number; deltaPct: number };
export function withDeltas(rows: PCRecord[]): PCHistoryRow[] {
  const chrono = [...rows].sort(newestFirst).reverse();
  let prev = 0;
  const out: PCHistoryRow[] = chrono.map((l) => {
    const p = prev;
    const delta = p ? l.purchase_price - p : 0;
    const deltaPct = p ? (delta / p) * 100 : 0;
    prev = l.purchase_price;
    return { ...l, prev: p, delta, deltaPct };
  });
  return out.reverse();
}

/* ---------- Import drafts (resume an unfinished Check prices) ---------- */
export type PCImportDraft = { id: string; created_by: string; company_id: string | null; company_name: string | null; invoice_no: string | null; line_count: number; state: any; updated_at: string };
export async function saveImportDraft(id: string | null, d: { company_id: string | null; company_name: string | null; invoice_no: string | null; line_count: number; state: any }): Promise<string> {
  const row = { ...d, updated_at: new Date().toISOString() };
  if (id) {
    const { error } = await (supabase as any).from("price_compare_import_drafts").update(row).eq("id", id);
    if (error) throw error;
    return id;
  }
  const { data, error } = await (supabase as any).from("price_compare_import_drafts").insert(row).select("id").single();
  if (error) throw error;
  return data.id as string;
}
/** My drafts (admins also see staff drafts). Drafts older than 7 days are removed first. */
export async function listImportDrafts(): Promise<PCImportDraft[]> {
  const { data: u } = await supabase.auth.getUser();
  const me = u.user?.id;
  if (me) await (supabase as any).from("price_compare_import_drafts").delete().eq("created_by", me).lt("updated_at", new Date(Date.now() - 7 * 864e5).toISOString());
  const { data, error } = await (supabase as any).from("price_compare_import_drafts")
    .select("id,created_by,company_id,company_name,invoice_no,line_count,state,updated_at").order("updated_at", { ascending: false }).limit(10);
  if (error) throw error;
  return (data ?? []) as PCImportDraft[];
}
export async function deleteImportDraft(id: string): Promise<void> {
  const { error } = await (supabase as any).from("price_compare_import_drafts").delete().eq("id", id);
  if (error) throw error;
}

/* ---------- Product matching rules (owner) ---------- */
export type PCMatchRule = { id: string; kind: "same" | "ignore" | "must"; words: string[] };
export async function loadMatchRules(): Promise<PCMatchRule[]> {
  const { data, error } = await (supabase as any).from("price_compare_match_rules").select("id,kind,words").order("created_at");
  if (error) throw error;
  return (data ?? []) as PCMatchRule[];
}
export async function addMatchRule(kind: PCMatchRule["kind"], words: string[]): Promise<void> {
  const clean = [...new Set(words.map((w) => w.trim().toUpperCase()).filter(Boolean))];
  if (!clean.length) throw new Error("Write at least one word.");
  if (kind === "same" && clean.length < 2) throw new Error("Write two or more words that mean the same.");
  const { error } = await (supabase as any).from("price_compare_match_rules").insert({ kind, words: clean });
  if (error) throw error;
}
export async function deleteMatchRule(id: string): Promise<void> {
  const { error } = await (supabase as any).from("price_compare_match_rules").delete().eq("id", id);
  if (error) throw error;
}


/* ---------- Carton / piece ---------- */
/** Price of `from` unit expressed in `to` unit; null when pieces per carton are unknown. */
export function convPrice(price: number, from: PUnit, pcs: number | null | undefined, to: PUnit): number | null {
  if (from === to) return price;
  if (!pcs || pcs <= 0) return null;
  return to === "pc" ? price / pcs : price * pcs;
}
/** Records with prices in the view unit (purchase / selling / offer). Not convertible → kept as entered with unit_off. */
export function viewRecords(rows: PCRecord[], pcs: number | null | undefined, view: PUnit): PCRecord[] {
  return rows.map((r) => {
    const v = convPrice(r.purchase_price, r.price_unit, pcs, view);
    if (v == null) return { ...r, entered_price: r.purchase_price, unit_off: true };
    const c = (x: number | null) => (x == null ? null : convPrice(x, r.price_unit, pcs, view));
    return { ...r, entered_price: r.purchase_price, purchase_price: v, selling_price: c(r.selling_price), offer_price: c(r.offer_price), unit_off: false };
  });
}
/** Unit name for labels. */
export const unitLabel = (u: PUnit) => (u === "pc" ? "pc" : "ctn");

/** Pack numbers already written in a name: *30, X30, ×30, 30*, 6X … */
function packNumbers(name: string): number[] {
  const out: number[] = [];
  // after a sign: *30, X30, ×30 (not a size like X375GM)
  for (const m of name.matchAll(/[*x×]\s*(\d{1,3})(?![\d.])(?!\s*(?:ml|l|ltr|lr|g|gm|gr|kg|oz|lb|cm|mm)\b)/gi)) out.push(Number(m[1]));
  // before a sign: 30*250, 12 X 375, 6X(1.5KG)
  for (const m of name.matchAll(/(?<![\d.])(\d{1,3})(?=\s*[*x×])/gi)) out.push(Number(m[1]));
  return out.filter((n) => n > 1);
}
/** Pieces per carton guessed from a name: "18*500ML" → 18, "500*18" → 18, "185*30" → 30, "(28+1)*4" → 4. */
export function packFromName(name: string): number | null {
  const after: number[] = [], before: number[] = [];
  for (const m of name.matchAll(/[*x×]\s*(\d{1,3})(?![\d.])(?!\s*(?:ml|l|ltr|lr|g|gm|gr|kg|oz|lb|cm|mm)\b)/gi)) after.push(Number(m[1]));
  for (const m of name.matchAll(/(?<![\d.])(\d{1,3})(?=\s*[*x×])(?!\s*[*x×]\s*\d{1,3}\s*(?:ml|l|ltr|lr|g|gm|gr|kg|oz|lb)\b(?!\S))/gi)) before.push(Number(m[1]));
  const ok = (n: number) => n >= 2 && n <= 100;
  // a size like 500ML right after the sign means the number before the sign is the pack
  for (const m of name.matchAll(/(?<![\d.])(\d{1,3})\s*[*x×]\s*\d+(?:\.\d+)?\s*(?:ml|l|ltr|lr|g|gm|gr|kg|oz|lb)\b/gi)) if (ok(Number(m[1]))) return Number(m[1]);
  return after.find(ok) ?? before.find(ok) ?? null;
}
/** Name as shown on the Carton tab: "Almarai Milk 1L ×12 pcs" (skipped when the name already says it). */
export function packName(name: string, pcs: number | null | undefined, view: PUnit): string {
  if (view !== "ctn" || !pcs || pcs < 2) return name;
  return packNumbers(name).includes(pcs) ? name : `${name} ×${pcs} pcs`;
}
/** Name says another pack size than "Pieces in 1 carton" (e.g. *24 but 12 set). */
export function packMismatch(name: string, pcs: number | null | undefined): boolean {
  if (!pcs) return false;
  const nums = packNumbers(name);
  return nums.length > 0 && !nums.includes(pcs);
}

export type CompareMode = "latest" | "historical";

/**
 * One row per company, cheapest first.
 * - latest: each company's newest record (by invoice date, then time / id) → today's price.
 * - historical: each company's lowest record ever → its all-time low, with that record's date.
 * Old records are never changed or removed here; this only chooses which one to show.
 */
export function companyView(rows: PCRecord[], mode: CompareMode): PCRecord[] {
  const pick = new Map<string, PCRecord>();
  for (const r of rows) {
    const key = r.supplier_name || r.market_name || "—";
    const cur = pick.get(key);
    if (!cur) { pick.set(key, r); continue; }
    if (mode === "latest") {
      if (newestFirst(r, cur) < 0) pick.set(key, r);
    } else if (r.purchase_price < cur.purchase_price || (r.purchase_price === cur.purchase_price && newestFirst(r, cur) < 0)) {
      pick.set(key, r);
    }
  }
  return [...pick.values()].sort(cheapestFirst);
}
