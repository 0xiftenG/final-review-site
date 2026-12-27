import test from 'node:test'
import assert from 'node:assert/strict'
import { createProtocol, initialState, newInvitation, pinLifetime } from '../server/protocol.mjs'

function instance() {
  let now = 1710000000000,
    access = {},
    meta = initialState(),
    bootstrap
  // Reconstruct on each request to model a serverless process going to sleep.
  const request = (options) =>
    createProtocol({
      meta,
      access,
      bootstrap,
      now: () => now,
      save(next) {
        meta = structuredClone(next)
        return true
      },
      saveAccess(next) {
        access = structuredClone(next)
      },
      pull: () => [],
    }).request(options)
  return {
    configure(offset = 0) {
      const ticket = newInvitation(now + offset)
      bootstrap = ticket.secret
      return ticket.code
    },
    pair: (code) => request({ route: 'pair', body: { code } }),
    invite: (device) => request({ route: 'invite', ...device }),
    revoke: (device, id) => request({ route: 'revoke', ...device, body: { id } }),
    advance: (duration) => (now += duration),
  }
}
test('空白云端没有公开抢注入口，部署码到期后只有新码可以激活', () => {
  const service = instance()
  assert.equal(service.pair('00000000').status, 403)
  const expired = service.configure()
  service.advance(pinLifetime)
  assert.equal(service.pair(expired).status, 403)
  const code = service.configure()
  assert.equal(service.pair(code).status, 200)
  assert.equal(service.pair(code).status, 403)
})

test('冷启动保留失败次数和设备撤销，略快的电脑时钟不能使已用部署码复活', () => {
  const service = instance()
  const code = service.configure(9000)
  for (let i = 0; i < 8; i++) assert.equal(service.pair('invalid').status, 403)
  assert.equal(service.pair(code).status, 429)
  service.advance(60000)
  const initial = service.pair(code).body
  assert.ok(initial.token)
  const issued = service.invite(initial).body.code
  const second = service.pair(issued).body
  const expired = service.invite(second).body.code
  assert.equal(service.revoke(initial, second.deviceId).status, 200)
  assert.equal(service.pair(expired).status, 403)
  service.advance(5000)
  const recovery = service.configure(25000)
  const recovered = service.pair(recovery).body
  assert.ok(recovered.token)
  const fresh = service.invite(recovered).body.code
  assert.equal(service.pair(fresh).status, 200)
  assert.equal(service.pair(recovery).status, 403)
})
