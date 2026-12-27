// The build supplies RELEASE and FILES. Only cache the public application shell.
// Private API requests, invitations, exports and user content always bypass us.
const prefix = 'final-review-shell-'
const shellCache = prefix + RELEASE

async function prepare(repair = false) {
  const cache = await caches.open(shellCache)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 25000)
  // Chromium limits concurrent install fetches. Consume each response as it
  // arrives so a large image cannot hold up the next queued request.
  const results = await Promise.allSettled(
    FILES.map(async (path) => {
      const response = await fetch(path, {
        credentials: 'omit',
        mode: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
      })
      const type = response.headers.get('Content-Type') || ''
      if (response.status !== 200 || response.redirected) throw Error('Offline asset unavailable')
      if (path === '/') {
        const marker = 'name="review-release" content="' + RELEASE + '"'
        if (!type.startsWith('text/html') || !(await response.clone().text()).includes(marker))
          throw Error('Unexpected app release')
      } else if (path.endsWith('.png')) {
        if (!type.startsWith('image/png')) throw Error('Unexpected icon')
      } else if ((await response.clone().json()).start_url !== '/') throw Error('Unexpected manifest')
      await cache.put(path, response)
    }),
  )
  clearTimeout(timer)
  const failed = results.find((item) => item.status === 'rejected')
  if (failed) {
    if (!repair) await caches.delete(shellCache)
    throw failed.reason
  }
}

self.addEventListener('install', (event) => event.waitUntil(prepare()))
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((k) => k.startsWith(prefix) && k !== shellCache)
      await Promise.all(old.map((k) => caches.delete(k)))
      await self.clients.claim()
    })(),
  ),
)

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('Authorization')) return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const path = url.pathname === '/index.html' ? '/' : url.pathname
  if (!FILES.includes(path) || (path === '/' && request.mode !== 'navigate')) return
  event.respondWith(
    (async () => {
      const cached = await caches.match(path, { cacheName: shellCache }).catch(() => null)
      return cached || fetch(request)
    })(),
  )
})

async function status() {
  const cache = await caches.open(shellCache)
  const keys = new Set((await cache.keys()).map((req) => new URL(req.url).pathname))
  return { release: RELEASE, ready: FILES.every((path) => keys.has(path)) }
}
self.addEventListener('message', (event) => {
  if (event.data === 'review-activate') {
    event.waitUntil(self.skipWaiting())
    return
  }
  const port = event.ports[0]
  if (!port || !['review-status', 'review-repair'].includes(event.data)) return
  event.waitUntil(
    (async () => {
      try {
        if (event.data === 'review-repair') await prepare(true)
        port.postMessage(await status())
      } catch {
        port.postMessage({ ready: false })
      }
    })(),
  )
})
