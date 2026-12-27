import test from 'node:test'
import assert from 'node:assert/strict'
import { readBackup, backupData } from '../src/backup.js'
import {
  catalogFor,
  initialLibrary,
  createBank,
  replaceBank,
  recordAttempt,
  appendQuestions,
  editQuestion,
  deleteBank,
  deleteQuestion,
} from '../src/banks.js'
import { fresh, key, grade, patchRow, peek } from '../src/review.js'
import { difference, libraryFrom, recordsOf, reconcile } from '../src/sync/records.js'

const sample = (stem) => ({ type: '判断题', stem, answer: '对' })
const custom = () => replaceBank(initialLibrary(), createBank('新题库', [], [sample('题目一')]))
function answer(bank, n, value, at) {
  const q = catalogFor(bank).take(n)
  const row = grade(q, { ...peek(bank.progress, n), a: [value] }, at)
  return recordAttempt(bank, patchRow(bank.progress, n, row), {
    target: n,
    answer: row.a,
    correct: row.last,
    at,
  })
}
function merge(base, first, second) {
  const original = recordsOf(base)
  const remote = recordsOf(first)
  const delta = difference(original, remote)
  const merged = reconcile(original, second, delta)
  assert.deepEqual(merged.remote, remote)
  const toSend = difference(remote, recordsOf(merged.library))
  const again = reconcile(remote, first, toSend)
  assert.deepEqual(difference(recordsOf(merged.library), recordsOf(again.library)), [])
  return merged
}

test('只传变化的答题记录，内置题目、拓扑图和未修改的 5000 题不进入增量', () => {
  const init = initialLibrary()
  const library = replaceBank(
    init,
    createBank(
      '大科目',
      [],
      Array.from({ length: 5000 }, (_, i) => sample('题目' + i)),
    ),
  )
  const before = recordsOf(library)
  const updated = replaceBank(library, answer(library.banks[1], 5000, 'A', 1))
  const delta = difference(before, recordsOf(updated))
  assert.equal(delta.length, 2)
  assert.ok(delta.every(([k]) => /^(row|attempt)\//.test(k)))
  assert.ok(JSON.stringify(delta).length < 1200)
  assert.doesNotMatch(JSON.stringify([...recordsOf(init)]), /data:image|题干|options|token/)
  assert.deepEqual(difference(before, recordsOf(libraryFrom(before))), [])
})

test('两端离线提交同一题，合并后不丢失、不重复，正确率与下次复习时间一致', () => {
  const state = initialLibrary()
  const first = replaceBank(state, answer(state.banks[0], 1, 'B', 1000))
  const second = replaceBank(state, answer(state.banks[0], 1, 'A', 3000))
  const { library } = merge(state, first, second)
  const row = library.banks[0].progress.rows[1]
  assert.deepEqual(
    library.banks[0].attempts.map((a) => a.correct),
    [false, true],
  )
  assert.equal(row.runs, 2)
  assert.equal(row.hits, 1)
  assert.equal(row.due, 3000 + 86400000)
  assert.deepEqual(row.a, ['A'])
  const repeated = merge(state, first, library)
  assert.equal(repeated.library.banks[0].progress.rows[1].runs, 2)
  assert.deepEqual(recordsOf(repeated.library), recordsOf(library))
})

test('旧版汇总保持一份，两个新事件分别计数，收藏与作答互不覆盖', () => {
  const history = patchRow(fresh(), 1, {
    runs: 5,
    hits: 4,
    a: ['B'],
    mode: 'graded',
    when: 2000,
    last: false,
    due: 602000,
  })
  const state = initialLibrary(history)
  const first = answer(state.banks[0], 1, 'A', 5000)
  const second = answer(state.banks[0], 1, 'A', 8000)
  second.progress = patchRow(second.progress, 1, { star: true })
  const { library } = merge(state, replaceBank(state, first), replaceBank(state, second))
  const row = library.banks[0].progress.rows[1]
  assert.deepEqual([row.runs, row.hits, row.star, row.stage], [7, 6, true, 2])
  assert.equal(library.banks[0].attempts.length, 2)
  const fromBackup = readBackup(backupData(library))
  assert.deepEqual(recordsOf(fromBackup), recordsOf(library))
})

test('两个设备离线新增相同题号，答题、收藏、当前题都跟随永久标识', () => {
  const state = custom()
  const a = answer(appendQuestions(state.banks[1], [sample('新题甲')]), 2, 'A', 1200)
  const b = answer(appendQuestions(state.banks[1], [sample('新题乙')]), 2, 'B', 2500)
  b.progress = patchRow(b.progress, 2, { star: true })
  b.progress.session.at = 1
  const { library } = merge(state, replaceBank(state, a), replaceBank(state, b))
  const bank = library.banks[1]
  assert.deepEqual(
    bank.questions.map((q) => q.stem),
    ['题目一', '新题甲', '新题乙'],
  )
  assert.deepEqual(bank.progress.session.ids, [1, 2, 3])
  assert.equal(bank.progress.session.at, 2)
  assert.equal(bank.nextId, 4)
  assert.deepEqual(
    bank.attempts.map((a) => a.questionId),
    [2, 3],
  )
  assert.equal(bank.progress.rows[2].last, true)
  assert.equal(bank.progress.rows[3].last, false)
  assert.ok(bank.progress.rows[3].star)
})

test('改题后保留旧版本作答，删除操作不被离线旧快照复活', () => {
  const state = custom()
  const changed = replaceBank(
    state,
    editQuestion(state.banks[1], 1, { ...sample('题目一'), answer: '错' }),
  )
  const offline = replaceBank(state, answer(state.banks[1], 1, 'A', 2300))
  const { library } = merge(state, changed, offline)
  assert.equal(library.banks[1].questions[0].revision, 2)
  assert.equal(library.banks[1].attempts[0].revision, 1)
  assert.equal(library.banks[1].progress.rows[1]?.runs || 0, 0)
  const erased = replaceBank(state, deleteQuestion(state.banks[1], 1))
  const removed = merge(state, erased, offline)
  assert.equal(removed.protect, true)
  assert.equal(removed.library.banks[1].questions.length, 0)
  assert.equal(removed.library.banks[1].attempts.length, 0)
  const clear = merge(state, deleteBank(state, state.activeId), offline)
  assert.equal(clear.library.activeId, key)
  assert.equal(clear.library.banks.length, 1)
})

test('首次连接保留双方题库，独立同名题库不会互相覆盖，无需传内置内容', () => {
  const a = custom(),
    b = custom()
  const merged = reconcile(new Map(), b, [...recordsOf(a)], true)
  assert.equal(merged.library.banks.length, 3)
  assert.equal(merged.library.activeId, a.activeId)
  assert.equal(new Set(merged.library.banks.map((bank) => bank.name)).size, 3)
  assert.ok(merged.library.banks.some((bank) => bank.id === b.activeId))
})

test('未完成的填空、变式、课程和考试日期可在另一台设备续练', () => {
  const progress = patchRow(fresh(), 290, { a: ['', '草稿'], star: true })
  progress.session.at = 289
  progress.exam = '2027-03-01'
  progress.drills = { '4-0': { a: ['2001:db8::2a'], checked: true } }
  progress.lessons = {
    active: 0,
    entries: { 0: { seed: 25, phase: 1, version: 0, draft: '255.', completed: false, checked: false } },
  }
  const library = initialLibrary(progress)
  assert.deepEqual(recordsOf(libraryFrom(recordsOf(library))), recordsOf(library))
})
test('两端离线追加同一份试题，合并题目、作答和收藏，保留当前位置', () => {
  const state = custom()
  const a = answer(appendQuestions(state.banks[1], [sample('同一题')]), 2, 'B', 1000)
  const b = answer(appendQuestions(state.banks[1], [sample('同一题')]), 2, 'A', 2000)
  b.progress = patchRow(b.progress, 2, { star: true })
  b.progress.session.at = 1
  const { library } = merge(state, replaceBank(state, a), replaceBank(state, b))
  const bank = library.banks[1]
  assert.equal(bank.questions.length, 2)
  assert.equal(bank.questions[1].uid, a.questions[1].uid)
  assert.ok(bank.attempts.every((row) => row.questionUid === a.questions[1].uid))
  assert.equal(bank.progress.rows[2].runs, 2)
  assert.equal(bank.progress.rows[2].hits, 1)
  assert.equal(bank.progress.rows[2].star, true)
  assert.equal(bank.progress.session.at, 1)
  const c = appendQuestions(state.banks[1], [{ ...sample('同一题'), answer: '错' }])
  assert.throws(() => merge(state, replaceBank(state, a), replaceBank(state, c)), /两个版本/)
})

test('接收单次作答时复用未改动的题目、目录和答题记录', () => {
  const start = custom()
  const bank = answer(appendQuestions(start.banks[1], [sample('第二题')]), 1, 'A', 1000)
  const state = replaceBank(start, bank)
  const { library } = merge(state, replaceBank(state, answer(bank, 2, 'B', 2000)), state)
  const next = library.banks[1]
  assert.equal(next.questions, bank.questions)
  assert.equal(catalogFor(next), catalogFor(bank))
  assert.equal(next.progress.rows[1], bank.progress.rows[1])
  assert.equal(next.progress.session, bank.progress.session)
  assert.equal(next.attempts.length, 2)
})
