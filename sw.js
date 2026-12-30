const VER = 'solinhvi-v6';
const SHELL = [
  './', 'index.html', 'style.css', 'css/monk3d.css',
  'app.js', 'config.js', 'parser.js', 'parser-worker.js',
  'js/threeLoader.js', 'js/temple3d.js', 'js/hallMap3d.js',
  'js/khuCabinet3d.js', 'js/monkAgent3d.js', 'js/main3d.js',
  'lib/xlsx.full.min.js', 'lib/three.module.min.js',
  'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER && k !== 'solinhvi-data').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  if (/\.xlsx?$/i.test(url.pathname) || /admin-vault\.json$/i.test(url.pathname)) {
    // Dữ liệu: ưu tiên mạng, mất mạng thì dùng bản đã lưu
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open('solinhvi-data').then(c => c.put(url.pathname, cp)); }
      return res;
    }).catch(() => caches.open('solinhvi-data').then(c => c.match(url.pathname)).then(r => r || Response.error())));
    return;
  }
  // Giao diện & thư viện 3D: trả bản lưu ngay, cập nhật nền; nếu điều hướng lúc mất mạng thì trả index.html
  e.respondWith(caches.open(VER).then(c => c.match(req, { ignoreSearch: true }).then(hit => {
    const net = fetch(req).then(res => {
      if (res.ok) c.put(req, res.clone());
      return res;
    }).catch(() => {
      if (hit) return hit;
      if (req.mode === 'navigate') return c.match('./').then(r => r || c.match('index.html')).then(r => r || Response.error());
      return Response.error();
    });
    return hit || net;
  })));
});
