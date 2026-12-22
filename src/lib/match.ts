/** 참고 사진의 색감을 분석해 내 사진에 맞춘 색 변환표를 만든다 (기기 안에서 계산) */
export type Match = { r: number[]; g: number[]; b: number[]; sat: number };
export type MyFilter = { id: string; name: string; match: Match };
const KNOTS = 9;

type Stats = { cdf: Float64Array[]; chroma: number };
/** crop: 가장자리를 버리는 비율. 캡처 화면의 상태바·버튼이 색 분석에 섞이지 않게 한다 */
function stats(src: CanvasImageSource, w: number, h: number, crop: number): Stats {
  const k = Math.min(1, 256 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * (1 - crop * 2) * k)); c.height = Math.max(1, Math.round(h * (1 - crop * 2) * k));
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, w * crop, h * crop, w * (1 - crop * 2), h * (1 - crop * 2), 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const hist = [0, 1, 2, 3].map(() => new Float64Array(256));
  let chroma = 0;
  const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    hist[0][r]++; hist[1][g]++; hist[2][b]++;
    hist[3][Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)]++;
    chroma += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  }
  const cdf = hist.map((h) => { let a = 0; return h.map((v) => (a += v / n)); });
  return { cdf, chroma: chroma / n };
}
const quantile = (cdf: Float64Array, p: number) => { let i = 0; while (i < 255 && cdf[i] < p) i++; return i / 255; };

function curve(src: Float64Array, ref: Float64Array): number[] {
  return Array.from({ length: KNOTS }, (_, i) => {
    const x = i / (KNOTS - 1);
    const p = Math.min(0.995, Math.max(0.005, src[Math.round(x * 255)]));
    const y = quantile(ref, p);
    return x + Math.max(-0.25, Math.min(0.25, y - x)); // 과한 변화는 제한
  });
}

export function buildMatch(ref: HTMLImageElement, photo: CanvasImageSource, pw: number, ph: number): Match {
  const a = stats(photo, pw, ph, 0), b = stats(ref, ref.naturalWidth, ref.naturalHeight, 0.2);
  const luma = curve(a.cdf[3], b.cdf[3]);
  // 채널별 맞춤만 쓰면 피사체 색까지 옮겨지므로 밝기 맞춤과 절반씩 섞는다
  const mix = (i: number) => {
    const c = curve(a.cdf[i], b.cdf[i]).map((v, k) => (v + luma[k]) / 2);
    for (let k = 1; k < c.length; k++) c[k] = Math.max(c[k], c[k - 1]);
    return c.map((v) => Math.round(v * 1000) / 1000);
  };
  const sat = Math.max(-0.5, Math.min(0.4, b.chroma / Math.max(a.chroma, 0.02) - 1)) * 0.7;
  return { r: mix(0), g: mix(1), b: mix(2), sat: Math.round(sat * 1000) / 1000 };
}
/** 변환표의 값 (사이는 직선 보간) */
export function matchAt(t: number[], x: number) {
  const p = Math.max(0, Math.min(1, x)) * (t.length - 1), i = Math.min(t.length - 2, Math.floor(p));
  return t[i] + (t[i + 1] - t[i]) * (p - i);
}

const KEY = 'dewy-my';
export function loadMy(): MyFilter[] { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } }
export function storeMy(list: MyFilter[]) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 저장 불가 */ } }
