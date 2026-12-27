import { useState, useEffect, useRef } from 'react'
import { useReview } from './useReview.js'
import { lessons, examples, exercise, checkStep } from './lessons.js'

function Diagram({ practice, phase }) {
  const [packet, setPacket] = useState(0)
  const { diagram, range } = practice
  if (diagram)
    return (
      <details className="learn-demo">
        <summary>逐跳演示 · 点开看报文怎么走</summary>
        <ol className="learn-path" aria-label="报文路径">
          {diagram.nodes.map((node, i) => (
            <li key={i} aria-current={i === packet ? 'step' : undefined}>
              <span>{node}</span>
            </li>
          ))}
        </ol>
        <p className="learn-caption" role="status">
          {diagram.messages[packet]}
        </p>
        <button
          className="flat"
          data-learn="packet"
          onClick={() => setPacket((packet + 1) % diagram.nodes.length)}
        >
          {packet === diagram.nodes.length - 1 ? '重新演示' : '演示下一跳'}
        </button>
      </details>
    )
  if (!range || phase < 2) return null
  const { low, high, value, span, octet, prefix } = range
  const left = Math.max(0, Math.min(256 - 3 * span, low - span))
  const cells = []
  for (let x = left; x <= 255 && cells.length < 3; x += span) cells.push(x)
  return (
    <details className="learn-range" open={phase >= 3}>
      <summary>
        看图找边界 · {octet}数值为 {value}
      </summary>
      <div className="range-track">
        {cells.map((x) => (
          <div key={x} className={'range-cell' + (x === low ? ' current' : '')}>
            <b>
              {x} ～ {x + span - 1}
            </b>
            <small>{x === low ? '包含 ' + value : '相邻子网'}</small>
          </div>
        ))}
      </div>
      <p>
        {value} ÷ {span} 的整数商是 {Math.floor(value / span)}，所以该段从 {low} 到 {high}。
        {prefix < 24 ? '每个第三段值下有 256 个地址，第四段从 0 到 255。' : '只需在第四段内找边界。'}
      </p>
    </details>
  )
}

function Step({ practice, phase, record, save }) {
  const step = practice.steps[phase]
  const [feedback, setFeedback] = useState(() =>
    record.checked ? checkStep(practice, phase, record.draft) : null,
  )
  const checked = feedback?.type === 'correct'
  const advance = useRef(null),
    message = useRef(null)
  useEffect(() => {
    if (checked) advance.current.focus()
    if (feedback) message.current.scrollIntoView({ block: 'nearest' })
  }, [feedback, checked])
  function submit(e) {
    e.preventDefault()
    if (checked) return
    const result = checkStep(practice, phase, record.draft)
    setFeedback(result)
    save({ ...record, checked: result.type === 'correct' }, undefined, true)
  }
  const props = {
    id: 'learnAnswer',
    name: 'answer',
    required: true,
    value: record.draft,
    disabled: checked,
    onChange: (e) => {
      setFeedback(null)
      save({ ...record, draft: e.target.value, checked: false })
    },
  }
  const last = phase + 1 === practice.steps.length
  function next() {
    save({ ...record, phase: phase + 1, draft: '', checked: false, completed: last || record.completed })
    requestAnimationFrame(() => document.querySelector('#learnAnswer, .learn-form button')?.focus())
  }
  return (
    <>
      <form id="learnForm" className="learn-form" onSubmit={submit}>
        <label htmlFor="learnAnswer">
          <b>{step.label}</b>
        </label>
        {step.options.length ? (
          <select {...props}>
            <option value="">请选择</option>
            {step.options.map((x, i) => (
              <option key={i}>{x}</option>
            ))}
          </select>
        ) : (
          <input
            {...props}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={120}
          />
        )}
        <div className="row flow">
          <button className="primary" type="submit" disabled={checked}>
            核对这一步
          </button>
          <button
            type="button"
            className="flat"
            data-learn="hint"
            disabled={checked}
            onClick={() => setFeedback({ type: 'hint', message: step.hint })}
          >
            查看提示
          </button>
          <button
            type="button"
            className="flat"
            data-learn="reveal"
            id="learnReveal"
            hidden={!feedback || checked}
            onClick={() =>
              setFeedback({ type: 'hint', message: '本步答案为 ' + step.answer + '。' + step.why })
            }
          >
            查看本步答案
          </button>
        </div>
        {checked && (
          <button
            type="button"
            ref={advance}
            className="primary learn-advance"
            data-learn="advance"
            onClick={next}
          >
            {last ? '完成本题' : '下一步'}
          </button>
        )}
      </form>
      {feedback && (
        <p ref={message} id="learnFeedback" role="status" className={'learn-' + feedback.type}>
          {feedback.message}
        </p>
      )}
    </>
  )
}

function newRecord(prev) {
  return {
    seed: Math.floor(Math.random() * 4294967296),
    version: prev ? prev.version + 1 : 0,
    phase: 0,
    draft: '',
    checked: false,
    completed: prev?.completed || false,
  }
}

export default function Lesson() {
  const { db, setDb, start } = useReview()
  const { active, entries } = db.lessons || { active: 0, entries: {} }
  const [initial] = useState(() => newRecord())
  const record = entries[active] || initial
  useEffect(() => {
    if (!entries[active])
      setDb((prev) => ({ ...prev, lessons: { active, entries: { ...entries, [active]: initial } } }))
  }, [active, entries, initial, setDb])
  function save(value, index = active, submitted = false) {
    setDb(
      { ...db, lessons: { active: index, entries: { ...entries, [index]: value } } },
      submitted
        ? {
            kind: 'lesson',
            target: [index, value.seed, value.version, value.phase].join('-'),
            answer: [value.draft],
            correct: value.checked,
          }
        : null,
    )
  }
  function open(i, replace = false) {
    save(!replace && entries[i] ? entries[i] : newRecord(entries[i]), i)
    document.getElementById('learnLesson').focus()
  }
  const lesson = lessons[active]
  const practice = exercise(active, record)
  const [title, ...lines] = examples[active]
  const total = practice.steps.length,
    phase = Math.min(total, record.phase)
  const done = phase === total,
    more = active === 0 && record.version < 2
  const links = lesson.ids.map((n) => (
    <button key={n} data-learn={'original-' + n} onClick={() => start({ term: String(n) })}>
      做原题 {n}
    </button>
  ))
  return (
    <div className="learn">
      <label htmlFor="learnLesson" className="hint">
        选择课程
      </label>
      <select id="learnLesson" value={active} onChange={(e) => open(Number(e.target.value))}>
        {lessons.map((l, i) => (
          <option value={i} key={i}>
            {l.name}
            {entries[i]?.completed ? ' ✓' : ''}
          </option>
        ))}
      </select>
      <p className="learn-note">{lesson.note}</p>
      <details className="learn-range" key={active}>
        <summary>先看例题 · {title}</summary>
        <ol className="learn-recap">
          {lines.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ol>
      </details>
      <p className="learn-question">{practice.prompt}</p>
      <Diagram key={'demo' + record.seed} practice={practice} phase={phase} />
      <div className="learn-count">
        <span>{done ? '完成 ' + total + ' 步' : '第 ' + (phase + 1) + ' / ' + total + ' 步'}</span>
        <progress max={total} value={phase} aria-label="本题进度" />
      </div>
      {phase > 0 && !done && (
        <details className="learn-trail">
          <summary>
            上一步 · {practice.steps[phase - 1].label}　{practice.steps[phase - 1].answer}
          </summary>
          <ol className="learn-recap">
            {practice.steps.slice(0, phase).map((s, i) => (
              <li key={i}>
                {s.label}　<b>{s.answer}</b>
              </li>
            ))}
          </ol>
        </details>
      )}
      {done ? (
        <section className="learn-form">
          <h3>已完成本题</h3>
          <details>
            <summary>回顾全部步骤</summary>
            <ol className="learn-recap">
              {practice.steps.map((x, i) => (
                <li key={i}>
                  <b>{x.label}</b>
                  <br />
                  {x.answer}
                </li>
              ))}
            </ol>
          </details>
          <div className="row flow">
            {more && (
              <button className="primary" data-learn="new" onClick={() => open(active, true)}>
                {record.version === 0 ? '继续练 /21' : '挑战边界地址'}
              </button>
            )}
            <button
              className="primary"
              data-learn="next"
              onClick={() => open((active + 1) % lessons.length)}
            >
              {active + 1 < lessons.length ? '下一节' : '回到子网计算'}
            </button>
            {links}
          </div>
        </section>
      ) : (
        <Step
          key={[active, record.seed, phase].join('-')}
          practice={practice}
          phase={phase}
          record={record}
          save={save}
        />
      )}
      <div className="row flow learn-links">
        {!(done && more) && (
          <button data-learn="new" onClick={() => open(active, true)}>
            换一道同类题
          </button>
        )}
        {!done && links}
      </div>
    </div>
  )
}
