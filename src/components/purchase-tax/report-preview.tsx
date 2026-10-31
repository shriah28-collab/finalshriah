import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function ReportPreview({ blob }: { blob: Blob }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1), [pages, setPages] = useState(0), [error, setError] = useState("");
  useEffect(() => {
    let disposed = false;
    let destroy: (() => Promise<void>) | undefined;
    setError("");
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const task = pdfjs.getDocument({ data: await blob.arrayBuffer() });
      destroy = () => task.destroy();
      const pdf = await task.promise;
      if (disposed) return;
      setPages(pdf.numPages);
      const sheet = await pdf.getPage(Math.min(page, pdf.numPages));
      const viewport = sheet.getViewport({ scale: 1.6 });
      const el = canvas.current, ctx = el?.getContext("2d"); if (!el || !ctx || disposed) return;
      el.width = viewport.width; el.height = viewport.height;
      await sheet.render({ canvas: el, canvasContext: ctx, viewport }).promise;
    })().catch(e => { if (!disposed) setError(e.message || "Preview unavailable"); });
    return () => { disposed = true; void destroy?.(); };
  }, [blob, page]);
  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <div className="flex items-center justify-center gap-4"><Button aria-label="Previous PDF page" variant="outline" size="icon" disabled={page <= 1} onClick={() => setPage(p => p - 1)}><ChevronLeft /></Button><span className="text-sm tabular-nums">{page} / {pages || "…"}</span><Button aria-label="Next PDF page" variant="outline" size="icon" disabled={page >= pages} onClick={() => setPage(p => p + 1)}><ChevronRight /></Button></div>
    {error ? <p role="alert" className="text-destructive">{error}</p> : <div className="min-h-0 flex-1 overflow-auto bg-muted p-2"><canvas aria-label={`PDF page ${page}`} ref={canvas} className="mx-auto h-auto max-w-full bg-card" /></div>}
  </div>;
}