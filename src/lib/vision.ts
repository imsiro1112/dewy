/** 얼굴 인식·인물 분리. 모델과 실행 파일은 앱에 함께 들어 있어 사진이 밖으로 나가지 않는다 */
import { FaceLandmarker, FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

export type Pt = { x: number; y: number };
/** faces: 얼굴별 478개 특징점(0~1). person/skin: 사진과 같은 비율의 알파 마스크 */
export type Analysis = { faces: Pt[][]; person: HTMLCanvasElement; skin: HTMLCanvasElement; raw: { w: number; h: number; on: Uint8Array } };

let tools: Promise<{ face: FaceLandmarker; seg: ImageSegmenter }> | null = null;
function load() {
  tools ??= (async () => {
    const base = new URL('./', document.baseURI).href;
    const files = await FilesetResolver.forVisionTasks(`${base}wasm`);
    const face = await FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: `${base}models/face_landmarker.task` }, runningMode: 'IMAGE', numFaces: 5 });
    const seg = await ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: `${base}models/selfie_multiclass.tflite` }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false });
    return { face, seg };
  })().catch((e) => { tools = null; throw e; });
  return tools;
}
function alphaMask(w: number, h: number, value: (i: number) => number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!, d = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const t = Math.max(0, Math.min(1, (value(i) - 0.25) / 0.5));
    d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = 255;
    d.data[i * 4 + 3] = t * t * (3 - 2 * t) * 255;
  }
  ctx.putImageData(d, 0, 0);
  return c;
}
/** 인물 덩어리 중 아주 작은 조각은 오인식으로 보고 버린다 */
function bigBlobs(w: number, h: number, on: (i: number) => boolean) {
  const label = new Int32Array(w * h), sizes = [0];
  for (let s = 0; s < w * h; s++) {
    if (label[s] || !on(s)) continue;
    const id = sizes.length, stack = [s]; label[s] = id; let n = 0;
    while (stack.length) {
      const p = stack.pop()!; n++;
      for (const q of [p % w ? p - 1 : -1, p % w < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && !label[q] && on(q)) { label[q] = id; stack.push(q); }
    }
    sizes.push(n);
  }
  const min = Math.max(...sizes) * 0.08;
  return Uint8Array.from(label, (l) => (l && sizes[l] >= min ? 1 : 0));
}
export async function analyze(img: HTMLImageElement): Promise<Analysis> {
  const { face, seg } = await load();
  const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const faces = face.detect(c).faceLandmarks.map((f) => f.map((p) => ({ x: p.x, y: p.y })));
  const r = seg.segment(c), m = r.confidenceMasks!;
  const w = m[0].width, h = m[0].height;
  const bg = m[0].getAsFloat32Array(), body = m[2].getAsFloat32Array(), fs = m[3].getAsFloat32Array();
  const keep = bigBlobs(w, h, (i) => bg[i] < 0.5);
  // 남길 덩어리에서 몇 픽셀 안쪽까지만 인정해, 떨어져 있는 흐릿한 조각도 지운다
  for (let n = 0; n < 4; n++) { const prev = keep.slice(); for (let i = 0; i < w * h; i++) if (!prev[i] && (prev[i - 1] || prev[i + 1] || prev[i - w] || prev[i + w])) keep[i] = 1; }
  const person = alphaMask(w, h, (i) => (keep[i] ? 1 - bg[i] : 0)), skin = alphaMask(w, h, (i) => body[i] + fs[i]);
  // 인물 지우개용: 작은 덩어리(멀리 있는 사람)도 남긴 원본 판정
  const raw = { w, h, on: Uint8Array.from({ length: w * h }, (_, i) => (bg[i] < 0.5 ? 1 : 0)) };
  r.close();
  return { faces, person, skin, raw };
}
