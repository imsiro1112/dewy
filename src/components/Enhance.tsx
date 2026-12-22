import { useEffect, useRef, useState } from 'react';
import { ENHANCE_MAX, enhance, type Quality } from '../lib/enhance';
import { fileName, loadImage } from '../lib/export';
import Icon from './Icon';
import SaveSheet from './SaveSheet';

type Props = { file: Blob; onEdit: (result: Blob) => void; onExit: () => void };

export default function Enhance({ file, onEdit, onExit }: Props) {
  const [before, setBefore] = useState<HTMLImageElement | null>(null);
  const [after, setAfter] = useState<{ blob: Blob; url: string; w: number; h: number } | null>(null);
  const [progress, setProgress] = useState(0);
  const [quality, setQuality] = useState<Quality | null>(null);
  const [error, setError] = useState('');
  const [split, setSplit] = useState(50);
  const [zoom, setZoom] = useState(false);
  const [saving, setSaving] = useState<File[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stop = new AbortController();
    let srcUrl = '', outUrl = '';
    (async () => {
      try {
        const img = await loadImage(file); srcUrl = img.src;
        if (stop.signal.aborted) return;
        setBefore(img);
        if (!quality) return;
        await new Promise((r) => setTimeout(r, 80));
        let blob: Blob;
        try { blob = await enhance(img, quality, setProgress, stop.signal); }
        catch (e) {
          if (stop.signal.aborted) throw e;
          console.warn(e); setProgress(0); // 메모리가 부족하면 더 작게 한 번 더 시도
          blob = await enhance(img, quality, setProgress, stop.signal, 1024);
        }
        const res = await loadImage(blob); outUrl = res.src;
        if (!stop.signal.aborted) setAfter({ blob, url: outUrl, w: res.naturalWidth, h: res.naturalHeight });
      } catch (e) {
        if (!stop.signal.aborted) { console.warn(e); setError(`화질 개선에 실패했습니다. 인터넷 연결을 확인해 주세요\n(${String((e as Error)?.message ?? e).slice(0, 140)})`); }
      }
    })();
    return () => { stop.abort(); if (srcUrl) URL.revokeObjectURL(srcUrl); if (outUrl) URL.revokeObjectURL(outUrl); };
  }, [file, quality]);

  const drag = (e: React.PointerEvent) => {
    if (!(e.buttons & 1) && e.type !== 'pointerdown') return;
    const r = box.current!.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
  };
  const big = before && Math.max(before.naturalWidth, before.naturalHeight) > ENHANCE_MAX;

  return (
    <div className="editor">
      <header className="topbar">
        <button onClick={onExit} aria-label="뒤로"><Icon name="back" /></button>
        <span className="mode-title">AI 화질 개선</span>
        <span style={{ width: 44 }} />
      </header>
      <div className="stage">
        {before && (
          <div ref={box} className={zoom ? 'compare-box zoomed' : 'compare-box'} style={{ aspectRatio: `${before.naturalWidth} / ${before.naturalHeight}` }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }} onPointerMove={drag}>
            <img src={before.src} alt="개선 전" draggable={false} />
            {after && <>
              <div style={{ clipPath: `inset(0 0 0 ${split}%)` }}><img src={after.url} alt="개선 후" draggable={false} /></div>
              <i style={{ left: `${split}%` }} />
              <span className="tag l">전</span><span className="tag r">후</span>
            </>}
          </div>
        )}
        {quality && !after && !error && <div className="working"><div className="spinner" /><p>{progress ? `${Math.round(progress * 100)}%` : '모델 준비 중…'}</p></div>}
        {error && <div className="working"><p style={{ whiteSpace: 'pre-line', padding: '0 20px' }}>{error}</p></div>}
      </div>
      <div className="panel enhance-panel">
        {after ? <>
          <p className="hint">{after.w}×{after.h} · 선을 좌우로 끌어 비교하세요{big ? ' · 큰 사진은 줄여서 처리하므로 원본보다 작아질 수 있습니다' : ''}</p>
          <div className="row">
            <button className="pill ghost" onClick={() => setZoom(!zoom)}>{zoom ? '전체 보기' : '확대해서 보기'}</button>
            <button className="pill ghost" onClick={() => onEdit(after.blob)}>이어서 편집</button>
            <button className="pill accent" onClick={() => setSaving([new File([after.blob], fileName('image/jpeg', '_AI'), { type: 'image/jpeg' })])}>저장</button>
          </div>
        </> : quality ? <p className="hint">화면을 켜 둔 채로 기다려 주세요</p> : <>
          <p className="hint">{big ? '큰 사진은 긴 변 1600px로 줄인 뒤 2배로 키웁니다. 작거나 흐린 사진에 효과가 큽니다' : '작거나 흐린 사진을 2배 크기로 선명하게 만듭니다'}</p>
          <div className="row">
            <button className="pill accent" onClick={() => setQuality('fast')}>빠르게</button>
            <button className="pill ghost" onClick={() => setQuality('best')}>고화질 (느림)</button>
          </div>
        </>}
      </div>
      {saving && <SaveSheet files={saving} onClose={() => setSaving(null)} />}
    </div>
  );
}
