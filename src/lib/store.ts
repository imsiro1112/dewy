import type { Params } from '../gl/renderer';
import type { Geo } from './geometry';

export type EditState = { params: Params; geo: Geo; auto: boolean };
export type Recent = { id: string; file: Blob; state: EditState; thumb: string; updated: number };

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
