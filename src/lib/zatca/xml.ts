// ZATCA UBL 2.1 XML for invoices, credit notes and debit notes (built from the stored record only).
import type { ZatcaInvoiceRecord } from "./engine";

const x = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const a = (h: number) => (h / 100).toFixed(2);
const el = (t: string, v: unknown, attrs = "") => `<${t}${attrs}>${x(v)}</${t}>`;
const sar = ' currencyID="SAR"';

/** ZATCA document type codes (UN/CEFACT 1001) and transaction subtype name. */
export const TYPE_CODE = { invoice: "388", credit: "381", debit: "383" } as const;
export const subtype = (t: "standard" | "simplified") => (t === "standard" ? "0100000" : "0200000");
export const PAYMENT_CODE: Record<string, string> = { cash: "10", bank: "42", card: "48", credit: "30", due: "30" };
export const INITIAL_PIH = "NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==";

function party(p: any, supplier: boolean) {
  const id = p.cr_number ? `<cac:PartyIdentification>${el("cbc:ID", p.cr_number, ' schemeID="CRN"')}</cac:PartyIdentification>` : "";
  const addr = `<cac:PostalAddress>${p.street ? el("cbc:StreetName", p.street) : ""}${p.building_no ? el("cbc:BuildingNumber", p.building_no) : ""}${p.district ? el("cbc:CitySubdivisionName", p.district) : ""}${p.city ? el("cbc:CityName", p.city) : ""}${p.postal_code ? el("cbc:PostalZone", p.postal_code) : ""}<cac:Country>${el("cbc:IdentificationCode", p.country || "SA")}</cac:Country></cac:PostalAddress>`;
  const vat = p.vat_number ? `<cac:PartyTaxScheme>${el("cbc:CompanyID", p.vat_number)}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : supplier ? "" : `<cac:PartyTaxScheme><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>`;
  const name = `<cac:PartyLegalEntity>${el("cbc:RegistrationName", supplier ? p.legal_name : p.name)}</cac:PartyLegalEntity>`;
  return `<cac:Party>${id}${addr}${vat}${name}</cac:Party>`;
}

export type XmlParts = { ublExtensions?: string; qr?: string; pih: string; originalNumber?: string };

/** Full document. When ublExtensions/qr are omitted the output is exactly the hashed form. */
export function buildXml(r: ZatcaInvoiceRecord & { note_reason?: string | null }, parts: XmlParts) {
  const d = new Date(r.issued_at);
  const date = d.toISOString().slice(0, 10);
  const time = d.toISOString().slice(11, 19);
  const t = r.totals;
  const lines = r.lines.filter((l) => l.net > 0 || l.qty - l.free_qty > 0).map((l) => {
    const q = Math.max(0, l.qty - l.free_qty) || 1;
    return `<cac:InvoiceLine>${el("cbc:ID", l.no)}${el("cbc:InvoicedQuantity", q, ` unitCode="${l.unit || "PCE"}"`)}${el("cbc:LineExtensionAmount", a(l.net), sar)}<cac:TaxTotal>${el("cbc:TaxAmount", a(l.vat), sar)}${el("cbc:RoundingAmount", a(l.total), sar)}</cac:TaxTotal><cac:Item>${el("cbc:Name", l.name)}<cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>15.00</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item><cac:Price>${el("cbc:PriceAmount", (l.unit_price_excl / 100).toFixed(2), sar)}</cac:Price></cac:InvoiceLine>`;
  }).join("");
  const billing = r.doc_type !== "invoice" && parts.originalNumber
    ? `<cac:BillingReference><cac:InvoiceDocumentReference>${el("cbc:ID", parts.originalNumber)}</cac:InvoiceDocumentReference></cac:BillingReference>` : "";
  const pm = PAYMENT_CODE[String(r.payment_means ?? "cash").toLowerCase()] ?? "10";
  const reason = r.doc_type !== "invoice" ? el("cbc:InstructionNote", r.note_reason ?? "") : "";
  const discount = t.discount > 0
    ? `<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:AllowanceChargeReason>discount</cbc:AllowanceChargeReason>${el("cbc:Amount", a(t.discount), sar)}<cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>15.00</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:AllowanceCharge>` : "";
  const qrRef = parts.qr ? `<cac:AdditionalDocumentReference><cbc:ID>QR</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${parts.qr}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>` : "";
  const sig = parts.ublExtensions ? `<cac:Signature><cbc:ID>urn:oasis:names:specification:ubl:signature:Invoice</cbc:ID><cbc:SignatureMethod>urn:oasis:names:specification:ubl:dsig:enveloped:xades</cbc:SignatureMethod></cac:Signature>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">`
    + (parts.ublExtensions ?? "")
    + `<cbc:ProfileID>reporting:1.0</cbc:ProfileID>${el("cbc:ID", r.invoice_number)}${el("cbc:UUID", r.uuid)}${el("cbc:IssueDate", date)}${el("cbc:IssueTime", time)}`
    + el("cbc:InvoiceTypeCode", TYPE_CODE[r.doc_type], ` name="${subtype(r.invoice_type)}"`)
    + `<cbc:DocumentCurrencyCode>SAR</cbc:DocumentCurrencyCode><cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>${billing}`
    + `<cac:AdditionalDocumentReference><cbc:ID>ICV</cbc:ID>${el("cbc:UUID", r.icv)}</cac:AdditionalDocumentReference>`
    + `<cac:AdditionalDocumentReference><cbc:ID>PIH</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${parts.pih}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>`
    + qrRef + sig
    + `<cac:AccountingSupplierParty>${party(r.seller, true)}</cac:AccountingSupplierParty>`
    + `<cac:AccountingCustomerParty>${party(r.buyer, false)}</cac:AccountingCustomerParty>`
    + (r.supply_date ? `<cac:Delivery>${el("cbc:ActualDeliveryDate", r.supply_date)}</cac:Delivery>` : "")
    + `<cac:PaymentMeans>${el("cbc:PaymentMeansCode", pm)}${reason}</cac:PaymentMeans>`
    + discount
    + `<cac:TaxTotal>${el("cbc:TaxAmount", a(t.vat), sar)}</cac:TaxTotal>`
    + `<cac:TaxTotal>${el("cbc:TaxAmount", a(t.vat), sar)}<cac:TaxSubtotal>${el("cbc:TaxableAmount", a(t.taxable), sar)}${el("cbc:TaxAmount", a(t.vat), sar)}<cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>15.00</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>`
    + `<cac:LegalMonetaryTotal>${el("cbc:LineExtensionAmount", a(t.line_net), sar)}${el("cbc:TaxExclusiveAmount", a(t.taxable), sar)}${el("cbc:TaxInclusiveAmount", a(t.total - (t.rounding ?? 0)), sar)}${el("cbc:AllowanceTotalAmount", a(t.discount), sar)}<cbc:PrepaidAmount currencyID="SAR">0.00</cbc:PrepaidAmount>${t.rounding ? el("cbc:PayableRoundingAmount", a(t.rounding), sar) : ""}${el("cbc:PayableAmount", a(t.total), sar)}</cac:LegalMonetaryTotal>`
    + lines + `</Invoice>`;
}

/** The exact bytes ZATCA hashes: no XML declaration, no UBLExtensions, Signature or QR. */
export const hashableXml = (full: string) => full.replace(/^<\?xml[^>]*\?>\n?/, "");

/** Basic business-rule validation before submission (ZATCA runs the full rule set on its side). */
export function validateRecord(r: ZatcaInvoiceRecord & { note_reason?: string | null }): string[] {
  const e: string[] = [];
  const t = r.totals;
  if (!/^3\d{13}3$/.test(r.seller.vat_number ?? "")) e.push("Seller VAT number is invalid");
  if (t.line_net - t.discount !== t.taxable) e.push("Line total minus discount does not equal taxable amount");
  if (Math.abs(Math.round(t.taxable * 0.15) - t.vat) > 1) e.push("VAT does not equal 15% of taxable amount");
  if (t.taxable + t.vat + (t.rounding ?? 0) !== t.total || Math.abs(t.rounding ?? 0) > 1) e.push("Taxable + VAT does not equal total");
  if (r.lines.reduce((s, l) => s + l.net, 0) !== t.line_net) e.push("Line amounts do not add up");
  if (r.invoice_type === "standard") {
    const b = r.buyer;
    if (!/^3\d{13}3$/.test(b.vat_number ?? "")) e.push("Buyer VAT number is required for Standard documents");
    if (!b.street || !b.building_no || !b.city || !b.postal_code || !b.district) e.push("Buyer address is incomplete");
  }
  if (r.doc_type !== "invoice" && !r.note_reason?.trim()) e.push("Reason is required for notes");
  return e;
}
