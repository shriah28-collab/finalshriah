// @ts-nocheck
// Invoice photo → ZATCA QR (read on the phone, free).
import * as ZXing from "@zxing/library";

export async function fileToCanvas(f, max) {
  const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }).catch(() => null);
  let img = bmp;
  if (!img) img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = URL.createObjectURL(f); });
  const w = img.width, h = img.height, s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c;
}
function gray(c){const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,g=new Uint8ClampedArray(c.width*c.height);
  for(let i=0,j=0;j<g.length;i+=4,j++)g[j]=(d[i]*77+d[i+1]*150+d[i+2]*29)>>8;return g}
function crop(c,x,y,w,h,z){const o=document.createElement('canvas');o.width=Math.round(w*z);o.height=Math.round(h*z);const k=o.getContext('2d');k.imageSmoothingQuality='high';k.drawImage(c,x,y,w,h,0,0,o.width,o.height);return o}
function scaled(c, max) { const s = Math.min(1, max / Math.max(c.width, c.height)); return s === 1 ? c : crop(c, 0, 0, c.width, c.height, s); }
export async function findQR(cands){
  // 1) phone's own detector (fast, Android Chrome / WebView)
  if ('BarcodeDetector' in window) { try { const bd = new BarcodeDetector({ formats: ['qr_code'] });
    for (const c of cands) { const r = await bd.detect(c); if (r[0]?.rawValue) return r[0].rawValue; } } catch (e) {} }
  // 2) zxing: whole photo, then overlapping zoomed pieces (a QR is often small in a full-invoice photo)
  const hints = new Map(); hints.set(ZXing.DecodeHintType.TRY_HARDER, true); hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.QR_CODE]);
  const reader = new ZXing.QRCodeReader();
  const tryC = (c) => { try { const src = new ZXing.RGBLuminanceSource(gray(c), c.width, c.height);
    for (const B of [ZXing.HybridBinarizer, ZXing.GlobalHistogramBinarizer]) { try { return reader.decode(new ZXing.BinaryBitmap(new B(src)), hints).getText(); } catch (e) {} } } catch (e) {} return null; };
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
    for (const p of pieces) { const r = tryC(p); if (r) return r; await new Promise((r) => setTimeout(r, 0)); }
  }
  return null;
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

