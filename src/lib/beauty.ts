import type { Analysis, Pt } from './vision';
import { applyWarp, type Stretch, type Warp } from './warp';
import type { Assets } from './layers';

export type Beauty = Record<BeautyKey, number> & { lipColor: string; blushColor: string; shadowColor: string };
export type BeautyKey =
  | 'smooth' | 'even' | 'texture' | 'bright' | 'tone'
  | 'slim' | 'chin' | 'cheek' | 'forehead' | 'eyes' | 'eyeGap' | 'nose' | 'mouth' | 'smile'
  | 'lip' | 'blush' | 'shadow' | 'brow' | 'light' | 'lift' | 'volume'
  | 'head' | 'jaw' | 'eyeY' | 'eyeTail' | 'noseLen' | 'philtrum' | 'lipThick' | 'dark' | 'nasolabial' | 'teeth' | 'eyeClear';
export const BEAUTY0: Beauty = {
  smooth: 0, even: 0, texture: 40, bright: 0, tone: 0, slim: 0, chin: 0, cheek: 0, forehead: 0, eyes: 0, eyeGap: 0, nose: 0, mouth: 0, smile: 0,
  lip: 0, blush: 0, shadow: 0, brow: 0, light: 0, lift: 0, volume: 0, lipColor: '#d2495a', blushColor: '#ff7d86', shadowColor: '#a8664f',
  head: 0, jaw: 0, eyeY: 0, eyeTail: 0, noseLen: 0, philtrum: 0, lipThick: 0, dark: 0, nasolabial: 0, teeth: 0, eyeClear: 0,
};
export const AUTO_BEAUTY: Partial<Beauty> = { smooth: 60, even: 45, texture: 35, bright: 30, slim: 18, eyes: 12, lip: 25, blush: 15 };
export const BEAUTY_GROUPS: { id: 'skin' | 'face' | 'makeup'; label: string; items: { key: BeautyKey; label: string; min: number }[] }[] = [
  { id: 'skin', label: '피부', items: [{ key: 'smooth', label: '매끈하게', min: 0 }, { key: 'even', label: '균일하게', min: 0 }, { key: 'texture', label: '피부결', min: 0 }, { key: 'bright', label: '밝게', min: -100 }, { key: 'tone', label: '피부 톤', min: -100 },
    { key: 'dark', label: '다크서클', min: 0 }, { key: 'nasolabial', label: '팔자주름', min: 0 }, { key: 'teeth', label: '치아 미백', min: 0 }, { key: 'eyeClear', label: '눈 선명', min: 0 }] },
  { id: 'face', label: '얼굴', items: [
    { key: 'lift', label: '리프팅', min: 0 }, { key: 'volume', label: '볼륨', min: 0 }, { key: 'slim', label: '갸름하게', min: -100 }, { key: 'chin', label: '턱 길이', min: -100 }, { key: 'cheek', label: '광대', min: -100 }, { key: 'forehead', label: '이마', min: -100 },
    { key: 'eyes', label: '눈 크기', min: -100 }, { key: 'eyeGap', label: '눈 사이', min: -100 }, { key: 'nose', label: '코 너비', min: -100 }, { key: 'mouth', label: '입 크기', min: -100 }, { key: 'smile', label: '입꼬리', min: -100 },
    { key: 'head', label: '머리 크기', min: -100 }, { key: 'jaw', label: 'V라인', min: -100 }, { key: 'eyeY', label: '눈 높이', min: -100 }, { key: 'eyeTail', label: '눈꼬리', min: -100 },
    { key: 'noseLen', label: '코 길이', min: -100 }, { key: 'philtrum', label: '인중', min: -100 }, { key: 'lipThick', label: '입술 두께', min: -100 }] },
  { id: 'makeup', label: '메이크업', items: [{ key: 'lip', label: '립', min: 0 }, { key: 'blush', label: '블러셔', min: 0 }, { key: 'shadow', label: '섀도', min: 0 }, { key: 'brow', label: '눈썹', min: 0 }, { key: 'light', label: '하이라이터', min: 0 }] },
];
export type Background = { mode: 'none' | 'blur' | 'color' | 'photo' | 'remove' | 'pattern'; color: string; amt: number; asset?: string; pattern?: string };
export const PATTERNS = [['grad', '그라데이션'], ['dots', '도트'], ['stripe', '줄무늬'], ['check', '체크'], ['heart', '하트']];
export const BG0: Background = { mode: 'none', color: '#ffffff', amt: 60 };

const LIP_O = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const LIP_I = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const EYE_L = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const EYE_R = [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382];
const BROW_L = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const BROW_R = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
const SHADOW_L = [33, 246, 161, 160, 159, 158, 157, 173, 133, 55, 65, 52, 53, 46];
const SHADOW_R = [263, 466, 388, 387, 386, 385, 384, 398, 362, 285, 295, 282, 283, 276];

const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
/** 사파리에서도 되는 흐림: 작게 줄였다가 다시 키운다 */
function soften(c: HTMLCanvasElement, px: number) {
  const k = 1 / Math.max(1, px);
  const s = mk(Math.round(c.width * k), Math.round(c.height * k)), sc = s.getContext('2d')!;
  sc.imageSmoothingQuality = 'high'; sc.drawImage(c, 0, 0, s.width, s.height);
  const o = mk(c.width, c.height), oc = o.getContext('2d')!;
  oc.imageSmoothingQuality = 'high'; oc.drawImage(s, 0, 0, o.width, o.height);
  return o;
}
function poly(ctx: CanvasRenderingContext2D, f: Pt[], ids: number[], W: number, H: number) {
  ids.forEach((i, n) => ctx[n ? 'lineTo' : 'moveTo'](f[i].x * W, f[i].y * H));
  ctx.closePath();
}
const faceWidth = (f: Pt[], W: number, H: number) => Math.hypot((f[454].x - f[234].x) * W, (f[454].y - f[234].y) * H);

/** 얼굴 보정 슬라이더 → 변형 목록 */
export function faceWarps(b: Beauty, an: Analysis | null, W: number, H: number): Warp[] {
  if (!an) return [];
  const out: Warp[] = [], long = Math.max(W, H);
  for (const f of an.faces) {
    const fw = faceWidth(f, W, H) / long;
    const mid = (a: number, c: number) => ({ x: (f[a].x + f[c].x) / 2, y: (f[a].y + f[c].y) / 2 });
    // 얼굴의 오른쪽·아래 방향 단위 벡터 (고개가 기울어도 맞게)
    const rx = (f[454].x - f[234].x) * W, ry = (f[454].y - f[234].y) * H, n = Math.hypot(rx, ry) || 1;
    const R = [rx / n, ry / n], D = [-ry / n, rx / n];
    const push = (p: Pt, r: number, side: number, down: number, amt: number) => {
      if (amt) out.push({ k: 'push', x: p.x, y: p.y, r: fw * r, dx: (R[0] * side + D[0] * down) * fw * amt, dy: (R[1] * side + D[1] * down) * fw * amt });
    };
    const scale = (p: Pt, r: number, sx: number, sy: number) => { if (sx || sy) out.push({ k: 'scale', x: p.x, y: p.y, r: fw * r, sx, sy }); };
    const v = (k: BeautyKey) => b[k] / 100;
    // 리프팅: 볼·턱선·입가를 위쪽 바깥으로 살짝 당긴다
    for (const [i, s] of [[205, -1], [425, 1]]) push(f[i], 0.32, s * 0.35, -1, v('lift') * 0.035);
    for (const [i, s] of [[172, 1], [397, -1]]) push(f[i], 0.3, s * 0.4, -1, v('lift') * 0.04);
    for (const [i, s] of [[61, -1], [291, 1]]) push(f[i], 0.16, s * 0.3, -1, v('lift') * 0.018);
    for (const [i, s] of [[172, 1], [397, -1]]) push(f[i], 0.42, s, -0.25, v('slim') * 0.075);
    push(f[152], 0.38, 0, 1, v('chin') * 0.07);
    for (const [i, s] of [[234, 1], [454, -1]]) push(f[i], 0.34, s, 0, v('cheek') * 0.055);
    push(f[10], 0.5, 0, -1, v('forehead') * 0.06);
    const le = mid(33, 133), re = mid(362, 263);
    for (const e of [le, re]) scale(e, 0.2, v('eyes') * 0.3, v('eyes') * 0.3);
    push(le, 0.22, -1, 0, v('eyeGap') * 0.035); push(re, 0.22, 1, 0, v('eyeGap') * 0.035);
    scale(mid(129, 358), 0.2, v('nose') * 0.28, 0);
    scale(mid(13, 14), 0.26, v('mouth') * 0.2, v('mouth') * 0.2);
    for (const i of [61, 291]) push(f[i], 0.14, 0, -1, v('smile') * 0.035);
    scale(f[1], 1.35, v('head') * 0.13, v('head') * 0.13);
    for (const [i, s] of [[150, 1], [379, -1]]) push(f[i], 0.3, s, -0.3, v('jaw') * 0.06);
    for (const e of [le, re]) push(e, 0.24, 0, -1, v('eyeY') * 0.03);
    for (const i of [33, 263]) push(f[i], 0.13, 0, -1, v('eyeTail') * 0.03);
    push(f[4], 0.22, 0, 1, v('noseLen') * 0.035);
    push(f[0], 0.18, 0, 1, v('philtrum') * 0.03);
    scale(mid(13, 14), 0.2, 0, v('lipThick') * 0.28);
  }
  return out;
}

const SKIN_FS = `precision highp float; uniform sampler2D img; uniform sampler2D mask; uniform vec2 step_;
uniform float smooth_, even_, keep, bright, tone; varying vec2 uv;
void main(){
  vec4 o = texture2D(img,uv); float m = texture2D(mask,uv).a; vec3 c = o.rgb;
  if (m > 0.003) {
    vec3 sum = c; float ws = 1.0;
    for (int i = 0; i < 24; i++) {
      float fi = float(i), a = fi*2.39996, r = sqrt((fi+1.0)/24.0);
      vec3 s = texture2D(img, uv + vec2(cos(a),sin(a))*r*step_).rgb;
      vec3 d = s - o.rgb; float w = exp(-dot(d,d)*38.0) * (1.0 - r*0.5);
      sum += s*w; ws += w;
    }
    vec3 bl = sum/ws;
    c = mix(c, bl + (o.rgb - bl)*keep*0.45, m*smooth_);
    if (even_ > 0.0) {
      // 넓은 범위의 피부 평균색에 맞춰 붉은기와 얼룩을 고르게 한다
      vec3 avg = bl; float wa = 1.0;
      for (int i = 0; i < 24; i++) {
        float fi = float(i), a = fi*2.39996, r = sqrt((fi+1.0)/24.0);
        vec2 p = uv + vec2(cos(a),sin(a))*r*step_*4.0;
        vec3 s = texture2D(img, p).rgb; vec3 d = s - bl;
        float w = texture2D(mask, p).a * exp(-dot(d,d)*7.0);
        avg += s*w; wa += w;
      }
      avg /= wa;
      vec3 lw = vec3(0.2126,0.7152,0.0722);
      float y = dot(c,lw), ay = dot(avg,lw);
      vec3 chroma = mix(c - y, avg - ay, even_*0.85*m);
      y += (ay - dot(bl,lw))*0.55*even_*m;
      c = y + chroma;
    }
    c = mix(c, 1.0-(1.0-c)*(1.0-c*0.5-0.05), m*max(bright,0.0));
    c *= 1.0 + min(bright,0.0)*0.22*m;
    c.r *= 1.0 + tone*0.07*m; c.b *= 1.0 - tone*0.09*m;
  }
  gl_FragColor = vec4(clamp(c,0.0,1.0), o.a);
}`;
function skinPass(src: HTMLCanvasElement, mask: HTMLCanvasElement, b: Beauty, radius: number): HTMLCanvasElement {
  const cv = mk(src.width, src.height);
  const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false })!;
  const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const p = gl.createProgram()!;
  gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 uv; void main(){ uv=vec2(a.x*0.5+0.5, 0.5-a.y*0.5); gl_Position=vec4(a,0.0,1.0); }'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, SKIN_FS));
  gl.linkProgram(p); gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  [src, mask].forEach((im, i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
  });
  const u = (n: string) => gl.getUniformLocation(p, n);
  gl.uniform1i(u('img'), 0); gl.uniform1i(u('mask'), 1);
  gl.uniform2f(u('step_'), radius / src.width, radius / src.height);
  gl.uniform1f(u('smooth_'), Math.pow(b.smooth / 100, 0.65)); gl.uniform1f(u('even_'), b.even / 100); gl.uniform1f(u('keep'), b.texture / 100);
  gl.uniform1f(u('bright'), b.bright / 100); gl.uniform1f(u('tone'), b.tone / 100);
  gl.viewport(0, 0, cv.width, cv.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  const out = mk(cv.width, cv.height); out.getContext('2d')!.drawImage(cv, 0, 0);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return out;
}
/** 피부 마스크에서 눈·눈썹·입술은 뺀다 */
function skinMask(an: Analysis): HTMLCanvasElement {
  const c = mk(an.skin.width, an.skin.height), ctx = c.getContext('2d')!;
  ctx.drawImage(an.skin, 0, 0);
  const holes = mk(c.width, c.height), h = holes.getContext('2d')!;
  h.fillStyle = h.strokeStyle = '#000'; h.lineJoin = 'round';
  for (const f of an.faces) {
    h.lineWidth = faceWidth(f, c.width, c.height) * 0.025;
    for (const ids of [EYE_L, EYE_R, BROW_L, BROW_R, LIP_O]) { h.beginPath(); poly(h, f, ids, c.width, c.height); h.fill(); h.stroke(); }
  }
  ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(soften(holes, 3), 0, 0);
  return c;
}

/** 치아 미백: 입 안쪽의 밝은 부분만 노란기를 빼고 밝게 */
function whiten(cv: HTMLCanvasElement, f: Pt[], amt: number, x0: number, y0: number, bw: number, bh: number) {
  const m = mk(bw, bh), mc = m.getContext('2d')!;
  mc.translate(-x0, -y0); mc.beginPath(); poly(mc, f, LIP_I, cv.width, cv.height); mc.fill();
  const ctx = cv.getContext('2d')!, img = ctx.getImageData(x0, y0, bw, bh), d = img.data, a = mc.getImageData(0, 0, bw, bh).data;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    const k = (a[i + 3] / 255) * amt * Math.max(0, Math.min(1, (y - 70) / 60)) * (d[i] - d[i + 1] > 55 ? 0 : 1);
    if (!k) continue;
    for (let c = 0; c < 3; c++) d[i + c] += (y - d[i + c]) * 0.65 * k + 24 * k;
  }
  ctx.putImageData(img, x0, y0);
}

function makeup(cv: HTMLCanvasElement, an: Analysis, b: Beauty) {
  const ctx = cv.getContext('2d')!, W = cv.width, H = cv.height;
  for (const f of an.faces) {
    const fw = faceWidth(f, W, H);
    // 얼굴 주변만 따로 그려 흐린 뒤 합성
    const x0 = Math.max(0, Math.floor(f[234].x * W - fw * 0.3)), y0 = Math.max(0, Math.floor(f[10].y * H - fw * 0.3));
    const bw = Math.min(W - x0, Math.ceil(fw * 1.6)), bh = Math.min(H - y0, Math.ceil(fw * 2));
    const paint = (blur: number, mode: GlobalCompositeOperation, alpha: number, draw: (c: CanvasRenderingContext2D) => void) => {
      if (alpha <= 0 || bw <= 0 || bh <= 0) return;
      const l = mk(bw, bh), lc = l.getContext('2d')!; lc.translate(-x0, -y0); draw(lc);
      ctx.save(); ctx.globalCompositeOperation = mode; ctx.globalAlpha = alpha; ctx.drawImage(soften(l, blur), x0, y0); ctx.restore();
    };
    const fill = (color: string, sets: number[][], rule?: CanvasFillRule) => (c: CanvasRenderingContext2D) => { c.fillStyle = color; c.beginPath(); for (const s of sets) poly(c, f, s, W, H); c.fill(rule); };
    const blob = (color: string, at: number[], r: number, sy = 1) => (c: CanvasRenderingContext2D) => {
      for (const i of at) {
        c.save(); c.translate(f[i].x * W, f[i].y * H); c.scale(1, sy);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, fw * r); g.addColorStop(0, color); g.addColorStop(1, color + '00');
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, fw * r, 0, Math.PI * 2); c.fill(); c.restore();
      }
    };
    const lips = fill(b.lipColor, [LIP_O, LIP_I], 'evenodd');
    paint(fw * 0.008, 'multiply', (b.lip / 100) * 0.55, lips);
    paint(fw * 0.008, 'soft-light', (b.lip / 100) * 0.7, lips);
    paint(2, 'multiply', (b.blush / 100) * 0.42, blob(b.blushColor, [205, 425], 0.19, 0.75));
    paint(fw * 0.03, 'multiply', (b.shadow / 100) * 0.4, fill(b.shadowColor, [SHADOW_L, SHADOW_R]));
    paint(fw * 0.015, 'multiply', (b.brow / 100) * 0.55, fill('#4a352c', [BROW_L, BROW_R]));
    // 볼륨: 이마·앞볼·콧대·턱끝·애교살은 밝게, 광대 아래와 콧방울 옆은 살짝 어둡게
    paint(fw * 0.02, 'soft-light', (b.volume / 100) * 0.95, (c) => { blob('#ffffff', [151], 0.2, 0.65)(c); blob('#ffffff', [205, 425], 0.14, 0.8)(c); blob('#ffffff', [6, 197, 5], 0.05, 1.9)(c); blob('#ffffff', [199], 0.1, 0.7)(c); blob('#ffffff', [23, 253], 0.085, 0.4)(c); });
    paint(fw * 0.03, 'soft-light', (b.volume / 100) * 0.75, blob('#3a2418', [132, 361, 209, 429], 0.11, 1.3));
    paint(fw * 0.025, 'soft-light', b.dark / 100, blob('#ffe0cc', [230, 450], 0.13, 0.55));
    paint(fw * 0.02, 'screen', (b.dark / 100) * 0.16, blob('#ffd2bc', [230, 450], 0.12, 0.5));
    paint(fw * 0.02, 'screen', (b.nasolabial / 100) * 0.2, blob('#ffdccb', [206, 426, 92, 322], 0.07, 1.6));
    if (b.eyeClear) {
      const l = mk(cv.width, cv.height), lc = l.getContext('2d')!;
      fill('#000', [EYE_L, EYE_R])(lc); lc.globalCompositeOperation = 'source-in'; lc.drawImage(cv, 0, 0);
      const k = b.eyeClear / 100;
      ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = k * 0.85; ctx.drawImage(l, 0, 0);
      ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = k * 0.12; ctx.drawImage(l, 0, 0); ctx.restore();
    }
    if (b.teeth && bw > 0 && bh > 0) whiten(cv, f, b.teeth / 100, x0, y0, bw, bh);
    paint(2, 'soft-light', (b.light / 100) * 0.9, (c) => { blob('#ffffff', [168, 197], 0.07, 1.8)(c); blob('#ffffff', [151], 0.16, 0.7)(c); blob('#ffffff', [50, 280], 0.12, 0.6)(c); });
  }
}

function drawPattern(ctx: CanvasRenderingContext2D, W: number, H: number, color: string, kind: string) {
  ctx.fillStyle = color; ctx.fillRect(0, 0, W, H);
  const n = parseInt(color.slice(1), 16), dark = ((n >> 16) & 255) * 0.2126 + ((n >> 8) & 255) * 0.7152 + (n & 255) * 0.0722 < 150;
  const ink = dark ? 'rgba(255,255,255,.4)' : 'rgba(0,0,0,.12)', u = Math.max(W, H) / 18;
  ctx.fillStyle = ink;
  if (kind === 'grad') {
    const g = ctx.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.22)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); return;
  }
  if (kind === 'stripe') { for (let x = 0; x < W; x += u) ctx.fillRect(x, 0, u / 2, H); return; }
  if (kind === 'check') { for (let x = 0; x < W; x += u) ctx.fillRect(x, 0, u / 2, H); for (let y = 0; y < H; y += u) ctx.fillRect(0, y, W, u / 2); return; }
  ctx.font = `${u * 0.6}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let j = 0; j * u < H + u; j++) for (let i = 0; i * u < W + u; i++) {
    const x = i * u + (j % 2 ? u / 2 : 0), y = j * u;
    if (kind === 'heart') ctx.fillText('♥', x, y);
    else { ctx.beginPath(); ctx.arc(x, y, u * 0.17, 0, Math.PI * 2); ctx.fill(); }
  }
}

function background(img: HTMLCanvasElement, person: HTMLCanvasElement, bg: Background, assets: Assets): HTMLCanvasElement {
  const W = img.width, H = img.height, out = mk(W, H), ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const cut = mk(W, H), cc = cut.getContext('2d')!;
  cc.drawImage(img, 0, 0); cc.globalCompositeOperation = 'destination-in'; cc.drawImage(person, 0, 0, W, H);
  if (bg.mode === 'color') { ctx.fillStyle = bg.color; ctx.fillRect(0, 0, W, H); }
  else if (bg.mode === 'pattern') drawPattern(ctx, W, H, bg.color, bg.pattern ?? 'grad');
  else if (bg.mode === 'photo') {
    const a = bg.asset ? assets.get(bg.asset) : null;
    if (!a) return img;
    const iw = a.img.naturalWidth, ih = a.img.naturalHeight, k = Math.max(W / iw, H / ih);
    ctx.drawImage(a.img, (W - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k);
  } else if (bg.mode === 'blur') {
    // 인물을 뺀 배경만 흐리게 해서 가장자리에 인물 색이 번지지 않게 한다
    const only = mk(W, H), oc = only.getContext('2d')!;
    oc.drawImage(img, 0, 0); oc.globalCompositeOperation = 'destination-out'; oc.drawImage(person, 0, 0, W, H);
    const px = 2 + (bg.amt / 100) * (Math.max(W, H) / 45);
    ctx.drawImage(soften(img, px), 0, 0); ctx.drawImage(soften(only, px), 0, 0);
  }
  ctx.drawImage(cut, 0, 0);
  return out;
}

export type BeautyInput = { beauty: Beauty; warps: Warp[]; stretch: Stretch; bg: Background };
export const beautyActive = (s: BeautyInput) =>
  s.warps.length > 0 || !!s.stretch?.amt || s.bg.mode !== 'none' || (Object.keys(BEAUTY0) as (keyof Beauty)[]).some((k) => typeof BEAUTY0[k] === 'number' && k !== 'texture' && s.beauty[k] !== BEAUTY0[k]);
export const needsAnalysis = (s: BeautyInput) => s.bg.mode !== 'none' || beautyActive({ ...s, warps: [], stretch: null });

/** 피부 → 메이크업 → 변형 → 배경 순서로 적용 */
export function beautify(src: CanvasImageSource, w: number, h: number, maxSide: number, s: BeautyInput, an: Analysis | null, assets: Assets): HTMLCanvasElement {
  const k = Math.min(1, maxSide / Math.max(w, h));
  let cv = mk(Math.round(w * k), Math.round(h * k));
  const c = cv.getContext('2d')!; c.imageSmoothingQuality = 'high'; c.drawImage(src, 0, 0, cv.width, cv.height);
  const b = s.beauty;
  if (an && (b.smooth || b.even || b.bright || b.tone)) {
    const fw = an.faces.length ? Math.max(...an.faces.map((f) => faceWidth(f, cv.width, cv.height))) : Math.max(cv.width, cv.height) / 3;
    cv = skinPass(cv, skinMask(an), b, fw * 0.045);
  }
  if (an) makeup(cv, an, b);
  const warps = [...faceWarps(b, an, cv.width, cv.height), ...s.warps];
  const warped = warps.length > 0 || !!s.stretch?.amt;
  if (warped) cv = applyWarp(cv, warps, s.stretch);
  if (an && s.bg.mode !== 'none') cv = background(cv, warped ? applyWarp(an.person, warps, s.stretch) : an.person, s.bg, assets);
  return cv;
}
