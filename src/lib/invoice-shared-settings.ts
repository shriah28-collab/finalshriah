// Shared Invoice Settings — the single source of truth read by BOTH the A4 invoice
// and the existing "88mm by AM" receipt. Values live in the database
// (invoice_settings row id=1 + zatca_seller_profile row id=1). Nothing here
// calculates money: amounts always come from src/lib/zatca/engine.ts.
import { supabase } from "@/integrations/supabase/client";
import { fetchCustomerBalance } from "@/lib/pos-ledger";

export type InvoiceFormat = "a4" | "am80";
export type ColPref = { key: string; on: boolean };

export type SharedInvoiceSettings = {
  default_format: InvoiceFormat;
  show_footer: boolean; footer_text: string | null;
  footer_show_phone: boolean; footer_show_email: boolean; footer_show_website: boolean;
  footer_show_bank: boolean; footer_show_terms: boolean; footer_show_instructions: boolean;
  footer_show_signature: boolean; footer_show_stamp: boolean;
  show_old_balance: boolean; show_total_outstanding: boolean;
  old_balance_label: string; outstanding_label: string;
  a4_columns: ColPref[]; am80_fields: ColPref[];
  payment_instructions: string | null; default_terms: string | null;
  bank_name: string | null; bank_account_name: string | null; iban: string | null;
};
export type SharedSeller = {
  legal_name: string; legal_name_ar: string | null; vat_number: string; cr_number: string | null;
  building_no: string | null; street: string | null; district: string | null; city: string | null;
  postal_code: string | null; country: string | null; additional_address: string | null;
  phone: string | null; email: string | null; website: string | null; logo_url: string | null;
};

/** Column catalogue. `req` = can't be hidden (keeps the document financially clear). */
export const A4_COLUMNS: { key: string; label: string; req?: boolean }[] = [
  { key: "no", label: "#" },
  { key: "name", label: "Product / Service", req: true },
  { key: "sku", label: "SKU" },
  { key: "description", label: "Description" },
  { key: "qty", label: "Quantity", req: true },
  { key: "unit", label: "Unit" },
  { key: "unit_price", label: "Unit Price" },
  { key: "discount", label: "Discount" },
  { key: "taxable", label: "Taxable Amount" },
  { key: "vat_pct", label: "VAT %" },
  { key: "vat", label: "VAT Amount" },
  { key: "total", label: "Line Total", req: true },
];
export const AM80_FIELDS: { key: string; label: string; req?: boolean }[] = [
  { key: "name", label: "Product", req: true },
  { key: "sku", label: "SKU" },
  { key: "qty", label: "Quantity", req: true },
  { key: "unit_price", label: "Unit Price" },
  { key: "vat", label: "VAT" },
  { key: "total", label: "Line Total", req: true },
];

/** Merge saved prefs with the catalogue: keeps saved order, adds new keys, forces required ON. */
export function normalizeCols(saved: ColPref[] | null | undefined, cat: { key: string; req?: boolean }[]): ColPref[] {
  const list = (Array.isArray(saved) ? saved : []).filter((c) => cat.some((k) => k.key === c.key));
  for (const k of cat) if (!list.some((c) => c.key === k.key)) list.push({ key: k.key, on: true });
  return list.map((c) => ({ key: c.key, on: cat.find((k) => k.key === c.key)?.req ? true : !!c.on }));
}
export const colOn = (cols: ColPref[], key: string) => !!cols.find((c) => c.key === key)?.on;

let cache: { at: number; v: Promise<{ st: SharedInvoiceSettings; seller: SharedSeller }> } | null = null;

/** Loads the shared settings + business profile (cached for 30 s; cleared on save). */
export function fetchSharedInvoiceSettings() {
  // Short dedupe window only (bursts of builds), so prints always reflect the latest save.
  if (cache && Date.now() - cache.at < 3_000) return cache.v;
  const v = (async () => {
    const [a, b] = await Promise.all([
      (supabase as any).from("invoice_settings").select("*").eq("id", 1).maybeSingle(),
      (supabase as any).from("zatca_seller_profile").select("*").eq("id", 1).maybeSingle(),
    ]);
    if (a.error) throw a.error;
    if (b.error) throw b.error;
    // A user without read access (or a missing row) must not crash the report/invoice builders: fall back to defaults.
    const st = ((a.data ?? { default_format: "am80" }) as unknown) as SharedInvoiceSettings;
    st.a4_columns = normalizeCols(st.a4_columns, A4_COLUMNS);
    st.am80_fields = normalizeCols(st.am80_fields, AM80_FIELDS);
    return { st, seller: (b.data ?? {}) as SharedSeller };
  })();
  cache = { at: Date.now(), v };
  v.catch((e) => { cache = null; console.warn("[invoice-settings] could not load shared settings", e); });
  return v;
}
export function invalidateSharedInvoiceSettings() { cache = null; }

/** Central resolver used by every generic "Invoice" action. */
export async function getDefaultInvoiceFormat(): Promise<InvoiceFormat> {
  try { return (await fetchSharedInvoiceSettings()).st.default_format === "a4" ? "a4" : "am80"; } catch { return "am80"; }
}

/**
 * Generic "Invoice / Print Invoice" entry: opens the default format for a sale.
 * `am80` is called when the default is 88mm by AM (keeps each caller's own AM80 flow).
 */
export async function openDefaultInvoiceForSale(saleId: string, am80: () => Promise<void> | void) {
  const f = await getDefaultInvoiceFormat();
  if (f === "a4") window.dispatchEvent(new CustomEvent("lovable:zatca-a4", { detail: { saleId } }));
  else await am80();
}

export const sellerAddress = (s: Partial<SharedSeller>) =>
  [s.building_no, s.street, s.district, s.city, s.postal_code].filter(Boolean).join(", ");

/**
 * Customer account balance around a sale, from the existing ledger source
 * (pos_customer_balance: opening + sales − payments/credits). Informational
 * only — never part of the tax invoice total.
 */
export async function fetchSaleAccountBalance(saleId: string): Promise<{ previous: number; current: number; outstanding: number } | null> {
  const { data: s } = await supabase.from("shop_sales").select("customer_id,due_amount,total,prev_balance" as "*").eq("id", saleId).maybeSingle();
  const cid = (s as any)?.customer_id as string | null;
  if (!s || !cid) return null;
  const bal = await fetchCustomerBalance(cid);
  const outstanding = Number(bal.current_due ?? 0);
  const saved = (s as any).prev_balance;
  const previous = saved != null ? Number(saved) : Math.max(0, outstanding - Number((s as any).due_amount ?? 0));
  return { previous, current: Number((s as any).total ?? 0), outstanding };
}

/** SKU / description lookup for display only (never changes invoice data). */
export async function fetchProductInfo(productIds: (string | null | undefined)[]) {
  const ids = [...new Set(productIds.filter(Boolean) as string[])];
  const m = new Map<string, { sku?: string; description?: string }>();
  if (!ids.length) return m;
  const { data } = await (supabase as any).from("shop_products_safe").select("id,item_code,description").in("id", ids);
  for (const r of data ?? []) m.set(r.id, { sku: r.item_code ?? undefined, description: r.description ?? undefined });
  return m;
}

/** Live A4 presentation inputs for a sale's document (settings + account balance + SKU/description). */
export async function loadA4Live(saleId: string | null | undefined) {
  const { st } = await fetchSharedInvoiceSettings();
  if (!saleId) return { st };
  const [balance, sale] = await Promise.all([
    st.show_old_balance ? fetchSaleAccountBalance(saleId).catch(() => null) : Promise.resolve(null),
    supabase.from("shop_sales").select("items").eq("id", saleId).maybeSingle().then((r) => r.data as any),
  ]);
  const items: any[] = (sale?.items as any[]) ?? [];
  const pi = await fetchProductInfo(items.map((i) => i.product_id)).catch(() => new Map());
  const info = new Map<number, { sku?: string; description?: string }>();
  items.forEach((it, i) => { const v = it.product_id ? pi.get(it.product_id) : undefined; if (v) info.set(i + 1, v); });
  return { st, balance, info };
}
