import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { database, openLibrary } from '../src/storage.js'
import { grade, peek, patchRow, fresh, storeKey, key } from '../src/review.js'
import { createBank, deleteBank, deleteQuestion, recordAttempt, replaceBank } from '../src/banks.js'
import { backupData, readBackup, mergeBackup } from '../src/backup.js'

function local(initial = {}) {
  const entries = new Map(Object.entries(initial))
  return { getItem: (key) => entries.get(key) ?? null, setItem: (key, v) => entries.set(key, v) }
}
function fixture(t, storage = local()) {
  const name = crypto.randomUUID()
  const db = database(name)
  t.after(async () => {
    await db.delete()
  })
  return { db, open: () => openLibrary(db, storage) }
}
const example = { type: '判断题', stem: '命题', answer: '对' }
function graded(bank, answer, now) {
  const row = grade(bank.questions[0], { ...peek(bank.progress, 1), a: [answer] }, now)
  return recordAttempt(bank, patchRow(bank.progress, 1, row), {
    target: 1,
    answer: row.a,
    correct: row.last,
    at: now,
  })
}

test('首次打开迁移旧版进度且不伪造明细，刷新后以数据库为准', async (t) => {
  const previous = patchRow(fresh(), 1, { a: ['A'], star: true })
  previous.exam = '2027-06-06'
  const raw = JSON.stringify(previous)
  const storage = local({ [storeKey]: raw })
  const { db, open } = fixture(t, storage)
  let source = await open()
  assert.equal(source.mode, 'indexedDB')
  assert.match(source.notice, /迁移/)
  const bank = source.library.banks[0]
  assert.equal(bank.progress.exam, previous.exam)
  assert.equal(bank.progress.rows[1].star, true)
  assert.equal(await db.attempts.count(), 0)
  assert.equal(await db.questions.count(), 0)
  const next = replaceBank(source.library, {
    ...bank,
    progress: patchRow(bank.progress, 1, { star: false }),
  })
  await source.save(next)
  source.close()
  source = await open()
  assert.equal(source.library.banks[0].progress.rows[1].star, false)
  assert.equal(storage.getItem(storeKey), raw)
  assert.equal(source.notice, undefined)
})

test('快速连续写入后题目、收藏、草稿及逐次成绩均可恢复，删除时清理关联记录', async (t) => {
  const { db, open } = fixture(t)
  const store = await open()
  const course = createBank('新课', [], [example, { ...example, stem: '另一个命题' }])
  const first = graded(course, 'B', 1234)
  const second = graded(first, 'A', 5678)
  const draft = { ...second, progress: patchRow(second.progress, 2, { star: true, a: ['A'] }) }
  await Promise.all([course, first, second, draft].map((b) => store.save(replaceBank(store.library, b))))
  store.close()
  const fresh = await open()
  assert.equal(fresh.library.activeId, course.id)
  assert.deepEqual(fresh.library.banks[1], draft)
  assert.equal(await db.rows.count(), 2)
  assert.equal(await db.attempts.count(), 2)
  assert.equal(await db.questions.count(), 2)
  const after = replaceBank(fresh.library, deleteQuestion(draft, 1))
  await fresh.save(after)
  assert.equal(await db.attempts.count(), 0)
  assert.equal(await db.rows.count(), 1)
  assert.equal(await db.questions.count(), 1)
  assert.equal((await db.rows.get([course.id, 2])).value.star, true)
  await fresh.save(deleteBank(after, course.id))
  assert.equal(await db.rows.count(), 0)
  assert.equal(await db.questions.count(), 0)
  assert.equal(await db.progress.count(), 1)
  assert.equal((await db.settings.get('library')).activeId, key)
})

test('完整恢复按题库事务替换，导入旧版不清空其他题库', async (t) => {
  const { open, db } = fixture(t)
  const s = await open()
  const course = createBank('科目', [], [example])
  let state = replaceBank(s.library, graded(course, 'B', 10))
  await s.save(state)
  const file = backupData(state)
  state = replaceBank(state, graded(course, 'A', 20))
  await s.save(state)
  const backup = readBackup(file)
  state = mergeBackup(state, backup)
  await s.save(
    state,
    backup.banks.map((b) => b.id),
  )
  assert.deepEqual(await db.attempts.toArray(), file.banks[1].attempts)
  const legacy = readBackup({ ...fresh(), exam: '2027-01-05' })
  await s.save(mergeBackup(state, legacy), [key])
  s.close()
  const current = await open()
  assert.equal(current.library.banks.length, 2)
  assert.equal(current.library.banks[0].progress.exam, '2027-01-05')
  assert.deepEqual(current.library.banks[1], file.banks[1])
})

test('多标签页旧快照不能覆盖已保存的较新进度', async (t) => {
  const { db, open } = fixture(t)
  const a = await open(),
    b = await open()
  await a.save(replaceBank(a.library, createBank('先保存的科目')))
  await assert.rejects(b.save(replaceBank(b.library, createBank('另一个科目'))), /其他页面/)
  assert.equal(await db.banks.count(), 2)
  assert.equal((await open()).library.banks[1].name, '先保存的科目')
})

test('数据库写入中断会整体回滚，题目与练习记录不会分离', async (t) => {
  const { db, open } = fixture(t)
  const s = await open()
  const course = graded(createBank('科目', [], [example]), 'A', 10)
  const invalid = { ...course, attempts: [...course.attempts, ...course.attempts] }
  await assert.rejects(s.save(replaceBank(s.library, invalid)))
  assert.equal(await db.banks.count(), 1)
  assert.equal(await db.questions.count(), 0)
  assert.equal(await db.attempts.count(), 0)
  assert.equal(await db.rows.count(), 0)
})

test('损坏进度不覆盖原始记录，数据库禁用时使用备用存储并提示用户', async (t) => {
  const storage = local({ [key]: '{not JSON' })
  const { open } = fixture(t, storage)
  const broken = await open()
  assert.match(broken.notice, /不可读/)
  assert.equal(storage.getItem(key), '{not JSON')
  const disabled = {
    open: async () => {
      throw Error('unavailable')
    },
  }
  const memory = await openLibrary(disabled, storage)
  assert.equal(memory.mode, 'memory')
  const alt = local()
  const backup = await openLibrary(disabled, alt)
  assert.equal(backup.mode, 'localStorage')
  const library = replaceBank(
    backup.library,
    createBank('备用存储中的课', [...backup.library.banks], [example]),
  )
  await backup.save(library)
  const migrated = await fixture(t, alt).open()
  assert.equal(migrated.library.activeId, library.activeId)
  assert.equal(migrated.library.banks[1].name, '备用存储中的课')
})
test('备用存储也拒绝覆盖另一页面写入的记录', async () => {
  const storage = local()
  const disabled = {
    open: async () => {
      throw Error('unavailable')
    },
  }
  const first = await openLibrary(disabled, storage)
  const second = await openLibrary(disabled, storage)
  await first.save(replaceBank(first.library, createBank('先写入')))
  await assert.rejects(second.save(second.library), /其他页面/)
  const current = await openLibrary(disabled, storage)
  assert.equal(current.library.banks[1].name, '先写入')
})
