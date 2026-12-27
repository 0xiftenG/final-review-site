import {
  ChevronRight,
  CheckCircle2,
  CloudOff,
  Download,
  EllipsisVertical,
  MonitorSmartphone,
  RefreshCw,
  Share,
  WifiOff,
} from 'lucide-react'
import { toast } from 'sonner'
import { useReview } from '../useReview.js'
import {
  applyUpdate,
  checkUpdate,
  cloud,
  localCloud,
  hosted,
  usb,
  android,
  edge,
  promptInstall,
  useInstall,
} from './install.js'
import './app.css'

const statuses = {
  ready: '可离线打开',
  loading: '正在准备离线资源',
  missing: '离线资源未就绪',
  unsupported: '当前浏览器不支持离线安装',
  insecure: '离线安装需要 HTTPS',
}
const ios =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
function AppIcon() {
  return <img width="56" height="56" alt="" src="/icon-192.png" className="installIcon" />
}
export function AppCard() {
  const app = useInstall()
  const { setDialog } = useReview()
  if (!hosted) return null
  return (
    <button className="card installCard" aria-label="安装与离线" onClick={() => setDialog('app')}>
      <AppIcon />
      <span>
        <b>{app.installed ? '期末复习站' : '安装到桌面'}</b>
        <small>{app.updated ? '有新版本可用' : statuses[app.cache]}</small>
      </span>
      {app.updated || (app.canInstall && !app.installed) ? (
        <em>{app.updated ? '更新' : '安装'}</em>
      ) : (
        <ChevronRight />
      )}
    </button>
  )
}
function Instructions() {
  if (ios)
    return (
      <p>
        <Share /> 在 Safari
        中点「分享」，选择「添加到主屏幕」，再点「添加」。若主屏幕版进度为空，请在新窗口中重新配对。
      </p>
    )
  if (android && edge)
    return (
      <p>
        <EllipsisVertical /> 在 Edge
        菜单中找「添加到手机」或「添加到主屏幕」，按提示安装。不同版本的菜单名称可能略有不同。
      </p>
    )
  if (android)
    return (
      <p>
        <EllipsisVertical /> 在 Chrome
        菜单中选择「安装应用」或「添加到主屏幕」。若只有快捷方式，请先检查上方离线状态。微信内请先选择「在浏览器打开」。
      </p>
    )
  return (
    <p>
      <MonitorSmartphone /> 在 Chrome 或 Edge 地址栏点安装图标，或在浏览器菜单中选择「安装应用」。Mac 的
      Safari 可选择「文件 → 添加到程序坞」。
    </p>
  )
}

export function AppPanel() {
  const app = useInstall()
  const { sync, setDialog, readyToReload } = useReview()
  const available = app.cache === 'ready'
  const supported = ['ready', 'missing', 'loading'].includes(app.cache)
  const Icon = available ? CheckCircle2 : app.cache === 'loading' ? RefreshCw : CloudOff
  async function install() {
    try {
      if ((await promptInstall()) === 'accepted') toast.success('已提交安装请求')
    } catch {
      toast('请使用浏览器菜单安装')
    }
  }
  async function check() {
    try {
      const result = await checkUpdate()
      if (result) toast(result)
    } catch {
      toast('暂时无法连接，请联网后重试')
    }
  }
  function upgrade() {
    if (!readyToReload()) return toast('请等本机进度保存完成后再更新')
    applyUpdate()
  }
  return (
    <div className="installSheet">
      <div className="appTitle">
        <AppIcon />
        <div>
          <h3>期末复习站</h3>
          <small>
            {usb ? 'USB 真机测试' : localCloud ? '云端本机测试' : cloud ? '个人云端版' : '个人同步版'} ·
            V0.7
            {app.installed ? ' · 已安装' : ''}
          </small>
        </div>
      </div>
      <section className={'installStatus ' + (available ? 'ready' : '')} role="status">
        <Icon aria-hidden="true" />
        <div>
          <b>{statuses[app.cache]}</b>
          <small>
            {
              {
                ready: '断网也能重新打开，题库和进度保存在此浏览器。',
                loading: '请保持页面打开，首次准备完成后即可离线练习。',
                missing: '请留出存储空间并联网重试。现有的练习记录仍由浏览器单独保存。',
                insecure:
                  '局域网 HTTP 可以同步。要测试离线重开，请用电脑上的 Android USB 测试脚本，或打开 HTTPS 站点。',
                unsupported: '请用新版 Chrome、Edge 或 Safari 的普通窗口打开。',
              }[app.cache]
            }
          </small>
        </div>
      </section>
      {!app.online && (
        <small className="appOffline">
          <WifiOff />
          设备当前离线
        </small>
      )}
      {supported &&
        !app.installed &&
        (app.canInstall ? (
          <button className="primary" onClick={install}>
            <Download />
            安装到桌面
          </button>
        ) : (
          <Instructions />
        ))}
      <div className="installNote">
        <h3>{sync.connected ? '换设备接着练' : '跨设备同步'}</h3>
        <p>
          {sync.connected
            ? '联网后会自动补传，关闭前可在「设备同步」检查状态。'
            : '安装只会保存这台设备的离线页面。配对后，题库和进度才会自动同步。'}
        </p>
        <button className="text" onClick={() => setDialog('sync')}>
          设备同步
          <ChevronRight />
        </button>
      </div>
      {app.updated ? (
        <button
          className="primary"
          disabled={app.applying || ['syncing', 'pending'].includes(sync.phase)}
          onClick={upgrade}
        >
          <RefreshCw />
          {app.applying ? '正在更新…' : '更新并重新打开'}
        </button>
      ) : (
        supported && (
          <button disabled={app.checking || !app.online} onClick={check}>
            <RefreshCw />
            {app.checking ? '正在检查…' : app.cache === 'missing' ? '重新准备离线资源' : '检查更新'}
          </button>
        )
      )}
      <small>清除网站数据可能移除离线页面和本机进度。请定期在「进度备份」里导出 JSON。</small>
    </div>
  )
}
