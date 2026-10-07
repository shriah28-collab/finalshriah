// Server-only ZATCA security + FATOORA API. Private keys and CSID secrets never leave the server.
import { secp256k1 } from "@noble/curves/secp256k1";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import { bitStr, concat, ctx, int, octet, oid, parse, printable, rdn, readCert, seq, set } from "./asn1";
import { buildXml, hashableXml, INITIAL_PIH, validateRecord } from "./xml";

export const ZATCA_BASE: Record<string, string> = {
  sandbox: "https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal",
  simulation: "https://gw-fatoora.zatca.gov.sa/e-invoicing/simulation",
  production: "https://gw-fatoora.zatca.gov.sa/e-invoicing/core",
};
const TEMPLATE: Record<string, string> = { sandbox: "TSTZATCA-Code-Signing", simulation: "PREZATCA-Code-Signing", production: "ZATCA-Code-Signing" };

const b64 = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const enc = (s: string) => new TextEncoder().encode(s);

// ── Keys + CSR ──
export function newKeyPair() {
  const priv = secp256k1.utils.randomPrivateKey();
  const pub = secp256k1.getPublicKey(priv, false);
  const spki = seq(seq(oid("1.2.840.10045.2.1"), oid("1.3.132.0.10")), bitStr(pub));
  return { privHex: bytesToHex(priv), spki };
}

export function buildCsr(o: { privHex: string; spki: Uint8Array; env: string; egsName: string; serial: string; vat: string; org: string; branch: string; address: string; industry: string; types: string }) {
  const subject = seq(rdn("2.5.4.6", "SA", true), rdn("2.5.4.11", o.branch), rdn("2.5.4.10", o.org), rdn("2.5.4.3", o.egsName));
  const dirName = seq(rdn("2.5.4.4", o.serial), rdn("0.9.2342.19200300.100.1.1", o.vat), rdn("2.5.4.12", o.types), rdn("2.5.4.26", o.address), rdn("2.5.4.15", o.industry));
  const exts = seq(
    seq(oid("1.3.6.1.4.1.311.20.2"), octet(printable(TEMPLATE[o.env]))),
    seq(oid("2.5.29.17"), octet(seq(ctx(4, dirName)))),
  );
  const attrs = ctx(0, seq(oid("1.2.840.113549.1.9.14"), set(exts)));
  const cri = seq(int(0), subject, o.spki, attrs);
  const sig = secp256k1.sign(sha256(cri), hexToBytes(o.privHex)).toDERRawBytes();
  const csr = seq(cri, seq(oid("1.2.840.10045.4.3.2")), bitStr(sig));
  const pem = `-----BEGIN CERTIFICATE REQUEST-----\n${b64(csr).match(/.{1,64}/g)!.join("\n")}\n-----END CERTIFICATE REQUEST-----\n`;
  return b64(enc(pem));
}

// ── FATOORA API ──
export async function zatcaCall(env: string, path: string, body: unknown, auth?: { token: string; secret: string }, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json", "Accept-Version": "V2", "Accept-Language": "en", ...extra };
  if (auth) headers.Authorization = "Basic " + btoa(`${auth.token}:${auth.secret}`);
  const res = await fetch(ZATCA_BASE[env] + path, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await res.text();
  let json: any = null; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json };
}

// ── Signing ──
function tlvBytes(fields: [number, Uint8Array][]) {
  return b64(concat(...fields.map(([t, v]) => concat(Uint8Array.of(t, v.length), v))));
}

export type SignInput = { record: any; previousHash: string | null; originalNumber?: string; certB64?: string | null; privHex?: string | null };

/** Builds the XML, computes the hash chain and (when a certificate exists) the XAdES signature and Phase 2 QR. */
export function prepareDocument(i: SignInput) {
  const r = i.record;
  const pih = i.previousHash ?? INITIAL_PIH;
  const errors = validateRecord(r);
  const unsigned = buildXml(r, { pih, originalNumber: i.originalNumber });
  const hashBytes = sha256(enc(hashableXml(unsigned)));
  const invoiceHash = b64(hashBytes);
  const iso = new Date(r.issued_at).toISOString().slice(0, 19);
  const base: [number, Uint8Array][] = [
    [1, enc(r.seller.legal_name)], [2, enc(r.seller.vat_number)], [3, enc(iso)],
    [4, enc((r.totals.total / 100).toFixed(2))], [5, enc((r.totals.vat / 100).toFixed(2))],
  ];
  if (!i.certB64 || !i.privHex) {
    // Not onboarded: keep the hash chain and a basic QR. No signature is invented.
    return { xml: unsigned, invoiceHash, pih, qr: tlvBytes(base), signed: false, errors };
  }
  const certDer = unb64(i.certB64);
  const cert = readCert(certDer);
  const sig = b64(secp256k1.sign(sha256(hashBytes), hexToBytes(i.privHex)).toDERRawBytes());
  const certHash = btoa(bytesToHex(sha256(enc(i.certB64))));
  const signingTime = new Date().toISOString().slice(0, 19);
  const signedProps = `<xades:SignedProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Id="xadesSignedProperties"><xades:SignedSignatureProperties><xades:SigningTime>${signingTime}</xades:SigningTime><xades:SigningCertificate><xades:Cert><xades:CertDigest><ds:DigestMethod xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod><ds:DigestValue xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${certHash}</ds:DigestValue></xades:CertDigest><xades:IssuerSerial><ds:X509IssuerName xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${cert.issuer}</ds:X509IssuerName><ds:X509SerialNumber xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${cert.serial}</ds:X509SerialNumber></xades:IssuerSerial></xades:Cert></xades:SigningCertificate></xades:SignedSignatureProperties></xades:SignedProperties>`;
  const spHash = btoa(bytesToHex(sha256(enc(signedProps))));
  const xp = (p: string) => `<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116"><ds:XPath>${p}</ds:XPath></ds:Transform>`;
  const ubl = `<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionURI>urn:oasis:names:specification:ubl:dsig:enveloped:xades</ext:ExtensionURI><ext:ExtensionContent><sig:UBLDocumentSignatures xmlns:sig="urn:oasis:names:specification:ubl:schema:xsd:CommonSignatureComponents-2" xmlns:sac="urn:oasis:names:specification:ubl:schema:xsd:SignatureAggregateComponents-2" xmlns:sbc="urn:oasis:names:specification:ubl:schema:xsd:SignatureBasicComponents-2"><sac:SignatureInformation><cbc:ID>urn:oasis:names:specification:ubl:signature:1</cbc:ID><sbc:ReferencedSignatureID>urn:oasis:names:specification:ubl:signature:Invoice</sbc:ReferencedSignatureID><ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Id="signature"><ds:SignedInfo><ds:CanonicalizationMethod Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:CanonicalizationMethod><ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"></ds:SignatureMethod><ds:Reference Id="invoiceSignedData" URI=""><ds:Transforms>${xp("not(//ancestor-or-self::ext:UBLExtensions)")}${xp("not(//ancestor-or-self::cac:Signature)")}${xp("not(//ancestor-or-self::cac:AdditionalDocumentReference[cbc:ID='QR'])")}<ds:Transform Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:Transform></ds:Transforms><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod><ds:DigestValue>${invoiceHash}</ds:DigestValue></ds:Reference><ds:Reference Type="http://www.w3.org/2000/09/xmldsig#SignatureProperties" URI="#xadesSignedProperties"><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod><ds:DigestValue>${spHash}</ds:DigestValue></ds:Reference></ds:SignedInfo><ds:SignatureValue>${sig}</ds:SignatureValue><ds:KeyInfo><ds:X509Data><ds:X509Certificate>${i.certB64}</ds:X509Certificate></ds:X509Data></ds:KeyInfo><ds:Object><xades:QualifyingProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Target="signature">${signedProps}</xades:QualifyingProperties></ds:Object></ds:Signature></sac:SignatureInformation></sig:UBLDocumentSignatures></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>`;
  const qrFields: [number, Uint8Array][] = [...base, [6, enc(invoiceHash)], [7, enc(sig)], [8, cert.spki]];
  if (r.invoice_type === "simplified") qrFields.push([9, cert.signature]);
  const qr = tlvBytes(qrFields);
  const xml = buildXml(r, { pih, originalNumber: i.originalNumber, ublExtensions: ubl, qr });
  return { xml, invoiceHash, pih, qr, signed: true, errors, certExpires: cert.notAfter };
}

export const certFromToken = (token: string) => atob(token);
export const xmlB64 = (xml: string) => b64(enc(xml));
export { parse };
