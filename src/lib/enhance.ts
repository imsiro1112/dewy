/** AI 화질 개선: ESRGAN 모델을 기기 안에서 돌려 2배로 선명하게 만든다 */
export const ENHANCE_MAX = 1600; // 긴 변이 이보다 크면 줄여서 처리한다 (아이폰 메모리·시간 한계)

export type Quality = 'fast' | 'best';
export async function enhance(img: HTMLImageElement, quality: Quality, onProgress: (p: number) => void, signal: AbortSignal): Promise<Blob> {
  const [{ default: Upscaler }, { default: model }, tf] = await Promise.all([
    import('upscaler'), quality === 'fast' ? import('@upscalerjs/esrgan-slim/2x') : import('@upscalerjs/esrgan-medium/2x'), import('@tensorflow/tfjs'),
  ]);
  await tf.ready();
  const k = Math.min(1, ENHANCE_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const input = document.createElement('canvas');
  input.width = Math.round(img.naturalWidth * k); input.height = Math.round(img.naturalHeight * k);
  const ictx = input.getContext('2d')!; ictx.imageSmoothingQuality = 'high';
  ictx.drawImage(img, 0, 0, input.width, input.height);
  const path = new URL(`./models/${quality === 'fast' ? 'esr-slim' : 'esr'}/model.json`, document.baseURI).href;
  const up = new Upscaler({ model: { ...model, path } });
  try {
    const out = await up.upscale(input, { output: 'tensor', patchSize: 64, padding: 6, awaitNextFrame: true, signal, progress: (p: number) => onProgress(p) });
    const data = tf.tidy(() => out.clipByValue(0, 255).div(255)) as typeof out;
    out.dispose();
    const cv = document.createElement('canvas');
    await tf.browser.toPixels(data, cv);
    data.dispose();
    const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/jpeg', 0.95));
    cv.width = cv.height = input.width = input.height = 0;
    if (!blob) throw new Error('결과를 만들지 못했습니다');
    return blob;
  } finally { up.dispose(); }
}
