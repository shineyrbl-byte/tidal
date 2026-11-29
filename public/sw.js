// Offline support: cache the app shell on first visit, then serve it cache-first (clinics often have no signal).
const CACHE = 'tidal-v1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/index.html', '/icon.svg', '/manifest.webmanifest']))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const save = (res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; };
  if (req.mode === 'navigate') {
    // Pages: network first (so new deploys show up), cached copy when offline.
    e.respondWith(fetch(req).then(save).catch(() => caches.match(req).then((hit) => hit || caches.match('/index.html'))));
    return;
  }
  // Hashed assets: cache first.
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then(save)));
});
