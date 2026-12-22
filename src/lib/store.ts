import { CURVE0, HSL0, SPLIT0, ZERO, type Curve, type Params, type Split } from '../gl/renderer';
import { GEO0, type Geo } from './geometry';
import type { Frame, Layer, Stroke } from './layers';
import type { Op } from './retouch';
import type { Match } from './match';
import type { Light } from '../gl/renderer';
import { BEAUTY0, BG0, type Background, type Beauty } from './beauty';
import type { Stretch, Warp } from './warp';

export type EditState = {
  params: Params; geo: Geo; auto: boolean;
  hsl: number[]; curve: Curve; split: Split;
  filter: { id: string; amt: number; match?: Match } | null; effect: { id: string; amt: number } | null;
  light: Light | null;
  beauty: Beauty; warps: Warp[]; stretch: Stretch; bg: Background;
  ops: Op[]; layers: Layer[]; strokes: Stroke[]; frame: Frame | null;
};
export const INIT: EditState = {
  params: ZERO, geo: GEO0, auto: false, hsl: HSL0, curve: CURVE0, split: SPLIT0,
  filter: null, effect: null, light: null, beauty: BEAUTY0, warps: [], stretch: null, bg: BG0, ops: [], layers: [], strokes: [], frame: null,
};
/** 예전 버전에서 저장한 편집 상태에 빠진 항목을 채운다 */
export const normalize = (s?: Partial<EditState>): EditState => ({ ...INIT, ...s, params: { ...ZERO, ...s?.params }, beauty: { ...BEAUTY0, ...s?.beauty }, bg: { ...BG0, ...s?.bg } });

export type Recent = { id: string; file: Blob; state: EditState; thumb: string; updated: number; assets?: Record<string, Blob> };

const MAX = 8;
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('dewy', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('recents', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then((d) => new Promise<T>((res, rej) => {
    const req = fn(d.transaction('recents', mode).objectStore('recents'));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  }));
}
export async function listRecents(): Promise<Recent[]> {
  try { return (await run<Recent[]>('readonly', (s) => s.getAll())).sort((a, b) => b.updated - a.updated); }
  catch { return []; }
}
export async function saveRecent(r: Recent) {
  try {
    await run('readwrite', (s) => s.put(r));
    for (const old of (await listRecents()).slice(MAX)) await run('readwrite', (s) => s.delete(old.id));
  } catch { /* 저장소를 쓸 수 없으면 최근 편집 없이 동작 */ }
}
export async function clearRecents() { try { await run('readwrite', (s) => s.clear()); } catch { /* noop */ } }
