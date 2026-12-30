const VER = 'solinhvi-v11';
const STATIC_CACHE = 'solinhvi-static-v1';
const DATA_CACHE = 'solinhvi-data';

const SHELL = [
  './', 'index.html', 'style.css', 'css/monk3d.css',
  'app.js', 'config.js', 'parser.js', 'parser-worker.js',
  'js/threeLoader.js', 'js/temple3d.js', 'js/hallMap3d.js',
  'js/khuCabinet3d.js', 'js/monkAgent3d.js', 'js/main3d.js',
  'manifest.webmanifest'
];

const STATIC_ASSETS = [
  'lib/xlsx.full.min.js', 'lib/three.module.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    Promise.all([
      caches.open(VER).then(c =>
        Promise.allSettled(SHELL.map(u => c.add(new Request(u, { cache: 'reload' }))))
      ),
      caches.open(STATIC_CACHE).then(c =>
        Promise.allSettled(STATIC_ASSETS.map(u => c.match(u).then(hit => hit || c.add(u))))
      )
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(
        ks.filter(k => k !== VER && k !== STATIC_CACHE && k !== DATA_CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING' || (e.data && e.data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
  }
});

async function networkFirst(req, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const freshReq = new Request(req, { cache: 'no-cache' });
    const res = await fetch(freshReq);
    if (res && res.ok) {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch (err) {
    const hit =
      (await cache.match(req, { ignoreSearch: true })) ||
      (fallbackUrl ? await cache.match(fallbackUrl) : null);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirstRefresh(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, { ignoreSearch: true });
  const net = fetch(req).then(res => {
    if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  }).catch(() => null);
  return hit || (await net) || Response.error();
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // version.json: luôn đọc thẳng từ mạng, không cache để điện thoại phát hiện bản mới tức thì
  if (/\/version\.json$/i.test(url.pathname)) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => new Response('{}', { headers: { 'Content-Type': 'application/json' } })));
    return;
  }

  // Dữ liệu Excel & khóa quản trị: ưu tiên mạng, mất mạng dùng bản đã lưu
  if (/\.xlsx?$/i.test(url.pathname) || /\/admin-vault\.json$/i.test(url.pathname)) {
    e.respondWith(
      fetch(new Request(req, { cache: 'no-cache' }))
        .then(res => {
          if (res.ok) {
            const cp = res.clone();
            caches.open(DATA_CACHE).then(c => c.put(url.pathname, cp));
          }
          return res;
        })
        .catch(() => caches.open(DATA_CACHE).then(c => c.match(url.pathname)).then(r => r || Response.error()))
    );
    return;
  }

  // Thư viện tĩnh nặng (Three.js, SheetJS) và icon: ưu tiên cache cho tốc độ mở app tức thì
  if (url.pathname.includes('/lib/') || url.pathname.includes('/icons/')) {
    e.respondWith(cacheFirstRefresh(req, STATIC_CACHE));
    return;
  }

  // Giao diện HTML / JS / CSS / manifest: ưu tiên mạng (no-cache) để mobile luôn tự cập nhật bản mới,
  // mất mạng sẽ trả bản đã lưu trong cache để dùng ngoại tuyến hoàn chỉnh
  const fallback = req.mode === 'navigate' ? './index.html' : null;
  e.respondWith(networkFirst(req, VER, fallback).catch(() => Response.error()));
});
