import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { createService } from '../server/service.mjs'
import { syncClient, failure } from '../src/sync/client.js'
import { recordsOf } from '../src/sync/records.js'
import { database, openLibrary } from '../src/storage.js'
import { backupData, readBackup } from '../src/backup.js'
import { replaceBank, recordAttempt, catalogFor, createBank, deleteBank } from '../src/banks.js'
import { grade, patchRow, peek } from '../src/review.js'

function room(t) {
  const directory = mkdtempSync(join(tmpdir(), 'review-sync-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const server = createService({ directory })
  return server
}
async function browser(t, server) {
  const db = database(crypto.randomUUID())
  const device = { online: true, writable: true, active: true, pulls: 0 }
  let store
  async function send(route, link, body) {
    if (!device.online) throw failure('offline')
    const [name, params] = route.split('?')
    if (name === 'pull') device.pulls++
    const since = Number(new URLSearchParams(params).get('since'))
    const { status, body: response } = server.request({ route: name, ...link, body, since })
    if (status !== 200) throw failure(response.error)
    if (name === 'push' && device.dropNext) {
      device.dropNext = false
      throw failure('offline')
    }
    if (name === 'push' && device.beforeAck) {
      const apply = device.beforeAck
      device.beforeAck = null
      await apply()
    }
    return response
  }
  async function load() {
    if (store) {
      device.client.stop()
      store.close()
    }
    store = await openLibrary(db, { getItem: () => null })
    device.library = store.library
    device.client = syncClient({
      send,
      interval: 999999,
      local: () => device.library,
      ready: () => !device.pending,
      notify: (v) => (device.state = v),
      canApply: () => device.active,
      save: async (library, sync) => {
        if (!device.writable) return false
        device.library = library
        await store.save(library, [], sync)
        return true
      },
    })
    await device.client.start(await store.readSync())
  }
  t.after(async () => {
    device.client?.stop()
    store?.close()
    await db.delete()
  })
  await load()
  device.reload = load
  device.connect = async () => {
    await device.client.connect(server.invite().code, 'device')
    assert.equal(device.state.phase, 'synced')
  }
  device.save = async (library) => {
    device.library = library
    await store.save(library)
    device.client.changed()
  }
  device.submit = (id, option, when = Date.now()) => {
    const bank = device.library.banks[0]
    const row = grade(catalogFor(bank).take(id), { ...peek(bank.progress, id), a: [option] }, when)
    const next = recordAttempt(bank, patchRow(bank.progress, id, row), {
      target: id,
      answer: row.a,
      correct: row.last,
      at: when,
    })
    return device.save(replaceBank(device.library, next))
  }
  device.sync = () => device.client.run()
  device.backup = () => store.recovery()
  device.saved = () => store.readSync()
  return device
}

test('首次配对合并两端旧进度，离线提交、并发更新及刷新后准确收敛', async (t) => {
  const server = room(t)
  const a = await browser(t, server),
    b = await browser(t, server)
  await a.submit(1, 'A', 1000)
  await b.submit(2, 'B', 1500)
  await a.connect()
  await b.connect()
  await a.sync()
  assert.equal(a.library.banks[0].attempts.length, 2)
  assert.deepEqual(recordsOf(a.library), recordsOf(b.library))
  a.online = b.online = false
  await a.submit(1, 'B', 2000)
  await b.submit(1, 'A', 3000)
  await Promise.all([a.sync(), b.sync()])
  assert.equal(a.state.phase, 'offline')
  await a.reload()
  a.online = b.online = true
  await Promise.all([a.sync(), b.sync()])
  await a.sync()
  await b.sync()
  assert.deepEqual(recordsOf(a.library), recordsOf(b.library))
  assert.equal(a.library.banks[0].progress.rows[1].hits, 2)
  assert.equal(a.library.banks[0].progress.rows[1].runs, 3)
  assert.equal(b.library.banks[0].attempts.length, 4)
  await b.reload()
  assert.deepEqual(recordsOf(a.library), recordsOf(b.library))
  const stored = await b.saved()
  assert.deepEqual(stored.base, recordsOf(b.library))
  assert.ok(!JSON.stringify(backupData(b.library)).includes(stored.pair.token))
})

test('响应丢失、写入期间又作答和刷新均不会重复计数', async (t) => {
  const s = room(t),
    a = await browser(t, s),
    b = await browser(t, s)
  await a.connect()
  await b.connect()
  await a.submit(1, 'A')
  a.dropNext = true
  await a.sync()
  assert.equal(a.state.phase, 'offline')
  await a.reload()
  assert.equal(a.library.banks[0].attempts.length, 1)
  await a.submit(2, 'B')
  a.beforeAck = () => a.submit(3, 'A')
  await a.sync()
  assert.equal(a.state.phase, 'pending')
  await a.sync()
  await b.sync()
  assert.equal(b.library.banks[0].attempts.length, 3)
  assert.deepEqual(recordsOf(a.library), recordsOf(b.library))
})

test('远端删除在编辑时暂缓，本机合并前副本可以恢复，取消配对后停止同步', async (t) => {
  const s = room(t),
    a = await browser(t, s),
    b = await browser(t, s)
  const bank = createBank('示例')
  await a.save(replaceBank(a.library, bank))
  await a.connect()
  await b.connect()
  b.active = false
  await a.save(deleteBank(a.library, bank.id))
  await a.sync()
  await b.sync()
  assert.equal(b.state.phase, 'waiting')
  assert.equal(b.library.banks.length, 2)
  const waiting = b.pulls
  await b.sync()
  assert.equal(b.pulls, waiting)
  await a.submit(1, 'B')
  await a.sync()
  b.active = true
  await b.sync()
  assert.equal(b.library.banks.length, 1)
  assert.equal(b.library.banks[0].attempts.length, 1)
  assert.equal(readBackup(await b.backup()).banks[1].name, '示例')
  await a.client.revoke(b.state.deviceId)
  await a.submit(1, 'A')
  await a.sync()
  await b.sync()
  assert.equal(b.state.connected, false)
  assert.equal(b.library.banks[0].attempts.length, 1)
  assert.equal((await b.saved()).pair, null)
})

test('本机数据库若写入失败，停止发送并且不推进本机游标', async (t) => {
  const s = room(t),
    a = await browser(t, s),
    b = await browser(t, s)
  await a.connect()
  await b.connect()
  const old = (await b.saved()).pair.cursor
  await a.submit(1, 'A')
  await a.sync()
  b.writable = false
  await b.sync()
  assert.equal(b.state.phase, 'error')
  assert.equal((await b.saved()).pair.cursor, old)
  assert.equal(b.library.banks[0].attempts.length, 0)
  b.writable = true
  await b.reload()
  assert.equal(b.library.banks[0].attempts.length, 1)
})

test('本机仍有未完成的写入时延后传输，写入就绪后继续', async (t) => {
  const server = room(t),
    a = await browser(t, server),
    b = await browser(t, server)
  await a.connect()
  await b.connect()
  const old = (await a.saved()).pair.cursor
  a.pending = true
  await a.submit(1, 'A')
  await a.sync()
  assert.equal(a.state.phase, 'pending')
  assert.equal((await a.saved()).pair.cursor, old)
  await b.sync()
  assert.equal(b.library.banks[0].attempts.length, 0)
  a.pending = false
  await a.sync()
  await b.sync()
  assert.equal(b.library.banks[0].attempts.length, 1)
})

test('按 UTF-8 字节预检云端单条和总容量，超限时只在本机保存，整理后继续同步', async (t) => {
  const service = room(t)
  const usage = { bytes: 0, limit: 8000, recordLimit: 4000 }
  let pushes = 0
  const phone = await browser(t, {
    ...service,
    request(input) {
      const res = service.request(input)
      if (input.route === 'pull') res.body.usage = usage
      if (input.route === 'push') pushes++
      return res
    },
  })
  await phone.connect()
  const baseline = pushes
  const questions = (count, length) =>
    Array.from({ length: count }, (_, i) => ({
      type: '判断题',
      stem: i + '题'.repeat(length),
      answer: '对',
    }))
  for (const items of [questions(1, 1500), questions(3, 1000)]) {
    const bank = createBank('自建题库', [], items)
    await phone.save(replaceBank(phone.library, bank))
    await phone.sync()
    assert.equal(phone.state.phase, 'error')
    assert.match(phone.state.message, /8 MiB/)
    await phone.reload()
    assert.equal(phone.library.banks.at(-1).questions.length, items.length)
    assert.equal(pushes, baseline)
    await phone.save(deleteBank(phone.library, bank.id))
    await phone.sync()
    assert.equal(phone.state.phase, 'synced')
  }
  // A small incremental change might not fit beside the existing data.
  usage.bytes = usage.limit - 1
  await phone.submit(3, 'A')
  await phone.sync()
  assert.equal(phone.state.phase, 'error')
  assert.equal(pushes, baseline)
  usage.bytes = 500
  await phone.submit(4, 'A')
  await phone.sync()
  assert.equal(phone.state.phase, 'synced')
  assert.equal(pushes, baseline + 1)
  const other = await browser(t, service)
  await other.connect()
  assert.equal(other.library.banks[0].attempts.length, 2)
})

test('服务拒绝容量不足的写入后不反复上传，仍能检测其他设备释放空间或解除配对', async (t) => {
  const service = room(t)
  let refuse = false,
    rejects = 0
  const phone = await browser(t, {
    ...service,
    request(input) {
      if (refuse && input.route === 'push') {
        rejects++
        return { status: 413, body: { error: 'cloud_size' } }
      }
      return service.request(input)
    },
  })
  const pc = await browser(t, service)
  await pc.connect()
  const bank = createBank('临时题库')
  await pc.save(replaceBank(pc.library, bank))
  await pc.sync()
  await phone.connect()
  refuse = true
  await phone.submit(1, 'A')
  await phone.sync()
  await phone.sync()
  assert.equal(rejects, 1)
  assert.equal(phone.state.phase, 'error')
  refuse = false
  await pc.save(deleteBank(pc.library, bank.id))
  await pc.sync()
  await phone.sync()
  assert.equal(phone.state.phase, 'synced')
  await pc.sync()
  assert.equal(pc.library.banks[0].attempts.length, 1)
  refuse = true
  await phone.submit(2, 'B')
  await phone.sync()
  await pc.client.revoke(phone.state.deviceId)
  await phone.sync()
  assert.equal(phone.state.connected, false)
  assert.equal(phone.library.banks[0].attempts.length, 2)
  assert.equal(rejects, 2)
})
