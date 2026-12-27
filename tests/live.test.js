import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { initialLibrary } from '../src/banks.js'
import { recordsOf } from '../src/sync/records.js'
import { failure, syncClient } from '../src/sync/client.js'

async function fixture(t, { interval = 999999, supported = true } = {}) {
  const library = initialLibrary()
  const links = []
  const calls = []
  const checkpoints = []
  const device = { supported }
  let resolvePull
  const client = syncClient({
    live: true,
    interval,
    local: () => library,
    save: async (_data, checkpoint) => {
      checkpoints.push(checkpoint)
      return true
    },
    notify: (state) => {
      device.state = state
    },
    send: async (route, link, _body, options) => {
      calls.push(route)
      if (device.revoked) throw failure('auth')
      if (route.startsWith('pull?')) {
        resolvePull?.()
        return { cursor: link.cursor, changes: [], watch: device.supported }
      }
      if (route.startsWith('watch?'))
        return new Promise((resolve, reject) => {
          links.push({ ...options, resolve, reject })
        })
      throw Error('unexpected call ' + route)
    },
  })
  t.after(() => client.stop())
  await client.start({ pair: { deviceId: 'a', cursor: 3 }, base: recordsOf(library) })
  return {
    client,
    device,
    calls,
    links,
    checkpoints,
    nextPull: () =>
      new Promise((resolve) => {
        resolvePull = resolve
      }),
  }
}

test('前台只保留一个通知请求，后台、编辑和停止后丢弃迟到的响应', async (t) => {
  const { client, links, calls, checkpoints } = await fixture(t)
  assert.deepEqual(calls, ['pull?since=3&live=1', 'watch?since=3'])
  await client.visibility(true)
  assert.equal(links[0].signal.aborted, true)
  await client.visibility(false)
  assert.equal(links.length, 2)
  links[0].resolve({ check: true })
  await flush()
  assert.equal(links.length, 2)
  assert.equal(links[1].signal.aborted, false)
  client.changed()
  assert.equal(links[1].signal.aborted, true)
  links[1].resolve({ echo: 'discard' })
  await flush()
  assert.equal(links.length, 2)
  await client.run()
  client.stop()
  assert.equal(links[2].signal.aborted, true)
  links[2].resolve({ idle: true })
  await flush()
  assert.equal(links.length, 3)
  assert.equal(checkpoints.length, 0)
})

test('临时信号只回传一次，数据变化时重新拉取，授权失效后移除配对', async (t) => {
  const { client, device, links, calls, checkpoints } = await fixture(t)
  links[0].resolve({ echo: 'nonce' })
  await flush()
  assert.equal(links[1].echo, 'nonce')
  links[1].resolve({ idle: true })
  await flush()
  assert.equal(links[2].echo, undefined)
  assert.equal(calls.filter((v) => v.startsWith('pull?')).length, 1)
  assert.equal(checkpoints.length, 0)
  links[2].resolve({ check: true })
  await flush()
  assert.equal(links.length, 4)
  assert.equal(calls.filter((v) => v.startsWith('pull?')).length, 2)
  device.revoked = true
  links[3].reject(failure('auth'))
  await flush()
  assert.deepEqual(checkpoints, [{ pair: null, reset: true }])
  assert.equal(device.state.connected, false)
  await client.run()
  assert.equal(links.length, 4)
})

test('通知链路不通或旧版服务未启用通知时，仍能按间隔拉取', { timeout: 3000 }, async (t) => {
  const { device, links, calls, nextPull } = await fixture(t, { interval: 30 })
  const again = nextPull()
  device.supported = false
  links[0].reject(failure('offline'))
  await again
  await flush()
  assert.equal(device.state.phase, 'synced')
  await nextPull()
  assert.equal(links.length, 1)
  assert.equal(calls.filter((v) => v.startsWith('pull?')).length, 3)
})
