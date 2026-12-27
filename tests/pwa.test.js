import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { siteFiles } from '../server/site.mjs'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const origin = 'https://review.example.test'
const release = (files) =>
  files
    .get('/')
    .bytes.toString()
    .match(/name="review-release" content="([^"]+)"/)[1]

test('站点清单、图标尺寸、防外连策略、版本号和单文件离线入口相互独立', () => {
  const cloud = siteFiles(html, 'cloud'),
    local = siteFiles(html)
  const page = cloud.get('/').bytes.toString()
  assert.match(page, /data-service="cloud"/)
  assert.match(page, /worker-src 'self'; manifest-src 'self'/)
  assert.match(page, /connect-src 'self';/)
  assert.match(html, /connect-src 'none'/)
  assert.doesNotMatch(html, /manifest\.webmanifest|review-sync|review-release/)
  assert.notEqual(release(cloud), release(local))
  assert.notEqual(release(cloud), release(siteFiles(html + ' ', 'cloud')))
  assert.equal(release(cloud), release(siteFiles(html, 'cloud')))
  const manifest = JSON.parse(cloud.get('/manifest.webmanifest').bytes)
  assert.equal(manifest.start_url, '/')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.display, 'standalone')
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'))
  for (const { src, sizes } of [...manifest.icons, { src: '/apple-touch-icon.png', sizes: '180x180' }]) {
    const { bytes, type } = cloud.get(src)
    assert.equal(type, 'image/png')
    assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), sizes)
  }
})

function simulate(files, stores, broken = '') {
  const listeners = new Map(),
    network = []
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (path, { cacheName }) => stores.get(cacheName)?.get(path),
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map())
      const items = stores.get(name)
      return {
        put: async (key, value) => items.set(key, value),
        keys: async () => [...items.keys()].map((path) => ({ url: origin + path })),
      }
    },
  }
  const self = {
    location: { origin },
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
    addEventListener: (name, fn) => listeners.set(name, fn),
  }
  async function fetch(path, options) {
    network.push(path)
    assert.equal(options.credentials, 'omit')
    const { bytes, type } = files.get(path)
    if (path === broken) return new Response('wrong page', { headers: { 'content-type': 'text/html' } })
    return new Response(bytes, { headers: { 'content-type': type } })
  }
  runInNewContext(files.get('/sw.js').bytes.toString(), {
    self,
    caches,
    fetch,
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
  })
  function action(name) {
    let result
    listeners.get(name)({ waitUntil: (promise) => (result = promise) })
    return result
  }
  function request(path, init) {
    let response
    listeners.get('fetch')({
      request: {
        url: new URL(path, origin).href,
        mode: 'navigate',
        method: 'GET',
        headers: new Headers(),
        ...init,
      },
      respondWith: (value) => (response = value),
    })
    return response
  }
  return { action, request, network }
}
test('离线缓存只收录指定公共内容，配对和进度即便是 GET 请求也不会被拦截', async () => {
  const files = siteFiles(html)
  const stores = new Map()
  const sw = simulate(files, stores)
  await sw.action('install')
  await sw.action('activate')
  assert.deepEqual(sw.network.sort(), [...files.keys()].filter((p) => p !== '/sw.js').sort())
  const page = await sw.request('/index.html')
  assert.equal(await page.text(), files.get('/').bytes.toString())
  for (const path of [
    '/api/v1/pull?since=0',
    '/api/v1/devices',
    '/api/v1/invite',
    '/foo',
    'https://other.example.test/',
  ])
    assert.equal(sw.request(path), undefined)
  assert.equal(sw.request('/', { method: 'POST' }), undefined)
  assert.equal(sw.request('/', { headers: new Headers({ Authorization: 'Bearer test' }) }), undefined)
  assert.equal(sw.request('/', { mode: 'cors' }), undefined)
  assert.equal(stores.size, 1)
})

test('缺资源或错版本不会替换旧缓存，完整新版激活后仅清理本站旧版本', async () => {
  const stores = new Map([['other-application', new Map()]])
  const old = siteFiles(html)
  await simulate(old, stores).action('install')
  const before = [...stores.keys()]
  const files = siteFiles(html + ' ')
  for (const broken of ['/', '/icon-192.png', '/manifest.webmanifest']) {
    await assert.rejects(simulate(files, stores, broken).action('install'))
    assert.deepEqual([...stores.keys()], before)
  }
  const sw = simulate(files, stores)
  await sw.action('install')
  assert.equal(stores.size, 3)
  await sw.action('activate')
  assert.deepEqual([...stores.keys()], ['other-application', 'final-review-shell-' + release(files)])
})
