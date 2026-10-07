// ZATCA e-invoice engine (new system). Fully separate from "80mm by AM".
// All money math is done in integer halalas so lines, VAT, totals, QR and print always reconcile.
import { supabase } from "@/integrations/supabase/client";

export const VAT_RATE_BP = 1500; // 15.00% in basis points

export type ZatcaSeller = {
  legal_name: string; legal_name_ar: string; vat_number: string; cr_number?: string | null;
  building_no?: string | null; street?: string | null; district?: string | null; city?: string | null;
  postal_code?: string | null; country_subdivision?: string | null; country: string;
  additional_address?: string | null; phone?: string | null; email?: string | null; logo_url?: string | null;
};
export type ZatcaBuyer = {
  customer_id?: string | null; name: string; name_ar?: string | null; mobile?: string | null;
  vat_number?: string | null; cr_number?: string | null; building_no?: string | null; street?: string | null;
  district?: string | null; city?: string | null; postal_code?: string | null; country?: string | null;
};
export type ZatcaLine = {
  no: number; name: string; unit: string; qty: number; free_qty: number;
  unit_price_excl: number; // halalas
  net: number; vat_category: "S"; vat_rate: number; vat: number; total: number; // halalas
};
export type ZatcaTotals = {
  line_net: number; discount: number; taxable: number; vat: number; total: number;
  paid: number; due: number; // halalas
};
export type ZatcaInvoiceRecord = {
  id: string; uuid: string; icv: number; invoice_number: string; sale_id: string | null;
  invoice_type: "standard" | "simplified"; doc_type: "invoice" | "credit" | "debit";
  issued_at: string; supply_date: string | null; currency: string; payment_means: string | null;
  seller: ZatcaSeller; buyer: ZatcaBuyer; lines: ZatcaLine[]; totals: ZatcaTotals;
  qr_tlv: string | null; zatca_status: string;
};

export const toH = (sar: number) => Math.round((Number(sar) || 0) * 100);
export const fromH = (h: number) => h / 100;
export const fmt = (h: number) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(h / 100);
const exclOf = (inclH: number) => Math.round((inclH * 10000) / (10000 + VAT_RATE_BP));

/** Saudi VAT number: 15 digits, starts and ends with 3. */
export const isValidVat = (v?: string | null) => !!v && /^3\d{13}3$/.test(v.trim());

/** Invoice type is decided by the buyer, never by the paper size. */
export function decideType(b: ZatcaBuyer, isBusiness: boolean): "standard" | "simplified" {
  return isBusiness && isValidVat(b.vat_number) ? "standard" : "simplified";
}

export function missingForStandard(b: ZatcaBuyer): string[] {
  const m: string[] = [];
  if (!isValidVat(b.vat_number)) m.push("VAT number (15 digits, starts and ends with 3)");
  if (!b.street?.trim()) m.push("Street");
  if (!b.building_no?.trim() || !/^\d{4}$/.test(b.building_no.trim())) m.push("Building number (4 digits)");
  if (!b.district?.trim()) m.push("District");
  if (!b.city?.trim()) m.push("City");
  if (!b.postal_code?.trim() || !/^\d{5}$/.test(b.postal_code.trim())) m.push("Postal code (5 digits)");
  return m;
}

export function missingForSeller(s: ZatcaSeller): string[] {
  const m: string[] = [];
  if (!isValidVat(s.vat_number)) m.push("Seller VAT number");
  if (!s.legal_name?.trim()) m.push("Seller legal name");
  return m;
}

/** Build lines + totals from a wholesale sale. Item prices are VAT-inclusive; free qty is not charged. */
export function computeFromSale(sale: { items: any[]; total: number; paid_amount: number }) {
  const lines: ZatcaLine[] = (sale.items ?? []).map((it: any, i: number) => {
    const qty = Number(it.qty) || 0;
    const free = Math.min(qty, Number(it.free_qty) || 0);
    const charge = qty - free;
    const unitIncl = toH(it.price);
    const incl = unitIncl * charge;
    const net = exclOf(incl);
    return {
      no: i + 1, name: String(it.name ?? ""), unit: String(it.unit ?? "PCE"), qty, free_qty: free,
      unit_price_excl: exclOf(unitIncl), net, vat_category: "S", vat_rate: 15, vat: incl - net, total: incl,
    };
  });
  const line_net = lines.reduce((s, l) => s + l.net, 0);
  const total = toH(sale.total);
  const taxable = exclOf(total);
  const vat = total - taxable;
  const discount = Math.max(0, line_net - taxable);
  const paid = Math.min(total, toH(sale.paid_amount));
  return { lines, totals: { line_net, discount, taxable, vat, total, paid, due: total - paid } as ZatcaTotals };
}

// ── QR (TLV). Tags 1–5 now; tags 6–9 (hash, signature, key) are added once ZATCA onboarding is done.
export function buildTlvBase64(fields: [number, string][]): string {
  const enc = new TextEncoder();
  const parts: number[] = [];
  for (const [tag, value] of fields) {
    const b = enc.encode(value);
    parts.push(tag, b.length, ...b);
  }
  let bin = "";
  for (const x of parts) bin += String.fromCharCode(x);
  return btoa(bin);
}

export async function fetchSeller(): Promise<ZatcaSeller> {
  const { data, error } = await (supabase as any).from("zatca_seller_profile").select("*").eq("id", 1).maybeSingle();
  if (error) throw error;
  return data as ZatcaSeller;
}

export async function fetchInvoiceForSale(saleId: string): Promise<ZatcaInvoiceRecord | null> {
  const { data, error } = await (supabase as any).from("zatca_invoices").select("*")
    .eq("sale_id", saleId).eq("doc_type", "invoice").maybeSingle();
  if (error) throw error;
  return data as ZatcaInvoiceRecord | null;
}

export async function loadSaleContext(saleId: string) {
  const { data: sale, error } = await supabase.from("shop_sales").select("*").eq("id", saleId).maybeSingle();
  if (error || !sale) throw error ?? new Error("Sale not found");
  let cust: any = null;
  if (sale.customer_id) {
    const r = await (supabase as any).from("pos_customers").select("*").eq("id", sale.customer_id).maybeSingle();
    cust = r.data;
  }
  const buyer: ZatcaBuyer = {
    customer_id: sale.customer_id, name: cust?.name ?? sale.customer_name, name_ar: cust?.name_ar ?? null,
    mobile: cust?.phone ?? sale.customer_mobile, vat_number: cust?.vat_number ?? null, cr_number: cust?.cr_number ?? null,
    building_no: cust?.building_no ?? null, street: cust?.street ?? null, district: cust?.district ?? null,
    city: cust?.city ?? null, postal_code: cust?.postal_code ?? null, country: cust?.country ?? "SA",
  };
  return { sale, cust, buyer, isBusiness: !!cust?.is_business };
}

/** Issue (lock) the invoice. Once issued it can never be edited or deleted. */
export async function issueInvoiceForSale(saleId: string, type: "standard" | "simplified"): Promise<ZatcaInvoiceRecord> {
  const existing = await fetchInvoiceForSale(saleId);
  if (existing) return existing;
  const [{ sale, buyer }, seller] = await Promise.all([loadSaleContext(saleId), fetchSeller()]);
  const sm = missingForSeller(seller);
  if (sm.length) throw new Error(`Seller details missing: ${sm.join(", ")}`);
  if (type === "standard") {
    const bm = missingForStandard(buyer);
    if (bm.length) throw new Error(`Customer details missing for a Standard invoice: ${bm.join(", ")}`);
  }
  const { lines, totals } = computeFromSale(sale as any);
  if (!lines.length) throw new Error("This sale has no items.");
  const issuedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const qr = buildTlvBase64([
    [1, seller.legal_name], [2, seller.vat_number], [3, issuedAt], [4, fmtPlain(totals.total)], [5, fmtPlain(totals.vat)],
  ]);
  const { data: u } = await supabase.auth.getUser();
  const prefix = type === "standard" ? "STD" : "SIM";
  const { data, error } = await (supabase as any).from("zatca_invoices").insert({
    invoice_number: `${prefix}-${String(sale.invoice_number).padStart(6, "0")}`,
    sale_id: saleId, invoice_type: type, doc_type: "invoice", issued_at: issuedAt,
    supply_date: (sale.txn_date ?? sale.created_at)?.slice(0, 10), currency: "SAR",
    payment_means: sale.payment_method, seller, buyer, lines, totals, qr_tlv: qr, created_by: u.user?.id,
  }).select("*").single();
  if (error) {
    if (String(error.code) === "23505") { const again = await fetchInvoiceForSale(saleId); if (again) return again; }
    throw error;
  }
  return data as ZatcaInvoiceRecord;
}

const fmtPlain = (h: number) => (h / 100).toFixed(2);

export const STATUS_LABEL: Record<string, string> = {
  not_submitted: "Not sent to ZATCA yet",
  cleared: "Cleared by ZATCA",
  reported: "Reported to ZATCA",
  rejected: "Rejected by ZATCA",
};
