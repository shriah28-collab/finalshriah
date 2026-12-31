import { FileText, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** PDF inside the page. The Android app cannot draw a PDF there (blank box), so it gets an open button instead. */
export function PdfView({ url, className }: { url: string; className?: string }) {
  const isApp = typeof window !== "undefined" && !!(window as any).Capacitor?.isNativePlatform?.();
  if (!isApp) return <iframe src={url} title="PDF" className={cn("bg-white", className)} />;
  return (
    <div className="grid w-full place-items-center rounded-md bg-muted/40 p-6">
      <Button asChild variant="outline" className="h-11 rounded-xl">
        <a href={url} target="_blank" rel="noreferrer"><FileText className="mr-1.5 h-4 w-4" />Open PDF</a>
      </Button>
    </div>
  );
}

/** Fullscreen photo / PDF. A real Dialog: covers the whole screen even when opened from a popup, and Back closes only it. */
export function FullscreenViewer({ url, pdf, onClose }: { url: string | null | undefined; pdf?: boolean; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      {/* top-0 also keeps the "popup becomes a bottom sheet" phone style (styles.css) away from it */}
      <DialogContent
        hideClose
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        className="left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 items-center justify-center overflow-hidden rounded-none border-0 bg-black/95 p-3 before:hidden md:max-w-none"
      >
        <DialogTitle className="sr-only">Attachment</DialogTitle>
        {url && (pdf
          ? <PdfView url={url} className="h-full w-full max-w-3xl rounded-lg" />
          : <img src={url} alt="" className="max-h-full max-w-full rounded-lg object-contain" />)}
        <button type="button" aria-label="Close" onClick={onClose}
          className="absolute end-3 top-[max(0.75rem,env(safe-area-inset-top))] grid h-11 w-11 place-items-center rounded-full bg-black/60 text-white">
          <X className="h-6 w-6" />
        </button>
      </DialogContent>
    </Dialog>
  );
}
