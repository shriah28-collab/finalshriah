// Price Compare → "Share on WhatsApp": the product details as one picture (logo, product, Lowest/Latest/Highest, companies cheapest first).
// Rendered with html2canvas on a plain-hex host (app CSS uses oklab colours html2canvas cannot read).
import { toast } from "sonner";
import { riyadhTimeOf } from "@/lib/riyadh-time";

export type PCShareCompany = { name: string; full?: string | null; price: number; date: string };
export type PCShareData = {
  productName: string;
  imageUrl?: string | null;
  salePrice: number;
  lowest: { price: number; sub: string };
  latest: { price: number; sub: string };
  highest: { price: number; sub: string };
  companies: PCShareCompany[]; // cheapest first
  sharedBy: string;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const money = (n: number) => n.toFixed(2);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const longDate = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : ymd;
};
const riyadhYmd = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());

function loadImage(src: string): Promise<string | null> {
  return new Promise((res) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext("2d")!.drawImage(img, 0, 0);
        res(c.toDataURL("image/png"));
      } catch { res(null); }
    };
    img.onerror = () => res(null);
    img.src = src;
  });
}

function html(d: PCShareData, photo: string | null, logo: string | null) {
  const stat = (label: string, v: { price: number; sub: string }, color: string, border: boolean) => `
    <div style="padding:10px 12px;${border ? "border-left:1px solid #e1e9ea;" : ""}min-width:0">
      <div style="font:600 12px/16px Inter,Arial,sans-serif;color:#6b7884">${label}</div>
      <div style="font:800 20px/26px Inter,Arial,sans-serif;color:${color};margin-top:3px">${v.price ? money(v.price) : "—"}</div>
      <div style="font:500 11.5px/15px Inter,Arial,sans-serif;color:#6b7884;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(v.sub || "—")}</div>
    </div>`;
  const rows = d.companies.map((c, i) => {
    const best = i === 0;
    return `
    <div style="margin:0 18px 8px;border:1px solid ${best ? "#9fd6b9" : "#e1e9ea"};background:${best ? "#f3fbf6" : "#ffffff"};border-radius:14px;padding:10px 12px;display:flex;align-items:center;gap:10px">
      <div style="width:28px;height:28px;border-radius:9px;background:${best ? "#e6f4ec" : "#f1f4f5"};color:${best ? "#2e9a63" : "#6b7884"};font:800 14px/28px Inter,Arial,sans-serif;text-align:center;flex-shrink:0">${i + 1}</div>
      <div style="flex:1;min-width:0">
        <div style="font:700 14px/18px Inter,Arial,sans-serif;color:#1b2533">${esc(c.name)}</div>
        ${c.full && c.full !== c.name ? `<div style="font:500 11.5px/15px Inter,Arial,sans-serif;color:#6b7884">${esc(c.full)}</div>` : ""}
        <div style="font:500 11.5px/15px Inter,Arial,sans-serif;color:#6b7884;margin-top:2px">Memo date: ${esc(longDate(c.date))}</div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font:800 17px/22px Inter,Arial,sans-serif;color:#1b2533"><span style="font:700 10px Inter,Arial,sans-serif;color:#6b7884;margin-right:2px">SAR</span>${money(c.price)}</div>
        ${best ? `<div style="margin-top:3px;display:inline-block;background:#dcf2e6;color:#2e9a63;font:700 11px/16px Inter,Arial,sans-serif;border-radius:999px;padding:2px 8px">Best price</div>` : ""}
      </div>
    </div>`;
  }).join("");
  const thumb = photo
    ? `<img src="${photo}" style="width:84px;height:84px;border-radius:16px;object-fit:cover;background:#f1f4f5;flex-shrink:0" />`
    : `<div style="width:84px;height:84px;border-radius:16px;background:#f1f4f5;flex-shrink:0;font:400 34px/84px Arial;text-align:center">&#128230;</div>`;
  return `
  <div style="width:420px;background:#ffffff;color:#1b2533;font-family:Inter,Arial,sans-serif;overflow:hidden">
    <div style="background:linear-gradient(135deg,#3d767f,#66aab7);padding:14px 18px;display:flex;align-items:center;gap:12px;color:#ffffff">
      ${logo ? `<img src="${logo}" style="width:48px;height:48px;border-radius:50%;background:#ffffff;padding:3px" />` : ""}
      <div><div style="font:800 18px/22px Inter,Arial,sans-serif">ShRiAh Group</div><div style="font:500 12.5px/17px Inter,Arial,sans-serif;opacity:.9">Product Price Compare</div></div>
    </div>
    <div style="display:flex;gap:14px;padding:16px 18px 10px;align-items:center">
      ${thumb}
      <div style="min-width:0">
        <div style="font:800 19px/24px Inter,Arial,sans-serif">${esc(d.productName)}</div>
        ${d.salePrice ? `<div style="margin-top:8px;display:inline-block;background:#e3f0ef;color:#2f6f78;border-radius:10px;padding:5px 10px;font:500 13px/18px Inter,Arial,sans-serif">Sale price <b style="font-weight:800">SAR ${money(d.salePrice)}</b></div>` : ""}
      </div>
    </div>
    <div style="margin:8px 18px;border:1px solid #e1e9ea;border-radius:16px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr))">
      ${stat("&#8595; Lowest", d.lowest, "#2e9a63", false)}${stat("Latest", d.latest, "#1b2533", true)}${stat("&#8593; Highest", d.highest, "#d23c3c", true)}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:baseline;padding:12px 18px 6px">
      <div style="font:800 15px/20px Inter,Arial,sans-serif">Companies</div>
      <div style="font:500 12px/16px Inter,Arial,sans-serif;color:#6b7884">${d.companies.length} &#183; cheapest first</div>
    </div>
    ${rows}
    <div style="margin-top:6px;padding:12px 18px 14px;border-top:1px dashed #d6e2e4;text-align:center;font:500 11.5px/18px Inter,Arial,sans-serif;color:#7c8a96">
      Shared ${esc(longDate(riyadhYmd()))} &#183; ${riyadhTimeOf()} (KSA) &#183; by ${esc(d.sharedBy)}<br><b style="color:#3d767f">shriah.shop</b>
    </div>
  </div>`;
}

export async function buildPriceCompareImage(d: PCShareData): Promise<Blob> {
  const [photo, logo] = await Promise.all([
    d.imageUrl ? loadImage(d.imageUrl) : Promise.resolve(null),
    loadImage("/icon-192.png"),
  ]);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;z-index:-1;background:#ffffff";
  host.innerHTML = html(d, photo, logo);
  document.body.appendChild(host);
  try {
    const { default: html2canvas } = await import("html2canvas");
    const canvas = await html2canvas(host.firstElementChild as HTMLElement, {
      scale: 2.5, backgroundColor: "#ffffff", useCORS: true, logging: false,
      onclone: (doc) => { doc.querySelectorAll('style, link[rel="stylesheet"]').forEach((n) => n.remove()); },
    });
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Image failed"))), "image/png"));
  } finally {
    host.remove();
  }
}

export async function sharePriceCompareImage(d: PCShareData) {
  const id = toast.loading("Preparing picture…");
  try {
    const blob = await buildPriceCompareImage(d);
    const fileName = `price-${d.productName.replace(/[^\w-]+/g, "_").slice(0, 40)}-${riyadhYmd()}.png`;
    const caption = `${d.productName} — Price Compare · ShRiAh Group`;
    const file = new File([blob], fileName, { type: "image/png" });
    toast.dismiss(id);
    const nav = navigator as any;
    const isApp = !!(window as any).Capacitor?.isNativePlatform?.();
    if (isApp) {
      const plugin = (window as any).Capacitor?.Plugins?.WaShare;
      if (plugin?.share) {
        const b64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] ?? ""); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
        try { await plugin.share({ data: b64, fileName, mime: "image/png", text: caption, phone: "" }); return; }
        catch (e) { console.warn("[PriceCompare] native WhatsApp share failed", e); }
      }
    }
    if (typeof nav.canShare === "function" && nav.canShare({ files: [file] }) && typeof nav.share === "function") {
      try { await nav.share({ files: [file], text: caption, title: caption }); return; }
      catch (err: any) { if (err?.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast.success("Picture downloaded — attach it in WhatsApp");
  } catch (e: any) {
    toast.dismiss(id);
    console.error(e);
    toast.error(e?.message ?? "Could not make the picture");
  }
}
