// Offline support. Fresh files when online, the saved copy when not.
const CACHE = 'hex-v1', FILES = ['./', 'index.html', 'style.css', 'engine.js', 'lessons.js', 'puzzles.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('hex-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  const own = u.origin === location.origin, font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname); if (!own && !font) return;
  const key = own ? u.origin + u.pathname : e.request;
  const net = () => fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, k))); } return r; });
  e.respondWith(font ? caches.match(key).then(r => r || net()) : net().catch(() => caches.match(key).then(r => r || Response.error())));
});
