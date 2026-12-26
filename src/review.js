import list from './questions.json' with { type: 'json' }
import { difficulty, levelLabels, importDrills } from './drills.js'
const N = list.length,
  all = list.map((q) => q.id),
  topics = Array.from(new Set(list.map((q) => q.topic))),
  take = (id) => list[id - 1]
const key = 'net-review-7e751705-295-v1',
  storeKey = key + '-official-v1',
  DAY = 86400000,
  getDay = (s) => new Date(s + 'T09:00:00').getTime()
function fresh() {
  return {
    key,
    edition: 'official1',
    rows: {},
    exam: '',
    session: {
      ids: all.slice(),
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
const newRow = () => ({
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
function unpack(z) {
  if (!z || z.key !== key || !z.rows || typeof z.rows !== 'object' || Array.isArray(z.rows))
    throw Error('文件与本题库不匹配')
  let out = fresh()
  for (let [id, row] of Object.entries(z.rows)) {
    let n = Number(id)
    if (
      !all.includes(n) ||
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
    if (!take(n).blanks && row.a[0] && !Object.hasOwn(take(n).options, row.a[0])) throw Error('选项无效')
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
    s.ids.every((n) => all.includes(n)) &&
    Number.isInteger(s.at) &&
    s.at >= 0 &&
    s.at < Math.max(1, s.ids.length) &&
    Object.hasOwn(scopes, s.scope) &&
    ['', '判断题', '单选题', '填空题'].includes(s.type) &&
    ['', ...topics].includes(s.topic) &&
    typeof s.term === 'string'
  ) {
    out.session = {
      ids: s.ids,
      at: s.at,
      level: levelLabels.includes(s.level) ? s.level : '',
      scope: s.scope,
      type: s.type,
      topic: s.topic,
      term: s.term.slice(0, 1400),
      random: s.random === true,
      renew: Array.isArray(s.renew) ? s.ids.filter((n) => s.renew.includes(n)) : [],
    }
  }
  if (z.lessons && Number.isInteger(z.lessons.active) && z.lessons.active >= 0 && z.lessons.active < 8) {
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
  out.drills = importDrills(z.drills)
  return out
}

const peek = (db, id) => db.rows[id] || newRow()
function dueAt(db, r) {
  let cap = db.exam ? getDay(db.exam) - DAY : 0
  return cap > r.when ? Math.min(r.due, cap) : r.due
}
function qualifies(db, n, mode) {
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
      return take(n).flag
    default:
      return true
  }
}
function customIds(t) {
  if (!/^\s*\d{1,3}(?:\s*[,，、]\s*\d{1,3})+\s*$/.test(t)) return null
  let ids = t.split(/[,，、]/).map(Number)
  return ids.every((n) => all.includes(n)) ? Array.from(new Set(ids)) : []
}
function filterIds(db, scope, type, topic, term, level = '') {
  const order = customIds(term)
  const text = term.trim().toLowerCase()
  const number = /^#?\d{1,3}$/.test(text) ? Number(text.replace('#', '')) : 0
  return (order ?? all).filter((id) => {
    const q = take(id)
    if (!qualifies(db, id, scope) || (level && difficulty(id) !== level)) return false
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
    let ok = [q.answer, ...(q.also || [])].includes(r.a[0])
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
) {
  let ids = filterIds(db, scope, type, topic, term, level)
  if (random) {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
    }
    ids = ids.slice(0, 20)
  }
  const repeat = random || customIds(term) || ['wrong', 'ever', 'due'].includes(scope)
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
