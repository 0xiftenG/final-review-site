import test from 'node:test'
import assert from 'node:assert/strict'
import {
  all,
  fresh,
  grade,
  makeSession,
  enter,
  judge,
  patchRow,
  peek,
  take,
  unpack,
  storeKey,
} from '../src/review.js'
import { drills, drillKeys, drillPassed } from '../src/drills.js'
import { lessons, exercise, checkStep } from '../src/lessons.js'

test('295 道原题的答案和可接受写法均可判分，空答不通过', () => {
  assert.equal(all.length, 295)
  for (const id of all) {
    const q = take(id)
    assert.equal(q.id, id)
    assert.equal(judge(q, { a: [] }).ok, false)
    if (q.blanks) {
      assert.equal(q.accepted.length, q.blanks)
      assert.ok(judge(q, { a: q.answer }).ok)
      q.accepted.forEach((options, i) => {
        for (const option of options) {
          const a = [...q.answer]
          a[i] = '  ' + option + '  '
          assert.ok(judge(q, { a }).ok)
        }
      })
    } else {
      for (const option of Object.keys(q.options)) {
        assert.equal(judge(q, { a: [option] }).ok, [q.answer, ...(q.also || [])].includes(option))
      }
    }
  }
})

test('旧版备份保留题单、收藏、教学草稿和变式作答，拒绝损坏记录', () => {
  assert.equal(storeKey, 'net-review-7e751705-295-v1-official-v1')
  const backup = {
    key: 'net-review-7e751705-295-v1',
    rows: {
      1: {
        a: ['A'],
        mode: 'graded',
        runs: 1,
        hits: 1,
        last: true,
        star: true,
        stage: 1,
        when: 1,
        due: 86400001,
      },
    },
    session: { ids: [4, 1], at: 1, scope: 'all', topic: '', type: '', term: '4,1' },
    lessons: { active: 0, entries: { 0: { seed: 42, phase: 1, version: 0, draft: '255.' } } },
    drills: { '4-0': { a: ['2001:db8::2a'], checked: true } },
  }
  const db = unpack(backup)
  assert.equal(db.rows[1].star, true)
  assert.equal(db.rows[1].last, true)
  assert.deepEqual(db.session.ids, [4, 1])
  assert.equal(db.lessons.entries[0].draft, '255.')
  assert.ok(drillPassed(db, '4-0'))
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(db))), db)
  assert.throws(() => unpack({ ...backup, key: 'other' }))
  assert.throws(() => unpack({ ...backup, rows: { 1: { ...backup.rows[1], hits: 2 } } }))
})

test('错题在 10 分钟后复习，重做时只清除当前答案，答对后开始间隔复习', () => {
  const db = fresh()
  const wrong = grade(take(1), { ...peek(db, 1), a: ['B'] }, 1000)
  assert.equal(wrong.due, 601000)
  const attempted = patchRow(db, 1, wrong)
  const next = enter(attempted, makeSession(attempted, { scope: 'wrong' }))
  assert.deepEqual(next.session.ids, [1])
  assert.equal(next.rows[1].mode, 'input')
  assert.deepEqual(next.rows[1].a, [])
  assert.equal(attempted.rows[1].mode, 'graded')
  let r = { ...next.rows[1], a: ['A'] }
  for (const days of [1, 3, 7, 14, 30, 30]) {
    r = grade(take(1), r)
    assert.equal(r.due - r.when, days * 86400000)
    assert.equal(r.hits, r.runs - 1)
  }
})

test('保留自选顺序，随机练习遵循题型且不重复', () => {
  const db = fresh()
  assert.deepEqual(makeSession(db, { term: '4，1、4' }).ids, [4, 1])
  assert.deepEqual(makeSession(db, { term: '#295' }).ids, [295])
  const ids = makeSession(db, { type: '单选题' }, true).ids
  assert.equal(ids.length, 20)
  assert.equal(new Set(ids).size, 20)
  assert.ok(ids.every((id) => take(id).type === '单选题'))
})

test('80 道变式练习的答案可以保存和恢复', () => {
  const db = { ...fresh(), drills: {} }
  assert.equal(drillKeys.length, 80)
  for (const key of drillKeys) {
    const [n, k] = key.split('-')
    db.drills[key] = { a: drills[n].items[k][1].map((field) => field[1]), checked: true }
  }
  const restored = unpack(db)
  for (const key of drillKeys) assert.ok(drillPassed(restored, key), key)
})

test('八节教学按种子复现，逐步核对正确答案', () => {
  assert.equal(lessons.length, 8)
  for (let i = 0; i < lessons.length; i++) {
    for (const version of [0, 1, 2, 3]) {
      const options = { seed: 12345, version }
      const practice = exercise(i, options)
      assert.deepEqual(exercise(i, options), practice)
      practice.steps.forEach((step, phase) => {
        assert.equal(checkStep(practice, phase, step.answer).type, 'correct')
        assert.equal(checkStep(practice, phase, 'wrong').type, 'incorrect')
      })
    }
  }
})
