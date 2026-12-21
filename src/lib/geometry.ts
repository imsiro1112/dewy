export type Crop = { x: number; y: number; w: number; h: number };
export type Geo = { rot: number; flip: boolean; angle: number; crop: Crop };
export const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 };
export const GEO0: Geo = { rot: 0, flip: false, angle: 0, crop: FULL };

/** 90° 회전·반전을 적용한 뒤의 원본 크기 */
export function oriented(iw: number, ih: number, geo: Geo) {
  return geo.rot % 2 ? { W: ih, H: iw } : { W: iw, H: ih };
}

/** 화면에 보이는 그대로 시계 방향 90° 회전 */
export function rotateGeo(g: Geo): Geo {
  const c = g.crop;
  return { ...g, rot: (g.rot + (g.flip ? 3 : 1)) % 4, crop: { x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w } };
}
/** 화면에 보이는 그대로 좌우 반전 */
export function flipGeo(g: Geo): Geo {
  const c = g.crop;
  return { ...g, flip: !g.flip, angle: -g.angle, crop: { ...c, x: 1 - c.x - c.w } };
}

/** 회전·반전·수평 조절·자르기를 적용한 캔버스를 만든다 */
export function bake(
  img: CanvasImageSource, iw: number, ih: number, geo: Geo,
  maxSide: number, maxArea = Infinity, applyCrop = true,
): HTMLCanvasElement {
  const { W, H } = oriented(iw, ih, geo);
  const c = applyCrop ? geo.crop : FULL;
  const cw = c.w * W, ch = c.h * H;
  const k = Math.min(1, maxSide / Math.max(cw, ch), Math.sqrt(maxArea / (cw * ch)));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(cw * k)); cv.height = Math.max(1, Math.round(ch * k));
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
  const th = (geo.angle * Math.PI) / 180, a = Math.abs(th);
  const cover = Math.cos(a) + Math.max(W / H, H / W) * Math.sin(a);
  ctx.scale(cv.width / cw, cv.height / ch);
  ctx.translate(-c.x * W, -c.y * H);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(th);
  ctx.scale(cover * (geo.flip ? -1 : 1), cover);
  ctx.rotate((geo.rot * Math.PI) / 2);
  ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
  return cv;
}
