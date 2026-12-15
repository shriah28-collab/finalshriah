// "Scan Memo (AI)": take a photo of a company memo / tax invoice and let AI fill the form.
// Nothing is saved here — the form is only filled; the user checks and presses Save.
import { useRef, useState, type ChangeEvent } from "react";
import { Camera, ImageIcon, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { aiScanMemo, type MemoScanResult } from "@/lib/ai.functions";
import { cn } from "@/lib/utils";

export type MemoScanCompany = { k: string; n: string; a?: string; v?: string };
export type { MemoScanResult };

/** Shrinks the photo (max 1600px, JPEG) so it is quick to send and cheap to read. */
async function toDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error("This photo could not be opened. Use a JPG or PNG photo."));
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("This photo could not be opened.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  } finally { URL.revokeObjectURL(url); }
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

  async function run(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast.error("Only a photo can be scanned (not PDF)."); return; }
    setBusy(true);
    try {
      const image = await toDataUrl(file);
      const r = await aiScanMemo({ data: { image, product: product?.trim() || undefined, companies: companies.slice(0, 600) } });
      const found = r.company_text || r.invoice_no || r.invoice_date || r.total_after_tax || r.total_before_tax || r.item;
      if (!found) { toast.error("Could not read this invoice. Take a clearer photo, straight and in good light."); return; }
      onResult(r, file);
    } catch (e: any) {
      toast.error(e?.message ?? "Scan failed");
    } finally { setBusy(false); }
  }

  const pickBtn = "h-11 gap-2 rounded-xl border-primary/40 bg-background font-semibold text-primary hover:bg-primary/10";
  const onPick = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; void run(f); };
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

