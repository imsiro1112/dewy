export const PARAM_KEYS = [
  'brightness', 'brilliance', 'contrast', 'saturation', 'vibrance', 'sharpen', 'clarity', 'blur',
  'highlights', 'shadows', 'dehaze', 'temperature', 'tint', 'vignette', 'grain', 'lux', 'detail',
] as const;
export type ParamKey = (typeof PARAM_KEYS)[number];
export type Params = Record<ParamKey, number>;
export const ZERO: Params = Object.fromEntries(PARAM_KEYS.map((k) => [k, 0])) as Params;

/** 필터 한 벌: a=[노출, 대비, 채도, 페이드] b=[온도, 틴트, 흑백, 색 선명도] s/h=그림자·하이라이트 색 */
export type Look = { a: number[]; b: number[]; s?: number[]; h?: number[] };
export type Curve = { m: number[]; r: number[]; g: number[]; b: number[] };
export type Split = { sh: number; sa: number; hh: number; ha: number };
export const LINE = [0, 0.25, 0.5, 0.75, 1];
export const CURVE0: Curve = { m: LINE, r: LINE, g: LINE, b: LINE };
export const SPLIT0: Split = { sh: 220, sa: 0, hh: 40, ha: 0 };
export const HSL0: number[] = new Array(24).fill(0);
import { matchAt, type Match } from '../lib/match';
export type Light = { x: number; y: number; r: number; amt: number; dim: number; color: string };
export type RenderInput = {
  light?: Light | null;
  match?: Match | null; matchAmt?: number;
  params: Params; hsl: number[]; curve: Curve; split: Split;
  look: Look | null; lookAmt: number; fx: number; fxAmt: number;
};
export const NEUTRAL: RenderInput = { params: ZERO, hsl: HSL0, curve: CURVE0, split: SPLIT0, look: null, lookAmt: 0, fx: 0, fxAmt: 0 };

/** HSL 색 영역: [중심 색상(0~1), 폭] — 빨강 주황 노랑 초록 청록 파랑 보라 자홍 */
const BANDS = [0, 0.09, 30 / 360, 0.07, 60 / 360, 0.09, 120 / 360, 0.16, 180 / 360, 0.13, 235 / 360, 0.13, 280 / 360, 0.1, 320 / 360, 0.1];

const VS = `attribute vec2 p; varying vec2 uv;
void main(){ uv = p*0.5+0.5; gl_Position = vec4(p,0.0,1.0); }`;

const FS_BLUR = `precision highp float; uniform sampler2D t; uniform vec2 d; varying vec2 uv;
void main(){
  vec4 c = texture2D(t,uv)*0.227027;
  c += (texture2D(t,uv+d*1.3846)+texture2D(t,uv-d*1.3846))*0.316216;
  c += (texture2D(t,uv+d*3.2308)+texture2D(t,uv-d*3.2308))*0.070270;
  gl_FragColor = c;
}`;

const FS_MAIN = `precision highp float;
uniform sampler2D src; uniform sampler2D blurTex; uniform sampler2D lut;
uniform vec2 texel; uniform vec2 grainRes;
uniform float brightness, brilliance, contrast, saturation, vibrance, sharpen, clarity, blur,
  highlights, shadows, dehaze, temperature, tint, vignette, grain, lux, detail;
uniform vec3 hsl[8]; uniform vec2 hb[8]; uniform float hslOn;
uniform vec3 splitS; uniform vec3 splitH;
uniform vec4 lkA; uniform vec4 lkB; uniform vec3 lkS; uniform vec3 lkH; uniform float lkAmt;
uniform int fx; uniform float fxAmt;
uniform vec4 lt; uniform vec3 ltColor; uniform float ltDim; uniform vec2 ltAsp;
varying vec2 uv;
float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec3 rgb2hsv(vec3 c){
  vec4 K = vec4(0.0,-1.0/3.0,2.0/3.0,-1.0);
  vec4 p = mix(vec4(c.bg,K.wz), vec4(c.gb,K.xy), step(c.b,c.g));
  vec4 q = mix(vec4(p.xyw,c.r), vec4(c.r,p.yzx), step(p.x,c.r));
  float d = q.x - min(q.w,q.y);
  return vec3(abs(q.z+(q.w-q.y)/(6.0*d+1e-10)), d/(q.x+1e-10), q.x);
}
vec3 hsv2rgb(vec3 c){
  vec3 p = abs(fract(c.xxx+vec3(1.0,2.0/3.0,1.0/3.0))*6.0-3.0);
  return c.z*mix(vec3(1.0), clamp(p-1.0,0.0,1.0), c.y);
}
vec3 grade(vec3 c){
  c = max(c, 0.0);
  c *= pow(2.0, brightness*0.9);
  float l = max(luma(c), 1e-4);
  c *= pow(l, exp(-brilliance*0.5)) / l;
  l = luma(c);
  float hm = smoothstep(0.35,1.0,l);
  float sm = 1.0 - smoothstep(0.0,0.6,l);
  c *= 1.0 + highlights*0.4*hm;
  c = mix(c, pow(max(c,0.0), vec3(exp(-shadows*0.6))), sm);
  c = (c-0.5)*(1.0+contrast*0.6)+0.5;
  c = (c - dehaze*0.10) / (1.0 - dehaze*0.16);
  c.r *= 1.0 + temperature*0.18; c.b *= 1.0 - temperature*0.18;
  c.g *= 1.0 - tint*0.12; c.rb *= 1.0 + tint*0.06;
  l = luma(c);
  c = mix(vec3(l), c, 1.0+saturation+dehaze*0.15);
  float sat = max(c.r,max(c.g,c.b)) - min(c.r,min(c.g,c.b));
  c = mix(vec3(l), c, 1.0 + vibrance*(1.0-clamp(sat,0.0,1.0)));
  c = clamp(c, 0.0, 1.0);
  if (lux > 0.0) {
    c = mix(c, pow(c, vec3(0.78)), (1.0 - smoothstep(0.0,0.6,luma(c)))*lux);
    c = mix(c, c*c*(3.0-2.0*c), 0.45*lux);
    c = clamp(mix(vec3(luma(c)), c, 1.0 + 0.22*lux), 0.0, 1.0);
  }
  if (hslOn > 0.5) {
    vec3 h = rgb2hsv(c);
    float sw = smoothstep(0.04,0.22,h.y), dh = 0.0, ds = 0.0, dl = 0.0;
    for (int i = 0; i < 8; i++) {
      float d = abs(h.x-hb[i].x); d = min(d, 1.0-d);
      float w = max(0.0, 1.0-d/hb[i].y)*sw;
      dh += w*hsl[i].x; ds += w*hsl[i].y; dl += w*hsl[i].z;
    }
    h.x = fract(h.x + dh*0.07);
    h.y = clamp(h.y*(1.0+ds), 0.0, 1.0);
    h.z = clamp(h.z*(1.0+dl*0.5), 0.0, 1.0);
    c = hsv2rgb(h);
  }
  c = vec3(texture2D(lut, vec2(c.r*0.99609+0.00195,0.5)).r, texture2D(lut, vec2(c.g*0.99609+0.00195,0.5)).g, texture2D(lut, vec2(c.b*0.99609+0.00195,0.5)).b);
  l = luma(c);
  c += splitS*(1.0-smoothstep(0.0,0.7,l)) + splitH*smoothstep(0.3,1.0,l);
  if (lkAmt > 0.0) {
    vec3 f = c * pow(2.0, lkA.x);
    f = (f-0.5)*(1.0+lkA.y)+0.5;
    f.r *= 1.0 + lkB.x*0.18; f.b *= 1.0 - lkB.x*0.18;
    f.g *= 1.0 - lkB.y*0.12; f.rb *= 1.0 + lkB.y*0.06;
    float fl = luma(f);
    f = mix(vec3(fl), f, 1.0+lkA.z);
    float fs = max(f.r,max(f.g,f.b)) - min(f.r,min(f.g,f.b));
    f = mix(vec3(fl), f, 1.0 + lkB.w*(1.0-clamp(fs,0.0,1.0)));
    f = mix(f, vec3(luma(f)), lkB.z);
    f = f*(1.0-0.2*lkA.w) + 0.13*lkA.w;
    fl = luma(f);
    f += lkS*(1.0-smoothstep(0.0,0.7,fl)) + lkH*smoothstep(0.3,1.0,fl);
    c = mix(c, clamp(f,0.0,1.0), lkAmt);
  }
  return c;
}
vec3 base(vec2 p){
  vec3 c = texture2D(src,p).rgb;
  if (sharpen > 0.0) {
    vec3 n = texture2D(src,p+vec2(texel.x,0.0)).rgb + texture2D(src,p-vec2(texel.x,0.0)).rgb
           + texture2D(src,p+vec2(0.0,texel.y)).rgb + texture2D(src,p-vec2(0.0,texel.y)).rgb;
    c += (c - n*0.25) * sharpen * 1.6;
  }
  if (detail != 0.0) {
    vec2 t = texel*2.5;
    vec3 m = (texture2D(src,p+t).rgb + texture2D(src,p-t).rgb + texture2D(src,p+vec2(t.x,-t.y)).rgb + texture2D(src,p+vec2(-t.x,t.y)).rgb)*0.25;
    c += (texture2D(src,p).rgb - m) * detail * 1.1;
  }
  if (clarity != 0.0) c += (c - texture2D(blurTex,p).rgb) * clarity * 0.8;
  if (blur > 0.0) c = mix(c, texture2D(blurTex,p).rgb, smoothstep(0.0,0.2,blur));
  return c;
}
vec3 screen(vec3 a, vec3 b){ return 1.0-(1.0-a)*(1.0-clamp(b,0.0,1.0)); }
void main(){
  vec3 c = grade(base(uv));
  float a = fxAmt, g2 = grain;
  float dc = length(uv-0.5);
  if (fx > 0) {
    vec3 g = vec3(0.0);
    if (fx <= 3 || fx == 9 || fx == 10) g = grade(texture2D(blurTex,uv).rgb);
    if (fx == 1) c = screen(c, g*0.6*a);
    else if (fx == 2) { c = mix(c, max(c,g), 0.75*a); c = (c-0.5)*(1.0-0.12*a)+0.5+0.04*a; }
    else if (fx == 3) { c = screen(c, g*0.5*a); c += vec3(0.04,0.0,0.03)*a; float l = luma(c); c = mix(vec3(l),c,1.0+0.15*a); }
    else if (fx == 4) { float m = 1.0-smoothstep(0.1,0.7,dc); c *= 1.0 + a*(0.32*m-0.3*(1.0-m)); c = (c-0.5)*(1.0+0.2*a)+0.5; c.b += 0.02*a; }
    else if (fx == 5) { c = c*(1.0-0.12*a)+0.08*a; c.r *= 1.0+0.07*a; c.b *= 1.0-0.07*a; c += vec3(1.0,0.45,0.15)*pow(1.0-uv.x,5.0)*0.4*a; g2 += 0.4*a; }
    else if (fx == 6) { c = screen(c, vec3(1.0,0.5,0.2)*pow(max(0.0,1.0-length(uv-vec2(0.0,0.7))*1.1),2.0)*a + vec3(0.9,0.2,0.5)*pow(max(0.0,1.0-length(uv-vec2(1.0,0.1))*1.3),2.0)*a*0.7); }
    else if (fx == 7) { vec2 o = vec2(0.008*a,0.0); c.r = grade(texture2D(src,uv+o).rgb).r; c.b = grade(texture2D(src,uv-o).rgb).b; }
    else if (fx == 8) { vec2 o = vec2(0.004*a,0.0); c.r = grade(texture2D(src,uv+o).rgb).r; c.b = grade(texture2D(src,uv-o).rgb).b;
      c *= 1.0 - 0.14*a*step(0.5, fract(uv.y*grainRes.y/5.0)); float l = luma(c); c = mix(c, vec3(l), 0.25*a); c = c*(1.0-0.08*a)+0.05*a; g2 += 0.2*a; }
    else if (fx == 9) { c = mix(c, g, smoothstep(0.1,0.4,abs(uv.y-0.5))*a); float l = luma(c); c = mix(vec3(l),c,1.0+0.2*a); }
    else if (fx == 10) c = mix(c, g, smoothstep(0.18,0.55,dc)*a);
    else if (fx == 11) { vec3 acc = vec3(0.0); for (int i = 0; i < 10; i++) { acc += grade(texture2D(src,(uv-0.5)*(1.0-0.14*a*float(i)/10.0)+0.5).rgb); } c = mix(c, acc*0.1, smoothstep(0.05,0.45,dc)); }
    else if (fx == 12) { float l = luma(c); c = mix(c, mix(vec3(0.16,0.06,0.42), vec3(1.0,0.78,0.62), l), a); }
  }
  if (lt.w > 0.0 || ltDim > 0.0) {
    float d = length((vec2(uv.x, 1.0-uv.y) - lt.xy)*ltAsp) / max(lt.z, 0.05);
    float f = exp(-d*d*2.2);
    c *= 1.0 - ltDim*0.55*(1.0-f);
    c = screen(c, ltColor*f*lt.w*0.7);
    c *= 1.0 + f*lt.w*0.12*ltColor;
  }
  c *= 1.0 - vignette*smoothstep(0.3,1.0,dc*1.4142)*0.75;
  c += (hash(floor(uv*grainRes)) - 0.5) * g2 * 0.28;
  gl_FragColor = vec4(clamp(c,0.0,1.0), texture2D(src,uv).a);
}`;

/** 5개 점을 부드럽게 잇는 곡선 값 */
export function curveAt(pts: number[], x: number): number {
  const t = Math.max(0, Math.min(0.9999, x)) * 4, i = Math.floor(t), f = t - i;
  const p = (k: number) => pts[Math.max(0, Math.min(4, k))];
  const p0 = p(i - 1), p1 = p(i), p2 = p(i + 1), p3 = p(i + 2);
  const v = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
  return Math.max(0, Math.min(1, v));
}
function hueRgb(h: number): number[] {
  const f = (n: number) => { const k = (n + h / 60) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}
/** 색상각 + 강도 → 밝기에 영향이 없는 색 오프셋 */
function tone(h: number, amt: number): number[] {
  const c = hueRgb(h), l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v) => (v - l) * amt * 0.25);
}

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };

export class Renderer {
  gl: WebGLRenderingContext;
  maxTex: number;
  private blurP: Prog;
  private mainP: Prog;
  private srcTex: WebGLTexture | null = null;
  private lutTex: WebGLTexture;
  private lutKey = '';
  private fbo: { fb: WebGLFramebuffer; tex: WebGLTexture }[] = [];
  private bw = 1; private bh = 1;
  ready = false;

  constructor(public canvas: HTMLCanvasElement, preserve = false) {
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: preserve, alpha: true, antialias: false, premultipliedAlpha: false });
    if (!gl) throw new Error('WebGL을 사용할 수 없습니다');
    this.gl = gl;
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.blurP = this.program(FS_BLUR, ['t', 'd']);
    this.mainP = this.program(FS_MAIN, ['src', 'blurTex', 'lut', 'texel', 'grainRes', 'hsl[0]', 'hb[0]', 'hslOn', 'splitS', 'splitH',
      'lkA', 'lkB', 'lkS', 'lkH', 'lkAmt', 'fx', 'fxAmt', 'lt', 'ltColor', 'ltDim', 'ltAsp', ...PARAM_KEYS]);
    this.lutTex = this.tex();
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  private program(fs: string, names: string[]): Prog {
    const gl = this.gl;
    const mk = (type: number, s: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
      return sh;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'p');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    const u: Prog['u'] = {};
    for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }

  private tex(): WebGLTexture {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  setSource(src: HTMLCanvasElement) {
    const gl = this.gl;
    this.canvas.width = src.width; this.canvas.height = src.height;
    gl.activeTexture(gl.TEXTURE0);
    if (this.srcTex) gl.deleteTexture(this.srcTex);
    this.srcTex = this.tex();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    for (const f of this.fbo) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.tex); }
    const k = Math.min(1, 1024 / Math.max(src.width, src.height));
    this.bw = Math.max(1, Math.round(src.width * k)); this.bh = Math.max(1, Math.round(src.height * k));
    this.fbo = [0, 1].map(() => {
      const tex = this.tex();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.bw, this.bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fb = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { fb, tex };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.ready = true;
  }

  private setLut(c: Curve, m: Match | null, amt: number) {
    const key = JSON.stringify([c, m, amt]);
    if (key === this.lutKey) return;
    this.lutKey = key;
    const d = new Uint8Array(256 * 4);
    const through = (t: number[] | undefined, v: number) => (t ? v + (matchAt(t, v) - v) * amt : v);
    for (let i = 0; i < 256; i++) {
      const x = i / 255;
      d[i * 4] = Math.round(through(m?.r, curveAt(c.m, curveAt(c.r, x))) * 255);
      d[i * 4 + 1] = Math.round(through(m?.g, curveAt(c.m, curveAt(c.g, x))) * 255);
      d[i * 4 + 2] = Math.round(through(m?.b, curveAt(c.m, curveAt(c.b, x))) * 255);
      d[i * 4 + 3] = 255;
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
  }

  render(inp: RenderInput) {
    if (!this.ready) return;
    const gl = this.gl, w = this.canvas.width, h = this.canvas.height, p = inp.params;
    const fxBlur = [1, 2, 3, 9, 10].includes(inp.fx) && inp.fxAmt > 0;
    const need = Math.max(p.blur, p.clarity !== 0 ? 45 : 0, fxBlur ? ([9, 10].includes(inp.fx) ? 70 : 50) : 0);
    gl.activeTexture(gl.TEXTURE2);
    const mAmt = (inp.matchAmt ?? 0) / 100;
    this.setLut(inp.curve, inp.match ?? null, mAmt);
    gl.activeTexture(gl.TEXTURE0);
    if (need > 0) {
      gl.useProgram(this.blurP.p);
      gl.uniform1i(this.blurP.u.t, 0);
      gl.viewport(0, 0, this.bw, this.bh);
      const step = (0.3 + (need / 100) * 4) * (Math.max(this.bw, this.bh) / 1024);
      for (let i = 0; i < 3; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[0].fb);
        gl.bindTexture(gl.TEXTURE_2D, i === 0 ? this.srcTex : this.fbo[1].tex);
        gl.uniform2f(this.blurP.u.d, step / this.bw, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[1].fb);
        gl.bindTexture(gl.TEXTURE_2D, this.fbo[0].tex);
        gl.uniform2f(this.blurP.u.d, 0, step / this.bh);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    const m = this.mainP;
    gl.useProgram(m.p);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.fbo[1].tex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.uniform1i(m.u.src, 0); gl.uniform1i(m.u.blurTex, 1); gl.uniform1i(m.u.lut, 2);
    const long = Math.max(w, h), o = Math.max(0.75, long / 1800);
    gl.uniform2f(m.u.texel, o / w, o / h);
    gl.uniform2f(m.u.grainRes, (1400 * w) / long, (1400 * h) / long);
    for (const k of PARAM_KEYS) gl.uniform1f(m.u[k], p[k] / 100);
    if (inp.match) gl.uniform1f(m.u.saturation, p.saturation / 100 + inp.match.sat * mAmt);
    gl.uniform3fv(m.u['hsl[0]'], new Float32Array(inp.hsl.map((v) => v / 100)));
    gl.uniform2fv(m.u['hb[0]'], new Float32Array(BANDS));
    gl.uniform1f(m.u.hslOn, inp.hsl.some((v) => v !== 0) ? 1 : 0);
    gl.uniform3fv(m.u.splitS, new Float32Array(tone(inp.split.sh, inp.split.sa / 100)));
    gl.uniform3fv(m.u.splitH, new Float32Array(tone(inp.split.hh, inp.split.ha / 100)));
    const lk = inp.look;
    gl.uniform1f(m.u.lkAmt, lk ? inp.lookAmt / 100 : 0);
    gl.uniform4fv(m.u.lkA, new Float32Array(lk?.a ?? [0, 0, 0, 0]));
    gl.uniform4fv(m.u.lkB, new Float32Array(lk?.b ?? [0, 0, 0, 0]));
    gl.uniform3fv(m.u.lkS, new Float32Array(lk?.s ?? [0, 0, 0]));
    gl.uniform3fv(m.u.lkH, new Float32Array(lk?.h ?? [0, 0, 0]));
    gl.uniform1i(m.u.fx, inp.fxAmt > 0 ? inp.fx : 0);
    gl.uniform1f(m.u.fxAmt, inp.fxAmt / 100);
    const li = inp.light;
    gl.uniform4f(m.u.lt, li?.x ?? 0.5, li?.y ?? 0.5, li?.r ?? 0.5, li ? li.amt / 100 : 0);
    gl.uniform1f(m.u.ltDim, li ? li.dim / 100 : 0);
    const n = parseInt((li?.color ?? '#ffffff').slice(1), 16);
    gl.uniform3f(m.u.ltColor, ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
    gl.uniform2f(m.u.ltAsp, w / long, h / long);
    gl.activeTexture(gl.TEXTURE0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose() {
    this.ready = false;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
