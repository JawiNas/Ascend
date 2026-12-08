/* Ascend service worker: makes the site installable and lets the page,
   the PDF merger and exports open offline. AI calls always go to the network. */
const CACHE = 'ascend-v4';
const CORE = ['./', 'index.html', 'assets/app.css', 'assets/app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Pages, scripts and styles: network first so updates arrive, cache as fallback.
  // Self-hosted libraries and icons: cache first (they never change).
  const cacheFirst = /\/(vendor|icons)\//.test(url.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (cacheFirst) {
      const hit = await cache.match(req);
      if (hit) return hit;
    }
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (_) {
      return (await cache.match(req)) || (await cache.match('index.html')) || Response.error();
    }
  })());
});
