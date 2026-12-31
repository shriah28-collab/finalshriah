// Generic Invoice / Share WhatsApp actions for a sale. Both follow
// Invoice Settings → Default Invoice and reuse the existing renderers
// (A4 = buildA4Html, 88mm by AM = buildInvoiceAm80Node). Presentation only:
// no amounts are recalculated here.
import { toast } from "sonner";
import { toPng } from "html-to-image";
import type { InvoiceV2Data } from "@/lib/invoice-v2/types";
import { getDefaultInvoiceFormat, loadA4Live } from "@/lib/invoice-shared-settings";

/** Saudi-friendly normalization; returns digits with country code, or null when unusable. */
export function normalizeWhatsApp(raw: string | null | undefined): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("05") && d.length === 10) d = "966" + d.slice(1);
  else if (d.startsWith("5") && d.length === 9) d = "966" + d;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

async function loadA4ForSale(saleId: string) {
  const { fetchInvoiceForSale } = await import("@/lib/zatca/engine");
  const { buildA4Html } = await import("@/lib/zatca/layouts");
  const rec = await fetchInvoiceForSale(saleId);
  if (!rec) return null;
  const live = await loadA4Live(saleId).catch(() => undefined);
  return { rec, html: await buildA4Html(rec as any, undefined, undefined, live as any) };
}

/** Invoice button: resolve default format → load → open the system print dialog. */
export async function printDefaultInvoice(saleId: string | null | undefined, am80: () => Promise<InvoiceV2Data | null>) {
  const f = saleId ? await getDefaultInvoiceFormat() : "am80";
  if (f === "a4" && saleId) {
    const a4 = await loadA4ForSale(saleId);
    if (!a4) {
      // Issuing a tax invoice is a legal step — open the A4 screen so it can be issued first.
      toast.info("This sale has no A4 tax invoice yet — issue it, then print.");
      window.dispatchEvent(new CustomEvent("lovable:zatca-a4", { detail: { saleId } }));
      return;
    }
    const { printHtml } = await import("@/lib/zatca/layouts");
    printHtml(a4.html);
    return;
  }
  const data = await am80();
  if (!data) return void toast.error("Could not load the invoice");
  const { printAm80 } = await import("@/lib/invoice-am80/share");
  await printAm80(data);
}

/* ------------------------------ images ------------------------------ */

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/** Cut a tall capture into segments at safe break points (never through a row). */
async function slice(dataUrl: string, cssW: number, cssH: number, breaks: number[], maxCss: number, label: (i: number, n: number) => string, scale: number): Promise<Blob[]> {
  const img = await loadImg(dataUrl);
  const cuts: [number, number][] = [];
  let start = 0;
  const pts = [...breaks.filter((b) => b > 0 && b < cssH).sort((a, b) => a - b), cssH];
  while (start < cssH - 1) {
    let end = start + maxCss >= cssH ? cssH : pts.filter((p) => p > start + 40 && p <= start + maxCss).pop() ?? Math.min(cssH, start + maxCss);
    cuts.push([start, end]); start = end;
  }
  const out: Blob[] = [];
  const band = cuts.length > 1 ? 28 : 0; // compact continuation band
  for (let i = 0; i < cuts.length; i++) {
    const [a, b] = cuts[i];
    const c = document.createElement("canvas");
    c.width = Math.round(cssW * scale); c.height = Math.round((b - a + band) * scale);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, a * scale, cssW * scale, (b - a) * scale, 0, 0, cssW * scale, (b - a) * scale);
    if (band) {
      g.fillStyle = "#000"; g.font = `${12 * scale}px Arial, sans-serif`; g.textAlign = "center";
      g.fillText(label(i + 1, cuts.length), c.width / 2, c.height - 9 * scale);
    }
    out.push(await new Promise<Blob>((r) => c.toBlob((x) => r(x!), "image/png")));
  }
  return out;
}

async function am80Images(data: InvoiceV2Data): Promise<Blob[]> {
  const { buildInvoiceAm80Node } = await import("@/lib/invoice-am80/html");
  const { node, widthPx } = await buildInvoiceAm80Node(data);
  const wrap = (node as any).__wrapper as HTMLElement | undefined;
  try {
    const top = node.getBoundingClientRect().top;
    const breaks = Array.from(node.querySelectorAll(".am-item, hr, .am-summary, .am-divider-dashed")).map((e) => (e as HTMLElement).getBoundingClientRect().bottom - top);
    const h = node.offsetHeight, scale = 3;
    const url = await toPng(node, { pixelRatio: scale, backgroundColor: "#fff", width: widthPx, height: h, skipFonts: true, fontEmbedCSS: "", style: { transform: "none", position: "static", left: "0", top: "0" } } as any);
    // ~1.9 phone screens per segment keeps text readable.
    return slice(url, widthPx, h, breaks, Math.round(widthPx * 1.9), (i, n) => `Invoice #${data.invoiceNumber} — ${i}/${n}`, scale);
  } finally { (wrap ?? node).remove(); }
}

async function a4Images(html: string, invNo: string): Promise<Blob[]> {
  const W = 794, PAGE = 1123; // A4 at 96 dpi
  const f = document.createElement("iframe");
  f.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;height:${PAGE}px;border:0`;
  document.body.appendChild(f);
  try {
    const d = f.contentDocument!; d.open(); d.write(html); d.close();
    await new Promise((r) => setTimeout(r, 150));
    await Promise.all(Array.from(d.images).map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
    const body = d.body as HTMLElement;
    body.style.padding = "40px"; body.style.width = `${W}px`; body.style.boxSizing = "border-box"; body.style.background = "#fff";
    const h = body.scrollHeight;
    const breaks = Array.from(d.querySelectorAll("tr, .box, .end, .sig, .hd, .ttl, .grid")).map((e) => (e as HTMLElement).getBoundingClientRect().bottom);
    const scale = 2;
    const url = await toPng(body, { pixelRatio: scale, backgroundColor: "#fff", width: W, height: h, skipFonts: true } as any);
    return slice(url, W, h, breaks, PAGE, (i, n) => `${invNo} · Page ${i} of ${n}`, scale);
  } finally { f.remove(); }
}

/* --------------------------- WhatsApp share --------------------------- */

const isNativeApp = () => !!(window as any).Capacitor?.isNativePlatform?.();

/** One PDF page per image, each page exactly as big as its image. */
async function imagesToPdf(blobs: Blob[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  let doc: InstanceType<typeof jsPDF> | null = null;
  for (const b of blobs) {
    const url = URL.createObjectURL(b);
    const img = await loadImg(url).finally(() => URL.revokeObjectURL(url));
    const w = img.naturalWidth / 3, h = img.naturalHeight / 3;
    const side = w > h ? "landscape" : "portrait";
    if (doc) doc.addPage([w, h], side);
    else doc = new jsPDF({ unit: "pt", format: [w, h], orientation: side });
    doc.addImage(new Uint8Array(await b.arrayBuffer()), "PNG", 0, 0, w, h, undefined, "FAST");
  }
  return doc!.output("blob");
}

export type PreparedShare = { files: File[]; text: string; phone: string | null; invoiceNo: string };

/**
 * Builds the default-format invoice images (before the user tap that shares,
 * so the browser share sheet is allowed to open). Returns null after showing
 * a clear message when something is missing.
 */
export async function prepareInvoiceShare(saleId: string | null | undefined, mobile: string | null | undefined, am80: () => Promise<InvoiceV2Data | null>): Promise<PreparedShare | null> {
  // A saved number is optional: without one the user picks the recipient in WhatsApp.
  const phone = normalizeWhatsApp(mobile);
  const f = saleId ? await getDefaultInvoiceFormat() : "am80";
  let blobs: Blob[] = [], invNo = "", total = 0;
  if (f === "a4" && saleId) {
    const a4 = await loadA4ForSale(saleId);
    if (!a4) {
      toast.info("This sale has no A4 tax invoice yet — issue it first.");
      window.dispatchEvent(new CustomEvent("lovable:zatca-a4", { detail: { saleId } }));
      return null;
    }
    invNo = a4.rec.invoice_number; total = a4.rec.totals.total / 100;
    blobs = await a4Images(a4.html, invNo);
  } else {
    const data = await am80();
    if (!data) { toast.error("Could not load the invoice"); return null; }
    invNo = String(data.invoiceNumber); total = data.total;
    blobs = await am80Images(data);
  }
  const name = String(invNo).replace(/[^\w-]+/g, "-");
  // The Android app attaches one file at a time, so a long invoice goes as one PDF with all its pages.
  const files = isNativeApp() && blobs.length > 1
    ? [new File([await imagesToPdf(blobs)], `${name}.pdf`, { type: "application/pdf" })]
    : blobs.map((b, i) => new File([b], `${name}-${String(i + 1).padStart(2, "0")}.png`, { type: "image/png" }));
  const text = `Invoice #${invNo}\nTotal: SAR ${total.toFixed(2)}\nPlease find your invoice attached.`;
  return { files, text, phone, invoiceNo: invNo };
}

/**
 * Opens the native share sheet with all invoice images (in order).
 * Returns "opened" | "cancelled" | "needs-tap" (browser lost the tap — call again from a click) | "fallback".
 * Never reports "sent": the app can't know whether the user finished in WhatsApp.
 */
export async function sharePrepared(p: PreparedShare, allowFallback = true): Promise<"opened" | "cancelled" | "needs-tap" | "fallback"> {
  const nav = navigator as any;
  if (typeof nav.share === "function" && typeof nav.canShare === "function" && nav.canShare({ files: p.files })) {
    // phone: used only by the Android app (opens this customer's chat); browsers ignore it.
    try { await nav.share({ files: p.files, text: p.text, phone: p.phone ?? "" }); return "opened"; }
    catch (e: any) {
      if (e?.name === "AbortError") return "cancelled";
      if (e?.name === "NotAllowedError" && !allowFallback) return "needs-tap";
      if (isNativeApp()) { toast.error(e?.message || "Share failed"); return "fallback"; }
    }
  }
  // The app cannot download files, so never say "saved" there.
  if (isNativeApp()) { toast.error("Update the app to share files."); return "fallback"; }
  if (!allowFallback) return "needs-tap";
  // Fallback (no file sharing on this device): save the images, then open WhatsApp —
  // the customer's chat when a number is saved, otherwise WhatsApp's recipient picker.
  for (const file of p.files) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  window.open(p.phone ? `https://wa.me/${p.phone}?text=${encodeURIComponent(p.text)}` : `https://wa.me/?text=${encodeURIComponent(p.text)}`, "_blank", "noopener,noreferrer");
  toast.info(`${p.files.length} image(s) saved — attach them in WhatsApp`);
  return "fallback";
}
