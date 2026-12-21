import type { Recent } from '../lib/store';
import Icon from './Icon';

type Props = { recents: Recent[]; onPick: (tool?: string) => void; onOpen: (r: Recent) => void; onClear: () => void };
const SHORTCUTS = [
  { key: 'auto', label: '자동 조정' }, { key: 'crop', label: '자르기' }, { key: 'brightness', label: '밝기' }, { key: 'contrast', label: '대비' },
  { key: 'saturation', label: '채도' }, { key: 'temperature', label: '온도' }, { key: 'sharpen', label: '선명하게' }, { key: 'vignette', label: '비네트' },
];

export default function Home({ recents, onPick, onOpen, onClear }: Props) {
  return (
    <div className="home">
      <header className="home-head"><h1>DEWY</h1></header>
      <button className="cta" onClick={() => onPick()}><Icon name="photo" size={28} /><span>사진 편집</span></button>
      <div className="grid">
        {SHORTCUTS.map((s) => (
          <button key={s.key} onClick={() => onPick(s.key)}><Icon name={s.key} size={30} /><span>{s.label}</span></button>
        ))}
      </div>
      {recents.length > 0 && (
        <section>
          <div className="sec-head"><h2>최근 편집</h2><button onClick={onClear}>모두 지우기</button></div>
          <div className="recents">
            {recents.map((r) => <button key={r.id} onClick={() => onOpen(r)}><img src={r.thumb} alt="최근 편집한 사진" /></button>)}
          </div>
        </section>
      )}
      <p className="foot">사진은 이 기기 안에서만 처리되며 어디에도 전송되지 않습니다.</p>
    </div>
  );
}
