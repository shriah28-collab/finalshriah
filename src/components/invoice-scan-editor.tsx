// CamScanner-like step: drag 4 corners → flat, clean page (Magic / Original / B&W, rotate).
import { useEffect, useRef, useState } from "react";
import { Loader2, RotateCw } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { applyFilter, autoDetect, fullPts, inset, rotate, warp } from "@/lib/scan-proto/engine";

type Pt = [number, number];
type Filter = "magic" | "orig" | "bw";

export function InvoiceScanEditor({ photo, onCancel, onDone }: {
  photo: HTMLCanvasElement | null;
  onCancel: () => void;
  /** scan = page as the user sees it (filter + rotation); flat = unfiltered page (for QR / AI). */
  onDone: (scan: HTMLCanvasElement, flat: HTMLCanvasElement) => void;
}) {
  const [pts, setPts] = useState<Pt[] | null>(null);
  const [flat, setFlat] = useState<HTMLCanvasElement | null>(null);
  const [filter, setFilter] = useState<Filter>("magic");
  const [rot, setRot] = useState(0);
  const [busy, setBusy] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const out = useRef<HTMLCanvasElement>(null);
  const drag = useRef(-1);
  const scale = useRef(1);
  const [sc, setSc] = useState(1);

  useEffect(() => {
    if (!photo) return;
    setPts((autoDetect(photo) as Pt[] | null) ?? (inset(photo) as Pt[]));
    setFlat(null); setFilter("magic"); setRot(0);
  }, [photo]);

  // draw photo + quad
  useEffect(() => {
    if (!photo || !pts || flat || !cv.current || !stage.current) return;
    const maxH = window.innerHeight * 0.62;
    const s = Math.min((stage.current.clientWidth - 32) / photo.width, maxH / photo.height);
    scale.current = s;
    if (Math.abs(s - sc) > 1e-6) setSc(s);
    const c = cv.current, dpr = window.devicePixelRatio || 1, k = s * dpr;
    c.width = Math.round(photo.width * k); c.height = Math.round(photo.height * k);
    c.style.width = `${photo.width * s}px`; c.style.height = `${photo.height * s}px`;
    const x = c.getContext("2d")!;
    x.drawImage(photo, 0, 0, c.width, c.height);
    x.fillStyle = "rgba(0,0,0,.45)"; x.beginPath(); x.rect(0, 0, c.width, c.height);
    x.moveTo(pts[0][0] * k, pts[0][1] * k); for (const p of [pts[3], pts[2], pts[1]]) x.lineTo(p[0] * k, p[1] * k); x.closePath(); x.fill("evenodd");
    x.strokeStyle = "#2dd4bf"; x.lineWidth = 3 * dpr; x.beginPath();
    pts.forEach((p, i) => (i ? x.lineTo(p[0] * k, p[1] * k) : x.moveTo(p[0] * k, p[1] * k))); x.closePath(); x.stroke();
  }, [photo, pts, flat, sc]);

  // preview of the scan
  useEffect(() => {
    if (!flat || !out.current) return;
    const c = rotate(applyFilter(flat, filter), rot), o = out.current;
    o.width = c.width; o.height = c.height; o.getContext("2d")!.drawImage(c, 0, 0);
  }, [flat, filter, rot]);

  const posOf = (e: React.PointerEvent): Pt => {
    const r = cv.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / scale.current, (e.clientY - r.top) / scale.current];
  };
  const showLoupe = (p: Pt) => {
    const L = loupe.current; if (!L || !photo) return;
    L.style.display = "block";
    L.style.left = p[0] * scale.current < (cv.current!.clientWidth / 2) ? "auto" : "8px";
    L.style.right = p[0] * scale.current < (cv.current!.clientWidth / 2) ? "8px" : "auto";
    const x = L.getContext("2d")!, z = 110;
    x.fillStyle = "#000"; x.fillRect(0, 0, 220, 220);
    x.drawImage(photo, p[0] - z / 2, p[1] - z / 2, z, z, 0, 0, 220, 220);
    x.strokeStyle = "#2dd4bf"; x.lineWidth = 2; x.beginPath(); x.moveTo(110, 90); x.lineTo(110, 130); x.moveTo(90, 110); x.lineTo(130, 110); x.stroke();
  };
  const down = (e: React.PointerEvent) => {
    if (!pts) return;
    const [x, y] = posOf(e);
    let bi = -1, bd = 1e9; pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; bi = i; } });
    if (bd * scale.current < 60) { drag.current = bi; (e.currentTarget as Element).setPointerCapture(e.pointerId); showLoupe(pts[bi]); e.preventDefault(); e.stopPropagation(); }
  };
  const move = (e: React.PointerEvent) => {
    if (drag.current < 0 || !photo || !pts) return;
    e.stopPropagation();
    const [x, y] = posOf(e);
    const p: Pt = [Math.max(0, Math.min(photo.width, x)), Math.max(0, Math.min(photo.height, y))];
    setPts(pts.map((q, i) => (i === drag.current ? p : q)));
    showLoupe(p);
  };
  const up = () => { drag.current = -1; if (loupe.current) loupe.current.style.display = "none"; };

  async function doWarp() {
    if (!photo || !pts) return;
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    try { setFlat(warp(photo, pts)); } finally { setBusy(false); }
  }

  const s = sc;
  return (
    <Dialog open={!!photo} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent className="max-h-[96dvh] w-[calc(100vw-16px)] max-w-lg overflow-y-auto rounded-2xl p-3" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogTitle className="text-base">{flat ? "Scanned page" : "Drag the 4 dots to the paper corners"}</DialogTitle>
        {!flat ? <>
          <div ref={stage} className="relative flex touch-none select-none justify-center overflow-hidden rounded-xl bg-black p-4" data-no-swipe="">
            <div className="relative touch-none" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              <canvas ref={cv} className="block" />
              {pts?.map((p, i) => (
                <div key={i} className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-teal-500/85 shadow-md"
                  style={{ left: p[0] * s, top: p[1] * s }} />
              ))}
              <canvas ref={loupe} width={220} height={220} className="pointer-events-none absolute top-2 hidden h-[110px] w-[110px] rounded-full border-[3px] border-white shadow-lg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => photo && setPts((autoDetect(photo) as Pt[] | null) ?? (inset(photo) as Pt[]))}>Auto</Button>
            <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => photo && setPts(fullPts(photo) as Pt[])}>Whole photo</Button>
            <Button type="button" className="h-11 rounded-xl font-semibold" disabled={busy} onClick={doWarp}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Scan ✓"}
            </Button>
          </div>
        </> : <>
          <div className="flex gap-1.5">
            {(["magic", "orig", "bw"] as Filter[]).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)}
                className={cn("h-9 flex-1 rounded-full border text-xs font-semibold", filter === f ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground")}>
                {f === "magic" ? "Magic" : f === "orig" ? "Original" : "B&W"}
              </button>
            ))}
            <button type="button" onClick={() => setRot((r) => (r + 90) % 360)} className="grid h-9 w-11 place-items-center rounded-full border text-muted-foreground" aria-label="Rotate">
              <RotateCw className="h-4 w-4" />
            </button>
          </div>
          <canvas ref={out} className="max-h-[60dvh] w-full rounded-lg border bg-white object-contain" />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setFlat(null)}>Back</Button>
            <Button type="button" className="h-11 rounded-xl font-semibold"
              onClick={() => onDone(rotate(applyFilter(flat, filter), rot), rotate(flat, rot))}>Use this scan</Button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
