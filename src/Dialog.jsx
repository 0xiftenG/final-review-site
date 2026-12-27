import { useLayoutEffect, useRef, useState } from 'react'
import { peek } from './review.js'
import { backupData, downloadJson, mergeBackup, readBackup } from './backup.js'
import { BankEditor, QuestionEditor } from './Editors.jsx'
import Import from './Import.jsx'
import { useReview } from './useReview.js'
import Drill from './Drill.jsx'
import Lesson from './Lesson.jsx'

import { QuestionList } from './Overview.jsx'
import { Feedback } from './Question.jsx'
import { useSheetDrag } from './app/gestures.js'
import Stats from './Stats.jsx'
import { SyncPanel } from './SyncPanel.jsx'
import { AppPanel } from './app/AppPanel.jsx'
import DeviceCheck from './app/DeviceCheck.jsx'
function Finish() {
  const { session, db, navigate, setDialog } = useReview()
  const { ids, renew } = session
  const done = ids.filter((n) => peek(db, n).runs && !renew.includes(n))
  const bad = done.filter((n) => !peek(db, n).last),
    left = ids.filter((n) => !done.includes(n))
  function repeat(subset) {
    navigate({ ...db, session: { ...session, ids: subset, at: 0, renew: subset } })
  }
  return (
    <>
      <p>
        题单共 {ids.length} 题，已练 {done.length} 题，最近答对 {done.length - bad.length} 题，待订正{' '}
        {bad.length} 题。
      </p>
      <p className="hint">
        按题单内每题最近一次作答统计，未重新开始的历史记录也会保留。重练时历史正确率不会被清零。
      </p>
      <div className="row flow">
        {left.length > 0 && (
          <button className="primary" onClick={() => repeat(left)}>
            练剩余 {left.length} 题
          </button>
        )}
        {bad.length > 0 && <button onClick={() => repeat(bad)}>重练这 {bad.length} 道错题</button>}
        <button onClick={() => repeat(ids)}>重练本轮</button>
        <button className="flat" onClick={() => setDialog('stats')}>
          复习分析
        </button>
      </div>
    </>
  )
}

function Backup() {
  const { library, restore, sync } = useReview()
  const [loaded, setLoaded] = useState(null)
  const [error, setError] = useState('')
  const file = useRef(null)
  function download() {
    downloadJson(backupData(library), '期末复习-全部题库与进度-' + new Date().toISOString().slice(0, 10))
  }
  async function load(event) {
    const f = event.target.files[0]
    if (!f) return
    event.target.value = ''
    try {
      if (f.size > 64 * 1024 * 1024) throw Error('备份文件超过 64 MB')
      const data = readBackup(JSON.parse((await f.text()).replace(/^\uFEFF/, '')))
      mergeBackup(library, data)
      setLoaded(data)
    } catch (e) {
      setError(e instanceof SyntaxError ? 'JSON 格式有误' : e.message)
    }
  }
  if (error)
    return (
      <>
        <p role="alert">无法导入。{error}。当前进度已保留。</p>
        <button onClick={() => setError('')}>返回</button>
      </>
    )
  if (loaded)
    return (
      <div className="editor">
        <h3>确认导入进度</h3>
        {sync.connected && (
          <p className="syncWarning">本机已配对，恢复结果也会同步到其他设备。请先核对备份内容。</p>
        )}
        <div className="restoreBanks">
          {loaded.banks.map((b) => {
            const done = Object.values(b.progress.rows).filter((row) => row.runs).length
            const existing = library.banks.find((item) => item.id === b.id)
            return (
              <div key={b.id}>
                <b>{b.name}</b>
                <small>
                  {existing ? '替换本机的「' + existing.name + '」' : '新增题库'} · 已练 {done} 题 · 明细{' '}
                  {b.attempts.length} 条
                </small>
              </div>
            )
          })}
        </div>
        <p>将替换以上已有题库的题目、进度和答题明细。本机其他题库保持不变。建议先导出备份。</p>
        <button onClick={download}>先备份本机数据</button>
        <div className="buttonPair">
          <button onClick={() => setLoaded(null)}>取消</button>
          <button data-act="applyimport" className="primary" onClick={() => restore(loaded)}>
            确认替换进度
          </button>
        </div>
      </div>
    )
  return (
    <>
      <p>本机共 {library.banks.length} 个题库。换设备、移动文件或清理浏览器前，请先导出进度。</p>
      <p className="hint">
        完整备份包括自建题目、作答明细、草稿、错题、收藏、题单、考试日期、变式和教学进度。旧版 JSON
        仅恢复计算机网络基础，仍保留的作答会按官方答案重新核对。
      </p>
      <div className="row flow">
        <button className="primary" data-act="export" onClick={download}>
          导出进度 JSON
        </button>
        <button data-act="import" onClick={() => file.current.click()}>
          导入进度
        </button>
        <input
          id="restore"
          type="file"
          hidden
          accept="application/json,.json"
          ref={file}
          onChange={load}
        />
      </div>
      <hr className="rule" />
      <p className="hint">
        {sync.connected
          ? '已开启设备同步。导入后的更改也会同步，备份文件不含设备配对凭证。'
          : '当前未开启同步。跨设备时可手动导入进度，导入前会列出将替换的题库。'}
        备份包含你的答案，请妥善保管。
      </p>
    </>
  )
}

function Zoom() {
  const { q } = useReview()
  return (
    <>
      <div className="zoom">
        <img src={q.image} alt="原题网络拓扑图" />
      </div>
      <p className="hint">{q.topo}</p>
    </>
  )
}

const contents = {
  app: AppPanel,
  check: DeviceCheck,
  sync: SyncPanel,
  create: BankEditor,
  manage: BankEditor,
  question: QuestionEditor,
  import: Import,
  list: QuestionList,
  feedback: Feedback,
  stats: Stats,
  finish: Finish,
  backup: Backup,
  drill: Drill,
  learn: Lesson,
  zoom: Zoom,
}
export default function Dialog() {
  const { dialog, setDialog, q, session, jump, editingId } = useReview()
  const ref = useRef(null)
  const Content = contents[dialog]
  const drag = useSheetDrag(dialog, () => setDialog(null))
  const titles = {
    app: '安装与离线',
    check: '设备自检',
    sync: '设备同步',
    create: '新建题库',
    manage: '管理题库',
    question: editingId ? '编辑第 ' + editingId + ' 题' : '手动录题',
    import: '导入题目',
    list: '题单与筛选',
    feedback: '答案解析',
    stats: '复习分析',
    backup: '进度备份',
    finish: '本轮题单概览',
    learn: '零基础教学',
    drill: '第 ' + q?.id + ' 题 · 举一反三',
    zoom: q?.title + ' · 第 ' + q?.id + ' 题',
  }
  useLayoutEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  useLayoutEffect(() => {
    ref.current.scrollTop = 0
  }, [dialog])
  return (
    <dialog
      ref={ref}
      id="dialog"
      aria-labelledby="dtitle"
      className={['drill', 'zoom', 'learn'].includes(dialog) ? 'big' : ''}
      onCancel={(e) => {
        e.preventDefault()
        setDialog(null)
      }}
    >
      <div className="split cap" {...drag}>
        <h2 id="dtitle">{titles[dialog]}</h2>
        <button
          className="flat square"
          data-act="close"
          aria-label="关闭"
          onClick={() => setDialog(null)}
        >
          ✕
        </button>
      </div>
      <div id="dialogBody">
        <Content key={dialog} />
        {dialog === 'feedback' &&
          (session.at + 1 < session.ids.length ? (
            <button className="primary advance" onClick={() => jump(session.at + 1)}>
              下一题
            </button>
          ) : (
            <button className="primary advance" onClick={() => setDialog('finish')}>
              本轮小结
            </button>
          ))}
      </div>
    </dialog>
  )
}
