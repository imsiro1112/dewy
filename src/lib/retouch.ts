import { oriented, type Geo } from './geometry';
import { inpaint } from './inpaint';

/** 원본 사진 위에 직접 적용하는 편집. 좌표는 원본 기준 0~1, r은 긴 변 기준 */
export type Op = { t: 'mosaic' | 'blur' | 'clone' | 'erase' | 'smooth' | 'wrinkle' | 'bright' | 'local'; pts: number[]; r: number; dx?: number; dy?: number; strokes?: { pts: number[]; r: number }[]; adj?: Adj; auto?: boolean };
/** 부분 조정 값 (-100~100) */
export type Adj = { bright: number; contrast: number; sat: number; temp: number };

function strokePath(ctx: CanvasRenderingContext2D, pts: number[], w: number, h: number, ox: number, oy: number) {
  ctx.beginPath();
  ctx.moveTo(pts[0] * w - ox, pts[1] * h - oy);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] * w - ox, pts[i + 1] * h - oy);
  if (pts.length === 2) ctx.lineTo(pts[0] * w - ox + 0.01, pts[1] * h - oy);
}

export function applyOp(cv: HTMLCanvasElement, op: Op) {
  if (op.t === 'local') { local(cv, op); return; }
  if (op.t === 'erase' && op.strokes) { eraseArea(cv, op.strokes); return; }
  const W = cv.width, H = cv.height, r = Math.max(1.5, op.r * Math.max(W, H));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < op.pts.length; i += 2) {
    x0 = Math.min(x0, op.pts[i] * W); x1 = Math.max(x1, op.pts[i] * W);
    y0 = Math.min(y0, op.pts[i + 1] * H); y1 = Math.max(y1, op.pts[i + 1] * H);
  }
  const bx = Math.max(0, Math.floor(x0 - r - 2)), by = Math.max(0, Math.floor(y0 - r - 2));
  const bw = Math.min(W, Math.ceil(x1 + r + 2)) - bx, bh = Math.min(H, Math.ceil(y1 + r + 2)) - by;
  if (bw <= 0 || bh <= 0) return;
  const mk = () => { const c = document.createElement('canvas'); c.width = bw; c.height = bh; return c; };

  if (op.t === 'erase') { erase(cv, op, r, x0, y0, x1, y1); return; }
  // 1) 덮을 내용
  const content = mk(), cc = content.getContext('2d')!;
  if (op.t === 'smooth' || op.t === 'wrinkle') {
    // 흐린 판을 반투명하게 덮어 결을 일부 남긴다
    const cell = Math.max(2, r * (op.t === 'wrinkle' ? 0.45 : 0.25));
    const small = document.createElement('canvas'); small.width = Math.max(1, Math.round(bw / cell)); small.height = Math.max(1, Math.round(bh / cell));
    const sc = small.getContext('2d')!; sc.imageSmoothingQuality = 'high';
    sc.drawImage(cv, bx, by, bw, bh, 0, 0, small.width, small.height);
    cc.imageSmoothingQuality = 'high'; cc.drawImage(cv, bx, by, bw, bh, 0, 0, bw, bh);
    cc.globalAlpha = op.t === 'wrinkle' ? 0.85 : 0.65; cc.drawImage(small, 0, 0, small.width, small.height, 0, 0, bw, bh); cc.globalAlpha = 1;
  } else if (op.t === 'bright') {
    cc.drawImage(cv, bx, by, bw, bh, 0, 0, bw, bh);
    cc.globalCompositeOperation = 'screen'; cc.fillStyle = 'rgb(46,42,40)'; cc.fillRect(0, 0, bw, bh); cc.globalCompositeOperation = 'source-over';
  } else if (op.t === 'clone') {
    cc.drawImage(cv, bx + (op.dx ?? 0) * W, by + (op.dy ?? 0) * H, bw, bh, 0, 0, bw, bh);
  } else {
    const cell = op.t === 'mosaic' ? Math.max(4, Math.max(W, H) / 70) : Math.max(3, Math.max(W, H) / 90);
    const sw = Math.max(1, Math.round(bw / cell)), sh = Math.max(1, Math.round(bh / cell));
    const small = document.createElement('canvas'); small.width = sw; small.height = sh;
    const sc = small.getContext('2d')!;
    sc.imageSmoothingQuality = 'high';
    sc.drawImage(cv, bx, by, bw, bh, 0, 0, sw, sh);
    cc.imageSmoothingEnabled = op.t === 'blur'; cc.imageSmoothingQuality = 'high';
    cc.drawImage(small, 0, 0, sw, sh, 0, 0, bw, bh);
  }
  // 2) 붓 자국 모양의 마스크 (가장자리를 부드럽게)
  const mask = mk(), mc = mask.getContext('2d')!;
  mc.lineCap = 'round'; mc.lineJoin = 'round'; mc.strokeStyle = '#000';
  const feather = op.t === 'mosaic' ? 0.08 : op.t === 'blur' ? 0.3 : 0.5, steps = op.t === 'mosaic' ? 2 : 8;
  for (let i = 0; i < steps; i++) {
    mc.globalAlpha = 1 / (steps - i);
    mc.lineWidth = 2 * r * (1 - (feather * i) / steps);
    strokePath(mc, op.pts, W, H, bx, by); mc.stroke();
  }
  cc.globalCompositeOperation = 'destination-in';
  cc.drawImage(mask, 0, 0);
  cv.getContext('2d')!.drawImage(content, bx, by);
}

/** 지우개: 칠한 주변을 작게 잘라 채운 뒤, 칠한 자리에만 되돌려 붙인다 */
function erase(cv: HTMLCanvasElement, op: Op, r: number, x0: number, y0: number, x1: number, y1: number) {
  const pad = Math.max(r * 3, Math.max(x1 - x0, y1 - y0) * 0.6, 24);
  const bx = Math.max(0, Math.floor(x0 - pad)), by = Math.max(0, Math.floor(y0 - pad));
  const bw = Math.min(cv.width, Math.ceil(x1 + pad)) - bx, bh = Math.min(cv.height, Math.ceil(y1 + pad)) - by;
  const k = Math.min(1, 300 / Math.max(bw, bh)), w = Math.max(16, Math.round(bw * k)), h = Math.max(16, Math.round(bh * k));
  const mk = (cw: number, ch: number) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
  const paint = (ctx: CanvasRenderingContext2D, grow: number) => {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2 * r * grow;
    strokePath(ctx, op.pts, cv.width, cv.height, bx, by); ctx.stroke();
  };
  const small = mk(w, h), sc = small.getContext('2d')!; sc.drawImage(cv, bx, by, bw, bh, 0, 0, w, h);
  const mask = mk(w, h), mc = mask.getContext('2d')!; mc.scale(w / bw, h / bh); paint(mc, 1.08);
  const data = sc.getImageData(0, 0, w, h), m = mc.getImageData(0, 0, w, h).data;
  inpaint(data.data, Uint8Array.from({ length: w * h }, (_, i) => (m[i * 4 + 3] > 40 ? 1 : 0)), w, h);
  sc.putImageData(data, 0, 0);
  const full = mk(bw, bh), fc = full.getContext('2d')!; fc.imageSmoothingQuality = 'high'; fc.drawImage(small, 0, 0, bw, bh);
  const soft = mk(bw, bh), so = soft.getContext('2d')!;
  for (let i = 0; i < 4; i++) { so.globalAlpha = 1 / (4 - i); paint(so, 1.06 - i * 0.03); }
  fc.globalCompositeOperation = 'destination-in'; fc.drawImage(soft, 0, 0);
  cv.getContext('2d')!.drawImage(full, bx, by);
}

/** 인물 지우개: 여러 줄로 표현한 영역을 한 번에 채운다 */
function eraseArea(cv: HTMLCanvasElement, strokes: { pts: number[]; r: number }[]) {
  const W = cv.width, H = cv.height, long = Math.max(W, H);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const s of strokes) for (let i = 0; i < s.pts.length; i += 2) {
    x0 = Math.min(x0, s.pts[i] * W); x1 = Math.max(x1, s.pts[i] * W); y0 = Math.min(y0, s.pts[i + 1] * H); y1 = Math.max(y1, s.pts[i + 1] * H);
  }
  const pad = Math.max(Math.max(x1 - x0, y1 - y0) * 0.6, 24);
  const bx = Math.max(0, Math.floor(x0 - pad)), by = Math.max(0, Math.floor(y0 - pad));
  const bw = Math.min(W, Math.ceil(x1 + pad)) - bx, bh = Math.min(H, Math.ceil(y1 + pad)) - by;
  if (bw <= 0 || bh <= 0) return;
  const k = Math.min(1, 320 / Math.max(bw, bh)), w = Math.max(16, Math.round(bw * k)), h = Math.max(16, Math.round(bh * k));
  const mk = (cw: number, ch: number) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
  const paint = (ctx: CanvasRenderingContext2D, grow: number) => {
    ctx.lineCap = 'round'; ctx.strokeStyle = '#000';
    for (const s of strokes) { ctx.lineWidth = 2 * s.r * long * grow; strokePath(ctx, s.pts, W, H, bx, by); ctx.stroke(); }
  };
  const small = mk(w, h), sc = small.getContext('2d')!; sc.drawImage(cv, bx, by, bw, bh, 0, 0, w, h);
  const mask = mk(w, h), mc = mask.getContext('2d')!; mc.scale(w / bw, h / bh); paint(mc, 1.5);
  const data = sc.getImageData(0, 0, w, h), m = mc.getImageData(0, 0, w, h).data;
  inpaint(data.data, Uint8Array.from({ length: w * h }, (_, i) => (m[i * 4 + 3] > 40 ? 1 : 0)), w, h);
  sc.putImageData(data, 0, 0);
  const full = mk(bw, bh), fc = full.getContext('2d')!; fc.imageSmoothingQuality = 'high'; fc.drawImage(small, 0, 0, bw, bh);
  const soft = mk(bw, bh), so = soft.getContext('2d')!; paint(so, 1.4);
  fc.globalCompositeOperation = 'destination-in'; fc.drawImage(soft, 0, 0);
  cv.getContext('2d')!.drawImage(full, bx, by);
}

/** 부분 조정: 칠한 영역 전체에 한 번만 적용한다 (겹쳐 칠해도 진해지지 않음) */
function local(cv: HTMLCanvasElement, op: Op) {
  const strokes = op.strokes ?? [], adj = op.adj;
  if (!strokes.length || !adj) return;
  const W = cv.width, H = cv.height, long = Math.max(W, H);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const s of strokes) for (let i = 0; i < s.pts.length; i += 2) {
    const x = s.pts[i] * W, y = s.pts[i + 1] * H, r = s.r * long * 1.1;
    x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r);
  }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
  const bw = x1 - x0, bh = y1 - y0; if (bw <= 0 || bh <= 0) return;
  const mask = document.createElement('canvas'); mask.width = bw; mask.height = bh;
  const m = mask.getContext('2d')!; m.lineCap = 'round'; m.lineJoin = 'round'; m.strokeStyle = '#000';
  for (const s of strokes) {
    // 가장자리가 부드럽게 이어지도록 폭을 줄여 가며 여러 번 겹친다
    for (let i = 0; i < 6; i++) { m.globalAlpha = 1 / (6 - i); m.lineWidth = 2 * s.r * long * (1.1 - i * 0.12); strokePath(m, s.pts, W, H, x0, y0); m.stroke(); }
  }
  const ctx = cv.getContext('2d')!, data = ctx.getImageData(x0, y0, bw, bh), d = data.data, a = m.getImageData(0, 0, bw, bh).data;
  const gain = Math.pow(2, (adj.bright / 100) * 0.8), con = 1 + (adj.contrast / 100) * 0.5, sat = 1 + adj.sat / 100, temp = (adj.temp / 100) * 0.16;
  for (let i = 0; i < d.length; i += 4) {
    const k = a[i + 3] / 255; if (!k) continue;
    let r = (d[i] * gain - 128) * con + 128, g = (d[i + 1] * gain - 128) * con + 128, b = (d[i + 2] * gain - 128) * con + 128;
    r *= 1 + temp; b *= 1 - temp;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
    d[i] += (r - d[i]) * k; d[i + 1] += (g - d[i + 1]) * k; d[i + 2] += (b - d[i + 2]) * k;
  }
  ctx.putImageData(data, x0, y0);
}

/** 화면에 보이는 사진 좌표(0~1) → 원본 좌표(0~1) 변환기 */
export function sourceMapper(geo: Geo, iw: number, ih: number) {
  const { W, H } = oriented(iw, ih, geo);
  const a = Math.abs((geo.angle * Math.PI) / 180);
  const cover = Math.cos(a) + Math.max(W / H, H / W) * Math.sin(a);
  const inv = new DOMMatrix().translateSelf(W / 2, H / 2).rotateSelf(geo.angle).scaleSelf(cover * (geo.flip ? -1 : 1), cover)
    .rotateSelf(geo.rot * 90).translateSelf(-iw / 2, -ih / 2).inverse();
  const c = geo.crop;
  return {
    point(u: number, v: number): [number, number] {
      const x = (c.x + u * c.w) * W, y = (c.y + v * c.h) * H;
      return [(inv.a * x + inv.c * y + inv.e) / iw, (inv.b * x + inv.d * y + inv.f) / ih];
    },
    /** 화면 사진 너비 대비 반지름 → 원본 긴 변 대비 반지름 */
    radius(rd: number) { return (rd * c.w * W) / cover / Math.max(iw, ih); },
  };
}

/** 잡티 지우기: 주변에서 테두리 색이 가장 비슷한 곳을 찾아 복제 위치로 쓴다 */
export function findHealOffset(cv: HTMLCanvasElement, pts: number[], r: number): [number, number] {
  const W = cv.width, H = cv.height, rp = r * Math.max(W, H);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i] * W); x1 = Math.max(x1, pts[i] * W);
    y0 = Math.min(y0, pts[i + 1] * H); y1 = Math.max(y1, pts[i + 1] * H);
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0) / 2 + rp;
  const reach = Math.ceil(R * 4.6), ox = Math.max(0, Math.floor(cx - reach)), oy = Math.max(0, Math.floor(cy - reach));
  const rw = Math.min(W, Math.ceil(cx + reach)) - ox, rh = Math.min(H, Math.ceil(cy + reach)) - oy;
  const d = cv.getContext('2d')!.getImageData(ox, oy, rw, rh).data;
  const px = (x: number, y: number) => {
    const ix = Math.round(x) - ox, iy = Math.round(y) - oy;
    if (ix < 0 || iy < 0 || ix >= rw || iy >= rh) return null;
    const k = (iy * rw + ix) * 4; return [d[k], d[k + 1], d[k + 2]];
  };
  const ring: [number, number, number[]][] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, x = cx + Math.cos(a) * R * 1.15, y = cy + Math.sin(a) * R * 1.15, c = px(x, y);
    if (c) ring.push([x, y, c]);
  }
  let best: [number, number] = [R * 2.4, 0], bestScore = Infinity;
  for (const dist of [2.3, 3.2]) for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, dx = Math.cos(a) * R * dist, dy = Math.sin(a) * R * dist;
    let score = 0, ok = ring.length > 0;
    for (const [x, y, c] of ring) {
      const q = px(x + dx, y + dy);
      if (!q) { ok = false; break; }
      score += Math.abs(q[0] - c[0]) + Math.abs(q[1] - c[1]) + Math.abs(q[2] - c[2]);
    }
    if (ok && score * (dist > 3 ? 1.1 : 1) < bestScore) { bestScore = score * (dist > 3 ? 1.1 : 1); best = [dx, dy]; }
  }
  return [best[0] / W, best[1] / H];
}

type Cache = { ops: Op[]; cv: HTMLCanvasElement | null };
export const newCache = (): Cache => ({ ops: [], cv: null });
/** 편집을 모두 적용한 원본 캔버스. 직전 결과에 이어 붙일 수 있으면 새 편집만 적용한다 */
export function retouched(img: HTMLImageElement, ops: Op[], cache: Cache, maxSide: number): HTMLCanvasElement {
  let cv = cache.cv, start = cache.ops.length;
  if (!cv || cache.ops.length > ops.length || !cache.ops.every((o, i) => o === ops[i])) {
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    const ctx = cv.getContext('2d')!; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    start = 0;
  }
  for (let i = start; i < ops.length; i++) applyOp(cv, ops[i]);
  cache.cv = cv; cache.ops = ops.slice();
  return cv;
}
