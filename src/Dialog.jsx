import { useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { all, peek, topics, take, unpack } from './review.js'
import { useReview } from './useReview.js'
import Drill from './Drill.jsx'
import Lesson from './Lesson.jsx'

function Stats() {
  const { db, setDb, start, setDialog } = useReview()
  const done = all.filter((n) => peek(db, n).runs)
  const tries = done.reduce((sum, n) => sum + peek(db, n).runs, 0)
  const hits = done.reduce((sum, n) => sum + peek(db, n).hits, 0)
  const [exam, setExam] = useState(db.exam)
  function save(date) {
    setDb({ ...db, exam: date })
    setDialog(null)
    toast(date ? '已设置考试日期 ' + date : '已取消考试日期')
  }
  return (
    <>
      <p>
        已练 <b>{done.length}</b> 题，最近答对 <b>{done.filter((n) => peek(db, n).last).length}</b>{' '}
        题。累计提交 {tries} 次，
        {tries
          ? '按练习记录计算，正确率 ' + Math.round((hits * 100) / tries) + '%。'
          : '开始作答后可查看正确率。'}
      </p>
      <div className="summaryline mini">
        <span>考点 · 点名称练习</span>
        <span className="track" style={{ background: 'none' }} />
        <span>已练 / 共</span>
        <span>待订正</span>
      </div>
      {topics.map((topic) => {
        const ids = all.filter((n) => take(n).topic === topic),
          tried = ids.filter((n) => peek(db, n).runs),
          wrong = tried.filter((n) => !peek(db, n).last)
        return (
          <div className="summaryline" key={topic}>
            <button className="flat" data-act="topic" onClick={() => start({ topic })}>
              {topic}
            </button>
            <div className="track">
              <i style={{ width: (100 * tried.length) / ids.length + '%' }} />
            </div>
            <span style={{ textAlign: 'center' }}>
              {tried.length} / {ids.length}
            </span>
            <button
              className="text"
              data-act="topicwrong"
              disabled={!wrong.length}
              onClick={() => start({ topic, scope: 'wrong' })}
            >
              {wrong.length}
            </button>
          </div>
        )
      })}
      <hr className="rule" />
      <h3>考前复习</h3>
      <p className="hint">
        答错后 10 分钟再练，连续答对后按 1、3、7、14、30
        天复习。选填考试日期后，较晚的复习会提前到考前一天上午 9 点。这里仅生成本地题单，不发送通知。
      </p>
      <div className="row flow">
        <input
          type="date"
          id="exam"
          aria-label="考试日期"
          value={exam}
          onChange={(e) => setExam(e.target.value)}
        />
        <button data-act="setdate" className="primary" onClick={() => save(exam)}>
          保存日期
        </button>
        <button className="flat" data-act="nodate" onClick={() => save('')}>
          取消日期
        </button>
      </div>
      <p className="mini" style={{ marginTop: 12 }}>
        标为「核对重点」的题目可能受教材、题干或设备版本影响。复习统计仅供练习参考。
      </p>
    </>
  )
}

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
  const { db, restore } = useReview()
  const [loaded, setLoaded] = useState(null)
  const [error, setError] = useState(false)
  const file = useRef(null)
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = '计算机网络基础-官方核对版进度-' + new Date().toISOString().slice(0, 10) + '.json'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1200)
  }
  async function load(event) {
    const f = event.target.files[0]
    if (!f) return
    event.target.value = ''
    try {
      if (f.size > 2500000) throw Error('备份文件过大')
      setLoaded(unpack(JSON.parse(await f.text())))
    } catch {
      setError(true)
    }
  }
  if (error)
    return (
      <>
        <p role="alert">无法导入。请选择本练习页导出的进度 JSON。当前进度已保留。</p>
        <button onClick={() => setError(false)}>返回</button>
      </>
    )
  if (loaded)
    return (
      <>
        <h3>确认导入进度</h3>
        <p>
          备份含 {Object.values(loaded.rows).filter((r) => r.runs).length} 道已练原题，另有{' '}
          {Object.keys(loaded.lessons?.entries || {}).length} 节教学记录、
          {Object.keys(loaded.drills).length}{' '}
          道变式记录。继续将替换本机的刷题和教学进度，建议先导出原进度。
        </p>
        <div className="row">
          <button data-act="applyimport" className="primary" onClick={() => restore(loaded)}>
            确认替换进度
          </button>
          <button onClick={() => setLoaded(null)}>取消</button>
        </div>
      </>
    )
  return (
    <>
      <p>同一浏览器、同一网址通常可以自动续练。更换浏览器、移动文件或清理数据前，建议先导出备份。</p>
      <p className="hint">
        备份仅含本题库的答题记录、未完成的填写、收藏、题单、考试日期、变式练习和零基础教学进度。导入旧版备份时，按官方答案重新核对仍保留的已提交作答，更早历史无法重算。导入前会提示确认。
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
        离线版可断网使用。没有后台服务、模型请求、课程账号或成绩提交功能。导出的文件请自行保管。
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
  stats: Stats,
  finish: Finish,
  backup: Backup,
  drill: Drill,
  learn: Lesson,
  zoom: Zoom,
}
export default function Dialog() {
  const { dialog, setDialog, q } = useReview()
  const ref = useRef(null)
  const Content = contents[dialog]
  const titles = {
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
      onCancel={() => setDialog(null)}
    >
      <div className="split cap">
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
        <Content />
      </div>
    </dialog>
  )
}
