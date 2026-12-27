import { useSyncExternalStore } from 'react'

// Capture the browser prompt before IndexedDB finishes opening. It can be used
// just once and only from a user gesture. The standalone file never registers.
const meta = document.querySelector('meta[name="review-sync"]')
export const hosted = meta?.content === 'v1' && ['https:', 'http:'].includes(location.protocol)
export const cloud = hosted && meta.dataset.service === 'cloud'
export const usb = hosted && meta.dataset.service === 'usb'
export const android = /Android/.test(navigator.userAgent)
export const edge = /Edg(?:A|iOS)?\//.test(navigator.userAgent)
export const localCloud = cloud && location.protocol === 'http:'
const release = document.querySelector('meta[name="review-release"]')?.content
const listeners = new Set()
const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const display = matchMedia('(display-mode: standalone)')
const enabled = hosted && window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window
let state = {
  cache: !hosted ? 'file' : !window.isSecureContext ? 'insecure' : !enabled ? 'unsupported' : 'loading',
  installed: Boolean(display.matches || navigator.standalone),
  canInstall: false,
  online: navigator.onLine,
  updated: false,
  checking: false,
  applying: false,
}
let registration, prompt
function update(changes) {
  if (Object.entries(changes).every(([key, value]) => state[key] === value)) return
  state = { ...state, ...changes }
  for (const callback of listeners) callback()
}
function message(worker, type) {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel()
    const timeout = setTimeout(() => {
      port1.close()
      reject(Error('未收到离线服务响应'))
    }, 15000)
    port1.onmessage = ({ data }) => {
      clearTimeout(timeout)
      port1.close()
      resolve(data)
    }
    worker.postMessage(type, [port2])
  })
}
async function inspect(repair = false) {
  const active = registration?.active
  if (!active || active.state !== 'activated') return
  try {
    const info = await message(active, repair ? 'review-repair' : 'review-status')
    if (active === registration.active)
      update({
        cache: info.ready ? 'ready' : 'missing',
        updated: !!registration.waiting || (!!info.release && info.release !== release),
      })
  } catch {
    update({ cache: 'missing' })
  }
}
function observe(worker) {
  if (!worker) return
  function changed() {
    if (worker.state === 'activated') inspect()
    if (worker.state === 'installed' && registration.active) update({ updated: true })
    if (worker.state === 'redundant' && !registration.active) update({ cache: 'missing' })
  }
  worker.addEventListener('statechange', changed)
  changed()
}
async function register() {
  registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
  registration.addEventListener('updatefound', () => observe(registration.installing))
  observe(registration.installing)
  observe(registration.waiting)
  observe(registration.active)
  if (!registration.active && !registration.waiting && !registration.installing)
    update({ cache: 'missing' })
}

if (hosted) {
  window.addEventListener('online', () => update({ online: true }))
  window.addEventListener('offline', () => update({ online: false }))
}
if (enabled) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    prompt = event
    update({ canInstall: true })
  })
  window.addEventListener('appinstalled', () => {
    prompt = null
    update({ installed: true, canInstall: false })
  })
  display.addEventListener('change', () =>
    update({ installed: display.matches || !!navigator.standalone }),
  )
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (state.applying) location.reload()
    else inspect()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) inspect()
  })
  register().catch(() => update({ cache: 'missing' }))
}
export function useInstall() {
  return useSyncExternalStore(subscribe, () => state)
}

export async function promptInstall() {
  if (!prompt) return
  const pending = prompt
  prompt = null
  update({ canInstall: false })
  await pending.prompt()
  return (await pending.userChoice).outcome
}

function waitForInstall(worker, hasPrevious) {
  return new Promise((resolve) => {
    const timer = setTimeout(done, 28000)
    function done() {
      clearTimeout(timer)
      worker.removeEventListener('statechange', progress)
      resolve(worker.state)
    }
    function progress() {
      if (
        worker.state === 'redundant' ||
        worker.state === 'activated' ||
        (hasPrevious && worker.state === 'installed')
      )
        done()
    }
    worker.addEventListener('statechange', progress)
    progress()
  })
}
export async function checkUpdate() {
  if (!enabled || state.checking) return
  update({ checking: true })
  try {
    // A failed first install leaves a detached registration. Its update()
    // cannot retry the installation; the browser needs a fresh register().
    if (!registration?.active && !registration?.installing) {
      await register()
    } else if (!registration.installing) await registration.update()
    const preparing =
      registration.installing ||
      (registration.active?.state === 'activating' ? registration.active : null)
    if (preparing) {
      const result = await waitForInstall(preparing, !!registration.active)
      if (result === 'redundant') return '下载未完成，请检查连接后重试'
    }
    if (state.cache === 'missing' && !registration.waiting) await inspect(true)
    else await inspect()
    return state.updated
      ? '新版已就绪'
      : registration.installing
        ? '正在准备离线资源'
        : state.cache === 'ready'
          ? '当前已是最新版本'
          : '请检查网络与浏览器存储空间'
  } finally {
    update({ checking: false })
  }
}

// Only the window that explicitly requested the upgrade will reload.
export function applyUpdate() {
  if (!state.updated || state.applying) return
  update({ applying: true })
  if (registration?.waiting) {
    registration.waiting.postMessage('review-activate')
    setTimeout(() => update({ applying: false }), 8000)
  } else location.reload()
}
