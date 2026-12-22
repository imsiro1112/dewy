import { useRef } from 'react';
import { layerBox, type Layer } from '../lib/layers';
import Icon from './Icon';

const mctx = document.createElement('canvas').getContext('2d')!;
/** 너비 1000 기준 레이어 크기 */
export const measure = (l: Layer) => layerBox(l, 1000, mctx);

/** 사용자가 탭한 위치(0~1)에 있는 가장 위 레이어 */
export function hitLayer(layers: Layer[], u: number, v: number, aspect: number): Layer | null {
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i], { w, h } = measure(l);
    const dx = (u - l.x) * 1000, dy = ((v - l.y) * 1000) / aspect;
    const x = dx * Math.cos(-l.rot) - dy * Math.sin(-l.rot), y = dx * Math.sin(-l.rot) + dy * Math.cos(-l.rot);
    if (Math.abs(x) <= w / 2 + 20 && Math.abs(y) <= h / 2 + 20) return l;
  }
  return null;
}

type Props = { layer: Layer; aspect: number; onChange: (p: Partial<Layer>) => void; onCommit: () => void; onDelete: () => void };

/** 선택한 레이어 주위의 조작 상자: 끌어서 이동, 모서리 손잡이로 크기·회전 */
export default function LayerBox({ layer, aspect, onChange, onCommit, onDelete }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef<null | { mode: 'move' | 'spin'; sx: number; sy: number; l: Layer; d0: number; a0: number }>(null);
  const { w, h } = measure(layer);
  const center = () => {
    const r = el.current!.parentElement!.getBoundingClientRect();
    return { r, cx: r.left + layer.x * r.width, cy: r.top + layer.y * r.height };
  };
  const start = (mode: 'move' | 'spin') => (e: React.PointerEvent) => {
    e.stopPropagation();
    el.current!.setPointerCapture(e.pointerId);
    const { cx, cy } = center();
    drag.current = { mode, sx: e.clientX, sy: e.clientY, l: layer, d0: Math.hypot(e.clientX - cx, e.clientY - cy) || 1, a0: Math.atan2(e.clientY - cy, e.clientX - cx) };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const r = el.current!.parentElement!.getBoundingClientRect();
    if (d.mode === 'move') {
      onChange({ x: Math.max(0, Math.min(1, d.l.x + (e.clientX - d.sx) / r.width)), y: Math.max(0, Math.min(1, d.l.y + (e.clientY - d.sy) / r.height)) });
    } else {
      const cx = r.left + d.l.x * r.width, cy = r.top + d.l.y * r.height;
      const k = Math.hypot(e.clientX - cx, e.clientY - cy) / d.d0;
      onChange({ size: Math.max(0.02, Math.min(1.5, d.l.size * k)), rot: d.l.rot + Math.atan2(e.clientY - cy, e.clientX - cx) - d.a0 });
    }
  };
  const end = () => { if (drag.current) { drag.current = null; onCommit(); } };
  return (
    <div ref={el} className="layer-box" data-nozoom onPointerDown={start('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      style={{ left: `${layer.x * 100}%`, top: `${layer.y * 100}%`, width: `${w / 10}%`, height: `${(h / 10) * aspect}%`, transform: `translate(-50%,-50%) rotate(${layer.rot}rad)` }}>
      <button className="lb-del" aria-label="삭제" onPointerDown={(e) => e.stopPropagation()} onClick={onDelete}><Icon name="close" size={16} /></button>
      <b className="lb-spin" aria-label="크기·회전" onPointerDown={start('spin')}><Icon name="rotate" size={16} /></b>
    </div>
  );
}
