import { Renderer, type RenderInput } from '../gl/renderer';
import { bake } from './geometry';
import { beautify, beautyActive, needsAnalysis } from './beauty';
import { analyze, type Analysis } from './vision';
import { stretchHeight } from './warp';
import { compose, frameLayout, type Assets } from './layers';
import { newCache, retouched } from './retouch';
import { EFFECTS, FILTERS } from './looks';
import type { EditState } from './store';

export function toInput(s: EditState): RenderInput {
  return {
    params: s.params, hsl: s.hsl, curve: s.curve, split: s.split, light: s.light,
    look: FILTERS.find((f) => f.id === s.filter?.id)?.look ?? null, lookAmt: s.filter?.amt ?? 0,
    match: s.filter?.match ?? null, matchAmt: s.filter?.amt ?? 0,
    fx: EFFECTS.find((f) => f.id === s.effect?.id)?.fx ?? 0, fxAmt: s.effect?.amt ?? 0,
  };
}
const free = (c: HTMLCanvasElement) => { c.width = c.height = 0; };

/** 원본 화질로 모든 편집을 적용해 파일을 만든다 */
export async function renderFile(img: HTMLImageElement, s: EditState, analysis: Analysis | null, assets: Assets, suffix = ''): Promise<File> {
  const ex = new Renderer(document.createElement('canvas'), true);
  try {
    let full = s.ops.length ? retouched(img, s.ops, newCache(), Infinity) : null;
    let sw = full ? full.width : img.naturalWidth, sh = full ? full.height : img.naturalHeight;
    if (beautyActive(s)) {
      const an = analysis ?? (needsAnalysis(s) ? await analyze(img) : null);
      const long = Math.min(Math.max(sw, sh), Math.floor(Math.sqrt((12_000_000 * Math.max(sw, sh)) / (Math.min(sw, sh) * stretchHeight(s.stretch)))));
      const done = beautify(full ?? img, sw, sh, long, s, an, assets);
      if (full) free(full);
      full = done; sw = done.width; sh = done.height;
    }
    // 템플릿이 붙으면 결과물이 커지므로, 전체가 iOS 캔버스 한도(약 1,670만 화소) 안에 들도록 사진 크기를 정한다
    const u = frameLayout(s.frame, 1000, Math.round((1000 * sh * s.geo.crop.h) / (sw * s.geo.crop.w)) || 1000);
    const grow = Math.max(1, (u.W * u.H) / (u.w * u.h)), plain = !s.frame && !s.layers.length && !s.strokes.length;
    const base = bake(full ?? img, sw, sh, s.geo, Math.min(ex.maxTex, 8192), (plain ? 16_000_000 : 14_000_000) / grow);
    if (full) free(full);
    ex.setSource(base); free(base); ex.render(toInput(s));
    let out = ex.canvas;
    if (!plain) { out = document.createElement('canvas'); compose(out, ex.canvas, s.frame, s.strokes, s.layers, assets); }
    const type = s.bg.mode === 'remove' && !s.frame ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((res) => out.toBlob(res, type, 0.95));
    if (out !== ex.canvas) free(out);
    if (!blob) throw new Error('저장에 실패했습니다');
    return new File([blob], fileName(type, suffix), { type });
  } finally { ex.dispose(); }
}
export function fileName(type: string, suffix = '') {
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
  return `DEWY_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${suffix}.${type === 'image/png' ? 'png' : 'jpg'}`;
}
export function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('이미지를 열 수 없습니다'));
    img.src = URL.createObjectURL(file);
  });
}
