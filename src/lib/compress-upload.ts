// Shrinks files in the browser before they are uploaded to storage.
// - Photos: longest side 1600px, JPEG ~78%. Typically 3-8 MB phone photos become 200-400 KB.
// - Scanned PDFs (pages with no real text): pages are re-drawn as compressed images. Text PDFs are left untouched.
// A result is used only when it is clearly smaller; on any problem the original file is uploaded unchanged.

const IMG_MAX_EDGE = 1600;
const IMG_QUALITY = 0.78;
const IMG_SKIP_BELOW = 150 * 1024;
const PDF_SKIP_BELOW = 600 * 1024;
const PDF_MAX_PAGES = 30;
const PDF_PAGE_EDGE = 1500;
const PDF_QUALITY = 0.65;

function renamed(name: string, ext: string) {
  const base = name.replace(/\.[^.]+$/, "") || "file";
  return `${base}.${ext}`;
}

async function toJpeg(source: CanvasImageSource, w: number, h: number, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  return new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", quality));
}

async function compressImageFile(file: File): Promise<File> {
  if (file.size < IMG_SKIP_BELOW) return file;
  if (!/^image\/(jpe?g|png|webp|heic|heif)$/i.test(file.type)) return file;
  const bmp = await createImageBitmap(file);
  try {
    const s = Math.min(1, IMG_MAX_EDGE / Math.max(bmp.width, bmp.height));
    const blob = await toJpeg(bmp, Math.max(1, Math.round(bmp.width * s)), Math.max(1, Math.round(bmp.height * s)), IMG_QUALITY);
    if (blob.size >= file.size * 0.9) return file;
    return new File([blob], renamed(file.name, "jpg"), { type: "image/jpeg", lastModified: Date.now() });
  } finally { bmp.close?.(); }
}

async function compressScannedPdf(file: File): Promise<File> {
  if (file.size < PDF_SKIP_BELOW) return file;
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > PDF_MAX_PAGES) return file;
    // Only image-only (scanned) PDFs are rebuilt, so searchable/selectable text is never lost.
    let textChars = 0;
    for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
      const t = await (await pdf.getPage(i)).getTextContent();
      textChars += t.items.map((it: any) => String(it.str ?? "")).join("").trim().length;
    }
    if (textChars > 40) return file;
    const { PDFDocument } = await import("pdf-lib");
    const out = await PDFDocument.create();
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2, PDF_PAGE_EDGE / Math.max(base.width, base.height));
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const jpg = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", PDF_QUALITY));
      const img = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
      const p = out.addPage([base.width, base.height]);
      p.drawImage(img, { x: 0, y: 0, width: base.width, height: base.height });
    }
    const bytes = await out.save();
    if (bytes.byteLength >= file.size * 0.8) return file;
    return new File([bytes as BlobPart], file.name, { type: "application/pdf", lastModified: Date.now() });
  } finally { void task.destroy(); }
}

/** Returns a smaller file when possible, otherwise the original. Never throws. */
export async function prepareUpload(file: File): Promise<File> {
  try {
    if (typeof document === "undefined") return file;
    if (file.type.startsWith("image/")) return await compressImageFile(file);
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return await compressScannedPdf(file);
  } catch { /* fall back to the original */ }
  return file;
}
