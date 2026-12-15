// "Scan Memo (AI)": take a photo of a company memo / tax invoice and let AI fill the form.
// Nothing is saved here — the form is only filled; the user checks and presses Save.
import { useRef, useState, type ChangeEvent } from "react";
import { Camera, ImageIcon, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { aiScanMemo, type MemoScanResult } from "@/lib/ai.functions";
import { cn } from "@/lib/utils";
import { fileToCanvas, findQR, parseZatca, qrInfo, toJpegIfHeic } from "@/lib/scan-proto/engine";

export type MemoScanCompany = { k: string; n: string; a?: string; v?: string };
export type { MemoScanResult };

/** Canvas → JPEG data URL, longest side ≤ max. */
function canvasToDataUrl(c: HTMLCanvasElement, max = 1400, q = 0.8): string {
  const s = Math.min(1, max / Math.max(c.width, c.height));
  if (s === 1) return c.toDataURL("image/jpeg", q);
  const o = document.createElement("canvas"); o.width = Math.round(c.width * s); o.height = Math.round(c.height * s);
  o.getContext("2d")!.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL("image/jpeg", q);
}
const digitsOnly = (v: string | undefined | null) => String(v ?? "").replace(/\D/g, "");
/** ZATCA QR time → date as printed. Saudi invoices put local time here, often wrongly marked "Z", so never shift it. */
function qrDate(v: string | undefined): string | null {
  const m = String(v ?? "").match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}
const money = (v: string | undefined) => { const n = Number(String(v ?? "").replace(/[^\d.]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };

/** ZATCA QR fields → scan result (exact values; tagged "QR" in the form). */
export function qrResult(q: any, companies: MemoScanCompany[]): Omit<MemoScanResult, "invoice_no" | "by"> {
  const vat = digitsOnly(q[2]);
  const co = vat.length >= 10 ? companies.find((c) => digitsOnly(c.v) === vat) : undefined;
  const total = money(q[4]), vatAmt = money(q[5]);
  const from_qr = ["company", "invoice_date", "amount"].filter((k) => (k === "company" ? !!co : k === "invoice_date" ? !!q[3] : !!total));
  return {
    company_text: q[1] || null, company_key: co?.k ?? null, vat_number: vat.length >= 10 ? vat : null,
    invoice_date: qrDate(q[3]), total_after_tax: total, vat_amount: vatAmt,
    total_before_tax: total && vatAmt ? Math.round((total - vatAmt) * 100) / 100 : null,
    item: null, seller: co ? null : { short_name: null, name_en: /[a-z]/i.test(q[1] ?? "") ? q[1] : null, name_ar: /[\u0600-\u06FF]/.test(q[1] ?? "") ? q[1] : null, cr_number: null, city: null, district: null, street: null, building_number: null, postal_code: null, phone: null },
    from_qr,
  };
}

/** "Scan QR close-up": photo of just the QR (long receipts) → exact Company / Date / Amount. */
export function QrCloseupButton({ companies, onFound }: { companies: MemoScanCompany[]; onFound: (r: ReturnType<typeof qrResult>) => void }) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function go(picked: File | undefined) {
    if (!picked) return;
    setBusy(true);
    try {
      const file = await toJpegIfHeic(picked);
      const raw = await findQR([await fileToCanvas(file, 4000)]);
      const q: any = raw ? parseZatca(raw) : null;
      if (!q || q.bad || !(q[2] || q[4])) { toast.error("QR not read. Put the receipt flat, hold the phone straight above the QR, good light."); return; }
      onFound(qrResult(q, companies));
    } catch { toast.error("This photo could not be opened. Use a JPG or PNG photo."); }
    finally { setBusy(false); }
  }
  const pick = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; void go(f); };
  return (
    <div className="grid grid-cols-[1fr_auto] gap-2">
      <Button type="button" variant="outline" disabled={busy} onClick={() => cam.current?.click()} className="h-10 gap-2 rounded-xl border-teal-400 bg-background font-semibold text-teal-700">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}{busy ? "Reading QR…" : "Scan QR close-up"}
      </Button>
      <Button type="button" variant="outline" disabled={busy} onClick={() => gal.current?.click()} className="h-10 w-10 rounded-xl p-0" aria-label="QR photo from gallery"><ImageIcon className="h-4 w-4" /></Button>
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
      <input ref={gal} type="file" accept="image/*" className="hidden" onChange={pick} />
    </div>
  );
}

export function MemoScanButton({ companies, product, onResult, className, label = "Scan Invoice (AI)" }: {
  companies: MemoScanCompany[];
  product?: string;
  onResult: (r: MemoScanResult, file: File) => void;
  className?: string;
  label?: string;
}) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(picked: File | undefined) {
    if (!picked) return;
    if (picked.type && !picked.type.startsWith("image/")) { toast.error("Only a photo can be scanned (not PDF)."); return; }
    setBusy(true);
    let photo: HTMLCanvasElement, file: File;
    try {
      file = await toJpegIfHeic(picked);           // HEIC (phone camera) → JPEG, also used as the attachment
      photo = await fileToCanvas(file, 4000);
    } catch { setBusy(false); toast.error("This photo could not be opened. Use a JPG or PNG photo."); return; }
    await read(photo, file);
  }

  async function read(photo: HTMLCanvasElement, file: File) {
    setBusy(true);
    const note = (extra = "") => `${qrInfo.note || "qr still searching"} | file ${file.type || "?"} ${Math.round(file.size / 1024)}KB${extra}`;
    try {
      const image = canvasToDataUrl(photo);
      // 1) ZATCA QR on the phone (exact, free). Clean QRs are found within a second.
      const qrJob = findQR([photo]).then((raw) => (raw ? parseZatca(raw) : null)).catch(() => null);
      const quick = await Promise.race([qrJob, new Promise<"wait">((ok) => setTimeout(() => ok("wait"), 3000))]);
      const good = (q: any) => q && !q.bad && (q[2] || q[4]);
      if (quick !== "wait" && good(quick)) {
        // 2) QR found fast → AI reads only the invoice number (cheapest)
        let invoice_no: string | null = null, by: MemoScanResult["by"] = "free";
        try { const r = await aiScanMemo({ data: { image, mode: "invoice_no", companies: [], qr_note: note() } }); invoice_no = r.invoice_no; by = r.by; } catch { /* QR fields still fill */ }
        onResult({ ...qrResult(quick, companies), invoice_no, by }, file);
        return;
      }
      // 3) No QR yet after 3 s → AI reads the whole invoice now, while the QR search goes on
      const aiJob = aiScanMemo({ data: { image, product: product?.trim() || undefined, companies: companies.slice(0, 600), qr_note: note(quick !== "wait" && quick ? " | qr not zatca" : "") } });
      const r = await aiJob;
      // give a slow QR search up to 2 more seconds; QR values are exact, so they win
      const late = quick === "wait" ? await Promise.race([qrJob, new Promise<null>((ok) => setTimeout(() => ok(null), 2000))]) : null;
      if (good(late)) { onResult({ ...r, ...qrResult(late, companies), invoice_no: r.invoice_no, by: r.by }, file); return; }
      const found = r.company_text || r.invoice_no || r.invoice_date || r.total_after_tax || r.total_before_tax || r.item;
      if (!found) { toast.error("Could not read this invoice. Take a clearer photo, straight and in good light."); return; }
      onResult({ ...r, from_qr: [] }, file);
    } catch (e: any) {
      toast.error(e?.message ?? "Scan failed");
    } finally { setBusy(false); }
  }

  const pickBtn = "h-11 gap-2 rounded-xl border-primary/40 bg-background font-semibold text-primary hover:bg-primary/10";
  const onPick = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; void pick(f); };
  return (
    <div className={cn("rounded-xl border-[1.5px] border-dashed border-primary bg-primary/5 p-2", className)}>
      <p className="flex items-center justify-center gap-1.5 pb-2 text-sm font-semibold text-primary">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        {busy ? "Reading invoice…" : label}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => cam.current?.click()} className={pickBtn}>
          <Camera className="h-4 w-4" />Camera
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => gal.current?.click()} className={pickBtn}>
          <ImageIcon className="h-4 w-4" />Gallery
        </Button>
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
      <input ref={gal} type="file" accept="image/*" className="hidden" onChange={onPick} />
    </div>
  );
}

/** One short line describing what the memo said, shown under the button. */
export function memoSummary(r: MemoScanResult): string {
  const p: string[] = [];
  if (r.company_text) p.push(r.company_text);
  if (r.invoice_no) p.push(`Inv ${r.invoice_no}`);
  if (r.invoice_date) p.push(r.invoice_date);
  if (r.total_after_tax) p.push(`Total ${r.total_after_tax.toFixed(2)}`);
  return p.join(" · ");
}

