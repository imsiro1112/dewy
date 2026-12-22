import { useRef, useState } from 'react';
import { LINE, curveAt, type Curve, type Split } from '../gl/renderer';
import { FONTS, FRAMES, FRAME_COLORS, BLUR_BG, PALETTE, SHAPES, STICKERS, type Frame, type Layer } from '../lib/layers';
import type { Preset } from '../lib/looks';
import Icon from './Icon';
import Slider from './Slider';

/* 필터·이펙트·템플릿 공용: 미리보기 썸네일 줄 */
export function ThumbRow({ items: all, cats, thumbs, value, onPick, favs = [], onFollow }: {
  onFollow?: () => void;
  favs?: string[];
  items: Preset[]; cats?: string[]; thumbs: Record<string, string>; value: string | null; onPick: (id: string | null) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [cat, setCat] = useState(cats?.[0]);
  // 즐겨찾기한 항목을 맨 앞으로
  const items = [...favs.flatMap((id) => all.filter((i) => i.id === id)), ...all.filter((i) => !favs.includes(i.id))];
  const jump = (c: string) => {
    setCat(c);
    row.current?.querySelector(`[data-cat="${c}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  };
  return (
    <>
      {cats && <div className="cats">{cats.map((c) => <button key={c} className={c === cat ? 'on' : ''} onClick={() => jump(c)}>{c}</button>)}</div>}
      <div className="thumbs" ref={row}>
        <button className={value === null ? 'thumb none on' : 'thumb none'} onClick={() => onPick(null)}><Icon name="none" size={30} /><span>없음</span></button>
        {onFollow && <button className="thumb none" onClick={onFollow}><Icon name="addphoto" size={30} /><span>따라하기</span></button>}
        {items.map((it) => (
          <button key={it.id} data-cat={it.cat} className={it.id === value ? 'thumb on' : 'thumb'} onClick={() => onPick(it.id)}>
            {thumbs[it.id] ? <img src={thumbs[it.id]} alt="" /> : <i />}<span>{favs.includes(it.id) ? '★ ' : ''}{it.name}</span>
          </button>
        ))}
      </div>
    </>
  );
}

export function Swatches({ colors, value, onPick, custom = true }: { colors: string[]; value?: string; onPick: (c: string) => void; custom?: boolean }) {
  return (
    <div className="swatches">
      {colors.map((c) => (
        <button key={c} className={c === value ? 'on' : ''} aria-label={`색 ${c}`} onClick={() => onPick(c)}
          style={c === BLUR_BG ? undefined : { background: c }}>{c === BLUR_BG && <span>흐림</span>}</button>
      ))}
      {custom && <label className="custom" aria-label="직접 고르기"><input type="color" value={value?.startsWith('#') ? value : '#ffffff'} onChange={(e) => onPick(e.target.value)} /></label>}
    </div>
  );
}

const BAND_COLORS = ['#ff3b30', '#ff9500', '#ffd60a', '#34c759', '#32d4c8', '#2f6bff', '#a55eea', '#ff4fa3'];
const BAND_NAMES = ['빨강', '주황', '노랑', '초록', '청록', '파랑', '보라', '자홍'];
export function HslPanel({ hsl, onChange, onCommit }: { hsl: number[]; onChange: (h: number[]) => void; onCommit: () => void }) {
  const [band, setBand] = useState(1);
  const set = (k: number) => (v: number) => { const n = hsl.slice(); n[band * 3 + k] = v; onChange(n); };
  return (
    <div className="sub">
      <div className="swatches bands">
        {BAND_COLORS.map((c, i) => (
          <button key={c} className={i === band ? 'on' : ''} style={{ background: c }} aria-label={BAND_NAMES[i]} onClick={() => setBand(i)}>
            {[0, 1, 2].some((k) => hsl[i * 3 + k] !== 0) && <em />}
          </button>
        ))}
      </div>
      <Slider label="색조" value={hsl[band * 3]} min={-100} max={100} onChange={set(0)} onCommit={onCommit} />
      <Slider label="채도" value={hsl[band * 3 + 1]} min={-100} max={100} onChange={set(1)} onCommit={onCommit} />
      <Slider label="밝기" value={hsl[band * 3 + 2]} min={-100} max={100} onChange={set(2)} onCommit={onCommit} />
    </div>
  );
}

const CH: { k: keyof Curve; label: string; color: string }[] = [
  { k: 'm', label: '전체', color: '#ffffff' }, { k: 'r', label: 'R', color: '#ff5c4a' }, { k: 'g', label: 'G', color: '#34c759' }, { k: 'b', label: 'B', color: '#4d8dff' },
];
export function CurvePanel({ curve, onChange, onCommit }: { curve: Curve; onChange: (c: Curve) => void; onCommit: () => void }) {
  const [ch, setCh] = useState<keyof Curve>('m');
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const pts = curve[ch], color = CH.find((c) => c.k === ch)!.color;
  let d = '';
  for (let i = 0; i <= 40; i++) d += `${i ? 'L' : 'M'}${(i / 40) * 100} ${(1 - curveAt(pts, i / 40)) * 100}`;
  const move = (e: React.PointerEvent) => {
    if (drag.current === null) return;
    const r = svg.current!.getBoundingClientRect(), n = pts.slice();
    n[drag.current] = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    onChange({ ...curve, [ch]: n });
  };
  const end = () => { if (drag.current !== null) { drag.current = null; onCommit(); } };
  return (
    <div className="sub curve">
      <div className="chips">
        {CH.map((c) => <button key={c.k} className={c.k === ch ? 'chip on' : 'chip'} onClick={() => setCh(c.k)}>{c.label}</button>)}
        <button className="chip" onClick={() => { onChange({ ...curve, [ch]: LINE }); setTimeout(onCommit); }}>초기화</button>
      </div>
      <div className="curve-box" data-nozoom onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <svg ref={svg} viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M25 0v100M50 0v100M75 0v100M0 25h100M0 50h100M0 75h100" stroke="#333" strokeWidth="1" vectorEffect="non-scaling-stroke" fill="none" />
          <path d="M0 100 100 0" stroke="#444" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" fill="none" />
          <path d={d} stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" />
        </svg>
        {pts.map((y, i) => (
          <b key={i} style={{ left: `${i * 25}%`, top: `${(1 - y) * 100}%`, borderColor: color }}
            onPointerDown={(e) => { e.currentTarget.parentElement!.setPointerCapture(e.pointerId); drag.current = i; }} />
        ))}
      </div>
    </div>
  );
}

const RAINBOW = 'linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)';
export function SplitPanel({ split, onChange, onCommit }: { split: Split; onChange: (s: Split) => void; onCommit: () => void }) {
  const set = (k: keyof Split) => (v: number) => onChange({ ...split, [k]: v });
  return (
    <div className="sub">
      <Slider label="그림자 색" value={split.sh} min={0} max={360} bg={RAINBOW} onChange={set('sh')} onCommit={onCommit} />
      <Slider label="그림자 강도" value={split.sa} min={0} max={100} onChange={set('sa')} onCommit={onCommit} />
      <Slider label="밝은 곳 색" value={split.hh} min={0} max={360} bg={RAINBOW} onChange={set('hh')} onCommit={onCommit} />
      <Slider label="밝은 곳 강도" value={split.ha} min={0} max={100} onChange={set('ha')} onCommit={onCommit} />
    </div>
  );
}

export function FramePanel({ frame, thumbs, onPick }: { frame: Frame | null; thumbs: Record<string, string>; onPick: (f: Frame | null) => void }) {
  const def = FRAMES.find((f) => f.id === frame?.id);
  const fit = frame?.id.startsWith('fit');
  return (
    <>
      <div className="slider-slot">
        {def?.colors && frame && <Swatches colors={fit ? [BLUR_BG, ...FRAME_COLORS] : FRAME_COLORS} value={frame.color} onPick={(c) => onPick({ ...frame, color: c })} />}
        {!def?.colors && <p className="hint">{frame ? '색을 바꿀 수 없는 템플릿입니다' : '템플릿을 선택하세요'}</p>}
      </div>
      <div className="frames">
      <ThumbRow items={FRAMES.map((f) => ({ ...f, cat: '' }))} thumbs={thumbs} value={frame?.id ?? null}
        onPick={(id) => onPick(id ? { id, color: id.startsWith('fit') ? BLUR_BG : frame?.color && frame.color !== BLUR_BG ? frame.color : '#ffffff' } : null)} />
      </div>
    </>
  );
}

export function StickerPanel({ onPick }: { onPick: (s: string) => void }) {
  return <div className="sub stickers">{STICKERS.map((s) => <button key={s} onClick={() => onPick(s)}>{s}</button>)}</div>;
}
export function ShapePanel({ onPick }: { onPick: (s: string) => void }) {
  return <div className="sub shapes">{SHAPES.map((s) => <button key={s} aria-label={s} onClick={() => onPick(s)}><Icon name={s} size={30} /></button>)}</div>;
}

/* 선택한 레이어의 옵션 */
export function LayerPanel({ layer, onChange, onEdit, onCopy, onDelete, onDone }: {
  layer: Layer; onChange: (p: Partial<Layer>) => void; onEdit: () => void; onCopy: () => void; onDelete: () => void; onDone: () => void;
}) {
  const colored = layer.kind === 'text' || layer.kind === 'shape';
  return (
    <div className="sub layer-panel">
      {colored && <Swatches colors={PALETTE} value={layer.color} onPick={(c) => onChange({ color: c })} />}
      {layer.kind === 'text' && (
        <div className="chips">
          {FONTS.map((f, i) => <button key={f.name} className={(layer.font ?? 0) === i ? 'chip on' : 'chip'} onClick={() => onChange({ font: i })}>{f.name}</button>)}
          <button className={layer.bold ? 'chip on' : 'chip'} onClick={() => onChange({ bold: !layer.bold })}>굵게</button>
          <button className={layer.bg ? 'chip on' : 'chip'} onClick={() => onChange({ bg: !layer.bg })}>배경</button>
        </div>
      )}
      {layer.kind === 'shape' && layer.shape !== 'line' && layer.shape !== 'arrow' && (
        <div className="chips"><button className={layer.fill ? 'chip on' : 'chip'} onClick={() => onChange({ fill: !layer.fill })}>채우기</button></div>
      )}
      <div className="layer-actions">
        {layer.kind === 'text' && <button onClick={onEdit}><Icon name="edit" size={22} /><span>글 수정</span></button>}
        <button onClick={onCopy}><Icon name="copy" size={22} /><span>복제</span></button>
        <button onClick={onDelete}><Icon name="trash" size={22} /><span>삭제</span></button>
        <button className="accent" onClick={onDone}><Icon name="check" size={22} /><span>완료</span></button>
      </div>
    </div>
  );
}
