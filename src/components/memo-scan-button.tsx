// "Scan Memo (AI)": take a photo of a company memo / tax invoice and let AI fill the form.
// Nothing is saved here — the form is only filled; the user checks and presses Save.
import { useRef, useState, type ChangeEvent } from "react";
import { Camera, ImageIcon, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { aiScanMemo, type MemoScanResult } from "@/lib/ai.functions";
import { cn } from "@/lib/utils";
import { fileToCanvas, findQR, parseZatca, qrInfo, toJpegIfHeic } from "@/lib/scan-proto/engine";
import { amount, totalsWarning, validInvoiceDate, validVat } from "@/lib/invoice-checks";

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

type QrPart = Omit<MemoScanResult, "invoice_no" | "by">;
/**
 * ZATCA QR fields → scan result (exact values; tagged "QR" in the form).
 * Only values that are really there and pass the checks are set; everything else stays null,
 * so a QR never wipes a good value read by AI. QR dates are local time as printed (often wrongly marked "Z"), never shifted.
 */
export function qrResult(q: any, companies: MemoScanCompany[]): QrPart {
  const vat = validVat(q[2]);
  const co = vat ? companies.find((c) => digitsOnly(c.v) === vat) : undefined;
  const total = amount(q[4]);
  const vatAmt = amount(q[5]);
  const date = validInvoiceDate(q[3]);
  const before = total != null && vatAmt != null ? Math.round((total - vatAmt) * 100) / 100 : null;
  const from_qr = [co && "company", date && "invoice_date", total && "amount", vatAmt != null && "vat"].filter(Boolean) as string[];
  return {
    company_text: q[1] || null, company_key: co?.k ?? null, vat_number: vat,
    invoice_date: date, total_after_tax: total && total > 0 ? total : null, vat_amount: vatAmt,
    total_before_tax: before, item: null,
    seller: co ? null : { short_name: null, name_en: /[a-z]/i.test(q[1] ?? "") ? q[1] : null, name_ar: /[\u0600-\u06FF]/.test(q[1] ?? "") ? q[1] : null, cr_number: null, city: null, district: null, street: null, building_number: null, postal_code: null, phone: null },
    from_qr,
  };
}
/** AI result + QR result: QR values win only where the QR really has them. */
export function mergeQr(ai: MemoScanResult, q: QrPart): MemoScanResult {
  const out: any = { ...ai, from_qr: q.from_qr };
  for (const [k, v] of Object.entries(q)) if (k !== "from_qr" && v !== null && v !== undefined) out[k] = v;
  if (q.company_key) out.seller = null;
  return out;
}
/** Plain check of a finished result: warnings to show (never blocks). */
export function scanWarnings(r: MemoScanResult): string[] {
  const w: string[] = [];
  const t = totalsWarning(r.total_after_tax, r.total_before_tax, r.vat_amount); if (t) w.push(t);
  return w;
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
    const stop = { v: false };                                   // ends the QR search once the scan has its answer
    const note = (extra = "") => `${qrInfo.note || "qr still searching"} | file ${file.type || "?"} ${Math.round(file.size / 1024)}KB${extra}`;
    try {
      const image = canvasToDataUrl(photo);
      // 1) ZATCA QR on the phone (exact, free). Clean QRs are found within a second.
      const qrJob = findQR([photo], stop).then((raw: string | null) => (raw ? parseZatca(raw) : null)).catch(() => null);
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
      const r = await aiScanMemo({ data: { image, product: product?.trim() || undefined, companies: companies.slice(0, 600), qr_note: note(quick !== "wait" && quick ? " | qr not zatca" : "") } });
      // give a slow QR search up to 2 more seconds, then stop it
      const late = quick === "wait" ? await Promise.race([qrJob, new Promise<null>((ok) => setTimeout(() => ok(null), 2000))]) : null;
      stop.v = true;
      if (good(late)) { onResult(mergeQr(r, qrResult(late, companies)), file); return; }
      const found = r.company_text || r.invoice_no || r.invoice_date || r.total_after_tax || r.total_before_tax || r.item;
      if (!found) { toast.error("Could not read this invoice. Take a clearer photo, straight and in good light."); return; }
      onResult({ ...r, from_qr: [] }, file);
    } catch (e: any) {
      toast.error(e?.message ?? "Scan failed");
    } finally { stop.v = true; setBusy(false); }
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

