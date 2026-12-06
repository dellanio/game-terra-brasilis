const CACHE_NAME = 'terra-brasilis-pwa-v3'
const CORE_ASSETS = [
  './',
  './index.html',
  './favicon.svg',
  './manifest.webmanifest',
  './assets/manifest.json',
]

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return

  const isHtmlNavigation =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html')

  if (isHtmlNavigation) {
    event.respondWith(
      fetch(event.request)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)).catch(() => {})
          }
          return res
        })
        .catch(() => caches.match(event.request).then(cached => cached ?? caches.match('./index.html'))),
    )
    return
  }

  event.respondWith(
    caches.match(event.request).then(cached => {
      const fetchPromise = fetch(event.request)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)).catch(() => {})
          }
          return res
        })
        .catch(() => cached)
      return cached ?? fetchPromise
    }),
  )
})
