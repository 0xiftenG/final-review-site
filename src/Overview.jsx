import { useEffect, useState } from 'react'
import { Icon, Logo, Orbit } from './Icon.jsx'
import { all, N, peek, qualifies, topics, scopes, customIds } from './review.js'
import { levelLabels, difficulty } from './drills.js'
import { useReview } from './useReview.js'

export function Header() {
  const { setDialog } = useReview()
  return (
    <header>
      <div className="wrap split">
        <div className="row brand">
          <Logo />
          <h1>计算机网络基础</h1>
          <span className="tag green">官方核对版</span>
        </div>
        <nav className="row headerNav">
          <button id="learnEntry" onClick={() => setDialog('learn')}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
            </svg>
            零基础教学
          </button>
          <button className="flat" data-act="stats" id="analyse" onClick={() => setDialog('stats')}>
            <Icon name="bars" />
            复习分析
          </button>
          <button className="flat" data-act="backup" id="backup" onClick={() => setDialog('backup')}>
            <Icon name="save" />
            进度备份
          </button>
        </nav>
      </div>
    </header>
  )
}

export function Progress() {
  const { db, session: s, start, drawer, setDrawer } = useReview()
  const [, tick] = useState(0)
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) tick((t) => t + 1)
    }
    const timer = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const done = all.filter((n) => peek(db, n).runs)
  const good = done.filter((n) => peek(db, n).last).length
  const label = s.random
    ? '随机练习'
    : s.level || s.term || s.type || s.topic
      ? '当前筛选'
      : scopes[s.scope]
  return (
    <>
      <section className="shelf" aria-label="全卷进度">
        <Orbit />
        <div className="meter">
          <div className="split">
            <span className="hint">已练 </span>
            <span>
              <b id="done">{done.length}</b> <span className="hint">/ {N}</span>
            </span>
          </div>
          <div className="track">
            <i id="bar" style={{ width: (100 * done.length) / N + '%' }} />
          </div>
        </div>
        <div className="stat">
          最近答对<b id="right">{good}</b>
        </div>
        <div className="stat">
          待订正<b id="wrong">{done.length - good}</b>
        </div>
        <div className="stat">
          到期复习<b id="due">{all.filter((n) => qualifies(db, n, 'due')).length}</b>
        </div>
        <button data-act="random" id="random" onClick={() => start(s, true)}>
          <Icon name="mix" />
          随机练 20 题
        </button>
      </section>
      <div id="quick">
        <button
          id="drawerToggle"
          data-act="drawer"
          aria-controls="drawer"
          aria-expanded={drawer}
          onClick={() => setDrawer(!drawer)}
        >
          <Icon name="filter" />
          题单与筛选
        </button>
        <span className="hint" id="quickNote">
          {label} · {s.ids.length} 题
        </span>
      </div>
    </>
  )
}

const perPage = 30
function Grid() {
  const { db, session: s, jump, q } = useReview()
  const [page, setPage] = useState(() => Math.floor(s.at / perPage))
  useEffect(() => setPage(Math.floor(s.at / perPage)), [s])
  const last = Math.max(1, Math.ceil(s.ids.length / perPage))
  return (
    <>
      <div className="split">
        <span id="setLabel" className="hint">
          {s.random ? '随机' : customIds(s.term) ? '自选' : '题单'} · {s.ids.length} 题
        </span>
        <div id="paging" className="row">
          <button
            id="pgPrev"
            className="flat"
            disabled={!page}
            onClick={() => setPage(page - 1)}
            aria-label="上一页题号"
          >
            ‹
          </button>
          <span id="pgno">
            {page + 1} / {last}
          </span>
          <button
            id="pgNext"
            className="flat"
            disabled={page >= last - 1}
            onClick={() => setPage(page + 1)}
            aria-label="下一页题号"
          >
            ›
          </button>
        </div>
      </div>
      <div id="grid">
        {s.ids.slice(page * perPage, (page + 1) * perPage).map((n, i) => {
          const r = peek(db, n),
            here = q?.id === n
          const title =
            '第 ' +
            n +
            ' 题 · ' +
            difficulty(n) +
            ' · ' +
            (r.last === null ? '未练' : r.last ? '答对' : '待订正') +
            (r.star ? ' · 已收藏' : '')
          return (
            <button
              key={n}
              data-act="jump"
              data-n={n}
              title={title}
              aria-label={title}
              aria-current={here || undefined}
              className={
                (r.last === null ? '' : r.last ? 'ok' : 'err') +
                (here ? ' here' : '') +
                (r.star ? ' saved' : '')
              }
              onClick={() => jump(page * perPage + i)}
            >
              {n}
            </button>
          )
        })}
      </div>
      <div className="legend">
        <span>
          <i className="dot" />
          未练
        </span>
        <span>
          <i className="dot ok" />
          答对
        </span>
        <span>
          <i className="dot err" />
          待订正
        </span>
        <span>
          <i className="dot pin" />
          收藏
        </span>
      </div>
    </>
  )
}

export function QuestionList() {
  const { db, session: s, drawer, setDrawer, start } = useReview()
  const [draft, setDraft] = useState(null)
  function select(id, label) {
    return {
      id,
      'aria-label': label,
      value: s[id],
      onChange: (e) => start({ ...s, [id]: e.target.value }, false, false),
    }
  }
  function search(term) {
    setDraft(null)
    start(customIds(term) ? { term } : { ...s, term }, false, false)
  }
  return (
    <aside className={'panel' + (drawer ? ' open' : '')} id="drawer">
      <div className="split">
        <h2>我的题单</h2>
        <div className="row">
          <button className="text" data-act="all" onClick={() => start()}>
            全部 {N} 题
          </button>
          <button
            className="flat square"
            id="hideDrawer"
            aria-label="收起题单"
            onClick={() => setDrawer(false)}
          >
            ×
          </button>
        </div>
      </div>
      <div className="filters">
        <select {...select('scope', '练习范围')} className="full">
          {Object.entries(scopes).map(([v, label]) => (
            <option key={v} value={v}>
              {label} · {all.filter((n) => qualifies(db, n, v)).length}
            </option>
          ))}
        </select>
        <select {...select('level', '题目难度')} className="full">
          <option value="">全部难度</option>
          {levelLabels.map((level) => (
            <option key={level} value={level}>
              {level} · {all.filter((n) => difficulty(n) === level).length} 题
              {level === '较难' ? '（每题 2 道变式）' : ''}
            </option>
          ))}
        </select>
        <select {...select('type', '题型')}>
          <option value="">全部题型</option>
          <option>判断题</option>
          <option>单选题</option>
          <option value="填空题">综合填空</option>
        </select>
        <select {...select('topic', '知识点')}>
          <option value="">全部考点</option>
          {topics.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <div className="search full">
          <Icon name="search" />
          <input
            type="search"
            autoComplete="off"
            placeholder="题号、关键词或 7,8,45"
            aria-label="搜索题号或关键词"
            id="search"
            maxLength={1400}
            value={draft ?? s.term}
            onChange={(e) =>
              e.nativeEvent.isComposing ? setDraft(e.target.value) : search(e.target.value)
            }
            onCompositionEnd={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.target.blur()
                setDrawer(false)
                window.scrollTo(0, 0)
              }
            }}
          />
        </div>
      </div>
      <div className="row flow" style={{ gap: 6 }}>
        {Object.entries({ wrong: '错题重练', due: '到期复习', stars: '收藏夹' }).map(
          ([scope, label]) => (
            <button key={scope} className="text" data-act={scope} onClick={() => start({ scope })}>
              {label}
            </button>
          ),
        )}
      </div>
      <button
        className="text"
        data-act="changes"
        onClick={() => start({ term: '7,8,45,77,93,99,276,291,294' })}
      >
        重练旧版差异 · 9 题
      </button>
      <hr className="rule" />
      <Grid />
      <hr className="rule" />
      <div className="mini" id="examNote">
        {db.exam && '考试日 ' + db.exam + ' · 可在复习分析中修改'}
      </div>
      <div className="mini">已练按题号去重，正误按最近一次作答统计。查看解析不计入作答。</div>
    </aside>
  )
}
