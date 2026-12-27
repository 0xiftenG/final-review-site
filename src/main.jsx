import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Toaster } from 'sonner'
import { useDockSlide, useDirection, usePageSwipe } from './app/gestures.js'
import {
  House,
  LibraryBig,
  ChartNoAxesColumn,
  UserRound,
  ChevronRight,
  ChevronLeft,
  Shuffle,
  Star,
  BookOpen,
  CalendarDays,
  RotateCcw,
  Clock3,
  ArrowUpRight,
  LayoutGrid,
  Archive,
  Smartphone,
  MonitorSmartphone,
  GraduationCap,
  Layers,
  Activity,
} from 'lucide-react'
import { ReviewContext, useReviewState, useReview } from './useReview.js'
import { QuestionList } from './Overview.jsx'
import Question from './Question.jsx'
import Dialog from './Dialog.jsx'
import Stats from './Stats.jsx'
import { peek, qualifies } from './review.js'
import { openLibrary } from './storage.js'
import { Library, BankDetail } from './Library.jsx'
import './styles.css'
import './shell.css'
import './library.css'
import './sync.css'
import { SyncBadge } from './SyncPanel.jsx'
import { AppCard } from './app/AppPanel.jsx'

const tabs = [
  ['home', '今天', House],
  ['library', '题库', LibraryBig],
  ['stats', '统计', ChartNoAxesColumn],
  ['profile', '我的', UserRound],
]
function Tabs() {
  const { page, go } = useReview()
  const index = tabs.findIndex(([id]) => id === page)
  const slide = useDockSlide(index, (target) => go(tabs[target][0]))
  return (
    <nav
      {...slide}
      className="dock glass"
      aria-label="主导航"
      style={{ '--tab-count': tabs.length, '--tab-index': index }}
    >
      {tabs.map(([id, label, Icon]) => (
        <button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}>
          <Icon />
          {label}
        </button>
      ))}
    </nav>
  )
}

function Landscape() {
  return (
    <svg className="sky" viewBox="0 0 360 200" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="air" x2=".9" y2="1">
          <stop stopColor="#1547d3" />
          <stop offset=".55" stopColor="#2879f6" />
          <stop offset="1" stopColor="#96dbff" />
        </linearGradient>
        <linearGradient id="hill" x2="1" y2="0">
          <stop stopColor="#154ee0" />
          <stop offset="1" stopColor="#70aeff" />
        </linearGradient>
      </defs>
      <path fill="url(#air)" d="M0 0H360V200H0Z" />
      <circle cx="316" cy="79" r="62" fill="#fff" opacity=".1" />
      <circle cx="316" cy="79" r="46" fill="#fff" opacity=".12" />
      <path fill="#b8e9ff" d="M130 200Q189 110 234 137T360 94V200Z" />
      <path fill="url(#hill)" d="M0 190Q118 118 212 153T360 126V200H0Z" />
      <path fill="#0845c0" opacity=".56" d="M0 161Q68 128 165 175T360 154V200H0Z" />
      <path
        d="M152 178C175 123 246 143 235 106S193 135 235 121Q266 112 278 81"
        stroke="#fff"
        opacity=".8"
        strokeDasharray="3 5"
        strokeWidth="1.6"
      />
      <path d="M232 59L335 24 293 105 277 75 261 89 262 71Z" fill="#fff" />
      <path d="M262 71L335 24 277 75 261 89Z" fill="#94c8ff" />
      <path d="M277 75L293 105 335 24Z" fill="#e3f3ff" />
      <path d="M261 89L281 83 277 75Z" fill="#599bea" />
    </svg>
  )
}
function Line({ icon: Icon, tint, label, note, click }) {
  return (
    <button className="entry" onClick={click}>
      <span style={{ background: tint }}>
        <Icon />
      </span>
      <strong>{label}</strong>
      <small>{note}</small>
      <ChevronRight />
    </button>
  )
}
function Home() {
  const { db, start, go, q, setDialog, session, bank, catalog, openBank } = useReview()
  const { all, N } = catalog
  const done = all.filter((n) => peek(db, n).runs)
  const right = done.filter((n) => peek(db, n).last).length
  const count = (scope) => all.filter((n) => qualifies(db, n, scope, catalog)).length
  const date = new Date()
  const days = Math.round(
    (new Date(db.exam + 'T00:00:00') - new Date(date.getFullYear(), date.getMonth(), date.getDate())) /
      86400000,
  )
  const exam = days === 0 ? '今天考试' : days > 0 ? '距考试 ' + days + ' 天' : '设置考试日期'
  return (
    <div className="dashboard">
      <section className="hero card">
        <button className="scene" onClick={() => (!N ? openBank(bank) : q ? go('quiz') : start())}>
          <Landscape />
          <span className="course">
            <BookOpen /> {session.random ? '随机练习' : '当前题库'}
          </span>
          <b>{bank.name}</b>
          <span>{q ? '第 ' + q.id + ' 题 · ' + q.topic : N ? '全部 ' + N + ' 题' : '暂无题目'}</span>
          <strong>
            {!N ? '添加题目' : done.length || q?.id > 1 ? '继续练习' : '开始练习'} <ArrowUpRight />
          </strong>
        </button>
        <div className="metrics">
          {[
            [done.length, '已练题目'],
            [right, '最近答对'],
            [done.length ? Math.round((right * 100) / done.length) + '%' : '—', '最近正确率'],
          ].map(([value, name]) => (
            <div key={name}>
              <b>{value}</b>
              {name}
            </div>
          ))}
        </div>
      </section>
      <div>
        <div className="sectionTitle">
          <h2>快捷练习</h2>
          <button onClick={() => go('library')}>
            切换题库 <ChevronRight />
          </button>
        </div>
        {N ? (
          <div className="card">
            <Line
              icon={Shuffle}
              tint="#007aff"
              label="随机练习"
              note={Math.min(N, 20) + ' 题'}
              click={() => start({}, true)}
            />
            <Line
              icon={RotateCcw}
              tint="#ff674f"
              label="错题重练"
              note={count('wrong') + ' 题'}
              click={() => start({ scope: 'wrong' })}
            />
            <Line
              icon={Clock3}
              tint="#9856e9"
              label="到期复习"
              note={count('due') + ' 题'}
              click={() => start({ scope: 'due' })}
            />
            <Line
              icon={Star}
              tint="#ffa313"
              label="我的收藏"
              note={count('stars') + ' 题'}
              click={() => start({ scope: 'stars' })}
            />
          </div>
        ) : (
          <div className="card">
            <Line
              icon={LibraryBig}
              tint="#007aff"
              label="管理题库"
              note="录题或导入"
              click={() => openBank(bank)}
            />
          </div>
        )}
        <div className="card extra">
          {catalog.builtIn && (
            <Line
              icon={GraduationCap}
              tint="#11b593"
              label="零基础教学"
              note="8 节课"
              click={() => setDialog('learn')}
            />
          )}
          <Line
            icon={CalendarDays}
            tint="#ff3761"
            label="考试计划"
            note={exam}
            click={() => setDialog('stats')}
          />
        </div>
      </div>
    </div>
  )
}
function Practice() {
  const { q, session, start, jump, dialog, setDialog, bank } = useReview()
  const count = session.ids.length
  const swipe = usePageSwipe(session.at, count, jump, !dialog)
  const direction = useDirection(session.at)
  return (
    <>
      <div className="practiceBar glass">
        <button aria-label="返回" onClick={() => history.back()}>
          <ChevronLeft />
        </button>
        <b>{bank.name}</b>
        <button aria-label="答题卡" onClick={() => setDialog('list')}>
          <LayoutGrid />
        </button>
        {!!count && (
          <span
            className="roundProgress"
            aria-hidden="true"
            style={{ transform: 'scaleX(' + (session.at + 1) / count + ')' }}
          />
        )}
      </div>
      <main className="practice">
        {dialog !== 'list' && (
          <div className="wideList">
            <QuestionList />
          </div>
        )}
        {dialog === 'list' && <div className="wideList" />}
        <article
          className="panel sheet"
          key={bank.id + '-' + q?.id}
          id="paper"
          aria-label="当前题目"
          data-direction={direction}
          {...swipe}
        >
          {q ? (
            <Question key={q.id} />
          ) : (
            <div className="empty">
              <Layers />
              <h2>当前题单暂无题目</h2>
              <p>可以切换筛选，或从完整题库开始。</p>
              <button className="primary" onClick={() => start()}>
                回到全部题目
              </button>
            </div>
          )}
        </article>
      </main>
    </>
  )
}

function Settings({ theme, setTheme, lite, setLite }) {
  const { setDialog, warning, mode, sync } = useReview()
  return (
    <>
      <AppCard />
      <div className="card">
        <div className="entry">
          <span style={{ background: '#718299' }}>
            <Smartphone />
          </span>
          <strong>学习进度</strong>
          <small>
            {warning ? '仅本次有效' : mode === 'localStorage' ? '本机备用存储' : '本机数据库'}
          </small>
        </div>
        <Line
          icon={MonitorSmartphone}
          tint="#0aa67a"
          label="设备同步"
          note={sync.title}
          click={() => setDialog('sync')}
        />
        <Line
          icon={Activity}
          tint="#6257df"
          label="设备自检"
          note={sync.connected ? '手势与测速' : '手势与环境'}
          click={() => setDialog('check')}
        />
        <Line
          icon={Archive}
          tint="#007aff"
          label="进度备份"
          note="导入或导出"
          click={() => setDialog('backup')}
        />
        <label className="entry">
          外观
          <select value={theme} onChange={(e) => setTheme(e.target.value)}>
            <option value="auto">跟随系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
          </select>
        </label>
        <label className="entry">
          减少动画和透明效果
          <input
            type="checkbox"
            role="switch"
            checked={lite}
            onChange={(e) => setLite(e.target.checked)}
          />
        </label>
      </div>
    </>
  )
}

function App({ source }) {
  const review = useReviewState(source)
  const { warning, page, dialog, go, setDialog } = review
  const direction = useDirection(tabs.findIndex(([id]) => id === page))
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('appearance') || 'auto'
    } catch {
      return 'auto'
    }
  })
  const [lite, setLite] = useState(() => {
    try {
      return localStorage.getItem('lite') === 'true'
    } catch {
      return false
    }
  })
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme:dark)')
    function sync() {
      document.documentElement.classList.toggle(
        'dark',
        theme === 'auto' ? media.matches : theme === 'dark',
      )
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute(
          'content',
          document.documentElement.classList.contains('dark') ? '#090a0d' : '#f3f4f8',
        )
    }
    sync()
    media.addEventListener('change', sync)
    document.documentElement.classList.toggle('lite', lite)
    try {
      localStorage.setItem('appearance', theme)
      localStorage.setItem('lite', String(lite))
    } catch {}
    return () => media.removeEventListener('change', sync)
  }, [theme, lite])
  return (
    <ReviewContext.Provider value={review}>
      {warning && (
        <div id="storage" role="alert">
          {warning}{' '}
          <button className="text" onClick={() => setDialog('backup')}>
            进度备份
          </button>
        </div>
      )}
      {page === 'bank' ? (
        <BankDetail key={review.bank.id} />
      ) : page === 'quiz' ? (
        <Practice />
      ) : (
        <div className="shell">
          <div key={page} className="view" data-direction={direction}>
            <div className="mast">
              <div>
                {page === 'home' && (
                  <small>
                    {new Date().toLocaleDateString('zh-CN', {
                      month: 'long',
                      day: 'numeric',
                      weekday: 'long',
                    })}
                  </small>
                )}
                <h1>{tabs.find(([id]) => id === page)[1]}</h1>
              </div>
              {page === 'home' && (
                <div className="homeActions">
                  <SyncBadge />
                  <button className="glass" aria-label="我的" onClick={() => go('profile')}>
                    <UserRound />
                  </button>
                </div>
              )}
              {page === 'library' && (
                <button className="flat" onClick={() => setDialog('backup')}>
                  进度备份
                </button>
              )}
            </div>
            {page === 'home' && <Home />}
            {page === 'library' && <Library />}
            {page === 'stats' && (
              <section className="card analysis">
                <Stats key={review.bank.id} />
              </section>
            )}
            {page === 'profile' && <Settings {...{ theme, setTheme, lite, setLite }} />}
          </div>
          <Tabs />
        </div>
      )}
      {dialog && <Dialog />}
      <Toaster
        position="bottom-center"
        theme={theme === 'auto' ? 'system' : theme}
        duration={1600}
        visibleToasts={1}
        richColors
        offset={{ bottom: 'calc(98px + env(safe-area-inset-bottom))' }}
        mobileOffset={{ bottom: 'calc(98px + env(safe-area-inset-bottom))' }}
      />
    </ReviewContext.Provider>
  )
}
const root = createRoot(document.getElementById('root'))
openLibrary()
  .then((source) => root.render(<App source={source} />))
  .catch(() => {
    root.render(
      <div className="empty" role="alert">
        <h2>暂时无法读取题库</h2>
        <p>为保护已有数据，已停止写入。请关闭其他练习页面后重试。</p>
        <button className="primary" onClick={() => location.reload()}>
          重新加载
        </button>
      </div>,
    )
  })
