const CACHE_NAME = 'kh-exam-v16';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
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
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache live backend/API requests (Supabase, Firebase, GitHub API)
  if (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('firebasedatabase.app') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('api.github.com')
  ) {
    return;
  }

  const pathname = url.pathname.toLowerCase();
  const isHtml = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  const isPdf = pathname.endsWith('.pdf') || pathname.includes('/pdfs/');
  const isDynamicJson = pathname.endsWith('.json') && !pathname.endsWith('manifest.json');

  // Network-First (with HTTP cache revalidation) for HTML, PDFs, and JSON data:
  // Ensures updated PDFs & app builds appear immediately on every student phone,
  // while still serving the last cached copy when offline.
  if (isHtml || isPdf || isDynamicJson) {
    event.respondWith(
      fetch(new Request(req, { cache: 'no-cache' }))
        .then((res) => {
          if (res && res.status === 200 && url.origin === self.location.origin) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || (isHtml ? caches.match('./index.html') : undefined)))
    );
    return;
  }

  // Stale-While-Revalidate for static UI assets, icons, and fonts
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req).then((res) => {
        if (res && res.status === 200 && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
