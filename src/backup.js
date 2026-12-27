import {
  bankName,
  catalogFor,
  cleanQuestion,
  initialLibrary,
  questionIdentity,
  replaceBank,
} from './banks.js'
import { builtInName, enter, key, unpack } from './review.js'
import { drillKeys } from './drills.js'

export const backupType = 'final-review-backup'
export const questionFileType = 'final-review-questions'

export function downloadFile(url, name) {
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
}
export function downloadJson(data, name) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  downloadFile(url, name + '.json')
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function backupData(library) {
  return { format: backupType, version: 2, exportedAt: Date.now(), ...library }
}

export function portableBank(bank) {
  if (bank.id === key) throw Error('内置题库随应用提供')
  return {
    format: questionFileType,
    name: bank.name,
    questions: bank.questions.map(({ type, stem, topic, why, level, options, answer }) => ({
      type,
      stem,
      topic,
      why,
      level,
      options,
      answer,
    })),
  }
}

const validId = (v) => typeof v === 'string' && /^[\da-f]{8}(?:-?[\da-f]{4}){3}-?[\da-f]{12}$/i.test(v)
const validNumber = (n) => Number.isSafeInteger(n) && n > 0 && n <= 999999999
function validateAttempt(event, bank, seen, catalog) {
  if (!event || typeof event !== 'object') throw Error('答题明细格式错误')
  const { id, bankId, kind, questionId, target, questionUid, revision, answer, correct, at } = event
  if (
    !validId(id) ||
    seen.has(id) ||
    bankId !== bank.id ||
    !validNumber(revision) ||
    !Number.isSafeInteger(at) ||
    at < 0 ||
    at > 8640000000000000 ||
    typeof correct !== 'boolean' ||
    !Array.isArray(answer) ||
    !answer.length ||
    answer.length > 100 ||
    answer.some((v) => typeof v !== 'string' || v.length > 120)
  )
    throw Error('答题明细格式错误或重复')
  if (kind === 'question') {
    const q = catalog.take(questionId)
    if (
      !q ||
      target !== questionId ||
      questionUid !== (q.uid ?? String(questionId)) ||
      revision > (q.revision ?? 1)
    )
      throw Error('答题明细与题库不匹配')
  } else {
    const validExercise =
      kind === 'drill'
        ? drillKeys.includes(target)
        : kind === 'lesson' &&
          typeof target === 'string' &&
          /^[0-7]-\d{1,10}-\d{1,16}-\d{1,3}$/.test(target)
    if (!catalog.builtIn || !validExercise || questionId !== null || questionUid !== target)
      throw Error('教学记录与题库不匹配')
  }
  seen.add(id)
  return { id, bankId, kind, questionId, target, questionUid, revision, answer, correct, at }
}

export function readBackup(data) {
  if (data?.key === key) return initialLibrary(unpack(data))
  if (
    data?.format !== backupType ||
    data.version !== 2 ||
    !Array.isArray(data.banks) ||
    !data.banks.length
  )
    throw Error('请使用「进度备份」导出的 JSON 文件')
  const banks = [],
    attempts = new Set()
  for (const b of data.banks) {
    if (!b || typeof b !== 'object') throw Error('题库信息错误')
    const { id, nextId, createdAt } = b
    if (
      (id !== key && !validId(id)) ||
      banks.some((item) => item.id === id) ||
      !validNumber(nextId) ||
      !Number.isSafeInteger(createdAt) ||
      createdAt < 0 ||
      !Array.isArray(b.questions) ||
      !Array.isArray(b.attempts)
    )
      throw Error('题库信息错误')
    const name = bankName(id === key ? builtInName : b.name, banks)
    if (id === key && b.questions.length) throw Error('备份不能替换内置题目')
    const ids = new Set(),
      uids = new Set(),
      signatures = new Set()
    const questions = b.questions.map((item) => {
      if (!item || typeof item !== 'object') throw Error('备份题目格式有误')
      const { id, uid, revision } = item
      const q = cleanQuestion(item)
      const signature = questionIdentity(q)
      if (
        !validNumber(id) ||
        id >= nextId ||
        !validId(uid) ||
        !validNumber(revision) ||
        ids.has(id) ||
        uids.has(uid) ||
        signatures.has(signature)
      )
        throw Error('题号、标识或题目重复或不合法')
      ids.add(id)
      uids.add(uid)
      signatures.add(signature)
      return { ...q, id, uid, revision }
    })
    const bank = { id, name, createdAt, nextId, questions }
    const catalog = catalogFor(bank)
    bank.progress = enter(unpack(b.progress, catalog))
    bank.attempts = b.attempts
      .map((event) => validateAttempt(event, bank, attempts, catalog))
      .sort((a, b) => a.at - b.at)
    banks.push(bank)
  }
  if (!banks.some((b) => b.id === data.activeId) || !banks.some((b) => b.id === key))
    throw Error('备份缺少当前题库或内置题库')
  return { activeId: data.activeId, banks }
}

// Restore only the banks in the backup. Unrelated local banks must survive a legacy import.
export function mergeBackup(library, backup) {
  let next = library
  for (const bank of backup.banks) next = replaceBank(next, bank)
  const names = new Set()
  const events = new Set()
  for (const bank of next.banks) {
    for (const event of bank.attempts) {
      if (events.has(event.id)) throw Error('答题明细与其他科目冲突')
      events.add(event.id)
    }
    const name = bank.name.toLowerCase()
    if (names.has(name)) throw Error('存在同名但不同来源的题库，请先重命名本机的「' + bank.name + '」')
    names.add(name)
  }
  return { ...next, activeId: backup.activeId }
}
