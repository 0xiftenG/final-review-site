import { randomUUID } from 'node:crypto'

const ok = (body) => ({ status: 200, body })

// Short, authenticated long polls share the existing HTTP connection policy.
// Nothing here is stored on disk. Loss of an in-memory listener just causes
// a normal revision check. Never broadcast credentials or question contents.
export function notifications(request, { hold = 23000, timeout = 4200 } = {}) {
  const listeners = new Map()
  const probes = new Map()

  function wait(map, id, ms, fallback, signal, extra = {}) {
    if (signal?.aborted) return ok(fallback)
    // A second tab can share a device ID. Park the older listener instead
    // of letting the two pages continually displace one another.
    map.get(id)?.finish(map === listeners ? { standby: true } : undefined)
    return new Promise((resolve) => {
      function finish(body = fallback) {
        if (map.get(id)?.finish !== finish) return
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        map.delete(id)
        resolve(ok(body))
      }
      const abort = () => finish()
      const timer = setTimeout(abort, ms)
      map.set(id, { ...extra, finish })
      signal?.addEventListener('abort', abort, { once: true })
    })
  }
  function wake(includeProbes = true) {
    for (const item of listeners.values()) item.finish({ check: true })
    if (includeProbes) for (const item of probes.values()) item.finish()
  }
  function dispatch(input, signal) {
    // Always authenticate with current state, including after a cold start.
    const result = request(input)
    if (result.status !== 200) return result
    const { route, since, echo } = input
    // A real answer during a probe must not prematurely end the test.
    // Listeners can echo the challenge after fetching the new revision.
    if (route === 'push') wake(false)
    if (route === 'revoke') wake()
    if (route !== 'watch' && route !== 'probe') return result
    const { id, cursor, devices } = result.body
    if (route === 'probe') {
      const fallback = { devices, received: false }
      if (devices < 2) return ok(fallback)
      const challenge = randomUUID()
      const reply = wait(probes, id, timeout, fallback, signal, { challenge })
      for (const [other, item] of listeners) {
        if (other !== id) item.finish({ echo: challenge })
      }
      return reply
    }
    if (devices < 2 || since !== cursor) return ok({ check: true })
    // Only a different paired client acknowledging the fresh challenge at
    // the current committed revision can confirm a round trip.
    if (echo) {
      for (const [other, probe] of probes) {
        if (other !== id && probe.challenge === echo) probe.finish({ devices, received: true })
      }
    }
    // If a foreground device has only just appeared, deliver a pending test.
    for (const [other, probe] of probes) {
      if (other !== id) return ok({ echo: probe.challenge })
    }
    return wait(listeners, id, hold, { idle: true }, signal)
  }
  return { dispatch, wake }
}
