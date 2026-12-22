import type { Analysis, Pt } from './vision';

const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const HOLES = [
  [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
  [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382],
  [70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276],
  [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146],
];
export type Spot = { x: number; y: number; r: number };

/** 얼굴 피부에서 주변보다 어둡거나 붉은 작은 점(잡티·트러블)을 찾는다. 좌표는 0~1, r은 긴 변 기준 */
export function findBlemishes(src: HTMLCanvasElement, an: Analysis): Spot[] {
  const out: Spot[] = [];
  const W = src.width, H = src.height;
  for (const f of an.faces) {
    const xs = OVAL.map((i) => f[i].x * W), ys = OVAL.map((i) => f[i].y * H);
    const x0 = Math.max(0, Math.min(...xs)), y0 = Math.max(0, Math.min(...ys));
    const bw = Math.min(W, Math.max(...xs)) - x0, bh = Math.min(H, Math.max(...ys)) - y0;
    if (bw < 60 || bh < 60) continue;
    const k = Math.min(1.5, 480 / bw), w = Math.round(bw * k), h = Math.round(bh * k), n = w * h;
    const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const c = mk().getContext('2d', { willReadFrequently: true })!;
    c.drawImage(src, x0, y0, bw, bh, 0, 0, w, h);
    const d = c.getImageData(0, 0, w, h).data;
    const m = mk().getContext('2d', { willReadFrequently: true })!;
    const P = (p: Pt): [number, number] => [(p.x * W - x0) * k, (p.y * H - y0) * k];
    const path = (ids: number[]) => { m.beginPath(); ids.forEach((i, j) => { const [x, y] = P(f[i]); if (j) m.lineTo(x, y); else m.moveTo(x, y); }); m.closePath(); };
    m.fillStyle = m.strokeStyle = '#fff'; m.lineJoin = 'round';
    path(OVAL); m.fill();
    m.globalCompositeOperation = 'destination-out';
    m.lineWidth = w * 0.05; m.stroke();
    for (const ids of HOLES) { path(ids); m.lineWidth = w * 0.06; m.fill(); m.stroke(); }
    for (const i of [2, 98, 327]) { const [x, y] = P(f[i]); m.beginPath(); m.arc(x, y, w * 0.05, 0, Math.PI * 2); m.fill(); }
    const mask = m.getImageData(0, 0, w, h).data;

    const Y = new Float32Array(n), R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      Y[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b; R[i] = r - (g + b) / 2;
    }
    const mean = (a: Float32Array, rad: number) => {
      const I = new Float64Array((w + 1) * (h + 1));
      for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += a[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
      return (x: number, y: number) => {
        const a0 = Math.max(0, x - rad), a1 = Math.min(w, x + rad + 1), b0 = Math.max(0, y - rad), b1 = Math.min(h, y + rad + 1);
        return (I[b1 * (w + 1) + a1] - I[b0 * (w + 1) + a1] - I[b1 * (w + 1) + a0] + I[b0 * (w + 1) + a0]) / ((a1 - a0) * (b1 - b0));
      };
    };
    const rad = Math.round(w * 0.035), bgY = mean(Y, rad), bgR = mean(R, rad);
    const hit = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i * 4 + 3] < 250) continue;
      if (bgY(x, y) - Y[i] > 11 || (R[i] - bgR(x, y) > 9 && bgY(x, y) - Y[i] > 1)) hit[i] = 1;
    }
    const seen = new Uint8Array(n), found: (Spot & { score: number })[] = [];
    for (let s = 0; s < n; s++) {
      if (!hit[s] || seen[s]) continue;
      const stack = [s]; seen[s] = 1;
      let cnt = 0, ax = w, ay = h, cx = 0, cy = 0, score = 0;
      while (stack.length) {
        const p = stack.pop()!, x = p % w, y = (p / w) | 0; cnt++;
        ax = Math.min(ax, x); ay = Math.min(ay, y); cx = Math.max(cx, x); cy = Math.max(cy, y); score += bgY(x, y) - Y[p];
        for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < n && hit[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
      }
      const sw = cx - ax + 1, sh = cy - ay + 1, big = w * 0.05;
      // 작고 동그란 것만 잡티로 본다. 안경테·머리카락처럼 길쭉한 것은 제외
      if (cnt < 6 || sw > big || sh > big || Math.max(sw, sh) / Math.min(sw, sh) > 2.2 || cnt / (sw * sh) < 0.45) continue;
      const mx = (ax + cx) / 2, my = (ay + cy) / 2, pr = Math.max(sw, sh) / 2 + 2;
      // 주변이 고르지 않으면(경계선 위) 건드리지 않는다
      const ring: number[] = [];
      for (let a = 0; a < 16; a++) {
        const x = Math.round(mx + Math.cos((a * Math.PI) / 8) * pr * 2), y = Math.round(my + Math.sin((a * Math.PI) / 8) * pr * 2);
        if (x >= 0 && y >= 0 && x < w && y < h && mask[(y * w + x) * 4 + 3] >= 250) ring.push(Y[y * w + x]);
      }
      if (ring.length < 13) continue;
      const avg = ring.reduce((t, v) => t + v, 0) / ring.length;
      if (Math.sqrt(ring.reduce((t, v) => t + (v - avg) ** 2, 0) / ring.length) > 11) continue;
      found.push({ x: (x0 + mx / k) / W, y: (y0 + my / k) / H, r: (pr * 1.15) / k / Math.max(W, H), score: score / cnt });
    }
    out.push(...found.sort((a, b) => b.score - a.score).slice(0, 60));
  }
  return out;
}
