import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

function file(name) {
  return readFileSync(new URL('./pwa/' + name, import.meta.url))
}

export function syncHtml(html, service = 'node', release = 'dev') {
  // Only a hosted response gains same-origin access. Everything else stays
  // blocked, including third-party scripts, external fonts and cross-site forms.
  if (!html.includes("connect-src 'none'") || !html.includes('</head>'))
    throw Error('请先运行 npm run build。')
  return html
    .replace("connect-src 'none'", "connect-src 'self'; worker-src 'self'; manifest-src 'self'")
    .replace('img-src data:', "img-src data: 'self'")
    .replace(/<link\s+rel="icon"[^>]*>/, '')
    .replace(
      '</head>',
      [
        '<meta name="review-sync" content="v1" data-service="' + service + '">',
        '<meta name="review-release" content="' + release + '">',
        '<meta name="theme-color" content="#f3f4f8">',
        '<meta name="apple-mobile-web-app-capable" content="yes">',
        '<meta name="apple-mobile-web-app-title" content="期末复习">',
        '<meta name="mobile-web-app-capable" content="yes">',
        '<link rel="icon" href="/icon-192.png" sizes="192x192" type="image/png">',
        '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
        '<link rel="manifest" href="/manifest.webmanifest">',
        '</head>',
      ].join('\n'),
    )
}

export function siteFiles(html, service = 'node') {
  const assets = new Map()
  const add = (path, type, bytes) => assets.set(path, { type, bytes })
  const worker = file('sw.js')
  const hash = createHash('sha256').update(syncHtml(html, service)).update(worker)
  const manifest = file('manifest.webmanifest')
  add('/manifest.webmanifest', 'application/manifest+json; charset=utf-8', manifest)
  for (const icon of [...JSON.parse(manifest).icons, { src: '/apple-touch-icon.png' }])
    add(icon.src, 'image/png', file(icon.src.slice(1)))
  for (const [path, { bytes }] of assets) hash.update(path).update(bytes)
  const release = hash.digest('hex').slice(0, 16)
  add('/', 'text/html; charset=utf-8', Buffer.from(syncHtml(html, service, release)))
  const settings =
    'const RELEASE=' + JSON.stringify(release) + ',FILES=' + JSON.stringify([...assets.keys()]) + '\n'
  add('/sw.js', 'text/javascript; charset=utf-8', Buffer.concat([Buffer.from(settings), worker]))
  return assets
}
