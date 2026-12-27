import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { gzipSync, createGzip } from 'node:zlib'
import { createService, maxBytes } from './service.mjs'

import { paths } from './protocol.mjs'
import { notifications } from './notify.mjs'
import { siteFiles } from './site.mjs'
export { syncHtml } from './site.mjs'

export function lanHosts() {
  return [
    ...new Set(
      Object.values(networkInterfaces())
        .flat()
        .filter(
          (info) =>
            info.family === 'IPv4' &&
            !info.internal &&
            /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(info.address),
        )
        .map((info) => info.address),
    ),
  ]
}

async function readJson(req, limit) {
  const chunks = []
  let count = 0
  for await (const chunk of req) {
    count += chunk.length
    if (count > limit) throw new RangeError()
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
function acceptsGzip(req) {
  return req.headers['accept-encoding']
    ?.toLowerCase()
    .split(',')
    .some((v) => v.trim() === 'gzip')
}
function send(res, status, data) {
  const json = JSON.stringify(data)
  if (data.changes?.length && json.length > 4096 && acceptsGzip(res.req)) {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': 'gzip',
      Vary: 'Accept-Encoding',
    })
    const stream = createGzip({ level: 4 })
    stream.on('error', () => res.destroy())
    stream.pipe(res)
    stream.end(json)
    return
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(json)
}

export function reviewServer({ html, directory, hosts = [], publicUrl, usb = false }) {
  const external = publicUrl ? new URL(publicUrl) : null
  if (external && (external.protocol !== 'https:' || external.href !== external.origin + '/'))
    throw Error('REVIEW_ORIGIN 需要填写 HTTPS 根地址。')
  if (usb && (hosts.length || external)) throw Error('USB 自检仅供本机使用。')
  const files = siteFiles(html, usb ? 'usb' : 'node')
  const page = files.get('/').bytes
  const compressed = gzipSync(page)
  const service = createService({ directory })
  const updates = notifications(service.request)
  function origins(port) {
    const local = ['127.0.0.1', 'localhost', '[::1]', ...hosts].map(
      (host) => 'http://' + host + ':' + port,
    )
    return external ? [external.origin] : local
  }
  const http = createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    const address = http.address()
    if (!address) return send(res, 503, { error: 'offline' })
    const port = address.port
    const origin = (external ? 'https://' : 'http://') + req.headers.host
    if (!origins(port).includes(origin) || (req.headers.origin && req.headers.origin !== origin)) {
      return send(res, 403, { error: 'origin' })
    }
    try {
      const url = new URL(req.url, origin)
      if (url.origin !== origin) return send(res, 403, { error: 'origin' })
      const resource = files.get(url.pathname === '/index.html' ? '/' : url.pathname)
      if (resource && ['GET', 'HEAD'].includes(req.method)) {
        const content = resource.bytes === page && acceptsGzip(req) ? compressed : resource.bytes
        if (content === compressed) res.setHeader('Content-Encoding', 'gzip')
        res.writeHead(200, {
          'Content-Type': resource.type,
          'Content-Length': content.length,
          Vary: 'Accept-Encoding',
        })
        return res.end(req.method === 'GET' ? content : undefined)
      }
      if (!paths.has(url.pathname)) return send(res, 404, { error: 'route' })
      if (req.method !== paths.get(url.pathname)) return send(res, 405, { error: 'method' })
      if (req.headers['x-review-client'] !== 'v1') return send(res, 403, { error: 'origin' })
      const route = url.pathname.slice('/api/v1/'.length)
      let body
      if (req.method === 'POST') {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json')
          return send(res, 415, { error: 'type' })
        const limit = route === 'push' ? maxBytes : 2048
        if (Number(req.headers['content-length']) > limit) return send(res, 413, { error: 'size' })
        body = await readJson(req, limit)
      }
      const token = req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1]
      const pending = route === 'watch' || route === 'probe' ? new AbortController() : null
      // An in-progress POST may have finished reading after shutdown started.
      if (pending && !http.listening) return send(res, 503, { error: 'offline' })
      if (pending) res.once('close', () => pending.abort())
      const out = await updates.dispatch(
        {
          route,
          body,
          token,
          serverId: req.headers['x-review-server'],
          since: Number(url.searchParams.get('since')),
          live: url.searchParams.get('live') === '1',
          echo: req.headers['x-review-echo'],
        },
        pending?.signal,
      )
      if (res.destroyed) return
      if (route === 'devices' && out.status === 200) {
        const links = hosts.map((host) => 'http://' + host + ':' + port + '/')
        out.body.links = external ? [external.href] : links.length ? links : [origin + '/']
      }
      send(res, out.status, out.body)
    } catch (error) {
      if (error instanceof RangeError) return send(res, 413, { error: 'size' })
      if (error instanceof SyntaxError || error instanceof TypeError)
        return send(res, 400, { error: 'invalid' })
      send(res, 500, { error: 'storage' })
    }
  })
  function shutdown() {
    // Release waiting clients first. Let normal responses finish, then close
    // abandoned preconnects and incomplete requests on this server only.
    // Committed writes are already atomically persisted before we acknowledge.
    updates.wake()
    const deadline = setTimeout(() => http.closeAllConnections(), 1500)
    deadline.unref()
    http.close(() => clearTimeout(deadline))
  }
  return { http, invite: service.invite, origins, shutdown }
}
