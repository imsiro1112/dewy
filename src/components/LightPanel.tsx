import type { Light } from '../gl/renderer';
import Slider from './Slider';

const PRESETS: { name: string; light: Light }[] = [
  { name: '자연광', light: { x: 0.3, y: 0.2, r: 0.75, amt: 45, dim: 0, color: '#fff4e0' } },
  { name: '노을', light: { x: 0.85, y: 0.3, r: 0.7, amt: 60, dim: 25, color: '#ff9a4d' } },
  { name: '스튜디오', light: { x: 0.5, y: 0.3, r: 0.5, amt: 45, dim: 55, color: '#ffffff' } },
  { name: '네온', light: { x: 0.12, y: 0.45, r: 0.55, amt: 75, dim: 40, color: '#d24dff' } },
  { name: '푸른빛', light: { x: 0.88, y: 0.45, r: 0.6, amt: 65, dim: 35, color: '#4da6ff' } },
  { name: '역광', light: { x: 0.5, y: 0.02, r: 0.6, amt: 80, dim: 20, color: '#ffe2b0' } },
];

export default function LightPanel({ light, onChange, onCommit }: { light: Light | null; onChange: (l: Light | null) => void; onCommit: () => void }) {
  const pick = (l: Light | null) => { onChange(l); setTimeout(onCommit); };
  return (
    <div className="sub">
      <div className="chips batch-chips scroll">
        <button className={light ? 'chip' : 'chip on'} onClick={() => pick(null)}>없음</button>
        {PRESETS.map((p) => <button key={p.name} className={light?.color === p.light.color ? 'chip on' : 'chip'} onClick={() => pick(p.light)}>{p.name}</button>)}
      </div>
      {light ? <>
        <Slider label="밝기" value={light.amt} min={0} max={100} onChange={(amt) => onChange({ ...light, amt })} onCommit={onCommit} />
        <Slider label="범위" value={Math.round(light.r * 100)} min={15} max={130} onChange={(r) => onChange({ ...light, r: r / 100 })} onCommit={onCommit} />
        <Slider label="주변 어둡게" value={light.dim} min={0} max={100} onChange={(dim) => onChange({ ...light, dim })} onCommit={onCommit} />
        <p className="hint pad">사진 위의 동그라미를 끌어 빛의 위치를 옮기세요</p>
      </> : <p className="hint pad">조명을 선택하세요</p>}
    </div>
  );
}
