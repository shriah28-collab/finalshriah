// "AI Scan": back camera opens at once → take the photo (or pick one) → AI reads the whole invoice.
// No QR reading here (that is the separate QR Reader). The photo goes to Attachments; nothing is saved until Save.
import { useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff, ImageIcon, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { aiScanMemo, type MemoScanResult } from "@/lib/ai.functions";
import { fileToCanvas, toJpegIfHeic } from "@/lib/scan-proto/engine";
import type { MemoScanCompany } from "@/components/memo-scan-button";

/** Canvas → JPEG data URL, longest side ≤ max. */
function canvasToDataUrl(c: HTMLCanvasElement, max = 1400, q = 0.8): string {
  const s = Math.min(1, max / Math.max(c.width, c.height));
  if (s === 1) return c.toDataURL("image/jpeg", q);
  const o = document.createElement("canvas"); o.width = Math.round(c.width * s); o.height = Math.round(c.height * s);
  o.getContext("2d")!.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL("image/jpeg", q);
}

/** invoiceNoOnly: the QR Reader already filled the rest (QR is exact), so AI reads only the invoice number. */
export function AiScanButton({ companies, product, onResult, className, invoiceNoOnly = false, knownVat }: {
  companies: MemoScanCompany[]; product?: string; onResult: (r: MemoScanResult, file: File) => void; className?: string; invoiceNoOnly?: boolean; knownVat?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} className={className ?? "h-12 w-full gap-2 rounded-xl border-primary bg-primary/5 text-base font-semibold text-primary hover:bg-primary/10"}>
        <Sparkles className="h-5 w-5" />{invoiceNoOnly ? "AI: Invoice No." : "AI Scan"}
      </Button>
      {open && <AiCamera companies={companies} product={product} invoiceNoOnly={invoiceNoOnly} knownVat={knownVat} onClose={() => setOpen(false)} onResult={(r, f) => { setOpen(false); onResult(r, f); }} />}
    </>
  );
}

function AiCamera({ companies, product, invoiceNoOnly, knownVat, onClose, onResult }: {
  companies: MemoScanCompany[]; product?: string; invoiceNoOnly: boolean; knownVat?: string; onClose: () => void; onResult: (r: MemoScanResult, file: File) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<"start" | "live" | "error" | "busy">("start");
  const [err, setErr] = useState("");
  const [torch, setTorch] = useState<boolean | null>(null);
  const [shot, setShot] = useState<string | null>(null);

  const stopCam = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false });
        if (!alive) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        const v = video.current!; v.srcObject = s; await v.play().catch(() => {});
        const track = s.getVideoTracks()[0];
        const caps: any = track.getCapabilities?.() ?? {};
        if (caps.torch) setTorch(false);
        try { await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] }); } catch { /* not supported */ }
        setStatus("live");
      } catch (e: any) {
        if (!alive) return;
        setErr(/Permission|NotAllowed/i.test(String(e?.name ?? e?.message)) ? "Camera permission is off. Allow the camera for this app, or pick a photo." : "Camera could not start. Pick a photo instead.");
        setStatus("error");
      }
    })();
    return () => { alive = false; stopCam(); };
  }, []);

  async function toggleTorch() {
    const t = stream.current?.getVideoTracks()[0]; if (!t || torch === null) return;
    try { await t.applyConstraints({ advanced: [{ torch: !torch } as any] }); setTorch(!torch); } catch { /* ignore */ }
  }

  /** Full-quality photo from the camera (ImageCapture when the phone has it, else the video frame). */
  async function capture(): Promise<File> {
    const track = stream.current!.getVideoTracks()[0];
    const IC = (window as any).ImageCapture;
    if (IC) {
      try {
        const blob: Blob = await new IC(track).takePhoto(torch ? { fillLightMode: "flash" } : undefined);
        if (blob?.size) return new File([blob], `invoice-${Date.now()}.jpg`, { type: blob.type || "image/jpeg" });
      } catch { /* fall back to the video frame */ }
    }
    const v = video.current!;
    const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.92));
    if (!blob) throw new Error("no photo");
    return new File([blob], `invoice-${Date.now()}.jpg`, { type: "image/jpeg" });
  }

  async function read(file: File) {
    setStatus("busy");
    try {
      const photo = await fileToCanvas(file, 4000);
      const image = canvasToDataUrl(photo);
      setShot(image);
      stopCam();
      if (invoiceNoOnly) {
        const r = await aiScanMemo({ data: { image, mode: "invoice_no", companies: [], qr_vat: knownVat || undefined } });
        if (!r.invoice_no) toast.error("Invoice No. not read — type it");
        onResult({ ...r, from_qr: [] }, file);
        return;
      }
      const r = await aiScanMemo({ data: { image, product: product?.trim() || undefined, companies: companies.slice(0, 600) } });
      const found = r.company_text || r.invoice_no || r.invoice_date || r.total_after_tax || r.total_before_tax || r.item;
      if (!found) { toast.error("Could not read this invoice. Take a clearer photo, straight and in good light."); onClose(); return; }
      onResult({ ...r, from_qr: [] }, file);
    } catch (e: any) {
      toast.error(e?.message === "no photo" ? "Photo could not be taken. Try again or pick a photo." : e?.message ?? "Scan failed");
      onClose();
    }
  }

  async function takeShot() {
    if (status !== "live") return;
    try { await read(await capture()); } catch { toast.error("Photo could not be taken. Try again or pick a photo."); }
  }

  async function fromPhoto(f: File | undefined) {
    if (!f) return;
    if (f.type && !f.type.startsWith("image/")) { toast.error("Only a photo can be scanned (not PDF)."); return; }
    let file: File;
    try { file = await toJpegIfHeic(f); } catch { toast.error("This photo could not be opened. Use a JPG or PNG photo."); return; }
    await read(file);
  }

  const busy = status === "busy";
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      {/* top-0 keeps the "popup becomes a bottom sheet" phone style (styles.css) away from the camera */}
      <DialogContent hideClose className="left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-black p-0 text-white before:hidden sm:left-1/2 sm:top-1/2 sm:h-[90dvh] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl [&>button]:hidden" onOpenAutoFocus={(e) => e.preventDefault()} data-no-swipe="">
        <DialogTitle className="sr-only">AI Scan</DialogTitle>
        <div className="relative flex-1 overflow-hidden">
          <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
          {shot && <img src={shot} alt="" className="absolute inset-0 h-full w-full bg-black object-contain" />}
          {!shot && <div className="pointer-events-none absolute inset-[8%_5%_32%] rounded-2xl border-2 border-white/70" />}
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <button type="button" disabled={busy} onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full bg-black/50 disabled:opacity-40" aria-label="Close"><X className="h-6 w-6" /></button>
            {torch !== null && !busy && <button type="button" onClick={toggleTorch} className="grid h-11 w-11 place-items-center rounded-full bg-black/50" aria-label="Flash">{torch ? <FlashlightOff className="h-5 w-5" /> : <Flashlight className="h-5 w-5" />}</button>}
          </div>
          <div className="absolute inset-x-0 bottom-0 space-y-3 bg-gradient-to-t from-black/80 to-transparent p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center">
            <p className="text-sm font-medium">
              {status === "start" && <><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Starting camera…</>}
              {status === "live" && (invoiceNoOnly ? "Invoice No. inside the frame — clear and straight" : "Whole invoice inside the frame — flat, straight, good light")}
              {busy && <><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />{invoiceNoOnly ? "AI is reading the Invoice No.…" : "AI is reading the invoice…"}</>}
              {status === "error" && err}
            </p>
            {status === "live" && (
              <button type="button" onClick={takeShot} aria-label="Take photo" className="mx-auto grid h-[72px] w-[72px] place-items-center rounded-full border-4 border-white">
                <span className="h-14 w-14 rounded-full bg-white active:scale-90" />
              </button>
            )}
            {!busy && (
              <Button type="button" variant="secondary" className="h-11 gap-2 rounded-xl" onClick={() => gal.current?.click()}>
                <ImageIcon className="h-4 w-4" />Pick a photo
              </Button>
            )}
            <input ref={gal} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void fromPhoto(f); }} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
