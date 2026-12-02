const V = 'reelstudio-v2';
const CORE = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'app.js', 'core.js', 'db.js', 'encode.js', 'pipeline.js', 'raster.js', 'scene.js', 'mp4-muxer.mjs', 'plex-400.woff2', 'plex-500.woff2', 'plex-700.woff2', 'icons-1.json', 'icons-2.json', 'icons-3.json', 'icons-4.json', 'icons-5.json', 'icons-6.json', 'icons-7.json', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// app files: cache first (works offline). API calls to other origins are never touched.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(ch => ch.put(e.request, c)); } return r; })));
});
