import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { request } from 'node:http'
import { createConnection } from 'node:net'
import { gunzipSync } from 'node:zlib'
import { reviewServer } from '../server/http.mjs'

async function serve(t, options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'review-http-'))
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const { http, invite, shutdown } = reviewServer({ html, directory, ...options })
  t.after(async () => {
    if (http.listening) {
      shutdown()
      await once(http, 'close')
    }
    rmSync(directory, { recursive: true, force: true })
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const port = http.address().port
  const host = options.publicUrl ? new URL(options.publicUrl).host : '127.0.0.1:' + port
  const origin = options.publicUrl || 'http://' + host
  function send(path, { body, headers = {}, device, method = body ? 'POST' : 'GET' } = {}) {
    const data = body ? JSON.stringify(body) : null
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port,
          path,
          method,
          headers: {
            host,
            origin,
            'x-review-client': 'v1',
            ...(device
              ? { authorization: 'Bearer ' + device.token, 'x-review-server': device.serverId }
              : {}),
            ...(data
              ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }
              : {}),
            ...headers,
          },
        },
        (res) => {
          const chunks = []
          res.on('data', (chunk) => chunks.push(chunk))
          res.on('end', () => {
            const bytes = Buffer.concat(chunks)
            const text = (
              bytes.length && res.headers['content-encoding'] === 'gzip' ? gunzipSync(bytes) : bytes
            ).toString()
            const body = res.headers['content-type'].startsWith('application/json')
              ? JSON.parse(text)
              : text
            resolve({ status: res.statusCode, body, headers: res.headers })
          })
        },
      )
      req.on('error', reject)
      req.end(data)
    })
  }
  return { send, invite, port, http, shutdown, directory, html }
}

test('同步页只允许同源访问，私有目录、错误的来源和未授权请求均不可用', async (t) => {
  const { send, invite, port } = await serve(t, { hosts: ['192.168.10.2'] })
  const page = await send('/')
  assert.equal(page.status, 200)
  const lanHost = '192.168.10.2:' + port
  const fromLan = await send('/', { headers: { host: lanHost, origin: 'http://' + lanHost } })
  assert.equal(fromLan.status, 200)
  const otherLanHost = '192.168.10.9:' + port
  assert.equal(
    (await send('/', { headers: { host: otherLanHost, origin: 'http://' + otherLanHost } })).status,
    403,
  )
  assert.ok(page.body.includes("connect-src 'self'"))
  assert.match(page.body, /name="review-sync"/)
  assert.equal(page.headers['cache-control'], 'no-store')
  const compressed = await send('/', { headers: { 'accept-encoding': 'gzip, deflate' } })
  assert.equal(compressed.headers['content-encoding'], 'gzip')
  assert.equal(compressed.body, page.body)
  const plain = await send('/', { headers: { 'accept-encoding': 'gzip;q=0' } })
  assert.equal(plain.headers['content-encoding'], undefined)
  assert.equal(page.headers['content-security-policy'], "frame-ancestors 'none'")
  assert.equal((await send('/index.html', { method: 'HEAD' })).body, '')
  assert.equal((await send('/review-sync.json')).status, 404)
  assert.equal((await send('/server/start.mjs')).status, 404)
  assert.equal((await send('/api/v1/devices')).status, 401)
  assert.equal((await send('/api/v1/pull?since=0')).status, 401)
  assert.equal((await send('/api/v1/revoke', { body: {} })).status, 401)
  assert.equal((await send('/api/v1/pair', { method: 'GET' })).status, 405)
  const pair = invite(),
    endpoint = '/api/v1/pair'
  for (const headers of [
    { host: 'other.example', origin: 'http://other.example' },
    { origin: 'https://other.example' },
    { origin: 'null' },
    { 'x-review-client': '' },
  ]) {
    const response = await send(endpoint, { body: pair, headers })
    assert.equal(response.status, 403)
    assert.equal(response.headers['access-control-allow-origin'], undefined)
  }
  assert.equal(
    (await send(endpoint, { body: pair, headers: { 'content-type': 'text/plain' } })).status,
    415,
  )
  assert.equal((await send(endpoint, { body: { label: 'x'.repeat(3000) } })).status, 413)
  const auth = await send(endpoint, { body: pair })
  assert.equal(auth.status, 200)
  const device = auth.body
  assert.equal((await send(endpoint, { body: pair })).status, 403)
  const devices = await send('/api/v1/devices', { device })
  assert.deepEqual(devices.body.links, ['http://192.168.10.2:' + port + '/'])
  assert.equal(devices.body.devices.length, 1)
  assert.ok(!JSON.stringify(devices).includes(device.token))
  const changes = [
    ['active', '"demo"'],
    ['question/demo/1', JSON.stringify({ stem: '题'.repeat(3000), why: '解'.repeat(2000) })],
  ]
  assert.equal((await send('/api/v1/push', { device, body: { cursor: 0, changes } })).status, 200)
  assert.deepEqual((await send('/api/v1/pull?since=0', { device })).body, { cursor: 1, changes })
  const pull = await send('/api/v1/pull?since=0', { device, headers: { 'accept-encoding': 'gzip' } })
  assert.equal(pull.headers['content-encoding'], 'gzip')
  assert.deepEqual(pull.body, { cursor: 1, changes })
  assert.equal((await send('/api/v1/revoke', { device, body: { id: device.deviceId } })).status, 200)
  assert.equal((await send('/api/v1/pull?since=0', { device })).status, 401)
})

test('外部站点只接受配置的 HTTPS 来源和域名，邀请地址与站点一致', async (t) => {
  const publicUrl = 'https://review.example.test'
  const { send, invite, port } = await serve(t, { publicUrl })
  assert.equal((await send('/')).status, 200)
  const localhost = 'localhost:' + port
  assert.equal(
    (await send('/', { headers: { host: localhost, origin: 'http://' + localhost } })).status,
    403,
  )
  assert.equal((await send('/', { headers: { origin: 'http://review.example.test' } })).status, 403)
  const { body: device } = await send('/api/v1/pair', { body: invite() })
  const list = await send('/api/v1/devices', { device })
  assert.deepEqual(list.body.links, [publicUrl + '/'])
  for (const invalid of [
    'http://review.example.test',
    'https://review.example.test/subpath',
    'https://user@review.example.test',
  ]) {
    assert.throws(() => reviewServer({ publicUrl: invalid }), /HTTPS/)
  }
})

test('局域网前台更新和双端联测需要配对，只下发信号，联测不写进度', { timeout: 13000 }, async (t) => {
  const { send, invite } = await serve(t)
  const listen = (device, headers) => send('/api/v1/watch?since=0', { device, headers })
  const probe = (device) => send('/api/v1/probe', { device, body: {} })
  assert.equal((await listen()).status, 401)
  assert.equal((await probe()).status, 401)
  const pc = (await send('/api/v1/pair', { body: invite() })).body
  assert.deepEqual((await probe(pc)).body, { devices: 1, received: false })
  const pull = () => send('/api/v1/pull?since=0&live=1', { device: pc })
  assert.equal((await pull()).body.watch, undefined)
  const phone = (await send('/api/v1/pair', { body: invite() })).body
  const paired = { cursor: 0, changes: [], watch: true }
  assert.deepEqual((await pull()).body, paired)
  const wait = listen(pc)
  const result = probe(phone)
  const notice = (await wait).body
  assert.deepEqual(Object.keys(notice), ['echo'])
  const next = listen(pc, { 'X-Review-Echo': notice.echo })
  assert.deepEqual((await result).body, { devices: 2, received: true })
  assert.deepEqual((await pull()).body, paired)
  const write = await send('/api/v1/push', {
    device: phone,
    body: { cursor: 0, changes: [['active', '"demo"']] },
  })
  assert.equal(write.status, 200)
  assert.deepEqual((await next).body, { check: true })
  assert.deepEqual((await listen(pc)).body, { check: true })
  await send('/api/v1/revoke', { device: pc, body: { id: phone.deviceId } })
  assert.equal((await listen(phone)).status, 401)
  assert.equal((await probe(phone)).status, 401)
})

test('关停时释放前台等待和未完成的连接，原端口重启后保留已确认的进度', { timeout: 8000 }, async (t) => {
  const { send, invite, port, http, shutdown, directory, html } = await serve(t)
  const device = (await send('/api/v1/pair', { body: invite() })).body
  await send('/api/v1/pair', { body: invite() })
  const changes = [['active', '"demo"']]
  assert.equal((await send('/api/v1/push', { device, body: { cursor: 0, changes } })).status, 200)
  const pending = once(http, 'request')
  const notification = send('/api/v1/watch?since=1', { device })
  await pending
  const idle = createConnection({ host: '127.0.0.1', port })
  t.after(() => idle.destroy())
  await once(idle, 'connect')
  idle.write('GET / HTTP/1.1\r\n')
  const done = once(http, 'close')
  const start = Date.now()
  shutdown()
  assert.deepEqual((await notification).body, { check: true })
  await done
  assert.ok(Date.now() - start < 4500)
  const next = reviewServer({ html, directory })
  next.http.listen(port, '127.0.0.1')
  await once(next.http, 'listening')
  try {
    assert.deepEqual((await send('/api/v1/pull?since=0', { device })).body, { cursor: 1, changes })
  } finally {
    next.shutdown()
    await once(next.http, 'close')
  }
})
