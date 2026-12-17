// Android app: Google ML Kit Document Scanner (native, like Google Drive scan) — only the page,
// cropped, straightened and cleaned. Browser / older app: returns null → use the web scanner.
import { Capacitor, registerPlugin } from "@capacitor/core";

const DocScan = registerPlugin<{ scan(o: { pageLimit?: number; gallery?: boolean }): Promise<{ pages: string[] }> }>("DocScan");

export function nativeScannerAvailable(): boolean {
  try { return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("DocScan"); } catch { return false; }
}

/** Scanned pages as canvases; [] when the user cancels. */
export async function nativeScan(pageLimit = 6): Promise<HTMLCanvasElement[]> {
  let pages: string[] = [];
  try {
    pages = (await DocScan.scan({ pageLimit, gallery: true })).pages ?? [];
  } catch (e: any) {
    if (e?.code === "CANCELLED" || /cancel/i.test(String(e?.message))) return [];
    throw e;
  }
  const out: HTMLCanvasElement[] = [];
  for (const src of pages) {
    const im = new Image(); im.src = src; await im.decode();
    const s = Math.min(1, 2600 / Math.max(im.width, im.height));
    const c = document.createElement("canvas"); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
    c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
    out.push(c);
  }
  return out;
}
