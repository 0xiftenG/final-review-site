import { useState, useRef, useEffect } from 'react'
import { drills, drillKeys, drillMatch, drillPassed } from './drills.js'
import { useReview } from './useReview.js'

export default function Drill() {
  const { q, db, setDb, setDialog } = useReview()
  const n = q.id,
    item = drills[n]
  const passed = (k) => drillPassed(db, n + '-' + k)
  const [k, setTab] = useState(() => (passed(0) && !passed(1) ? 1 : 0))
  const [error, setError] = useState(false)
  const ref = useRef(null)
  const key = n + '-' + k,
    [question, fields, why] = item.items[k]
  const { a, checked } = db.drills?.[key] || { a: fields.map(() => ''), checked: false }
  const match = (value, i) => drillMatch(value, fields[i][1])
  const count = a.filter(match).length
  function save(values, check = false, submitted = false) {
    setError(false)
    setDb(
      { ...db, drills: { ...db.drills, [key]: { a: values, checked: check } } },
      submitted
        ? { kind: 'drill', target: key, answer: values, correct: count === fields.length }
        : null,
    )
  }
  useEffect(() => {
    if (checked) ref.current?.focus()
  }, [checked, k])
  function submit(e) {
    e.preventDefault()
    if (!a.some((value) => value.trim())) {
      setError(true)
      e.target.elements[0].focus()
      return
    }
    save(a, true, true)
  }
  return (
    <div className="drill">
      <div className="row flow">
        {[0, 1].map((j) => (
          <button
            key={j}
            data-k={j}
            className={k === j ? 'primary' : ''}
            aria-pressed={k === j}
            onClick={() => {
              setTab(j)
              setError(false)
            }}
          >
            {j ? '变式 2 · 换条件' : '变式 1 · 练同类'}
            {passed(j) ? ' ✓' : ''}
          </button>
        ))}
      </div>
      <div className="hint">
        自编练习 · 共答对 {drillKeys.filter((id) => drillPassed(db, id)).length} / {drillKeys.length}{' '}
        题，独立记录，保留原题作答。
      </div>
      <p className="drill-q">{question}</p>
      <details className="point">
        <summary>简明知识点</summary>
        <p>{item.tip}</p>
      </details>
      <form id="drillForm" onSubmit={submit} key={key}>
        {fields.map(([label, correct, ...choices], i) => {
          const props = {
            name: 'answer',
            'aria-label': label,
            value: a[i],
            disabled: checked,
            onChange: (e) => save(a.map((v, j) => (i === j ? e.target.value : v))),
          }
          const ok = match(a[i], i)
          return (
            <label key={i}>
              <span>{label}</span>
              {choices.length ? (
                <select {...props}>
                  <option value="">请选择</option>
                  {choices.map((t, j) => (
                    <option key={j}>{t}</option>
                  ))}
                </select>
              ) : (
                <input
                  {...props}
                  autoComplete="off"
                  autoCapitalize="none"
                  maxLength={120}
                  spellCheck={false}
                />
              )}
              {checked && (
                <small className={ok ? 'pass' : 'miss'}>
                  {ok ? '✓ 正确' : (a[i] ? '需订正' : '未填') + ' · 参考答案 ' + correct}
                </small>
              )}
            </label>
          )
        })}
        {error && <p role="alert">先填写答案，或点「看答案与思路」</p>}
        {checked && (
          <div ref={ref} tabIndex={-1} id="drillResult" role="status">
            <b>
              {count === fields.length ? '全部答对' : '答对 ' + count + ' / ' + fields.length + ' 空'}
            </b>
            <p>{why}</p>
          </div>
        )}
        <div className="row flow">
          {checked ? (
            <>
              <button
                type="button"
                data-act="drillRetry"
                onClick={() => save(a.map((v, i) => (count !== fields.length && match(v, i) ? v : '')))}
              >
                {count === fields.length ? '再做一次' : '订正错空'}
              </button>
              <button type="button" className="primary" onClick={() => setTab(1 - k)}>
                {k ? '回到变式 1' : '做变式 2'}
              </button>
            </>
          ) : (
            <>
              <button type="submit" className="primary">
                核对答案
              </button>
              <button type="button" data-act="drillSee" onClick={() => save(a, true)}>
                看答案与思路
              </button>
            </>
          )}
          <button type="button" className="flat" onClick={() => setDialog(null)}>
            返回原题
          </button>
        </div>
      </form>
    </div>
  )
}
