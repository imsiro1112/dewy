import type { Recent } from '../lib/store';
import Icon from './Icon';

type Props = { recents: Recent[]; onPick: (tool?: string) => void; onOpen: (r: Recent) => void; onClear: () => void };
const SHORTCUTS = [
  { key: 'hd', label: 'AI 화질 개선' }, { key: 'batch', label: '여러 장 보정' }, { key: 'beauty', label: '뷰티' }, { key: 'bg', label: '배경' }, { key: 'person', label: '인물 지우개' }, { key: 'touch', label: '터치 보정' },
  { key: 'filter', label: '필터' }, { key: 'effect', label: '이펙트' },
  { key: 'text', label: '텍스트' }, { key: 'frame', label: '템플릿' },
];

export default function Home({ recents, onPick, onOpen, onClear }: Props) {
  return (
    <div className="home">
      <header className="home-head"><h1>DEWY</h1></header>
      <button className="cta" onClick={() => onPick()}><Icon name="photo" size={28} /><span>사진 편집</span></button>
      <div className="grid">
        {SHORTCUTS.map((s) => (
          <button key={s.key} onClick={() => onPick(s.key)}><Icon name={{ beauty: 'auto', bg: 'addphoto', person: 'eraser', touch: 'brush' }[s.key] ?? s.key} size={30} /><span>{s.label}</span></button>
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
