import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { NEUTRAL, Renderer, ZERO, type ParamKey, type Params, type RenderInput } from '../gl/renderer';
import { bake, flipGeo, rotateGeo } from '../lib/geometry';
import { autoParams } from '../lib/auto';
import { INIT, normalize, saveRecent, type EditState } from '../lib/store';
import { EFFECTS, EFFECT_CATS, FILTERS, FILTER_CATS } from '../lib/looks';
import { applyOp, findHealOffset, newCache, retouched, sourceMapper, type Op } from '../lib/retouch';
import { compose, frameLayout, slotRects, COLLAGES, FRAMES, PALETTE, type Assets, type Layer, type Layout, type Stroke } from '../lib/layers';
import { useFit, useZoom } from '../lib/hooks';
import { buildMatch, loadMy, storeMy, type MyFilter } from '../lib/match';
import Icon from './Icon';
import Slider from './Slider';
import CropTool from './CropTool';
import LayerBox, { hitLayer } from './LayerBox';
import { BeautyPanel, BgPanel, type BrushKind } from './BeautyPanels';
import { AUTO_BEAUTY, BEAUTY0, faceWarps, beautify, beautyActive, needsAnalysis, type Background, type Beauty } from '../lib/beauty';
import { analyze, type Analysis } from '../lib/vision';
import { inverse, stretchHeight, unstretch, type Stretch, type Warp } from '../lib/warp';
import { CurvePanel, FramePanel, HslPanel, LayerPanel, ShapePanel, SplitPanel, StickerPanel, Swatches, ThumbRow } from './Panels';

export type Entry = { id: string; file: Blob; state?: Partial<EditState>; assets?: Record<string, Blob> };
type Props = { entry: Entry; initialTool?: string; onExit: () => void };
type Tab = 'beauty' | 'frame' | 'tools' | 'deco' | 'filter' | 'adjust' | 'effect';
type Sub = null | 'bg' | 'hsl' | 'curve' | 'split' | 'sticker' | 'shape';
type BrushMode = 'mosaic' | 'blur' | 'clone' | 'draw' | 'erase' | BrushKind;
type Brush = { mode: BrushMode; size: number; color: string; ops: Op[]; strokes: Stroke[]; warps: Warp[]; src?: [number, number]; srcView?: [number, number]; off?: [number, number] };

const TABS: { id: Tab; label: string }[] = [
  { id: 'frame', label: '템플릿' }, { id: 'beauty', label: '뷰티' }, { id: 'tools', label: '도구' }, { id: 'deco', label: '꾸미기' },
  { id: 'filter', label: '필터' }, { id: 'adjust', label: '조정' }, { id: 'effect', label: '이펙트' },
];
export const ADJUST: { key: ParamKey; label: string; min: number }[] = [
  { key: 'brightness', label: '밝기', min: -100 }, { key: 'brilliance', label: '휘도', min: -100 },
  { key: 'contrast', label: '대비', min: -100 }, { key: 'saturation', label: '채도', min: -100 },
  { key: 'vibrance', label: '색 선명도', min: -100 }, { key: 'sharpen', label: '선명하게', min: 0 },
  { key: 'clarity', label: '텍스처', min: -100 }, { key: 'blur', label: '흐리게', min: 0 },
  { key: 'highlights', label: '하이라이트', min: -100 }, { key: 'shadows', label: '그림자', min: -100 },
  { key: 'dehaze', label: '디헤이즈', min: -100 }, { key: 'temperature', label: '온도', min: -100 },
  { key: 'tint', label: '틴트', min: -100 }, { key: 'vignette', label: '비네트', min: -100 },
  { key: 'grain', label: '그레인', min: 0 },
];
const BRUSH_TITLE: Record<BrushMode, string> = { mosaic: '모자이크', blur: '모자이크', clone: '복제', heal: '잡티 지우기', draw: '브러시', erase: '부분 지우개', wrinkle: '주름 지우기', bright: '다크서클', push: '밀어서 다듬기', slimspot: '날씬하게', grow: '볼륨' };
const WARP_MODES: BrushMode[] = ['push', 'slimspot', 'grow'];
const same = (a: EditState, b: EditState) => JSON.stringify(a) === JSON.stringify(b);
const uid = () => Math.random().toString(36).slice(2, 10);

function toInput(s: EditState): RenderInput {
  return {
    params: s.params, hsl: s.hsl, curve: s.curve, split: s.split,
    look: FILTERS.find((f) => f.id === s.filter?.id)?.look ?? null, lookAmt: s.filter?.amt ?? 0,
    match: s.filter?.match ?? null, matchAmt: s.filter?.amt ?? 0,
    fx: EFFECTS.find((f) => f.id === s.effect?.id)?.fx ?? 0, fxAmt: s.effect?.amt ?? 0,
  };
}
function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('이미지를 열 수 없습니다'));
    img.src = URL.createObjectURL(file);
  });
}
const free = (c: HTMLCanvasElement) => { c.width = c.height = 0; };

export default function Editor({ entry, initialTool, onExit }: Props) {
  const first = useMemo(() => normalize(entry.state), [entry.state]);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState('');
  const [st, setSt] = useState<EditState>(first);
  const [tab, setTab] = useState<Tab>(() => (({ crop: 'tools', mosaic: 'tools', filter: 'filter', effect: 'effect', text: 'deco', frame: 'frame' } as Record<string, Tab>)[initialTool ?? ''] ?? 'adjust'));
  const [tool, setTool] = useState<ParamKey | null>(ADJUST.some((a) => a.key === initialTool) ? (initialTool as ParamKey) : null);
  const [sub, setSub] = useState<Sub>(null);
  const [cropping, setCropping] = useState(false);
  const [compare, setCompare] = useState(false);
  const [aspect, setAspect] = useState(1);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<{ url: string; file: File } | null>(null);
  const [toast, setToast] = useState('');
  const [brush, setBrush] = useState<Brush | null>(null);
  const [trail, setTrail] = useState<number[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [textEdit, setTextEdit] = useState<{ id?: string; value: string } | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, Record<string, string>>>({});
  const [assetsVer, setAssetsVer] = useState(0);
  const [my, setMy] = useState<MyFilter[]>(loadMy);
  const [favs, setFavs] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('dewy-fav') ?? '[]'); } catch { return []; } });
  const [, bump] = useState(0);

  const hist = useRef({ stack: [first], i: 0 });
  const stRef = useRef(st); stRef.current = st;
  const an = useRef<Analysis | null>(null);
  const anTask = useRef<Promise<Analysis | null> | null>(null);
  const [anVer, setAnVer] = useState(0);
  const bgInput = useRef<HTMLInputElement>(null);
  const prepCv = useRef<HTMLCanvasElement | null>(null);
  const brushRef = useRef(brush); brushRef.current = brush;
  const compareRef = useRef(compare); compareRef.current = compare;
  const autoPrev = useRef<Params>(ZERO);
  const stage = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const cellInput = useRef<HTMLInputElement>(null);
  const cellPick = useRef(1);
  const refInput = useRef<HTMLInputElement>(null);
  const rend = useRef<Renderer | null>(null);
  const cache = useRef(newCache());
  const assets = useRef<Assets>(new Map());
  const layout = useRef<Layout>({ W: 1, H: 1, x: 0, y: 0, w: 1, h: 1 });
  const thumbKey = useRef<Record<string, string>>({});
  const ptr = useRef<{ id: number; pts: number[]; x: number; y: number; t: number; multi: boolean } | null>(null);
  const downs = useRef(new Set<number>());
  const lockOne = useRef(false); lockOne.current = !!brush;
  const fit = useFit(stage, aspect, 0);
  useZoom(stage, wrap, !cropping && !!img, lockOne);

  const effOps = useMemo(() => (brush?.ops.length ? st.ops.concat(brush.ops) : st.ops), [st.ops, brush?.ops]);
  const effStrokes = useMemo(() => (brush?.strokes.length ? st.strokes.concat(brush.strokes) : st.strokes), [st.strokes, brush?.strokes]);
  const strokesRef = useRef(effStrokes); strokesRef.current = effStrokes;

  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2400); };
  const commit = (s: EditState = stRef.current) => {
    const h = hist.current;
    if (same(h.stack[h.i], s)) { setSt(s); return; }
    h.stack = h.stack.slice(0, h.i + 1); h.stack.push(s); h.i++;
    setSt(s); bump((n) => n + 1);
  };
  const step = (d: number) => {
    const h = hist.current, i = h.i + d;
    if (i < 0 || i >= h.stack.length) return;
    h.i = i; setSt(h.stack[i]); setSel(null); bump((n) => n + 1);
  };
  const live = (p: Partial<EditState>) => setSt({ ...stRef.current, ...p });

  /* ── 사진·첨부 불러오기 ── */
  useEffect(() => {
    let url = '', dead = false;
    (async () => {
      try {
        for (const [id, blob] of Object.entries(entry.assets ?? {})) assets.current.set(id, { blob, img: await loadImage(blob) });
        const im = await loadImage(entry.file);
        if (dead) return;
        url = im.src; rend.current = new Renderer(document.createElement('canvas'), true); setImg(im);
      } catch (e) { setError((e as Error).message); }
    })();
    return () => { dead = true; if (url) URL.revokeObjectURL(url); rend.current?.dispose(); rend.current = null; };
  }, [entry]);

  /* ── 그리기 3단계: 원본 준비 → 색 처리(GPU) → 템플릿·레이어 합성 ── */
  const effWarps = useMemo(() => (brush?.warps.length ? st.warps.concat(brush.warps) : st.warps), [st.warps, brush?.warps]);
  const deferred = useDeferredValue(useMemo(() => ({ beauty: st.beauty, warps: effWarps, stretch: st.stretch, bg: st.bg }), [st.beauty, effWarps, st.stretch, st.bg]));
  const prepared = useMemo(() => {
    if (!img) return null;
    let s: CanvasImageSource = img, w = img.naturalWidth, h = img.naturalHeight;
    if (effOps.length) { const c = retouched(img, effOps, cache.current, 2000); s = c; w = c.width; h = c.height; }
    if (prepCv.current) { free(prepCv.current); prepCv.current = null; }
    if (beautyActive(deferred)) {
      const c = beautify(s, w, h, 1600, deferred, an.current, assets.current);
      prepCv.current = c; s = c; w = c.width; h = c.height;
    }
    return { s, w, h };
  }, [img, effOps, effOps.length, deferred, anVer, assetsVer]);
  const source = () => prepared;
  const paint = () => {
    const v = view.current, r = rend.current; if (!v || !r?.ready) return;
    const s = stRef.current;
    layout.current = compose(v, r.canvas, s.frame, strokesRef.current, compareRef.current ? [] : s.layers, assets.current, true);
    setAspect(v.width / v.height);
  };
  const draw = () => { rend.current?.render(compareRef.current ? NEUTRAL : toInput(stRef.current)); paint(); };

  useEffect(() => {
    const r = rend.current, src = prepared; if (!r || !src) return;
    const base = bake(src.s, src.w, src.h, st.geo, 1600);
    r.setSource(base); free(base); draw();
  }, [prepared, st.geo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(draw, [st.params, st.hsl, st.curve, st.split, st.filter, st.effect, compare]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(paint, [st.layers, effStrokes, st.frame, assetsVer, cropping]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 필터·이펙트·템플릿 미리보기 썸네일 ── */
  useEffect(() => {
    if (!img || cropping || !['filter', 'effect', 'frame'].includes(tab)) return;
    const key = JSON.stringify(st.geo) + effOps.length + JSON.stringify(deferred) + anVer + (tab === 'filter' ? my.map((f) => f.id).join() : '');
    if (thumbKey.current[tab] === key) return;
    thumbKey.current[tab] = key;
    const src = source()!, small = bake(src.s, src.w, src.h, st.geo, 150), out: Record<string, string> = {};
    let tr: Renderer | null = null;
    try {
      tr = new Renderer(document.createElement('canvas'), true); tr.setSource(small);
      const snap = () => tr!.canvas.toDataURL('image/jpeg', 0.72);
      if (tab === 'filter') for (const f of FILTERS) { tr.render({ ...NEUTRAL, look: f.look, lookAmt: 100 }); out[f.id] = snap(); }
      if (tab === 'filter') for (const f of my) { tr.render({ ...NEUTRAL, match: f.match, matchAmt: 100 }); out[f.id] = snap(); }
      else if (tab === 'effect') for (const f of EFFECTS) { tr.render({ ...NEUTRAL, fx: f.fx, fxAmt: 100 }); out[f.id] = snap(); }
      else {
        tr.render(NEUTRAL);
        const t = document.createElement('canvas');
        for (const f of FRAMES) { compose(t, tr.canvas, { id: f.id, color: f.id.startsWith('fit') ? 'blur' : '#ffffff' }, [], [], assets.current, true); out[f.id] = t.toDataURL('image/jpeg', 0.72); }
      }
      setThumbs((p) => ({ ...p, [tab]: out }));
    } catch { /* 썸네일 없이도 동작 */ } finally { tr?.dispose(); }
  }, [tab, prepared, cropping, st.geo, my]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 얼굴·인물 인식 (처음 필요할 때 한 번) ── */
  const ensureAnalysis = (): Promise<Analysis | null> => {
    if (an.current || !img) return Promise.resolve(an.current);
    anTask.current ??= (async () => {
      setBusy('얼굴·인물 인식 중… (처음에는 조금 걸립니다)');
      await new Promise((r) => setTimeout(r, 50));
      try {
        an.current = await analyze(img); setAnVer((n) => n + 1);
        return an.current;
      } catch { say('인식 기능을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요'); anTask.current = null; return null; }
      finally { setBusy(''); }
    })();
    return anTask.current;
  };
  useEffect(() => { if (img && needsAnalysis(first)) ensureAnalysis(); }, [img]); // eslint-disable-line react-hooks/exhaustive-deps
  const needFace = async () => { const a = await ensureAnalysis(); if (a && !a.faces.length) say('얼굴을 찾지 못했습니다'); };

  const setBeauty = (p: Partial<Beauty>, done = false) => {
    const s = { ...stRef.current, beauty: { ...stRef.current.beauty, ...p } };
    if (done) commit(s); else setSt(s);
    ensureAnalysis();
  };
  const setStretch = (stretch: Stretch) => live({ stretch: stretch?.amt || stretch ? stretch : null });
  const setBg = async (p: Partial<Background>, done = false) => {
    if (p.mode && p.mode !== 'none') await ensureAnalysis();
    const s = { ...stRef.current, bg: { ...stRef.current.bg, ...p } };
    if (done) commit(s); else setSt(s);
  };
  const bgPhoto = async (f?: File) => {
    if (!f) return;
    try {
      const im = await loadImage(f), id = uid();
      assets.current.set(id, { blob: f, img: im }); setAssetsVer((n) => n + 1);
      await setBg({ mode: 'photo', asset: id }, true);
    } catch { say('사진을 열 수 없습니다'); }
  };

  /* ── 홈 바로가기로 들어온 경우 ── */
  useEffect(() => {
    if (!img || entry.state) return;
    if (initialTool === 'auto') toggleAuto();
    if (initialTool === 'crop') setCropping(true);
    if (initialTool === 'mosaic') startBrush('mosaic');
    if (initialTool === 'text') setTextEdit({ value: '' });
  }, [img]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleAuto = () => {
    const s = stRef.current, src = source(); if (!src) return;
    if (s.auto) { commit({ ...s, auto: false, params: autoPrev.current }); return; }
    autoPrev.current = s.params;
    commit({ ...s, auto: true, params: { ...s.params, ...autoParams(bake(src.s, src.w, src.h, s.geo, 256)) } });
  };

  /* ── 브러시 도구 (모자이크·복제·잡티·그리기) ── */
  const startBrush = (mode: BrushMode) => {
    setSel(null); setSub(null);
    setBrush({ mode, size: mode === 'heal' ? 25 : 40, color: PALETTE[2], ops: [], strokes: [], warps: [] });
    if (mode === 'clone') say('복사해 올 곳을 먼저 탭하세요');
    if (mode === 'erase') say('지울 대상을 넉넉히 칠하세요');
  };
  const brushRadius = (b: Brush) => (b.mode === 'draw' ? 0.004 + (b.size / 100) * 0.04 : 0.012 + (b.size / 100) * 0.08);
  const finishStroke = (pts: number[]) => {
    const b = brushRef.current; if (!b || !img) return;
    if (b.mode === 'draw') { setBrush({ ...b, strokes: [...b.strokes, { color: b.color, size: brushRadius(b), pts }] }); return; }
    const s = stRef.current, L = layout.current;
    const hk = stretchHeight(s.stretch), iw = img.naturalWidth, ih = img.naturalHeight;
    const map = sourceMapper(s.geo, iw, ih * hk);
    const long = Math.max(iw, ih), ax = iw / long, ay = ih / long;
    const warped: [number, number][] = [];
    for (let i = 0; i < pts.length; i += 2) warped.push(map.point((pts[i] * L.W - L.x) / L.w, (pts[i + 1] * L.H - L.y) / L.h));
    const r = (map.radius((brushRadius(b) * L.W) / L.w) * Math.max(iw, ih * hk)) / long;
    if (WARP_MODES.includes(b.mode)) {
      // 변형은 앞선 변형이 적용된 화면 위에서 이어 붙인다
      const q = warped.map(([u, v]) => [u, unstretch(v, s.stretch)]);
      const add: Warp[] = [];
      if (b.mode === 'push') {
        for (let i = 1; i < q.length; i++) {
          const dx = (q[i][0] - q[i - 1][0]) * ax, dy = (q[i][1] - q[i - 1][1]) * ay;
          if (dx || dy) add.push({ k: 'push', x: q[i - 1][0], y: q[i - 1][1], r: r * 1.8, dx: dx * 0.8, dy: dy * 0.8 });
        }
      } else {
        const [x, y] = q[q.length - 1];
        add.push({ k: 'scale', x, y, r: r * 2, sx: b.mode === 'grow' ? 0.14 : -0.12, sy: b.mode === 'grow' ? 0.14 : 0 });
      }
      setBrush({ ...b, warps: [...b.warps, ...add] });
      return;
    }
    const all = effWarps.length || an.current ? [...faceWarps(s.beauty, an.current, iw, ih), ...effWarps] : [];
    const sp: number[] = [];
    for (const [u, v] of warped) sp.push(...inverse(u, v, all, s.stretch, ax, ay));
    if (b.mode === 'clone') {
      if (!b.src) { setBrush({ ...b, src: [sp[0], sp[1]], srcView: [pts[0], pts[1]] }); say('이제 덮을 곳을 문지르세요'); return; }
      const off = b.off ?? [b.src[0] - sp[0], b.src[1] - sp[1]];
      setBrush({ ...b, off, ops: [...b.ops, { t: 'clone', pts: sp, r, dx: off[0], dy: off[1] }] });
    } else if (b.mode === 'heal') {
      const [dx, dy] = findHealOffset(retouched(img, effOps, cache.current, 2000), sp, r);
      setBrush({ ...b, ops: [...b.ops, { t: 'clone', pts: sp, r, dx, dy }] });
    } else if (b.mode === 'erase') {
      setBusy('지우는 중…');
      setTimeout(() => { setBrush({ ...b, ops: [...b.ops, { t: 'erase', pts: sp, r }] }); setTimeout(() => setBusy(''), 30); }, 40);
    } else setBrush({ ...b, ops: [...b.ops, { t: b.mode as Op['t'], pts: sp, r }] });
  };
  const brushUndo = () => {
    const b = brush; if (!b) return;
    if (b.mode === 'draw') setBrush({ ...b, strokes: b.strokes.slice(0, -1) });
    else if (b.warps.length) setBrush({ ...b, warps: b.mode === 'push' ? b.warps.slice(0, -8) : b.warps.slice(0, -1) });
    else if (b.ops.length) setBrush({ ...b, ops: b.ops.slice(0, -1) });
    else if (b.src) setBrush({ ...b, src: undefined, srcView: undefined, off: undefined });
  };
  const brushDone = (ok: boolean) => {
    const b = brush; if (!b) return;
    setBrush(null); setTrail(null);
    if (ok && (b.ops.length || b.strokes.length || b.warps.length)) commit({ ...stRef.current, ops: effOps, strokes: effStrokes, warps: effWarps });
  };

  /* ── 화면 터치: 브러시 칠하기 / 레이어 선택 ── */
  const uvOf = (e: React.PointerEvent): [number, number] => {
    const r = view.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button,[data-nozoom]') || !view.current) return;
    downs.current.add(e.pointerId);
    if (downs.current.size > 1) { if (ptr.current) ptr.current.multi = true; setTrail(null); return; }
    const p = uvOf(e);
    ptr.current = { id: e.pointerId, pts: [...p], x: e.clientX, y: e.clientY, t: performance.now(), multi: false };
    if (brush && !(brush.mode === 'clone' && !brush.src)) setTrail([...p]);
  };
  const onMove = (e: React.PointerEvent) => {
    const p = ptr.current; if (!p || p.multi || p.id !== e.pointerId || !brush) return;
    p.pts.push(...uvOf(e));
    if (!(brush.mode === 'clone' && !brush.src)) setTrail(p.pts.slice());
  };
  const onUp = (e: React.PointerEvent) => {
    downs.current.delete(e.pointerId);
    const p = ptr.current; if (!p || p.id !== e.pointerId) return;
    ptr.current = null; setTrail(null);
    if (p.multi || e.type === 'pointercancel') return;
    if (brush) { finishStroke(p.pts); return; }
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8 && performance.now() - p.t < 400) {
      const hit = hitLayer(st.layers, p.pts[0], p.pts[1], aspect);
      setSel(hit?.id ?? null);
      if (hit) setSub(null);
      else if (st.frame && COLLAGES[st.frame.id]) {
        const L = layout.current, x = p.pts[0] * L.W, y = p.pts[1] * L.H;
        const i = slotRects(st.frame.id, L.W, L.H).findIndex(([sx, sy, sw, sh]) => x >= sx && x <= sx + sw && y >= sy && y <= sy + sh);
        if (i > 0) { cellPick.current = i; cellInput.current?.click(); }
      }
    }
  };

  /* ── 레이어 ── */
  const selLayer = st.layers.find((l) => l.id === sel) ?? null;
  const addLayer = (l: Omit<Layer, 'id' | 'x' | 'y' | 'rot'>) => {
    const layer: Layer = { id: uid(), x: 0.5, y: 0.5, rot: 0, ...l };
    commit({ ...stRef.current, layers: [...stRef.current.layers, layer] }); setSel(layer.id); setSub(null);
  };
  const patchLayer = (id: string, p: Partial<Layer>, done = false) => {
    const s = { ...stRef.current, layers: stRef.current.layers.map((l) => (l.id === id ? { ...l, ...p } : l)) };
    if (done) commit(s); else setSt(s);
  };
  const removeLayer = (id: string) => { commit({ ...stRef.current, layers: stRef.current.layers.filter((l) => l.id !== id) }); setSel(null); };
  const submitText = () => {
    const t = textEdit; if (!t) return;
    setTextEdit(null);
    const value = t.value.trim();
    if (t.id) { if (value) patchLayer(t.id, { text: value }, true); else removeLayer(t.id); }
    else if (value) addLayer({ kind: 'text', size: 0.075, text: value, color: '#ffffff', font: 0, bold: true });
  };
  const addPhoto = async (f?: File) => {
    if (!f) return;
    try {
      const im = await loadImage(f), id = uid();
      assets.current.set(id, { blob: f, img: im }); setAssetsVer((n) => n + 1);
      addLayer({ kind: 'photo', size: 0.45, asset: id, ar: im.naturalWidth / im.naturalHeight });
    } catch { say('사진을 열 수 없습니다'); }
  };
  const fillCell = async (f?: File) => {
    const frame = stRef.current.frame; if (!f || !frame) return;
    try {
      const im = await loadImage(f), id = uid();
      assets.current.set(id, { blob: f, img: im });
      const cells = [...(frame.cells ?? [])]; cells[cellPick.current] = id;
      commit({ ...stRef.current, frame: { ...frame, cells } });
    } catch { say('사진을 열 수 없습니다'); }
  };
  const toggleFav = (id: string) => {
    const next = favs.includes(id) ? favs.filter((f) => f !== id) : [...favs, id];
    setFavs(next);
    try { localStorage.setItem('dewy-fav', JSON.stringify(next)); } catch { /* 저장 불가 시 이번 실행에서만 유지 */ }
  };
  const followColor = async (f?: File) => {
    const src = source(); if (!f || !src) return;
    try {
      const ref = await loadImage(f);
      const small = bake(src.s, src.w, src.h, stRef.current.geo, 256);
      const match = buildMatch(ref, small, small.width, small.height);
      URL.revokeObjectURL(ref.src);
      const n = my.reduce((m, x) => Math.max(m, Number(x.name.replace(/\D/g, '')) || 0), 0) + 1;
      const item: MyFilter = { id: `my-${uid()}`, name: `내 색감 ${n}`, match };
      const next = [item, ...my].slice(0, 20);
      setMy(next); storeMy(next);
      commit({ ...stRef.current, filter: { id: item.id, amt: 100, match } });
      say('색감을 적용하고 내 필터에 저장했어요');
    } catch { say('사진을 열 수 없습니다'); }
  };
  const removeMy = (id: string) => {
    const next = my.filter((f) => f.id !== id);
    setMy(next); storeMy(next);
    commit({ ...stRef.current, filter: null });
  };
  const addDate = () => {
    const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
    const layer: Layer = { id: uid(), kind: 'text', x: 0.74, y: 0.93, rot: 0, size: 0.045, text: `'${String(d.getFullYear()).slice(2)} ${p(d.getMonth() + 1)} ${p(d.getDate())}`, color: '#ff9f1c', font: 3, bold: true };
    commit({ ...stRef.current, layers: [...stRef.current.layers, layer] }); setSel(layer.id);
  };

  /* ── 저장 ── */
  const persist = async () => {
    const v = view.current; if (!v || !rend.current?.ready) return;
    const s = stRef.current, k = 320 / Math.max(v.width, v.height);
    const t = document.createElement('canvas');
    t.width = Math.round(v.width * k); t.height = Math.round(v.height * k);
    t.getContext('2d')!.drawImage(v, 0, 0, t.width, t.height);
    const used: Record<string, Blob> = {};
    for (const id of [...s.layers.map((l) => l.asset), ...(s.frame?.cells ?? []), s.bg.asset]) if (id && assets.current.has(id)) used[id] = assets.current.get(id)!.blob;
    await saveRecent({ id: entry.id, file: entry.file, state: s, thumb: t.toDataURL('image/jpeg', 0.8), updated: Date.now(), assets: used });
  };
  const exit = async () => { await persist(); onExit(); };

  const exportImage = async () => {
    if (!img) return;
    setSel(null); setBusy('원본 화질로 저장 준비 중…');
    await new Promise((r) => setTimeout(r, 60));
    let ex: Renderer | null = null;
    try {
      const s = stRef.current;
      ex = new Renderer(document.createElement('canvas'), true);
      let full = s.ops.length ? retouched(img, s.ops, newCache(), Infinity) : null;
      let sw = full ? full.width : img.naturalWidth, sh = full ? full.height : img.naturalHeight;
      if (beautyActive(s)) {
        if (needsAnalysis(s) && !an.current) an.current = await analyze(img);
        const long = Math.min(Math.max(sw, sh), Math.floor(Math.sqrt((12_000_000 * Math.max(sw, sh)) / (Math.min(sw, sh) * stretchHeight(s.stretch)))));
        const done = beautify(full ?? img, sw, sh, long, s, an.current, assets.current);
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
      if (!plain) { out = document.createElement('canvas'); compose(out, ex.canvas, s.frame, s.strokes, s.layers, assets.current); }
      const type = s.bg.mode === 'remove' && !s.frame ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob | null>((res) => out.toBlob(res, type, 0.95));
      if (out !== ex.canvas) free(out);
      if (!blob) throw new Error('저장에 실패했습니다');
      const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
      const name = `DEWY_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${type === 'image/png' ? 'png' : 'jpg'}`;
      setResult({ url: URL.createObjectURL(blob), file: new File([blob], name, { type }) });
      persist();
    } catch (e) { say((e as Error).message); }
    finally { ex?.dispose(); setBusy(''); }
  };
  const canShare = !!result && typeof navigator.canShare === 'function' && navigator.canShare({ files: [result.file] });
  const share = async () => {
    if (!result) return;
    try { await navigator.share({ files: [result.file] }); } catch (e) { if ((e as Error).name !== 'AbortError') say('공유를 열 수 없습니다. 사진을 길게 눌러 저장하세요'); }
  };
  const closeResult = () => { if (result) URL.revokeObjectURL(result.url); setResult(null); };

  if (error) return (
    <div className="editor"><div className="stage"><div className="msg">{error}<br /><button className="pill" onClick={onExit}>돌아가기</button></div></div></div>
  );
  if (cropping && img) {
    const src = source()!;
    return (
      <CropTool src={src.s} iw={src.w} ih={src.h} geo={st.geo} input={toInput(st)} onCancel={() => setCropping(false)}
        onDone={(geo) => { setCropping(false); commit({ ...stRef.current, geo }); }} />
    );
  }

  const h = hist.current, cur = ADJUST.find((a) => a.key === tool);
  const dirty = !same(st, INIT);
  const pickTab = (t: Tab) => { setTab(t); setSub(null); setSel(null); if (t === 'beauty') ensureAnalysis(); };
  const beautyDirty = !same({ ...INIT, beauty: st.beauty, warps: st.warps, stretch: st.stretch }, INIT);
  const pickPreset = (kind: 'filter' | 'effect') => (id: string | null) => {
    const prev = stRef.current[kind];
    const match = kind === 'filter' ? my.find((f) => f.id === id)?.match : undefined;
    commit({ ...stRef.current, [kind]: id ? { id, amt: prev?.id === id ? prev.amt : match ? 100 : kind === 'filter' ? 80 : 70, ...(match && { match }) } : null });
  };
  const subDot = { hsl: st.hsl.some((v) => v !== 0), curve: !same({ ...INIT, curve: st.curve }, INIT), split: st.split.sa > 0 || st.split.ha > 0 };
  const rd = brush ? brushRadius(brush) : 0;

  return (
    <div className="editor">
      <input ref={bgInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; bgPhoto(f); }} />
      <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; addPhoto(f); }} />
      <input ref={cellInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; fillCell(f); }} />
      <input ref={refInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; followColor(f); }} />
      <header className="topbar">
        {brush ? <span className="mode-title">{BRUSH_TITLE[brush.mode]}</span> : <>
          <button onClick={exit} aria-label="뒤로"><Icon name="back" /></button>
          <div className="topbar-mid">
            <button disabled={h.i === 0} onClick={() => step(-1)} aria-label="실행 취소"><Icon name="undo" size={24} /></button>
            <button disabled={h.i >= h.stack.length - 1} onClick={() => step(1)} aria-label="다시 실행"><Icon name="redo" size={24} /></button>
          </div>
          <button className="save" onClick={exportImage} disabled={!img}><Icon name="download" size={20} />저장</button>
        </>}
      </header>

      <div className="stage" ref={stage} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div className="zoom" ref={wrap}>
          <div className="view" style={{ width: fit.w, height: fit.h }}>
            <canvas ref={view} className={st.bg.mode === 'remove' && !compare ? 'checker' : ''} />
            {trail && brush && (
              <svg className="trail" viewBox={`0 0 1000 ${1000 / aspect}`} preserveAspectRatio="none">
                <polyline fill="none" strokeLinecap="round" strokeLinejoin="round"
                  stroke={brush.mode === 'draw' ? brush.color : 'rgba(255,70,60,.55)'} strokeWidth={(brush.mode === 'draw' ? rd : rd * 2) * 1000}
                  points={trail.length === 2 ? `${trail[0] * 1000},${(trail[1] * 1000) / aspect} ${trail[0] * 1000 + 0.1},${(trail[1] * 1000) / aspect}` : trail.map((v, i) => (i % 2 ? (v * 1000) / aspect : v * 1000)).join(' ')} />
              </svg>
            )}
            {tab === 'beauty' && !brush && st.stretch && st.geo.rot === 0 && (() => {
              const L = layout.current, v = (st.stretch.from / stretchHeight(st.stretch) - st.geo.crop.y) / st.geo.crop.h;
              return v > 0 && v < 1 ? <i className="stretch-line" style={{ top: `${((L.y + v * L.h) / L.H) * 100}%` }} /> : null;
            })()}
            {brush?.srcView && <i className="clone-src" style={{ left: `${brush.srcView[0] * 100}%`, top: `${brush.srcView[1] * 100}%` }} />}
            {selLayer && !brush && !compare && (
              <LayerBox layer={selLayer} aspect={aspect} onChange={(p) => patchLayer(selLayer.id, p)} onCommit={() => commit()} onDelete={() => removeLayer(selLayer.id)} />
            )}
          </div>
        </div>
        {!img && <div className="msg">불러오는 중…</div>}
        {compare && <span className="badge">원본</span>}
        {dirty && !brush && (
          <button className="compare" aria-label="원본과 비교 (누르고 있기)"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setCompare(true); }}
            onPointerUp={() => setCompare(false)} onPointerCancel={() => setCompare(false)}
            onContextMenu={(e) => e.preventDefault()}><Icon name="compare" size={22} /></button>
        )}
      </div>

      {brush ? (
        <div className="panel">
          <Slider label="크기" value={brush.size} min={1} max={100} onChange={(v) => setBrush({ ...brush, size: v })} onCommit={() => {}} />
          <div className="brush-opts">
            {(brush.mode === 'mosaic' || brush.mode === 'blur') && <div className="chips">
              <button className={brush.mode === 'mosaic' ? 'chip on' : 'chip'} onClick={() => setBrush({ ...brush, mode: 'mosaic' })}>모자이크</button>
              <button className={brush.mode === 'blur' ? 'chip on' : 'chip'} onClick={() => setBrush({ ...brush, mode: 'blur' })}>흐림</button>
            </div>}
            {brush.mode === 'clone' && (brush.src
              ? <div className="chips"><button className="chip" onClick={() => setBrush({ ...brush, src: undefined, srcView: undefined, off: undefined })}>복사할 곳 다시 지정</button></div>
              : <p className="hint">복사해 올 곳을 탭하세요</p>)}
            {brush.mode === 'heal' && <p className="hint">지울 잡티를 탭하거나 문지르세요</p>}
            {brush.mode === 'erase' && <p className="hint">지울 대상을 칠하면 주변 무늬로 채웁니다</p>}
            {(brush.mode === 'wrinkle' || brush.mode === 'bright') && <p className="hint">원하는 곳을 문지르세요</p>}
            {brush.mode === 'push' && <p className="hint">밀고 싶은 방향으로 끌어 주세요</p>}
            {(brush.mode === 'slimspot' || brush.mode === 'grow') && <p className="hint">원하는 곳을 탭하세요. 여러 번 탭하면 강해집니다</p>}
            {brush.mode === 'draw' && <Swatches colors={PALETTE} value={brush.color} onPick={(c) => setBrush({ ...brush, color: c })} />}
          </div>
          <div className="confirm">
            <button onClick={() => brushDone(false)} aria-label="취소"><Icon name="close" /></button>
            <div className="confirm-mid">
              <button disabled={!brush.ops.length && !brush.strokes.length && !brush.warps.length && !brush.src} onClick={brushUndo}><Icon name="undo" size={22} /><span>되돌리기</span></button>
            </div>
            <button className="accent" onClick={() => brushDone(true)} aria-label="적용"><Icon name="check" /></button>
          </div>
        </div>
      ) : (
        <div className="panel">
          {selLayer ? (
            <LayerPanel layer={selLayer} onChange={(p) => patchLayer(selLayer.id, p, true)} onEdit={() => setTextEdit({ id: selLayer.id, value: selLayer.text ?? '' })}
              onCopy={() => { const c = { ...selLayer, id: uid(), x: Math.min(0.95, selLayer.x + 0.05), y: Math.min(0.95, selLayer.y + 0.05) }; commit({ ...st, layers: [...st.layers, c] }); setSel(c.id); }}
              onDelete={() => removeLayer(selLayer.id)} onDone={() => setSel(null)} />
          ) : <>
            {tab === 'adjust' && sub === 'hsl' && <HslPanel hsl={st.hsl} onChange={(hsl) => live({ hsl })} onCommit={() => commit()} />}
            {tab === 'adjust' && sub === 'curve' && <CurvePanel curve={st.curve} onChange={(curve) => live({ curve })} onCommit={() => commit()} />}
            {tab === 'adjust' && sub === 'split' && <SplitPanel split={st.split} onChange={(split) => live({ split })} onCommit={() => commit()} />}
            {tab === 'deco' && sub === 'sticker' && <StickerPanel onPick={(s) => addLayer({ kind: 'sticker', size: 0.16, text: s })} />}
            {tab === 'deco' && sub === 'shape' && <ShapePanel onPick={(s) => addLayer({ kind: 'shape', size: 0.3, shape: s, color: '#ffffff', fill: false })} />}

            {tab === 'beauty' && <BeautyPanel beauty={st.beauty} stretch={st.stretch} dirty={beautyDirty} onBeauty={setBeauty} onStretch={setStretch} onCommit={() => commit()}
              onAuto={async () => { await needFace(); commit({ ...stRef.current, beauty: { ...stRef.current.beauty, ...AUTO_BEAUTY } }); }}
              onReset={() => commit({ ...st, beauty: BEAUTY0, warps: [], stretch: null })} onBrush={startBrush}
              onGroup={(g) => { if (g === 'face' || g === 'makeup') needFace(); }} />}
            {tab === 'tools' && sub === 'bg' && <BgPanel bg={st.bg} onChange={setBg} onCommit={() => commit()} onPhoto={() => bgInput.current?.click()} />}
            {tab === 'frame' && <FramePanel frame={st.frame} thumbs={thumbs.frame ?? {}} onPick={(frame) => {
              commit({ ...st, frame: frame && { ...frame, cells: st.frame?.cells } });
              if (frame && COLLAGES[frame.id]) say('+ 칸을 눌러 사진을 넣으세요');
            }} />}
            {(tab === 'filter' || tab === 'effect') && <>
              <div className="slider-slot">
                {st[tab] ? <>
                  {tab === 'filter' && st.filter?.match
                    ? <button className="fav" aria-label="내 필터 삭제" onClick={() => removeMy(st.filter!.id)}><Icon name="trash" size={22} /></button>
                    : <button className={favs.includes(`${tab}:${st[tab]!.id}`) ? 'fav on' : 'fav'} aria-label="즐겨찾기" onClick={() => toggleFav(`${tab}:${st[tab]!.id}`)}><Icon name="star" size={22} /></button>}
                  <Slider label="강도" value={st[tab]!.amt} min={0} max={100} onChange={(v) => live({ [tab]: { ...stRef.current[tab]!, amt: v } })} onCommit={() => commit()} />
                </>
                  : <p className="hint">{tab === 'filter' ? '필터를 선택하세요' : '이펙트를 선택하세요'}</p>}
              </div>
              <ThumbRow key={tab} items={tab === 'filter' ? [...my.map((f) => ({ id: f.id, name: f.name, cat: '내 필터' })), ...FILTERS] : EFFECTS}
                cats={tab === 'filter' ? (my.length ? ['내 필터', ...FILTER_CATS] : FILTER_CATS) : EFFECT_CATS}
                onFollow={tab === 'filter' ? () => refInput.current?.click() : undefined} thumbs={thumbs[tab] ?? {}} value={st[tab]?.id ?? null} onPick={pickPreset(tab)}
                favs={favs.filter((f) => f.startsWith(`${tab}:`)).map((f) => f.slice(tab.length + 1))} />
            </>}
            {tab === 'adjust' && !sub && (
              <div className="slider-slot">
                {cur ? <Slider label={cur.label} value={st.params[cur.key]} min={cur.min} max={100}
                  onChange={(v) => live({ params: { ...stRef.current.params, [cur.key]: v } })} onCommit={() => commit()} />
                  : <p className="hint">조정할 항목을 선택하세요</p>}
              </div>
            )}
            {(tab === 'tools' || tab === 'deco' || tab === 'adjust') && (
              <div className="tools">
                {tab === 'tools' && <>
                  <button className="tool" onClick={() => setCropping(true)}><Icon name="crop" /><span>자르기</span></button>
                  <button className="tool" onClick={() => commit({ ...st, geo: rotateGeo(st.geo) })}><Icon name="rotate" /><span>회전</span></button>
                  <button className="tool" onClick={() => commit({ ...st, geo: flipGeo(st.geo) })}><Icon name="flip" /><span>좌우 반전</span></button>
                  <button className={sub === 'bg' ? 'tool on' : 'tool'} onClick={() => { setSub(sub === 'bg' ? null : 'bg'); ensureAnalysis(); }}><Icon name="addphoto" /><span>배경</span>{st.bg.mode !== 'none' && <em />}</button>
                  <button className="tool" onClick={() => startBrush('erase')}><Icon name="eraser" /><span>부분 지우개</span></button>
                  <button className="tool" onClick={() => startBrush('mosaic')}><Icon name="mosaic" /><span>모자이크</span></button>
                  <button className="tool" onClick={() => startBrush('clone')}><Icon name="clone" /><span>복제</span></button>
                  <button className="tool" onClick={() => startBrush('heal')}><Icon name="heal" /><span>잡티 지우기</span></button>
                  <button className="tool" disabled={!dirty} onClick={() => { setTool(null); commit(INIT); }}><Icon name="reset" /><span>전체 초기화</span></button>
                </>}
                {tab === 'deco' && <>
                  <button className="tool" onClick={() => setTextEdit({ value: '' })}><Icon name="text" /><span>텍스트</span></button>
                  <button className={sub === 'sticker' ? 'tool on' : 'tool'} onClick={() => setSub(sub === 'sticker' ? null : 'sticker')}><Icon name="sticker" /><span>스티커</span></button>
                  <button className={sub === 'shape' ? 'tool on' : 'tool'} onClick={() => setSub(sub === 'shape' ? null : 'shape')}><Icon name="shape" /><span>도형</span></button>
                  <button className="tool" onClick={() => startBrush('draw')}><Icon name="brush" /><span>브러시</span></button>
                  <button className="tool" onClick={() => photoInput.current?.click()}><Icon name="addphoto" /><span>사진 추가</span></button>
                  <button className="tool" onClick={addDate}><Icon name="date" /><span>날짜</span></button>
                </>}
                {tab === 'adjust' && <>
                  <button className={st.auto ? 'tool on' : 'tool'} onClick={toggleAuto}><Icon name="auto" /><span>자동 조정</span></button>
                  <i className="sep" />
                  {(['hsl', 'curve', 'split'] as const).map((k) => (
                    <button key={k} className={sub === k ? 'tool on' : 'tool'} onClick={() => { setSub(sub === k ? null : k); setTool(null); }}>
                      <Icon name={k} /><span>{{ hsl: 'HSL', curve: '커브', split: '스플릿 톤' }[k]}</span>{subDot[k] && <em />}
                    </button>
                  ))}
                  {ADJUST.map((a) => (
                    <button key={a.key} className={a.key === tool && !sub ? 'tool on' : 'tool'} onClick={() => { setSub(null); setTool(a.key === tool && !sub ? null : a.key); }}>
                      <Icon name={a.key} /><span>{a.label}</span>{st.params[a.key] !== 0 && <em />}
                    </button>
                  ))}
                </>}
              </div>
            )}
          </>}
          <nav className="tabs">
            {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => pickTab(t.id)}>{t.label}</button>)}
          </nav>
        </div>
      )}

      {textEdit && (
        <div className="overlay text-sheet">
          <textarea autoFocus value={textEdit.value} placeholder="글을 입력하세요" rows={3} onChange={(e) => setTextEdit({ ...textEdit, value: e.target.value })} />
          <div className="text-actions">
            <button className="pill ghost" onClick={() => setTextEdit(null)}>취소</button>
            <button className="pill accent" onClick={submitText}>완료</button>
          </div>
        </div>
      )}
      {busy && <div className="overlay"><div className="spinner" /><p>{busy}</p></div>}
      {result && (
        <div className="overlay" onClick={closeResult}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <img src={result.url} alt="저장할 사진" />
            <p className="sheet-note">{canShare ? '아래 버튼을 누른 뒤 "이미지 저장"을 선택하세요' : '사진을 길게 눌러 저장할 수도 있습니다'}</p>
            {canShare
              ? <button className="pill accent" onClick={share}><Icon name="share" size={20} />사진 앱에 저장</button>
              : <a className="pill accent" href={result.url} download={result.file.name}><Icon name="download" size={20} />다운로드</a>}
            <button className="pill ghost" onClick={closeResult}>닫기</button>
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
