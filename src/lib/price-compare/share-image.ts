// Price Compare → "Share on WhatsApp": the product details as one picture (logo, product, Lowest/Latest/Highest, companies cheapest first).
// Drawn straight on a canvas (html2canvas dropped spaces and dots on Android phones).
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
  /** Pieces per carton — when set, every price also shows its per-piece value. */
  pcs?: number | null;
};

const money = (n: number) => n.toFixed(2);
const ORANGE = "#b5651d";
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

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}

const FONT = 'Inter, "Plus Jakarta Sans", Arial, sans-serif';
const C = { ink: "#1b2533", muted: "#6b7884", line: "#e1e9ea", green: "#2e9a63", red: "#d23c3c", teal: "#2f6f78", chip: "#e3f0ef" };

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function fit(ctx: CanvasRenderingContext2D, t: string, w: number) {
  if (ctx.measureText(t).width <= w) return t;
  let s = t;
  while (s.length > 1 && ctx.measureText(s + "…").width > w) s = s.slice(0, -1);
  return s.trimEnd() + "…";
}
function wrap(ctx: CanvasRenderingContext2D, t: string, w: number, max: number) {
  const words = t.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const wd of words) {
    const next = cur ? cur + " " + wd : wd;
    if (ctx.measureText(next).width <= w || !cur) cur = next; else { out.push(cur); cur = wd; }
  }
  if (cur) out.push(cur);
  if (out.length > max) { const keep = out.slice(0, max); keep[max - 1] = fit(ctx, out.slice(max - 1).join(" "), w); return keep; }
  return out.map((l) => fit(ctx, l, w));
}

export async function buildPriceCompareImage(d: PCShareData): Promise<Blob> {
  try { await (document as any).fonts?.ready; } catch { /* ignore */ }
  const [photoUrl, logoUrl] = await Promise.all([d.imageUrl ? loadImage(d.imageUrl) : Promise.resolve(null), loadImage("/icon-192.png")]);
  const [photo, logo] = await Promise.all([photoUrl ? loadImg(photoUrl) : null, logoUrl ? loadImg(logoUrl) : null]);

  const W = 420, P = 18, IW = W - P * 2, S = 2.5;
  const m = document.createElement("canvas").getContext("2d")!;
  m.font = `800 19px ${FONT}`;
  const nameLines = wrap(m, d.productName, IW - 84 - 14, 3);
  const textBlock = nameLines.length * 24 + (d.salePrice ? 40 : 0);
  const prodH = Math.max(84, textBlock);
  const priceW = (n: number) => {
    m.font = `800 17px ${FONT}`; const a = m.measureText(money(n)).width;
    m.font = `700 10px ${FONT}`; return a + m.measureText("SAR ").width;
  };
  const rows = d.companies.map((c, i) => {
    const pw = Math.max(priceW(c.price), i === 0 ? 76 : 0);
    const hasFull = !!c.full && c.full !== c.name;
    return { c, tw: IW - 12 - 28 - 10 - pw - 22, hasFull, h: 20 + 18 + (hasFull ? 16 : 0) + 18 };
  });
  const top = 96, statY = top + prodH + 16, statH = 78, compY = statY + statH + 20;
  let y = compY + 26;
  for (const r of rows) y += r.h + 8;
  const H = y + 64;

  const cv = document.createElement("canvas");
  cv.width = Math.round(W * S); cv.height = Math.round(H * S);
  const ctx = cv.getContext("2d")!;
  ctx.scale(S, S);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);

  // Header band
  const g = ctx.createLinearGradient(0, 0, W, 80); g.addColorStop(0, "#3d767f"); g.addColorStop(1, "#66aab7");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 80);
  ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(P + 24, 40, 24, 0, Math.PI * 2); ctx.fill();
  if (logo) { ctx.save(); ctx.beginPath(); ctx.arc(P + 24, 40, 21, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(logo, P + 3, 19, 42, 42); ctx.restore(); }
  ctx.fillStyle = "#ffffff"; ctx.font = `800 18px ${FONT}`; ctx.fillText("ShRiAh Group", P + 60, 37);
  ctx.globalAlpha = 0.92; ctx.font = `500 12.5px ${FONT}`; ctx.fillText("Product Price Compare", P + 60, 56); ctx.globalAlpha = 1;

  // Product
  rr(ctx, P, top, 84, 84, 16); ctx.fillStyle = "#f1f4f5"; ctx.fill();
  if (photo) {
    ctx.save(); rr(ctx, P, top, 84, 84, 16); ctx.clip();
    const sc = Math.max(84 / photo.width, 84 / photo.height);
    const pw = photo.width * sc, ph = photo.height * sc;
    ctx.drawImage(photo, P + (84 - pw) / 2, top + (84 - ph) / 2, pw, ph); ctx.restore();
  } else {
    ctx.font = `34px ${FONT}`; ctx.textAlign = "center"; ctx.fillText("📦", P + 42, top + 54); ctx.textAlign = "left";
  }
  const tx = P + 84 + 14;
  let ty = top + (prodH - textBlock) / 2;
  ctx.fillStyle = C.ink; ctx.font = `800 19px ${FONT}`;
  for (const l of nameLines) { ty += 24; ctx.fillText(l, tx, ty - 5); }
  if (d.salePrice) {
    const a = "Sale price ", b = `SAR ${money(d.salePrice)}${d.pcs ? ` · PC ${money(d.salePrice / d.pcs)}` : ""}`;
    ctx.font = `500 13px ${FONT}`; const aw = ctx.measureText(a).width;
    ctx.font = `800 13px ${FONT}`; const bw = ctx.measureText(b).width;
    rr(ctx, tx, ty + 8, aw + bw + 20, 28, 10); ctx.fillStyle = C.chip; ctx.fill();
    ctx.fillStyle = C.teal; ctx.font = `500 13px ${FONT}`; ctx.fillText(a, tx + 10, ty + 27);
    ctx.font = `800 13px ${FONT}`; ctx.fillText(b, tx + 10 + aw, ty + 27);
  }

  // Lowest / Latest / Highest
  ctx.lineWidth = 1; ctx.strokeStyle = C.line;
  rr(ctx, P, statY, IW, statH, 16); ctx.stroke();
  const cw = IW / 3;
  const stats: [string, { price: number; sub: string }, string][] = [["↓ Lowest", d.lowest, C.green], ["Latest", d.latest, C.ink], ["↑ Highest", d.highest, C.red]];
  stats.forEach(([label, v, col], i) => {
    const x = P + cw * i + 12;
    if (i) { ctx.beginPath(); ctx.moveTo(P + cw * i, statY); ctx.lineTo(P + cw * i, statY + statH); ctx.stroke(); }
    ctx.fillStyle = C.muted; ctx.font = `600 12px ${FONT}`; ctx.fillText(label, x, statY + 21);
    ctx.fillStyle = col; ctx.font = `800 20px ${FONT}`; ctx.fillText(v.price ? money(v.price) : "—", x, statY + 46);
    if (d.pcs && v.price) {
      const w = ctx.measureText(money(v.price)).width;
      ctx.fillStyle = ORANGE; ctx.font = `800 10.5px ${FONT}`; ctx.fillText(fit(ctx, `PC ${money(v.price / d.pcs)}`, cw - 24 - w), x + w + 5, statY + 46);
    }
    ctx.fillStyle = C.muted; ctx.font = `500 11.5px ${FONT}`; ctx.fillText(fit(ctx, v.sub || "—", cw - 20), x, statY + 66);
  });

  // Companies
  ctx.fillStyle = C.ink; ctx.font = `800 15px ${FONT}`; ctx.fillText("Companies", P, compY + 14);
  ctx.fillStyle = C.muted; ctx.font = `500 12px ${FONT}`; ctx.textAlign = "right";
  ctx.fillText(`${d.companies.length} · cheapest first`, P + IW, compY + 14); ctx.textAlign = "left";
  y = compY + 26;
  rows.forEach((r, i) => {
    const best = i === 0;
    rr(ctx, P, y, IW, r.h, 14); ctx.fillStyle = best ? "#f3fbf6" : "#ffffff"; ctx.fill();
    ctx.strokeStyle = best ? "#9fd6b9" : C.line; ctx.stroke();
    rr(ctx, P + 12, y + r.h / 2 - 14, 28, 28, 9); ctx.fillStyle = best ? "#e6f4ec" : "#f1f4f5"; ctx.fill();
    ctx.fillStyle = best ? C.green : C.muted; ctx.font = `800 14px ${FONT}`; ctx.textAlign = "center";
    ctx.fillText(String(i + 1), P + 26, y + r.h / 2 + 5); ctx.textAlign = "left";
    const x = P + 50;
    let ly = y + 24;
    ctx.fillStyle = C.ink; ctx.font = `700 14px ${FONT}`; ctx.fillText(fit(ctx, r.c.name, r.tw), x, ly);
    ctx.fillStyle = C.muted; ctx.font = `500 11.5px ${FONT}`;
    if (r.hasFull) { ly += 16; ctx.fillText(fit(ctx, r.c.full!, r.tw), x, ly); }
    ly += 18; ctx.fillText(fit(ctx, `Invoice date: ${longDate(r.c.date)}`, r.tw), x, ly);
    const right = P + IW - 12;
    const py = best ? y + r.h / 2 - 3 : y + r.h / 2 + 6;
    ctx.textAlign = "right"; ctx.fillStyle = C.ink; ctx.font = `800 17px ${FONT}`; ctx.fillText(money(r.c.price), right, py);
    const nw = ctx.measureText(money(r.c.price)).width;
    ctx.fillStyle = C.muted; ctx.font = `700 10px ${FONT}`; ctx.fillText("SAR ", right - nw, py); ctx.textAlign = "left";
    let bw = 0;
    if (best) {
      ctx.font = `700 11px ${FONT}`; bw = ctx.measureText("Best price").width + 16;
      rr(ctx, right - bw, py + 6, bw, 20, 10); ctx.fillStyle = "#dcf2e6"; ctx.fill();
      ctx.fillStyle = C.green; ctx.fillText("Best price", right - bw + 8, py + 20);
    }
    if (d.pcs) {
      ctx.textAlign = "right"; ctx.fillStyle = ORANGE; ctx.font = `800 11px ${FONT}`;
      ctx.fillText(`PC ${money(r.c.price / d.pcs)}`, best ? right - bw - 6 : right, best ? py + 20 : py + 16); ctx.textAlign = "left";
    }
    y += r.h + 8;
  });

  // Footer
  ctx.setLineDash([4, 3]); ctx.strokeStyle = "#d6e2e4";
  ctx.beginPath(); ctx.moveTo(0, y + 6); ctx.lineTo(W, y + 6); ctx.stroke(); ctx.setLineDash([]);
  ctx.textAlign = "center"; ctx.fillStyle = "#7c8a96"; ctx.font = `500 11.5px ${FONT}`;
  ctx.fillText(fit(ctx, `Shared ${longDate(riyadhYmd())} · ${riyadhTimeOf()} (KSA) · by ${d.sharedBy}`, IW), W / 2, y + 30);
  ctx.fillStyle = "#3d767f"; ctx.font = `700 12px ${FONT}`; ctx.fillText("shriah.shop", W / 2, y + 48); ctx.textAlign = "left";

  return await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("Image failed"))), "image/png"));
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
