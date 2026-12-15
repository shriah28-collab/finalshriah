// "Scan Memo (AI)": take a photo of a company memo / tax invoice and let AI fill the form.
// Nothing is saved here — the form is only filled; the user checks and presses Save.
import { useRef, useState, type ChangeEvent } from "react";
import { Camera, ImageIcon, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { aiScanMemo, type MemoScanResult } from "@/lib/ai.functions";
import { cn } from "@/lib/utils";
import { InvoiceScanEditor } from "@/components/invoice-scan-editor";
import { fileToCanvas, findQR, parseZatca } from "@/lib/scan-proto/engine";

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
/** ZATCA QR time → Saudi date YYYY-MM-DD. */
function qrDate(v: string | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) { const m = v.match(/(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; }
  const hasZone = /Z|[+-]\d\d:?\d\d$/.test(v);
  if (!hasZone) { const m = v.match(/(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; }
  return new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
}
const money = (v: string | undefined) => { const n = Number(String(v ?? "").replace(/[^\d.]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };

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

  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast.error("Only a photo can be scanned (not PDF)."); return; }
    try { setPhoto(await fileToCanvas(file, 3200)); } catch { toast.error("This photo could not be opened. Use a JPG or PNG photo."); }
  }

  async function read(scan: HTMLCanvasElement, flat: HTMLCanvasElement) {
    const original = photo;
    setPhoto(null);
    setBusy(true);
    try {
      const blob: Blob = await new Promise((ok) => scan.toBlob((b) => ok(b!), "image/jpeg", 0.85));
      const file = new File([blob], `invoice-scan-${Date.now()}.jpg`, { type: "image/jpeg" });
      // 1) ZATCA QR on the phone (exact, free)
      const raw = await findQR([original, flat].filter(Boolean) as HTMLCanvasElement[]);
      const q: any = raw ? parseZatca(raw) : null;
      const image = canvasToDataUrl(flat);
      if (q && !q.bad && (q[2] || q[4])) {
        const vat = digitsOnly(q[2]);
        const co = vat.length >= 10 ? companies.find((c) => digitsOnly(c.v) === vat) : undefined;
        // 2) AI reads only the invoice number
        let invoice_no: string | null = null, by: MemoScanResult["by"] = "free";
        try { const r = await aiScanMemo({ data: { image, mode: "invoice_no", companies: [] } }); invoice_no = r.invoice_no; by = r.by; } catch { /* QR fields still fill */ }
        const total = money(q[4]), vatAmt = money(q[5]);
        const from_qr = ["company", "invoice_date", "amount"].filter((k) => (k === "company" ? !!co : k === "invoice_date" ? !!q[3] : !!total));
        onResult({
          company_text: q[1] || null, company_key: co?.k ?? null, vat_number: vat.length >= 10 ? vat : null, invoice_no,
          invoice_date: qrDate(q[3]), total_after_tax: total, vat_amount: vatAmt,
          total_before_tax: total && vatAmt ? Math.round((total - vatAmt) * 100) / 100 : null,
          item: null, seller: co ? null : { short_name: null, name_en: /[a-z]/i.test(q[1] ?? "") ? q[1] : null, name_ar: /[\u0600-\u06FF]/.test(q[1] ?? "") ? q[1] : null, cr_number: null, city: null, district: null, street: null, building_number: null, postal_code: null, phone: null },
          by, from_qr,
        }, file);
        return;
      }
      // 3) No QR → AI reads the whole invoice (as before)
      const r = await aiScanMemo({ data: { image, product: product?.trim() || undefined, companies: companies.slice(0, 600) } });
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
      <InvoiceScanEditor photo={photo} onCancel={() => setPhoto(null)} onDone={(scan, flat) => void read(scan, flat)} />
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

