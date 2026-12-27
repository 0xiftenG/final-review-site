import Dexie from 'dexie'
import { initialLibrary } from './banks.js'
import { backupData, readBackup } from './backup.js'
import { key, storeKey, unpack } from './review.js'

const fallbackKey = 'final-review-library-fallback-v2'
const stateKey = 'library'

export function database(name = 'FinalReview') {
  const db = new Dexie(name)
  db.version(1).stores({
    settings: 'id',
    banks: 'id',
    questions: '[bankId+id],bankId',
    progress: 'key',
    rows: '[bankId+id],bankId',
    attempts: 'id,bankId,[bankId+at]',
  })
  return db
}

function fromBrowser(storage) {
  if (!storage) return { library: initialLibrary() }
  try {
    const cached = storage.getItem(fallbackKey)
    if (cached) return { library: readBackup(JSON.parse(cached)), notice: '已从本机备用存储恢复题库。' }
    const previous = storage.getItem(storeKey) ?? storage.getItem(key)
    if (previous)
      return {
        library: initialLibrary(unpack(JSON.parse(previous))),
        notice: '旧进度已迁移到计算机网络基础，原始记录仍保留。',
      }
    return { library: initialLibrary() }
  } catch {
    return {
      library: initialLibrary(),
      notice: '旧记录不可读，已保留原数据。请从「我的」导入有效备份。',
      invalid: true,
    }
  }
}

async function load(db) {
  const settings = await db.settings.get(stateKey)
  if (!settings) return null
  const [meta, questions, progress, rows, attempts] = await Promise.all(
    [db.banks, db.questions, db.progress, db.rows, db.attempts].map((table) => table.toArray()),
  )
  const byBank = new Map(meta.map((b) => [b.id, { ...b, questions: [], attempts: [] }]))
  for (const state of progress) byBank.get(state.key).progress = { ...state, rows: {} }
  for (const { bankId, id, value } of rows) byBank.get(bankId).progress.rows[id] = value
  for (const { bankId, ...q } of questions) byBank.get(bankId).questions.push(q)
  for (const a of attempts) byBank.get(a.bankId).attempts.push(a)
  const banks = settings.bankIds.map((id) => byBank.get(id))
  return {
    library: readBackup(backupData({ banks, activeId: settings.activeId })),
    revision: settings.revision,
  }
}

async function remove(db, bankId) {
  await Promise.all([
    db.banks.delete(bankId),
    db.progress.delete(bankId),
    ...[db.questions, db.rows, db.attempts].map((table) =>
      table.where('bankId').equals(bankId).delete(),
    ),
  ])
}

async function saveBank(db, prev, bank) {
  const { id: bankId, questions, attempts, progress, ...meta } = bank
  if (!prev || prev.name !== meta.name || prev.nextId !== meta.nextId)
    await db.banks.put({ id: bankId, ...meta })
  if (prev?.questions !== questions) {
    const previous = new Map(prev?.questions.map((q) => [q.id, q]))
    const changed = []
    for (const q of questions) {
      if (q !== previous.get(q.id)) changed.push({ ...q, bankId })
      previous.delete(q.id)
    }
    if (previous.size) await db.questions.bulkDelete([...previous.keys()].map((id) => [bankId, id]))
    if (changed.length) await db.questions.bulkPut(changed)
  }
  const last = prev?.progress
  const { rows, ...state } = progress
  if (
    !last ||
    last.session !== state.session ||
    last.exam !== state.exam ||
    last.lessons !== state.lessons ||
    last.drills !== state.drills
  )
    await db.progress.put(state)
  if (last?.rows !== rows) {
    const removed = Object.keys(last?.rows ?? {})
      .filter((id) => !rows[id])
      .map((id) => [bankId, Number(id)])
    const changed = Object.keys(rows)
      .filter((id) => rows[id] !== last?.rows[id])
      .map((id) => ({ id: Number(id), bankId, value: rows[id] }))
    if (removed.length) await db.rows.bulkDelete(removed)
    if (changed.length) await db.rows.bulkPut(changed)
  }
  if (prev?.attempts !== attempts) {
    const count = prev?.attempts.length ?? 0
    if (!count || (attempts.length > count && attempts[count - 1] === prev.attempts[count - 1])) {
      if (attempts.length) await db.attempts.bulkAdd(attempts.slice(count))
    } else {
      // Offline submissions can arrive in the middle of the timeline.
      const prior = new Map(prev.attempts.map((a) => [a.id, a]))
      const changed = []
      for (const item of attempts) {
        const old = prior.get(item.id)
        if (item !== old && JSON.stringify(item) !== JSON.stringify(old)) changed.push(item)
        prior.delete(item.id)
      }
      if (prior.size) await db.attempts.bulkDelete([...prior.keys()])
      if (changed.length) await db.attempts.bulkPut(changed)
    }
  }
}

const basePrefix = 'sync/'
async function readSync(db) {
  return db.transaction('r', db.settings, async () => {
    const link = await db.settings.get('pair')
    const rows = link ? await db.settings.where('id').startsWith(basePrefix).toArray() : []
    return {
      pair: link?.value ?? null,
      base: new Map(rows.map((row) => [row.id.slice(basePrefix.length), row.value])),
      hasRecovery: !!(await db.settings.where('id').equals('recovery').count()),
    }
  })
}

async function checkpoint(db, { pair, reset, changes = [], recovery }) {
  if (reset) await db.settings.where('id').startsWith(basePrefix).delete()
  if (pair) await db.settings.put({ id: 'pair', value: pair })
  else await db.settings.delete('pair')
  const removed = [],
    changed = []
  for (const [path, value] of changes) {
    const id = basePrefix + path
    if (value === null) removed.push(id)
    else changed.push({ id, value })
  }
  if (removed.length) await db.settings.bulkDelete(removed)
  if (changed.length) await db.settings.bulkPut(changed)
  if (recovery) await db.settings.put({ id: 'recovery', value: backupData(recovery) })
}

async function write(db, previous, library, revision, replaceIds = [], sync) {
  // A row, its attempt and the session position commit together, even on restore.
  await db.transaction('rw', db.tables, async () => {
    const current = await db.settings.get(stateKey)
    if ((current?.revision ?? 0) !== revision)
      throw Error('其他页面已修改进度。请先导出本页备份，再刷新。')
    const older = new Map(previous?.banks.map((b) => [b.id, b]))
    for (const bank of library.banks) {
      let prev = older.get(bank.id)
      if (replaceIds.includes(bank.id) && prev) {
        await remove(db, bank.id)
        prev = null
      }
      if (prev !== bank) await saveBank(db, prev, bank)
    }
    for (const id of older.keys()) if (!library.banks.some((b) => b.id === id)) await remove(db, id)
    if (sync) await checkpoint(db, sync)
    await db.settings.put({
      id: stateKey,
      activeId: library.activeId,
      bankIds: library.banks.map((b) => b.id),
      revision: revision + 1,
    })
  })
}

function fallback(storage) {
  const { library, invalid } = fromBrowser(storage)
  let available = !!storage && !invalid
  try {
    if (available && !storage.getItem(fallbackKey))
      storage.setItem(fallbackKey, JSON.stringify(backupData(library)))
  } catch {
    available = false
  }
  let saved = available ? storage.getItem(fallbackKey) : null
  return {
    library,
    mode: available ? 'localStorage' : 'memory',
    notice: available
      ? '浏览器未开放数据库，已使用容量较小的本机存储。请定期备份。'
      : '浏览器无法持久保存进度，请在关闭前导出备份。',
    save: async (next) => {
      if (!available) throw Error('仅保存在当前页面')
      if (storage.getItem(fallbackKey) !== saved)
        throw Error('其他页面已修改进度。请先导出本页备份，再刷新。')
      const data = JSON.stringify(backupData(next))
      storage.setItem(fallbackKey, data)
      saved = data
    },
  }
}

export async function openLibrary(db = database(), storage) {
  if (!storage)
    try {
      storage = globalThis.localStorage
    } catch {
      storage = null
    }
  try {
    await db.open()
  } catch {
    return fallback(storage)
  }
  let current
  try {
    current = await db.transaction('r', db.tables, () => load(db))
    if (!current) {
      const seed = fromBrowser(storage)
      await write(db, null, seed.library, 0)
      current = { ...seed, revision: 1 }
    }
  } catch (error) {
    // Two first opens can race. Only a complete snapshot is safe to use.
    current = await db.transaction('r', db.tables, () => load(db))
    if (!current) throw error
  }
  let { library, revision } = current
  let queue = Promise.resolve()
  return {
    library,
    mode: 'indexedDB',
    notice: current.notice,
    readSync: () => readSync(db),
    recovery: async () => (await db.settings.get('recovery'))?.value,
    save(next, replaceIds, sync) {
      queue = queue.then(async () => {
        await write(db, library, next, revision, replaceIds, sync)
        library = next
        revision++
      })
      return queue
    },
    close: () => db.close(),
  }
}
