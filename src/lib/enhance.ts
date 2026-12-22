/** AI 화질 개선: ESRGAN 모델을 기기 안에서 돌려 2배로 선명하게 만든다 */
export const ENHANCE_MAX = 1600; // 긴 변이 이보다 크면 줄여서 처리한다 (아이폰 메모리·시간 한계)

export type Quality = 'fast' | 'best';
const TILE = 128, PAD = 8, STEP = TILE - PAD * 2;

/** 작은 조각으로 나눠 하나씩 처리해 바로 결과에 붙인다 (아이폰 메모리를 일정하게 유지) */
export async function enhance(img: HTMLImageElement, quality: Quality, onProgress: (p: number) => void, signal: AbortSignal, max = ENHANCE_MAX): Promise<Blob> {
  const [{ default: Upscaler }, { default: model }, tf] = await Promise.all([
    import('upscaler'), quality === 'fast' ? import('@upscalerjs/esrgan-slim/2x') : import('@upscalerjs/esrgan-medium/2x'), import('@tensorflow/tfjs'),
  ]);
  await tf.ready();
  if (tf.getBackend() === 'webgl') tf.env().set('WEBGL_DELETE_TEXTURE_THRESHOLD', 0);
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const input = mk(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
  const ictx = input.getContext('2d')!; ictx.imageSmoothingQuality = 'high';
  ictx.drawImage(img, 0, 0, input.width, input.height);
  const W = input.width, H = input.height;
  const out = mk(W * 2, H * 2), octx = out.getContext('2d')!;
  const tw = Math.min(TILE, W), th = Math.min(TILE, H);
  const tile = mk(tw, th), tc = tile.getContext('2d')!, patch = mk(tw * 2, th * 2);
  const path = new URL(`./models/${quality === 'fast' ? 'esr-slim' : 'esr'}/model.json`, document.baseURI).href;
  const up = new Upscaler({ model: { ...model, path } });
  const cols = Math.ceil(W / STEP), rows = Math.ceil(H / STEP);
  try {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (signal.aborted) throw new Error('취소됨');
      const x = i * STEP, y = j * STEP, w = Math.min(STEP, W - x), h = Math.min(STEP, H - y);
      // 가장자리 조각도 같은 크기가 되도록 안쪽으로 당겨 자른다
      const ox = Math.max(0, Math.min(x - PAD, W - tw)), oy = Math.max(0, Math.min(y - PAD, H - th));
      tc.drawImage(input, ox, oy, tw, th, 0, 0, tw, th);
      const res = await up.upscale(tile, { output: 'tensor', signal });
      const data = tf.tidy(() => res.clipByValue(0, 255).div(255)) as typeof res;
      res.dispose();
      await tf.browser.toPixels(data, patch);
      data.dispose();
      octx.drawImage(patch, (x - ox) * 2, (y - oy) * 2, w * 2, h * 2, x * 2, y * 2, w * 2, h * 2);
      onProgress((j * cols + i + 1) / (rows * cols));
      await new Promise((r) => setTimeout(r, 0));
    }
    const blob = await new Promise<Blob | null>((res) => out.toBlob(res, 'image/jpeg', 0.95));
    if (!blob) throw new Error('결과를 만들지 못했습니다');
    return blob;
  } finally { up.dispose(); out.width = out.height = input.width = input.height = 0; }
}
