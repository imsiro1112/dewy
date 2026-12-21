export const PARAM_KEYS = [
  'brightness', 'brilliance', 'contrast', 'saturation', 'vibrance', 'sharpen', 'blur',
  'highlights', 'shadows', 'temperature', 'tint', 'vignette', 'grain',
] as const;
export type ParamKey = (typeof PARAM_KEYS)[number];
export type Params = Record<ParamKey, number>;
export const ZERO: Params = Object.fromEntries(PARAM_KEYS.map((k) => [k, 0])) as Params;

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
uniform sampler2D src; uniform sampler2D blurTex;
uniform vec2 texel; uniform vec2 grainRes;
uniform float brightness, brilliance, contrast, saturation, vibrance, sharpen, blur,
  highlights, shadows, temperature, tint, vignette, grain;
varying vec2 uv;
float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec3 c = texture2D(src,uv).rgb;
  if (sharpen > 0.0) {
    vec3 n = texture2D(src,uv+vec2(texel.x,0.0)).rgb + texture2D(src,uv-vec2(texel.x,0.0)).rgb
           + texture2D(src,uv+vec2(0.0,texel.y)).rgb + texture2D(src,uv-vec2(0.0,texel.y)).rgb;
    c += (c - n*0.25) * sharpen * 1.6;
  }
  if (blur > 0.0) c = mix(c, texture2D(blurTex,uv).rgb, smoothstep(0.0,0.2,blur));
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
  c.r *= 1.0 + temperature*0.18; c.b *= 1.0 - temperature*0.18;
  c.g *= 1.0 - tint*0.12; c.rb *= 1.0 + tint*0.06;
  l = luma(c);
  c = mix(vec3(l), c, 1.0+saturation);
  float sat = max(c.r,max(c.g,c.b)) - min(c.r,min(c.g,c.b));
  c = mix(vec3(l), c, 1.0 + vibrance*(1.0-clamp(sat,0.0,1.0)));
  float d = length(uv-0.5)*1.4142;
  c *= 1.0 - vignette*smoothstep(0.3,1.0,d)*0.75;
  c += (hash(floor(uv*grainRes)) - 0.5) * grain * 0.28;
  gl_FragColor = vec4(clamp(c,0.0,1.0),1.0);
}`;

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };

export class Renderer {
  gl: WebGLRenderingContext;
  maxTex: number;
  private blurP: Prog;
  private mainP: Prog;
  private srcTex: WebGLTexture | null = null;
  private fbo: { fb: WebGLFramebuffer; tex: WebGLTexture }[] = [];
  private bw = 1; private bh = 1;
  ready = false;

  constructor(public canvas: HTMLCanvasElement, preserve = false) {
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: preserve, alpha: false, antialias: false, premultipliedAlpha: false });
    if (!gl) throw new Error('WebGL을 사용할 수 없습니다');
    this.gl = gl;
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.blurP = this.program(FS_BLUR, ['t', 'd']);
    this.mainP = this.program(FS_MAIN, ['src', 'blurTex', 'texel', 'grainRes', ...PARAM_KEYS]);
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
    if (this.srcTex) gl.deleteTexture(this.srcTex);
    this.srcTex = this.tex();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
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

  render(p: Params) {
    if (!this.ready) return;
    const gl = this.gl, w = this.canvas.width, h = this.canvas.height;
    gl.activeTexture(gl.TEXTURE0);
    if (p.blur > 0) {
      gl.useProgram(this.blurP.p);
      gl.uniform1i(this.blurP.u.t, 0);
      gl.viewport(0, 0, this.bw, this.bh);
      const step = (0.3 + (p.blur / 100) * 4) * (Math.max(this.bw, this.bh) / 1024);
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
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fbo[1].tex);
    gl.uniform1i(m.u.src, 0); gl.uniform1i(m.u.blurTex, 1);
    const long = Math.max(w, h), o = Math.max(0.75, long / 1800);
    gl.uniform2f(m.u.texel, o / w, o / h);
    gl.uniform2f(m.u.grainRes, (1400 * w) / long, (1400 * h) / long);
    for (const k of PARAM_KEYS) gl.uniform1f(m.u[k], p[k] / 100);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose() {
    this.ready = false;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
