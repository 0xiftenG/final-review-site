import { useState } from 'react'
import { Download, Minus, Plus, Trash2 } from 'lucide-react'
import { useReview } from './useReview.js'
import { questionTypes } from './review.js'
import { levelLabels } from './drills.js'
import {
  appendQuestions,
  bankName,
  changesGrading,
  choiceTypes,
  cleanQuestion,
  createBank,
  deleteQuestion,
  editQuestion,
  letters,
  maxName,
} from './banks.js'
import { downloadJson, portableBank } from './backup.js'

function Confirm({ children, confirm, cancel, label }) {
  const { sync } = useReview()
  return (
    <div className="editor">
      <p>{children}</p>
      {sync.connected && <small className="syncWarning">这项更改会同步到其他已配对设备。</small>}
      <div className="buttonPair">
        <button type="button" onClick={cancel}>
          取消
        </button>
        <button type="button" className="danger" onClick={confirm}>
          {label}
        </button>
      </div>
    </div>
  )
}

export function BankEditor() {
  const { dialog, bank, library, saveBank, removeBank } = useReview()
  const creating = dialog === 'create'
  const [name, rename] = useState(creating ? '' : bank.name)
  const [error, showError] = useState('')
  const [confirm, setConfirm] = useState(false)
  function save(e) {
    e.preventDefault()
    try {
      if (creating) saveBank(createBank(name, library.banks), '已创建题库')
      else saveBank({ ...bank, name: bankName(name, library.banks, bank.id) }, '已保存题库名称')
    } catch (error) {
      showError(error.message)
    }
  }
  if (confirm)
    return (
      <Confirm label="确认删除题库" cancel={() => setConfirm(false)} confirm={removeBank}>
        删除「{bank.name}」及其 {bank.questions.length}{' '}
        道题和全部进度？删除后无法撤销。需要保留进度时，请先在「我的」导出备份。
      </Confirm>
    )
  return (
    <form className="editor" onSubmit={save}>
      <label>
        题库名称
        <input
          value={name}
          maxLength={maxName}
          required
          onChange={(e) => {
            rename(e.target.value)
            showError('')
          }}
          placeholder="例如，数据结构"
        />
      </label>
      {creating && <small>每个题库独立保存进度、收藏、错题和考试日期。</small>}
      {error && <p role="alert">{error}</p>}
      <button className="primary" type="submit">
        {creating ? '创建题库' : '保存名称'}
      </button>
      {!creating && (
        <>
          <hr className="rule" />
          <button
            type="button"
            onClick={() => downloadJson(portableBank(bank), bank.name + '-题目')}
            disabled={!bank.questions.length}
          >
            <Download />
            导出题目 JSON
          </button>
          <small>仅导出题目和答案，适合分享。带进度的完整备份请前往「我的」。</small>
          <button className="danger" type="button" onClick={() => setConfirm(true)}>
            <Trash2 />
            删除题库
          </button>
        </>
      )}
    </form>
  )
}

function Options({ type, values, update, answer, choose }) {
  const multiple = type === '多选题'
  function select(key) {
    if (!multiple) choose(key)
    else choose(answer.includes(key) ? answer.replace(key, '') : answer + key)
  }
  return (
    <fieldset>
      <legend>选项与答案</legend>
      <small>勾选正确答案{multiple ? '，至少选两项' : ''}。末尾空白选项会自动忽略。</small>
      {values.map((value, i) => {
        const key = letters[i]
        return (
          <div className="optionInput" key={key}>
            <label>
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name="correct"
                checked={answer.includes(key)}
                aria-label={key + ' 为正确答案'}
                onChange={() => select(key)}
              />
              {key}
            </label>
            <input
              value={value}
              placeholder={'选项 ' + key}
              aria-label={'选项 ' + key}
              maxLength={1000}
              onChange={(e) => update(values.map((v, j) => (i === j ? e.target.value : v)))}
            />
          </div>
        )
      })}
      <div className="split">
        <button
          className="text"
          type="button"
          disabled={values.length >= letters.length}
          onClick={() => update(values.concat(''))}
        >
          <Plus />
          添加选项
        </button>
        <button
          className="flat"
          type="button"
          disabled={values.length <= 2}
          onClick={() => {
            choose(answer.replace(letters[values.length - 1], ''))
            update(values.slice(0, -1))
          }}
        >
          <Minus />
          移除末项
        </button>
      </div>
    </fieldset>
  )
}

export function QuestionEditor() {
  const { catalog, bank, editingId, saveBank } = useReview()
  const old = catalog.take(editingId)
  const [type, changeType] = useState(old?.type ?? '单选题')
  const [options, update] = useState(
    choiceTypes.includes(old?.type) ? Object.values(old.options) : ['', '', '', ''],
  )
  const [answers, changeAnswers] = useState(
    old ? { [old.type]: old.blanks ? old.answer.join('|') : old.answer } : {},
  )
  const [error, showError] = useState('')
  const [confirm, setConfirm] = useState(null)
  const [details, write] = useState({
    stem: old?.stem || '',
    why: old?.why || '',
    topic: old?.topic || '',
    level: old?.level || '基础',
  })
  const answer = answers[type] ?? ''
  function choose(value) {
    changeAnswers({ ...answers, [type]: value })
  }
  function field(key) {
    return { value: details[key], onChange: (e) => write({ ...details, [key]: e.target.value }) }
  }
  const add = (question) => saveBank(appendQuestions(bank, [question]), '已添加题目')
  const save = (question) => saveBank(editQuestion(bank, editingId, question), '已更新题目')
  function submit(e) {
    e.preventDefault()
    try {
      const question = cleanQuestion({
        ...details,
        type,
        answer,
        options: choiceTypes.includes(type)
          ? Object.fromEntries(options.map((v, i) => [letters[i], v]))
          : type === '判断题' && old?.type === type
            ? old.options
            : undefined,
      })
      if (!old) return add(question)
      if (changesGrading(old, question) && bank.progress.rows[editingId]) {
        setConfirm(question)
        return
      }
      save(question)
    } catch (error) {
      showError(error.message)
    }
  }
  function confirmEdit() {
    try {
      save(confirm)
    } catch (error) {
      showError(error.message)
      setConfirm(null)
    }
  }
  if (confirm === 'delete')
    return (
      <Confirm
        label="确认删除题目"
        cancel={() => setConfirm(null)}
        confirm={() => saveBank(deleteQuestion(bank, editingId), '已删除题目')}
      >
        删除第 {editingId} 题、收藏和该题的所有作答记录？其他题号会保留。删除后无法撤销。
      </Confirm>
    )
  if (confirm)
    return (
      <Confirm label="确认修改" cancel={() => setConfirm(null)} confirm={confirmEdit}>
        题目或答案已变更，将重置这道题的练习进度，保留收藏和历史作答明细。
      </Confirm>
    )
  return (
    <form className="editor" onSubmit={submit} onChange={() => showError('')}>
      <div className="fieldPair">
        <label>
          题型
          <select value={type} onChange={(e) => changeType(e.target.value)}>
            {questionTypes.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          难度
          <select {...field('level')}>
            {levelLabels.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        题目
        <textarea {...field('stem')} placeholder="输入题干" maxLength={4000} required rows={3} />
      </label>
      {choiceTypes.includes(type) ? (
        <Options {...{ type, values: options, update, answer, choose }} />
      ) : type === '判断题' ? (
        <label>
          正确答案
          <select value={answer} onChange={(e) => choose(e.target.value)}>
            <option value="">请选择</option>
            {Object.entries(old?.type === type ? old.options : { A: '对', B: '错' }).map(
              ([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ),
            )}
          </select>
        </label>
      ) : (
        <label>
          正确答案
          <input
            value={answer}
            onChange={(e) => choose(e.target.value)}
            maxLength={3000}
            placeholder="例如，先序|后序"
          />
          <small>按顺序填写，每空用半角竖线 | 分隔。</small>
        </label>
      )}
      <label>
        知识点
        <input placeholder="选填，默认归入未分类" maxLength={80} {...field('topic')} />
      </label>
      <label>
        解析
        <textarea rows={2} maxLength={4000} placeholder="选填，答题后显示" {...field('why')} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary">
        {old ? '保存修改' : '添加题目'}
      </button>
      {old && (
        <button type="button" className="danger" onClick={() => setConfirm('delete')}>
          <Trash2 />
          删除题目
        </button>
      )}
    </form>
  )
}
