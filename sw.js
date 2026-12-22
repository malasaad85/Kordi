/* Service Worker — سيارات مستودع الكردي ببيلا
 * الهدف: يفتح التطبيق دون إنترنت (الغلاف + الخطوط + الأيقونات)، وتبقى بياناته في IndexedDB على الجهاز.
 * طلبات الخادم (Apps Script) لا تُخزَّن أبداً. رقم الإصدار يتغيّر تلقائياً مع كل بناء فيُحدَّث التطبيق. */
const VERSION = '4d904bf808';
const SHELL_CACHE = 'kordi-shell-' + VERSION;
const RUNTIME_CACHE = 'kordi-runtime-v1';           // مكتبات CDN والخطوط (تُحدَّث في الخلفية)
const SHELL = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'favicon-32.png'];
const NETWORK_FIRST_MS = 4000;                      // بعدها نعرض النسخة المخزّنة إن وُجدت (شبكة ضعيفة)

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kordi-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const isApi = (u) => /(^|\.)script\.google\.com$|(^|\.)googleusercontent\.com$/.test(u.hostname);

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req, { ignoreSearch: true });
  const fresh = fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; });
  if (!cached) return fresh;
  return Promise.race([fresh, new Promise((r) => setTimeout(() => r(cached), NETWORK_FIRST_MS))]).catch(() => cached);
}
async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone());
  return res;
}
async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const upd = fetch(req).then((res) => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await upd) || Response.error();
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;                 // POST إلى الخادم يمرّ مباشرة
  const url = new URL(req.url);
  if (isApi(url)) return;                           // لا تخزين لبيانات الخادم
  if (url.origin === self.location.origin) {
    const p = url.pathname;
    const dynamic = req.mode === 'navigate' || p.endsWith('/') || p.endsWith('index.html') || p.endsWith('config.js') || p.endsWith('manifest.webmanifest');
    if (req.mode === 'navigate') {
      e.respondWith(networkFirst(new Request(new URL('index.html', self.registration.scope).href), SHELL_CACHE).catch(() => caches.match('index.html')));
    } else e.respondWith(dynamic ? networkFirst(req, SHELL_CACHE) : cacheFirst(req, SHELL_CACHE));
    return;
  }
  e.respondWith(staleWhileRevalidate(req, RUNTIME_CACHE));   // Tailwind / FontAwesome / الخطوط
});
