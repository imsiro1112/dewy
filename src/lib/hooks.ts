import { useLayoutEffect, useState, useEffect, type RefObject } from 'react';

/** 컨테이너 안에 비율을 유지하며 들어가는 크기 */
export function useFit(ref: RefObject<HTMLElement | null>, aspect: number, pad = 0) {
  const [s, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const calc = () => {
      const W = el.clientWidth - pad * 2, H = el.clientHeight - pad * 2;
      let w = W, h = W / aspect;
      if (h > H) { h = H; w = H * aspect; }
      set({ w: Math.max(0, w), h: Math.max(0, h) });
    };
    const ro = new ResizeObserver(calc); ro.observe(el); calc();
    return () => ro.disconnect();
  }, [ref, aspect, pad]);
  return s;
}

/** 두 손가락 확대·이동, 두 번 탭으로 확대/원래대로 */
export function useZoom(stage: RefObject<HTMLElement | null>, target: RefObject<HTMLElement | null>, enabled: boolean, lockOne?: RefObject<boolean>) {
  useEffect(() => {
    const el = stage.current, tg = target.current;
    if (!el || !tg) return;
    const t = { s: 1, x: 0, y: 0 };
    const apply = () => {
      const mx = ((t.s - 1) * el.clientWidth) / 2, my = ((t.s - 1) * el.clientHeight) / 2;
      t.x = Math.max(-mx, Math.min(mx, t.x)); t.y = Math.max(-my, Math.min(my, t.y));
      tg.style.transform = `translate(${t.x}px,${t.y}px) scale(${t.s})`;
    };
    if (!enabled) { apply(); return; }
    const ptrs = new Map<number, { x: number; y: number }>();
    let lastTap = 0;
    const rel = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
    };
    const down = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('button,[data-nozoom]')) return; ptrs.set(e.pointerId, rel(e)); el.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      const prev = ptrs.get(e.pointerId); if (!prev) return;
      const cur = rel(e);
      if (ptrs.size === 1) { if (t.s > 1 && !lockOne?.current) { t.x += cur.x - prev.x; t.y += cur.y - prev.y; } }
      else if (ptrs.size === 2) {
        const other = [...ptrs.entries()].find(([id]) => id !== e.pointerId)![1];
        const pd = Math.hypot(prev.x - other.x, prev.y - other.y) || 1, nd = Math.hypot(cur.x - other.x, cur.y - other.y);
        const pc = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 }, nc = { x: (cur.x + other.x) / 2, y: (cur.y + other.y) / 2 };
        const s2 = Math.max(1, Math.min(6, (t.s * nd) / pd)), k = s2 / t.s;
        t.x = nc.x - (pc.x - t.x) * k; t.y = nc.y - (pc.y - t.y) * k; t.s = s2;
      }
      ptrs.set(e.pointerId, cur); apply();
    };
    const up = (e: PointerEvent) => {
      if (!ptrs.delete(e.pointerId)) return;
      if (ptrs.size === 0 && e.type === 'pointerup' && !lockOne?.current) {
        const now = performance.now();
        if (now - lastTap < 280) {
          if (t.s > 1) { t.s = 1; t.x = 0; t.y = 0; } else { const p = rel(e); t.s = 2.5; t.x = -p.x * 1.5; t.y = -p.y * 1.5; }
          lastTap = 0;
        } else lastTap = now;
      }
      if (t.s < 1.02) { t.s = 1; t.x = 0; t.y = 0; }
      apply();
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      tg.style.transform = '';
    };
  }, [stage, target, enabled, lockOne]);
}
