// Minimal DER encoder/decoder used for the ZATCA CSR and for reading the CSID certificate.
export type Bytes = Uint8Array;

export const concat = (...a: Bytes[]) => {
  const out = new Uint8Array(a.reduce((s, x) => s + x.length, 0));
  let o = 0; for (const x of a) { out.set(x, o); o += x.length; }
  return out;
};
const len = (n: number): Bytes => {
  if (n < 128) return Uint8Array.of(n);
  const b: number[] = []; while (n > 0) { b.unshift(n & 0xff); n >>= 8; }
  return Uint8Array.of(0x80 | b.length, ...b);
};
export const tlv = (tag: number, body: Bytes) => concat(Uint8Array.of(tag), len(body.length), body);
export const seq = (...a: Bytes[]) => tlv(0x30, concat(...a));
export const set = (...a: Bytes[]) => tlv(0x31, concat(...a));
export const int = (n: number) => tlv(0x02, Uint8Array.of(n));
export const octet = (b: Bytes) => tlv(0x04, b);
export const bitStr = (b: Bytes) => tlv(0x03, concat(Uint8Array.of(0), b));
export const utf8 = (s: string) => tlv(0x0c, new TextEncoder().encode(s));
export const printable = (s: string) => tlv(0x13, new TextEncoder().encode(s));
export const ctx = (n: number, b: Bytes, constructed = true) => tlv((constructed ? 0xa0 : 0x80) | n, b);
export function oid(s: string): Bytes {
  const p = s.split(".").map(Number);
  const out: number[] = [p[0] * 40 + p[1]];
  for (const v of p.slice(2)) {
    const t: number[] = []; let x = v; t.unshift(x & 0x7f); x >>= 7;
    while (x > 0) { t.unshift((x & 0x7f) | 0x80); x >>= 7; }
    out.push(...t);
  }
  return tlv(0x06, Uint8Array.from(out));
}
export const rdn = (o: string, v: string, pr = false) => set(seq(oid(o), pr ? printable(v) : utf8(v)));

// ── decoding ──
export type Node = { tag: number; start: number; hdr: number; len: number; body: Bytes; raw: Bytes; children?: Node[] };
export function parse(b: Bytes, off = 0): Node {
  const tag = b[off]; let l = b[off + 1]; let hdr = 2;
  if (l & 0x80) { const n = l & 0x7f; l = 0; for (let i = 0; i < n; i++) l = (l << 8) | b[off + 2 + i]; hdr = 2 + n; }
  const body = b.subarray(off + hdr, off + hdr + l);
  const node: Node = { tag, start: off, hdr, len: l, body, raw: b.subarray(off, off + hdr + l) };
  if (tag & 0x20) {
    node.children = []; let p = 0;
    while (p < body.length) { const c = parse(body, p); node.children.push(c); p += c.hdr + c.len; }
  }
  return node;
}
const OID_NAMES: Record<string, string> = { "2.5.4.3": "CN", "0.9.2342.19200300.100.1.25": "DC", "2.5.4.6": "C", "2.5.4.10": "O", "2.5.4.11": "OU" };
function decodeOid(b: Bytes) {
  const out = [Math.floor(b[0] / 40), b[0] % 40]; let v = 0;
  for (const x of b.subarray(1)) { v = (v << 7) | (x & 0x7f); if (!(x & 0x80)) { out.push(v); v = 0; } }
  return out.join(".");
}
function bigIntStr(b: Bytes) { let v = 0n; for (const x of b) v = (v << 8n) | BigInt(x); return v.toString(); }

/** Read issuer name, serial, public key and signature from an X.509 certificate (DER). */
export function readCert(der: Bytes) {
  const cert = parse(der);
  const tbs = cert.children![0];
  const f = tbs.children!;
  const i = f[0].tag === 0xa0 ? 1 : 0;
  const serial = bigIntStr(f[i].body);
  const issuer = f[i + 2].children!.map((s) => {
    const a = s.children![0].children!;
    const k = OID_NAMES[decodeOid(a[0].body)] ?? decodeOid(a[0].body);
    return `${k}=${new TextDecoder().decode(a[1].body)}`;
  }).reverse().join(", ");
  const spki = f[i + 5].raw;
  const sig = cert.children![2].body.subarray(1);
  const notAfter = new TextDecoder().decode(f[i + 3].children![1].body);
  return { serial, issuer, spki, signature: sig, notAfter };
}
