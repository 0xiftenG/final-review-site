import { useMemo, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { Download, FileSpreadsheet, Upload } from 'lucide-react'
import { useReview } from './useReview.js'
import { appendQuestions, createBank, maxName } from './banks.js'
import { key } from './review.js'
import { checkRows, parseFile, parseText } from './importQuestions.js'
import template from './template.xlsx?url'

function Files({ read, busy, onError }) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    disabled: busy,
    multiple: false,
    accept: {
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
      'application/json': ['.json'],
      'text/csv': ['.csv'],
      'text/plain': ['.tsv', '.txt'],
    },
    onDrop: (files, errors) => {
      if (errors.length || files.length !== 1)
        return onError('一次请选择一个 .xlsx、CSV 或 JSON 文件。旧版 .xls 请先另存为 .xlsx')
      read(files[0])
    },
    onError: () => onError('无法打开文件，请重试'),
  })
  return (
    <>
      <div
        {...getRootProps({
          className: 'dropArea' + (isDragActive ? ' dragging' : ''),
          role: 'button',
          'aria-label': '选择题目文件',
        })}
      >
        <input {...getInputProps({ id: 'questionFile' })} />
        <Upload />
        <b>{busy ? '正在读取…' : isDragActive ? '松开以读取文件' : '选择文件或拖到这里'}</b>
        <small>Excel (.xlsx)、CSV、JSON · 最多 5 MB</small>
      </div>
      <a className="templateLink" href={template} download="题库导入模板.xlsx">
        <FileSpreadsheet />
        下载 Excel 模板
        <Download />
      </a>
    </>
  )
}

function Preview({ valid, skipped }) {
  const [visible, show] = useState(3)
  return (
    <section className="preview">
      <div role="status">
        <b>可导入 {valid.length} 题</b> · 跳过 {skipped.length} 行
      </div>
      {!!skipped.length && (
        <details className="importErrors" open>
          <summary>查看跳过原因</summary>
          <ul>
            {skipped.map((row) => (
              <li key={row.line}>
                第 {row.line} 行 · {row.error}
              </li>
            ))}
          </ul>
        </details>
      )}
      {valid.slice(0, visible).map(({ line, question: q }) => (
        <details key={line} className="sample">
          <summary>
            <small>
              第 {line} 行 · {q.type} · {q.level}
            </small>
            <span>{q.stem}</span>
          </summary>
          <div>
            {Object.entries(q.options).map(([k, v]) => (
              <div key={k}>
                {k}　{v}
              </div>
            ))}
            <b>答案　{q.blanks ? q.answer.join(' | ') : q.answer}</b>
            <div>
              {q.topic}
              {q.why && ' · ' + q.why}
            </div>
          </div>
        </details>
      ))}
      {visible < valid.length && (
        <button type="button" className="text" onClick={() => show(visible + 10)}>
          查看更多预览
        </button>
      )}
    </section>
  )
}

export default function Import() {
  const { library, bank, page, saveBank, sync } = useReview()
  const [data, setData] = useState(null)
  const [target, select] = useState(page === 'bank' && bank.id !== key ? bank.id : '')
  const [name, rename] = useState('')
  const [paste, showPaste] = useState(false)
  const [text, write] = useState('')
  const [error, showError] = useState('')
  const [busy, loading] = useState(false)
  const selected = library.banks.find((b) => b.id === target)
  const rows = useMemo(() => data && checkRows(data.records, selected?.questions), [data, selected])

  async function read(file) {
    loading(true)
    showError('')
    try {
      const parsed = file ? await parseFile(file) : parseText(text)
      setData(parsed)
      if (parsed.name) rename(parsed.name.slice(0, maxName))
    } catch (error) {
      showError(error.message)
    } finally {
      loading(false)
    }
  }
  function submit() {
    try {
      const valid = rows.valid.map((r) => r.question)
      const updated = selected
        ? appendQuestions(selected, valid)
        : createBank(name, library.banks, valid)
      saveBank(updated, '已导入 ' + valid.length + ' 道题')
    } catch (error) {
      showError(error.message)
    }
  }
  const custom = library.banks.filter((b) => b.id !== key)
  return (
    <div className="editor">
      {!data ? (
        <>
          <div className="sourceToggle">
            <button
              aria-pressed={!paste}
              disabled={busy}
              onClick={() => {
                showPaste(false)
                showError('')
              }}
            >
              导入文件
            </button>
            <button
              aria-pressed={paste}
              disabled={busy}
              onClick={() => {
                showPaste(true)
                showError('')
              }}
            >
              粘贴内容
            </button>
          </div>
          {paste ? (
            <>
              <label>
                粘贴带表头的表格或 JSON
                <textarea
                  value={text}
                  rows={6}
                  onChange={(e) => write(e.target.value)}
                  placeholder={'题型,题目,答案\n判断题,队列先进先出。,对'}
                />
              </label>
              <button className="primary" disabled={!text.trim()} onClick={() => read()}>
                检查并预览
              </button>
            </>
          ) : (
            <Files {...{ read, busy, onError: showError }} />
          )}
          {error && <p role="alert">{error}</p>}
          <small>
            文件在本机解析。{sync.connected && '确认导入后，题目会同步到已配对设备。'}Excel
            使用第一张工作表，首行需有题型、题目、答案，最多 5000 道。选择题请按 A 到 H 连续填写选项。
          </small>
        </>
      ) : (
        <>
          {custom.length > 0 && page !== 'bank' ? (
            <label>
              导入到
              <select
                value={target}
                onChange={(e) => {
                  select(e.target.value)
                  showError('')
                }}
              >
                <option value="">新建题库</option>
                {custom.map((b) => (
                  <option key={b.id} value={b.id}>
                    追加至 {b.name}
                  </option>
                ))}
              </select>
            </label>
          ) : selected ? (
            <b>追加至「{selected.name}」</b>
          ) : null}
          {!selected && (
            <label>
              新题库名称
              <input
                value={name}
                onChange={(e) => {
                  rename(e.target.value)
                  showError('')
                }}
                placeholder="填写科目名称"
                maxLength={maxName}
              />
            </label>
          )}
          <Preview key={target} {...rows} />
          {error && <p role="alert">{error}</p>}
          <div className="buttonPair">
            <button
              onClick={() => {
                setData(null)
                showError('')
              }}
            >
              重新选择
            </button>
            <button
              className="primary"
              disabled={!rows.valid.length || (!selected && !name.trim())}
              onClick={submit}
            >
              {rows.skipped.length ? '仅导入' : '确认导入'} {rows.valid.length} 题
            </button>
          </div>
        </>
      )}
    </div>
  )
}
