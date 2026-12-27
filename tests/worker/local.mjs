import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { newInvitation } from '../../server/protocol.mjs'

const cwd = fileURLToPath(new URL('../../cloud/', import.meta.url))
// Start the pinned local Workers runtime with real, isolated SQLite storage.
// Never use a developer's credentials, production bindings, or local study data.
export function localWorker() {
  const dir = join(cwd, '.wrangler')
  mkdirSync(dir, { recursive: true })
  const root = mkdtempSync(join(dir, 'review-test-'))
  const vars = join(root, 'test.env')
  const invitation = newInvitation()
  writeFileSync(vars, 'REVIEW_INVITE=' + invitation.secret + '\n', { mode: 0o600 })
  let program
  async function start() {
    const args = [
      'node_modules/wrangler/bin/wrangler.js',
      'dev',
      '--local',
      '--ip',
      '127.0.0.1',
      '--port',
      '0',
      '--inspector-port',
      '0',
      '--no-show-interactive-dev-session',
      '--persist-to',
      root,
      '--env-file',
      vars,
    ]
    program = spawn(process.execPath, args, {
      cwd,
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: 'false',
        WRANGLER_HIDE_BANNER: 'true',
        NO_COLOR: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    const collect = (chunk) => {
      output = (output + chunk).slice(-4500)
    }
    program.stdout.on('data', collect)
    program.stderr.on('data', collect)
    for (let i = 0; i < 300 && program.exitCode === null; i++) {
      const url = output.match(/Ready on (http:\/\/(?:127\.0\.0\.1|localhost):\d+)/)?.[1]
      if (url) return url
      await delay(100)
    }
    throw Error('Local Worker could not start\n' + output.replaceAll(invitation.secret, '[private]'))
  }
  async function stop() {
    if (program && program.exitCode === null && program.signalCode === null) {
      const exit = once(program, 'exit')
      program.kill('SIGTERM')
      await exit
    }
  }
  return {
    start,
    stop,
    code: invitation.code,
    async dispose() {
      await stop()
      rmSync(root, { recursive: true, force: true })
    },
  }
}
