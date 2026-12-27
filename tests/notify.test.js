import test from 'node:test'
import assert from 'node:assert/strict'
import { notifications } from '../server/notify.mjs'
import { createProtocol, initialState } from '../server/protocol.mjs'

function scenario() {
  const service = createProtocol({ meta: initialState(), save: () => true, pull: () => [] })
  const { dispatch, wake } = notifications(service.request, { hold: 150, timeout: 45 })
  const pair = () => service.request({ route: 'pair', body: service.invite() }).body
  const a = pair(),
    b = pair()
  return {
    a,
    b,
    wake,
    call: (device, route, extra = {}, signal) =>
      dispatch({ ...device, route, since: 0, ...extra }, signal),
  }
}

test('探测回执不能来自发起方、旧信号或已撤销的设备', async () => {
  const { a, b, call, wake } = scenario()
  const first = call(a, 'probe')
  const code = (await call(b, 'watch')).body.echo
  assert.ok(code)
  const own = call(a, 'watch', { echo: code })
  assert.equal((await first).body.received, false)
  const second = call(a, 'probe')
  const otherCode = (await call(b, 'watch', { echo: code })).body.echo
  assert.notEqual(code, otherCode)
  assert.equal((await call(a, 'revoke', { body: { id: b.deviceId } })).status, 200)
  assert.equal((await second).body.received, false)
  assert.equal((await call(b, 'watch', { echo: otherCode })).status, 401)
  assert.deepEqual((await own).body, { check: true })
  wake()
})

test('后台取消、同一设备重复打开和长连接超时都会释放等待', async () => {
  const { a, b, call } = scenario()
  const ac = new AbortController()
  const first = call(a, 'watch')
  const next = call(a, 'watch', {}, ac.signal)
  assert.deepEqual((await first).body, { standby: true })
  ac.abort()
  assert.deepEqual((await next).body, { idle: true })
  assert.equal((await call(b, 'probe')).body.received, false)
  assert.deepEqual((await call(a, 'watch')).body, { idle: true })
})

test('失败写入不唤醒接收端，成功后只提示重新检查', async () => {
  const { a, b, call } = scenario()
  const pending = call(a, 'watch')
  const changes = [['active', '"demo"']]
  assert.equal((await call(b, 'push', { body: { cursor: 4, changes } })).status, 409)
  const still = call(a, 'watch')
  assert.deepEqual((await pending).body, { standby: true })
  assert.equal((await call(b, 'push', { body: { cursor: 0, changes } })).status, 200)
  assert.deepEqual((await still).body, { check: true })
  assert.deepEqual((await call(a, 'watch')).body, { check: true })
})

test('测速时提交答案，另一台设备可以先同步新版本再确认测速信号', async () => {
  const { a, b, call, wake } = scenario()
  const probe = call(a, 'probe')
  const echo = (await call(b, 'watch')).body.echo
  assert.ok(echo)
  const changes = [['active', '"updated"']]
  assert.equal((await call(a, 'push', { body: { cursor: 0, changes } })).status, 200)
  assert.deepEqual((await call(b, 'watch', { echo })).body, { check: true })
  assert.deepEqual((await call(b, 'watch', { since: 1 })).body, { echo })
  const next = call(b, 'watch', { since: 1, echo })
  assert.equal((await probe).body.received, true)
  wake()
  assert.deepEqual((await next).body, { check: true })
})
