import { spawnSync } from 'node:child_process'
import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { newInvitation, pinLifetime } from '../server/protocol.mjs'

const cwd = fileURLToPath(new URL('.', import.meta.url))
const cli = join(cwd, 'node_modules/wrangler/bin/wrangler.js')
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' }
function run(args, input) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    env,
    input,
    stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error('Wrangler 未完成操作，请检查上方输出及 Cloudflare 登录状态。')
}

async function choose() {
  const ui = createInterface({ input: process.stdin, output: process.stdout })
  try {
    console.log('\n期末复习站 · 个人云端\n')
    console.log('1  发布或更新到自己的 Cloudflare 账户')
    console.log('2  为已发布的站点重新生成一次性配对码')
    console.log('3  仅在本机检查部署包')
    console.log('网页和内置题目会公开，私人题库和进度需授权后才能访问。同名服务会被更新。')
    const choice = await ui.question('输入选项并按回车，直接回车退出  ')
    return { 1: 'deploy', 2: 'pair', 3: 'check' }[choice.trim()]
  } finally {
    ui.close()
  }
}
function printInvitation(invite, started) {
  const left = Math.floor((started + pinLifetime - Date.now()) / 1000)
  if (left <= 15) {
    console.log('配对码即将过期，请重新运行并选 2 生成新码。')
    return
  }
  console.log('\n在已发布的网址选择「我的 → 设备同步」。')
  console.log(
    '一次性配对码  ' + invite.code.slice(0, 4) + ' ' + invite.code.slice(4) + '  剩余 ' + left + ' 秒',
  )
  console.log('请勿转发。其他设备可通过「添加设备」配对。')
}

async function main() {
  const action = process.argv[2] || (await choose())
  if (!action) return
  if (!['check', 'dev', 'pair', 'deploy'].includes(action))
    throw Error('请选择 check、dev、deploy 或 pair。')
  if (!existsSync(cli)) throw Error('请先在 cloud 目录运行 npm ci，或使用发布包里的云端启动脚本。')
  if (action !== 'pair') await import('./build.mjs')
  if (action === 'dev') {
    const invite = newInvitation()
    const file = join(cwd, '.invite-' + randomUUID() + '.env')
    writeFileSync(file, 'REVIEW_INVITE=' + invite.secret + '\n', { mode: 0o600, flag: 'wx' })
    try {
      console.log('仅在本机有效的调试配对码  ' + invite.code + '  （5 分钟有效）')
      run(['dev', '--local', '--env-file', file])
    } finally {
      unlinkSync(file)
    }
    return
  }
  const started = Date.now()
  const invite = newInvitation(started)
  if (action === 'pair') {
    run(['secret', 'put', 'REVIEW_INVITE'], invite.secret + '\n')
  } else {
    // A short-lived digest only. Never include its file in the static assets.
    const file = join(cwd, '.invite-' + randomUUID() + '.json')
    writeFileSync(file, JSON.stringify({ REVIEW_INVITE: invite.secret }), { mode: 0o600, flag: 'wx' })
    try {
      run(['deploy', '--secrets-file', file, ...(action === 'check' ? ['--dry-run'] : [])])
    } finally {
      unlinkSync(file)
    }
    if (action === 'check') {
      console.log('本地检查通过，未上传任何内容。')
      return
    }
  }
  printInvitation(invite, started)
}
main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
