/* =========================================================================
 * 心情溫度計與正念療癒空間：Service Worker
 * - 安裝時預先快取：本站 App Shell + 外部 CDN 函式庫（Three.js / Tone.js / Tailwind / 字型）
 * - 頁面導覽：網路優先 (Network First)，離線時回退快取的 index.html
 * - 本站靜態檔：快取優先 (Cache First)
 * - 外部 CDN / Google Fonts：Stale-While-Revalidate
 * 每次發佈新版請修改 CACHE_VERSION，舊快取會在 activate 時自動清除。
 * ========================================================================= */
const CACHE_VERSION = 'v1.8.3-responsive-navigation';
const APP_CACHE = `mood-app-${CACHE_VERSION}`;
const RUNTIME_CACHE = `mood-runtime-${CACHE_VERSION}`;

// 本站檔案（相對於 sw.js 所在目錄，適用 GitHub Pages 子路徑）
const APP_SHELL = [
  './',
  './index.html',
  './forest-scene.js',
  './forest-theme.css',
  './visitor-counter.js',
  './manifest.webmanifest',
  './icons/favicon.svg',
  './icons/bluebird.svg',
  './icons/white-bunny.svg',
  './icons/wisdom-deer.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

// 外部函式庫（須與 index.html 中的網址一致）
const CDN_ASSETS = [
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js',
  'https://cdnjs.cloudflare.com/ajax/libs/tone/14.8.49/Tone.js',
  'https://fonts.googleapis.com/css2?family=Chiron+GoRound+TC:wght@300..900&display=swap'
];

const RUNTIME_HOSTS = [
  'cdn.tailwindcss.com',
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const appCache = await caches.open(APP_CACHE);
    // cache: 'reload' 略過瀏覽器 HTTP 快取，確保更新版本時取得最新檔案
    await appCache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' })));

    // CDN 資源採 no-cors 逐一快取；單一失敗不影響安裝
    const runtime = await caches.open(RUNTIME_CACHE);
    await Promise.all(CDN_ASSETS.map(async (url) => {
      try {
        const res = await fetch(url, { mode: 'no-cors', cache: 'reload' });
        if (res && (res.ok || res.type === 'opaque')) await runtime.put(url, res);
      } catch (err) {
        console.warn('[SW] 預先快取失敗：', url, err);
      }
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => (k.startsWith('mood-app-') || k.startsWith('mood-runtime-')) &&
                       k !== APP_CACHE && k !== RUNTIME_CACHE)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

// 頁面點選「立即更新」時，讓等待中的新版 SW 立即接手
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // 訪客統計 API 與管理頁不進入離線快取，也不能覆蓋森林首頁。
  if (url.origin === self.location.origin && (/^\/api\//.test(url.pathname) || /^\/admin(?:\/|$)/.test(url.pathname))) {
    event.respondWith(fetch(request));
    return;
  }

  // 1) 頁面導覽：Network First → 離線回退 index.html
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        if (fresh.ok) {
          const cache = await caches.open(APP_CACHE);
          cache.put('./index.html', fresh.clone());
        }
        return fresh;
      } catch {
        return (await caches.match('./index.html', { ignoreSearch: true })) ||
               (await caches.match('./', { ignoreSearch: true })) ||
               new Response('<h1>目前離線</h1><p>請連線後重新整理。</p>', {
                 headers: { 'Content-Type': 'text/html; charset=utf-8' }
               });
      }
    })());
    return;
  }

  // 2) 本站靜態檔：Cache First
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) return cached;
      const res = await fetch(request);
      if (res.ok) (await caches.open(APP_CACHE)).put(request, res.clone());
      return res;
    })());
    return;
  }

  // 3) 外部 CDN / 字型：Stale-While-Revalidate
  if (RUNTIME_HOSTS.includes(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME_CACHE);
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((res) => {
          if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
          return res;
        })
        .catch(() => cached || Response.error());
      return cached || network;
    })());
  }
});
