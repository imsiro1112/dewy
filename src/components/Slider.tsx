type Props = { label: string; value: number; min: number; max: number; onChange: (v: number) => void; onCommit: () => void };

export default function Slider({ label, value, min, max, onChange, onCommit }: Props) {
  const pos = ((value - min) / (max - min)) * 100;
  const zero = ((0 - min) / (max - min)) * 100;
  const a = Math.min(pos, zero), b = Math.max(pos, zero);
  const bg = `linear-gradient(to right, var(--track) ${a}%, #fff ${a}%, #fff ${b}%, var(--track) ${b}%)`;
  return (
    <div className="slider">
      <button className="slider-label" onClick={() => { onChange(0); setTimeout(onCommit); }} aria-label={`${label} 초기화`}>{label}</button>
      <input type="range" min={min} max={max} step={1} value={value} style={{ background: bg }} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit} onTouchEnd={onCommit} onKeyUp={onCommit} />
      <span className="slider-value">{value > 0 && min < 0 ? `+${value}` : value}</span>
    </div>
  );
}
