import { useEffect, useRef, useState } from 'react'
import { OTPInput, REGEXP_ONLY_DIGITS } from 'input-otp'
import { QRCodeSVG } from 'qrcode.react'
import {
  ChevronRight,
  CloudCheck,
  Cloud,
  CloudOff,
  CloudSync,
  Download,
  KeyRound,
  Link2,
  MonitorSmartphone,
  Plus,
  RefreshCw,
  Smartphone,
  Wifi,
} from 'lucide-react'
import { useReview } from './useReview.js'
import { whenStr } from './review.js'
import { cloud, localCloud, usb, useInstall } from './app/install.js'

function SyncIcon({ sync }) {
  const Icon =
    sync.phase === 'synced'
      ? CloudCheck
      : ['offline', 'error'].includes(sync.phase)
        ? CloudOff
        : sync.connected
          ? CloudSync
          : MonitorSmartphone
  return <Icon aria-hidden="true" />
}

export function SyncBadge() {
  const { sync, setDialog } = useReview()
  const { online } = useInstall()
  if (['standalone', 'disabled', 'loading'].includes(sync.phase)) return null
  if (!online && !sync.connected)
    return (
      <button className="syncBadge offline" onClick={() => setDialog('app')}>
        <CloudOff />
        离线练习
      </button>
    )
  return (
    <button
      className={'syncBadge ' + sync.phase}
      aria-label={'设备同步 · ' + sync.title}
      onClick={() => setDialog('sync')}
    >
      <SyncIcon sync={sync} />
      {sync.connected ? sync.title : '配对'}
    </button>
  )
}

function Standalone({ disabled }) {
  const { setDialog } = useReview()
  return (
    <div className="syncPanel">
      <div className="syncIntro">
        <MonitorSmartphone />
        <h3>{disabled ? '当前浏览器无法启用同步' : '把进度带到另一台设备'}</h3>
      </div>
      {disabled ? (
        <p>同步依赖浏览器本机数据库，请使用允许保存网站数据的普通浏览窗口。</p>
      ) : (
        <>
          <p>当前页面只在本机保存。自动同步需要用浏览器打开同步服务提供的网址。</p>
          <ol className="syncSteps">
            <li>先将这里的进度导出为 JSON。</li>
            <li>在电脑上启动同步服务，或使用已部署的同步站点。用电脑打开服务网址，导入这份备份。</li>
            <li>在「我的 → 设备同步」输入服务提供的配对码，接着选择「添加设备」连接手机。</li>
          </ol>
        </>
      )}
      <button className="primary" onClick={() => setDialog('backup')}>
        打开进度备份
        <ChevronRight />
      </button>
    </div>
  )
}

function Pair({ sync }) {
  const [label, rename] = useState(
    /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? '我的手机' : '我的电脑',
  )
  const [code, setCode] = useState('')
  const pin = useRef(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function connect(e) {
    e.preventDefault()
    if (busy || !label.trim() || code.length !== 8) return
    setBusy(true)
    try {
      await sync.client.connect(code, label)
    } catch (err) {
      if (err.code === 'code') {
        setCode('')
        pin.current?.focus()
      }
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="syncPanel" onSubmit={connect}>
      <div className="syncIntro">
        <MonitorSmartphone />
        <h3>手机和电脑接着练</h3>
        <small>
          {cloud
            ? '输入部署个人云端站点时生成的配对码，或在已配对设备上选择「添加设备」。'
            : '输入同步服务启动时显示的配对码，或在已配对设备上选择「添加设备」。'}
        </small>
      </div>
      <label className="deviceName">
        本机名称
        <input
          value={label}
          maxLength={24}
          onChange={(e) => rename(e.target.value)}
          required
          placeholder="给设备起个名字"
        />
      </label>
      <label className="pinField">
        8 位配对码
        <OTPInput
          ref={pin}
          maxLength={8}
          value={code}
          onChange={(v) => {
            setCode(v)
            setError('')
          }}
          inputMode="numeric"
          pattern={REGEXP_ONLY_DIGITS}
          autoComplete="one-time-code"
          aria-label="8 位配对码"
          pasteTransformer={(s) => s.replace(/[\s-]/g, '')}
          pushPasswordManagerStrategy="none"
          render={({ slots }) => (
            <div className="pinSlots" aria-hidden="true">
              {slots.map((slot, i) => (
                <span key={i} className={slot.isActive ? 'focused' : ''}>
                  {slot.char}
                </span>
              ))}
            </div>
          )}
        />
      </label>
      {(error || sync.message) && <p role="alert">{error || sync.message}</p>}
      <small>
        {localCloud
          ? '本机测试模式，配对后的数据只写入本机模拟服务。'
          : cloud
            ? '配对后，题库、作答、收藏和草稿会上传到此站点的 Cloudflare 存储。请确认这是你信任的私人站点。'
            : '配对后会将本机题库、答题记录、收藏和草稿与这个服务自动合并。外观设置只保存在本机。'}
      </small>
      {usb && <small>USB 测试使用独立的同步数据。请勿导入私人备份。拔线后仍可在本机练习。</small>}
      {location.protocol === 'http:' && !usb && (
        <small className="syncWarning">当前连接使用 HTTP，仅在信任的本机或家庭网络中配对。</small>
      )}
      <button className="primary" disabled={busy || code.length !== 8 || !label.trim()} type="submit">
        <Link2 />
        {busy ? '正在连接…' : '配对并同步'}
      </button>
      {sync.hasRecovery && (
        <button type="button" onClick={sync.downloadRecovery}>
          <Download />
          导出合并前的备份
        </button>
      )}
    </form>
  )
}

function Invite({ data, links, close, refresh }) {
  const [link, choose] = useState(links[0])
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    const timeout = setTimeout(() => setExpired(true), data.ttl)
    return () => clearTimeout(timeout)
  }, [data])
  useEffect(() => {
    if (expired) return
    let disposed = false,
      running = false
    const id = setInterval(async () => {
      if (running || document.hidden) return
      running = true
      try {
        const list = await refresh()
        if (!disposed && list.devices.some((d) => !data.existing.includes(d.id))) close()
      } catch {
      } finally {
        running = false
      }
    }, 3500)
    return () => {
      disposed = true
      clearInterval(id)
    }
  }, [data, expired])
  return (
    <div className="syncPanel invite">
      <div className="syncIntro">
        <h3>{localCloud ? '换一个浏览器打开' : '在另一台设备上打开'}</h3>
        <small>
          {localCloud
            ? '此地址只供本机调试。在同一台电脑的另一个浏览器中打开下方网址。'
            : usb
              ? '手机保持 USB 连接，在 Chrome 或 Edge 打开下方本机地址。'
              : link.startsWith('http://')
                ? '连接同一个可信 Wi-Fi，扫码或输入下方网址。'
                : '扫码或在浏览器中输入下方网址。'}
        </small>
      </div>
      {!localCloud && (
        <QRCodeSVG
          className="inviteCode"
          title="同步网址二维码"
          value={link}
          size={158}
          marginSize={3}
        />
      )}
      {links.length > 1 ? (
        <select aria-label="选择同步地址" value={link} onChange={(e) => choose(e.target.value)}>
          {links.map((url) => (
            <option key={url}>{url}</option>
          ))}
        </select>
      ) : (
        <b className="inviteLink">{link}</b>
      )}
      <div className="invitePin">
        <small>
          <KeyRound />
          一次性配对码
        </small>
        <strong>{expired ? '已过期' : data.code.slice(0, 4) + ' ' + data.code.slice(4)}</strong>
        <small>5 分钟内有效，请勿转发</small>
      </div>
      <p>在「我的 → 设备同步」输入配对码。{!localCloud && '二维码仅包含网址。'}</p>
      <button onClick={close}>{expired ? '返回重新生成' : '完成'}</button>
    </div>
  )
}

function Usage({ value }) {
  const { bytes, limit } = value
  const used =
    bytes >= 1048576 ? (bytes / 1048576).toFixed(2) + ' MiB' : Math.ceil(bytes / 1024) + ' KiB'
  return (
    <div className="storageMeter">
      <div className="split">
        <small>同步数据</small>
        <small>
          {used} / {limit / 1048576} MiB
        </small>
      </div>
      <progress aria-label="同步数据已用容量" value={bytes} max={limit} />
      {bytes > limit * 0.85 && (
        <small className="syncWarning">可用空间不足 15%，请导出备份，整理不再使用的题库。</small>
      )}
    </div>
  )
}
function Connected({ sync }) {
  const { setDialog } = useReview()
  const [info, setInfo] = useState(null)
  const [code, setCode] = useState(null)
  const [removing, remove] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function refresh() {
    const info = await sync.client.devices()
    setInfo(info)
    return info
  }
  useEffect(() => {
    if (sync.phase !== 'syncing') refresh().catch(() => setInfo(null))
  }, [sync.client, sync.deviceId, sync.phase])
  async function perform(fn) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }
  function invite() {
    perform(async () => {
      const list = await refresh()
      if (
        !localCloud &&
        !usb &&
        list.links.every((link) => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(link))
      ) {
        throw Error('当前服务仅限本机。在电脑上以局域网模式启动，并让手机连接同一个 Wi-Fi。')
      }
      const data = await sync.client.invite()
      setCode({ ...data, existing: list.devices.map((d) => d.id) })
    })
  }
  if (code && info)
    return (
      <Invite
        data={code}
        links={info.links}
        refresh={refresh}
        close={() => {
          setCode(null)
          sync.client.run()
        }}
      />
    )
  if (removing) {
    const here = removing.id === sync.deviceId
    return (
      <div className="syncPanel">
        <h3>{removing.local ? '断开本机连接？' : '解除「' + removing.label + '」的配对？'}</h3>
        <p>
          {removing.local
            ? '服务暂时不可用。仅清除本机凭证，稍后可从其他设备移除原授权。'
            : '这台设备将停止同步，已保存在该设备和服务上的数据会保留。'}
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="buttonPair">
          <button onClick={() => remove(null)}>取消</button>
          <button
            className="destructive"
            disabled={busy}
            onClick={() =>
              perform(async () => {
                if (removing.local) await sync.client.forget()
                else await sync.client.revoke(removing.id)
                if (!here) await refresh()
                remove(null)
              })
            }
          >
            确认解除
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="syncPanel">
      <div className={'syncStatus ' + sync.phase} role="status">
        <SyncIcon sync={sync} />
        <div>
          <b>{sync.title}</b>
          <small>
            {sync.message ||
              (sync.updatedAt ? '上次检查 ' + whenStr(sync.updatedAt) : '正在检查同步记录')}
          </small>
        </div>
      </div>
      <div className="buttonPair">
        <button
          disabled={busy || sync.phase === 'syncing'}
          onClick={() => perform(() => sync.client.run())}
        >
          <RefreshCw />
          立即同步
        </button>
        <button className="primary" disabled={busy} onClick={invite}>
          <Plus />
          添加设备
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {info && (
        <div className="linkedDevices">
          <div className="split">
            <h3>已配对设备</h3>
            <button className="text" onClick={() => perform(refresh)}>
              刷新
            </button>
          </div>
          {info.devices.map((device) => (
            <div className="linkedDevice" key={device.id}>
              {/手机|Android|iPhone/i.test(device.label) ? <Smartphone /> : <MonitorSmartphone />}
              <div>
                <b>{device.label}</b>
                {device.id === sync.deviceId && <em>本机</em>}
                <small>配对于 {whenStr(device.pairedAt)}</small>
              </div>
              <button
                className="flat"
                aria-label={'解除配对 ' + device.label}
                onClick={() => {
                  remove(device)
                  setError('')
                }}
              >
                解除
              </button>
            </div>
          ))}
        </div>
      )}
      <small className="serverNote">
        {cloud ? <Cloud /> : <Wifi />}
        {location.host}
      </small>
      {info?.usage && <Usage value={info.usage} />}
      <button className="text testLink" onClick={() => setDialog('check')}>
        设备自检与双端测速 <ChevronRight />
      </button>
      <small>答题后自动同步。断网时继续保存在本机，下次连接时合并。删除题库或题目也会同步。</small>
      {sync.hasRecovery && (
        <button onClick={sync.downloadRecovery}>
          <Download />
          导出合并前的备份
        </button>
      )}
      {(!info || sync.phase === 'offline') && (
        <button className="flat" onClick={() => remove({ local: true, id: sync.deviceId })}>
          仅断开本机
        </button>
      )}
    </div>
  )
}

export function SyncPanel() {
  const { sync, warning } = useReview()
  if (warning || sync.phase === 'disabled' || (sync.phase === 'error' && !sync.connected))
    return <Standalone disabled />
  if (sync.phase === 'standalone') return <Standalone />
  if (sync.phase === 'loading' || !sync.client) return <p role="status">正在读取设备信息…</p>
  if (sync.connected) return <Connected sync={sync} />
  return <Pair sync={sync} />
}
