import { backupData, readBackup } from '../backup.js'
import { catalogFor, changesGrading, defaultBank, maxName, questionIdentity } from '../banks.js'
import { fresh, grade, key, newRow } from '../review.js'

// Wire records are independent. Uploading one answer does not resend the bank,
// the built-in question text, other attempts, or any device credentials.
const encoded = new WeakMap()
function encode(item) {
  if (!encoded.has(item)) encoded.set(item, JSON.stringify(item))
  return encoded.get(item)
}
function groupAttempts(attempts) {
  const groups = new Map()
  for (const item of attempts) {
    if (item.kind !== 'question') continue
    const id = item.questionUid + '/' + item.revision
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(item)
  }
  return groups
}
function packSession(session, catalog, uid) {
  const { ids, at, renew, scope, type, topic, term, level, random } = session
  const all =
    scope === 'all' &&
    !type &&
    !topic &&
    !term &&
    !level &&
    !random &&
    ids.length === catalog.N &&
    ids.every((id, i) => id === catalog.all[i])
  return {
    scope,
    type,
    topic,
    term,
    level,
    random,
    ids: all ? null : ids.map(uid),
    current: ids.length ? uid(ids[at]) : null,
    renew: renew.map(uid),
  }
}
export function recordsOf(library) {
  const records = new Map([['active', JSON.stringify(library.activeId)]])
  for (const bank of library.banks) {
    const { id, name, nextId, createdAt, progress, attempts } = bank
    const catalog = catalogFor(bank)
    const uid = (n) => catalog.take(Number(n)).uid || String(n)
    const groups = groupAttempts(attempts)
    const put = (kind, value, suffix) =>
      records.set(kind + '/' + id + (suffix === undefined ? '' : '/' + suffix), JSON.stringify(value))
    put('bank', { id, name, nextId, createdAt })
    put('session', packSession(progress.session, catalog, uid))
    if (progress.exam) put('exam', progress.exam)
    if (progress.lessons) {
      put('course', progress.lessons.active)
      for (const [n, lesson] of Object.entries(progress.lessons.entries)) {
        const { seed, version, phase, draft, completed, checked } = lesson
        put('lesson', { seed, version, phase, draft, completed, checked }, n)
      }
    }
    for (const [ref, drill] of Object.entries(progress.drills || {})) put('drill', drill, ref)
    for (const q of bank.questions) records.set('question/' + id + '/' + q.uid, encode(q))
    for (const entry of attempts) records.set('attempt/' + id + '/' + entry.id, encode(entry))
    for (const [n, row] of Object.entries(progress.rows)) {
      const ref = uid(n)
      if (row.star) put('star', true, ref)
      if (!row.runs && row.mode === 'input' && !row.a.some(Boolean)) continue
      const revision = catalog.take(Number(n)).revision || 1
      const events = groups.get(ref + '/' + revision) || []
      // V0.4 and older backups may include totals predating the event log.
      const legacyRuns = Math.max(0, row.runs - events.length)
      const legacyHits = Math.max(0, row.hits - events.filter((a) => a.correct).length)
      put(
        'row',
        {
          revision,
          legacyRuns,
          legacyHits,
          latest: events.at(-1)?.id || null,
          value: { ...row, a: Array.from(row.a, (v) => v ?? ''), star: false },
        },
        ref,
      )
    }
  }
  return records
}

export function difference(base, next) {
  const changes = []
  for (const [k, v] of next) if (base.get(k) !== v) changes.push([k, v])
  for (const k of base.keys()) if (!next.has(k)) changes.push([k, null])
  return changes
}
export function advance(base, changes) {
  const out = new Map(base)
  for (const [k, v] of changes) {
    if (v === null) out.delete(k)
    else out.set(k, v)
  }
  return out
}

function restoreSession(saved, progress, toNumber) {
  if (!saved) return
  const numbers = (list) => [...new Set(list.map(toNumber).filter(Boolean))]
  const ids = saved.ids === null ? progress.session.ids : numbers(saved.ids)
  const at = Math.max(0, ids.indexOf(toNumber(saved.current)))
  if (!ids.length && saved.ids?.length) return
  progress.session = { ...saved, ids, at, renew: numbers(saved.renew) }
}

// Rebuild statistics from the union of submission IDs. A second pull, a retry
// after a lost response and two devices grading the same question all converge.
function restoreRow(question, stored, events, star) {
  const current = stored?.revision === (question.revision || 1) ? stored : null
  const row = current?.value || newRow()
  if (!events.length) return { ...row, star }
  const last = events.at(-1)
  const runs = (current?.legacyRuns || 0) + events.length
  const hits = (current?.legacyHits || 0) + events.filter((a) => a.correct).length
  if (current?.latest === last.id && row.runs === runs && row.hits === hits) return { ...row, star }
  let stage = 0
  for (let i = events.length - 2; i >= 0 && events[i].correct && stage < 5; i--) stage++
  const graded = grade(question, { ...newRow(), stage, a: last.answer }, last.at)
  const view = current?.latest === last.id && row.mode !== 'graded' ? { mode: row.mode, a: row.a } : {}
  return { ...graded, ...view, runs, hits, star }
}

function materialize(bank, parts, remote) {
  const { id } = bank
  const candidates = [],
    attempts = [],
    rows = new Map(),
    stars = new Set()
  const entries = {},
    drills = {}
  let active, exam, session
  for (const [kind, ref, value] of parts) {
    switch (kind) {
      case 'question':
        if (value.uid !== ref) throw Error('题目标识错误')
        candidates.push(value)
        break
      case 'row':
        rows.set(ref, value)
        break
      case 'star':
        stars.add(ref)
        break
      case 'attempt':
        if (value.id !== ref) throw Error('答题明细标识错误')
        attempts.push(value)
        break
      case 'session':
        session = value
        break
      case 'exam':
        exam = value
        break
      case 'lesson':
        entries[ref] = value
        break
      case 'course':
        active = value
        break
      case 'drill':
        drills[ref] = value
        break
    }
  }
  // Both devices can allocate the same display number while disconnected.
  // Existing server numbers win. References travel by immutable UID.
  const known = (q) => Number(remote.has('question/' + id + '/' + q.uid))
  candidates.sort((a, b) => known(b) - known(a) || a.id - b.id || a.uid.localeCompare(b.uid))
  const used = new Set(),
    questions = [],
    signatures = new Map(),
    aliases = new Map()
  for (const q of candidates) bank.nextId = Math.max(bank.nextId, q.id + 1)
  for (const q of candidates) {
    // Two offline imports of the same spreadsheet can create different UIDs.
    // Only identical questions can safely share a grading history.
    const identity = questionIdentity(q)
    const same = signatures.get(identity)
    if (same) {
      if (
        q.revision !== 1 ||
        same.revision !== 1 ||
        changesGrading(q, same) ||
        q.topic !== same.topic ||
        q.why !== same.why ||
        q.level !== same.level
      )
        throw Error('两端的「' + q.stem.slice(0, 24) + '」内容不同。请修改本机的题干以保留两个版本。')
      aliases.set(q.uid, same.uid)
      if (stars.has(q.uid)) stars.add(same.uid)
      const extra = rows.get(q.uid),
        prior = rows.get(same.uid)
      if (extra) rows.set(same.uid, prior ? combineRows(extra, prior, true) : extra)
      continue
    }
    if (used.has(q.id)) q.id = bank.nextId++
    used.add(q.id)
    signatures.set(identity, q)
    questions.push(q)
  }
  bank.questions = questions.sort((a, b) => a.id - b.id)
  const catalog = catalogFor(bank)
  const ids = new Map(catalog.all.map((n) => [catalog.take(n).uid || String(n), n]))
  const progress = fresh(catalog)
  progress.exam = exam || ''
  restoreSession(session, progress, (ref) => ids.get(aliases.get(ref) ?? ref))
  if (catalog.builtIn) {
    progress.drills = drills
    if (active !== undefined) progress.lessons = { active, entries }
  }
  bank.attempts = []
  for (const event of attempts) {
    if (event.kind === 'question') {
      event.questionUid = aliases.get(event.questionUid) ?? event.questionUid
      const n = ids.get(event.questionUid)
      if (!n) continue
      event.questionId = n
      event.target = n
    }
    bank.attempts.push(event)
  }
  bank.attempts.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  const groups = groupAttempts(bank.attempts)
  for (const [ref, n] of ids) {
    const question = catalog.take(n)
    const events = groups.get(ref + '/' + (question.revision || 1)) || []
    if (rows.has(ref) || stars.has(ref) || events.length)
      progress.rows[n] = restoreRow(question, rows.get(ref), events, stars.has(ref))
  }
  bank.progress = progress
  return bank
}

export function libraryFrom(records, remote = records) {
  const meta = new Map(),
    parts = new Map()
  for (const [path, raw] of records) {
    if (path === 'active') continue
    const [kind, id, ref] = path.split('/')
    const value = JSON.parse(raw)
    if (kind === 'bank') {
      if (value.id !== id) throw Error('题库标识错误')
      meta.set(id, value)
    } else {
      if (!parts.has(id)) parts.set(id, [])
      parts.get(id).push([kind, ref, value])
    }
  }
  if (!meta.has(key)) throw Error('缺少内置题库')
  const banks = []
  const taken = new Set()
  const sorted = [...meta.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
  for (const bank of sorted) {
    const name = bank.id === key ? defaultBank().name : bank.name
    let chosen = name,
      index = 2
    while (taken.has(chosen.toLowerCase())) {
      const suffix = ' (' + index++ + ')'
      chosen = name.slice(0, maxName - suffix.length) + suffix
    }
    taken.add(chosen.toLowerCase())
    banks.push(materialize({ ...bank, name: chosen }, parts.get(bank.id) || [], remote))
  }
  const selected = JSON.parse(records.get('active') || 'null')
  return readBackup(backupData({ banks, activeId: meta.has(selected) ? selected : key }))
}
function combineRows(a, b, joining) {
  if (a.revision !== b.revision) return a.revision > b.revision ? a : b
  const chosen = b.value.when > a.value.when || (joining && a.value.when === b.value.when) ? b : a
  const past = b.legacyRuns > a.legacyRuns ? b : a
  return { ...chosen, legacyRuns: past.legacyRuns, legacyHits: past.legacyHits }
}

// Local saves and the catalog cache both use object identity to skip unchanged
// items. A remote answer must not cause IndexedDB to rewrite every question.
function reuseUnchanged(next, previous) {
  const older = new Map(previous.banks.map((b) => [b.id, b]))
  for (const bank of next.banks) {
    const prior = older.get(bank.id)
    if (!prior) continue
    const questions = new Map(prior.questions.map((q) => [q.uid, q]))
    for (const [index, q] of bank.questions.entries()) {
      const old = questions.get(q.uid)
      if (old && encode(q) === encode(old)) bank.questions[index] = old
    }
    if (
      bank.questions.length === prior.questions.length &&
      bank.questions.every((q, i) => q === prior.questions[i])
    )
      bank.questions = prior.questions
    for (const [id, row] of Object.entries(bank.progress.rows)) {
      const old = prior.progress.rows[id]
      if (old && encode(row) === encode(old)) bank.progress.rows[id] = old
    }
    for (const key of ['session', 'drills', 'lessons']) {
      const old = prior.progress[key]
      if (old && JSON.stringify(old) === JSON.stringify(bank.progress[key])) bank.progress[key] = old
    }
    if (
      bank.attempts.length === prior.attempts.length &&
      bank.attempts.every((a, i) => encode(a) === encode(prior.attempts[i]))
    )
      bank.attempts = prior.attempts
  }
  return next
}

// Three-way merge against the last acknowledged revision. Missing entries in a
// delta mean "unchanged". A null entry is an explicit deletion.
export function reconcile(base, library, changes, joining = false) {
  const remote = advance(base, changes)
  const records = recordsOf(library)
  let protect = false
  for (const [path, raw] of changes) {
    const local = records.get(path),
      before = base.get(path),
      incoming = raw ?? undefined
    if (local === incoming) continue
    const kind = path.split('/')[0]
    const content = ['bank', 'question'].includes(kind)
    if (
      local !== undefined &&
      (content || (incoming === undefined && ['row', 'attempt', 'lesson', 'drill'].includes(kind)))
    )
      protect = true
    if (local !== before) {
      if (content && (local === undefined || incoming === undefined)) {
        records.delete(path)
        continue
      }
      if (incoming === before) continue
      if (kind === 'row' && local && incoming) {
        records.set(path, JSON.stringify(combineRows(JSON.parse(local), JSON.parse(incoming), joining)))
        continue
      }
      if (kind === 'question') {
        const a = JSON.parse(local),
          b = JSON.parse(incoming)
        if (a.revision > b.revision) continue
        if (a.revision === b.revision && changesGrading(a, b))
          throw Error('两端同时修改了「' + a.stem.slice(0, 24) + '」。请在本机编辑这道题再同步。')
      }
      if (!joining && !content) continue
      if (kind === 'bank' && !joining) {
        const a = JSON.parse(local),
          b = JSON.parse(incoming)
        const old = before ? JSON.parse(before) : null
        const name = old?.name === a.name ? b.name : a.name
        records.set(path, JSON.stringify({ ...a, name, nextId: Math.max(a.nextId, b.nextId) }))
        continue
      }
    }
    if (incoming === undefined) records.delete(path)
    else records.set(path, incoming)
  }
  return { library: reuseUnchanged(libraryFrom(records, remote), library), remote, protect }
}
