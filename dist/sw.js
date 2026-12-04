/* Service worker : coquille de l'app en cache (hors ligne d'abord). Pas de Background Sync (iOS ne le supporte pas). */
const V = 'rt389-v1.2.0';
const SHELL = ['./', 'index.html', 'theme.css', 'spots.js', 'style.css', 'p1.js', 'p2.js', 'p3.js', 'p4.js', 'p5.js', 'p6.js', 'p7.js', 'p8.js', 'p9.js', 'p10.js', 'p11.js', 'p12.js', 'p13.js', 'p14.js', 'p15.js', 'p16.js', 'p17.js', 'suncalc.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;   // l'API météo passe directement
  e.respondWith((async () => {
    const c = await caches.open(V);
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const res = await net;
    if (res) return res;
    if (r.mode === 'navigate') return (await c.match('index.html')) || Response.error();
    return Response.error();
  })());
});
