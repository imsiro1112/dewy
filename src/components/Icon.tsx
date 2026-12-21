import type { ReactNode } from 'react';

const dot = (x: number, y: number) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.9" fill="currentColor" stroke="none" />;
const I: Record<string, ReactNode> = {
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  undo: <path d="M8 5 3 10l5 5M3 10h11a5 5 0 0 1 0 10h-3" />,
  redo: <path d="M16 5l5 5-5 5M21 10H10a5 5 0 0 0 0 10h3" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  crop: <path d="M7 3v14h14M3 7h14v14" />,
  rotate: <path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5" />,
  flip: <path d="M12 3v18M8.5 7.5 4 12l4.5 4.5zM15.5 7.5 20 12l-4.5 4.5z" />,
  reset: <path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5" />,
  auto: <path d="M4 20 15 9M13 7l4 4M18 2.5v4M16 4.5h4M6 4v3M4.500 5.5h3M19.500 13.500v3M18 15h3" />,
  brightness: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M4.900 4.900l1.800 1.800M17.300 17.300l1.800 1.800M4.900 19.100l1.800-1.800M17.300 6.700l1.800-1.800" /></>,
  brilliance: <><circle cx="12" cy="12" r="9" /><path d="M12 3c-4.500 3-4.500 6 0 9s4.500 6 0 9" /></>,
  contrast: <><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></>,
  saturation: <path d="M12 3l5.500 7.500a6.800 6.800 0 1 1-11 0z" />,
  vibrance: <path d="M3.500 5h17L12 20zM6.500 9.500h11M9 14h6" />,
  sharpen: <path d="M12 4.500 21 19.500H3z" />,
  blur: <><circle cx="12" cy="12" r="8.500" strokeDasharray="2 3.200" /><circle cx="12" cy="12" r="3.500" /></>,
  highlights: <><circle cx="12" cy="12" r="9" /><path d="M12 6.500a5.500 5.500 0 0 1 5.500 5.500" /></>,
  shadows: <><circle cx="12" cy="12" r="9" /><path d="M12 6a6 6 0 1 0 6 6 4.500 4.500 0 0 1-6-6z" fill="currentColor" /></>,
  temperature: <><path d="M10 14.500V5a2 2 0 0 1 4 0v9.500a4 4 0 1 1-4 0z" /><path d="M12 9v8" /></>,
  tint: <><path d="M12 3l5.500 7.500a6.800 6.800 0 1 1-11 0z" /><path d="M6 14.500h12" /></>,
  vignette: <><rect x="3" y="5" width="18" height="14" rx="2.500" /><ellipse cx="12" cy="12" rx="5" ry="3.800" /></>,
  grain: <><circle cx="12" cy="12" r="9" />{[[9, 8], [14, 7.500], [7.500, 12.500], [12, 12], [16.500, 12], [10, 16.500], [14.500, 16]].map(([x, y]) => dot(x, y))}</>,
  compare: <path d="M12 3v18M9 6H4.500v12H9M15 6h4.500v12H15" />,
  photo: <><rect x="3" y="5" width="18" height="14" rx="2.500" /><path d="M3.500 16.500 8.500 11.500l4 4 2.500-2.500 5.500 5" /><circle cx="15.500" cy="9.500" r="1.300" /></>,
  share: <path d="M12 15V3.500M7.500 8 12 3.500 16.500 8M5 12.500V19a1.500 1.500 0 0 0 1.500 1.500h11A1.500 1.500 0 0 0 19 19v-6.500" />,
};

export default function Icon({ name, size = 26 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[name]}</svg>
  );
}
