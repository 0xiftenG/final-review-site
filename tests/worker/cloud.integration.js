import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localWorker } from './local.mjs'
import { recordsOf } from '../../src/sync/records.js'
import { createBank, initialLibrary, replaceBank } from '../../src/banks.js'

test(
  'Workers SQLite 冷启动、一次性邀请、并发写入、批量增量和授权撤销',
  { timeout: 110000 },
  async (t) => {
    const runner = localWorker()
    t.after(() => runner.dispose())
    let origin = await runner.start()
    const headers = { 'X-Review-Client': 'v1', 'Content-Type': 'application/json' }
    async function call(route, link, body, extra = {}) {
      const response = await fetch(origin + '/api/v1/' + route, {
        headers: {
          ...headers,
          Origin: origin,
          ...(link ? { Authorization: 'Bearer ' + link.token, 'X-Review-Server': link.serverId } : {}),
          ...extra,
        },
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
      })
      assert.ok(
        response.headers.get('content-type')?.includes('application/json'),
        String(response.status) + ' ' + route,
      )
      assert.equal(response.headers.get('cache-control'), 'no-store')
      return { status: response.status, ...(await response.json()) }
    }
    const pair = (code) => call('pair', null, { code, label: '测试' })
    assert.equal((await call('devices')).status, 401)
    assert.equal((await call('watch?since=0')).status, 401)
    assert.equal((await call('probe', null, {})).status, 401)
    assert.equal(
      (await call('pair', null, { code: runner.code }, { Origin: 'https://example.test' })).status,
      403,
    )
    const pc = await pair(runner.code)
    assert.equal(pc.status, 200, pc.error)
    assert.equal((await pair(runner.code)).status, 403)
    const invitation = await call('invite', pc, {})
    assert.equal(invitation.status, 200)
    const lib = replaceBank(
      initialLibrary(),
      createBank(
        '测试题库',
        [],
        Array.from({ length: 5000 }, (_, i) => ({ type: '判断题', stem: '命题 ' + i, answer: '对' })),
      ),
    )
    const changes = [...recordsOf(lib)]
    const ack = await call('push', pc, { cursor: 0, changes })
    assert.equal(ack.status, 200, ack.error)
    assert.equal(ack.cursor, 1)
    await runner.stop()
    origin = await runner.start()
    assert.equal((await pair(runner.code)).status, 403)
    const phone = await pair(invitation.code)
    assert.equal(phone.status, 200, phone.error)
    const devices = await call('devices', pc)
    assert.equal(devices.devices.length, 2)
    assert.equal(devices.usage.limit, 8 * 1024 * 1024)
    assert.equal(devices.usage.bytes, Buffer.byteLength(JSON.stringify(changes)) - 1)
    assert.deepEqual(devices.links, [origin + '/'])
    const remote = await call('pull?since=0', phone)
    assert.equal(remote.cursor, 1)
    assert.deepEqual(remote.usage, devices.usage)
    assert.equal(remote.usage.recordLimit, 1024 * 1024)
    assert.deepEqual(new Map(remote.changes), new Map(changes))
    assert.equal((await call('pull?since=1&live=1', pc)).watch, true)
    const listening = call('watch?since=1', pc)
    const test = call('probe', phone, {})
    const notice = await listening
    assert.ok(notice.echo)
    const resuming = call('watch?since=1', pc, null, { 'X-Review-Echo': notice.echo })
    assert.deepEqual(await test, { status: 200, devices: 2, received: true })
    assert.deepEqual((await call('pull?since=1', pc)).changes, [])
    const a = ['exam/' + lib.activeId, '"2027-01-25"']
    const b = ['exam/' + lib.activeId, '"2027-01-19"']
    const writes = await Promise.all([
      call('push', phone, { cursor: 1, changes: [a] }),
      call('push', pc, { cursor: 1, changes: [b] }),
    ])
    assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409])
    assert.deepEqual(await resuming, { status: 200, check: true })
    const pulls = await call('pull?since=1', pc)
    assert.deepEqual(pulls.changes, [writes[0].status === 200 ? a : b])
    assert.equal((await call('push', pc, { cursor: 2, changes: [[a[0], null]] })).cursor, 3)
    assert.deepEqual((await call('pull?since=2', phone)).changes, [[a[0], null]])
    const tooBig = [a, ['question/a/1', JSON.stringify('a'.repeat(1024 * 1024))]]
    assert.equal((await call('push', phone, { cursor: 3, changes: tooBig })).status, 413)
    const afterRejected = await call('pull?since=3', phone)
    assert.equal(afterRejected.cursor, 3)
    assert.deepEqual(afterRejected.changes, [])
    assert.deepEqual(afterRejected.usage, (await call('devices', pc)).usage)
    assert.equal((await call('revoke', pc, { id: phone.deviceId })).status, 200)
    assert.equal((await call('pull?since=3', phone)).status, 401)
  },
)
