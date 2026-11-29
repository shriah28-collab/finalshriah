import { useEffect, useRef, useState } from "react";
import { Maximize2, PictureInPicture2, PlayCircle, X } from "lucide-react";
import { TUTORIALS } from "@/lib/tutorials";
import { cn } from "@/lib/utils";

const ytId = (u: string) => u.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/)?.[1] ?? null;

/**
 * "Tutorial" button → video player.
 * Mini player: the browser's own Picture-in-Picture window where it exists (desktop); otherwise (phones, app WebView)
 * a small floating player inside the app that can be dragged and stays while the user keeps working.
 */
export function TutorialButton({ id, className }: { id: string; className?: string }) {
  const t = TUTORIALS[id];
  const [open, setOpen] = useState(false);
  const [pip, setPip] = useState(false);   // native Picture-in-Picture active
  const [mini, setMini] = useState(false); // in-app floating player
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const yt = t?.src ? ytId(t.src) : null;
  const canPip = !yt && typeof document !== "undefined" && "pictureInPictureEnabled" in document && (document as any).pictureInPictureEnabled === true;

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const on = () => setPip(true), off = () => setPip(false);
    v.addEventListener("enterpictureinpicture", on); v.addEventListener("leavepictureinpicture", off);
    return () => { v.removeEventListener("enterpictureinpicture", on); v.removeEventListener("leavepictureinpicture", off); };
  }, [open]);

  const close = () => {
    try { if ((document as any).pictureInPictureElement) void (document as any).exitPictureInPicture(); } catch { /* ignore */ }
    ref.current?.pause();
    setOpen(false); setPip(false); setMini(false); setPos({ x: 0, y: 0 });
  };
  const goMini = async () => {
    if (canPip) { try { await ref.current?.requestPictureInPicture(); return; } catch { /* fall back to the in-app player */ } }
    setMini(true);
  };
  const onDown = (e: React.PointerEvent) => { drag.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y }; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); };
  const onMove = (e: React.PointerEvent) => { const d = drag.current; if (d) setPos({ x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy }); };
  const onUp = () => { drag.current = null; };

  if (!t) return null;
  const full = !mini;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn("inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 text-[11px] font-semibold text-primary active:scale-95", className)} aria-label="Video tutorial">
        <PlayCircle className="h-4 w-4" />Tutorial
      </button>
      {open && (
        <div
          className={cn(full ? "fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3" : "pointer-events-none fixed bottom-24 right-3 z-[100]", pip && "hidden")}
          onClick={full ? close : undefined}
        >
          <div
            className={cn("pointer-events-auto flex flex-col overflow-hidden bg-card shadow-2xl", full ? "max-h-full w-full max-w-sm rounded-2xl" : "w-40 rounded-xl border border-border")}
            style={mini ? { transform: `translate(${pos.x}px, ${pos.y}px)` } : undefined}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={cn("flex items-center justify-between gap-1 border-b border-border/60", full ? "px-3 py-2" : "touch-none cursor-grab px-1.5 py-1")}
              onPointerDown={mini ? onDown : undefined} onPointerMove={mini ? onMove : undefined} onPointerUp={mini ? onUp : undefined}>
              <p className={cn("min-w-0 truncate font-semibold", full ? "text-sm" : "text-[10px]")}>{mini ? "Tutorial" : t.title}</p>
              <div className="flex shrink-0 items-center gap-1">
                {mini && <button type="button" onClick={() => setMini(false)} aria-label="Expand" className="flex h-6 w-6 items-center justify-center rounded-full bg-muted"><Maximize2 className="h-3 w-3" /></button>}
                <button type="button" onClick={close} aria-label="Close" className={cn("flex items-center justify-center rounded-full bg-muted", full ? "h-8 w-8" : "h-6 w-6")}><X className={full ? "h-4 w-4" : "h-3 w-3"} /></button>
              </div>
            </div>
            {!t.src ? (
              <p className="p-6 text-center text-sm text-muted-foreground">The video for this page is coming soon.</p>
            ) : yt ? (
              <div className={cn("w-full bg-black", full ? "aspect-[9/16] max-h-[75dvh]" : "aspect-[9/16]")}><iframe className="h-full w-full" src={`https://www.youtube.com/embed/${yt}?rel=0&playsinline=1`} title={t.title} allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen /></div>
            ) : (
              <>
                <video ref={ref} src={t.src} controls autoPlay playsInline controlsList="nodownload" className={cn("w-full bg-black", full ? "max-h-[75dvh]" : "max-h-56")} />
                {full && (
                  <button type="button" onClick={goMini} className="m-2 flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary/10 text-xs font-semibold text-primary">
                    <PictureInPicture2 className="h-4 w-4" />Mini player (watch while using the app)
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
