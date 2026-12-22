import { useState } from 'react';
import { BEAUTY_GROUPS, PATTERNS, type Background, type Beauty, type BeautyKey } from '../lib/beauty';
import type { Stretch } from '../lib/warp';
import { PALETTE } from '../lib/layers';
import { Swatches } from './Panels';
import Slider from './Slider';
import Icon from './Icon';

export type BrushKind = 'heal' | 'smooth' | 'wrinkle' | 'bright' | 'push' | 'slimspot' | 'grow';
type Group = 'skin' | 'face' | 'body' | 'makeup';
const COLORS: Partial<Record<BeautyKey, { field: 'lipColor' | 'blushColor' | 'shadowColor'; list: string[] }>> = {
  lip: { field: 'lipColor', list: ['#d2495a', '#e8705f', '#c22f45', '#e58a9a', '#a8434f', '#8e2f52'] },
  blush: { field: 'blushColor', list: ['#ff7d86', '#ff9a7a', '#f38ab0', '#e07a63', '#c97fa5'] },
  shadow: { field: 'shadowColor', list: ['#a8664f', '#c98a7a', '#8a5a44', '#b0708a', '#d09a5c', '#6f5a66'] },
};

type Props = {
  beauty: Beauty; stretch: Stretch; dirty: boolean;
  onBeauty: (p: Partial<Beauty>, done?: boolean) => void; onStretch: (s: Stretch, done?: boolean) => void;
  onCommit: () => void; onAuto: () => void; onOneTouch: () => void; onSpots: () => void; onReset: () => void; onBrush: (k: BrushKind) => void;
  onGroup: (g: Group) => void;
};

export function BeautyPanel({ beauty, stretch, dirty, onBeauty, onStretch, onCommit, onAuto, onOneTouch, onSpots, onReset, onBrush, onGroup }: Props) {
  const [group, setGroup] = useState<Group>('skin');
  const [sel, setSel] = useState<BeautyKey | 'legs'>('smooth');
  const g = BEAUTY_GROUPS.find((x) => x.id === group);
  const item = g?.items.find((i) => i.key === sel);
  const color = item ? COLORS[item.key] : undefined;
  const pick = (id: Group) => { setGroup(id); onGroup(id); setSel(BEAUTY_GROUPS.find((x) => x.id === id)?.items[0].key ?? 'legs'); };
  const brushTool = (k: BrushKind, icon: string, label: string) => <button key={k} className="tool" onClick={() => onBrush(k)}><Icon name={icon} /><span>{label}</span></button>;
  return (
    <>
      <div className="cats">
        {([['skin', '피부'], ['face', '얼굴'], ['body', '체형'], ['makeup', '메이크업']] as const).map(([id, label]) => (
          <button key={id} className={group === id ? 'on' : ''} onClick={() => pick(id)}>{label}</button>
        ))}
        <span className="grow" />
        <button className="pill-s" onClick={onAuto}>자동</button>
        <button onClick={onReset} disabled={!dirty}>초기화</button>
      </div>
      {color && <Swatches colors={color.list} value={beauty[color.field]} onPick={(c) => onBeauty({ [color.field]: c }, true)} />}
      <div className="slider-slot">
        {item && <Slider label={item.label} value={beauty[item.key]} min={item.min} max={100} onChange={(v) => onBeauty({ [item.key]: v })} onCommit={onCommit} />}
        {group === 'body' && sel === 'legs' && <div className="stack">
          <Slider label="다리 길게" value={stretch?.amt ?? 0} min={0} max={100} onChange={(v) => onStretch({ from: stretch?.from ?? 0.6, amt: v })} onCommit={onCommit} />
          <Slider label="시작 위치" value={Math.round((stretch?.from ?? 0.6) * 100)} min={20} max={90} onChange={(v) => onStretch({ from: v / 100, amt: stretch?.amt ?? 0 })} onCommit={onCommit} />
        </div>}
      </div>
      <div className="tools">
        {group === 'skin' && <>
          <button className="tool one" onClick={onOneTouch}><Icon name="auto" /><span>원터치</span></button>
          <button className="tool" onClick={onSpots}><Icon name="heal" /><span>잡티 자동</span></button>
          <i className="sep" />
        </>}
        {g?.items.map((i) => (
          <button key={i.key} className={i.key === sel ? 'tool on' : 'tool'} onClick={() => setSel(i.key)}>
            <b className="ring">{i.label.slice(0, 1)}</b><span>{i.label}</span>{beauty[i.key] !== (i.key === 'texture' ? 40 : 0) && <em />}
          </button>
        ))}
        {group === 'skin' && <><i className="sep" />{brushTool('smooth', 'blur', '수동 피부')}{brushTool('heal', 'heal', '잡티')}{brushTool('wrinkle', 'brush', '주름')}{brushTool('bright', 'brightness', '부분 밝게')}</>}
        {group === 'body' && <>
          <button className={sel === 'legs' ? 'tool on' : 'tool'} onClick={() => setSel('legs')}><Icon name="sharpen" /><span>다리 길게</span>{!!stretch?.amt && <em />}</button>
          {brushTool('slimspot', 'flip', '날씬하게')}{brushTool('grow', 'effect', '볼륨')}{brushTool('push', 'edit', '밀어서 다듬기')}
        </>}
      </div>
    </>
  );
}

export function BgPanel({ bg, ratio, picking, onRatio, onEyedrop, onChange, onCommit, onPhoto }: {
  bg: Background; ratio: string | null; picking: boolean; onRatio: (id: string | null) => void; onEyedrop: () => void;
  onChange: (p: Partial<Background>, done?: boolean) => void; onCommit: () => void; onPhoto: () => void;
}) {
  const modes = [['none', '원본'], ['blur', '흐리게'], ['remove', '지우기'], ['color', '색상'], ['pattern', '패턴'], ['photo', '사진']] as const;
  const painted = bg.mode === 'color' || bg.mode === 'pattern';
  return (
    <div className="sub bg-panel">
      <div className="chips">
        {modes.map(([m, label]) => (
          <button key={m} className={bg.mode === m ? 'chip on' : 'chip'} onClick={() => (m === 'photo' ? onPhoto() : onChange({ mode: m }, true))}>{label}</button>
        ))}
      </div>
      {bg.mode === 'blur' && <Slider label="흐림" value={bg.amt} min={5} max={100} onChange={(v) => onChange({ amt: v })} onCommit={onCommit} />}
      {bg.mode === 'pattern' && <div className="chips">{PATTERNS.map(([id, label]) => (
        <button key={id} className={(bg.pattern ?? 'grad') === id ? 'chip on' : 'chip'} onClick={() => onChange({ pattern: id }, true)}>{label}</button>
      ))}</div>}
      {painted && <Swatches colors={PALETTE} value={bg.color} onPick={(c) => onChange({ color: c }, true)} />}
      {painted && <div className="chips"><button className={picking ? 'chip on' : 'chip'} onClick={onEyedrop}>스포이드 (사진에서 색 뽑기)</button></div>}
      {bg.mode === 'remove' && <p className="hint pad">투명 배경 PNG로 저장됩니다</p>}
      <div className="chips">
        <span className="chip-label">비율</span>
        {([[null, '원본'], ['fit11', '1:1'], ['fit45', '4:5'], ['fit916', '9:16']] as const).map(([id, label]) => (
          <button key={label} className={ratio === id ? 'chip on' : 'chip'} onClick={() => onRatio(id)}>{label}</button>
        ))}
      </div>
    </div>
  );
}
