// Salesman B2B — PNG capture.
import { toPng } from "html-to-image";
import { buildSalesmanB2BNode } from "./html";
import type { SalesmanB2BInvoice } from "./types";

const SAFE_FONT = 'Inter, Roboto, Arial, sans-serif';
const REMOTE_CSS_RE = /@import|url\s*\(/i;

function sanitize(root: HTMLElement) {
  root.querySelectorAll('link[rel="stylesheet"]').forEach((el) => el.remove());
  root.querySelectorAll("style").forEach((el) => {
    if (REMOTE_CSS_RE.test(el.textContent || "")) el.remove();
  });
}

export async function buildSalesmanB2BPng(
  inv: SalesmanB2BInvoice,
): Promise<{ blob: Blob; dataUrl: string; fileName: string; widthPx: number; heightPx: number }> {
  const { node, widthPx } = await buildSalesmanB2BNode(inv);
  const wrapper = (node as any).__wrapper as HTMLElement | undefined;
  try {
    sanitize(node);
    const heightPx = node.offsetHeight;
    if (!widthPx || !heightPx) throw new Error(`Invoice DOM empty (${widthPx}x${heightPx})`);
    const dataUrl = await toPng(node, {
      pixelRatio: 3,
      cacheBust: true,
      backgroundColor: "#ffffff",
      width: widthPx,
      height: heightPx,
      skipFonts: true,
      fontEmbedCSS: "",
      style: { transform: "none", fontFamily: SAFE_FONT, position: "static", left: "0", top: "0" },
      filter: (n: HTMLElement) => (n as HTMLElement).tagName !== "LINK",
    } as any);
    const blob = await (await fetch(dataUrl)).blob();
    const fileName = `salesman_b2b_${inv.invoiceNumber}_${Date.now()}.png`;
    return { blob, dataUrl, fileName, widthPx, heightPx };
  } finally {
    (wrapper ?? node).remove();
  }
}
