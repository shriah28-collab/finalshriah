// Salesman Invoice — brand-new, self-contained thermal receipt.
// Independent of the frozen legacy invoice system. Used only by the
// Salesman Sale dialog for Save & Share (WhatsApp) and Save & Print flows.

import { toPng } from "html-to-image";
import { toast } from "sonner";
import { normalizeMobile } from "@/lib/whatsapp";

export type SalesmanReceiptLine = {
  name: string;
  qty: number;
  price: number;
};

export type SalesmanReceiptData = {
  invoiceNumber: string;
  date: string;             // human readable
  companyName: string;
  companyAddress?: string;
  companyPhone?: string;
  companyVat?: string;
  salesmanName?: string | null;
  customerName: string;
  customerMobile?: string | null;
  items: SalesmanReceiptLine[];
  subtotal: number;
  discount: number;
  vat: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: string;
};

const WIDTH_PX = 576; // 80mm @ ~180dpi feel

function esc(s: string) {
  return (s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as any
  )[c]);
}

function money(n: number) {
  return (Math.round((n || 0) * 100) / 100).toFixed(2);
}

function buildHtml(d: SalesmanReceiptData): string {
  const rows = d.items.map((it) => `
    <tr>
      <td style="padding:2px 0;vertical-align:top;">${esc(it.name)}</td>
      <td style="padding:2px 0;text-align:center;white-space:nowrap;">${it.qty}</td>
      <td style="padding:2px 0;text-align:right;white-space:nowrap;">${money(it.price)}</td>
      <td style="padding:2px 0;text-align:right;white-space:nowrap;">${money(it.qty * it.price)}</td>
    </tr>`).join("");

  return `
  <div style="width:${WIDTH_PX}px;padding:14px 14px 18px;background:#fff;color:#000;font-family:Inter,Arial,sans-serif;font-size:13px;line-height:1.35;">
    <div style="text-align:center;margin-bottom:6px;">
      <div style="font-size:18px;font-weight:800;letter-spacing:.3px;">${esc(d.companyName)}</div>
      ${d.companyAddress ? `<div style="font-size:11px;">${esc(d.companyAddress)}</div>` : ""}
      ${d.companyPhone ? `<div style="font-size:11px;">Tel: ${esc(d.companyPhone)}</div>` : ""}
      ${d.companyVat ? `<div style="font-size:11px;">VAT: ${esc(d.companyVat)}</div>` : ""}
    </div>
    <div style="border-top:1px dashed #000;margin:6px 0;"></div>
    <div style="display:flex;justify-content:space-between;font-size:12px;">
      <span><strong>Invoice:</strong> ${esc(d.invoiceNumber)}</span>
      <span>${esc(d.date)}</span>
    </div>
    <div style="font-size:12px;"><strong>Customer:</strong> ${esc(d.customerName)}</div>
    ${d.customerMobile ? `<div style="font-size:12px;"><strong>Mobile:</strong> ${esc(d.customerMobile)}</div>` : ""}
    ${d.salesmanName ? `<div style="font-size:12px;"><strong>Salesman:</strong> ${esc(d.salesmanName)}</div>` : ""}
    <div style="border-top:1px dashed #000;margin:6px 0;"></div>
    <table style="width:100%;border-collapse:collapse;font-size:12px;">
      <thead>
        <tr style="border-bottom:1px solid #000;">
          <th style="text-align:left;padding:2px 0;">Item</th>
          <th style="text-align:center;padding:2px 0;">Qty</th>
          <th style="text-align:right;padding:2px 0;">Price</th>
          <th style="text-align:right;padding:2px 0;">Total</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="border-top:1px dashed #000;margin:6px 0;"></div>
    <table style="width:100%;font-size:12.5px;">
      <tr><td>Subtotal</td><td style="text-align:right;">${money(d.subtotal)}</td></tr>
      ${d.discount > 0 ? `<tr><td>Discount</td><td style="text-align:right;">-${money(d.discount)}</td></tr>` : ""}
      <tr><td>VAT (incl.)</td><td style="text-align:right;">${money(d.vat)}</td></tr>
      <tr><td style="padding-top:4px;font-weight:800;font-size:14px;">Grand Total</td>
          <td style="padding-top:4px;text-align:right;font-weight:800;font-size:14px;">SAR ${money(d.total)}</td></tr>
      <tr><td>Paid (${esc(d.paymentMethod)})</td><td style="text-align:right;">${money(d.paidAmount)}</td></tr>
      ${d.dueAmount > 0 ? `<tr><td>Due</td><td style="text-align:right;">${money(d.dueAmount)}</td></tr>` : ""}
    </table>
    <div style="border-top:1px dashed #000;margin:8px 0 4px;"></div>
    <div style="text-align:center;font-size:12px;font-weight:600;">Thank You</div>
  </div>`;
}

async function renderNode(d: SalesmanReceiptData): Promise<{ node: HTMLElement; wrapper: HTMLElement }> {
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position:fixed;left:-99999px;top:0;background:#fff;";
  wrapper.innerHTML = buildHtml(d);
  document.body.appendChild(wrapper);
  const node = wrapper.firstElementChild as HTMLElement;
  return { node, wrapper };
}

export async function buildSalesmanReceiptPng(d: SalesmanReceiptData): Promise<{ blob: Blob; dataUrl: string; fileName: string }> {
  const { node, wrapper } = await renderNode(d);
  try {
    const dataUrl = await toPng(node, {
      pixelRatio: 3,
      cacheBust: true,
      backgroundColor: "#ffffff",
      width: WIDTH_PX,
      height: node.offsetHeight,
      skipFonts: true,
    } as any);
    const blob = await (await fetch(dataUrl)).blob();
    return { blob, dataUrl, fileName: `${d.invoiceNumber}.png` };
  } finally {
    wrapper.remove();
  }
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Save & Share to a specific customer's WhatsApp. */
export async function shareSalesmanReceiptToCustomer(d: SalesmanReceiptData) {
  const digits = normalizeMobile(d.customerMobile ?? "");
  if (!digits) {
    toast.error("Customer WhatsApp number not available.");
    return;
  }
  try {
    const { blob, fileName } = await buildSalesmanReceiptPng(d);
    const caption = `Assalamu Alaikum,\n\nThank you for your purchase.\n\nInvoice No: ${d.invoiceNumber}\nCustomer: ${d.customerName}\nTotal: SAR ${money(d.total)}\n\nThank you.`;
    const file = new File([blob], fileName, { type: "image/png" });
    const nav = navigator as any;
    const canNativeShare =
      typeof nav.canShare === "function" &&
      nav.canShare({ files: [file] }) &&
      typeof nav.share === "function";

    if (canNativeShare) {
      try {
        await nav.share({ files: [file], text: caption, title: `Invoice ${d.invoiceNumber}` });
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    triggerDownload(blob, fileName);
    toast.success("Invoice downloaded — attach it in WhatsApp");
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(caption)}`, "_blank", "noopener,noreferrer");
  } catch (e: any) {
    toast.error(`Share failed: ${e?.message ?? e}`);
  }
}

/**
 * Save & Print — Android/Capacitor prints silently via Bluetooth if a
 * previously paired printer plugin is available; otherwise fall back to
 * the browser print flow (hidden iframe, 80mm page).
 */
export async function printSalesmanReceipt(d: SalesmanReceiptData, opts?: { width?: 58 | 80 }) {
  const widthMm = opts?.width ?? 80;

  // Try Capacitor Bluetooth thermal printer plugin (if the native build ships it).
  try {
    const cap = (window as any).Capacitor;
    if (cap?.isNativePlatform?.()) {
      const plugins = cap.Plugins ?? {};
      const bt = plugins.BluetoothPrinter ?? plugins.ThermalPrinter ?? plugins.BluetoothSerial;
      if (bt && typeof bt.print === "function") {
        try {
          // Simple plain-text receipt for ESC/POS-style printers.
          const text = plainReceipt(d, widthMm === 58 ? 32 : 48);
          await bt.print({ text });
          toast.success("Sent to Bluetooth printer");
          return;
        } catch (err: any) {
          if (String(err?.message ?? "").toLowerCase().includes("not connected")) {
            toast.error("No Bluetooth printer connected.");
            return;
          }
          console.warn("[salesman-invoice] bluetooth print failed, falling back", err);
        }
      }
    }
  } catch {}

  // Web / fallback — hidden iframe browser print.
  let iframe: HTMLIFrameElement | null = null;
  try {
    const { blob } = await buildSalesmanReceiptPng(d);
    const url = URL.createObjectURL(blob);
    iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument!;
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8" />
<title>Invoice ${d.invoiceNumber}</title>
<style>
  @page { size: ${widthMm}mm auto; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { width: ${widthMm}mm; }
  img { width: 100%; display: block; }
</style></head><body><img src="${url}" /></body></html>`);
    doc.close();
    await new Promise((r) => setTimeout(r, 500));
    iframe.contentWindow!.focus();
    iframe.contentWindow!.print();
  } catch (e: any) {
    toast.error(`Print failed: ${e?.message ?? e}`);
  } finally {
    setTimeout(() => iframe?.remove(), 2000);
  }
}

function plainReceipt(d: SalesmanReceiptData, cols: number): string {
  const line = "-".repeat(cols);
  const dline = "=".repeat(cols);
  const pad = (l: string, r: string) => {
    const space = Math.max(1, cols - l.length - r.length);
    return l + " ".repeat(space) + r;
  };
  const rows: string[] = [];
  rows.push(center(d.companyName, cols));
  if (d.companyAddress) rows.push(center(d.companyAddress, cols));
  if (d.companyPhone) rows.push(center(`Tel: ${d.companyPhone}`, cols));
  if (d.companyVat) rows.push(center(`VAT: ${d.companyVat}`, cols));
  rows.push(line);
  rows.push(pad(`Invoice: ${d.invoiceNumber}`, d.date));
  rows.push(`Customer: ${d.customerName}`);
  if (d.customerMobile) rows.push(`Mobile:   ${d.customerMobile}`);
  if (d.salesmanName) rows.push(`Salesman: ${d.salesmanName}`);
  rows.push(line);
  for (const it of d.items) {
    rows.push(it.name);
    rows.push(pad(`  ${it.qty} x ${money(it.price)}`, money(it.qty * it.price)));
  }
  rows.push(line);
  rows.push(pad("Subtotal", money(d.subtotal)));
  if (d.discount > 0) rows.push(pad("Discount", `-${money(d.discount)}`));
  rows.push(pad("VAT (incl.)", money(d.vat)));
  rows.push(dline);
  rows.push(pad("TOTAL SAR", money(d.total)));
  rows.push(pad(`Paid (${d.paymentMethod})`, money(d.paidAmount)));
  if (d.dueAmount > 0) rows.push(pad("Due", money(d.dueAmount)));
  rows.push(line);
  rows.push(center("Thank You", cols));
  rows.push("\n\n\n");
  return rows.join("\n");
}

function center(s: string, cols: number) {
  if (s.length >= cols) return s;
  const pad = Math.floor((cols - s.length) / 2);
  return " ".repeat(pad) + s;
}
