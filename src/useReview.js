import { createContext, useContext, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { enter, fresh, key, makeSession, patchRow, peek, storeKey, take, unpack } from './review.js'

export const ReviewContext = createContext(null)
export const useReview = () => useContext(ReviewContext)

function load() {
  try {
    const raw = localStorage.getItem(storeKey) ?? localStorage.getItem(key)
    return { db: enter(raw ? unpack(JSON.parse(raw)) : fresh()), locked: false }
  } catch {
    // Never overwrite unreadable progress automatically.
    return { db: fresh(), locked: true }
  }
}

export function useReviewState() {
  const [initial] = useState(load)
  const [db, setDb] = useState(initial.db)
  const [locked, setLocked] = useState(initial.locked)
  const [drawer, setDrawer] = useState(false)
  const [dialog, setDialog] = useState(null)
  const session = db.session
  const id = session.ids[session.at]
  const q = take(id)
  const row = peek(db, id)
  useEffect(() => {
    if (!locked) {
      try {
        localStorage.setItem(storeKey, JSON.stringify(db))
      } catch {
        setLocked(true)
      }
    }
  }, [db, locked])
  function changeRow(patch) {
    setDb((d) => patchRow(d, id, patch))
  }
  function navigate(next, collapse = true) {
    setDb(enter(next))
    if (collapse) {
      setDialog(null)
      setDrawer(false)
      window.scrollTo(0, 0)
    }
  }
  function start(filters = {}, random = false, collapse = true) {
    const next = makeSession(db, filters, random)
    if (random && !next.ids.length) return toast('当前筛选没有题目')
    navigate({ ...db, session: next }, collapse)
  }
  function jump(at) {
    if (at >= 0 && at < session.ids.length) navigate({ ...db, session: { ...session, at } })
  }
  function restore(data) {
    setLocked(false)
    navigate(data)
    toast.success('已载入备份')
  }
  return {
    db,
    setDb,
    locked,
    drawer,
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
