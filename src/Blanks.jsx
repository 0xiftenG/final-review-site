import { useReview } from './useReview.js'
import { counted } from './review.js'

export default function Blanks({ result }) {
  const { q, row, setDialog, changeRow, catalog } = useReview()
  const shown = row.mode !== 'input'
  const zoom = () => setDialog('zoom')
  function advance(e, i) {
    // Android input methods also send Enter while committing Chinese text.
    if (
      shown ||
      e.key !== 'Enter' ||
      e.repeat ||
      e.nativeEvent.isComposing ||
      e.keyCode === 229 ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.shiftKey
    )
      return
    e.preventDefault()
    const next = document.querySelector('#paper input[data-slot="' + (i + 1) + '"]')
    if (next) {
      next.focus({ preventScroll: true })
      next.scrollIntoView({ block: 'center' })
    } else {
      e.currentTarget.blur()
      document.getElementById('check')?.focus({ preventScroll: true })
      document.getElementById('actions')?.scrollIntoView({ block: 'center' })
    }
  }
  function field(i) {
    const label = '第 ' + (i + 1) + ' 空'
    return (
      <label className={'blk ' + (shown ? (result.each[i] ? 'yes' : 'no') : '')} key={i}>
        <b>{i + 1}</b>
        <input
          value={row.a[i] ?? ''}
          data-slot={i}
          placeholder={label}
          aria-label={label}
          autoCapitalize="off"
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint={i + 1 === q.blanks ? 'done' : 'next'}
          onKeyDown={(e) => advance(e, i)}
          maxLength={120}
          readOnly={shown}
          onChange={(e) => {
            const a = row.a.slice()
            a[i] = e.target.value
            changeRow({ a })
          }}
        />
        {shown && (
          <small>
            {result.each[i] ? '✓ ' : catalog.builtIn ? '官方 ' : '参考 '}
            {q.accepted[i].map((value, k) => (
              <span key={k}>
                {k > 0 && (
                  <>
                    <br />或{' '}
                  </>
                )}
                {value}
              </span>
            ))}
          </small>
        )}
      </label>
    )
  }
  return (
    <>
      <p className="hint fillHelp">
        {catalog.builtIn
          ? '按官方列出的写法核对，忽略首尾和重复空白。命令按原题使用小写。核对时空白项按未匹配处理。'
          : '按顺序填写，区分大小写，忽略首尾和重复空白。'}
      </p>
      <div className="progressLine split">
        <span className="hint" id="fillCount">
          已填 {counted(row)} / {q.blanks} 空
        </span>
        <div className="row">
          {q.image && (
            <button className="text" data-act="zoom" onClick={zoom}>
              看原图
            </button>
          )}
          <button
            className="text"
            data-act="bottom"
            onClick={() => document.getElementById('actions').scrollIntoView({ block: 'end' })}
          >
            {shown ? '核对结果' : '到核对区'} ↓
          </button>
        </div>
      </div>
      <div className={q.image ? 'task with' : 'task'}>
        {q.image && (
          <figure>
            <button onClick={zoom} className="pic" aria-label="放大原图">
              <img src={q.image} alt={q.title + '拓扑图'} />
            </button>
            <figcaption>
              原题拓扑图
              <button className="text" onClick={zoom}>
                放大查看
              </button>
            </figcaption>
            <details>
              <summary>查看图中文字</summary>
              <p>{q.topo}</p>
            </details>
          </figure>
        )}
        <div className="blanks">
          {!catalog.builtIn ? (
            <div className="simpleBlanks">{Array.from({ length: q.blanks }, (_, i) => field(i))}</div>
          ) : q.commands ? (
            <div className="cmd">
              {q.commands.map((line, i) => (
                <div
                  key={i}
                  className={
                    'cline ' +
                    (!line.startsWith('[') && !line.startsWith('<') ? 'head' : '') +
                    (line.includes('（') ? ' edit' : '')
                  }
                >
                  {line.split(/（(\d+)）/g).map((p, k) => (k % 2 ? field(Number(p) - 1) : p))}
                </div>
              ))}
            </div>
          ) : (
            q.rows.map((name, ri) => (
              <section className="addr" key={ri}>
                <div className="head">{name}</div>
                {q.columns.map((col, ci) => (
                  <div className="cell" key={ci}>
                    <em>{col}</em>
                    {field(ri * q.columns.length + ci)}
                  </div>
                ))}
              </section>
            ))
          )}
        </div>
      </div>
    </>
  )
}
