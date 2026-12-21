import type { Params } from '../gl/renderer';

/** 작은 미리보기를 분석해 자동 보정값을 계산한다 (기기 내 계산) */
export function autoParams(small: HTMLCanvasElement): Partial<Params> {
  const { data } = small.getContext('2d')!.getImageData(0, 0, small.width, small.height);
  const hist = new Uint32Array(256);
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i]; g += data[i + 1]; b += data[i + 2];
    hist[Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])]++;
    n++;
  }
  r /= n * 255; g /= n * 255; b /= n * 255;
  const pct = (q: number) => { let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * q) return i / 255; } return 1; };
  let mean = 0; for (let i = 0; i < 256; i++) mean += (i / 255) * hist[i]; mean /= n;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const range = pct(0.99) - pct(0.01);
  const round = (v: number) => Math.round(v * 100);
  return {
    brightness: round(clamp((Math.log2(0.48 / Math.max(mean, 0.02)) / 0.9) * 0.55, -0.4, 0.5)),
    contrast: round(clamp((0.85 - range) * 1.1, 0, 0.45)),
    shadows: pct(0.1) < 0.08 ? 20 : 0,
    highlights: pct(0.95) > 0.97 ? -15 : 0,
    vibrance: 15,
    temperature: round(clamp(((b - r) / (r + b + 1e-4)) * 0.8, -0.2, 0.2)),
    tint: round(clamp(((g - (r + b) / 2) / (g + 1e-4)) * 0.5, -0.15, 0.15)),
  };
}
