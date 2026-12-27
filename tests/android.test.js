import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connectAndroid } from '../server/android.mjs'
import { insidePage, horizontal, offset, pageStep, dockPosition } from '../src/app/movement.js'

test('USB 只给已授权的单台手机转发测试端口，退出时只解除自己的映射', () => {
  const commands = []
  const run = (args) => {
    commands.push(args)
    if (args.includes('get-serialno')) return 'phone-test'
    if (args.includes('get-state')) return 'device'
    if (args.includes('--list')) return 'UsbFfs tcp:3580 tcp:3580\nUsbFfs tcp:4400 tcp:4400'
    return ''
  }
  const close = connectAndroid(3580, run)
  close()
  close()
  assert.deepEqual(commands, [
    ['-d', 'get-serialno'],
    ['-s', 'phone-test', 'get-state'],
    ['-s', 'phone-test', 'reverse', '--no-rebind', 'tcp:3580', 'tcp:3580'],
    ['-s', 'phone-test', 'reverse', '--list'],
    ['-s', 'phone-test', 'reverse', '--remove', 'tcp:3580'],
  ])
})

test('手机未授权、多台设备或端口冲突时停止，避免覆盖既有转发', () => {
  for (const [serial, state] of [
    ['unknown', 'device'],
    ['a\nb', 'device'],
    ['phone', 'unauthorized'],
  ]) {
    const seen = []
    assert.throws(
      () =>
        connectAndroid(3580, (args) => {
          seen.push(...args)
          return args.includes('get-serialno') ? serial : state
        }),
      /授权/,
    )
    assert.ok(!seen.includes('reverse'))
  }
  const commands = []
  const run = (args) => {
    commands.push(...args)
    if (args.includes('get-serialno')) return 'phone-test'
    if (args.includes('get-state')) return 'device'
    if (args.includes('--list')) return 'UsbFfs tcp:3580 tcp:6000'
    return ''
  }
  connectAndroid(3580, run)()
  assert.ok(!commands.includes('--remove'))
  assert.throws(
    () =>
      connectAndroid(3580, (args) => {
        if (args.includes('--no-rebind')) throw Error('端口已占用')
        return run(args)
      }),
    /占用/,
  )
  assert.ok(!commands.includes('--remove'))
})

test('手势尊重系统边缘、方向和速度，首尾越界的阻力更大', () => {
  for (const width of [320, 390, 430, 768]) {
    assert.equal(insidePage(29, width), false)
    assert.equal(insidePage(width - 29, width), false)
    assert.equal(insidePage(80, width), true)
    assert.equal(pageStep(90, 8, 450, width), -1)
    assert.equal(pageStep(-90, 8, 450, width), 1)
    assert.equal(pageStep(-37, 0, 45, width), 1)
    assert.equal(pageStep(-37, 0, 250, width), 0)
    assert.equal(pageStep(-120, 95, 125, width), 0)
    assert.equal(pageStep(16, 0, 12, width), 0)
    assert.ok(offset(200, width, true) < 25)
    assert.ok(offset(200, width, false) > offset(200, width, true))
    assert.equal(offset(-100, width, false), -offset(100, width, false))
  }
  assert.equal(horizontal(8, 1), false)
  assert.equal(horizontal(30, 80), false)
  assert.equal(dockPosition(-10, 15, 80, 4), 0)
  assert.equal(dockPosition(135, 15, 80, 4), 1)
  assert.equal(dockPosition(450, 15, 80, 4), 3)
})
