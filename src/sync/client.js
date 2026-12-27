import { advance, difference, reconcile, recordsOf } from './records.js'

const messages = {
  code: '配对码无效或已过期，请使用最新的配对码。',
  auth: '这台设备的授权已失效，请重新配对。',
  rate: '尝试次数过多，请 1 分钟后重试。',
  size: '同步数据超过 32 MB，请先导出备份。',
  cloud_size: '云端容量上限为 8 MiB，单条记录上限为 1 MiB。本机进度已保留，请先导出备份，再整理题库。',
  unavailable: '云端暂时不可用，进度已保存在本机。稍后会自动重试。',
  devices: '配对设备已满，请先移除不用的设备。',
  storage: '服务端保存失败，请检查磁盘空间。',
  cursor: '同步服务的历史记录已发生变化，请导出本机备份后重新配对。',
  offline: '暂时连不上同步服务。进度保存在本机，恢复连接后将自动重试。',
  origin: '请从同步服务提供的地址打开页面。',
  invalid: '收到的同步数据异常，已保留本机进度。',
  local: '本机存储出现问题，已暂停同步。请先导出备份。',
}

export function failure(code) {
  return Object.assign(new Error(messages[code] || '同步请求失败，请稍后重试。'), { code })
}

// Only measure this delta, even when the phone has thousands of questions.
// An absent key may still have a deletion marker in SQLite. Give it that
// credit so a legitimate restore is never blocked by a local estimate.
function checkCapacity({ bytes, limit, recordLimit }, base, changes) {
  const utf8 = new TextEncoder()
  const size = (item) => utf8.encode(JSON.stringify(item)).length + 1
  let added = 0,
    replaced = 0
  for (const item of changes) {
    const n = size(item)
    added += n
    if (n > recordLimit || added > limit) throw failure('cloud_size')
    if (replaced < bytes) replaced += size([item[0], base.get(item[0]) ?? null])
  }
  if (added + Math.max(0, bytes - replaced) > limit) throw failure('cloud_size')
}

export async function request(route, pair, body, { signal, echo, timeout = 20000 } = {}) {
  const headers = { 'X-Review-Client': 'v1' }
  if (pair) {
    headers.Authorization = 'Bearer ' + pair.token
    headers['X-Review-Server'] = pair.serverId
  }
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const timer = setTimeout(cancel, timeout)
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    if (echo) headers['X-Review-Echo'] = echo
    if (body) headers['Content-Type'] = 'application/json'
    const response = await fetch('/api/v1/' + route, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      mode: 'same-origin',
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    })
    if (response.status === 429) throw failure('rate')
    if (!response.headers.get('content-type')?.includes('application/json')) throw failure('offline')
    const data = await response.json()
    if (!response.ok) throw failure(data.error)
    return data
  } catch (error) {
    if (typeof error.code === 'string') throw error
    throw failure('offline')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

// The durable checkpoint and the library are written in one IndexedDB transaction.
// If a browser exits mid-request, the next start diffs against that checkpoint.
export function syncClient({
  local,
  save,
  notify,
  ready = () => true,
  canApply = () => true,
  send = request,
  live = send === request,
  interval = 12000,
}) {
  let base = new Map(),
    pair = null,
    lastLocal = null,
    hasRecovery = false
  let timer,
    inFlight,
    deferred,
    overCapacity,
    listener,
    canWatch = false,
    failures = 0,
    stopped = false,
    hidden = false,
    halted = false
  let phase = 'ready',
    updatedAt = 0,
    message = ''
  function report(next, reason = '') {
    phase = next
    message = reason
    if (!stopped)
      notify({ phase, message, updatedAt, hasRecovery, connected: !!pair, deviceId: pair?.deviceId })
  }
  function schedule(delay = interval) {
    clearTimeout(timer)
    if (!stopped && pair && !hidden && !halted) timer = setTimeout(run, delay)
  }
  function unsubscribe() {
    listener?.abort()
    listener = null
  }
  async function watch(echo) {
    const link = pair
    if (!link || !active(link) || hidden || inFlight || listener || phase !== 'synced') return
    const controller = new AbortController()
    listener = controller
    const started = Date.now()
    try {
      const response = await send('watch?since=' + link.cursor, link, null, {
        signal: controller.signal,
        timeout: 31000,
        echo,
      })
      if (listener !== controller || !active(link)) return
      listener = null
      if (response.check) return run()
      if (response.idle || response.echo) {
        watch(response.echo)
        return
      }
      schedule()
    } catch (error) {
      if (listener !== controller || !active(link)) return
      listener = null
      // A proxy may not support held requests. Keep ordinary pulls available.
      if (error.code === 'auth') return run()
      const elapsed = Math.max(0, Date.now() - started)
      schedule(error.code === 'rate' ? 60000 : Math.max(0, interval - elapsed))
    }
  }
  async function persist(library, checkpoint) {
    if (!(await save(library, checkpoint))) {
      halted = true
      throw failure('local')
    }
    hasRecovery = hasRecovery || !!checkpoint.recovery
  }
  function active(connection) {
    return !stopped && !halted && connection === pair
  }
  async function sync() {
    for (let retries = 0; retries < 4; retries++) {
      const link = pair
      if (!link || !active(link)) return
      if (!ready()) return report('pending')
      const pulled = await send('pull?since=' + link.cursor + (live ? '&live=1' : ''), link)
      if (!active(link)) return
      canWatch = live && !!pulled.watch
      if (!ready()) return report('pending')
      if (
        !Number.isSafeInteger(pulled.cursor) ||
        pulled.cursor < link.cursor ||
        !Array.isArray(pulled.changes)
      )
        throw failure('invalid')
      if (pulled.cursor !== link.cursor) {
        const previous = local()
        const merged = reconcile(base, previous, pulled.changes, link.cursor === 0)
        if (!canApply(previous, merged.library)) {
          deferred = { previous, next: merged.library }
          report('waiting', '正在编辑或答题，结束当前操作后会自动合并。')
          return
        }
        const next = { ...link, cursor: pulled.cursor }
        await persist(merged.library, {
          pair: next,
          changes: pulled.changes,
          recovery: merged.protect ? previous : null,
        })
        if (!active(link)) return
        pair = next
        base = merged.remote
      }
      if (!ready()) return report('pending')
      const snapshot = local()
      // Still pull to notice remote edits or revocations, but never resend a
      // refused batch while both the local library and server are unchanged.
      if (overCapacity?.snapshot === snapshot && overCapacity.cursor === pair.cursor)
        throw failure(overCapacity.code)
      overCapacity = null
      if (snapshot !== lastLocal) {
        const outgoing = difference(base, recordsOf(snapshot))
        if (outgoing.length) {
          const current = pair
          try {
            if (pulled.usage) checkCapacity(pulled.usage, base, outgoing)
            const ack = await send('push', current, { cursor: current.cursor, changes: outgoing })
            if (!active(current)) return
            if (ack.cursor !== current.cursor + 1) throw failure('invalid')
            const next = { ...current, cursor: ack.cursor }
            // Preserve local edits made after the request started.
            await persist(local(), { pair: next, changes: outgoing })
            if (!active(current)) return
            base = advance(base, outgoing)
            pair = next
          } catch (error) {
            if (error.code === 'stale') continue
            if (error.code === 'size' || error.code === 'cloud_size') {
              if (!active(current)) return
              if (snapshot !== local()) return report('pending')
              overCapacity = { snapshot, cursor: current.cursor, code: error.code }
            }
            throw error
          }
        }
        lastLocal = snapshot
      }
      updatedAt = Date.now()
      failures = 0
      report(snapshot === local() ? 'synced' : 'pending')
      return
    }
    report('pending')
  }
  async function forget(reason) {
    unsubscribe()
    pair = null
    deferred = null
    overCapacity = null
    lastLocal = null
    base = new Map()
    clearTimeout(timer)
    await persist(local(), { pair: null, reset: true })
    report('ready', reason)
  }
  function run() {
    if (!pair || stopped || halted) return Promise.resolve()
    if (inFlight) return inFlight
    unsubscribe()
    // Avoid pulling the same potentially large batch while a form stays open.
    // Once safe, fetch again to recheck authorization and include later edits.
    if (deferred?.previous === local() && !canApply(deferred.previous, deferred.next)) {
      schedule(2000)
      return Promise.resolve()
    }
    deferred = null
    clearTimeout(timer)
    if (!overCapacity && (lastLocal !== local() || phase !== 'synced')) report('syncing')
    inFlight = sync()
      .catch(async (error) => {
        if (stopped || !pair) return
        if (error.code === 'auth') {
          try {
            await forget(error.message)
          } catch {
            report('error', messages.local)
          }
        } else {
          failures = overCapacity || error.code === 'rate' ? 5 : failures + 1
          report(error.code === 'offline' ? 'offline' : 'error', error.message)
        }
      })
      .finally(() => {
        inFlight = null
        if (phase === 'pending') schedule(250)
        else if (phase === 'waiting') schedule(2000)
        else if (canWatch && phase === 'synced') watch()
        else schedule(failures ? Math.min(60000, 2000 * 2 ** Math.min(failures, 5)) : interval)
      })
    return inFlight
  }
  return {
    start(saved) {
      if (stopped) return
      pair = saved.pair
      base = saved.base
      hasRecovery = saved.hasRecovery
      report(pair ? 'pending' : 'ready')
      if (pair && !hidden) return run()
    },
    async connect(code, label) {
      if (stopped || pair || halted) return
      const credentials = await send('pair', null, { code, label })
      if (stopped || halted) return
      const connection = { ...credentials, cursor: 0 }
      const current = local()
      const hasData =
        current.banks.length > 1 ||
        current.banks.some(
          (b) =>
            Object.keys(b.progress.rows).length ||
            Object.keys(b.progress.drills || {}).length ||
            b.progress.session.at ||
            b.progress.session.random ||
            b.progress.lessons ||
            b.attempts.length ||
            b.progress.exam,
        )
      await persist(current, { pair: connection, reset: true, recovery: hasData ? current : null })
      pair = connection
      base = new Map()
      lastLocal = null
      updatedAt = 0
      failures = 0
      return run()
    },
    run,
    changed() {
      if (!pair || stopped || halted) return
      unsubscribe()
      overCapacity = null
      report('pending')
      if (!inFlight) schedule(550)
    },
    visibility(isHidden) {
      hidden = isHidden
      if (hidden) unsubscribe()
      if (!hidden || lastLocal !== local()) return run()
      clearTimeout(timer)
    },
    devices: (signal) => send('devices', pair, null, { signal, timeout: 8000 }),
    probe: (signal) => send('probe', pair, {}, { signal, timeout: 8000 }),
    invite: () => send('invite', pair, {}),
    async revoke(id) {
      if (inFlight) await inFlight
      if (!pair) return
      await send('revoke', pair, { id })
      if (id === pair?.deviceId) await forget('')
    },
    forget: () => forget('已断开本机，原服务上的授权可从其他设备移除。'),
    halt() {
      unsubscribe()
      halted = true
      clearTimeout(timer)
      report('error', messages.local)
    },
    stop() {
      unsubscribe()
      stopped = true
      deferred = null
      clearTimeout(timer)
    },
  }
}
