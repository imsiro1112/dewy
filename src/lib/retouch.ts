import { oriented, type Geo } from './geometry';

/** 원본 사진 위에 직접 적용하는 편집. 좌표는 원본 기준 0~1, r은 긴 변 기준 */
export type Op = { t: 'mosaic' | 'blur' | 'clone'; pts: number[]; r: number; dx?: number; dy?: number };

function strokePath(ctx: CanvasRenderingContext2D, pts: number[], w: number, h: number, ox: number, oy: number) {
  ctx.beginPath();
  ctx.moveTo(pts[0] * w - ox, pts[1] * h - oy);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] * w - ox, pts[i + 1] * h - oy);
  if (pts.length === 2) ctx.lineTo(pts[0] * w - ox + 0.01, pts[1] * h - oy);
}

export function applyOp(cv: HTMLCanvasElement, op: Op) {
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

  // 1) 덮을 내용
  const content = mk(), cc = content.getContext('2d')!;
  if (op.t === 'clone') {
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
  const feather = op.t === 'clone' ? 0.5 : op.t === 'blur' ? 0.3 : 0.08, steps = op.t === 'mosaic' ? 2 : 8;
  for (let i = 0; i < steps; i++) {
    mc.globalAlpha = 1 / (steps - i);
    mc.lineWidth = 2 * r * (1 - (feather * i) / steps);
    strokePath(mc, op.pts, W, H, bx, by); mc.stroke();
  }
  cc.globalCompositeOperation = 'destination-in';
  cc.drawImage(mask, 0, 0);
  cv.getContext('2d')!.drawImage(content, bx, by);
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
