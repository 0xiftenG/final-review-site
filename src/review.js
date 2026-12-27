import list from './questions.json' with { type: 'json' }
import { difficulty, levelLabels, importDrills } from './drills.js'
const key = 'net-review-7e751705-295-v1',
  storeKey = key + '-official-v1',
  DAY = 86400000,
  getDay = (s) => new Date(s + 'T09:00:00').getTime()
export const builtInName = '计算机网络基础'
export const questionTypes = ['单选题', '多选题', '判断题', '填空题']

// Question numbers are stable within a bank, and may have gaps after deletion.
export function makeCatalog(bankId, questions) {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const builtIn = bankId === key
  return {
    bankId,
    builtIn,
    N: questions.length,
    all: [...byId.keys()],
    topics: [...new Set(questions.map((q) => q.topic))],
    take: (id) => byId.get(id),
    level: (id) => (builtIn ? difficulty(id) : byId.get(id)?.level),
  }
}
export const original = makeCatalog(key, list)
const { N, all, topics, take } = original
function fresh(catalog = original) {
  return {
    key: catalog.bankId,
    edition: catalog.builtIn ? 'official1' : 'custom1',
    rows: {},
    exam: '',
    session: {
      ids: catalog.all.slice(),
      at: 0,
      level: '',
      scope: 'all',
      type: '',
      topic: '',
      term: '',
      random: false,
      renew: [],
    },
  }
}
export const newRow = () => ({
  a: [],
  mode: 'input',
  star: false,
  runs: 0,
  hits: 0,
  stage: 0,
  when: 0,
  due: 0,
  last: null,
  self: false,
})
const scopes = {
  all: '全部题目',
  unseen: '尚未练习',
  wrong: '待订正',
  due: '到期复习',
  stars: '我的收藏',
  ever: '曾经答错',
  flags: '旧版核对重点',
}
function unpack(z, catalog = original) {
  const { take, N, topics } = catalog
  if (!z || z.key !== catalog.bankId || !z.rows || typeof z.rows !== 'object' || Array.isArray(z.rows))
    throw Error('文件与本题库不匹配')
  let out = fresh(catalog)
  for (let [id, row] of Object.entries(z.rows)) {
    let n = Number(id)
    if (
      !take(n) ||
      String(n) !== id ||
      !row ||
      !Array.isArray(row.a) ||
      row.a.length > (take(n).blanks || 1) ||
      !row.a.every((a) => a === null || (typeof a === 'string' && a.length <= 120))
    )
      throw Error('答题记录格式错误')
    let r = newRow()
    for (const k of ['runs', 'hits', 'stage', 'when', 'due']) {
      if (!Number.isSafeInteger(row[k]) || row[k] < 0 || row[k] > 9e13) throw Error('进度数值错误')
      r[k] = row[k]
    }
    if (
      r.hits > r.runs ||
      r.stage > 5 ||
      !['graded', 'input', 'seen'].includes(row.mode) ||
      ![true, false, null].includes(row.last)
    )
      throw Error('答题状态错误')
    if (!take(n).blanks && row.a[0]) {
      const selected = Array.from(row.a[0])
      if (
        (take(n).type !== '多选题' && selected.length !== 1) ||
        !selected.every((letter) => Object.hasOwn(take(n).options, letter)) ||
        new Set(selected).size !== selected.length
      )
        throw Error('选项无效')
    }
    r.last = row.last
    r.a = Array.from(row.a, (x) => x || '')
    r.star = row.star === true
    r.self = row.self === true
    r.mode = row.mode
    if (r.mode === 'graded' && r.runs) {
      const correct = judge(take(n), r).ok
      if (correct !== r.last) {
        r.hits = Math.max(0, Math.min(r.runs, r.hits + Number(correct) - Number(r.last)))
        r.stage = correct ? 1 : 0
        r.due = r.when + (correct ? DAY : 600000)
        r.last = correct
      }
      r.self = false
    }
    out.rows[id] = r
  }
  if (z.exam && /^\d{4}-\d\d-\d\d$/.test(z.exam) && Number.isFinite(getDay(z.exam))) out.exam = z.exam
  let s = z.session
  if (
    s &&
    Array.isArray(s.ids) &&
    s.ids.length <= N &&
    new Set(s.ids).size === s.ids.length &&
    s.ids.every((n) => take(n)) &&
    Number.isInteger(s.at) &&
    s.at >= 0 &&
    s.at < Math.max(1, s.ids.length) &&
    Object.hasOwn(scopes, s.scope) &&
    ['', ...questionTypes].includes(s.type) &&
    ['', ...topics].includes(s.topic) &&
    typeof s.term === 'string'
  ) {
    const renew = new Set(Array.isArray(s.renew) ? s.renew : [])
    out.session = {
      ids: s.ids,
      at: s.at,
      level: levelLabels.includes(s.level) ? s.level : '',
      scope: s.scope,
      type: s.type,
      topic: s.topic,
      term: s.term.slice(0, 1400),
      random: s.random === true,
      renew: s.ids.filter((n) => renew.has(n)),
    }
  }
  if (
    catalog.builtIn &&
    z.lessons &&
    Number.isInteger(z.lessons.active) &&
    z.lessons.active >= 0 &&
    z.lessons.active < 8
  ) {
    const entries = {}
    for (let i = 0; i < 8; i++) {
      const item = z.lessons.entries?.[i]
      if (
        !item ||
        !Number.isInteger(item.seed) ||
        !Number.isSafeInteger(item.version) ||
        item.version < 0 ||
        !Number.isInteger(item.phase) ||
        item.phase < 0
      )
        continue
      entries[i] = {
        seed: item.seed >>> 0,
        version: item.version,
        phase: item.phase,
        draft: typeof item.draft === 'string' ? item.draft.slice(0, 120) : '',
        completed: item.completed === true,
        checked: item.checked === true,
      }
    }
    out.lessons = { active: z.lessons.active, entries }
  }
  if (catalog.builtIn) out.drills = importDrills(z.drills)
  return out
}

const peek = (db, id) => db.rows[id] || newRow()
function dueAt(db, r) {
  let cap = db.exam ? getDay(db.exam) - DAY : 0
  return cap > r.when ? Math.min(r.due, cap) : r.due
}
function qualifies(db, n, mode, catalog = original) {
  let r = peek(db, n)
  switch (mode) {
    case 'unseen':
      return !r.runs
    case 'wrong':
      return r.last === false
    case 'stars':
      return r.star
    case 'due':
      return r.runs > 0 && dueAt(db, r) <= Date.now()
    case 'ever':
      return r.runs > r.hits
    case 'flags':
      return catalog.builtIn && catalog.take(n).flag
    default:
      return true
  }
}
function customIds(t, catalog = original) {
  if (!/^\s*\d{1,9}(?:\s*[,，、]\s*\d{1,9})+\s*$/.test(t)) return null
  let ids = t.split(/[,，、]/).map(Number)
  return ids.every((n) => catalog.take(n)) ? Array.from(new Set(ids)) : []
}
function filterIds(db, scope, type, topic, term, level, catalog) {
  const { all, take } = catalog
  const order = customIds(term, catalog)
  const text = term.trim().toLowerCase()
  const number = /^#?\d{1,9}$/.test(text) ? Number(text.replace('#', '')) : 0
  return (order ?? all).filter((id) => {
    const q = take(id)
    if (!qualifies(db, id, scope, catalog) || (level && catalog.level(id) !== level)) return false
    if ((type && type !== q.type) || (topic && topic !== q.topic)) return false
    if (order || !text) return true
    if (number) return id === number
    return [q.topic, q.title, q.stem, ...Object.values(q.options), ...(q.commands || [])]
      .join(' ')
      .toLowerCase()
      .includes(text)
  })
}
function normalize(v) {
  return String(v || '')
    .trim()
    .replace(/\s+/g, ' ')
}
function judge(q, r) {
  if (!q.blanks) {
    const answer = q.type === '多选题' ? [...(r.a[0] || '')].sort().join('') : r.a[0]
    const ok = [q.answer, ...(q.also || [])].includes(answer)
    return { ok, count: ok ? 1 : 0 }
  }
  const each = q.accepted.map((answers, i) => answers.includes(normalize(r.a[i])))
  return { each, ok: each.every(Boolean), count: each.filter(Boolean).length }
}
function counted(r) {
  return r.a.filter((a) => String(a || '').trim()).length
}
function whenStr(stamp) {
  return new Date(stamp).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export {
  N,
  all,
  topics,
  take,
  key,
  storeKey,
  scopes,
  fresh,
  unpack,
  peek,
  dueAt,
  qualifies,
  customIds,
  judge,
  counted,
  whenStr,
}

export function makeSession(
  db,
  { scope = 'all', type = '', topic = '', term = '', level = '' } = {},
  random = false,
  catalog = original,
) {
  let ids = filterIds(db, scope, type, topic, term, level, catalog)
  if (random) {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
    }
    ids = ids.slice(0, 20)
  }
  const repeat = random || customIds(term, catalog) || ['wrong', 'ever', 'due'].includes(scope)
  return { ids, at: 0, level, scope, type, topic, term, random, renew: repeat ? ids.slice() : [] }
}

export function patchRow(db, id, patch) {
  return { ...db, rows: { ...db.rows, [id]: { ...peek(db, id), ...patch } } }
}

// Repeating a set hides each answer only on the first visit and preserves its history.
export function enter(db, session = db.session) {
  const id = session.ids[session.at]
  if (!session.renew.includes(id)) return { ...db, session }
  const next = { ...db, session: { ...session, renew: session.renew.filter((n) => n !== id) } }
  return peek(db, id).mode === 'input' ? next : patchRow(next, id, { mode: 'input', a: [], self: false })
}

export function grade(q, r, now = Date.now()) {
  const ok = judge(q, r).ok
  const stage = ok ? Math.min(5, r.stage + 1) : 0
  return {
    ...r,
    mode: 'graded',
    self: false,
    runs: r.runs + 1,
    hits: r.hits + Number(ok),
    last: ok,
    stage,
    when: now,
    due: now + (ok ? [1, 3, 7, 14, 30][stage - 1] * DAY : 600000),
  }
}
