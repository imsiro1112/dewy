/** 부분 지우개: 지운 자리를 주변 무늬를 찾아 채운다 (PatchMatch 방식, 기기 안에서 계산) */
type Img = { w: number; h: number; d: Float32Array; hole: Uint8Array };
const P = 3; // 패치 반지름

function shrink(a: Img): Img {
  const w = a.w >> 1, h = a.h >> 1, d = new Float32Array(w * h * 3), hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0; const s = [0, 0, 0];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const k = (y * 2 + j) * a.w + x * 2 + i;
      if (a.hole[k]) { hole[y * w + x] = 1; continue; }
      n++; for (let c = 0; c < 3; c++) s[c] += a.d[k * 3 + c];
    }
    for (let c = 0; c < 3; c++) d[(y * w + x) * 3 + c] = n ? s[c] / n : 0;
  }
  return { w, h, d, hole };
}
function solve(a: Img, nnf: Int32Array, iters: number) {
  const { w, h, d, hole } = a;
  // 원본 패치로 쓸 수 있는 위치: 패치 안에 지운 부분이 없어야 함
  const ok = new Uint8Array(w * h), list: number[] = [];
  for (let y = P; y < h - P; y++) for (let x = P; x < w - P; x++) {
    let good = true;
    for (let j = -P; good && j <= P; j++) for (let i = -P; i <= P; i++) if (hole[(y + j) * w + x + i]) { good = false; break; }
    if (good) { ok[y * w + x] = 1; list.push(y * w + x); }
  }
  if (!list.length) return;
  const targets: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let near = false;
    for (let j = -P; !near && j <= P; j += 1) for (let i = -P; i <= P; i++) { const yy = y + j, xx = x + i; if (yy >= 0 && xx >= 0 && yy < h && xx < w && hole[yy * w + xx]) { near = true; break; } }
    if (near) targets.push(y * w + x);
  }
  const rnd = () => list[(Math.random() * list.length) | 0];
  const dist = (t: number, s: number, best: number) => {
    const tx = t % w, ty = (t / w) | 0, sx = s % w, sy = (s / w) | 0;
    let sum = 0, n = 0;
    for (let j = -P; j <= P; j++) {
      const y = ty + j; if (y < 0 || y >= h) continue;
      for (let i = -P; i <= P; i++) {
        const x = tx + i; if (x < 0 || x >= w) continue;
        const p = (y * w + x) * 3, q = ((sy + j) * w + sx + i) * 3;
        const r = d[p] - d[q], g = d[p + 1] - d[q + 1], b = d[p + 2] - d[q + 2];
        sum += r * r + g * g + b * b; n++;
      }
      if (sum > best * 49) return Infinity;
    }
    return sum / n;
  };
  const cost = new Float32Array(w * h);
  for (const t of targets) if (!ok[nnf[t]]) nnf[t] = rnd();
  for (let it = 0; it < iters; it++) {
    for (const t of targets) cost[t] = dist(t, nnf[t], Infinity);
    for (let pass = 0; pass < 3; pass++) {
      const fwd = pass % 2 === 0;
      for (let n = 0; n < targets.length; n++) {
        const t = targets[fwd ? n : targets.length - 1 - n], step = fwd ? 1 : -1;
        const tryS = (s: number) => {
          if (s < 0 || s >= w * h || !ok[s]) return;
          const c = dist(t, s, cost[t]);
          if (c < cost[t]) { cost[t] = c; nnf[t] = s; }
        };
        tryS(nnf[t - step] + step); tryS(nnf[t - step * w] + step * w);
        for (let R = Math.max(w, h); R >= 1; R >>= 1) {
          const sx = (nnf[t] % w) + (((Math.random() * 2 - 1) * R) | 0), sy = ((nnf[t] / w) | 0) + (((Math.random() * 2 - 1) * R) | 0);
          if (sx >= 0 && sy >= 0 && sx < w && sy < h) tryS(sy * w + sx);
        }
      }
    }
    // 겹치는 패치들의 투표로 구멍을 채운다
    const acc = new Float32Array(w * h * 3), wt = new Float32Array(w * h);
    for (const t of targets) {
      const tx = t % w, ty = (t / w) | 0, s = nnf[t], v = 1 / (1 + cost[t] * 0.01);
      for (let j = -P; j <= P; j++) for (let i = -P; i <= P; i++) {
        const x = tx + i, y = ty + j; if (x < 0 || y < 0 || x >= w || y >= h || !hole[y * w + x]) continue;
        const p = y * w + x, q = (s + j * w + i) * 3;
        for (let c = 0; c < 3; c++) acc[p * 3 + c] += d[q + c] * v;
        wt[p] += v;
      }
    }
    for (let p = 0; p < w * h; p++) if (hole[p] && wt[p]) for (let c = 0; c < 3; c++) d[p * 3 + c] = acc[p * 3 + c] / wt[p];
  }
}
/** rgba: 영역 픽셀, mask: 지울 곳이 1. 채운 결과를 rgba에 덮어쓴다 */
export function inpaint(rgba: Uint8ClampedArray, mask: Uint8Array, w: number, h: number) {
  const top: Img = { w, h, d: new Float32Array(w * h * 3), hole: mask };
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) top.d[i * 3 + c] = mask[i] ? 0 : rgba[i * 4 + c];
  const pyr = [top];
  while (Math.min(pyr[pyr.length - 1].w, pyr[pyr.length - 1].h) > 40) pyr.push(shrink(pyr[pyr.length - 1]));
  let prev: Img | null = null, prevN: Int32Array | null = null;
  for (let l = pyr.length - 1; l >= 0; l--) {
    const a = pyr[l], nnf: Int32Array = new Int32Array(a.w * a.h);
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
      const p = y * a.w + x;
      if (prev && prevN) {
        const px = Math.min(prev.w - 1, x >> 1), py = Math.min(prev.h - 1, y >> 1), s = prevN[py * prev.w + px];
        nnf[p] = Math.min(a.h - 1, ((s / prev.w) | 0) * 2 + (y & 1)) * a.w + Math.min(a.w - 1, (s % prev.w) * 2 + (x & 1));
        if (a.hole[p]) for (let c = 0; c < 3; c++) a.d[p * 3 + c] = prev.d[(py * prev.w + px) * 3 + c];
      } else nnf[p] = (Math.random() * a.w * a.h) | 0;
    }
    if (!prev) { // 가장 작은 단계: 가장자리 색을 안쪽으로 번지게 해 초깃값을 만든다
      const known = Uint8Array.from(a.hole, (v) => (v ? 0 : 1));
      for (let k = 0; k < a.w + a.h; k++) {
        let left = 0; const add: number[] = [];
        for (let p = 0; p < a.w * a.h; p++) {
          if (known[p]) continue;
          const s = [0, 0, 0]; let n = 0;
          for (const q of [p - 1, p + 1, p - a.w, p + a.w]) if (q >= 0 && q < known.length && known[q]) { n++; for (let c = 0; c < 3; c++) s[c] += a.d[q * 3 + c]; }
          if (n) { for (let c = 0; c < 3; c++) a.d[p * 3 + c] = s[c] / n; add.push(p); } else left++;
        }
        add.forEach((p) => (known[p] = 1));
        if (!left) break;
      }
    }
    solve(a, nnf, l === 0 ? 2 : 4);
    prev = a; prevN = nnf;
  }
  for (let i = 0; i < w * h; i++) if (mask[i]) for (let c = 0; c < 3; c++) rgba[i * 4 + c] = top.d[i * 3 + c];
}
