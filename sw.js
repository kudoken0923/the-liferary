/* THE LIFERARY - Service Worker
 * 方針:
 * - サイト本体（index.html）と静的アセットだけをキャッシュし、オフラインでも本棚が開けるようにする
 * - 音声MP3・PDF・外部API（Supabase等）は横取りしない（音声再生や感想投稿を壊さない）
 * - ページ本体はネットワーク優先（更新がすぐ反映される）、静的アセットはキャッシュ優先＋裏で更新
 */
const CACHE_NAME = 'liferary-cache-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 音声・PDFは横取りしない（ストリーミング再生をそのまま通す）
  if (url.pathname.endsWith('.mp3') || url.pathname.endsWith('.pdf')) return;

  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  // 自サイトとGoogle Fonts以外（Supabase等の外部API）は横取りしない
  if (url.origin !== self.location.origin && !isFont) return;

  // ページ遷移はネットワーク優先、失敗したらキャッシュの本棚を返す
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // 静的アセットはキャッシュ優先、裏でネットワーク更新（stale-while-revalidate）
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && (response.status === 200 || response.type === 'opaque')) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
