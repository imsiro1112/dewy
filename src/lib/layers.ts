export type Layer = {
  id: string; kind: 'text' | 'sticker' | 'shape' | 'photo';
  x: number; y: number; size: number; rot: number;
  text?: string; color?: string; font?: number; bold?: boolean; bg?: boolean;
  shape?: string; fill?: boolean; asset?: string; ar?: number;
};
export type Stroke = { color: string; size: number; pts: number[] };
export type Frame = { id: string; color: string; cells?: (string | null)[] };
type Rect = [number, number, number, number];
/** 콜라주: ar=결과물 가로/세로, slots=칸의 [x,y,w,h] 비율. 첫 칸이 편집 중인 사진 */
export const COLLAGES: Record<string, { name: string; ar: number; slots: Rect[] }> = {
  col2: { name: '좌우 2분할', ar: 1, slots: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] },
  row2: { name: '상하 2분할', ar: 4 / 5, slots: [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] },
  row3: { name: '3단', ar: 4 / 5, slots: [[0, 0, 1, 1 / 3], [0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 1 / 3]] },
  mix3: { name: '1+2', ar: 4 / 5, slots: [[0, 0, 1, 0.6], [0, 0.6, 0.5, 0.4], [0.5, 0.6, 0.5, 0.4]] },
  grid4: { name: '4분할', ar: 1, slots: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] },
  strip4: { name: '네컷', ar: 0.36, slots: [[0, 0, 1, 0.25], [0, 0.25, 1, 0.25], [0, 0.5, 1, 0.25], [0, 0.75, 1, 0.25]] },
};
/** 콜라주 각 칸의 실제 위치(px) */
export function slotRects(id: string, W: number, H: number): Rect[] {
  const g = Math.max(W, H) * 0.012;
  return COLLAGES[id].slots.map(([x, y, w, h]) => [
    x * (W - g) + g, y * (H - g) + g, w * (W - g) - g, h * (H - g) - g,
  ]);
}
export type Assets = Map<string, { blob: Blob; img: HTMLImageElement }>;

export const PALETTE = ['#ffffff', '#111111', '#ff5c4a', '#ff9f1c', '#ffd60a', '#34c759', '#5ac8fa', '#2f6bff', '#a55eea', '#ff7eb6'];
export const FONTS = [
  { name: '고딕', css: '-apple-system, "Apple SD Gothic Neo", "Pretendard", "Noto Sans KR", system-ui, sans-serif' },
  { name: '명조', css: '"AppleMyungjo", "Nanum Myeongjo", "Noto Serif KR", Georgia, serif' },
  { name: '둥근', css: '"Arial Rounded MT Bold", "Apple SD Gothic Neo", "Jua", system-ui, sans-serif' },
  { name: '타자기', css: '"Courier New", "Menlo", monospace' },
];
export const SHAPES = ['rect', 'ellipse', 'triangle', 'star', 'heart', 'line', 'arrow'];
export const STICKERS = ['❤️', '🩷', '✨', '⭐', '🌙', '☀️', '☁️', '🌈', '🔥', '💧', '🌸', '🌷', '🌿', '🍀', '🎀', '👑', '💎', '🎈', '🎉', '🎂',
  '☕', '🍰', '🍓', '🍑', '🍒', '🥐', '🍷', '🐶', '🐱', '🐰', '🐻', '🦋', '😊', '🥰', '😎', '🥹', '😂', '🤍', '🖤', '💬', '📍', '📷', '🎵', '✈️', '🏖️', '⛄', '🎄', '🎁'];

const fontOf = (l: Layer, fs: number) => `${l.bold ? 800 : 500} ${fs}px ${FONTS[l.font ?? 0].css}`;

/** 레이어의 가로·세로 크기(px). W는 결과물 너비 */
export function layerBox(l: Layer, W: number, ctx: CanvasRenderingContext2D): { w: number; h: number } {
  const s = l.size * W;
  if (l.kind === 'text') {
    ctx.font = fontOf(l, s);
    const lines = (l.text || ' ').split('\n');
    const w = Math.max(...lines.map((t) => ctx.measureText(t).width), s * 0.5);
    return { w: w + (l.bg ? s * 0.7 : 0), h: lines.length * s * 1.3 + (l.bg ? s * 0.3 : 0) };
  }
  if (l.kind === 'sticker') return { w: s * 1.15, h: s * 1.15 };
  if (l.kind === 'photo') return { w: s, h: s / (l.ar || 1) };
  if (l.shape === 'line' || l.shape === 'arrow') return { w: s, h: s * 0.22 };
  return { w: s, h: s * (l.shape === 'rect' ? 0.7 : 1) };
}

function shapePath(ctx: CanvasRenderingContext2D, kind: string, w: number, h: number) {
  ctx.beginPath();
  const x = -w / 2, y = -h / 2;
  if (kind === 'rect') ctx.rect(x, y, w, h);
  else if (kind === 'ellipse') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (kind === 'triangle') { ctx.moveTo(0, y); ctx.lineTo(w / 2, h / 2); ctx.lineTo(x, h / 2); ctx.closePath(); }
  else if (kind === 'star') {
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 ? 0.2 : 0.5) * w, a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
  } else if (kind === 'heart') {
    const s = w / 2;
    ctx.moveTo(0, s * 0.9);
    ctx.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.7, -s * 1.15, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.7, -s * 1.15, s * 1.5, -s * 0.1, 0, s * 0.9);
  } else {
    ctx.moveTo(x, 0); ctx.lineTo(w / 2, 0);
    if (kind === 'arrow') { ctx.moveTo(w / 2 - h * 0.9, -h / 2); ctx.lineTo(w / 2, 0); ctx.lineTo(w / 2 - h * 0.9, h / 2); }
  }
}

export function drawStrokes(ctx: CanvasRenderingContext2D, W: number, H: number, strokes: Stroke[]) {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.strokeStyle = s.color; ctx.lineWidth = s.size * W;
    ctx.beginPath(); ctx.moveTo(s.pts[0] * W, s.pts[1] * H);
    for (let i = 2; i < s.pts.length; i += 2) ctx.lineTo(s.pts[i] * W, s.pts[i + 1] * H);
    if (s.pts.length === 2) ctx.lineTo(s.pts[0] * W + 0.01, s.pts[1] * H);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawLayers(ctx: CanvasRenderingContext2D, W: number, H: number, layers: Layer[], assets: Assets) {
  for (const l of layers) {
    const { w, h } = layerBox(l, W, ctx), s = l.size * W;
    ctx.save();
    ctx.translate(l.x * W, l.y * H); ctx.rotate(l.rot);
    if (l.kind === 'text') {
      const col = l.color || '#ffffff';
      if (l.bg) {
        ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, s * 0.28); ctx.fill();
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16));
        ctx.fillStyle = 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111111' : '#ffffff';
      } else {
        ctx.fillStyle = col; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = s * 0.12; ctx.shadowOffsetY = s * 0.03;
      }
      ctx.font = fontOf(l, s); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const lines = (l.text || '').split('\n');
      lines.forEach((t, i) => ctx.fillText(t, 0, (i - (lines.length - 1) / 2) * s * 1.3));
    } else if (l.kind === 'sticker') {
      ctx.font = `${s}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(l.text || '', 0, s * 0.06);
    } else if (l.kind === 'photo') {
      const a = l.asset ? assets.get(l.asset) : null;
      if (a) { ctx.imageSmoothingQuality = 'high'; ctx.drawImage(a.img, -w / 2, -h / 2, w, h); }
    } else {
      const kind = l.shape || 'rect', lineOnly = kind === 'line' || kind === 'arrow';
      shapePath(ctx, kind, w, h);
      ctx.lineWidth = W * 0.008; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = ctx.fillStyle = l.color || '#ffffff';
      if (l.fill && !lineOnly) ctx.fill(); else ctx.stroke();
    }
    ctx.restore();
  }
}

/* ───── 템플릿(프레임) ───── */
export const FRAMES: { id: string; name: string; colors: boolean }[] = [
  { id: 'thin', name: '얇은 테두리', colors: true }, { id: 'thick', name: '두꺼운 테두리', colors: true },
  { id: 'polaroid', name: '폴라로이드', colors: true }, { id: 'card', name: '카드', colors: true },
  { id: 'film', name: '필름', colors: false }, { id: 'cinema', name: '시네마', colors: false },
  ...Object.entries(COLLAGES).map(([id, c]) => ({ id, name: c.name, colors: true })),
  { id: 'fit11', name: '1:1 맞춤', colors: true }, { id: 'fit45', name: '4:5 맞춤', colors: true }, { id: 'fit916', name: '9:16 맞춤', colors: true },
];
export const FRAME_COLORS = ['#ffffff', '#111111', '#f6f1e7', '#ffe3ea', '#dcebff', '#e4f2e1'];
/** 맞춤 템플릿에서 사진을 흐리게 깐 배경 */
export const BLUR_BG = 'blur';

export type Layout = { W: number; H: number; x: number; y: number; w: number; h: number };
export function frameLayout(f: Frame | null, pw: number, ph: number): Layout {
  const L = Math.max(pw, ph), id = f?.id;
  const pad = (l: number, t: number, r: number, b: number): Layout =>
    ({ W: Math.round(pw + l + r), H: Math.round(ph + t + b), x: Math.round(l), y: Math.round(t), w: pw, h: ph });
  if (id && COLLAGES[id]) {
    const ar = COLLAGES[id].ar, long = Math.max(pw, ph);
    const W = Math.round(ar >= 1 ? long : Math.max(long * ar, 1080)), H = Math.round(W / ar);
    const [sx, sy, sw, sh] = slotRects(id, W, H)[0], k = Math.max(sw / pw, sh / ph);
    return { W, H, x: sx + (sw - pw * k) / 2, y: sy + (sh - ph * k) / 2, w: pw * k, h: ph * k };
  }
  if (id === 'thin') { const p = L * 0.03; return pad(p, p, p, p); }
  if (id === 'thick') { const p = L * 0.08; return pad(p, p, p, p); }
  if (id === 'polaroid') { const p = pw * 0.06; return pad(p, p, p, pw * 0.24); }
  if (id === 'card') { const p = L * 0.08; return pad(p, p, p, p); }
  if (id === 'film') { const p = ph * 0.1; return pad(pw * 0.03, p, pw * 0.03, p); }
  if (id?.startsWith('fit')) {
    const ar = id === 'fit11' ? 1 : id === 'fit45' ? 4 / 5 : 9 / 16;
    let W = pw, H = pw / ar;
    if (H < ph) { H = ph; W = ph * ar; }
    W = Math.round(W); H = Math.round(H);
    return { W, H, x: Math.round((W - pw) / 2), y: Math.round((H - ph) / 2), w: pw, h: ph };
  }
  return { W: pw, H: ph, x: 0, y: 0, w: pw, h: ph };
}

function drawFrame(ctx: CanvasRenderingContext2D, f: Frame | null, photo: CanvasImageSource, L: Layout, assets: Assets, guide: boolean) {
  const id = f?.id;
  if (f && id && COLLAGES[id]) {
    ctx.fillStyle = f.color; ctx.fillRect(0, 0, L.W, L.H);
    ctx.imageSmoothingQuality = 'high';
    slotRects(id, L.W, L.H).forEach(([x, y, w, h], i) => {
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      const cell = i ? assets.get(f.cells?.[i] ?? '') : null;
      if (i === 0) ctx.drawImage(photo, L.x, L.y, L.w, L.h);
      else if (cell) {
        const iw = cell.img.naturalWidth, ih = cell.img.naturalHeight, k = Math.max(w / iw, h / ih);
        ctx.drawImage(cell.img, x + (w - iw * k) / 2, y + (h - ih * k) / 2, iw * k, ih * k);
      } else if (guide) {
        ctx.fillStyle = '#3a3a3a'; ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#cfcfcf'; ctx.lineWidth = L.W * 0.008; ctx.lineCap = 'round';
        const r = Math.min(w, h) * 0.12, cx = x + w / 2, cy = y + h / 2;
        ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
      }
      ctx.restore();
    });
    return;
  }
  if (f && id !== 'cinema') {
    if (id === 'film') ctx.fillStyle = '#0d0d0d';
    else if (f.color === BLUR_BG) {
      // 캔버스 blur 필터는 사파리에서 동작하지 않아, 아주 작게 줄였다 키우는 방식으로 흐리게 만든다
      const t = document.createElement('canvas'); t.width = 24; t.height = Math.max(1, Math.round((24 * L.h) / L.w));
      t.getContext('2d')!.drawImage(photo, 0, 0, t.width, t.height);
      const k = Math.max(L.W / L.w, L.H / L.h) * 1.15;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(t, (L.W - L.w * k) / 2, (L.H - L.h * k) / 2, L.w * k, L.h * k);
      ctx.fillStyle = 'rgba(0,0,0,.18)';
    } else ctx.fillStyle = f.color;
    ctx.fillRect(0, 0, L.W, L.H);
  }
  if (id === 'card') {
    const r = Math.max(L.w, L.h) * 0.045;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = r * 1.2; ctx.shadowOffsetY = r * 0.35;
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, r); ctx.fill();
    ctx.restore(); ctx.save();
    ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, r); ctx.clip();
    ctx.drawImage(photo, L.x, L.y, L.w, L.h); ctx.restore();
  } else ctx.drawImage(photo, L.x, L.y, L.w, L.h);
  if (id === 'film') {
    const n = Math.max(6, Math.round(L.W / (L.y * 0.95))), hw = (L.W / n) * 0.5, hh = L.y * 0.46;
    ctx.fillStyle = '#f3f1ea';
    for (let i = 0; i < n; i++) for (const y of [L.y * 0.27, L.H - L.y * 0.27 - hh]) {
      ctx.beginPath(); ctx.roundRect((i + 0.25) * (L.W / n), y, hw, hh, hh * 0.2); ctx.fill();
    }
  } else if (id === 'cinema') {
    const bar = Math.min(L.H * 0.12, Math.max(L.H * 0.06, (L.H - L.W / 2.35) / 2));
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, L.W, bar); ctx.fillRect(0, L.H - bar, L.W, bar);
  }
}

/** 사진 + 템플릿 + 그림 + 레이어를 한 장으로 합친다 */
export function compose(target: HTMLCanvasElement, photo: HTMLCanvasElement, f: Frame | null, strokes: Stroke[], layers: Layer[], assets: Assets, guide = false): Layout {
  const L = frameLayout(f, photo.width, photo.height);
  target.width = L.W; target.height = L.H;
  const ctx = target.getContext('2d')!;
  drawFrame(ctx, f, photo, L, assets, guide);
  drawStrokes(ctx, L.W, L.H, strokes);
  drawLayers(ctx, L.W, L.H, layers, assets);
  return L;
}
