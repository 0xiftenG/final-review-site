import { DurableObject } from 'cloudflare:workers'
import { paths } from '../server/protocol.mjs'
import { notifications } from '../server/notify.mjs'
import { cloudBytes, initialize, handle } from './storage.mjs'

const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
}
function error(status, error) {
  return Response.json({ error }, { status, headers })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const method = paths.get(url.pathname)
    if (!method) return error(404, 'route')
    if (request.method !== method) return error(405, 'method')
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      return error(403, 'origin')
    const origin = request.headers.get('Origin')
    if ((origin && origin !== url.origin) || request.headers.get('X-Review-Client') !== 'v1')
      return error(403, 'origin')
    if (method === 'POST' && request.headers.get('Content-Type')?.split(';')[0] !== 'application/json')
      return error(415, 'type')
    if (url.pathname !== '/api/v1/pair' && !request.headers.has('Authorization'))
      return error(401, 'auth')
    try {
      return await env.REVIEW.getByName('personal-library').fetch(request)
    } catch {
      return error(503, 'unavailable')
    }
  },
}

const tooLarge = new Error('size')
async function read(request, limit) {
  if (Number(request.headers.get('Content-Length')) > limit) throw tooLarge
  const chunks = []
  let size = 0
  for await (const chunk of request.body || []) {
    size += chunk.byteLength
    if (size > limit) throw tooLarge
    chunks.push(chunk)
  }
  return JSON.parse(await new Blob(chunks).text())
}

export class ReviewLibrary extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    initialize(ctx.storage.sql)
    this.updates = notifications((input) => handle(this.ctx.storage, input, this.env.REVIEW_INVITE))
  }
  async fetch(request) {
    const url = new URL(request.url)
    const route = url.pathname.slice('/api/v1/'.length)
    try {
      const body =
        request.method === 'POST'
          ? await read(request, route === 'push' ? cloudBytes + 1024 : 2048)
          : undefined
      const { status, body: data } = await this.updates.dispatch(
        {
          route,
          body,
          token: request.headers.get('Authorization')?.match(/^Bearer ([\w-]{43})$/)?.[1],
          serverId: request.headers.get('X-Review-Server'),
          since: Number(url.searchParams.get('since')),
          live: url.searchParams.get('live') === '1',
          echo: request.headers.get('X-Review-Echo'),
        },
        request.signal,
      )
      if (route === 'devices' && status === 200) data.links = [url.origin + '/']
      return Response.json(data, { status, headers })
    } catch (e) {
      if (e === tooLarge) return error(413, 'cloud_size')
      if (e instanceof SyntaxError) return error(400, 'invalid')
      return error(503, 'unavailable')
    }
  }
}
