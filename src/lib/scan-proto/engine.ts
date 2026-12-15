// @ts-nocheck
// Invoice photo → ZATCA QR (read on the phone, free).
import * as ZXing from "@zxing/library";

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
export async function findQR(cands){
  const t0 = performance.now(), log = [];
  log.push(`img ${cands.map((c) => `${c.width}x${c.height}`).join(",")}`);
  const done = (r, how) => { log.push(`${how} ${Math.round(performance.now() - t0)}ms`); qrInfo.note = log.join(" | "); return r; };
  // 1) phone's own detector (fast, Android Chrome / WebView)
  if ('BarcodeDetector' in window) { try { const bd = new BarcodeDetector({ formats: ['qr_code'] });
    for (const c of cands) { const r = await bd.detect(c); log.push(`bd ${r.length}`); if (r[0]?.rawValue) return done(r[0].rawValue, "found by bd"); } } catch (e) { log.push(`bd err ${String(e?.message ?? e).slice(0, 60)}`); } }
  else log.push("no bd");
  // 2) zxing: whole photo, then overlapping zoomed pieces (a QR is often small in a full-invoice photo)
  const hints = new Map(); hints.set(ZXing.DecodeHintType.TRY_HARDER, true); hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.QR_CODE]);
  const reader = new ZXing.QRCodeReader();
  const tryC = (c) => { try { const src = new ZXing.RGBLuminanceSource(gray(c), c.width, c.height);
    for (const B of [ZXing.HybridBinarizer, ZXing.GlobalHistogramBinarizer]) { try { return reader.decode(new ZXing.BinaryBitmap(new B(src)), hints).getText(); } catch (e) {} } } catch (e) {} return null; };
  for (const c of cands) { const r = tryC(scaled(c, 1600)); if (r) return done(r, "found by zxing whole"); }
  const zxTiles = async () => {
  for (const c of cands) {
    const pieces = [scaled(c, 1600)];
    const W = c.width, H = c.height, t = Math.min(W, H) / 2;           // tile = half the short side
    for (const f of [1, 0.66, 0.4]) {                                    // three tile sizes
      const tw = t * f * 2 > W ? W : t * f * 2, th = t * f * 2 > H ? H : t * f * 2;
      const nx = Math.max(1, Math.ceil((W - tw) / (tw / 2)) + 1), ny = Math.max(1, Math.ceil((H - th) / (th / 2)) + 1);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = Math.min(W - tw, i * tw / 2), y = Math.min(H - th, j * th / 2);
        pieces.push(crop(c, x, y, tw, th, Math.min(2, 1100 / Math.max(tw, th))));
      }
    }
    let n = 0;
    for (const p of pieces) { n++; const r = tryC(p); if (r) return done(r, `found by zxing tile ${n}/${pieces.length}`); await new Promise((r) => setTimeout(r, 0)); }
    log.push(`zxing ${pieces.length} pieces`);
  }
    return done(null, "not found");
  };
  // 3) stronger reader (zxing-cpp, with "denoise" for faint dot-matrix print) — loaded only now
  try {
    const t1 = performance.now();
    const { readBarcodes, prepareZXingModule } = await import("zxing-wasm/reader");
    const wasmUrl = (await import("zxing-wasm/reader/zxing_reader.wasm?url")).default;
    prepareZXingModule({ overrides: { locateFile: (path, prefix) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) } });
    log.push(`wasm load ${Math.round(performance.now() - t1)}ms`);
    const base = { formats: ["QRCode"], tryHarder: true, tryDenoise: true, maxNumberOfSymbols: 4 };
    const readD = async (c, binarizer = "LocalAverage", extra = {}) =>
      readBarcodes(c.getContext("2d").getImageData(0, 0, c.width, c.height), { ...base, binarizer, ...extra });
    const tEnd = performance.now() + 15000;                               // never spend more than ~15 s here
    for (const c of cands) {
      // a) whole photo: decode, or at least find WHERE the QR is
      const sm = scaled(c, 2000), k = c.width / sm.width;
      let boxes = [];
      for (const bz of ["LocalAverage", "GlobalHistogram"]) {
        const r = await readD(sm, bz, { returnErrors: true, tryDownscale: true, tryRotate: true });
        const ok = r.find((x) => x.isValid && x.text); if (ok) return done(ok.text, "found by wasm whole");
        boxes.push(...r.filter((x) => x.position).map((x) => x.position));
        if (boxes.length) break;
      }
      log.push(`wasm boxes ${boxes.length}`);
      // b) around each QR found: many slightly different crops (faint dot-matrix QR decodes only in some)
      let n = 0;
      for (const pos of boxes.slice(0, 2)) {
        const xs = [pos.topLeft.x, pos.topRight.x, pos.bottomLeft.x, pos.bottomRight.x].map((v) => v * k);
        const ys = [pos.topLeft.y, pos.topRight.y, pos.bottomLeft.y, pos.bottomRight.y].map((v) => v * k);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), sz = Math.max(x1 - x0, y1 - y0);
        if (sz < 40) continue;
        for (const blur of [0, 0.8]) for (const pad of [0.1, 0.2, 0.35]) for (const sc of [1, 0.5, 0.7, 1.4, 2]) for (const dx of [0, -0.05, 0.05]) for (const dy of [0, -0.05, 0.05]) {
          if (performance.now() > tEnd) { log.push(`wasm time up after ${n}`); return await zxTiles(); }
          const X0 = Math.max(0, x0 - pad * sz + dx * sz), Y0 = Math.max(0, y0 - pad * sz + dy * sz);
          const X1 = Math.min(c.width, x1 + pad * sz + dx * sz), Y1 = Math.min(c.height, y1 + pad * sz + dy * sz);
          const z = Math.min(sc, 1400 / Math.max(X1 - X0, Y1 - Y0));
          const o = document.createElement("canvas"); o.width = Math.round((X1 - X0) * z); o.height = Math.round((Y1 - Y0) * z);
          const g = o.getContext("2d"); g.imageSmoothingQuality = "high";
          if (blur) g.filter = `blur(${blur * Math.max(1, z)}px)`;
          g.drawImage(c, X0, Y0, X1 - X0, Y1 - Y0, 0, 0, o.width, o.height);
          n++;
          const r = await readD(o);
          const ok = r.find((x) => x.isValid && x.text); if (ok) return done(ok.text, `found by wasm crop ${n}`);
        }
      }
      log.push(`wasm crops ${n}`);
    }
  } catch (e) { log.push(`wasm err ${String(e?.message ?? e).slice(0, 60)}`); }
  return await zxTiles();                                                   // last try: old reader on zoomed tiles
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

