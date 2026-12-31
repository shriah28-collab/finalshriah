// Live ZATCA QR reader: point the camera at the invoice's QR code → Company / VAT / Date / Amount fill at once.
// No photo is kept and nothing is attached; the invoice number is not in the QR, so staff type it.
import { useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff, ImageIcon, Loader2, QrCode, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { fileToCanvas, findQR, getWasmReader, parseZatca, toJpegIfHeic } from "@/lib/scan-proto/engine";
import { qrResult, type MemoScanCompany } from "@/components/memo-scan-button";

type QrPart = ReturnType<typeof qrResult>;
const isZatca = (q: any) => q && !q.bad && (q[2] || q[4]);

function beep() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
    o.start(); setTimeout(() => { o.stop(); void ctx.close(); }, 90);
  } catch { /* no sound */ }
}

export function QrReaderButton({ companies, onFound, className }: { companies: MemoScanCompany[]; onFound: (r: QrPart) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} className={className ?? "h-12 w-full gap-2 rounded-xl text-base font-semibold"}>
        <QrCode className="h-5 w-5" />QR Reader
      </Button>
      {open && <QrLiveReader companies={companies} onClose={() => setOpen(false)} onFound={(r) => { setOpen(false); onFound(r); }} />}
    </>
  );
}

function QrLiveReader({ companies, onClose, onFound }: { companies: MemoScanCompany[]; onClose: () => void; onFound: (r: QrPart) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<"start" | "live" | "error" | "photo">("start");
  const [err, setErr] = useState("");
  const [torch, setTorch] = useState<boolean | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(true);

  const finish = (raw: string) => {
    const q = parseZatca(raw);
    if (!isZatca(q)) return false;               // some other QR (a link etc.) — keep looking
    alive.current = false;
    try { navigator.vibrate?.(60); } catch { /* ignore */ }
    beep();
    onFound(qrResult(q, companies));
    return true;
  };

  useEffect(() => {
    alive.current = true;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (!alive.current) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        const v = video.current!; v.srcObject = s; await v.play().catch(() => {});
        const track = s.getVideoTracks()[0];
        const caps: any = track.getCapabilities?.() ?? {};
        if (caps.torch) setTorch(false);
        try { await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] }); } catch { /* not supported */ }
        setStatus("live");
        // decoders: phone's own (if it does QR), JS zxing, and the strong WASM reader every 3rd frame
        const BD = (window as any).BarcodeDetector;
        const fmts: string[] = BD ? await BD.getSupportedFormats?.().catch(() => []) : [];
        const bd = BD && fmts.includes("qr_code") ? new BD({ formats: ["qr_code"] }) : null;
        const ZXing = await import("@zxing/library"); // large: downloaded only when the camera opens
        const hints = new Map(); hints.set(ZXing.DecodeHintType.TRY_HARDER, true); hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.QR_CODE]);
        const zx = new ZXing.QRCodeReader();
        const wasm = await getWasmReader().catch(() => null);
        const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
        let n = 0;
        while (alive.current) {
          await new Promise((ok) => setTimeout(ok, 120));
          if (!alive.current || v.readyState < 2 || !v.videoWidth) continue;
          n++;
          if (bd) { try { const r = await bd.detect(v); if (r[0]?.rawValue && finish(r[0].rawValue)) return; } catch { /* ignore */ } }
          // centre square of the frame (where people hold the QR), at most 1100 px
          const side = Math.min(v.videoWidth, v.videoHeight), sx = (v.videoWidth - side) / 2, sy = (v.videoHeight - side) / 2;
          const z = Math.min(1, 1100 / side);
          c.width = Math.round(side * z); c.height = Math.round(side * z);
          g.drawImage(v, sx, sy, side, side, 0, 0, c.width, c.height);
          const img = g.getImageData(0, 0, c.width, c.height);
          if (!bd) {
            const lum = new Uint8ClampedArray(c.width * c.height);
            for (let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = (img.data[i] * 77 + img.data[i + 1] * 150 + img.data[i + 2] * 29) >> 8;
            try { const t = zx.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.RGBLuminanceSource(lum, c.width, c.height))), hints).getText(); if (finish(t)) return; } catch { /* not this frame */ }
          }
          if (wasm && n % 3 === 0) {
            try {
              const r = await wasm(img, { formats: ["QRCode"], tryHarder: true, tryDenoise: true, maxNumberOfSymbols: 1 });
              const ok = r.find((x: any) => x.isValid && x.text); if (ok && finish(ok.text)) return;
            } catch { /* ignore */ }
          }
        }
      } catch (e: any) {
        setErr(/Permission|NotAllowed/i.test(String(e?.name ?? e?.message)) ? "Camera permission is off. Allow the camera for this app, or pick a photo." : "Camera could not start. Pick a photo instead.");
        setStatus("error");
      }
    })();
    return () => { alive.current = false; stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  }, []);

  async function toggleTorch() {
    const t = stream.current?.getVideoTracks()[0]; if (!t || torch === null) return;
    try { await t.applyConstraints({ advanced: [{ torch: !torch } as any] }); setTorch(!torch); } catch { /* ignore */ }
  }

  async function fromPhoto(f: File | undefined) {
    if (!f) return;
    setStatus("photo");
    try {
      const raw = await findQR([await fileToCanvas(await toJpegIfHeic(f), 4000)]);
      if (raw && finish(raw)) return;
      toast.error("No invoice QR found in this photo. Take it closer, flat and straight.");
    } catch { toast.error("This photo could not be opened. Use a JPG or PNG photo."); }
    setStatus(stream.current ? "live" : "error");
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      {/* top-0 keeps the "popup becomes a bottom sheet" phone style (styles.css) away from the camera */}
      <DialogContent hideClose className="left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-black p-0 text-white before:hidden sm:left-1/2 sm:top-1/2 sm:h-[90dvh] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl [&>button]:hidden" onOpenAutoFocus={(e) => e.preventDefault()} data-no-swipe="">
        <DialogTitle className="sr-only">QR Reader</DialogTitle>
        <div className="relative flex-1 overflow-hidden">
          <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
          {/* aim box */}
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="aspect-square w-[78%] max-w-[420px] rounded-3xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
          </div>
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full bg-black/50" aria-label="Close"><X className="h-6 w-6" /></button>
            {torch !== null && <button type="button" onClick={toggleTorch} className="grid h-11 w-11 place-items-center rounded-full bg-black/50" aria-label="Flash">{torch ? <FlashlightOff className="h-5 w-5" /> : <Flashlight className="h-5 w-5" />}</button>}
          </div>
          <div className="absolute inset-x-0 bottom-0 space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center">
            <p className="text-sm font-medium">
              {status === "start" && <><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Starting camera…</>}
              {status === "live" && "Hold the invoice QR inside the box — flat and straight"}
              {status === "photo" && <><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Reading QR from photo…</>}
              {status === "error" && err}
            </p>
            <Button type="button" variant="secondary" className="h-11 gap-2 rounded-xl" disabled={status === "photo"} onClick={() => gal.current?.click()}>
              <ImageIcon className="h-4 w-4" />Pick a photo
            </Button>
            <input ref={gal} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void fromPhoto(f); }} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
