import { useEffect, useRef, useState } from 'react';
import { Renderer, type RenderInput } from '../gl/renderer';
import { bake, oriented, rotateGeo, flipGeo, FULL, type Crop, type Geo } from '../lib/geometry';
import { useFit } from '../lib/hooks';
import Icon from './Icon';
import Slider from './Slider';

type Props = { src: CanvasImageSource; iw: number; ih: number; geo: Geo; input: RenderInput; onCancel: () => void; onDone: (g: Geo) => void };
const RATIOS: { label: string; v: number | null | 'orig' }[] = [
  { label: '자유', v: null }, { label: '원본', v: 'orig' }, { label: '1:1', v: 1 }, { label: '4:5', v: 4 / 5 },
  { label: '3:4', v: 3 / 4 }, { label: '9:16', v: 9 / 16 }, { label: '4:3', v: 4 / 3 }, { label: '16:9', v: 16 / 9 },
];
const MIN = 0.1;
type Mode = 'move' | 'tl' | 'tr' | 'bl' | 'br';

export default function CropTool({ src: img, iw, ih, geo: initial, input, onCancel, onDone }: Props) {
  const [geo, setGeo] = useState<Geo>(initial);
  const [ratio, setRatio] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const rend = useRef<Renderer | null>(null);
  const drag = useRef<{ mode: Mode; sx: number; sy: number; start: Crop } | null>(null);
  const { W, H } = oriented(iw, ih, geo);
  const fit = useFit(stage, W / H, 22);

  useEffect(() => {
    rend.current = new Renderer(canvas.current!);
    return () => rend.current?.dispose();
  }, []);
  useEffect(() => {
    const r = rend.current; if (!r) return;
    r.setSource(bake(img, iw, ih, geo, 1400, Infinity, false));
    r.render({ ...input, params: { ...input.params, vignette: 0 } });
  }, [img, iw, ih, geo.rot, geo.flip, geo.angle, input]);

  /** 정규화 좌표 기준 비율 (가로/세로) */
  const normRatio = (i: number) => {
    const v = RATIOS[i].v;
    if (v === null) return null;
    return ((v === 'orig' ? W / H : v) * H) / W;
  };
  const pickRatio = (i: number, g = geo) => {
    setRatio(i);
    const v = RATIOS[i].v; if (v === null) return;
    const o = oriented(iw, ih, g), rn = ((v === 'orig' ? o.W / o.H : v) * o.H) / o.W;
    const w = rn >= 1 ? 1 : rn, h = rn >= 1 ? 1 / rn : 1;
    setGeo({ ...g, crop: { x: (1 - w) / 2, y: (1 - h) / 2, w, h } });
  };

  const start = (mode: Mode) => (e: React.PointerEvent) => {
    e.stopPropagation();
    box.current!.setPointerCapture(e.pointerId);
    drag.current = { mode, sx: e.clientX, sy: e.clientY, start: geo.crop };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const r = box.current!.getBoundingClientRect();
    const dx = (e.clientX - d.sx) / r.width, dy = (e.clientY - d.sy) / r.height, s = d.start;
    const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    let c: Crop;
    if (d.mode === 'move') c = { ...s, x: cl(s.x + dx, 0, 1 - s.w), y: cl(s.y + dy, 0, 1 - s.h) };
    else {
      const left = d.mode[1] === 'l', top = d.mode[0] === 't';
      const ax = left ? s.x + s.w : s.x, ay = top ? s.y + s.h : s.y;
      let w = left ? cl(s.w - dx, MIN, ax) : cl(s.w + dx, MIN, 1 - ax);
      let h = top ? cl(s.h - dy, MIN, ay) : cl(s.h + dy, MIN, 1 - ay);
      const rn = normRatio(ratio);
      if (rn) { if (w / h > rn) w = h * rn; else h = w / rn; }
      c = { x: left ? ax - w : ax, y: top ? ay - h : ay, w, h };
    }
    setGeo((g) => ({ ...g, crop: c }));
  };
  const end = () => { drag.current = null; };

  const c = geo.crop;
  return (
    <div className="editor">
      <header className="topbar"><span className="mode-title">자르기</span></header>
      <div className="stage" ref={stage}>
        <div className="crop-box" ref={box} style={{ width: fit.w, height: fit.h }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          <canvas ref={canvas} />
          <div className="crop-rect" onPointerDown={start('move')}
            style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` }}>
            <i className="g v1" /><i className="g v2" /><i className="g h1" /><i className="g h2" />
            {(['tl', 'tr', 'bl', 'br'] as Mode[]).map((m) => <b key={m} className={`handle ${m}`} onPointerDown={start(m)} />)}
          </div>
        </div>
      </div>
      <div className="panel">
        <Slider label="수평" value={Math.round(geo.angle)} min={-30} max={30} onChange={(v) => setGeo({ ...geo, angle: v })} onCommit={() => {}} />
        <div className="chips">
          {RATIOS.map((r, i) => <button key={r.label} className={i === ratio ? 'chip on' : 'chip'} onClick={() => pickRatio(i)}>{r.label}</button>)}
        </div>
        <div className="confirm">
          <button onClick={onCancel} aria-label="취소"><Icon name="close" /></button>
          <div className="confirm-mid">
            <button onClick={() => { const g = rotateGeo(geo); if (RATIOS[ratio].v === null) setGeo(g); else pickRatio(ratio, g); }}><Icon name="rotate" size={22} /><span>회전</span></button>
            <button onClick={() => setGeo(flipGeo(geo))}><Icon name="flip" size={22} /><span>반전</span></button>
            <button onClick={() => { setRatio(0); setGeo({ rot: 0, flip: false, angle: 0, crop: FULL }); }}><Icon name="reset" size={22} /><span>초기화</span></button>
          </div>
          <button className="accent" onClick={() => onDone(geo)} aria-label="적용"><Icon name="check" /></button>
        </div>
      </div>
    </div>
  );
}
