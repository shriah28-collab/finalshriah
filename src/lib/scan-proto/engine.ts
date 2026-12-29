// @ts-nocheck
// Invoice photo → ZATCA QR (read on the phone, free).

const isHeic = (f) => /image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name || "");
/** Phone cameras often save HEIC, which the app's browser view cannot open: turn it into a JPEG first. */
export async function toJpegIfHeic(f) {
  if (!isHeic(f)) return f;
  const { heicTo } = await import("heic-to");
  const blob = await heicTo({ blob: f, type: "image/jpeg", quality: 0.9 });
  return new File([blob], (f.name || "invoice").replace(/\.hei[cf]$/i, "") + ".jpg", { type: "image/jpeg" });
}
async function decode(f) {
  const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }).catch(() => null);
  if (bmp) return bmp;
  return await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = URL.createObjectURL(f); });
}
export async function fileToCanvas(f, max) {
  let img;
  try { img = await decode(f); }
  catch (e) { if (isHeic(f)) throw e; img = await decode(await toJpegIfHeic(new File([f], "x.heic", { type: "image/heic" }))); } // unknown type that is really HEIC
  const w = img.width, h = img.height, s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c;
}

function gray(c){const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,g=new Uint8ClampedArray(c.width*c.height);
  for(let i=0,j=0;j<g.length;i+=4,j++)g[j]=(d[i]*77+d[i+1]*150+d[i+2]*29)>>8;return g}
function crop(c,x,y,w,h,z){const o=document.createElement('canvas');o.width=Math.round(w*z);o.height=Math.round(h*z);const k=o.getContext('2d');k.imageSmoothingQuality='high';k.drawImage(c,x,y,w,h,0,0,o.width,o.height);return o}
function scaled(c, max) { const s = Math.min(1, max / Math.max(c.width, c.height)); return s === 1 ? c : crop(c, 0, 0, c.width, c.height, s); }
/** What the last QR search did (sent to the server log to find phone problems). */
export const qrInfo = { note: "" };

/** zxing-cpp (WASM) reader, loaded once and only when needed. */
let wasmReader = null;
export async function getWasmReader() {
  if (wasmReader) return wasmReader;
  const { readBarcodes, prepareZXingModule } = await import("zxing-wasm/reader");
  const wasmUrl = (await import("zxing-wasm/reader/zxing_reader.wasm?url")).default;
  prepareZXingModule({ overrides: { locateFile: (path, prefix) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) } });
  wasmReader = readBarcodes;
  return wasmReader;
}

// Crop variants around a found QR, most useful first (faint dot-matrix QR decodes only in some of them).
const VARIANTS = [];
for (const blur of [0, 0.8]) for (const pad of [0.1, 0.2, 0.35]) for (const sc of [1, 0.5, 0.7, 1.4]) for (const dx of [0, -0.05, 0.05]) for (const dy of [0, -0.05, 0.05]) VARIANTS.push({ blur, pad, sc, dx, dy });

/**
 * Finds a QR code in the photo(s). `stop.v = true` ends the search at the next step
 * (used when the scan already has its answer). Hard limits: time budget and number of tries.
 */
export async function findQR(cands, stop = { v: false }, budgetMs = 12000, maxTries = 150){
  const t0 = performance.now(), tEnd = t0 + budgetMs, log = [];
  let tries = 0;
  log.push(`img ${cands.map((c) => `${c.width}x${c.height}`).join(",")}`);
  const done = (r, how) => { log.push(`${how} ${Math.round(performance.now() - t0)}ms tries ${tries}`); qrInfo.note = log.join(" | "); return r; };
  const over = () => stop.v || performance.now() > tEnd || tries >= maxTries;
  const why = () => (stop.v ? "stopped" : performance.now() > tEnd ? "time up" : "tries up");
  // 1) phone's own detector (fast, Android Chrome / WebView)
  if ('BarcodeDetector' in window) { try { const bd = new BarcodeDetector({ formats: ['qr_code'] });
    for (const c of cands) { tries++; const r = await bd.detect(c); log.push(`bd ${r.length}`); if (r[0]?.rawValue) return done(r[0].rawValue, "found by bd"); } } catch (e) { log.push(`bd err ${String(e?.message ?? e).slice(0, 60)}`); } }
  else log.push("no bd");
  // 2) zxing (JS) on the whole photo — enough for clean QRs
  const ZXing = await import("@zxing/library"); // large: downloaded only when a QR is read
  const hints = new Map(); hints.set(ZXing.DecodeHintType.TRY_HARDER, true); hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.QR_CODE]);
  const reader = new ZXing.QRCodeReader();
  const tryC = (c) => { tries++; try { const src = new ZXing.RGBLuminanceSource(gray(c), c.width, c.height);
    for (const B of [ZXing.HybridBinarizer, ZXing.GlobalHistogramBinarizer]) { try { return reader.decode(new ZXing.BinaryBitmap(new B(src)), hints).getText(); } catch (e) {} } } catch (e) {} return null; };
  for (const c of cands) { const r = tryC(scaled(c, 1600)); if (r) return done(r, "found by zxing whole"); }
  if (stop.v) return done(null, "stopped");
  // 3) stronger reader (zxing-cpp, "denoise" for faint dot-matrix print)
  let wasmFound = false;
  try {
    const t1 = performance.now();
    const readBarcodes = await getWasmReader();
    log.push(`wasm load ${Math.round(performance.now() - t1)}ms`);
    const base = { formats: ["QRCode"], tryHarder: true, tryDenoise: true, maxNumberOfSymbols: 4 };
    const readD = async (c, binarizer = "LocalAverage", extra = {}) => { tries++;
      return readBarcodes(c.getContext("2d").getImageData(0, 0, c.width, c.height), { ...base, binarizer, ...extra }); };
    for (const c of cands) {
      if (over()) return done(null, why());
      // a) whole photo: decode, or at least find WHERE the QR is
      const sm = scaled(c, 2000), k = c.width / sm.width;
      const boxes = [];
      for (const bz of ["LocalAverage", "GlobalHistogram"]) {
        const r = await readD(sm, bz, { returnErrors: true, tryDownscale: true, tryRotate: true });
        const ok = r.find((x) => x.isValid && x.text); if (ok) return done(ok.text, "found by wasm whole");
        boxes.push(...r.filter((x) => x.position).map((x) => x.position));
        if (boxes.length || over()) break;
      }
      log.push(`wasm boxes ${boxes.length}`);
      const rects = boxes.slice(0, 2).map((pos) => {
        const xs = [pos.topLeft.x, pos.topRight.x, pos.bottomLeft.x, pos.bottomRight.x].map((v) => v * k);
        const ys = [pos.topLeft.y, pos.topRight.y, pos.bottomLeft.y, pos.bottomRight.y].map((v) => v * k);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        return { x0, x1, y0, y1, sz: Math.max(x1 - x0, y1 - y0) };
      }).filter((r) => r.sz >= 40);
      if (rects.length) wasmFound = true;
      // b) each crop variant on every found QR position, best variants first
      for (const v of VARIANTS) for (const q of rects) {
        if (over()) return done(null, why());
        const X0 = Math.max(0, q.x0 - v.pad * q.sz + v.dx * q.sz), Y0 = Math.max(0, q.y0 - v.pad * q.sz + v.dy * q.sz);
        const X1 = Math.min(c.width, q.x1 + v.pad * q.sz + v.dx * q.sz), Y1 = Math.min(c.height, q.y1 + v.pad * q.sz + v.dy * q.sz);
        const z = Math.min(v.sc, 1400 / Math.max(X1 - X0, Y1 - Y0));
        const o = document.createElement("canvas"); o.width = Math.round((X1 - X0) * z); o.height = Math.round((Y1 - Y0) * z);
        const g = o.getContext("2d"); g.imageSmoothingQuality = "high";
        if (v.blur) g.filter = `blur(${v.blur * Math.max(1, z)}px)`;
        g.drawImage(c, X0, Y0, X1 - X0, Y1 - Y0, 0, 0, o.width, o.height);
        const r = await readD(o);
        const ok = r.find((x) => x.isValid && x.text); if (ok) return done(ok.text, "found by wasm crop");
      }
    }
  } catch (e) { log.push(`wasm err ${String(e?.message ?? e).slice(0, 60)}`); }
  // 4) last try, only if the strong reader could not even find a QR: JS reader on zoomed tiles
  if (!wasmFound) for (const c of cands) {
    const W = c.width, H = c.height, t = Math.min(W, H) / 2;
    for (const f of [0.66, 0.4]) {
      const tw = Math.min(W, t * f * 2), th = Math.min(H, t * f * 2);
      const nx = Math.max(1, Math.ceil((W - tw) / (tw / 2)) + 1), ny = Math.max(1, Math.ceil((H - th) / (th / 2)) + 1);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if (over()) return done(null, why());
        const r = tryC(crop(c, Math.min(W - tw, i * tw / 2), Math.min(H - th, j * th / 2), tw, th, Math.min(2, 1100 / Math.max(tw, th))));
        if (r) return done(r, "found by zxing tile");
        await new Promise((ok) => setTimeout(ok, 0));
      }
    }
  }
  return done(null, "not found");
}
export function parseZatca(txt){
  let b;try{b=Uint8Array.from(atob(txt.trim()),c=>c.charCodeAt(0))}catch(e){return{raw:txt,bad:true}}
  const out={raw:txt},dec=new TextDecoder();let i=0;
  while(i+2<=b.length){const t=b[i],l=b[i+1];if(i+2+l>b.length)break;if(t>=1&&t<=5)out[t]=dec.decode(b.slice(i+2,i+2+l));i+=2+l}
  if(!out[1]&&!out[2])out.bad=true;return out;
}
export function ksa(s){if(!s)return'';const d=new Date(s);if(isNaN(d))return s;
  const z=/Z|[+-]\d\d:?\d\d$/.test(s)?new Date(d.getTime()+3*3600e3):d,p=n=>String(n).padStart(2,'0');
  const u=/Z|[+-]\d\d:?\d\d$/.test(s);const g=u?[z.getUTCFullYear(),z.getUTCMonth()+1,z.getUTCDate(),z.getUTCHours(),z.getUTCMinutes()]:[d.getFullYear(),d.getMonth()+1,d.getDate(),d.getHours(),d.getMinutes()];
  return`${p(g[2])}/${p(g[1])}/${g[0]} ${p(g[3])}:${p(g[4])}`}

