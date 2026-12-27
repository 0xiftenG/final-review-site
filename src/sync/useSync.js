import { useEffect, useRef, useState } from 'react'
import { syncClient } from './client.js'
import { downloadJson } from '../backup.js'
import { catalogFor } from '../banks.js'
import { hosted } from '../app/install.js'

export const titles = {
  standalone: '离线版',
  disabled: '仅本机',
  loading: '正在读取',
  ready: '未配对',
  syncing: '正在同步',
  pending: '待同步',
  waiting: '等待合并',
  synced: '已同步',
  offline: '等待连接',
  error: '同步暂停',
}

function canApply(view, before, after) {
  if (view.dialog && !['sync', 'app', 'check'].includes(view.dialog)) return false
  if (view.page === 'quiz' && document.activeElement?.matches('textarea,input')) return false
  if (view.page === 'bank' && before.activeId !== after.activeId) return false
  if (view.page !== 'quiz') return true
  if (before.activeId !== after.activeId) return false
  function current(library) {
    const bank = library.banks.find((b) => b.id === library.activeId)
    const session = bank.progress.session
    const id = session.ids[session.at]
    return { id, question: catalogFor(bank).take(id), row: bank.progress.rows[id] }
  }
  const local = current(before),
    merged = current(after)
  if (
    local.id !== merged.id ||
    local.question?.uid !== merged.question?.uid ||
    local.question?.revision !== merged.question?.revision
  )
    return false
  if (
    local.row?.mode === 'input' &&
    local.row.a.some(Boolean) &&
    JSON.stringify(local.row.a) !== JSON.stringify(merged.row?.a)
  )
    return false
  return true
}

export function useDeviceSync(source, latest, view, commit, controller, pending) {
  const current = useRef(view)
  current.current = view
  const enabled = hosted
  const [state, setState] = useState({
    phase: !enabled ? 'standalone' : !source.readSync ? 'disabled' : 'loading',
  })
  useEffect(() => {
    if (!enabled || !source.readSync) return
    const client = syncClient({
      local: () => latest.current,
      ready: () => !pending.current,
      save: (library, checkpoint) => commit(library, [], checkpoint),
      canApply: (before, after) => canApply(current.current, before, after),
      notify: setState,
    })
    controller.current = client
    client.visibility(document.hidden)
    source
      .readSync()
      .then((saved) => client.start(saved))
      .catch(() => client.halt())
    const wake = () => client.visibility(document.hidden)
    window.addEventListener('online', wake)
    window.addEventListener('offline', wake)
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      controller.current = null
      client.stop()
      window.removeEventListener('online', wake)
      window.removeEventListener('offline', wake)
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [source, latest, controller, commit, enabled, pending])
  useEffect(() => {
    if (!view.dialog && view.page !== 'quiz' && state.phase === 'waiting') controller.current?.run()
  }, [view, controller, state.phase])
  return {
    ...state,
    client: controller.current,
    title: titles[state.phase],
    downloadRecovery: async () => downloadJson(await source.recovery(), '期末复习-最近一次合并前的备份'),
  }
}
