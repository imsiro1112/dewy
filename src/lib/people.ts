import type { Analysis } from './vision';

/** 탭한 곳의 사람 덩어리를 가로줄 붓질 목록으로 바꾼다 (지우개가 그대로 쓸 수 있는 형태) */
export function personStrokes(raw: Analysis['raw'], u: number, v: number, imgW: number, imgH: number) {
  const k = Math.min(1, 160 / Math.max(raw.w, raw.h)), w = Math.max(1, Math.round(raw.w * k)), h = Math.max(1, Math.round(raw.h * k));
  const on = new Uint8Array(w * h);
  for (let y = 0; y < raw.h; y++) for (let x = 0; x < raw.w; x++) if (raw.on[y * raw.w + x]) on[Math.min(h - 1, (y * k) | 0) * w + Math.min(w - 1, (x * k) | 0)] = 1;
  // 탭한 곳에서 가장 가까운 사람 화소를 찾는다
  const tx = u * w, ty = v * h, near = Math.max(w, h) * 0.05;
  let start = -1, best = near * near;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = (x + 0.5 - tx) ** 2 + (y + 0.5 - ty) ** 2;
    if (on[y * w + x] && d <= best) { best = d; start = y * w + x; }
  }
  if (start < 0) return null;
  const pick = new Uint8Array(w * h), stack = [start]; pick[start] = 1;
  while (stack.length) {
    const p = stack.pop()!;
    for (const q of [p % w ? p - 1 : -1, p % w < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && on[q] && !pick[q]) { pick[q] = 1; stack.push(q); }
  }
  const long = Math.max(imgW, imgH), r = (imgH / h / long) * 1.6;
  const strokes: { pts: number[]; r: number }[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (pick[y * w + x]) {
    const x0 = x; while (x + 1 < w && pick[y * w + x + 1]) x++;
    strokes.push({ pts: [x0 / w, (y + 0.5) / h, (x + 1) / w, (y + 0.5) / h], r });
  }
  return strokes;
}
