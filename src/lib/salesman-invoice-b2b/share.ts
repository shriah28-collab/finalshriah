// Salesman B2B — share & print orchestrator (80mm thermal).
import { toast } from "sonner";
import { buildSalesmanB2BPng } from "./image";
import { buildSalesmanB2BNode } from "./html";
import type { SalesmanB2BInvoice } from "./types";

function caption(inv: SalesmanB2BInvoice) {
  return `Tax Invoice ${inv.invoiceNumber} — ${inv.customer.name || "Customer"}`;
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function shareSalesmanB2BToCustomer(
  inv: SalesmanB2BInvoice,
  mobile: string | null | undefined,
) {
  const { normalizeMobile } = await import("@/lib/whatsapp");
  const digits = normalizeMobile(mobile ?? "");
  try {
    const { blob, fileName } = await buildSalesmanB2BPng(inv);
    const cap = caption(inv);
    const file = new File([blob], fileName, { type: "image/png" });
    const nav = navigator as any;
    if (typeof nav.canShare === "function" && nav.canShare({ files: [file] }) && typeof nav.share === "function") {
      try { await nav.share({ files: [file], text: cap, title: cap }); return; }
      catch (err: any) { if (err?.name === "AbortError") return; console.warn("[B2B] share failed", err); }
    }
    triggerDownload(blob, fileName);
    toast.success("Invoice downloaded — attach it in WhatsApp");
    if (digits) window.open(`https://wa.me/${digits}?text=${encodeURIComponent(cap)}`, "_blank", "noopener,noreferrer");
  } catch (e: any) {
    console.error("[B2B] share failed", e);
    toast.error(`Share failed: ${e?.message ?? e}`);
  }
}

export async function printSalesmanB2B(inv: SalesmanB2BInvoice) {
  let iframe: HTMLIFrameElement | null = null;
  try {
    const { node } = await buildSalesmanB2BNode(inv);
    const html = (node as HTMLElement).outerHTML;
    const wrapper = (node as any).__wrapper as HTMLElement | undefined;
    wrapper?.remove();

    iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument!;
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8" />
<title>Tax Invoice ${inv.invoiceNumber}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { width: 80mm; }
</style>
</head><body>${html}</body></html>`);
    doc.close();
    await new Promise((r) => setTimeout(r, 400));
    const win = iframe.contentWindow!;
    win.focus(); win.print();
  } catch (e: any) {
    console.error("[B2B] print failed", e);
    toast.error(`Print failed: ${e?.message ?? e}`);
  } finally {
    setTimeout(() => iframe?.remove(), 2000);
  }
}

/** Compress a DB invoice number like `SM-2467741605-000005` to `SM-000005`. */
export function shortSalesmanInvoiceNo(raw: string | number | null | undefined): string {
  const s = String(raw ?? "").trim();
  if (!s) return "SM-000000";
  // Take the last group of digits, pad to at least 6.
  const parts = s.split("-").filter(Boolean);
  const tail = parts[parts.length - 1] ?? s;
  const digits = (tail.match(/\d+/)?.[0] ?? tail).replace(/^0+/, "") || "0";
  return `SM-${digits.padStart(6, "0")}`;
}
