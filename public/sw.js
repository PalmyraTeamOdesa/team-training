// offline shell cache; data comes from Supabase, the app keeps its own read cache + write queue in IndexedDB (src/offline.js)
const CACHE = 'triton-v2-__BUILD__';
const SHELL = ['./', 'index.html', 'style.css?v=__BUILD__', 'vendor.js?v=__BUILD__', 'app.js?v=__BUILD__', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-192.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'leaflet/leaflet.js?v=1.9.4', 'leaflet/leaflet.css?v=1.9.4'].concat(__HAS_LOGO__ ? ['icons/logo-256.png'] : []);
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'triton-share').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// Android Web Share Target: Garmin Connect / Strava / Zwift / file managers share .fit/.gpx/.tcx here.
// Files are parked in a private cache and the app picks them up at ./?share=1 (only for approved members).
async function takeShare(req) {
  try {
    const fd = await req.formData();
    const files = fd.getAll('files').filter((f) => f && typeof f === 'object' && f.size > 0 && f.size <= 50 * 1024 * 1024).slice(0, 40);
    const c = await caches.open('triton-share');
    for (const k of await c.keys()) await c.delete(k);
    let i = 0;
    for (const f of files) {
      await c.put(new Request('./__share/' + (i++)), new Response(f, { headers: { 'x-name': encodeURIComponent(f.name || 'workout.fit'), 'content-type': 'application/octet-stream' } }));
    }
  } catch (err) {}
  return Response.redirect(new URL('./?share=1', self.registration.scope).href, 303);
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.origin === location.origin && u.pathname.endsWith('/share-target')) { e.respondWith(takeShare(e.request)); return; }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) {}
  const title = data.title || 'TRITON';
  const opts = {
    body: data.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    tag: data.tag || 'triton',
    renotify: !!data.renotify,
    data: { url: data.url || './' },
    lang: 'uk'
  };
  e.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil((async () => {
    const abs = new URL(target, self.registration.scope).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of windows) {
      try { c.postMessage({ type: 'triton-push-nav', url: abs }); } catch (err) {}
      if ('focus' in c) { await c.focus(); return; }
    }
    await self.clients.openWindow(abs);
  })());
});

// Background Sync: the app registers 'triton-q' when it queues a write offline; when the browser sees a connection again
// it wakes us and we ask the open app windows to send their queue (the queue needs the signed-in app, so it is sent from the page).
self.addEventListener('sync', (e) => {
  if (e.tag !== 'triton-q') return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => cs.forEach((c) => { try { c.postMessage({ type: 'triton-flush' }); } catch (err) {} })));
});
