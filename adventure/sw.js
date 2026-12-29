// 更新遊戲或圖片後，把版本號加 1，手機上的舊快取就會被換掉
const VERSION = 'v25';
const CACHE = 'xiaoan-adventure-' + VERSION;
const SHELL = ['./', 'index.html', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  'art/xiaoan.png', 'art/owl.png', 'art/deer.png', 'art/dorm.png', 'art/island.png', 'art/forest.png',
  'art/hills.png', 'art/breakroom.png', 'art/ending.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('xiaoan-adventure-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('script.google.com') || url.hostname.endsWith('googleusercontent.com')) return;
  // 頁面：先抓最新版，沒網路時用快取
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req, { cache: 'no-cache' })
      .then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put('./', c)); } return res; })
      .catch(() => caches.match('./')));
    return;
  }
  // 圖片、字型：先用快取，沒有再抓
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok && (url.origin === location.origin || url.hostname.includes('fonts.g'))) { const c = res.clone(); caches.open(CACHE).then(x => x.put(req, c)); }
    return res;
  })));
});
