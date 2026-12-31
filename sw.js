// Keeps the app's files on the device so it opens with no signal, and
// announces new versions. Raise VERSION on every change to the app: that's
// how phones notice an update.
const VERSION = '1.1.0';
const CACHE = `routes-app-${VERSION}`;
const FILES = [
  './', './index.html', './manifest.webmanifest', './settings.js', './css/app.css', './fonts/overpass.woff2',
  './js/app.js', './js/backup.js', './js/crypto.js', './js/data.js', './js/dates.js', './js/engine.js', './js/state.js', './js/store.js', './js/sw-client.js', './js/sync.js', './js/ui.js', './js/lib/preact.js',
  './js/screens/far.js', './js/screens/home.js', './js/screens/map.js', './js/screens/plan.js', './js/screens/sync.js', './js/screens/take.js', './js/screens/trip.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' skips older copies the browser may be holding.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('routes-app-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // The bank list looks after its own copies (js/data.js).
  if (url.pathname.includes('/data/') || url.pathname.includes('/sample-data/')) return;
  if (request.mode === 'navigate') { event.respondWith(caches.match('./index.html').then((hit) => hit || fetch(request))); return; }
  event.respondWith(caches.match(request, { ignoreSearch: true, cacheName: CACHE }).then((hit) => hit || fetch(request)));
});
self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'GET_VERSION' && event.ports[0]) event.ports[0].postMessage({ version: VERSION });
});
