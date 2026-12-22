import { useEffect, useMemo, useRef, useState } from 'react';
import { NEUTRAL, Renderer } from '../gl/renderer';
import { FILTERS } from '../lib/looks';
import { loadMy } from '../lib/match';
import { bake, GEO0 } from '../lib/geometry';
import { autoParams } from '../lib/auto';
import { INIT, normalize, type EditState, type Recent } from '../lib/store';
import { loadImage, renderFile, toInput } from '../lib/export';
import type { Assets } from '../lib/layers';
import Icon from './Icon';
import Slider from './Slider';
import SaveSheet from './SaveSheet';

export const BATCH_MAX = 20;

export default function Batch({ files, recents, onExit }: { files: File[]; recents: Recent[]; onExit: () => void }) {
  const [filter, setFilter] = useState<EditState['filter']>(null);
  const [auto, setAuto] = useState(false);
  const [from, setFrom] = useState<Recent | null>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<File[] | null>(null);
  const small = useRef<HTMLCanvasElement[]>([]);
  const my = useMemo(loadMy, []);
  const list = useMemo(() => [...my.map((f) => ({ id: f.id, name: f.name, match: f.match })), ...FILTERS.map((f) => ({ id: f.id, name: f.name, match: undefined }))], [my]);
  const [loaded, setLoaded] = useState(0);

  useEffect(() => {
    let dead = false;
    (async () => {
      small.current = [];
      for (const f of files) {
        try {
          const img = await loadImage(f);
          if (dead) return;
          small.current.push(bake(img, img.naturalWidth, img.naturalHeight, GEO0, 320));
          URL.revokeObjectURL(img.src);
          setLoaded(small.current.length);
        } catch { setError('열 수 없는 사진은 건너뛰었습니다'); }
      }
    })();
    return () => { dead = true; };
  }, [files]);

  /** 사진 한 장에 적용할 설정: 최근 편집에서 색·보정만 가져오고, 자르기·글자·지우기는 제외 */
  const stateFor = (c: HTMLCanvasElement): EditState => {
    const src = from ? normalize(from.state) : null;
    const s: EditState = src
      ? { ...INIT, params: src.params, hsl: src.hsl, curve: src.curve, split: src.split, filter: src.filter, effect: src.effect, beauty: src.beauty, bg: src.bg, frame: src.frame && { ...src.frame, cells: undefined }, light: src.light }
      : { ...INIT };
    if (filter) s.filter = filter;
    if (auto) s.params = { ...s.params, ...autoParams(c) };
    return s;
  };

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      let r: Renderer | null = null;
      try {
        r = new Renderer(document.createElement('canvas'), true);
        setThumbs(small.current.map((c) => { r!.setSource(c); r!.render(filter || auto || from ? toInput(stateFor(c)) : NEUTRAL); return r!.canvas.toDataURL('image/jpeg', 0.8); }));
      } finally { r?.dispose(); }
    }, 60);
    return () => clearTimeout(t);
  }, [loaded, filter, auto, from]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    const out: File[] = [];
    let failed = 0;
    const assets: Assets = new Map();
    try { for (const [id, blob] of Object.entries(from?.assets ?? {})) assets.set(id, { blob, img: await loadImage(blob) }); } catch { /* 배경 사진을 못 읽으면 배경 교체만 빠진다 */ }
    for (let i = 0; i < files.length; i++) {
      setBusy(`${i + 1} / ${files.length} 처리 중…`);
      await new Promise((r) => setTimeout(r, 40));
      try {
        const img = await loadImage(files[i]);
        const probe = bake(img, img.naturalWidth, img.naturalHeight, GEO0, 256);
        out.push(await renderFile(img, stateFor(probe), null, assets, `_${i + 1}`));
        URL.revokeObjectURL(img.src);
      } catch { failed++; }
    }
    setBusy('');
    setError(failed ? `${failed}장은 처리하지 못했습니다` : '');
    if (out.length) setResult(out);
  };
  const changed = !!(filter || auto || from);

  return (
    <div className="editor">
      <header className="topbar">
        <button onClick={onExit} aria-label="뒤로"><Icon name="back" /></button>
        <span className="mode-title">여러 장 보정 · {files.length}장</span>
        <button className="save" disabled={!changed || loaded === 0} onClick={run}><Icon name="download" size={20} />저장</button>
      </header>
      <div className="stage batch-grid">
        {thumbs.map((t, i) => <img key={i} src={t} alt={`사진 ${i + 1}`} />)}
        {!thumbs.length && <div className="working"><div className="spinner" /></div>}
      </div>
      <div className="panel">
        {error && <p className="hint pad">{error}</p>}
        <div className="chips batch-chips">
          <button className={auto ? 'chip on' : 'chip'} onClick={() => setAuto(!auto)}>자동 조정</button>
          {!recents.length && <span className="hint">한 장을 먼저 편집하면 그 설정을 따라 할 수 있습니다</span>}
        </div>
        {recents.length > 0 && <>
          <p className="label">최근 편집 설정 따라하기</p>
          <div className="recents mini">
            {recents.map((r) => <button key={r.id} className={from?.id === r.id ? 'on' : ''} onClick={() => setFrom(from?.id === r.id ? null : r)}><img src={r.thumb} alt="최근 편집" /></button>)}
          </div>
        </>}
        <p className="label">필터</p>
        <div className="chips batch-chips scroll">
          <button className={!filter ? 'chip on' : 'chip'} onClick={() => setFilter(null)}>없음</button>
          {list.map((f) => <button key={f.id} className={filter?.id === f.id ? 'chip on' : 'chip'} onClick={() => setFilter({ id: f.id, amt: f.match ? 100 : 80, ...(f.match && { match: f.match }) })}>{f.name}</button>)}
        </div>
        <div className="slider-slot">
          {filter ? <Slider label="강도" value={filter.amt} min={0} max={100} onChange={(v) => setFilter({ ...filter, amt: v })} onCommit={() => {}} />
            : <p className="hint">{changed ? '저장을 누르면 모든 사진에 적용합니다' : '적용할 설정을 고르세요'}</p>}
        </div>
      </div>
      {busy && <div className="overlay"><div className="spinner" /><p>{busy}</p></div>}
      {result && <SaveSheet files={result} onClose={() => setResult(null)} />}
    </div>
  );
}
