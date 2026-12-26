import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import { ReviewContext, useReviewState } from './useReview.js'
import { Header, Progress, QuestionList } from './Overview.jsx'
import Question from './Question.jsx'
import Dialog from './Dialog.jsx'
import { Icon } from './Icon.jsx'
import './styles.css'

function App() {
  const review = useReviewState()
  const { locked, q, dialog, start } = review
  return (
    <ReviewContext.Provider value={review}>
      <Header />
      {locked && (
        <div id="storage" role="alert">
          当前浏览器无法持久保存进度，关闭前请使用「进度备份」。
        </div>
      )}
      <div className="wrap">
        <Progress />
        <main>
          <QuestionList />
          <div style={{ minWidth: 0 }}>
            <article className="panel sheet" id="paper" aria-label="当前题目">
              {q ? (
                <Question key={q.id} />
              ) : (
                <div className="empty">
                  <h2>暂时没有符合条件的题目</h2>
                  <p>可以切换知识点、清空搜索，或从完整题库开始。</p>
                  <button className="primary" data-act="all" onClick={() => start()}>
                    回到全部题目
                  </button>
                </div>
              )}
            </article>
            <div className="split footnote">
              <span id="saveNote">
                <Icon name="local" />
                {locked ? '进度仅暂存在当前页' : '进度保存在当前浏览器'}
              </span>
              <span>答案对照《作业详情》，简析为复习说明。</span>
            </div>
            <div className="hint optional" style={{ textAlign: 'center', marginBottom: 18 }}>
              用 A–D 选择答案，回车核对，← / → 切换题目。
            </div>
          </div>
        </main>
      </div>
      {dialog && <Dialog />}
      <Toaster position="bottom-center" duration={3000} richColors />
    </ReviewContext.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
