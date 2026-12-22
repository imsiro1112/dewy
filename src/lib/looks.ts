import type { Look } from '../gl/renderer';

export type Preset = { id: string; name: string; cat: string };
export const FILTER_CATS = ['셀피', '필름', '무드', '흑백'];
// a=[노출, 대비, 채도, 페이드]  b=[온도, 틴트, 흑백, 색 선명도]
export const FILTERS: (Preset & { look: Look })[] = [
  { id: 'clear', name: '맑음', cat: '셀피', look: { a: [0.12, -0.05, 0.05, 0.1], b: [-0.05, 0.1, 0, 0.2] } },
  { id: 'milky', name: '뽀얀', cat: '셀피', look: { a: [0.2, -0.15, -0.05, 0.25], b: [0, 0.05, 0, 0] } },
  { id: 'peach', name: '복숭아', cat: '셀피', look: { a: [0.1, 0, 0.05, 0.1], b: [0.15, 0.25, 0, 0], h: [0.03, 0, -0.01] } },
  { id: 'deyellow', name: '노란기 제거', cat: '셀피', look: { a: [0.05, 0, -0.03, 0], b: [-0.32, 0.12, 0, 0], s: [0, 0, 0.012] } },
  { id: 'cream', name: '크림', cat: '셀피', look: { a: [0.08, -0.1, -0.1, 0.2], b: [0.2, 0, 0, 0] } },
  { id: 'cool', name: '쿨톤', cat: '셀피', look: { a: [0.06, 0, 0, 0.05], b: [-0.2, 0.05, 0, 0.1], s: [0, 0, 0.03] } },
  { id: 'rosy', name: '로지', cat: '셀피', look: { a: [0.05, 0, 0.1, 0.05], b: [0, 0.3, 0, 0], s: [0.03, 0, 0.02] } },
  { id: 'lively', name: '생기', cat: '셀피', look: { a: [0.05, 0.1, 0.15, 0], b: [0, 0, 0, 0.3] } },
  { id: 'film1', name: '필름 01', cat: '필름', look: { a: [0, 0.1, 0, 0.3], b: [0.12, 0, 0, 0], s: [0, 0.02, 0.03], h: [0.04, 0.02, -0.03] } },
  { id: 'film2', name: '필름 02', cat: '필름', look: { a: [0, 0.15, -0.1, 0.15], b: [0, 0, 0, 0], s: [-0.01, 0.03, 0], h: [0.03, 0.01, -0.02] } },
  { id: 'vintage', name: '빈티지', cat: '필름', look: { a: [0, -0.05, -0.25, 0.35], b: [0.3, 0, 0, 0] } },
  { id: 'sunset', name: '선셋', cat: '필름', look: { a: [0, 0.05, 0.15, 0], b: [0.35, 0.1, 0, 0], h: [0.05, 0.01, -0.04] } },
  { id: 'teal', name: '틸 오렌지', cat: '필름', look: { a: [0, 0.15, 0.05, 0], b: [0, 0, 0, 0], s: [-0.03, 0.02, 0.05], h: [0.05, 0.02, -0.04] } },
  { id: 'fade', name: '페이드', cat: '필름', look: { a: [0, -0.1, -0.15, 0.5], b: [0, 0, 0, 0] } },
  { id: 'disposable', name: '일회용', cat: '필름', look: { a: [0.1, 0.2, 0.1, 0.1], b: [0.1, 0, 0, 0], s: [0, 0.02, 0.01] } },
  { id: 'dawn', name: '새벽', cat: '무드', look: { a: [-0.1, 0, -0.15, 0.15], b: [-0.3, 0, 0, 0], s: [0, 0.01, 0.06] } },
  { id: 'forest', name: '숲', cat: '무드', look: { a: [0, 0.1, -0.05, 0], b: [0, 0, 0, 0], s: [-0.02, 0.04, 0], h: [0.02, 0.02, -0.02] } },
  { id: 'city', name: '도시', cat: '무드', look: { a: [0, 0.2, -0.3, 0], b: [0, 0, 0, 0], s: [0, 0.01, 0.04] } },
  { id: 'antique', name: '앤틱', cat: '무드', look: { a: [0, 0.1, -0.35, 0.2], b: [0.15, 0, 0, 0] } },
  { id: 'drama', name: '드라마', cat: '무드', look: { a: [-0.05, 0.35, -0.2, 0], b: [0, 0, 0, 0] } },
  { id: 'pastel', name: '파스텔', cat: '무드', look: { a: [0.15, -0.2, -0.2, 0.4], b: [0, 0.1, 0, 0] } },
  { id: 'vivid', name: '비비드', cat: '무드', look: { a: [0, 0.15, 0.35, 0], b: [0, 0, 0, 0.2] } },
  { id: 'mono', name: '모노', cat: '흑백', look: { a: [0, 0.05, 0, 0], b: [0, 0, 1, 0] } },
  { id: 'monohard', name: '모노 하드', cat: '흑백', look: { a: [0, 0.4, 0, 0], b: [0, 0, 1, 0] } },
  { id: 'monosoft', name: '모노 소프트', cat: '흑백', look: { a: [0.05, -0.1, 0, 0.35], b: [0, 0, 1, 0] } },
  { id: 'sepia', name: '세피아', cat: '흑백', look: { a: [0, 0, 0, 0.1], b: [0, 0, 1, 0], s: [0.04, 0.01, -0.03], h: [0.05, 0.03, -0.03] } },
];
export const EFFECT_CATS = ['글로우', '필름', '블러', '컬러'];
export const EFFECTS: (Preset & { fx: number })[] = [
  { id: 'glow', name: '글로우', cat: '글로우', fx: 1 },
  { id: 'soft', name: '소프트', cat: '글로우', fx: 2 },
  { id: 'dreamy', name: '드리미', cat: '글로우', fx: 3 },
  { id: 'flash', name: '플래시', cat: '글로우', fx: 4 },
  { id: 'film', name: '필름', cat: '필름', fx: 5 },
  { id: 'leak', name: '빛샘', cat: '필름', fx: 6 },
  { id: 'vhs', name: 'VHS', cat: '필름', fx: 8 },
  { id: 'tilt', name: '틸트', cat: '블러', fx: 9 },
  { id: 'focus', name: '아웃포커스', cat: '블러', fx: 10 },
  { id: 'zoom', name: '줌', cat: '블러', fx: 11 },
  { id: 'rgb', name: 'RGB 분리', cat: '컬러', fx: 7 },
  { id: 'duo', name: '듀오톤', cat: '컬러', fx: 12 },
];
