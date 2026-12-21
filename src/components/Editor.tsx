import { useEffect, useRef, useState } from 'react';
import { Renderer, ZERO, type ParamKey, type Params } from '../gl/renderer';
import { bake, flipGeo, rotateGeo, GEO0 } from '../lib/geometry';
import { autoParams } from '../lib/auto';
import { saveRecent, type EditState } from '../lib/store';
import { useFit, useZoom } from '../lib/hooks';
import Icon from './Icon';
import Slider from './Slider';
import CropTool from './CropTool';

export type Entry = { id: string; file: Blob; state?: EditState };
type Props = { entry: Entry; initialTool?: string; onExit: () => void };

export const ADJUST: { key: ParamKey; label: string; min: number }[] = [
  { key: 'brightness', label: '밝기', min: -100 }, { key: 'brilliance', label: '휘도', min: -100 },
  { key: 'contrast', label: '대비', min: -100 }, { key: 'saturation', label: '채도', min: -100 },
  { key: 'vibrance', label: '색 선명도', min: -100 }, { key: 'sharpen', label: '선명하게', min: 0 },
  { key: 'blur', label: '흐리게', min: 0 }, { key: 'highlights', label: '하이라이트', min: -100 },
  { key: 'shadows', label: '그림자', min: -100 }, { key: 'temperature', label: '온도', min: -100 },
  { key: 'tint', label: '틴트', min: -100 }, { key: 'vignette', label: '비네트', min: -100 },
  { key: 'grain', label: '그레인', min: 0 },
];
const INIT: EditState = { params: ZERO, geo: GEO0, auto: false };
const same = (a: EditState, b: EditState) => JSON.stringify(a) === JSON.stringify(b);

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('이미지를 열 수 없습니다'));
    img.src = URL.createObjectURL(file);
  });
}

export default function Editor({ entry, initialTool, onExit }: Props) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState('');
  const [st, setSt] = useState<EditState>(entry.state ?? INIT);
  const [tab, setTab] = useState<'tools' | 'adjust'>(initialTool === 'crop' ? 'tools' : 'adjust');
  const [tool, setTool] = useState<ParamKey | null>(ADJUST.some((a) => a.key === initialTool) ? (initialTool as ParamKey) : null);
  const [cropping, setCropping] = useState(false);
  const [compare, setCompare] = useState(false);
  const [aspect, setAspect] = useState(1);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<{ url: string; file: File } | null>(null);
  const [toast, setToast] = useState('');
  const [, bump] = useState(0);

  const hist = useRef({ stack: [entry.state ?? INIT], i: 0 });
  const stRef = useRef(st); stRef.current = st;
  const autoPrev = useRef<Params>(ZERO);
  const stage = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const rend = useRef<Renderer | null>(null);
  const fit = useFit(stage, aspect, 0);
  useZoom(stage, wrap, !cropping && !!img);

  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2200); };
  const commit = (s: EditState = stRef.current) => {
    const h = hist.current;
    if (same(h.stack[h.i], s)) { setSt(s); return; }
    h.stack = h.stack.slice(0, h.i + 1); h.stack.push(s); h.i++;
    setSt(s); bump((n) => n + 1);
  };
  const step = (d: number) => {
    const h = hist.current, i = h.i + d;
    if (i < 0 || i >= h.stack.length) return;
    h.i = i; setSt(h.stack[i]); bump((n) => n + 1);
  };

  useEffect(() => {
    let url = '';
    loadImage(entry.file).then((im) => { url = im.src; setImg(im); }).catch((e) => setError(e.message));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [entry.file]);

  // 자르기 화면에서는 캔버스가 사라지므로 편집 화면으로 돌아올 때마다 렌더러를 새로 만든다
  useEffect(() => {
    if (!img || cropping || !canvas.current) return;
    try { rend.current = new Renderer(canvas.current); } catch (e) { setError((e as Error).message); return; }
    return () => { rend.current?.dispose(); rend.current = null; };
  }, [img, cropping]);

  useEffect(() => {
    const r = rend.current; if (!img || !r) return;
    const base = bake(img, img.naturalWidth, img.naturalHeight, st.geo, 1600);
    r.setSource(base); setAspect(base.width / base.height);
    r.render(compare ? ZERO : stRef.current.params);
  }, [img, cropping, st.geo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { rend.current?.render(compare ? ZERO : st.params); }, [st.params, compare]);

  useEffect(() => { if (img && initialTool === 'auto' && !entry.state) toggleAuto(); }, [img]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (img && initialTool === 'crop') setCropping(true); }, [img, initialTool]);

  const toggleAuto = () => {
    if (!img) return;
    const s = stRef.current;
    if (s.auto) { commit({ ...s, auto: false, params: autoPrev.current }); return; }
    autoPrev.current = s.params;
    const small = bake(img, img.naturalWidth, img.naturalHeight, s.geo, 256);
    commit({ ...s, auto: true, params: { ...s.params, ...autoParams(small) } });
  };

  const persist = async () => {
    const r = rend.current; if (!r?.ready) return;
    r.render(stRef.current.params);
    const k = 320 / Math.max(r.canvas.width, r.canvas.height);
    const t = document.createElement('canvas');
    t.width = Math.round(r.canvas.width * k); t.height = Math.round(r.canvas.height * k);
    t.getContext('2d')!.drawImage(r.canvas, 0, 0, t.width, t.height);
    await saveRecent({ id: entry.id, file: entry.file, state: stRef.current, thumb: t.toDataURL('image/jpeg', 0.8), updated: Date.now() });
  };
  const exit = async () => { await persist(); onExit(); };

  const exportImage = async () => {
    if (!img) return;
    setBusy('원본 화질로 저장 준비 중…');
    await new Promise((r) => setTimeout(r, 60));
    let ex: Renderer | null = null;
    try {
      ex = new Renderer(document.createElement('canvas'), true);
      // iOS 캔버스 한도(약 1,670만 화소)와 GPU 텍스처 한도 안에서 가장 크게
      const base = bake(img, img.naturalWidth, img.naturalHeight, st.geo, Math.min(ex.maxTex, 8192), 16_000_000);
      ex.setSource(base); ex.render(st.params);
      const blob = await new Promise<Blob | null>((res) => ex!.canvas.toBlob(res, 'image/jpeg', 0.95));
      if (!blob) throw new Error('저장에 실패했습니다');
      const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
      const name = `DEWY_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.jpg`;
      setResult({ url: URL.createObjectURL(blob), file: new File([blob], name, { type: 'image/jpeg' }) });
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
  if (cropping && img) return (
    <CropTool img={img} geo={st.geo} params={st.params} onCancel={() => setCropping(false)}
      onDone={(geo) => { setCropping(false); commit({ ...stRef.current, geo }); }} />
  );

  const h = hist.current, cur = ADJUST.find((a) => a.key === tool);
  const dirty = !same(st, INIT);
  return (
    <div className="editor">
      <header className="topbar">
        <button onClick={exit} aria-label="뒤로"><Icon name="back" /></button>
        <div className="topbar-mid">
          <button disabled={h.i === 0} onClick={() => step(-1)} aria-label="실행 취소"><Icon name="undo" size={24} /></button>
          <button disabled={h.i >= h.stack.length - 1} onClick={() => step(1)} aria-label="다시 실행"><Icon name="redo" size={24} /></button>
        </div>
        <button className="save" onClick={exportImage} disabled={!img}><Icon name="download" size={20} />저장</button>
      </header>

      <div className="stage" ref={stage}>
        <div className="zoom" ref={wrap}>
          <canvas ref={canvas} style={{ width: fit.w, height: fit.h }} />
        </div>
        {!img && <div className="msg">불러오는 중…</div>}
        {compare && <span className="badge">원본</span>}
        {dirty && (
          <button className="compare" aria-label="원본과 비교 (누르고 있기)"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setCompare(true); }}
            onPointerUp={() => setCompare(false)} onPointerCancel={() => setCompare(false)}
            onContextMenu={(e) => e.preventDefault()}><Icon name="compare" size={22} /></button>
        )}
      </div>

      <div className="panel">
        <div className="slider-slot">
          {tab === 'adjust' && cur && (
            <Slider label={cur.label} value={st.params[cur.key]} min={cur.min} max={100}
              onChange={(v) => setSt({ ...stRef.current, params: { ...stRef.current.params, [cur.key]: v } })}
              onCommit={() => commit()} />
          )}
          {tab === 'adjust' && !cur && <p className="hint">조정할 항목을 선택하세요</p>}
        </div>
        <div className="tools">
          {tab === 'tools' ? <>
            <button className="tool" onClick={() => setCropping(true)}><Icon name="crop" /><span>자르기</span></button>
            <button className="tool" onClick={() => commit({ ...st, geo: rotateGeo(st.geo) })}><Icon name="rotate" /><span>회전</span></button>
            <button className="tool" onClick={() => commit({ ...st, geo: flipGeo(st.geo) })}><Icon name="flip" /><span>좌우 반전</span></button>
            <button className="tool" disabled={!dirty} onClick={() => { setTool(null); commit(INIT); }}><Icon name="reset" /><span>전체 초기화</span></button>
          </> : <>
            <button className={st.auto ? 'tool on' : 'tool'} onClick={toggleAuto}><Icon name="auto" /><span>자동 조정</span></button>
            <i className="sep" />
            {ADJUST.map((a) => (
              <button key={a.key} className={a.key === tool ? 'tool on' : 'tool'} onClick={() => setTool(a.key === tool ? null : a.key)}>
                <Icon name={a.key} /><span>{a.label}</span>{st.params[a.key] !== 0 && <em />}
              </button>
            ))}
          </>}
        </div>
        <nav className="tabs">
          <button className={tab === 'tools' ? 'on' : ''} onClick={() => setTab('tools')}>도구</button>
          <button className={tab === 'adjust' ? 'on' : ''} onClick={() => setTab('adjust')}>조정</button>
        </nav>
      </div>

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
