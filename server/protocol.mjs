import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'

export const paths = new Map([
  ['/api/v1/pair', 'POST'],
  ['/api/v1/invite', 'POST'],
  ['/api/v1/revoke', 'POST'],
  ['/api/v1/devices', 'GET'],
  ['/api/v1/pull', 'GET'],
  ['/api/v1/push', 'POST'],
  ['/api/v1/watch', 'GET'],
  ['/api/v1/probe', 'POST'],
])

export const pinLifetime = 5 * 60_000
const maxDevices = 20
export const maxBytes = 32 * 1024 * 1024
const digest = (token) => createHash('sha256').update(token).digest('hex')
const fail = (status, error) => ({ status, body: { error } })
const ok = (body) => ({ status: 200, body })

function validChanges(changes) {
  if (!Array.isArray(changes) || !changes.length) return false
  const keys = new Set()
  for (const entry of changes) {
    if (!Array.isArray(entry) || entry.length !== 2) return false
    const [key, value] = entry
    if (
      typeof key !== 'string' ||
      key.length > 160 ||
      keys.has(key) ||
      !/^(?:active|(?:bank|session|exam|course)\/[a-zA-Z0-9-]+|(?:question|row|star|attempt|drill|lesson)\/[a-zA-Z0-9-]+\/[a-zA-Z0-9-]+)$/.test(
        key,
      )
    )
      return false
    keys.add(key)
    if (value !== null) {
      if (typeof value !== 'string') return false
      try {
        JSON.parse(value)
      } catch {
        return false
      }
    }
  }
  return true
}

export function initialState() {
  return { format: 1, id: randomUUID(), cursor: 0, devices: [] }
}

// A deployment tool can upload this short-lived invitation as a secret.
// The actual code is shown only in the owner's terminal.
export function newInvitation(at = Date.now()) {
  const code = String(randomInt(100000000)).padStart(8, '0')
  return { code, secret: String(at) + '.' + digest(at + ':' + code) }
}

// The file server keeps pending invitations in memory. In a serverless instance
// access data must survive hibernation, but must never travel to other devices.
export function createProtocol({
  meta,
  save,
  pull,
  now = Date.now,
  access = {},
  saveAccess = () => {},
  bootstrap,
  limitError = 'size',
}) {
  let state = meta
  function commit(next, changes) {
    if (!save(next, changes)) return false
    state = next
    return true
  }
  function remember(patch) {
    access = { ...access, ...patch }
    saveAccess(access)
  }
  function activate(secret, owner) {
    const [at, hash] = secret.split('.')
    // Keep a high-water mark separate from the active PIN. A developer's
    // slightly fast clock must not let a consumed deployment PIN come back.
    remember({
      issued: Number(at),
      latest: Math.max(access.latest || 0, Number(at)),
      pin: { hash, owner },
      failures: access.failures || [],
    })
  }
  function invite(owner = null) {
    const { code, secret } = newInvitation(now())
    activate(secret, owner)
    return { code, ttl: pinLifetime }
  }
  function pair(body) {
    const time = now()
    const issued = Number(bootstrap?.split('.')[0])
    if (
      /^\d{13}\.[a-f0-9]{64}$/.test(bootstrap) &&
      issued > (access.latest ?? access.issued ?? -1) &&
      issued <= time + 30000 &&
      time < issued + pinLifetime
    )
      activate(bootstrap, null)
    const failures = (access.failures || []).filter((at) => at > time - 60_000)
    if (failures.length >= 8) return fail(429, 'rate')
    const { pin } = access
    if (
      !pin ||
      time >= access.issued + pinLifetime ||
      typeof body?.code !== 'string' ||
      !/^\d{8}$/.test(body.code) ||
      digest(access.issued + ':' + body.code) !== pin.hash
    ) {
      remember({ failures: [...failures, time] })
      return fail(403, 'code')
    }
    if (state.devices.length >= maxDevices) return fail(409, 'devices')
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 24) : ''
    const token = randomBytes(32).toString('base64url')
    const device = { id: randomUUID(), label: label || '浏览器', pairedAt: time, hash: digest(token) }
    if (!commit({ ...state, devices: [...state.devices, device] })) return fail(413, limitError)
    remember({ pin: null, failures: [] })
    return ok({ token, deviceId: device.id, serverId: state.id })
  }
  function request({ route, token, body, since, serverId, live }) {
    if (route === 'pair') return pair(body)
    if (typeof token !== 'string' || token.length !== 43) return fail(401, 'auth')
    const hash = digest(token)
    const device = state.devices.find((d) => d.hash === hash)
    if (!device || serverId !== state.id) return fail(401, 'auth')
    switch (route) {
      case 'watch':
      case 'probe':
        // Internal routing data for the transient notification handler.
        return ok({ id: device.id, cursor: state.cursor, devices: state.devices.length })
      case 'devices':
        return ok({ devices: state.devices.map(({ id, label, pairedAt }) => ({ id, label, pairedAt })) })
      case 'invite':
        return ok(invite(device.id))
      case 'revoke': {
        const id = body?.id
        const devices = state.devices.filter((d) => d.id !== id)
        if (devices.length !== state.devices.length) {
          if (!commit({ ...state, devices })) return fail(413, limitError)
          if (access.pin?.owner === id) remember({ pin: null })
        }
        return ok({ revoked: true })
      }
      case 'pull': {
        if (!Number.isSafeInteger(since) || since < 0 || since > state.cursor) return fail(409, 'cursor')
        return ok({
          cursor: state.cursor,
          changes: since === state.cursor ? [] : pull(since),
          ...(live && state.devices.length > 1 ? { watch: true } : {}),
        })
      }
      case 'push': {
        // Do not overwrite an intervening revision. Clients merge and retry.
        if (body?.cursor !== state.cursor) return fail(409, 'stale')
        if (!validChanges(body.changes)) return fail(400, 'changes')
        const cursor = state.cursor + 1
        if (!commit({ ...state, cursor }, body.changes)) return fail(413, limitError)
        return ok({ cursor })
      }
      default:
        return fail(404, 'route')
    }
  }
  return { invite, request }
}
