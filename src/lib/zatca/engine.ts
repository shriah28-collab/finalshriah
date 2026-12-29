// ZATCA e-invoice engine (new system). Fully separate from "80mm by AM".
// All money math is done in integer halalas so lines, VAT, totals, XML and print always reconcile.
import { supabase } from "@/integrations/supabase/client";
import { riyadhToday } from "@/lib/riyadh-time";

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
  ref_line?: number; // for notes: original invoice line no.
  by_amount?: boolean; // note line adjusts amount only, not quantity
};
// `total` is the amount payable. `rounding` (-1/0/+1 halala) is what 15% VAT rounding leaves between it and taxable + VAT.
export type ZatcaTotals = { line_net: number; discount: number; taxable: number; vat: number; rounding?: number; total: number; paid: number; due: number };
export type ZatcaInvoiceRecord = {
  id: string; uuid: string; icv: number; invoice_number: string; sale_id: string | null;
  invoice_type: "standard" | "simplified"; doc_type: "invoice" | "credit" | "debit";
  original_invoice_id?: string | null; note_reason?: string | null;
  issued_at: string; supply_date: string | null; currency: string; payment_means: string | null;
  seller: ZatcaSeller; buyer: ZatcaBuyer; lines: ZatcaLine[]; totals: ZatcaTotals;
  qr_tlv: string | null; zatca_status: string; signed_xml?: string | null; invoice_hash?: string | null;
  validation?: { errors?: string[]; signed?: boolean } | null; zatca_response?: any; created_at?: string;
};

export const toH = (sar: number) => Math.round((Number(sar) || 0) * 100);
export const fmt = (h: number) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(h / 100);
const exclOf = (inclH: number) => Math.round((inclH * 100) / 115);
const vatOf = (netH: number) => Math.round((netH * 15) / 100);

export const isValidVat = (v?: string | null) => !!v && /^3\d{13}3$/.test(v.trim());

/** Invoice type is decided by the buyer, never by the paper size. */
export function decideType(b: ZatcaBuyer, isBusiness: boolean): "standard" | "simplified" {
  return isBusiness && missingForStandard(b).length === 0 ? "standard" : "simplified";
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
  if (!isValidVat(s.vat_number)) m.push("VAT number");
  if (!s.legal_name?.trim()) m.push("Legal name");
  return m;
}

function mkLine(no: number, name: string, unit: string, qty: number, free: number, net: number, ref?: number): ZatcaLine {
  const charged = Math.max(1, qty - free);
  const vat = vatOf(net);
  return { no, name, unit, qty, free_qty: free, unit_price_excl: Math.round(net / charged), net, vat_category: "S", vat_rate: 15, vat, total: net + vat, ...(ref ? { ref_line: ref } : {}) };
}
function sumTotals(lines: ZatcaLine[], taxable: number, paid = 0, payable?: number): ZatcaTotals {
  const line_net = lines.reduce((s, l) => s + l.net, 0);
  if (taxable > line_net) taxable = line_net;
  const vat = vatOf(taxable);
  // e.g. a 10.00 sale: 8.70 + 1.31 = 10.01, so -0.01 rounding keeps the total at what was sold.
  const rounding = payable !== undefined && Math.abs(payable - taxable - vat) <= 1 ? payable - taxable - vat : 0;
  const total = taxable + vat + rounding;
  return { line_net, discount: line_net - taxable, taxable, vat, rounding, total, paid: Math.min(paid, total), due: Math.max(0, total - paid) };
}

/** Lines + totals from a wholesale sale. Item prices are VAT-inclusive; free qty is not charged. */
export function computeFromSale(sale: { items: any[]; total: number; paid_amount: number }) {
  const lines = (sale.items ?? []).map((it: any, i: number) => {
    const qty = Number(it.qty) || 0;
    const free = Math.min(qty, Number(it.free_qty) || 0);
    return mkLine(i + 1, String(it.name ?? ""), String(it.unit ?? "PCE"), qty, free, exclOf(toH(it.price) * (qty - free)));
  });
  return { lines, totals: sumTotals(lines, exclOf(toH(sale.total)), toH(sale.paid_amount), toH(sale.total)) };
}

export type NoteInput = { lineNo: number; qty: number; amountIncl: number }; // amountIncl in halalas (used when qty = 0)

/** Note lines from the original invoice. Credit = qty returned or amount reduced; Debit = extra qty or amount. */
export function computeNote(orig: ZatcaInvoiceRecord, input: NoteInput[]) {
  const lines: ZatcaLine[] = [];
  for (const i of input) {
    const o = orig.lines.find((l) => l.no === i.lineNo);
    if (!o) continue;
    const charged = o.qty - o.free_qty;
    let net = 0, qty = 0;
    if (i.qty > 0 && charged > 0) { qty = i.qty; net = Math.round((o.net * i.qty) / charged); }
    else if (i.amountIncl > 0) { qty = 1; net = exclOf(i.amountIncl); }
    if (net > 0) lines.push({ ...mkLine(lines.length + 1, o.name, o.unit, qty, 0, net, o.no), ...(i.qty > 0 ? {} : { by_amount: true }) });
  }
  const net = lines.reduce((s, l) => s + l.net, 0);
  // A full note must equal the invoice; an amount-only note must equal the amounts typed.
  const payable = net === orig.totals.taxable ? orig.totals.total
    : lines.length && lines.every((l) => l.by_amount) ? input.reduce((s, i) => s + (i.qty > 0 ? 0 : Math.max(0, i.amountIncl)), 0)
    : undefined;
  return { lines, totals: sumTotals(lines, net, 0, payable) };
}

/** Already credited net per original line (to stop over-crediting). */
export function creditedByLine(notes: ZatcaInvoiceRecord[]) {
  const m = new Map<number, { qty: number; net: number }>();
  for (const n of notes) if (n.doc_type === "credit") for (const l of n.lines) {
    if (!l.ref_line) continue;
    const c = m.get(l.ref_line) ?? { qty: 0, net: 0 };
    c.net += l.net; if (!l.by_amount) c.qty += l.qty;
    m.set(l.ref_line, c);
  }
  return m;
}

export async function fetchSeller(): Promise<ZatcaSeller> {
  const { data, error } = await (supabase as any).from("zatca_seller_profile").select("*").eq("id", 1).maybeSingle();
  if (error) throw error;
  return data as ZatcaSeller;
}
export async function fetchInvoiceForSale(saleId: string): Promise<ZatcaInvoiceRecord | null> {
  const { data, error } = await (supabase as any).from("zatca_invoices").select("*").eq("sale_id", saleId).eq("doc_type", "invoice").maybeSingle();
  if (error) throw error;
  return data;
}
export async function fetchNotes(invoiceId: string): Promise<ZatcaInvoiceRecord[]> {
  const { data, error } = await (supabase as any).from("zatca_invoices").select("*").eq("original_invoice_id", invoiceId).order("icv");
  if (error) throw error;
  return data ?? [];
}
export async function fetchEvents(ids: string[]) {
  if (!ids.length) return [];
  const { data } = await (supabase as any).from("zatca_events").select("*").in("invoice_id", ids).order("created_at", { ascending: false });
  return data ?? [];
}

export async function loadSaleContext(saleId: string) {
  const { data: sale, error } = await supabase.from("shop_sales").select("*").eq("id", saleId).maybeSingle();
  if (error || !sale) throw error ?? new Error("Sale not found");
  let cust: any = null;
  if (sale.customer_id) cust = (await (supabase as any).from("pos_customers").select("*").eq("id", sale.customer_id).maybeSingle()).data;
  const buyer: ZatcaBuyer = {
    customer_id: sale.customer_id, name: cust?.name ?? sale.customer_name, name_ar: cust?.name_ar ?? null,
    mobile: cust?.phone ?? sale.customer_mobile, vat_number: cust?.vat_number ?? null, cr_number: cust?.cr_number ?? null,
    building_no: cust?.building_no ?? null, street: cust?.street ?? null, district: cust?.district ?? null,
    city: cust?.city ?? null, postal_code: cust?.postal_code ?? null, country: cust?.country ?? "SA",
  };
  return { sale, cust, buyer, isBusiness: !!cust?.is_business };
}

export type InvoiceSettings = {
  inv_prefix: string; cn_prefix: string; dn_prefix: string; number_digits: number; year_in_number: boolean;
  a4: Record<string, any>; payment_terms_days: number; payment_instructions: string | null;
  bank_name: string | null; bank_account_name: string | null; iban: string | null;
  default_note: string | null; default_terms: string | null;
  credit_reasons: string[]; debit_reasons: string[]; allow_partial_credit: boolean;
  auto_submit: boolean; failure_alert: boolean; cert_expiry_warning: boolean;
};
export async function fetchInvoiceSettings(): Promise<InvoiceSettings> {
  const { data, error } = await (supabase as any).from("invoice_settings").select("*").eq("id", 1).maybeSingle();
  if (error) throw error;
  return data as InvoiceSettings;
}
/** Display snapshot for a new document (presentation only; never affects amounts or XML). */
export function displaySnapshot(st: InvoiceSettings, seller: ZatcaSeller & { website?: string | null }, issuedAt: string, isInvoice: boolean) {
  const due = isInvoice && st.payment_terms_days > 0 ? new Date(new Date(issuedAt).getTime() + st.payment_terms_days * 86400000).toISOString().slice(0, 10) : null;
  return {
    a4: st.a4, due_date: due, payment_instructions: st.payment_instructions, bank_name: st.bank_name,
    bank_account_name: st.bank_account_name, iban: st.iban, note: isInvoice ? st.default_note : null, terms: st.default_terms,
    seller_extra: { phone: seller.phone, email: seller.email, website: seller.website ?? null, logo_url: seller.logo_url },
  };
}

async function uid() { return (await supabase.auth.getUser()).data.user?.id; }

/** Issue (lock) the invoice. Number, UUID and ICV are assigned by the database. */
export async function issueInvoiceForSale(saleId: string, type: "standard" | "simplified") {
  const existing = await fetchInvoiceForSale(saleId);
  if (existing) return existing;
  const [{ sale, buyer }, seller, st] = await Promise.all([loadSaleContext(saleId), fetchSeller(), fetchInvoiceSettings()]);
  const sm = missingForSeller(seller);
  if (sm.length) throw new Error(`Your business details are missing: ${sm.join(", ")}`);
  if (type === "standard") { const bm = missingForStandard(buyer); if (bm.length) throw new Error(`Customer details missing: ${bm.join(", ")}`); }
  const { lines, totals } = computeFromSale(sale as any);
  if (!lines.length) throw new Error("This sale has no items.");
  const issuedAt = new Date().toISOString();
  const { data, error } = await (supabase as any).from("zatca_invoices").insert({
    sale_id: saleId, invoice_type: type, doc_type: "invoice", issued_at: issuedAt, display: displaySnapshot(st, seller, issuedAt, true),
    supply_date: (sale.txn_date ?? sale.created_at)?.slice(0, 10), currency: "SAR",
    payment_means: sale.payment_method, seller, buyer, lines, totals, created_by: await uid(),
  }).select("*").single();
  if (error) { if (String(error.code) === "23505") { const again = await fetchInvoiceForSale(saleId); if (again) return again; } throw error; }
  return data as ZatcaInvoiceRecord;
}

export async function issueNote(orig: ZatcaInvoiceRecord, kind: "credit" | "debit", input: NoteInput[], reason: string, reasonCode: string) {
  const { lines, totals } = computeNote(orig, input);
  if (!lines.length) throw new Error("Choose at least one line with a quantity or amount.");
  const [st, seller] = await Promise.all([fetchInvoiceSettings(), fetchSeller()]);
  const issuedAt = new Date().toISOString();
  const { data, error } = await (supabase as any).from("zatca_invoices").insert({
    doc_type: kind, original_invoice_id: orig.id, invoice_type: orig.invoice_type, issued_at: issuedAt,
    display: { ...displaySnapshot(st, seller, issuedAt, false), seller_extra: (orig as any).display?.seller_extra ?? displaySnapshot(st, seller, issuedAt, false).seller_extra },
    supply_date: riyadhToday(), currency: "SAR", payment_means: orig.payment_means,
    seller: orig.seller, buyer: orig.buyer, lines, totals, note_reason: reason, note_reason_code: reasonCode, created_by: await uid(),
  }).select("*").single();
  if (error) throw error;
  return data as ZatcaInvoiceRecord;
}

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  ready_for_validation: "Ready for validation",
  integration_not_configured: "ZATCA integration not configured",
  pending_clearance: "Pending clearance",
  pending_reporting: "Pending reporting",
  cleared: "Cleared by ZATCA",
  reported: "Reported to ZATCA",
  warning: "Accepted with warnings",
  rejected: "Rejected by ZATCA",
  failed: "Failed",
  not_submitted: "ZATCA integration not configured",
};
export const STATUS_TONE = (s: string) =>
  ["cleared", "reported"].includes(s) ? "ok" : ["rejected", "failed"].includes(s) ? "bad" : "warn";

export const DOC_LABEL = (r: Pick<ZatcaInvoiceRecord, "doc_type" | "invoice_type">) => {
  const s = r.invoice_type === "simplified" ? "Simplified " : "";
  return r.doc_type === "credit" ? `${s}Credit Note` : r.doc_type === "debit" ? `${s}Debit Note` : `${s}Tax Invoice`;
};
