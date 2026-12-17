// Live document scanning without OpenCV: find the paper (largest bright, low-colour blob),
// straighten it with a perspective warp and clean the background ("magic" filter).
export type Pt = [number, number];
export type Quad = [Pt, Pt, Pt, Pt]; // tl, tr, br, bl

/** Paper corners in `c` (canvas or video frame drawn to a canvas), or null when no page is seen. */
export function detectPage(src: CanvasImageSource, sw: number, sh: number): Quad | null {
  const S = 320, s = Math.min(1, S / Math.max(sw, sh));
  const w = Math.max(8, Math.round(sw * s)), h = Math.max(8, Math.round(sh * s));
  const t = document.createElement("canvas"); t.width = w; t.height = h;
  const x = t.getContext("2d", { willReadFrequently: true })!; x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, n = w * h, m = new Uint8Array(n), grey = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) { grey[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3; sum += grey[i]; }
  // Paper = bright AND colourless. Skin, wood, cardboard are coloured; walls/screens are rarely brightest.
  const thr = Math.max(140, sum / n + 15);
  for (let i = 0; i < n; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    m[i] = grey[i] > thr && Math.max(r, g, b) - Math.min(r, g, b) < 42 ? 1 : 0;
  }
  // Close small gaps made by printed text (one dilation pass) so the page is one blob.
  const m2 = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let xx = 1; xx < w - 1; xx++) {
    const i = y * w + xx;
    m2[i] = m[i] | m[i - 1] | m[i + 1] | m[i - w] | m[i + w];
  }
  const lab = new Int32Array(n).fill(-1), q = new Int32Array(n);
  let best = -1, bestN = 0;
  for (let i = 0; i < n; i++) {
    if (!m2[i] || lab[i] >= 0) continue;
    let cnt = 0, qs = 0, qe = 0; q[qe++] = i; lab[i] = i;
    while (qs < qe) {
      const p = q[qs++]; cnt++;
      const px = p % w, py = (p / w) | 0;
      if (px > 0 && m2[p - 1] && lab[p - 1] < 0) { lab[p - 1] = i; q[qe++] = p - 1; }
      if (px < w - 1 && m2[p + 1] && lab[p + 1] < 0) { lab[p + 1] = i; q[qe++] = p + 1; }
      if (py > 0 && m2[p - w] && lab[p - w] < 0) { lab[p - w] = i; q[qe++] = p - w; }
      if (py < h - 1 && m2[p + w] && lab[p + w] < 0) { lab[p + w] = i; q[qe++] = p + w; }
    }
    if (cnt > bestN) { bestN = cnt; best = i; }
  }
  if (bestN < n * 0.12) return null;
  let tl: Pt = [0, 0], tr: Pt = [0, 0], br: Pt = [0, 0], bl: Pt = [0, 0];
  let a = 1e9, b = -1e9, c = -1e9, e = 1e9;
  for (let i = 0; i < n; i++) {
    if (lab[i] !== best) continue;
    const px = i % w, py = (i / w) | 0;
    if (px + py < a) { a = px + py; tl = [px, py]; }
    if (px + py > b) { b = px + py; br = [px, py]; }
    if (px - py > c) { c = px - py; tr = [px, py]; }
    if (px - py < e) { e = px - py; bl = [px, py]; }
  }
  const qs: Quad = [tl, tr, br, bl];
  const qa = Math.abs(polyArea(qs));
  if (qa < n * 0.12) return null;
  // 1) The blob must fill its 4-corner shape (a page is a rectangle; an arm or a shelf is not).
  if (bestN / qa < 0.82) return null;
  // 2) Sides of a page: opposite sides of similar length, sane width/height ratio.
  const L = (p: Pt, o: Pt) => Math.hypot(p[0] - o[0], p[1] - o[1]);
  const top = L(tl, tr), bot = L(bl, br), lef = L(tl, bl), rig = L(tr, br);
  if (Math.min(top, bot) / Math.max(top, bot) < 0.6 || Math.min(lef, rig) / Math.max(lef, rig) < 0.6) return null;
  const ratio = (top + bot) / (lef + rig);
  if (ratio < 0.35 || ratio > 2.8) return null;
  // 3) A printed page has ink inside: dark strokes on the bright paper (skin / blank walls have none).
  let inside = 0, ink = 0;
  for (let i = 0; i < n; i += 2) {
    if (lab[i] !== best && !(m2[i] === 0 && inQuad(qs, i % w, (i / w) | 0))) continue;
    inside++;
    if (grey[i] < thr - 60) ink++;
  }
  const inkShare = inside ? ink / inside : 0;
  if (inkShare < 0.015 || inkShare > 0.45) return null;
  return qs.map(([px, py]) => [px / s, py / s]) as Quad;
}

function inQuad(q: Quad, x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % 4];
    const cr = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
    if (cr !== 0) { if (sign === 0) sign = Math.sign(cr); else if (Math.sign(cr) !== sign) return false; }
  }
  return true;
}

function polyArea(p: Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; s += x1 * y2 - x2 * y1; }
  return s / 2;
}

/** How much two quads differ, as a share of the frame size (0 = identical). */
export function quadDrift(a: Quad, b: Quad, sw: number, sh: number): number {
  let m = 0;
  for (let i = 0; i < 4; i++) m = Math.max(m, Math.abs(a[i][0] - b[i][0]) / sw, Math.abs(a[i][1] - b[i][1]) / sh);
  return m;
}

function homography(src: Pt[], dst: Pt[]): number[] { // maps dst -> src
  const A: number[][] = [], B: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = dst[i], [u, v] = src[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      B[r] -= f * B[c];
    }
  }
  return B.map((v, i) => v / A[i][i]).concat(1);
}

/** Straightened page from the photo and its 4 corners. */
export function warpPage(photo: HTMLCanvasElement, pts: Quad): HTMLCanvasElement {
  const [tl, tr, br, bl] = pts, dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  let W = Math.max(dist(tl, tr), dist(bl, br)), H = Math.max(dist(tl, bl), dist(tr, br));
  const s = Math.min(1.4, 2200 / Math.max(W, H)); W = Math.round(W * s); H = Math.round(H * s);
  const Hm = homography(pts, [[0, 0], [W, 0], [W, H], [0, H]]);
  const sd = photo.getContext("2d")!.getImageData(0, 0, photo.width, photo.height).data, SW = photo.width, SH = photo.height;
  const o = document.createElement("canvas"); o.width = W; o.height = H;
  const ox = o.getContext("2d")!, od = ox.createImageData(W, H), D = od.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = Hm[6] * x + Hm[7] * y + 1, u = (Hm[0] * x + Hm[1] * y + Hm[2]) / z, v = (Hm[3] * x + Hm[4] * y + Hm[5]) / z;
    const x0 = Math.max(0, Math.min(SW - 2, u | 0)), y0 = Math.max(0, Math.min(SH - 2, v | 0)), fx = u - x0, fy = v - y0;
    const i = (y0 * SW + x0) * 4, j = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) {
      const a = sd[i + c] + (sd[i + 4 + c] - sd[i + c]) * fx, b = sd[i + SW * 4 + c] + (sd[i + SW * 4 + 4 + c] - sd[i + SW * 4 + c]) * fx;
      D[j + c] = a + (b - a) * fy;
    }
    D[j + 3] = 255;
  }
  ox.putImageData(od, 0, 0);
  return o;
}

/** "Magic" clean-up: flatten shadows/uneven light, keep colours (stamps, green headers) readable. */
export function magicFilter(src: HTMLCanvasElement): HTMLCanvasElement {
  const W = src.width, H = src.height, o = document.createElement("canvas"); o.width = W; o.height = H;
  const x = o.getContext("2d")!; x.drawImage(src, 0, 0);
  const bgc = document.createElement("canvas"), bw = Math.max(8, W >> 4), bh = Math.max(8, H >> 4); bgc.width = bw; bgc.height = bh;
  const bx = bgc.getContext("2d")!; bx.filter = "blur(3px)"; bx.drawImage(src, 0, 0, bw, bh);
  const big = document.createElement("canvas"); big.width = W; big.height = H;
  const gx = big.getContext("2d")!; gx.imageSmoothingQuality = "high"; gx.drawImage(bgc, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H), bg = gx.getImageData(0, 0, W, H).data, p = d.data;
  for (let i = 0; i < p.length; i += 4) for (let c = 0; c < 3; c++) {
    let v = (p[i + c] / (bg[i + c] + 1)) * 250; v = (v - 40) * 1.25;
    p[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  x.putImageData(d, 0, 0);
  return o;
}

/** Photo → straightened + cleaned page when a page is found, else the photo cleaned as is. */
export function scanPage(photo: HTMLCanvasElement, quad?: Quad | null): HTMLCanvasElement {
  const q = quad ?? detectPage(photo, photo.width, photo.height);
  return magicFilter(q ? warpPage(photo, q) : photo);
}
