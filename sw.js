/* Hakimlik Takip PWA Service Worker — cache refresh only; never touches IndexedDB/localStorage. */
const CACHE_NAME = 'hakimlik-takip-v11-kart-srs';
const APP_CACHE_PREFIX = 'hakimlik-takip-';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(STATIC_ASSETS.map(url => cache.add(url).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Yalnızca bu uygulamanın eski cache sürümlerini temizle. IndexedDB/localStorage etkilenmez.
    await Promise.all(keys.filter(key => key.startsWith(APP_CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // API uçları hiçbir koşulda cache'e alınmaz; istekler doğrudan sağlayıcıya gider.
  const aiHosts = [
    'generativelanguage.googleapis.com', 'api.deepseek.com',
    'api.groq.com', 'api.openai.com', 'api.anthropic.com',
    'api.x.ai', 'openrouter.ai'
  ];
  if (aiHosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host)) ||
      url.hostname === 'play.google.com') return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put('./index.html', response.clone());
        }
        return response;
      } catch (_) {
        return (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  // Uygulama içi statik dosyalar: cache-first, başarılı ağ yanıtıyla güncelle.
  if (url.origin !== self.location.origin && url.hostname !== 'cdnjs.cloudflare.com') return;
  event.respondWith((async () => {
    const cached = await caches.match(request);
    const network = fetch(request).then(async response => {
      if (response && response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    }).catch(() => null);
    return cached || (await network) || Response.error();
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) if ('focus' in client) return client.focus();
    if (self.clients.openWindow) return self.clients.openWindow('./index.html');
  })());
});
