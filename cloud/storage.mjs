import { Buffer } from 'node:buffer'
import { createProtocol, initialState } from '../server/protocol.mjs'

// Bound both request and response memory on the Workers Free plan. The wire
// format is the same delta used by the desktop server. No built-in text is stored.
export const cloudBytes = 8 * 1024 * 1024
const recordBytes = 1024 * 1024

export function initialize(sql) {
  sql.exec(
    'CREATE TABLE IF NOT EXISTS library(id INTEGER PRIMARY KEY, meta TEXT NOT NULL, access TEXT NOT NULL, bytes INTEGER NOT NULL)',
  )
  sql.exec(
    'CREATE TABLE IF NOT EXISTS entries(path TEXT PRIMARY KEY, rev INTEGER NOT NULL, value TEXT, bytes INTEGER NOT NULL)',
  )
  sql.exec('CREATE INDEX IF NOT EXISTS changes_since ON entries(rev)')
  if (!sql.exec('SELECT id FROM library WHERE id=1').toArray().length)
    sql.exec('INSERT INTO library VALUES (1, ?, ?, 0)', JSON.stringify(initialState()), '{}')
}

// Run the protocol entirely inside a synchronous transaction. Cold starts read
// the same credentials, invitation, throttle and cursor as the previous instance.
export function handle(storage, input, bootstrap) {
  return storage.transactionSync(() => {
    const sql = storage.sql
    const { meta, access, bytes } = sql.exec('SELECT meta, access, bytes FROM library WHERE id=1').one()
    const protocol = createProtocol({
      meta: JSON.parse(meta),
      access: JSON.parse(access),
      bootstrap,
      limitError: 'cloud_size',
      saveAccess(next) {
        sql.exec('UPDATE library SET access=? WHERE id=1', JSON.stringify(next))
      },
      pull(since) {
        return sql
          .exec('SELECT path, value FROM entries WHERE rev>? ORDER BY rev', since)
          .raw()
          .toArray()
      },
      save(next, changes = []) {
        // Charge only the bytes replaced, including deletion markers. Keep SQL
        // statements well below the per-query parameter limit by using JSON batches.
        let total = bytes
        const batches = []
        for (let i = 0; i < changes.length; i += 128) {
          const items = changes.slice(i, i + 128)
          const keys = JSON.stringify(items.map(([path]) => path))
          const old = sql
            .exec(
              'SELECT coalesce(sum(bytes),0) AS n FROM entries WHERE path IN (SELECT value FROM json_each(?))',
              keys,
            )
            .one()
          total -= old.n
          const rows = []
          for (const item of items) {
            const n = Buffer.byteLength(JSON.stringify(item)) + 1
            if (n > recordBytes) return false
            total += n
            rows.push([...item, n])
          }
          batches.push(rows)
        }
        if (total > cloudBytes) return false
        for (const rows of batches) {
          sql.exec(
            "INSERT OR REPLACE INTO entries(path,rev,value,bytes) SELECT json_extract(value,'$[0]'), ?, json_extract(value,'$[1]'), json_extract(value,'$[2]') FROM json_each(?)",
            next.cursor,
            JSON.stringify(rows),
          )
        }
        sql.exec('UPDATE library SET meta=?, bytes=? WHERE id=1', JSON.stringify(next), total)
        return true
      },
    })
    const result = protocol.request(input)
    if ((input.route === 'devices' || input.route === 'pull') && result.status === 200)
      result.body.usage = { bytes, limit: cloudBytes, recordLimit: recordBytes }
    return result
  })
}
