import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

// The user provides Google's official Platform Tools. Use an argument array
// throughout so spaces in an SDK directory are safe on Windows and macOS.
function adb(args) {
  const name = process.platform === 'win32' ? 'adb.exe' : 'adb'
  const file =
    [
      fileURLToPath(new URL('../platform-tools/', import.meta.url)),
      ...[process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT]
        .filter(Boolean)
        .map((root) => join(root, 'platform-tools')),
    ]
      .map((dir) => join(dir, name))
      .find((path) => existsSync(path)) || name
  const result = spawnSync(file, args, { encoding: 'utf8', windowsHide: true, timeout: 12000 })
  if (result.error?.code === 'ENOENT')
    throw Error('找不到 adb。请把官方 platform-tools 文件夹放到启动脚本旁，或将 adb 加入 PATH。')
  if (result.error || result.status !== 0) {
    if (/unauthorized/i.test(result.stderr)) throw Error('请解锁手机，确认本机的 USB 调试授权后重试。')
    if (args.includes('--no-rebind'))
      throw Error('手机端口转发失败。请确认没有重复运行。若上次被中断，请先拔线重连。')
    throw Error('请只连接一台 Android 手机，开启 USB 调试并确认授权。请使用能传输数据的 USB 线。')
  }
  return result.stdout.trim()
}

export function connectAndroid(port, run = adb) {
  // -d selects a single physical USB device, never a wireless device or emulator.
  const serial = run(['-d', 'get-serialno'])
  if (
    !serial ||
    serial === 'unknown' ||
    /\s/.test(serial) ||
    run(['-s', serial, 'get-state']) !== 'device'
  )
    throw Error('尚未连接可用的 Android 手机。请检查 USB 调试授权。')
  const command = ['-s', serial, 'reverse']
  const endpoint = 'tcp:' + port
  run([...command, '--no-rebind', endpoint, endpoint])
  let connected = true
  return () => {
    if (!connected) return
    connected = false
    try {
      const active = run([...command, '--list'])
        .split(/\r?\n/)
        .some((line) => {
          const [phone, computer] = line.trim().split(/\s+/).slice(-2)
          return phone === endpoint && computer === endpoint
        })
      if (active) run([...command, '--remove', endpoint])
    } catch {
      // Disconnecting the cable also removes the ADB mapping.
      console.log('若手机已断开，无需额外操作。结束测试后建议关闭 USB 调试。')
    }
  }
}
