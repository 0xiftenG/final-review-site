import test from 'node:test'
import assert from 'node:assert/strict'
import { peek, enter, grade, judge, makeSession, patchRow, original } from '../src/review.js'
import {
  initialLibrary,
  catalogFor,
  createBank,
  bankName,
  replaceBank,
  appendQuestions,
  deleteBank,
  editQuestion,
  deleteQuestion,
  recordAttempt,
  cleanQuestion,
} from '../src/banks.js'
import { backupData, readBackup, mergeBackup, portableBank } from '../src/backup.js'

const questions = [
  {
    type: '单选题',
    stem: '1+1 等于几？',
    options: { A: '1', B: '2' },
    answer: 'b',
    level: '进阶',
    topic: '加法',
  },
  { type: '多选题', stem: '选出偶数。', options: { A: '1', B: '2', C: '3', D: '4' }, answer: 'Ｄ、b' },
  { type: '判断题', stem: '0 是正数。', answer: '错' },
  { type: '填空题', stem: '英文与数字', answer: 'New York|0' },
]
function answer(bank, id, a, when) {
  const q = catalogFor(bank).take(id)
  const row = grade(q, { ...peek(bank.progress, id), star: true, a }, when)
  return recordAttempt(bank, patchRow(bank.progress, id, row), {
    target: id,
    answer: a,
    correct: row.last,
    at: when,
  })
}

test('自建题型规范化，四类题目复用原有判分与复习逻辑', () => {
  const bank = createBank(' 数学 ', [], questions)
  const catalog = catalogFor(bank)
  assert.equal(bank.name, '数学')
  assert.equal(catalog.builtIn, false)
  assert.equal(catalog.level(4), '基础')
  assert.equal(catalog.take(1).answer, 'B')
  assert.equal(original.take(1).answer, 'A')
  assert.equal(catalog.take(2).answer, 'BD')
  assert.equal(catalog.take(3).answer, 'B')
  assert.deepEqual(catalog.take(4).answer, ['New York', '0'])
  for (const [id, a] of [
    [1, ['B']],
    [2, ['DB']],
    [3, ['B']],
    [4, [' New   York ', '0']],
  ]) {
    assert.ok(judge(catalog.take(id), { a }).ok)
    assert.equal(judge(catalog.take(id), { a: [] }).ok, false)
  }
  assert.equal(judge(catalog.take(2), { a: ['B'] }).ok, false)
  assert.equal(judge(catalog.take(4), { a: ['new york', '0'] }).ok, false)
  const session = (query) => makeSession(bank.progress, query, false, catalog).ids
  assert.deepEqual(session({ level: '进阶' }), [1])
  assert.deepEqual(session({ type: '多选题' }), [2])
  assert.deepEqual(session({ topic: '加法' }), [1])
  assert.deepEqual(session({ term: '4，2、1' }), [4, 2, 1])
  assert.deepEqual(session({ scope: 'flags' }), [])
  assert.deepEqual(session({ term: '英文' }), [4])
  assert.deepEqual(new Set(makeSession(bank.progress, {}, true, catalog).ids), new Set([1, 2, 3, 4]))
})

test('禁止空名、同名、非法选择和重复题目，内置题库只读', () => {
  const { banks } = initialLibrary()
  const bank = createBank('English', [], questions)
  assert.throws(() => bankName('  '))
  assert.throws(() => bankName('a'.repeat(41)))
  assert.throws(() => bankName(' english ', [bank]))
  assert.equal(bankName('English', [bank], bank.id), 'English')
  for (const q of [
    {},
    { ...questions[0], answer: 'C' },
    { ...questions[0], options: { A: '1', C: '2' } },
    { ...questions[1], answer: 'B' },
    { ...questions[1], answer: 'BBB' },
    { ...questions[2], answer: '不知道' },
    { ...questions[3], answer: 'a||b' },
    { ...questions[3], answer: ['A'.repeat(121)] },
    { ...questions[3], answer: Array(21).fill('x') },
  ])
    assert.throws(() => cleanQuestion(q))
  assert.throws(() => appendQuestions(bank, [questions[1]]))
  assert.throws(() => editQuestion(bank, 1, questions[2]))
  assert.throws(() => appendQuestions(banks[0], questions))
  assert.throws(() => deleteQuestion(banks[0], 1))
  assert.throws(() => deleteBank(initialLibrary(), banks[0].id))
})

test('相同题号分开记录，重练保留逐次明细和收藏', () => {
  const first = createBank('科目甲', [], questions)
  const other = createBank('科目乙', [], questions)
  let bank = answer(first, 1, ['A'], 1000)
  const catalog = catalogFor(bank)
  const session = makeSession(bank.progress, { scope: 'wrong' }, false, catalog)
  assert.deepEqual(session.ids, [1])
  bank = { ...bank, progress: enter(bank.progress, session) }
  assert.deepEqual(bank.progress.rows[1].a, [])
  bank = answer(bank, 1, ['B'], 3000)
  assert.equal(bank.progress.rows[1].hits, 1)
  assert.equal(bank.progress.rows[1].runs, 2)
  assert.equal(bank.progress.rows[1].star, true)
  assert.deepEqual(
    bank.attempts.map((a) => a.correct),
    [false, true],
  )
  assert.deepEqual(
    bank.attempts.map((a) => a.answer),
    [['A'], ['B']],
  )
  assert.notEqual(bank.attempts[0].id, bank.attempts[1].id)
  assert.equal(bank.attempts[1].questionUid, bank.questions[0].uid)
  assert.equal(bank.attempts[1].bankId, bank.id)
  assert.ok(!other.progress.rows[1] && !other.attempts.length)
  assert.notEqual(first.questions[0].uid, other.questions[0].uid)
})

test('改解析保留进度，更改答案重置这一题，删除后不重排题号', () => {
  let bank = answer(createBank('科目', [], questions), 1, ['B'], 1000)
  const before = bank.questions[0]
  bank = editQuestion(bank, 1, { ...questions[0], why: '解释' })
  assert.equal(bank.progress.rows[1].last, true)
  bank = editQuestion(bank, 1, { ...questions[0], answer: 'A' })
  assert.equal(bank.questions[0].uid, before.uid)
  assert.equal(bank.questions[0].revision, 2)
  assert.equal(bank.attempts[0].revision, 1)
  assert.equal(bank.progress.rows[1].last, null)
  assert.equal(bank.progress.rows[1].star, true)
  bank = appendQuestions(deleteQuestion(bank, 1), [questions[0]])
  assert.deepEqual(bank.progress.session.ids, [2, 3, 4, 5])
  assert.notEqual(bank.questions.at(-1).uid, before.uid)
  assert.equal(bank.attempts.length, 0)
  assert.equal(bank.progress.rows[1], undefined)
})

test('完整备份保留多科目与历史，题目分享文件排除个人进度，导入旧版保留其他科目', () => {
  const custom = answer(createBank('线代', [], questions), 2, ['DB'], 1200)
  const library = replaceBank(initialLibrary(), custom)
  const file = backupData(library)
  const data = readBackup(JSON.parse(JSON.stringify(file)))
  assert.equal(data.activeId, custom.id)
  assert.deepEqual(data.banks[1], custom)
  const portable = JSON.stringify(portableBank(custom))
  assert.doesNotMatch(portable, /attempts|progress|uid|star|revision/)
  assert.throws(() => readBackup(JSON.parse(portable)))
  const old = mergeBackup(library, readBackup(library.banks[0].progress))
  assert.equal(old.banks.length, 2)
  assert.equal(old.banks[1], custom)
  assert.equal(old.banks[0].attempts.length, 0)
  const conflict = replaceBank(initialLibrary(), createBank(custom.name))
  assert.throws(() => mergeBackup(conflict, data), /同名/)
  for (const corrupt of [
    (b) => b.attempts.push(b.attempts[0]),
    (b) => (b.attempts[0].bankId = 'other'),
    (b) => (b.attempts[0].questionId = 480),
    (b) => b.questions.push(b.questions[0]),
    (b) => (b.questions[0].uid = 'bad'),
    (b) => (b.progress.rows[2].a = ['DE']),
  ]) {
    const invalid = structuredClone(file)
    corrupt(invalid.banks[1])
    assert.throws(() => readBackup(invalid))
  }
})
test('追加、删题、改解析时保持随机题单，删除后移到相邻题', () => {
  let bank = createBank('综合', [], questions)
  bank.progress.session = {
    ...bank.progress.session,
    ids: [4, 2, 3],
    at: 1,
    random: true,
    renew: [4, 3],
  }
  const previous = structuredClone(bank.progress.session)
  bank = appendQuestions(bank, [{ ...questions[2], stem: '新题' }])
  assert.deepEqual(bank.progress.session, previous)
  bank = editQuestion(bank, 1, { ...questions[0], why: '补充解析' })
  assert.deepEqual(bank.progress.session, previous)
  bank = deleteQuestion(bank, 4)
  assert.deepEqual(bank.progress.session.ids, [2, 3])
  assert.equal(bank.progress.session.at, 0)
  assert.deepEqual(bank.progress.session.renew, [3])
})

test('变式、教学步骤独立保存，禁止把教学事件放入自建题库', () => {
  const library = initialLibrary()
  let bank = library.banks[0]
  for (const [kind, target] of [
    ['drill', '4-0'],
    ['lesson', '0-1111111-1-2'],
  ]) {
    bank = recordAttempt(bank, bank.progress, { kind, target, answer: ['10'], correct: false })
  }
  const restored = readBackup(backupData(replaceBank(library, bank)))
  assert.deepEqual(restored.banks[0].attempts, bank.attempts)
  assert.equal(Object.keys(bank.progress.rows).length, 0)
  const custom = createBank('新题库')
  const invalid = recordAttempt(custom, custom.progress, {
    kind: 'drill',
    target: '4-0',
    answer: ['test'],
    correct: false,
  })
  assert.throws(() => readBackup(backupData(replaceBank(library, invalid))), /教学记录/)
})
