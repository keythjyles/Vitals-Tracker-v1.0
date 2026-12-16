const CACHE_NAME = 'gs-perf-shell-v3';
const SHELL_ASSETS = [
  '/tools/gs-performance/',
  '/tools/gs-performance/index.html',
  '/tools/gs-performance/style.css',
  '/tools/gs-performance/app.mjs',
  '/tools/gs-performance/live-grid.mjs',
  '/tools/gs-performance/enhancements.mjs',
  '/tools/gs-performance/manifest.webmanifest',
  '/tools/gs-performance/icon.svg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith('gs-perf-shell-') && k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/oauth/')) {
    return; // Never cache private API or OAuth requests
  }
  if (event.request.method === 'GET' && url.pathname.startsWith('/tools/gs-performance/')) {
    event.respondWith(
      fetch(event.request)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          return res;
        })
        .catch(() => caches.match(event.request))
    );
  }
});
