// Live invoice scanner: hold the phone over the invoice → the page edge is found on screen,
// "Hold still" → it scans by itself (straightened + cleaned). Several pages in a row; Done returns them.
import { useEffect, useRef, useState } from "react";
import { Check, Flashlight, FlashlightOff, ImageIcon, Loader2, X, Camera } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { detectPage, quadDrift, scanPage, type Quad } from "@/lib/doc-scan";
import { fileToCanvas, toJpegIfHeic } from "@/lib/scan-proto/engine";

const STEADY_MS = 1100;

export function DocScanCamera({ open, onClose, onDone, maxPages = 6 }: {
  open: boolean; onClose: () => void; onDone: (pages: HTMLCanvasElement[]) => void; maxPages?: number;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const frame = useRef<HTMLCanvasElement | null>(null);
  const steady = useRef<{ quad: Quad; since: number } | null>(null);
  const busyRef = useRef(false);
  // After a scan, wait until that page is taken away (or moved a lot) before scanning again.
  const lastShot = useRef<{ quad: Quad; at: number } | null>(null);
  const armed = useRef(true);
  const [status, setStatus] = useState<"start" | "live" | "error">("start");
  const [err, setErr] = useState("");
  const [quad, setQuad] = useState<Quad | null>(null);
  const [vw, setVw] = useState({ w: 1, h: 1 });
  const [hold, setHold] = useState(0); // 0..1 progress while steady
  const [pages, setPages] = useState<HTMLCanvasElement[]>([]);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [auto, setAuto] = useState(true);
  const [preview, setPreview] = useState<number | null>(null);
  const previewRef = useRef(false);
  previewRef.current = preview !== null;

  // Video box that keeps the camera's aspect ratio inside the free space (so the outline lines up).
  const box = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 360, h: 600 });
  useEffect(() => {
    if (!open) return;
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setArea({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, [open, status]);
  const k = Math.min(area.w / vw.w, area.h / vw.h);
  const fit = { width: Math.round(vw.w * k), height: Math.round(vw.h * k) };

  const stopCam = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };

  useEffect(() => {
    if (!open) return;
    setPages([]); setQuad(null); setHold(0); steady.current = null;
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
        setErr(/Permission|NotAllowed/i.test(String(e?.name ?? e?.message)) ? "Camera permission is off. Allow the camera, or pick a photo." : "Camera could not start. Pick a photo instead.");
        setStatus("error");
      }
    })();
    return () => { alive = false; stopCam(); };
  }, [open]);

  // Page finder loop (~5 times a second on a small copy of the video frame).
  useEffect(() => {
    if (status !== "live") return;
    let stop = false;
    const tick = () => {
      if (stop) return;
      const v = video.current;
      if (v && v.videoWidth && !busyRef.current && !previewRef.current) {
        const w = v.videoWidth, h = v.videoHeight;
        setVw((o) => (o.w === w && o.h === h ? o : { w, h }));
        const q = detectPage(v, w, h);
        setQuad(q);
        const now = performance.now();
        if (!armed.current) {
          const ls = lastShot.current;
          if (!q ? now - (ls?.at ?? 0) > 600 : ls && quadDrift(q, ls.quad, w, h) > 0.15) armed.current = true;
        }
        if (q && steady.current && quadDrift(q, steady.current.quad, w, h) < 0.025) {
          const p = Math.min(1, (now - steady.current.since) / STEADY_MS);
          setHold(p);
          if (p >= 1 && auto && armed.current) void shoot(q);
        } else {
          steady.current = q ? { quad: q, since: now } : null;
          setHold(0);
        }
      }
      setTimeout(tick, 200);
    };
    tick();
    return () => { stop = true; };
  }, [status, auto]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleTorch() {
    const t = stream.current?.getVideoTracks()[0]; if (!t || torch === null) return;
    try { await t.applyConstraints({ advanced: [{ torch: !torch } as any] }); setTorch(!torch); } catch { /* ignore */ }
  }

  /** Full-resolution frame → scanned page. */
  async function shoot(q: Quad | null) {
    if (busyRef.current || pages.length >= maxPages) return;
    busyRef.current = true; setBusy(true); steady.current = null; setHold(0);
    armed.current = false; lastShot.current = q ? { quad: q, at: performance.now() } : null;
    try {
      const v = video.current!;
      const c = frame.current ?? (frame.current = document.createElement("canvas"));
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext("2d")!.drawImage(v, 0, 0);
      setFlash(true); setTimeout(() => setFlash(false), 180);
      const photo = document.createElement("canvas"); photo.width = c.width; photo.height = c.height;
      photo.getContext("2d")!.drawImage(c, 0, 0);
      await new Promise((r) => setTimeout(r, 30));
      const page = scanPage(photo, q ?? detectPage(photo, photo.width, photo.height));
      setPages((ps) => { setPreview(ps.length); return [...ps, page]; }); // show the scan right away
      navigator.vibrate?.(60);
    } finally {
      // short pause so the same page is not scanned twice
      setTimeout(() => { busyRef.current = false; setBusy(false); }, 1400);
    }
  }

  async function pickPhotos(files: File[]) {
    setBusy(true);
    try {
      const out: HTMLCanvasElement[] = [];
      for (const f of files.slice(0, maxPages - pages.length)) out.push(scanPage(await fileToCanvas(await toJpegIfHeic(f), 3000)));
      setPages((ps) => [...ps, ...out]);
    } finally { setBusy(false); }
  }

  function finish() { const p = pages; stopCam(); onDone(p); }

  // Overlay scale: video is shown with object-cover in a box; map video px → box %.
  const pts = quad ? quad.map(([x, y]) => `${(x / vw.w) * 100},${(y / vw.h) * 100}`).join(" ") : "";
  const label = busy ? "Scanning…" : !quad ? "Point the camera at the invoice" : !armed.current ? "Scanned ✓ — next page" : hold > 0.05 ? "Hold still…" : "Page found";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { stopCam(); onClose(); } }}>
      {/* top-0 keeps the "popup becomes a bottom sheet" phone style (styles.css) away from the camera */}
      <DialogContent hideClose data-no-swipe className="left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-black p-0 before:hidden sm:left-1/2 sm:top-1/2 sm:h-[92dvh] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl"
        onInteractOutside={(e) => e.preventDefault()}>
        <DialogTitle className="sr-only">Scan invoice</DialogTitle>
        <div ref={box} className="relative flex flex-1 items-center justify-center overflow-hidden">
          <div className="relative" style={fit}>
            {status !== "error" && <video ref={video} playsInline muted className="absolute inset-0 h-full w-full" />}
            {status === "live" && quad && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                <polygon points={pts} fill={hold > 0.05 ? "rgba(34,197,94,.22)" : "rgba(250,204,21,.18)"} stroke={hold > 0.05 ? "#22c55e" : "#facc15"} strokeWidth={3} vectorEffect="non-scaling-stroke" />
              </svg>
            )}
          </div>
          {flash && <div className="absolute inset-0 bg-white/70" />}
          {status === "start" && <div className="absolute inset-0 grid place-items-center text-white"><Loader2 className="h-7 w-7 animate-spin" /></div>}
          {status === "error" && <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white">{err}</div>}
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <button type="button" aria-label="Close" onClick={() => { stopCam(); onClose(); }} className="grid h-10 w-10 place-items-center rounded-full bg-black/50 text-white"><X className="h-5 w-5" /></button>
            <div className="rounded-full bg-black/60 px-3 py-1.5 text-sm font-semibold text-white">
              {label}{hold > 0.05 && !busy && <span className="ml-2 inline-block h-1.5 w-12 overflow-hidden rounded-full bg-white/30 align-middle"><span className="block h-full bg-green-400" style={{ width: `${hold * 100}%` }} /></span>}
            </div>
            {torch !== null
              ? <button type="button" aria-label="Flash" onClick={toggleTorch} className="grid h-10 w-10 place-items-center rounded-full bg-black/50 text-white">{torch ? <FlashlightOff className="h-5 w-5" /> : <Flashlight className="h-5 w-5" />}</button>
              : <span className="w-10" />}
          </div>
        </div>
        {pages.length > 0 && (
          <div className="flex gap-2 overflow-x-auto bg-black px-3 pt-2">
            {pages.map((p, i) => (
              <div key={i} className="relative shrink-0">
                <button type="button" onClick={() => setPreview(i)} aria-label={`View page ${i + 1}`}>
                  <img src={p.toDataURL("image/jpeg", 0.5)} alt="" className="h-16 w-12 rounded-md border border-white/30 object-cover" />
                </button>
                <button type="button" aria-label="Remove page" onClick={() => setPages((ps) => ps.filter((_, j) => j !== i))}
                  className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-red-600 text-white"><X className="h-3 w-3" /></button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 bg-black p-4">
          <button type="button" onClick={() => gal.current?.click()} className="flex w-20 flex-col items-center gap-1 text-[11px] text-white/90">
            <ImageIcon className="h-6 w-6" />Gallery
          </button>
          <button type="button" aria-label="Scan now" disabled={busy || status !== "live"} onClick={() => void shoot(quad)}
            className="grid h-[72px] w-[72px] place-items-center rounded-full border-4 border-white bg-white/20 disabled:opacity-50">
            {busy ? <Loader2 className="h-7 w-7 animate-spin text-white" /> : <Camera className="h-7 w-7 text-white" />}
          </button>
          <Button type="button" disabled={!pages.length || busy} onClick={finish} className="h-11 w-20 gap-1 rounded-xl">
            <Check className="h-4 w-4" />Done{pages.length ? ` ${pages.length}` : ""}
          </Button>
          <input ref={gal} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void pickPhotos([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </div>
        {preview !== null && pages[preview] && (
          <div className="absolute inset-0 z-20 flex flex-col bg-black">
            <div className="flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
              <button type="button" aria-label="Close preview" onClick={() => setPreview(null)} className="grid h-10 w-10 place-items-center rounded-full bg-white/10"><X className="h-5 w-5" /></button>
              <span className="text-sm font-semibold">Page {preview + 1} of {pages.length}</span>
              <span className="w-10" />
            </div>
            <div className="flex-1 overflow-auto p-2">
              <img src={pages[preview].toDataURL("image/jpeg", 0.85)} alt="" className="mx-auto w-full max-w-none rounded-md bg-white" />
            </div>
            <div className="grid grid-cols-3 gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Button type="button" variant="outline" className="h-11 rounded-xl px-2 text-xs" onClick={() => { setPages((ps) => ps.filter((_, j) => j !== preview)); setPreview(null); armed.current = true; }}>
                Rescan
              </Button>
              <Button type="button" variant="outline" className="h-11 rounded-xl px-2 text-xs" disabled={pages.length >= maxPages} onClick={() => setPreview(null)}>
                + Next page
              </Button>
              <Button type="button" className="h-11 rounded-xl px-2 text-xs gap-1" onClick={() => { setPreview(null); finish(); }}>
                <Check className="h-4 w-4" /> Read
              </Button>
            </div>
          </div>
        )}
        <div className="flex items-center justify-center gap-2 bg-black pb-[max(0.75rem,env(safe-area-inset-bottom))] text-[11px] text-white/70">
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto scan</label>
          <span>· {pages.length}/{maxPages} pages</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
