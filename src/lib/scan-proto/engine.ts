// @ts-nocheck
// Invoice scanner TEST engine (prototype): paper corners, flat scan, filters, ZATCA QR.
import * as ZXing from "@zxing/library";

export async function fileToCanvas(f, max) {
  const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }).catch(() => null);
  let img = bmp;
  if (!img) img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = URL.createObjectURL(f); });
  const w = img.width, h = img.height, s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c;
}
export const inset = (c) => { const x = c.width * .06, y = c.height * .06; return [[x, y], [c.width - x, y], [c.width - x, c.height - y], [x, c.height - y]]; };
export const fullPts = (c) => [[0, 0], [c.width, 0], [c.width, c.height], [0, c.height]];
/* ---------- auto edge guess: brightest low-colour blob ---------- */
export function autoDetect(c){
  const S=320,s=Math.min(1,S/Math.max(c.width,c.height)),w=Math.round(c.width*s),h=Math.round(c.height*s);
  const t=document.createElement('canvas');t.width=w;t.height=h;const x=t.getContext('2d');x.drawImage(c,0,0,w,h);
  const d=x.getImageData(0,0,w,h).data,m=new Uint8Array(w*h);
  let sum=0;for(let i=0;i<w*h;i++){const r=d[i*4],g=d[i*4+1],b=d[i*4+2];sum+=(r+g+b)/3}
  const thr=Math.max(120,sum/(w*h)+10);
  for(let i=0;i<w*h;i++){const r=d[i*4],g=d[i*4+1],b=d[i*4+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b);m[i]=(r+g+b)/3>thr&&(mx-mn)<70?1:0}
  // largest 4-connected blob
  const lab=new Int32Array(w*h).fill(-1);let best=-1,bestN=0,q=new Int32Array(w*h);
  for(let i=0;i<w*h;i++){if(!m[i]||lab[i]>=0)continue;let n=0,qs=0,qe=0;q[qe++]=i;lab[i]=i;
    while(qs<qe){const p=q[qs++];n++;const px=p%w,py=(p/w)|0;
      for(const nb of[px>0?p-1:-1,px<w-1?p+1:-1,py>0?p-w:-1,py<h-1?p+w:-1])if(nb>=0&&m[nb]&&lab[nb]<0){lab[nb]=i;q[qe++]=nb}}
    if(n>bestN){bestN=n;best=i}}
  if(bestN<w*h*.12)return null;
  let tl,tr,br,bl,a=1e9,b=-1e9,cc=-1e9,dd=1e9;
  for(let i=0;i<w*h;i++){if(lab[i]!==best)continue;const px=i%w,py=(i/w)|0;
    if(px+py<a){a=px+py;tl=[px,py]}if(px+py>b){b=px+py;br=[px,py]}if(px-py>cc){cc=px-py;tr=[px,py]}if(px-py<dd){dd=px-py;bl=[px,py]}}
  return[tl,tr,br,bl].map(([px,py])=>[px/s,py/s]);
}

/* ---------- perspective warp ---------- */
export function homography(src,dst){ // maps dst -> src
  const A=[],B=[];for(let i=0;i<4;i++){const[x,y]=dst[i],[u,v]=src[i];
    A.push([x,y,1,0,0,0,-u*x,-u*y]);B.push(u);A.push([0,0,0,x,y,1,-v*x,-v*y]);B.push(v)}
  for(let c=0;c<8;c++){let p=c;for(let r=c+1;r<8;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;
    [A[c],A[p]]=[A[p],A[c]];[B[c],B[p]]=[B[p],B[c]];
    for(let r=0;r<8;r++){if(r===c)continue;const f=A[r][c]/A[c][c];for(let k=c;k<8;k++)A[r][k]-=f*A[c][k];B[r]-=f*B[c]}}
  return B.map((b,i)=>b/A[i][i]).concat(1);
}
export function warp(photo,pts){
  const[tl,tr,br,bl]=pts,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  let W=Math.max(dist(tl,tr),dist(bl,br)),H=Math.max(dist(tl,bl),dist(tr,br));
  const s=Math.min(1.4,2200/Math.max(W,H));W=Math.round(W*s);H=Math.round(H*s);
  const Hm=homography(pts,[[0,0],[W,0],[W,H],[0,H]]);
  const sd=photo.getContext('2d').getImageData(0,0,photo.width,photo.height).data,SW=photo.width,SH=photo.height;
  const o=document.createElement('canvas');o.width=W;o.height=H;const ox=o.getContext('2d'),od=ox.createImageData(W,H),D=od.data;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const z=Hm[6]*x+Hm[7]*y+1,u=(Hm[0]*x+Hm[1]*y+Hm[2])/z,v=(Hm[3]*x+Hm[4]*y+Hm[5])/z;
    const x0=Math.max(0,Math.min(SW-2,u|0)),y0=Math.max(0,Math.min(SH-2,v|0)),fx=u-x0,fy=v-y0,i=(y0*SW+x0)*4,j=(y*W+x)*4;
    for(let c=0;c<3;c++){const a=sd[i+c]+(sd[i+4+c]-sd[i+c])*fx,b=sd[i+SW*4+c]+(sd[i+SW*4+4+c]-sd[i+SW*4+c])*fx;D[j+c]=a+(b-a)*fy}
    D[j+3]=255}
  ox.putImageData(od,0,0);return o;
}

/* ---------- filters ---------- */
export function applyFilter(src,f){
  const W=src.width,H=src.height,o=document.createElement('canvas');o.width=W;o.height=H;const x=o.getContext('2d');x.drawImage(src,0,0);
  if(f==='orig')return o;
  const bgc=document.createElement('canvas'),bw=Math.max(8,W>>4),bh=Math.max(8,H>>4);bgc.width=bw;bgc.height=bh;
  const bx=bgc.getContext('2d');bx.filter='blur(3px)';bx.drawImage(src,0,0,bw,bh);
  const big=document.createElement('canvas');big.width=W;big.height=H;const gx=big.getContext('2d');gx.imageSmoothingQuality='high';gx.drawImage(bgc,0,0,W,H);
  const d=x.getImageData(0,0,W,H),bg=gx.getImageData(0,0,W,H).data,p=d.data;
  for(let i=0;i<p.length;i+=4){
    if(f==='bw'){const l=(p[i]*.3+p[i+1]*.59+p[i+2]*.11)/((bg[i]*.3+bg[i+1]*.59+bg[i+2]*.11)+1)*255;const v=l>200?255:l<120?0:(l-120)*3.2;p[i]=p[i+1]=p[i+2]=v}
    else for(let c=0;c<3;c++){let v=p[i+c]/(bg[i+c]+1)*250;v=(v-40)*1.25;p[i+c]=v<0?0:v>255?255:v}}
  x.putImageData(d,0,0);return o;
}
export function rotate(c,r){if(!r)return c;const o=document.createElement('canvas'),q=r%180;o.width=q?c.height:c.width;o.height=q?c.width:c.height;
  const x=o.getContext('2d');x.translate(o.width/2,o.height/2);x.rotate(r*Math.PI/180);x.drawImage(c,-c.width/2,-c.height/2);return o}

function gray(c){const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,g=new Uint8ClampedArray(c.width*c.height);
  for(let i=0,j=0;j<g.length;i+=4,j++)g[j]=(d[i]*77+d[i+1]*150+d[i+2]*29)>>8;return g}
function crop(c,x,y,w,h,z){const o=document.createElement('canvas');o.width=Math.round(w*z);o.height=Math.round(h*z);const k=o.getContext('2d');k.imageSmoothingQuality='high';k.drawImage(c,x,y,w,h,0,0,o.width,o.height);return o}
export async function findQR(cands){
  // 1) phone's own detector (fast, Android Chrome)
  if('BarcodeDetector'in window){try{const bd=new BarcodeDetector({formats:['qr_code']});
    for(const c of cands){const r=await bd.detect(c);if(r[0]?.rawValue)return r[0].rawValue}}catch(e){}}
  // 2) zxing on whole images, then on zoomed pieces
    const hints=new Map();hints.set(ZXing.DecodeHintType.TRY_HARDER,true);hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS,[ZXing.BarcodeFormat.QR_CODE]);
  const reader=new ZXing.QRCodeReader();
  const tryC=c=>{try{const src=new ZXing.RGBLuminanceSource(gray(c),c.width,c.height);
    for(const B of[ZXing.HybridBinarizer,ZXing.GlobalHistogramBinarizer]){try{return reader.decode(new ZXing.BinaryBitmap(new B(src)),hints).getText()}catch(e){}}}catch(e){}return null};
  const pieces=[];
  for(const c of cands){pieces.push(c);const W=c.width,H=c.height,z=Math.min(2,1600/Math.max(W/2,H/2));
    for(const[x,y]of[[0,0],[W/2,0],[0,H/2],[W/2,H/2]])pieces.push(crop(c,x,y,W/2,H/2,z));
    for(const[x,y]of[[W/4,0],[W/4,H/2],[0,H/4],[W/2,H/4]])pieces.push(crop(c,x,y,W/2,H/2,z))}
  for(const p of pieces){const r=tryC(p);if(r)return r;await new Promise(r=>setTimeout(r,0))}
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

