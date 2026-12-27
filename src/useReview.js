import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { enter, makeSession, patchRow, peek } from './review.js'
import { catalogFor, replaceBank, recordAttempt, deleteBank } from './banks.js'
import { useDeviceSync } from './sync/useSync.js'
import { mergeBackup } from './backup.js'

export const ReviewContext = createContext(null)
export const useReview = () => useContext(ReviewContext)
const home = { page: 'home', dialog: null }

export function useReviewState(source) {
  const [library, setLibrary] = useState(source.library)
  const latest = useRef(source.library)
  const [warning, setWarning] = useState(source.mode === 'memory' ? source.notice : '')
  const bank = library.banks.find((b) => b.id === library.activeId)
  const db = bank.progress
  const catalog = useMemo(() => catalogFor(bank), [bank.id, bank.questions])
  const [view, setView] = useState(home)
  const { page, dialog: requested, editingId, term } = view
  const session = db.session
  const id = session.ids[session.at]
  const q = catalog.take(id)
  const row = peek(db, id)
  // Browser forward may revisit a sheet for a question that has been changed or removed.
  const invalid =
    (view.bankId !== bank.id && !['sync', 'app', 'check'].includes(requested)) ||
    (['drill', 'zoom', 'feedback'].includes(requested) && (!q || view.id !== id)) ||
    (requested === 'feedback' && row.mode === 'input') ||
    (requested === 'question' && editingId && !catalog.take(editingId)) ||
    (['learn', 'drill', 'zoom'].includes(requested) && !catalog.builtIn) ||
    (['question', 'manage'].includes(requested) && catalog.builtIn)
  const dialog = invalid ? null : requested

  const controller = useRef(null)
  const blocked = useRef(source.mode === 'memory')
  const pending = useRef(0)
  const commit = useCallback(
    async (next, replaceIds, checkpoint) => {
      const previous = latest.current
      if (blocked.current && checkpoint) return false
      latest.current = next
      setLibrary(next)
      if (blocked.current) return false
      pending.current++
      try {
        const writing = source.save(next, replaceIds, checkpoint)
        if (!checkpoint) controller.current?.changed()
        await writing
        return true
      } catch (error) {
        if (checkpoint && latest.current === next) {
          latest.current = previous
          setLibrary(previous)
        }
        blocked.current = true
        controller.current?.halt()
        setWarning(
          error.message?.includes('其他页面')
            ? error.message
            : '本次更改无法写入本机，请在关闭前导出备份。',
        )
        return false
      } finally {
        pending.current--
      }
    },
    [source],
  )
  const sync = useDeviceSync(source, latest, view, commit, controller, pending)
  // Only confirm a bulk change once the IndexedDB transaction has committed.
  async function saveChanges(next, message, replaceIds) {
    const timer = setTimeout(() => toast.loading('正在保存到本机…', { id: 'saving' }), 300)
    const saved = await commit(next, replaceIds)
    clearTimeout(timer)
    if (saved) toast.success(message, { id: 'saving' })
    else toast('更改仅保留在当前页面，请及时导出备份', { id: 'saving' })
  }
  function setDb(value, attempt) {
    const state = latest.current
    const active = state.banks.find((item) => item.id === state.activeId)
    if (active.id !== bank.id) return
    const progress = typeof value === 'function' ? value(active.progress) : value
    const updated = attempt ? recordAttempt(active, progress, attempt) : { ...active, progress }
    commit(replaceBank(state, updated))
  }
  useEffect(() => {
    history.replaceState(home, '')
    if (source.notice && source.mode !== 'memory') toast(source.notice, { duration: 5000 })
    function back(e) {
      const target = e.state?.page ? e.state : home
      const current = latest.current
      if (['bank', 'quiz'].includes(target.page) && target.bankId !== current.activeId) {
        const found = current.banks.find((b) => b.id === target.bankId)
        if (found) commit({ ...current, activeId: found.id })
        else {
          const list = { page: 'library', dialog: null }
          history.replaceState(list, '')
          setView(list)
          return
        }
      }
      setView(target)
    }
    function beforeUnload(event) {
      if (!pending.current) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('popstate', back)
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [source, commit])
  function visit(page, dialog, replace, extra = {}) {
    const target = { page, dialog, id, bankId: latest.current.activeId, ...extra }
    if (replace) history.replaceState(target, '')
    else history.pushState(target, '')
    setView(target)
  }
  function go(target) {
    if (target === page) {
      if (dialog) history.back()
    } else if (target === 'home') history.back()
    else visit(target, null, Boolean(dialog) || (page !== 'home' && !['quiz', 'bank'].includes(target)))
    window.scrollTo(0, 0)
  }
  function setDialog(target, editId) {
    if (target) visit(page, target, Boolean(dialog), { editingId: editId, term })
    else if (dialog) history.back()
  }
  const setDrawer = (open) => (open ? setDialog('list') : page === 'bank' ? go('quiz') : setDialog(null))
  function selectBank(id) {
    if (id !== bank.id && library.banks.some((b) => b.id === id)) commit({ ...library, activeId: id })
  }
  function openBank(selected, term = '') {
    selectBank(selected.id)
    visit('bank', null, false, { term })
    window.scrollTo(0, 0)
  }
  function saveBank(updated, message) {
    saveChanges(replaceBank(library, updated), message)
    if (page === 'bank' && updated.id === bank.id) setDialog(null)
    else go('bank')
  }
  function removeBank() {
    saveChanges(deleteBank(library, bank.id), '题库已删除')
    // Discard the management sheet and the deleted bank's detail page.
    history.go(-2)
  }
  function changeRow(patch, attempt) {
    setDb((d) => patchRow(d, id, patch), attempt)
  }
  function navigate(next, collapse = true) {
    setDb(enter(next))
    if (collapse) go('quiz')
  }
  function start(filters = {}, random = false, collapse = true) {
    const next = makeSession(db, filters, random, catalog)
    if (random && !next.ids.length) return toast('当前筛选没有题目')
    navigate({ ...db, session: next }, collapse)
  }
  function jump(at) {
    if (at >= 0 && at < session.ids.length) navigate({ ...db, session: { ...session, at } })
  }
  function restore(backup) {
    saveChanges(
      mergeBackup(library, backup),
      '已载入备份',
      backup.banks.map((b) => b.id),
    )
    setDialog(null)
  }
  return {
    sync,
    readyToReload: () => !pending.current && !blocked.current,
    library,
    bank,
    catalog,
    editingId,
    term,
    openBank,
    selectBank,
    saveBank,
    removeBank,
    db,
    setDb,
    warning,
    mode: source.mode,
    page,
    go,
    drawer: dialog === 'list',
    setDrawer,
    dialog,
    setDialog,
    session,
    q,
    row,
    changeRow,
    navigate,
    start,
    jump,
    restore,
  }
}
