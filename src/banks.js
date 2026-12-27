import {
  builtInName,
  enter,
  fresh,
  key,
  makeCatalog,
  original,
  newRow,
  questionTypes,
} from './review.js'
import { levelLabels } from './drills.js'

export const letters = 'ABCDEFGH'
export const choiceTypes = ['单选题', '多选题']
export const maxName = 40
export const maxAnswers = 20

// crypto.randomUUID is restricted to secure contexts. Offline files and LAN previews
// can still generate independent IDs with getRandomValues.
function uid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
}

// Question arrays are replaced on edits. Grading never needs to rebuild the index.
const catalogs = new WeakMap()
export function catalogFor(bank) {
  if (bank.id === key) return original
  const cached = catalogs.get(bank.questions)
  if (cached?.bankId === bank.id) return cached
  const catalog = makeCatalog(bank.id, bank.questions)
  catalogs.set(bank.questions, catalog)
  return catalog
}

export function defaultBank(progress = fresh()) {
  return {
    id: key,
    name: builtInName,
    createdAt: 0,
    questions: [],
    nextId: 1,
    progress: enter(progress),
    attempts: [],
  }
}

export function initialLibrary(progress) {
  return { activeId: key, banks: [defaultBank(progress)] }
}

export function replaceBank(library, bank) {
  const banks = library.banks.map((item) => (item.id === bank.id ? bank : item))
  if (!library.banks.some((item) => item.id === bank.id)) banks.push(bank)
  return { ...library, banks, activeId: bank.id }
}

function text(value, label, limit) {
  if (value == null) return ''
  if (!['string', 'number', 'boolean'].includes(typeof value)) throw Error(label + '格式有误')
  const s = String(value).trim()
  if (s.length > limit) throw Error(label + '不能超过 ' + limit + ' 个字符')
  return s
}

export function bankName(value, banks = [], excludeId) {
  const name = text(value, '题库名称', maxName)
  if (!name) throw Error('请填写题库名称')
  if (banks.some((b) => b.id !== excludeId && b.name.toLowerCase() === name.toLowerCase()))
    throw Error('已有同名题库，请换个名称')
  return name
}

export function createBank(name, banks = [], questions = []) {
  const id = uid()
  const bank = {
    id,
    name: bankName(name, banks),
    createdAt: Date.now(),
    nextId: 1,
    questions: [],
    attempts: [],
    progress: fresh(makeCatalog(id, [])),
  }
  return appendQuestions(bank, questions)
}

export function checkCustom(bank) {
  if (bank.id === key) throw Error('内置题库仅供练习，不能修改')
}

export function deleteBank(library, id) {
  const bank = library.banks.find((b) => b.id === id)
  if (!bank) throw Error('题库不存在')
  checkCustom(bank)
  return {
    activeId: library.activeId === id ? key : library.activeId,
    banks: library.banks.filter((b) => b.id !== id),
  }
}

export function questionIdentity(q) {
  return JSON.stringify([q.type, q.stem.replace(/\s+/g, ' '), Object.values(q.options)])
}

// One canonical format for manual input, spreadsheets, portable question sets and backups.
export function cleanQuestion(input) {
  const type = input.type
  if (!questionTypes.includes(type)) throw Error('题型须为单选、判断、多选或填空')
  const stem = text(input.stem, '题目', 4000)
  if (!stem) throw Error('缺少题目')
  const topic = text(input.topic, '知识点', 80) || '未分类'
  const why = text(input.why, '解析', 4000)
  const level = text(input.level, '难度', 12) || '基础'
  if (!levelLabels.includes(level)) throw Error('难度须为基础、进阶或较难')
  const fields = { stem, topic, type, why, level }
  if (type === '填空题') {
    const parts = Array.isArray(input.answer)
      ? input.answer
      : text(input.answer, '答案', 3000).split('|')
    if (!parts.length || parts.length > maxAnswers) throw Error('填空题须有 1 至 ' + maxAnswers + ' 空')
    const answer = parts.map((v) => text(v, '每空答案', 120).replace(/\s+/g, ' '))
    if (answer.some((v) => !v)) throw Error('每一空都需要答案')
    return { ...fields, options: {}, answer, accepted: answer.map((v) => [v]), blanks: answer.length }
  }

  const options = {}
  let answer = text(Array.isArray(input.answer) ? input.answer.join('') : input.answer, '答案', 64)
  if (!answer) throw Error('缺少答案')
  if (
    type === '判断题' &&
    Object.values(input.options ?? {}).every((v) => v == null || !String(v).trim())
  ) {
    options.A = '对'
    options.B = '错'
  } else {
    const source = input.options
    if (
      !source ||
      typeof source !== 'object' ||
      Object.keys(source).some((k) => k.length !== 1 || !letters.includes(k))
    )
      throw Error('选项应从 A 到 H 连续填写')
    for (const letter of letters) {
      const option = text(source[letter], '选项 ' + letter, 1000)
      if (!option) continue
      if (letter !== letters[Object.keys(options).length]) throw Error('选项须从 A 开始连续填写')
      options[letter] = option
    }
  }
  const values = Object.values(options)
  if (type === '判断题' && values.length !== 2) throw Error('判断题只能使用两个选项')
  if (values.length < 2) throw Error('至少填写 A、B 两个选项')
  if (new Set(values).size !== values.length) throw Error('选项内容重复')

  if (type === '判断题') {
    const truth = (v) =>
      /^(对|正确|是|真|√|✓|T|TRUE|1)$/i.test(v)
        ? 'yes'
        : /^(错|错误|否|假|×|✗|F|FALSE|0)$/i.test(v)
          ? 'no'
          : ''
    if (!truth(options.A) || !truth(options.B) || truth(options.A) === truth(options.B))
      throw Error('判断题选项请填写对和错，或留空')
    if (truth(answer)) answer = truth(answer) === truth(options.A) ? 'A' : 'B'
  }
  answer = answer
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\s,、;|]/g, '')
  const keys = Array.from(answer)
  if (!keys.length || !keys.every((k) => Object.hasOwn(options, k)))
    throw Error('答案必须对应已有选项字母')
  if (new Set(keys).size !== keys.length) throw Error('答案中有重复选项')
  if (type === '多选题' ? keys.length < 2 : keys.length !== 1)
    throw Error(type === '多选题' ? '多选题至少需要两个正确选项' : '只能指定一个正确选项')
  return { ...fields, options, answer: keys.sort().join(''), blanks: 0 }
}

function includeQuestions(bank, questions) {
  const previous = bank.progress.session
  const current = previous.ids[previous.at]
  const catalog = makeCatalog(bank.id, questions)
  const fullList =
    previous.ids.length === bank.questions.length &&
    previous.scope === 'all' &&
    !previous.type &&
    !previous.term &&
    !previous.topic &&
    !previous.level &&
    !previous.random
  const remaining = previous.ids.filter((id) => catalog.take(id))
  // Keep the current set and order, including a shuffled set, across unrelated edits.
  const session =
    fullList || !remaining.length || (previous.topic && !catalog.topics.includes(previous.topic))
      ? fresh(catalog).session
      : { ...previous, ids: remaining, renew: previous.renew.filter((id) => catalog.take(id)) }
  const index = session.ids.indexOf(current)
  session.at = index >= 0 ? index : Math.max(0, Math.min(previous.at, session.ids.length - 1))
  return { ...bank, questions, progress: { ...bank.progress, session } }
}

export function appendQuestions(bank, items) {
  checkCustom(bank)
  if (!items.length) return bank
  const seen = new Set(bank.questions.map(questionIdentity))
  let nextId = bank.nextId
  const additions = items.map((item) => {
    const q = cleanQuestion(item)
    const signature = questionIdentity(q)
    if (seen.has(signature)) throw Error('存在相同的题目和选项')
    seen.add(signature)
    return { ...q, id: nextId++, uid: uid(), revision: 1 }
  })
  return { ...includeQuestions(bank, bank.questions.concat(additions)), nextId }
}

export function changesGrading(before, after) {
  return (
    questionIdentity(before) !== questionIdentity(after) ||
    JSON.stringify(before.answer) !== JSON.stringify(after.answer)
  )
}

export function editQuestion(bank, id, input) {
  checkCustom(bank)
  const old = bank.questions.find((q) => q.id === id)
  if (!old) throw Error('题目不存在')
  const question = cleanQuestion(input)
  const signature = questionIdentity(question)
  if (bank.questions.some((q) => q.id !== id && signature === questionIdentity(q)))
    throw Error('已有相同题目')
  const changed = changesGrading(old, question)
  const updated = { ...question, id, uid: old.uid, revision: old.revision + Number(changed) }
  const next = includeQuestions(
    bank,
    bank.questions.map((q) => (q.id === id ? updated : q)),
  )
  if (changed && bank.progress.rows[id]) {
    // The old response cannot be scored against new content. Keep the original event as history.
    const row = { ...newRow(), star: bank.progress.rows[id].star }
    next.progress.rows = { ...bank.progress.rows, [id]: row }
  }
  return next
}

export function deleteQuestion(bank, id) {
  checkCustom(bank)
  const next = includeQuestions(
    bank,
    bank.questions.filter((q) => q.id !== id),
  )
  const rows = { ...bank.progress.rows }
  delete rows[id]
  next.progress.rows = rows
  next.attempts = bank.attempts.filter((a) => a.questionId !== id)
  return next
}

export function recordAttempt(
  bank,
  progress,
  { kind = 'question', target, answer, correct, at = Date.now() },
) {
  const questionId = kind === 'question' ? target : null
  const q = questionId == null ? null : catalogFor(bank).take(questionId)
  const event = {
    id: uid(),
    bankId: bank.id,
    kind,
    questionId,
    target,
    questionUid: q?.uid ?? String(target),
    revision: q?.revision ?? 1,
    answer: Array.from(answer, (v) => v ?? ''),
    correct,
    at,
  }
  return { ...bank, progress, attempts: [...bank.attempts, event] }
}
