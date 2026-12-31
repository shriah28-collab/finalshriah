// Client-side image compression + upload to Supabase storage.
// Compresses to max 1280px JPEG (~85% quality) to keep website fast.

import { supabase } from "@/integrations/supabase/client";
import { prepareUpload } from "@/lib/compress-upload";

const BUCKET = "shop-product-images";
const MAX_DIM = 1280;
const QUALITY = 0.85;

export async function compressImage(file: File, maxDim = MAX_DIM, quality = QUALITY): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });

    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const scale = maxDim / Math.max(width, height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => b ? resolve(b) : reject(new Error("Compression failed")), "image/jpeg", quality),
    );
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadProductImage(file: File): Promise<string> {
  const compressed = await compressImage(file);
  const ext = "jpg";
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, compressed, {
    contentType: "image/jpeg",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Upload an image or PDF as-is (used by Price Compare memo attachments). */
export async function uploadAttachmentFile(original: File): Promise<string> {
  const file = original.type.startsWith("image/") ? original : await prepareUpload(original);
  const isImage = file.type.startsWith("image/");
  if (isImage) return uploadProductImage(file);
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(file.name);
  const ext = (extMatch?.[1] || "pdf").toLowerCase();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || "application/pdf",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}


/**
 * Product photo with the background removed and a white square background
 * (Cloudflare Images "segment=foreground" on shriah.shop). Returns the new public URL.
 */
export async function cleanProductImage(url: string): Promise<string> {
  const base = typeof location !== "undefined" && /(^|\.)shriah\.shop$/.test(location.hostname) ? "" : "https://shriah.shop";
  const t = `${base}/cdn-cgi/image/segment=foreground,background=white,fit=pad,width=1000,height=1000,quality=88,format=jpeg/${url}`;
  const r = await fetch(t);
  if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("image/")) throw new Error(`Clean failed (${r.status})`);
  let blob = await r.blob();
  try { blob = await straightenOnWhite(blob); } catch { /* keep the cleaned photo as it is */ }
  const path = `clean-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * On a white background: turn a tilted product upright (long side vertical, up to ±45°),
 * then crop to the product and centre it on a 1000×1000 white square.
 */
export async function straightenOnWhite(input: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(input);
  const isInk = (d: Uint8ClampedArray, i: number) => Math.min(d[i], d[i + 1], d[i + 2]) < 238;
  // 1) tilt from the product's shape (small copy)
  const sc = Math.min(1, 320 / Math.max(bmp.width, bmp.height));
  const sw = Math.max(1, Math.round(bmp.width * sc)), sh = Math.max(1, Math.round(bmp.height * sc));
  const sCan = document.createElement("canvas"); sCan.width = sw; sCan.height = sh;
  const sx = sCan.getContext("2d")!; sx.fillStyle = "#fff"; sx.fillRect(0, 0, sw, sh); sx.drawImage(bmp, 0, 0, sw, sh);
  const sd = sx.getImageData(0, 0, sw, sh).data;
  let n = 0, mx = 0, my = 0;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (isInk(sd, (y * sw + x) * 4)) { n++; mx += x; my += y; }
  if (n < 50) return input;
  mx /= n; my /= n;
  let cxx = 0, cyy = 0, cxy = 0;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (isInk(sd, (y * sw + x) * 4)) { const dx = x - mx, dy = y - my; cxx += dx * dx; cyy += dy * dy; cxy += dx * dy; }
  const tr = cxx + cyy, det = cxx * cyy - cxy * cxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  const l1 = tr / 2 + disc, l2 = tr / 2 - disc;
  let rot = 0;
  if (l2 > 0 && l1 / l2 > 1.6) {
    const a = 0.5 * Math.atan2(2 * cxy, cxx - cyy); // major-axis angle from the x-axis
    let toVertical = Math.PI / 2 - a;               // rotate so the long side stands up
    while (toVertical > Math.PI / 2) toVertical -= Math.PI;
    while (toVertical < -Math.PI / 2) toVertical += Math.PI;
    const deg = (toVertical * 180) / Math.PI;
    if (Math.abs(deg) >= 3 && Math.abs(deg) <= 45) rot = toVertical;
  }
  // 2) rotate the full image on white
  const W = bmp.width, H = bmp.height, c = Math.abs(Math.cos(rot)), s2 = Math.abs(Math.sin(rot));
  const RW = Math.ceil(W * c + H * s2), RH = Math.ceil(W * s2 + H * c);
  const r = document.createElement("canvas"); r.width = RW; r.height = RH;
  const rx = r.getContext("2d")!; rx.fillStyle = "#fff"; rx.fillRect(0, 0, RW, RH);
  rx.translate(RW / 2, RH / 2); rx.rotate(rot); rx.drawImage(bmp, -W / 2, -H / 2);
  // 3) crop to the product and centre it on a white square
  const rd = rx.getImageData(0, 0, RW, RH).data;
  let x0 = RW, y0 = RH, x1 = -1, y1 = -1;
  for (let y = 0; y < RH; y += 2) for (let x = 0; x < RW; x += 2) if (isInk(rd, (y * RW + x) * 4)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return input;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, side = 1000, inner = side * 0.86, k = inner / Math.max(bw, bh);
  autoLevels(rx, RW, RH, isInk);
  const out = document.createElement("canvas"); out.width = side; out.height = side;
  const ox = out.getContext("2d")!; ox.fillStyle = "#fff"; ox.fillRect(0, 0, side, side);
  ox.imageSmoothingQuality = "high";
  const dw = bw * k, dh = bh * k, dx = (side - dw) / 2, dy = (side - dh) / 2;
  // soft floor shadow under the product
  ox.save(); ox.filter = "blur(14px)"; ox.fillStyle = "rgba(0,0,0,0.20)";
  ox.beginPath(); ox.ellipse(side / 2, dy + dh - 4, dw * 0.42, Math.max(8, dh * 0.035), 0, 0, Math.PI * 2); ox.fill(); ox.restore();
  // white in the product layer stays see-through (multiply), so the shadow shows
  ox.globalCompositeOperation = "multiply";
  ox.drawImage(r, x0, y0, bw, bh, dx, dy, dw, dh);
  ox.globalCompositeOperation = "source-over";
  return await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.9));
}

/** Brighter, neutral colours: stretch the product's own pixels (1%–99%) per channel, gently. */
function autoLevels(ctx: CanvasRenderingContext2D, w: number, h: number, isInk: (d: Uint8ClampedArray, i: number) => boolean) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let n = 0;
  for (let i = 0; i < d.length; i += 16) if (isInk(d, i)) { hist[0][d[i]]++; hist[1][d[i + 1]]++; hist[2][d[i + 2]]++; n++; }
  if (n < 200) return;
  const pct = (hgram: Uint32Array, p: number) => { let acc = 0; const t = n * p; for (let v = 0; v < 256; v++) { acc += hgram[v]; if (acc >= t) return v; } return 255; };
  // Only brighten (never darken): lift each channel so its bright end reaches ~245 (max ×1.35).
  // Different lifts per channel also remove a yellow / blue tint from shop lights.
  const lut = hist.map((hg) => {
    const hi = pct(hg, 0.99), gain = hi > 0 && hi < 245 ? Math.min(1.35, 245 / hi) : 1, t = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) t[v] = Math.round(v * gain);
    return t;
  });
  for (let i = 0; i < d.length; i += 4) if (isInk(d, i)) { d[i] = lut[0][d[i]]; d[i + 1] = lut[1][d[i + 1]]; d[i + 2] = lut[2][d[i + 2]]; }
  ctx.putImageData(img, 0, 0);
}

async function uploadJpeg(blob: Blob, prefix: string): Promise<string> {
  const path = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Turn a stored photo by 90° (clockwise) and save it as a new file. */
export async function rotateImageUrl(url: string, clockwise = true): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error("Could not load the photo");
  const bmp = await createImageBitmap(await r.blob());
  const c = document.createElement("canvas"); c.width = bmp.height; c.height = bmp.width;
  const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.translate(c.width / 2, c.height / 2); x.rotate((clockwise ? 1 : -1) * Math.PI / 2); x.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.9));
  return uploadJpeg(blob, "rot");
}

/** Photos that can still be cleaned: our own uploads that were not cleaned yet (not Find-image copies). */
export function isUncleanedUpload(url: string | null | undefined): boolean {
  if (!url || !url.includes(`/object/public/${BUCKET}/`)) return false;
  const file = url.split("/").pop() ?? "";
  return !/^(clean|web|rot)-/.test(file);
}
