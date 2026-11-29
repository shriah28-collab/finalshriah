import { useEffect, useRef, useState } from "react";
import { PlayCircle, PictureInPicture2, X } from "lucide-react";
import { TUTORIALS } from "@/lib/tutorials";
import { cn } from "@/lib/utils";

const ytId = (u: string) => u.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/)?.[1] ?? null;

/** "Tutorial" button → full-screen video player. Uploaded videos also play in a floating Picture-in-Picture window. */
export function TutorialButton({ id, className }: { id: string; className?: string }) {
  const t = TUTORIALS[id];
  const [open, setOpen] = useState(false);
  const [pip, setPip] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  const yt = t?.src ? ytId(t.src) : null;
  const canPip = !yt && typeof document !== "undefined" && "pictureInPictureEnabled" in document && (document as any).pictureInPictureEnabled;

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
    setOpen(false); setPip(false);
  };
  const goPip = async () => {
    try { await ref.current?.requestPictureInPicture(); } catch { /* not allowed on this device */ }
  };
  if (!t) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn("inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 text-[11px] font-semibold text-primary active:scale-95", className)} aria-label="Video tutorial">
        <PlayCircle className="h-4 w-4" />Tutorial
      </button>
      {open && (
        <div className={cn("fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3", pip && "hidden")} onClick={close}>
          <div className="flex max-h-full w-full max-w-sm flex-col overflow-hidden rounded-2xl bg-card shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
              <p className="min-w-0 truncate text-sm font-semibold">{t.title}</p>
              <button type="button" onClick={close} aria-label="Close" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted"><X className="h-4 w-4" /></button>
            </div>
            {!t.src ? (
              <p className="p-6 text-center text-sm text-muted-foreground">The video for this page is coming soon.</p>
            ) : yt ? (
              <div className="aspect-[9/16] max-h-[75dvh] w-full bg-black"><iframe className="h-full w-full" src={`https://www.youtube.com/embed/${yt}?rel=0&playsinline=1`} title={t.title} allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen /></div>
            ) : (
              <>
                <video ref={ref} src={t.src} controls autoPlay playsInline controlsList="nodownload" className="max-h-[75dvh] w-full bg-black" />
                {canPip && (
                  <button type="button" onClick={goPip} className="m-2 flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary/10 text-xs font-semibold text-primary">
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
