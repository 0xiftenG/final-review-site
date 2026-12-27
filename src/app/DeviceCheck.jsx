import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Gauge,
  HardDrive,
  Monitor,
  RefreshCw,
  Smartphone,
  WifiOff,
} from 'lucide-react'
import { useReview } from '../useReview.js'
import { android, cloud, edge, hosted, localCloud, usb, useInstall } from './install.js'
import { useDirection, usePageSwipe } from './gestures.js'
import './check.css'

function Environment() {
  const { mode, warning, setDialog } = useReview()
  const app = useInstall()
  const Icon = android ? Smartphone : Monitor
  const service = usb
    ? 'USB 真机测试'
    : localCloud
      ? '云端本机测试'
      : cloud
        ? '个人云端'
        : !hosted
          ? '单文件离线版'
          : window.isSecureContext
            ? '个人同步版'
            : '局域网同步'
  const browser = edge
    ? 'Edge'
    : /Chrome\//.test(navigator.userAgent) && !/; wv\)|MicroMessenger|QQ\//.test(navigator.userAgent)
      ? 'Chrome'
      : '浏览器'
  const storage = warning
    ? '请备份进度'
    : mode === 'indexedDB'
      ? '本机数据库'
      : mode === 'localStorage'
        ? '备用存储'
        : '仅本次有效'
  const offline = {
    ready: '可离线打开',
    missing: '需要重新准备',
    loading: '正在准备',
    insecure: '需 HTTPS 或 USB',
    unsupported: '浏览器不支持',
  }
  return (
    <section className="checkEnvironment" aria-label="本机环境">
      <div>
        <Icon />
        <strong>
          {android ? 'Android · ' : ''}
          {browser}
        </strong>
        <small>{service}</small>
      </div>
      <div>
        <HardDrive />
        <span>进度保存</span>
        <small className={warning ? 'caution' : ''}>{storage}</small>
      </div>
      {hosted && (
        <button className="flat" onClick={() => setDialog('app')}>
          <WifiOff />
          <span>{app.installed ? '已安装' : '安装与离线'}</span>
          <small className={app.cache === 'ready' ? 'passed' : 'caution'}>{offline[app.cache]}</small>
          <ChevronRight />
        </button>
      )}
    </section>
  )
}

function SwipeCheck() {
  const [at, change] = useState(1)
  const [tested, mark] = useState(0)
  const direction = useDirection(at)
  const complete = tested === 3
  const drag = usePageSwipe(at, 3, (next) => {
    mark((old) => old | (next > at ? 1 : 2))
    change(next)
  })
  const message = complete
    ? '左右滑动正常'
    : at === 2 || (at === 1 && tested === 1)
      ? '向右滑，回到上一张'
      : at === 0 || (at === 1 && tested === 2)
        ? '向左滑，进入下一张'
        : '在此左右滑动'
  return (
    <section className="checkTouch">
      <div className="split">
        <h3>切题手势</h3>
        <small>{complete ? '已通过' : '样例不计成绩'}</small>
      </div>
      <div className="testTrack">
        <div key={at} className="testPage" data-direction={direction} {...drag}>
          <button aria-label="上一张样例" disabled={!at} onClick={() => change(at - 1)}>
            <ChevronLeft />
          </button>
          <div aria-live="polite">
            {complete ? <CheckCircle2 /> : <ArrowLeftRight />}
            <strong>{message}</strong>
            <span className="testDots" aria-label={'样例 ' + (at + 1) + ' / 3'}>
              {[0, 1, 2].map((i) => (
                <i key={i} data-active={i === at} />
              ))}
            </span>
          </div>
          <button aria-label="下一张样例" disabled={at === 2} onClick={() => change(at + 1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
    </section>
  )
}

function NetworkCheck() {
  const { sync, setDialog } = useReview()
  const [result, show] = useState(null)
  const current = useRef(null)
  const busy = result?.busy
  useEffect(() => () => current.current?.abort(), [])
  async function run() {
    if (current.current || !sync.client || !sync.connected) return
    const controller = new AbortController()
    const { signal } = controller
    current.current = controller
    show({ busy: true })
    let service
    try {
      const start = performance.now()
      const info = await sync.client.devices(signal)
      if (signal.aborted) return
      service = Math.max(1, Math.round(performance.now() - start))
      if (info.devices.length < 2) {
        show({ service, single: true })
        return
      }
      show({ service, busy: true })
      const sent = performance.now()
      const { received } = await sync.client.probe(signal)
      if (!signal.aborted)
        show({ service, peer: received ? Math.max(1, Math.round(performance.now() - sent)) : null })
    } catch (e) {
      if (!signal.aborted)
        show({ service, error: service ? '联测未完成，请确认两端都已更新到 V0.7。' : e.message })
    } finally {
      current.current = null
    }
  }
  const help = !sync.connected
    ? hosted
      ? '配对后可以检测两台设备之间的通信。'
      : '从同步服务的网址打开，配对后可以进行双端测速。'
    : busy
      ? '正在等待另一台设备回应…'
      : result?.error ||
        (result?.single
          ? '目前仅有这台设备。去「设备同步」添加手机或电脑。'
          : result?.peer
            ? '另一台设备已回应。这里测量通信往返时间，题库传输还与内容大小有关。'
            : result
              ? '服务可用，未收到其他设备的回应。请让两端保持前台并等到「已同步」后重试。'
              : '在另一台已配对设备上保持站点打开。联测只发送临时信号，不改动题库。')
  return (
    <section className="checkNetwork">
      <div className="split">
        <h3>双端测速</h3>
        <small>{sync.title}</small>
      </div>
      {sync.connected && (
        <div className="checkTimes" aria-live="polite">
          {[
            [result?.service, '服务往返'],
            [result?.peer, '双端往返'],
          ].map(([ms, label]) => (
            <div key={label}>
              <small>{label}</small>
              <b>
                {ms || '—'}
                {ms && <small> ms</small>}
              </b>
            </div>
          ))}
        </div>
      )}
      <p role="status">
        {result?.error && <CircleAlert />}
        {result?.peer && <Check />}
        {help}
      </p>
      {sync.connected ? (
        <button disabled={busy} className="primary" onClick={run}>
          {busy ? <RefreshCw /> : <Gauge />}
          {busy ? '正在检测…' : result ? '重新测速' : '开始测速'}
        </button>
      ) : (
        <button className="primary" onClick={() => setDialog('sync')}>
          设备同步 <ChevronRight />
        </button>
      )}
    </section>
  )
}

export default function DeviceCheck() {
  const { sync } = useReview()
  return (
    <div className="deviceCheck">
      <Environment />
      <SwipeCheck />
      <NetworkCheck key={sync.deviceId || 'unpaired'} />
    </div>
  )
}
