import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createService } from '../server/service.mjs'
import { syncHtml } from '../server/http.mjs'

function service(t) {
  const directory = mkdtempSync(join(tmpdir(), 'review-test-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  let clock = 0
  const start = () => createService({ directory, now: () => clock })
  let server = start()
  const request = (route, options) => server.request({ route, ...options })
  function joinDevice(name = '手机') {
    const { code } = server.invite()
    const result = request('pair', { body: { label: name, code } })
    assert.equal(result.status, 200)
    return result.body
  }
  return {
    request,
    joinDevice,
    invite: () => server.invite(),
    restart: () => {
      server = start()
    },
    advance: (n) => (clock += n),
    content: () => readFileSync(join(directory, 'review-sync.json'), 'utf8'),
  }
}
test('配对码一次有效，过期失效，认证凭证不会以明文写进服务端数据', (t) => {
  const s = service(t)
  const pin = s.invite()
  s.advance(pin.ttl)
  const pair = (code) => s.request('pair', { body: { code } })
  assert.equal(pair(pin.code).status, 403)
  const code = s.invite().code
  const linked = pair(code)
  assert.equal(linked.status, 200)
  assert.equal(pair(code).status, 403)
  assert.ok(!s.content().includes(linked.body.token))
  for (const route of ['devices', 'invite', 'pull', 'push', 'revoke']) {
    assert.equal(s.request(route, {}).status, 401)
    assert.equal(s.request(route, { ...linked.body, serverId: 'another' }).status, 401)
  }
  assert.ok(!JSON.stringify(s.request('devices', linked.body).body).includes('hash'))
})
test('配对失败次数受限，恢复后可配对并撤销设备和未使用的邀请', (t) => {
  const s = service(t)
  const admin = s.joinDevice('电脑')
  const issue = s.request('invite', admin).body
  for (let n = 0; n < 8; n++) assert.equal(s.request('pair', { body: { code: 'invalid' } }).status, 403)
  assert.equal(s.request('pair', { body: issue }).status, 429)
  s.advance(60000)
  const phone = s.request('pair', { body: issue }).body
  assert.equal(s.request('devices', phone).body.devices.length, 2)
  const another = s.request('invite', phone).body
  assert.equal(s.request('revoke', { ...admin, body: { id: phone.deviceId } }).status, 200)
  assert.equal(s.request('pair', { body: another }).status, 403)
  assert.equal(s.request('pull', { ...phone, since: 0 }).status, 401)
  assert.equal(s.request('devices', admin).body.devices.length, 1)
})
test('只下发游标之后的更改与删除，陈旧写入被拒绝，重启后保留设备和数据', (t) => {
  const s = service(t)
  const a = s.joinDevice(),
    b = s.joinDevice()
  const push = (auth, cursor, changes) => s.request('push', { ...auth, body: { cursor, changes } })
  const pull = (auth, since) => s.request('pull', { ...auth, since })
  const changes = [
    ['active', '"a"'],
    ['exam/a', '"2027-05-11"'],
  ]
  assert.equal(push(a, 0, changes).body.cursor, 1)
  assert.equal(push(b, 0, [['active', '"z"']]).status, 409)
  assert.deepEqual(pull(b, 0).body, { cursor: 1, changes })
  assert.deepEqual(pull(b, 1).body.changes, [])
  assert.equal(push(b, 1, [['exam/a', null]]).body.cursor, 2)
  s.restart()
  assert.deepEqual(pull(a, 1).body, { cursor: 2, changes: [['exam/a', null]] })
  assert.equal(pull(b, 4).status, 409)
  for (const bad of [
    [],
    [['bad', '"bad"']],
    [['active', 'not json']],
    [
      ['active', null],
      ['active', null],
    ],
  ]) {
    assert.equal(push(b, 2, bad).status, 400)
  }
  assert.equal(pull(a, 2).body.cursor, 2)
})
test('同步版只开启同源连接，离线入口继续拒绝联网', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const online = syncHtml(html)
  assert.ok(html.includes("connect-src 'none'"))
  assert.ok(!html.includes('review-sync'))
  assert.match(online, /connect-src 'self';/)
  assert.ok(online.includes('name="review-sync"'))
  assert.throws(() => syncHtml('<html></html>'))
})
