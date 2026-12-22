// 네트워크 우선, 실패하면 캐시로 응답 (한 번 열어본 뒤에는 오프라인에서도 동작)
const CACHE = 'dewy-v8';
const MODELS = 'dewy-models-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // 용량이 큰 인식 모델은 한 번 받으면 다시 받지 않는다
  if (/\/(models|wasm)\//.test(req.url)) {
    e.respondWith(caches.open(MODELS).then(async (c) => (await c.match(req)) || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; })));
    return;
  }
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(req)) || (await caches.match(self.registration.scope)) || Response.error()),
  );
});
