import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { NEUTRAL, Renderer, ZERO, type ParamKey, type Params } from '../gl/renderer';
import { bake, flipGeo, rotateGeo } from '../lib/geometry';
import { autoParams } from '../lib/auto';
import { INIT, normalize, saveRecent, type EditState } from '../lib/store';
import { EFFECTS, EFFECT_CATS, FILTERS, FILTER_CATS } from '../lib/looks';
import { applyOp, findHealOffset, newCache, retouched, sourceMapper, type Op, type Adj } from '../lib/retouch';
import { compose, slotRects, COLLAGES, FRAMES, PALETTE, type Assets, type Layer, type Layout, type Stroke } from '../lib/layers';
import { useFit, useZoom } from '../lib/hooks';
import { buildMatch, loadMy, storeMy, type MyFilter } from '../lib/match';
import Icon from './Icon';
import Slider from './Slider';
import CropTool from './CropTool';
import LayerBox, { hitLayer } from './LayerBox';
import SaveSheet from './SaveSheet';
import LightPanel from './LightPanel';
import { loadImage, renderFile, toInput } from '../lib/export';
import { findBlemishes } from '../lib/blemish';
import { personStrokes } from '../lib/people';
import { BeautyPanel, BgPanel, type BrushKind } from './BeautyPanels';
import { AUTO_BEAUTY, BEAUTY0, faceWarps, beautify, beautyActive, needsAnalysis, type Background, type Beauty } from '../lib/beauty';
import { analyze, type Analysis } from '../lib/vision';
import { inverse, stretchHeight, unstretch, type Stretch, type Warp } from '../lib/warp';
import { CurvePanel, FramePanel, HslPanel, LayerPanel, ShapePanel, SplitPanel, StickerPanel, Swatches, ThumbRow } from './Panels';

export type Entry = { id: string; file: Blob; state?: Partial<EditState>; assets?: Record<string, Blob> };
type Props = { entry: Entry; initialTool?: string; onExit: () => void; onEnhance: (f: File) => void };
type Tab = 'fav' | 'beauty' | 'frame' | 'tools' | 'deco' | 'erase' | 'hd' | 'filter' | 'adjust' | 'effect' | 'bg';
type Sub = null | 'light' | 'hsl' | 'curve' | 'split' | 'sticker' | 'shape';
type BrushMode = 'mosaic' | 'blur' | 'clone' | 'draw' | 'erase' | 'person' | 'local' | BrushKind;
type Brush = { mode: BrushMode; size: number; color: string; ops: Op[]; strokes: Stroke[]; warps: Warp[]; adj: Adj; src?: [number, number]; srcView?: [number, number]; off?: [number, number] };

const TABS: { id: Tab; label: string }[] = [
  { id: 'fav', label: '★' }, { id: 'frame', label: '템플릿' }, { id: 'tools', label: '도구' }, { id: 'beauty', label: '뷰티' }, { id: 'deco', label: '꾸미기' },
  { id: 'erase', label: '부분 지우개' }, { id: 'hd', label: '화질 개선' }, { id: 'filter', label: '필터' }, { id: 'adjust', label: '조정' }, { id: 'effect', label: '이펙트' }, { id: 'bg', label: '배경' },
];
export const ADJUST: { key: ParamKey; label: string; min: number }[] = [
  { key: 'brightness', label: '밝기', min: -100 }, { key: 'brilliance', label: '휘도', min: -100 },
  { key: 'contrast', label: '대비', min: -100 }, { key: 'saturation', label: '채도', min: -100 },
  { key: 'vibrance', label: '색 선명도', min: -100 }, { key: 'sharpen', label: '선명하게', min: 0 },
  { key: 'clarity', label: '부분 대비', min: -100 }, { key: 'detail', label: '텍스처', min: -100 }, { key: 'lux', label: '럭스', min: 0 }, { key: 'blur', label: '흐리게', min: 0 },
  { key: 'highlights', label: '하이라이트', min: -100 }, { key: 'shadows', label: '그림자', min: -100 },
  { key: 'dehaze', label: '디헤이즈', min: -100 }, { key: 'temperature', label: '온도', min: -100 },
  { key: 'tint', label: '틴트', min: -100 }, { key: 'vignette', label: '비네트', min: -100 },
  { key: 'grain', label: '그레인', min: 0 },
];
const BRUSH_TITLE: Record<BrushMode, string> = { mosaic: '모자이크', blur: '모자이크', person: '인물 지우개', smooth: '수동 피부', clone: '복제', heal: '잡티 지우기', draw: '브러시', erase: '부분 지우개', local: '부분 조정', wrinkle: '주름 지우기', bright: '부분 밝게', push: '밀어서 다듬기', slimspot: '날씬하게', grow: '볼륨' };
const WARP_MODES: BrushMode[] = ['push', 'slimspot', 'grow'];
const same = (a: EditState, b: EditState) => JSON.stringify(a) === JSON.stringify(b);
const uid = () => Math.random().toString(36).slice(2, 10);

const free = (c: HTMLCanvasElement) => { c.width = c.height = 0; };

export default function Editor({ entry, initialTool, onExit, onEnhance }: Props) {
  const first = useMemo(() => normalize(entry.state), [entry.state]);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState('');
  const [st, setSt] = useState<EditState>(first);
  const [tab, setTab] = useState<Tab>(() => (({ crop: 'tools', mosaic: 'tools', filter: 'filter', effect: 'effect', text: 'deco', frame: 'frame', beauty: 'beauty', touch: 'beauty', person: 'erase', bg: 'bg' } as Record<string, Tab>)[initialTool ?? ''] ?? 'adjust'));
  const [tool, setTool] = useState<ParamKey | null>(ADJUST.some((a) => a.key === initialTool) ? (initialTool as ParamKey) : null);
  const [sub, setSub] = useState<Sub>(null);
  const [cropping, setCropping] = useState(false);
  const [compare, setCompare] = useState(false);
  const [aspect, setAspect] = useState(1);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<File | null>(null);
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
  const [picking, setPicking] = useState(false);
  const [pins, setPins] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('dewy-pins') ?? '["auto","crop","bg-blur","person","text"]'); } catch { return []; } });
  const [pinEdit, setPinEdit] = useState(false);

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
    const orig = compareRef.current;
    layout.current = compose(v, r.canvas, orig ? null : s.frame, orig ? [] : strokesRef.current, orig ? [] : s.layers, assets.current, true);
    setAspect(v.width / v.height);
  };
  const draw = () => { rend.current?.render(compareRef.current ? NEUTRAL : toInput(stRef.current)); paint(); };

  useEffect(() => {
    const r = rend.current, src = compare && img ? { s: img, w: img.naturalWidth, h: img.naturalHeight } : prepared; if (!r || !src) return;
    const base = bake(src.s, src.w, src.h, st.geo, 1600);
    r.setSource(base); free(base); draw();
  }, [prepared, st.geo, compare]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(draw, [st.params, st.hsl, st.curve, st.split, st.filter, st.effect, st.light, compare]); // eslint-disable-line react-hooks/exhaustive-deps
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
    if (initialTool === 'beauty') ensureAnalysis();
    if (initialTool === 'bg') ensureAnalysis();
    if (initialTool === 'person') startBrush('person');
    if (initialTool === 'touch') { ensureAnalysis(); startBrush('smooth'); }
  }, [img]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleAuto = () => {
    const s = stRef.current, src = source(); if (!src) return;
    if (s.auto) { commit({ ...s, auto: false, params: autoPrev.current }); return; }
    autoPrev.current = s.params;
    commit({ ...s, auto: true, params: { ...s.params, ...autoParams(bake(src.s, src.w, src.h, s.geo, 256)) } });
  };

  /** 잡티 자동 제거. skin=true면 피부 보정 값까지 한 번에 (얼굴 모양은 바꾸지 않는다) */
  const oneTouch = async (skin: boolean) => {
    const a = await ensureAnalysis(); if (!a || !img) return;
    if (!a.faces.length) { say('얼굴을 찾지 못했습니다'); return; }
    setBusy(skin ? '원터치 보정 중…' : '잡티를 찾는 중…');
    await new Promise((r) => setTimeout(r, 60));
    try {
      const s = stRef.current, base = s.ops.filter((o) => !o.auto);
      const cv = retouched(img, base, newCache(), 2000);
      const ops: Op[] = findBlemishes(cv, a).map((p) => {
        const [dx, dy] = findHealOffset(cv, [p.x, p.y], p.r);
        return { t: 'clone', pts: [p.x, p.y], r: p.r, dx, dy, auto: true };
      });
      free(cv);
      const beauty = skin ? { ...s.beauty, smooth: 55, even: 55, texture: 40, bright: 22, dark: 45, nasolabial: 35, teeth: 30, eyeClear: 30 } : s.beauty;
      commit({ ...s, beauty, ops: [...base, ...ops] });
      say(ops.length ? `잡티 ${ops.length}곳을 지웠어요${skin ? ' · 피부 보정 적용' : ''}` : skin ? '피부 보정을 적용했어요' : '눈에 띄는 잡티를 찾지 못했어요');
    } finally { setBusy(''); }
  };

  /* ── 브러시 도구 (모자이크·복제·잡티·그리기) ── */
  const startBrush = (mode: BrushMode) => {
    setSel(null); setSub(null);
    setBrush({ mode, size: mode === 'heal' ? 25 : 40, color: PALETTE[2], ops: [], strokes: [], warps: [], adj: { bright: 30, contrast: 0, sat: 0, temp: 0 } });
    if (mode === 'clone') say('복사해 올 곳을 먼저 탭하세요');
    if (mode === 'erase') say('지울 대상을 넉넉히 칠하세요');
    if (mode === 'person') ensureAnalysis();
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
    } else if (b.mode === 'person') {
      erasePerson(sp[sp.length - 2], sp[sp.length - 1]);
    } else if (b.mode === 'local') {
      // 이번에 칠한 것들을 편집 하나로 묶어, 값을 바꾸면 전체가 함께 바뀌게 한다
      const strokes = [...(b.ops[0]?.strokes ?? []), { pts: sp, r }];
      setBrush({ ...b, ops: [{ t: 'local', pts: [], r: 0, strokes, adj: b.adj }] });
    } else setBrush({ ...b, ops: [...b.ops, { t: b.mode as Op['t'], pts: sp, r }] });
  };
  const erasePerson = async (u: number, v: number) => {
    const a = await ensureAnalysis(); if (!a || !img) return;
    const strokes = personStrokes(a.raw, u, v, img.naturalWidth, img.naturalHeight);
    if (!strokes) { say('그 자리에서 사람을 찾지 못했어요. 브러시 지우개로 칠해 주세요'); return; }
    setBusy('지우는 중…');
    setTimeout(() => { setBrush((b) => b && { ...b, ops: [...b.ops, { t: 'erase', pts: [], r: 0, strokes }] }); setTimeout(() => setBusy(''), 30); }, 40);
  };
  const brushUndo = () => {
    const b = brush; if (!b) return;
    if (b.mode === 'draw') setBrush({ ...b, strokes: b.strokes.slice(0, -1) });
    else if (b.mode === 'local' && b.ops[0]) { const strokes = b.ops[0].strokes!.slice(0, -1); setBrush({ ...b, ops: strokes.length ? [{ ...b.ops[0], strokes }] : [] }); }
    else if (b.warps.length) setBrush({ ...b, warps: b.mode === 'push' ? b.warps.slice(0, -8) : b.warps.slice(0, -1) });
    else if (b.ops.length) setBrush({ ...b, ops: b.ops.slice(0, -1) });
    else if (b.src) setBrush({ ...b, src: undefined, srcView: undefined, off: undefined });
  };
  const setAdj = (p: Partial<Adj>) => setBrush((b) => b && { ...b, adj: { ...b.adj, ...p }, ops: b.ops.map((o) => ({ ...o, adj: { ...b.adj, ...p } })) });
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
    if (picking && view.current) {
      const v = view.current, x = Math.round(p.pts[0] * (v.width - 1)), y = Math.round(p.pts[1] * (v.height - 1));
      if (x >= 0 && y >= 0 && x < v.width && y < v.height) {
        const d = v.getContext('2d')!.getImageData(x, y, 1, 1).data;
        setBg({ color: '#' + [d[0], d[1], d[2]].map((c) => c.toString(16).padStart(2, '0')).join('') }, true);
      }
      setPicking(false); return;
    }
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
    try {
      const s = stRef.current;
      if (needsAnalysis(s) && !an.current) an.current = await analyze(img);
      setResult(await renderFile(img, s, an.current, assets.current));
      persist();
    } catch (e) { say((e as Error).message); }
    finally { setBusy(''); }
  };

  const enhance = async () => {
    if (!img) return;
    setSel(null); setBusy('화질 개선 화면으로 넘어가는 중…');
    await new Promise((r) => setTimeout(r, 60));
    try {
      const s = stRef.current;
      if (same(s, INIT)) { await persist(); onEnhance(new File([entry.file], 'photo', { type: entry.file.type || 'image/jpeg' })); return; }
      if (needsAnalysis(s) && !an.current) an.current = await analyze(img);
      const f = await renderFile(img, s, an.current, assets.current);
      await persist(); onEnhance(f);
    } catch (e) { say((e as Error).message); setBusy(''); }
  };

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
  const subDot = { light: !!st.light, hsl: st.hsl.some((v) => v !== 0), curve: !same({ ...INIT, curve: st.curve }, INIT), split: st.split.sa > 0 || st.split.ha > 0 };
  const pickTab = (t: Tab) => { setTab(t); setSub(null); setSel(null); setPicking(false); setPinEdit(false); if (t === 'beauty') ensureAnalysis(); };
  type Tool = { id: string; label: string; icon: string; run: () => void; on?: boolean; dot?: boolean; off?: boolean };
  const toolSets: Record<'tools' | 'deco' | 'erase' | 'adjust', Tool[]> = {
    tools: [
      { id: 'crop', label: '자르기', icon: 'crop', run: () => setCropping(true) },
      { id: 'rotate', label: '회전', icon: 'rotate', run: () => commit({ ...stRef.current, geo: rotateGeo(stRef.current.geo) }) },
      { id: 'flip', label: '좌우 반전', icon: 'flip', run: () => commit({ ...stRef.current, geo: flipGeo(stRef.current.geo) }) },
      { id: 'bg-remove', label: '배경 제거', icon: 'addphoto', run: () => { setBg({ mode: 'remove' }, true); }, on: st.bg.mode === 'remove' },
      { id: 'bg-blur', label: 'DSLR', icon: 'vignette', run: () => { setBg({ mode: st.bg.mode === 'blur' ? 'none' : 'blur' }, true); }, on: st.bg.mode === 'blur' },
      { id: 'light', label: '조명', icon: 'flash', run: () => { setTab('tools'); setSub(sub === 'light' ? null : 'light'); }, on: sub === 'light', dot: !!st.light },
      { id: 'local', label: '부분 조정', icon: 'brilliance', run: () => startBrush('local') },
      { id: 'mosaic', label: '모자이크', icon: 'mosaic', run: () => startBrush('mosaic') },
      { id: 'clone', label: '복제', icon: 'clone', run: () => startBrush('clone') },
      { id: 'heal', label: '잡티 지우기', icon: 'heal', run: () => startBrush('heal') },
      { id: 'reset', label: '전체 초기화', icon: 'reset', run: () => { setTool(null); commit(INIT); }, off: !dirty },
    ],
    deco: [
      { id: 'text', label: '텍스트', icon: 'text', run: () => setTextEdit({ value: '' }) },
      { id: 'sticker', label: '스티커', icon: 'sticker', run: () => { setTab('deco'); setSub(sub === 'sticker' ? null : 'sticker'); }, on: sub === 'sticker' },
      { id: 'shape', label: '도형', icon: 'shape', run: () => { setTab('deco'); setSub(sub === 'shape' ? null : 'shape'); }, on: sub === 'shape' },
      { id: 'draw', label: '브러시', icon: 'brush', run: () => startBrush('draw') },
      { id: 'photo', label: '사진 추가', icon: 'addphoto', run: () => photoInput.current?.click() },
      { id: 'date', label: '날짜', icon: 'date', run: addDate },
    ],
    erase: [
      { id: 'person', label: '인물 지우개', icon: 'eraser', run: () => startBrush('person') },
      { id: 'erase', label: '브러시 지우개', icon: 'brush', run: () => startBrush('erase') },
    ],
    adjust: [
      { id: 'auto', label: '자동 조정', icon: 'auto', run: toggleAuto, on: st.auto },
      ...(['hsl', 'curve', 'split'] as const).map((k) => ({ id: k, label: { hsl: 'HSL', curve: '커브', split: '스플릿 톤' }[k], icon: k, on: sub === k, dot: subDot[k], run: () => { setTab('adjust'); setSub(sub === k ? null : k); setTool(null); } })),
      ...ADJUST.map((a) => ({ id: a.key, label: a.label, icon: { lux: 'effect', detail: 'grain' }[a.key as 'lux' | 'detail'] ?? a.key, on: a.key === tool && !sub, dot: st.params[a.key] !== 0, run: () => { setTab('adjust'); setSub(null); setTool(a.key === tool && !sub ? null : a.key); } })),
    ],
  };
  const allTools = [...toolSets.tools, ...toolSets.deco, ...toolSets.erase, ...toolSets.adjust].filter((t) => t.id !== 'reset');
  const togglePin = (id: string) => {
    const next = pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id];
    setPins(next);
    try { localStorage.setItem('dewy-pins', JSON.stringify(next)); } catch { /* 저장 불가 시 이번 실행에서만 유지 */ }
  };
  const toolButton = (t: Tool, key = t.id) => (
    <button key={key} className={t.on && !pinEdit ? 'tool on' : 'tool'} disabled={t.off} onClick={pinEdit ? () => togglePin(t.id) : t.run}>
      <Icon name={t.icon} /><span>{t.label}</span>{pinEdit ? pins.includes(t.id) && <b className="pin">★</b> : t.dot && <em />}
    </button>
  );
  const beautyDirty = !same({ ...INIT, beauty: st.beauty, warps: st.warps, stretch: st.stretch }, INIT) || st.ops.some((o) => o.auto);
  const pickPreset = (kind: 'filter' | 'effect') => (id: string | null) => {
    const prev = stRef.current[kind];
    const match = kind === 'filter' ? my.find((f) => f.id === id)?.match : undefined;
    commit({ ...stRef.current, [kind]: id ? { id, amt: prev?.id === id ? prev.amt : match ? 100 : kind === 'filter' ? 80 : 70, ...(match && { match }) } : null });
  };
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
            {sub === 'light' && st.light && !brush && !compare && (() => {
              const L = layout.current;
              return <i className="light-dot" data-nozoom style={{ left: `${((L.x + st.light.x * L.w) / L.W) * 100}%`, top: `${((L.y + st.light.y * L.h) / L.H) * 100}%`, background: st.light.color }}
                onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const b = view.current!.getBoundingClientRect(), cl = (v: number) => Math.max(0, Math.min(1, v));
                  const x = cl((((e.clientX - b.left) / b.width) * L.W - L.x) / L.w), y = cl((((e.clientY - b.top) / b.height) * L.H - L.y) / L.h);
                  live({ light: { ...stRef.current.light!, x, y } });
                }}
                onPointerUp={() => commit()} />;
            })()}
            {selLayer && !brush && !compare && (
              <LayerBox layer={selLayer} aspect={aspect} onChange={(p) => patchLayer(selLayer.id, p)} onCommit={() => commit()} onDelete={() => removeLayer(selLayer.id)} />
            )}
          </div>
        </div>
        {!img && <div className="msg">불러오는 중…</div>}
        {compare && <span className="badge">원본</span>}
        {dirty && !brush && (
          <button className="reset-all" onClick={() => { setSel(null); setTool(null); setSub(null); commit(INIT); say('모두 취소했어요. 위의 ↶ 버튼으로 되살릴 수 있어요'); }}>
            <Icon name="reset" size={18} />전체 취소
          </button>
        )}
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
            {brush.mode === 'person' && <p className="hint">지울 사람을 탭하세요. 주인공과 붙어 있으면 브러시 지우개를 쓰세요</p>}
            {brush.mode === 'smooth' && <p className="hint">매끈하게 만들 곳을 문지르세요</p>}
            {brush.mode === 'erase' && <p className="hint">지울 대상을 칠하면 주변 무늬로 채웁니다</p>}
            {(brush.mode === 'wrinkle' || brush.mode === 'bright') && <p className="hint">원하는 곳을 문지르세요</p>}
            {brush.mode === 'push' && <p className="hint">밀고 싶은 방향으로 끌어 주세요</p>}
            {(brush.mode === 'slimspot' || brush.mode === 'grow') && <p className="hint">원하는 곳을 탭하세요. 여러 번 탭하면 강해집니다</p>}
            {brush.mode === 'local' && <div className="stack">
              {([['bright', '밝기'], ['contrast', '대비'], ['sat', '채도'], ['temp', '온도']] as const).map(([k, label]) => (
                <Slider key={k} label={label} value={brush.adj[k]} min={-100} max={100} onChange={(v) => setAdj({ [k]: v })} onCommit={() => {}} />
              ))}
            </div>}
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
            {sub === 'light' && <LightPanel light={st.light} onChange={(light) => live({ light })} onCommit={() => commit()} />}
            {tab === 'adjust' && sub === 'split' && <SplitPanel split={st.split} onChange={(split) => live({ split })} onCommit={() => commit()} />}
            {tab === 'deco' && sub === 'sticker' && <StickerPanel onPick={(s) => addLayer({ kind: 'sticker', size: 0.16, text: s })} />}
            {tab === 'deco' && sub === 'shape' && <ShapePanel onPick={(s) => addLayer({ kind: 'shape', size: 0.3, shape: s, color: '#ffffff', fill: false })} />}

            {tab === 'beauty' && <BeautyPanel beauty={st.beauty} stretch={st.stretch} dirty={beautyDirty} onBeauty={setBeauty} onStretch={setStretch} onCommit={() => commit()}
              onAuto={async () => { await needFace(); commit({ ...stRef.current, beauty: { ...stRef.current.beauty, ...AUTO_BEAUTY } }); }}
              onReset={() => commit({ ...st, beauty: BEAUTY0, warps: [], stretch: null, ops: st.ops.filter((o) => !o.auto) })}
              onOneTouch={() => oneTouch(true)} onSpots={() => oneTouch(false)} onBrush={startBrush}
              onGroup={(g) => { if (g === 'face' || g === 'makeup') needFace(); }} />}
            {tab === 'bg' && <BgPanel bg={st.bg} onChange={setBg} onCommit={() => commit()} onPhoto={() => bgInput.current?.click()}
              ratio={st.frame?.id.startsWith('fit') ? st.frame.id : null} picking={picking} onEyedrop={() => { setPicking(!picking); if (!picking) say('사진에서 원하는 색을 탭하세요'); }}
              onRatio={(id) => commit({ ...stRef.current, frame: id ? { id, color: stRef.current.bg.mode === 'color' ? stRef.current.bg.color : '#ffffff' } : null })} />}
            {tab === 'hd' && <div className="sub hd-tab">
              <p className="hint">지금까지 편집한 사진을 더 크고 선명하게 만듭니다. 기기에서 처리해 시간이 걸릴 수 있어요.</p>
              <button className="pill accent" onClick={enhance} disabled={!img}>AI 화질 개선 시작</button>
            </div>}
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
            {(tab === 'tools' || tab === 'deco' || tab === 'erase' || tab === 'adjust') && (
              <div className="tools">{toolSets[tab].map((t) => toolButton(t))}</div>
            )}
            {tab === 'fav' && <>
              <div className="cats"><button className="on">즐겨찾기</button><span className="grow" /><button className="pill-s" onClick={() => setPinEdit(!pinEdit)}>{pinEdit ? '완료' : '편집'}</button></div>
              {pinEdit && <p className="hint">자주 쓰는 도구를 눌러 ★ 표시하세요</p>}
              <div className="tools">
                {(pinEdit ? allTools : pins.flatMap((id) => allTools.filter((t) => t.id === id))).map((t) => toolButton(t))}
                {!pinEdit && !pins.length && <p className="hint">오른쪽 위 편집을 눌러 도구를 담아 주세요</p>}
              </div>
            </>}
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
      {result && <SaveSheet files={[result]} onClose={() => setResult(null)} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
