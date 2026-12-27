import { randomUUID } from 'node:crypto'
import {
  mkdirSync,
  existsSync,
  readFileSync,
  openSync,
  writeFileSync,
  fsyncSync,
  closeSync,
  renameSync,
  unlinkSync,
} from 'node:fs'
import { join } from 'node:path'

import { createProtocol, initialState, maxBytes } from './protocol.mjs'
export { maxBytes } from './protocol.mjs'

// One private library per process. Persist the revision and its records as one file.
// A crash before rename leaves the last committed revision intact.
function persist(path, value) {
  const content = JSON.stringify(value)
  if (Buffer.byteLength(content) > maxBytes) return false
  const temp = path + '.' + randomUUID() + '.tmp'
  const fd = openSync(temp, 'wx', 0o600)
  try {
    try {
      writeFileSync(fd, content)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temp, path)
    return true
  } catch (error) {
    try {
      unlinkSync(temp)
    } catch {}
    throw error
  }
}

export function createService({ directory, now = Date.now }) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const file = join(directory, 'review-sync.json')
  let state
  if (existsSync(file)) {
    state = JSON.parse(readFileSync(file, 'utf8'))
    if (
      state.format !== 1 ||
      !state.id ||
      !Number.isSafeInteger(state.cursor) ||
      !state.records ||
      !Array.isArray(state.devices)
    )
      throw Error('无法识别已有同步数据，未覆盖文件。')
  } else {
    state = { ...initialState(), records: {} }
    persist(file, state)
  }
  const { records: initialRecords, ...meta } = state
  let records = initialRecords
  return createProtocol({
    now,
    meta,
    pull(since) {
      return Object.entries(records)
        .filter(([, [rev]]) => rev > since)
        .map(([path, [, value]]) => [path, value])
    },
    save(next, changes) {
      const updated = changes ? { ...records } : records
      for (const [path, value] of changes || []) updated[path] = [next.cursor, value]
      if (!persist(file, { ...next, records: updated })) return false
      records = updated
      return true
    },
  })
}
