import { useDeferredValue, useMemo, useState } from 'react'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  FileUp,
  FolderPlus,
  GraduationCap,
  LibraryBig,
  ListFilter,
  Network,
  PenLine,
  Play,
  Plus,
  Search,
  Star,
} from 'lucide-react'
import { useReview } from './useReview.js'
import { key, makeSession, peek } from './review.js'
import { catalogFor } from './banks.js'

function SearchBox({ value, onChange, label }) {
  return (
    <label className="bankSearch">
      <Search />
      <input
        type="search"
        value={value}
        placeholder={label}
        aria-label={label}
        maxLength={180}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

function BankTile({ item, index, search }) {
  const { bank, openBank } = useReview()
  const { name, id, progress } = item
  const active = id === bank.id
  const catalog = useMemo(() => catalogFor(item), [id, item.questions])
  const matchesName = name.toLowerCase().includes(search.toLowerCase())
  const matches = matchesName ? 0 : makeSession(progress, { term: search }, false, catalog).ids.length
  if (!matchesName && !matches) return null
  const rows = Object.values(progress.rows)
  const done = rows.filter((row) => row.runs).length
  const wrong = rows.filter((row) => row.last === false).length
  const percentage = catalog.N ? Math.round((100 * done) / catalog.N) : 0
  const Icon = id === key ? Network : BookOpen
  return (
    <button
      className="bankTile card"
      data-current={active}
      onClick={() => openBank(item, matchesName ? '' : search)}
    >
      <span className={'bookIcon tone' + (index % 5)}>
        <Icon />
      </span>
      <span className="tileText">
        <span className="tileTitle">
          <b>{name}</b>
          {active && <span className="currentPill">当前</span>}
        </span>
        <small>
          {matches
            ? matches + ' 道题目匹配'
            : catalog.N
              ? '已练 ' + done + ' / ' + catalog.N + ' 题 · 待订正 ' + wrong + ' 题'
              : '暂无题目 · 点此添加'}
        </small>
        {!!catalog.N && (
          <span className="tileProgress">
            <span style={{ width: percentage + '%' }} />
          </span>
        )}
      </span>
      <ChevronRight />
    </button>
  )
}

export function Library() {
  const { library, setDialog } = useReview()
  const [query, search] = useState('')
  const term = useDeferredValue(query.trim())
  return (
    <>
      <SearchBox value={query} onChange={search} label="搜索题库、题目或知识点" />
      <div className="libraryActions">
        <button className="card" onClick={() => setDialog('create')}>
          <FolderPlus />
          新建题库
        </button>
        <button className="card" onClick={() => setDialog('import')}>
          <FileUp />
          导入题目
        </button>
      </div>
      <div className="libraryHeading">
        <h2>{term ? '搜索结果' : '我的题库'}</h2>
        {!term && <small>共 {library.banks.length} 个</small>}
      </div>
      <div className="bankTiles">
        {library.banks.map((item, index) => (
          <BankTile key={item.id} {...{ item, index, search: term }} />
        ))}
        <div className="noBanks empty">
          <Search />
          <h3>未找到相关题库或题目</h3>
          <button className="text" onClick={() => search('')}>
            清除搜索
          </button>
        </div>
      </div>
    </>
  )
}

const pageSize = 20
function BankQuestions() {
  const { db, catalog, navigate, setDialog, term } = useReview()
  const [query, search] = useState(term || '')
  const [limit, more] = useState(pageSize)
  const filter = useDeferredValue(query)
  const session = useMemo(() => makeSession(db, { term: filter }, false, catalog), [db, filter, catalog])
  return (
    <>
      <div className="libraryHeading">
        <h2>
          {filter ? '匹配题目' : '全部题目'} <small>{session.ids.length}</small>
        </h2>
        <button className="text" onClick={() => setDialog('list')}>
          <ListFilter />
          题单筛选
        </button>
      </div>
      <SearchBox
        value={query}
        onChange={(value) => {
          search(value)
          more(pageSize)
        }}
        label="搜索题号、关键词或知识点"
      />
      <div className="questionRows card">
        {session.ids.slice(0, limit).map((id, i) => {
          const q = catalog.take(id),
            r = peek(db, id)
          return (
            <div className="questionRow" key={id}>
              <button
                className="questionLink"
                onClick={() => navigate({ ...db, session: { ...session, at: i } })}
              >
                <span
                  className={
                    'questionNumber ' + (r.last === null ? '' : r.last ? 'correct' : 'incorrect')
                  }
                >
                  {id}
                </span>
                <span>
                  <b>{q.stem}</b>
                  <small>
                    {r.star && <Star />}
                    {q.type} · {q.topic}
                    {r.last === false ? ' · 待订正' : r.last ? ' · 已答对' : ''}
                  </small>
                </span>
                {catalog.builtIn && <ChevronRight />}
              </button>
              {!catalog.builtIn && (
                <button
                  aria-label={'编辑第 ' + id + ' 题'}
                  className="text editQuestion"
                  onClick={() => setDialog('question', id)}
                >
                  <PenLine />
                </button>
              )}
            </div>
          )
        })}
        {!session.ids.length && <p className="empty hint">没有匹配的题目</p>}
        {session.ids.length > limit && (
          <button className="text showMore" onClick={() => more(limit + pageSize)}>
            再显示 {Math.min(pageSize, session.ids.length - limit)} 题
          </button>
        )}
      </div>
    </>
  )
}

export function BankDetail() {
  const { db, bank, catalog, q, setDialog, go, start } = useReview()
  const done = catalog.all.filter((id) => peek(db, id).runs).length
  return (
    <>
      <div className="practiceBar glass bankBar">
        <button aria-label="返回题库" onClick={() => history.back()}>
          <ChevronLeft />
        </button>
        <b>题库详情</b>
        {!catalog.builtIn ? (
          <button aria-label="管理题库" onClick={() => setDialog('manage')}>
            <Ellipsis />
          </button>
        ) : (
          <span />
        )}
      </div>
      <div className="bankDetail view">
        <section className="bankSummary card">
          <div className="bankCaption">
            <div>
              <span className="bankLabel">
                <LibraryBig />
                {catalog.builtIn ? '内置题库' : '自建题库'}
              </span>
              <h1>{bank.name}</h1>
              <small>
                已练 {done} / {catalog.N} 题{q && <span className="position">当前第 {q.id} 题</span>}
              </small>
            </div>
            {!!catalog.N && (
              <button className="primary" onClick={() => (q ? go('quiz') : start())}>
                <Play />
                {q && (done || q.id > 1) ? '继续练习' : '开始练习'}
              </button>
            )}
          </div>
          {catalog.builtIn ? (
            <div className="bankTools">
              <button onClick={() => setDialog('learn')}>
                <GraduationCap />
                零基础教学
              </button>
              <button onClick={() => setDialog('stats')}>
                <BookOpen />
                复习分析
              </button>
            </div>
          ) : (
            <div className="bankTools">
              <button onClick={() => setDialog('question')}>
                <Plus />
                手动录题
              </button>
              <button onClick={() => setDialog('import')}>
                <FileUp />
                导入题目
              </button>
            </div>
          )}
        </section>
        {catalog.N ? (
          <BankQuestions />
        ) : (
          <div className="empty">
            <BookOpen />
            <h2>添加第一道题</h2>
            <p>可手动录题，也可以导入 Excel、CSV、JSON 或粘贴表格。</p>
          </div>
        )}
      </div>
    </>
  )
}
