import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { lanHosts, reviewServer } from './http.mjs'
import { connectAndroid } from './android.mjs'

const usb = process.argv.includes('--usb')
const port = usb ? 3580 : Number(process.env.PORT || 3579)
const publicUrl = process.env.REVIEW_ORIGIN
const lan = process.argv.includes('--lan') && !publicUrl
if (usb && (lan || publicUrl)) {
  console.error('USB 测试只使用本机地址，不能同时启用局域网或 REVIEW_ORIGIN。')
  process.exit(1)
}
const hosts = lan ? lanHosts() : []
const root = process.env.REVIEW_DATA_DIR || join(homedir(), '.final-review-site')
const directory = usb ? join(root, 'android-test') : root
const entry = new URL('../dist/index.html', import.meta.url)
if (!existsSync(entry)) {
  console.error('未找到 dist/index.html。请先构建项目，或重新解压完整的同步版。')
  process.exit(1)
}
const html = readFileSync(entry, 'utf8')
const { http, invite, shutdown } = reviewServer({ html, directory, hosts, publicUrl, usb })
http.on('error', (e) => {
  console.error(
    e.code === 'EADDRINUSE' ? '端口已被占用，请检查是否已启动同步服务。' : '启动失败 ' + e.message,
  )
  process.exitCode = 1
})
function showPin() {
  const { code } = invite()
  console.log('一次性配对码  ' + code.slice(0, 4) + ' ' + code.slice(4) + '   （5 分钟内有效）')
}
// In HTTPS mode the reverse proxy normally runs on the same host. The optional
// container bind must only be reachable from the TLS terminator.
const bind = lan || (publicUrl && process.env.REVIEW_BIND === '0.0.0.0') ? '0.0.0.0' : '127.0.0.1'
http.listen(port, bind, () => {
  const active = http.address().port
  let disconnect,
    input,
    stopping = false
  function stop() {
    if (stopping) return
    stopping = true
    input?.close()
    shutdown()
    disconnect?.()
  }
  if (usb) {
    try {
      disconnect = connectAndroid(active)
      process.once('exit', disconnect)
    } catch (e) {
      console.error(e.message)
      process.exitCode = 1
      shutdown()
      return
    }
    console.log('\n期末复习 · Android USB 自检\n')
    console.log('保持 USB 连接，电脑、手机在正常浏览窗口中打开同一地址。')
    console.log('打开  http://127.0.0.1:' + active + '/')
    console.log('使用独立测试目录。请用内置题目测试，不用导入私人备份。')
    console.log('手机在「我的 → 设备自检」试滑和测速。测试结束按 Ctrl+C，关闭 USB 调试。')
  } else {
    console.log('\n期末复习 · 个人同步服务\n')
    console.log('打开  ' + (publicUrl || 'http://localhost:' + active + '/'))
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  if (lan) {
    console.log('仅在受信任的家庭网络内使用，局域网 HTTP 连接未加密。')
    for (const host of hosts) console.log('手机  http://' + host + ':' + active + '/')
    if (!hosts.length) console.log('未检测到局域网地址，请连接同一 Wi-Fi 后重新启动。')
  }
  console.log('数据目录  ' + directory)
  console.log('首次打开后，在「我的 → 设备同步」输入配对码。已配对设备可以邀请其他设备。\n')
  showPin()
  if (process.stdin.isTTY) {
    console.log('按回车生成新配对码，按 Ctrl+C 停止服务。')
    input = createInterface({ input: process.stdin, output: process.stdout })
    input.on('line', showPin)
    input.on('SIGINT', stop)
  }
})
