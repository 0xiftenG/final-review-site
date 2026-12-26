import { useEffect, useLayoutEffect, useRef } from 'react'
import { toast } from 'sonner'
import { useReview } from './useReview.js'
import { counted, judge, grade, dueAt, whenStr } from './review.js'
import { difficulty, drills, drillPassed } from './drills.js'
import { Icon } from './Icon.jsx'
import Blanks from './Blanks.jsx'

function Choices({ choose }) {
  const { q, row } = useReview()
  const shown = row.mode !== 'input'
  return (
    <div className="choices">
      {Object.entries(q.options).map(([opt, txt]) => {
        const pick = opt === row.a[0],
          right = opt === q.answer,
          alt = q.also?.includes(opt)
        const cls = shown ? (right || alt ? 'right' : pick ? 'wrong' : '') : pick ? 'selected' : ''
        const note = shown
          ? right
            ? '官方答案'
            : alt
              ? '有条件成立'
              : pick
                ? '你的选择'
                : ''
          : pick
            ? '已选'
            : ''
        return (
          <button
            key={opt}
            className={'choice ' + cls}
            data-act="choose"
            data-key={opt}
            aria-pressed={pick}
            disabled={shown}
            onClick={() => choose(opt)}
          >
            <i>{opt}</i>
            <span className="content">{txt}</span>
            <small>{note}</small>
          </button>
        )
      })}
    </div>
  )
}

function Feedback({ result }) {
  const { q, row: r, db } = useReview()
  const graded = r.mode === 'graded'
  const title = !graded
    ? '查看官方答案 · 未记成绩'
    : r.self
      ? '已按自评记对'
      : r.last
        ? '答对了'
        : '再想一想'
  const solution = q.blanks
    ? '匹配 ' + result.count + ' / ' + q.blanks + ' 空'
    : '官方 ' +
      q.answer +
      (q.id <= 105 ? '（' + q.options[q.answer] + '）' : '') +
      (q.also ? '，也接受 ' + q.also.join('、') : '')
  return (
    <section id="feedback" role="status" className={graded ? (r.last ? 'good' : 'bad') : ''}>
      <h3>
        {title} · {solution}
      </h3>
      <p>{q.why}</p>
      <div className="hint">
        {q.flag ? '请以本卷答案为准。' : ''}
        {graded
          ? '下次复习 ' + whenStr(dueAt(db, r)) + ' · 本题累计作答 ' + r.runs + ' 次'
          : '再练时会隐藏答案。'}
      </div>
    </section>
  )
}

function StudyLine() {
  const { db, q, row, setDialog } = useReview()
  const item = drills[q.id]
  const passed = [0, 1].filter((k) => drillPassed(db, q.id + '-' + k))
  return (
    <div className="study-line">
      {item && (
        <button className="drill-link" data-act="drill" onClick={() => setDialog('drill')}>
          举一反三 · {passed.length}/2
        </button>
      )}
      {(item || row.mode === 'input') && (
        <details className="point">
          <summary>{item ? '简明知识点' : '知识点 · 含解题提示'}</summary>
          <p>{item?.tip || q.why}</p>
        </details>
      )}
    </div>
  )
}

export default function Question() {
  const { q, row: r, session: s, changeRow, dialog, setDialog, jump } = useReview()
  const shown = r.mode !== 'input',
    end = s.at === s.ids.length - 1
  const result = judge(q, r)
  const level = difficulty(q.id)
  const focus = useRef(null)
  const check = useRef(null)
  const actions = useRef(null)
  useLayoutEffect(() => {
    if (focus.current === 'check') check.current?.focus({ preventScroll: true })
    if (focus.current === 'result') {
      if (q.blanks) document.getElementById('feedback')?.scrollIntoView({ block: 'center' })
      else if (actions.current.getBoundingClientRect().bottom > innerHeight - 12)
        actions.current.scrollIntoView({ block: 'end' })
    }
    focus.current = null
  })
  function choose(opt) {
    if (shown || q.blanks || !Object.hasOwn(q.options, opt)) return
    focus.current = 'check'
    changeRow({ a: [opt] })
  }
  function submit(reveal = false) {
    if (shown) return
    if (!reveal && !counted(r)) return toast('请先作答，或选择「看解析」')
    focus.current = 'result'
    changeRow(reveal ? { mode: 'seen' } : grade(q, r))
  }
  function retry(keep) {
    changeRow({ mode: 'input', a: keep ? r.a : [], self: false })
    window.scrollTo(0, 0)
  }
  function star() {
    changeRow({ star: !r.star })
    toast(r.star ? '已取消收藏' : '已加入收藏夹')
  }
  function next() {
    if (end) setDialog('finish')
    else jump(s.at + 1)
  }
  useEffect(() => {
    if (dialog) return
    function handle(e) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        /^(INPUT|TEXTAREA|SELECT|SUMMARY)$/.test(e.target.nodeName)
      )
        return
      if (/^[a-d]$/i.test(e.key)) {
        e.preventDefault()
        choose(e.key.toUpperCase())
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        jump(s.at + (e.key === 'ArrowLeft' ? -1 : 1))
      }
      if (e.key === 'Enter' && e.target.nodeName !== 'BUTTON' && !e.repeat) {
        e.preventDefault()
        if (shown) next()
        else submit()
      }
    }
    document.addEventListener('keydown', handle)
    return () => document.removeEventListener('keydown', handle)
  })
  return (
    <>
      <div className="split">
        <div className="crumb row flow">
          <strong>第 {q.id} 题</strong>
          <span className="tag blue">{q.blanks ? '综合填空' : q.type}</span>
          <span className={'tag ' + (level === '较难' ? 'hard' : level === '进阶' ? 'yellow' : 'green')}>
            {level}
          </span>
          <span className="topic">{q.topic}</span>
          {q.flag && <span className="tag yellow">核对重点</span>}
        </div>
        <button
          className={'flat square ' + (r.star ? 'on' : '')}
          data-act="star"
          id="pin"
          aria-label={r.star ? '取消收藏' : '收藏此题'}
          aria-pressed={r.star}
          onClick={star}
        >
          <Icon name="star" />
        </button>
      </div>
      <div className="split mini" style={{ marginTop: 6 }}>
        <span>
          答案第 {q.officialPage} 页{q.title ? ' · ' + q.title : ''}
        </span>
        <span>
          本轮 {s.at + 1} / {s.ids.length}
        </span>
      </div>
      <StudyLine />
      <h2 className={'stem ' + (q.blanks || q.stem.length > 94 ? 'long' : '')}>{q.stem}</h2>
      {q.blanks ? <Blanks result={result} /> : <Choices choose={choose} />}
      {shown && <Feedback result={result} />}
      <div className="actionbar" id="actions" ref={actions}>
        <div className="row">
          <button data-act="prev" className="flat" disabled={!s.at} onClick={() => jump(s.at - 1)}>
            <Icon name="prev" />
            上一题
          </button>
          {shown ? (
            <>
              <button data-act="retry" className="text" onClick={() => retry(false)}>
                重做本题
              </button>
              {Boolean(q.blanks && !result.ok && counted(r)) && (
                <button data-act="edit" className="text" onClick={() => retry(true)}>
                  保留填写并订正
                </button>
              )}
            </>
          ) : (
            <button data-act="reveal" className="text" onClick={() => submit(true)}>
              看解析
            </button>
          )}
        </div>
        <div className="row">
          {!shown && (
            <button
              data-act="check"
              id="check"
              ref={check}
              className="primary"
              disabled={!counted(r)}
              onClick={() => submit()}
            >
              核对答案
            </button>
          )}
          <button data-act={end ? 'finish' : 'next'} className={shown ? 'primary' : ''} onClick={next}>
            {end ? (
              '本轮小结'
            ) : (
              <>
                下一题
                <Icon name="next" />
              </>
            )}
          </button>
        </div>
      </div>
    </>
  )
}
