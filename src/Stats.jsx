import { useState } from 'react'
import { BookOpen } from 'lucide-react'
import { toast } from 'sonner'
import { useReview } from './useReview.js'
import { peek, whenStr } from './review.js'

function Recent() {
  const { bank, catalog } = useReview()
  const [count, show] = useState(8)
  const items = bank.attempts.slice(-count).reverse()
  return (
    <section className="recent">
      <hr className="rule" />
      <h3>
        最近作答 <small>共 {bank.attempts.length} 次</small>
      </h3>
      {!items.length ? (
        <p className="hint">从本版开始记录每次提交。旧版的练习次数保留在上方统计中。</p>
      ) : (
        <>
          <div className="hint">含变式和教学步骤，旧版汇总记录不在此列。</div>
          {items.map((a) => {
            const q = catalog.take(a.questionId)
            const [num, index, , phase] = String(a.target).split('-').map(Number)
            const label = q
              ? '第 ' + q.id + ' 题' + ((q.revision || 1) > a.revision ? ' · 修改前' : '')
              : a.kind === 'lesson'
                ? '第 ' + (num + 1) + ' 课 · 第 ' + (phase + 1) + ' 步'
                : '第 ' + num + ' 题 · 变式 ' + (index + 1)
            return (
              <details className="attempt" key={a.id}>
                <summary>
                  <span>{label}</span>
                  <small>{whenStr(a.at)}</small>
                  <b className={a.correct ? 'correct' : 'incorrect'}>{a.correct ? '答对' : '答错'}</b>
                </summary>
                {q && a.revision === (q.revision || 1) && <div>{q.stem}</div>}
                <div className="hint">你的答案　{a.answer.map((v) => v || '未填').join(' / ')}</div>
              </details>
            )
          })}
          {count < bank.attempts.length && (
            <button className="text" onClick={() => show(count + 20)}>
              查看更早的作答
            </button>
          )}
        </>
      )}
    </section>
  )
}

export default function Stats() {
  const { db, setDb, start, setDialog, bank, catalog, library, selectBank, dialog } = useReview()
  const { all, topics, take } = catalog
  const byTopic = new Map(topics.map((topic) => [topic, []]))
  for (const id of all) byTopic.get(take(id).topic).push(id)
  const [limit, more] = useState(24)
  const done = all.filter((n) => peek(db, n).runs)
  const tries = done.reduce((sum, n) => sum + peek(db, n).runs, 0)
  const hits = done.reduce((sum, n) => sum + peek(db, n).hits, 0)
  const [exam, setExam] = useState(db.exam)
  function save(date) {
    setExam(date)
    setDb({ ...db, exam: date })
    setDialog(null)
    toast(date ? '已设置考试日期 ' + date : '已取消考试日期')
  }
  return (
    <>
      {!dialog && library.banks.length > 1 ? (
        <label className="statsPicker">
          <span>
            <BookOpen />
            当前题库
          </span>
          <select aria-label="切换当前题库" value={bank.id} onChange={(e) => selectBank(e.target.value)}>
            {library.banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <h2 className="statsTitle">{bank.name}</h2>
      )}
      <section className="scoreboard">
        <div className="metrics">
          <div>
            <b>{done.length}</b>已练题目
          </div>
          <div>
            <b>{done.filter((n) => peek(db, n).last).length}</b>最近答对
          </div>
          <div>
            <b>{tries ? Math.round((hits * 100) / tries) + '%' : '—'}</b>累计正确率
          </div>
        </div>
        <div className="scoreCaption">
          <span>共 {all.length} 题</span>
          <span>累计提交 {tries} 次</span>
        </div>
        <div className="track">
          <i style={{ width: (all.length ? (done.length / all.length) * 100 : 0) + '%' }} />
        </div>
      </section>
      <div className="topicHead">
        <h3>知识点</h3>
        <small>已练 / 总数</small>
        <small>待订正</small>
      </div>
      {topics.slice(0, limit).map((topic) => {
        const ids = byTopic.get(topic),
          tried = ids.filter((n) => peek(db, n).runs),
          wrong = tried.filter((n) => !peek(db, n).last)
        return (
          <div className="topicRow" key={topic}>
            <button className="topicLink" data-act="topic" onClick={() => start({ topic })}>
              <span>{topic}</span>
              <small>
                {tried.length} / {ids.length}
              </small>
              <span className="track">
                <i style={{ width: (100 * tried.length) / ids.length + '%' }} />
              </span>
            </button>
            <button
              className="text"
              data-act="topicwrong"
              aria-label={topic + '，待订正 ' + wrong.length + ' 题'}
              disabled={!wrong.length}
              onClick={() => start({ topic, scope: 'wrong' })}
            >
              {wrong.length}
            </button>
          </div>
        )
      })}
      {limit < topics.length && (
        <button className="text" onClick={() => more(limit + 24)}>
          查看更多考点
        </button>
      )}
      {!all.length && <p className="hint">在题库详情里添加题目后，这里会显示知识点的复习进度。</p>}
      <hr className="rule" />
      <h3>考前复习</h3>
      <p className="hint">
        答错后 10 分钟再练，连续答对后按 1、3、7、14、30
        天复习。选填考试日期后，较晚的复习会提前到考前一天上午 9 点。这里仅生成本地题单，不发送通知。
      </p>
      <div className={'row flow examControls' + (db.exam ? ' hasDate' : '')}>
        <input
          type="date"
          id="exam"
          aria-label="考试日期"
          value={exam}
          onChange={(e) => setExam(e.target.value)}
        />
        <button data-act="setdate" className="primary" disabled={!exam} onClick={() => save(exam)}>
          保存日期
        </button>
        {db.exam && (
          <button className="flat" data-act="nodate" onClick={() => save('')}>
            取消日期
          </button>
        )}
      </div>
      {catalog.builtIn && (
        <p className="mini" style={{ marginTop: 12 }}>
          标为「核对重点」的题目可能受教材、题干或设备版本影响。复习统计仅供练习参考。
        </p>
      )}
      <Recent />
    </>
  )
}
