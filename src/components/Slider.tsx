type Props = { label: string; value: number; min: number; max: number; bg?: string; onChange: (v: number) => void; onCommit: () => void };

export default function Slider({ label, value, min, max, bg, onChange, onCommit }: Props) {
  const pos = ((value - min) / (max - min)) * 100;
  const zero = ((Math.max(0, min) - min) / (max - min)) * 100;
  const a = Math.min(pos, zero), b = Math.max(pos, zero);
  const fill = bg ?? `linear-gradient(to right, var(--track) ${a}%, #fff ${a}%, #fff ${b}%, var(--track) ${b}%)`;
  return (
    <div className="slider">
      <button className="slider-label" onClick={() => { onChange(Math.max(0, min)); setTimeout(onCommit); }} aria-label={`${label} 초기화`}>{label}</button>
      <input type="range" min={min} max={max} step={1} value={value} style={{ background: fill }} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit} onTouchEnd={onCommit} onKeyUp={onCommit} />
      <span className="slider-value">{value > 0 && min < 0 ? `+${value}` : value}</span>
    </div>
  );
}
