// Service Worker for 残業管理 PWA
// Bump CACHE_NAME when deploying a new version to force cache refresh.
const CACHE_NAME = 'overtime-manager-v1'

// Install: pre-cache the app shell (index.html)
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.add('./').catch(() => {}))
      .then(() => self.skipWaiting())
  )
})

// Activate: delete caches from previous versions
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  )
})

// Fetch: serve from cache, update cache in background (stale-while-revalidate)
// IndexedDB data is never touched — only HTTP responses are cached.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  if (!event.request.url.startsWith(self.location.origin)) return

  event.respondWith(
    (async () => {
      const cache  = await caches.open(CACHE_NAME)
      const cached = await cache.match(event.request)

      const networkFetch = fetch(event.request)
        .then(res => {
          if (res && res.status === 200 && res.type !== 'opaque') {
            cache.put(event.request, res.clone())
          }
          return res
        })
        .catch(() => null)

      if (cached) {
        networkFetch  // update cache in background; don't await
        return cached
      }

      const networkRes = await networkFetch
      if (networkRes) return networkRes

      // Offline fallback: return cached index.html for navigation requests
      if (event.request.mode === 'navigate') {
        const fallback = await cache.match('./')
        if (fallback) return fallback
      }

      return new Response('Offline', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    })()
  )
})
