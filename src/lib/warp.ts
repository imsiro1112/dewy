/** 사진 변형. 좌표는 0~1, r·dx·dy는 긴 변 기준 */
export type Warp =
  | { k: 'push'; x: number; y: number; r: number; dx: number; dy: number }
  | { k: 'scale'; x: number; y: number; r: number; sx: number; sy: number };
export type Stretch = { from: number; amt: number } | null;

const fall = (t: number) => (t >= 1 ? 0 : (1 - t * t) ** 2);
/** 원래 위치 → 변형 후 위치 (세로 늘리기 전) */
export function forward(u: number, v: number, warps: Warp[], ax: number, ay: number): [number, number] {
  let x = u * ax, y = v * ay;
  for (const w of warps) {
    const cx = w.x * ax, cy = w.y * ay, f = fall(Math.hypot(x - cx, y - cy) / w.r);
    if (!f) continue;
    if (w.k === 'push') { x += w.dx * f; y += w.dy * f; }
    else { x += (x - cx) * w.sx * f; y += (y - cy) * w.sy * f; }
  }
  return [x / ax, y / ay];
}
/** 다리 길게: from 아래 구간을 늘린다. 결과 높이(원래=1) */
export const stretchHeight = (s: Stretch) => (s ? 1 + (1 - s.from) * (s.amt / 100) * 0.25 : 1);
/** 늘린 뒤의 세로 위치(0~1) → 늘리기 전 */
export function unstretch(v: number, s: Stretch) {
  if (!s) return v;
  const H = stretchHeight(s), y = v * H;
  return y <= s.from ? y : s.from + ((y - s.from) * (1 - s.from)) / (H - s.from);
}
/** 화면(변형 후) 좌표 → 원본 좌표 */
export function inverse(u: number, v: number, warps: Warp[], s: Stretch, ax: number, ay: number): [number, number] {
  const tv = unstretch(v, s);
  let x = u, y = tv;
  for (let i = 0; i < 8; i++) { const [fx, fy] = forward(x, y, warps, ax, ay); x += u - fx; y += tv - fy; }
  return [x, y];
}

const N = 160;
/** 격자를 구부려 사진을 다시 그린다 (WebGL) */
export function applyWarp(src: HTMLCanvasElement, warps: Warp[], stretch: Stretch): HTMLCanvasElement {
  const W = src.width, H = src.height, long = Math.max(W, H), ax = W / long, ay = H / long;
  const hk = stretchHeight(stretch), outH = Math.round(H * hk);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = outH;
  const gl = cv.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false })!;
  const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; attribute vec2 t; varying vec2 uv; void main(){ uv=t; gl_Position=vec4(p,0.0,1.0); }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision highp float; uniform sampler2D s; varying vec2 uv; void main(){ gl_FragColor=texture2D(s,uv); }'));
  gl.linkProgram(prog); gl.useProgram(prog);
  const rows: number[] = Array.from({ length: N + 1 }, (_, i) => i / N);
  if (stretch) rows.push(stretch.from);
  rows.sort((a, b) => a - b);
  const data = new Float32Array((N + 1) * rows.length * 4);
  let o = 0;
  for (const v of rows) for (let i = 0; i <= N; i++) {
    const u = i / N;
    let [x, y] = forward(u, v, warps, ax, ay);
    // 가장자리는 안쪽으로 당겨지지 않게 고정
    if (i === 0 || i === N) x = u;
    if (v === 0 || v === 1) y = v;
    if (stretch && y > stretch.from) y = stretch.from + (y - stretch.from) * ((hk - stretch.from) / (1 - stretch.from));
    data.set([x * 2 - 1, 1 - (y / hk) * 2, u, v], o); o += 4;
  }
  const idx = new Uint16Array(N * (rows.length - 1) * 6);
  let k = 0;
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + N + 1;
    idx.set([a, b, a + 1, a + 1, b, b + 1], k); k += 6;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  const ap = gl.getAttribLocation(prog, 'p'), at = gl.getAttribLocation(prog, 't');
  gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 16, 8);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [p, val] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, p, val);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.viewport(0, 0, W, outH);
  gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
  const out = document.createElement('canvas'); out.width = W; out.height = outH;
  out.getContext('2d')!.drawImage(cv, 0, 0);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return out;
}
