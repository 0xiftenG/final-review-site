import Papa from 'papaparse'
import { readSheet } from 'read-excel-file/universal-single-thread'
import { unzipSync } from 'fflate'
import { cleanQuestion, letters, questionIdentity } from './banks.js'
import { key } from './review.js'
import { backupType } from './backup.js'

export const maxFile = 5 * 1024 * 1024
const maxRows = 5000
const titles = {
  type: ['题型', '类型', '题目类型', 'type'],
  stem: ['题目', '题干', '问题', 'stem', 'question'],
  answer: ['答案', '正确答案', '参考答案', 'answer'],
  why: ['解析', '答案解析', '题目解析', '解释', 'why', 'explanation'],
  topic: ['知识点', '考点', '分类', '章节', 'topic'],
  level: ['难度', '题目难度', 'level', 'difficulty'],
  options: ['options', '选项'],
}
const alias = new Map()
for (const [field, names] of Object.entries(titles)) for (const name of names) alias.set(name, field)
for (const letter of letters) {
  const k = letter.toLowerCase()
  for (const name of [k, '选项' + k, k + '选项']) alias.set(name, letter)
}

function headerName(label) {
  const name = String(label ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s*]/g, '')
  return alias.get(name)
}

const types = new Map([
  ['单选', '单选题'],
  ['判断', '判断题'],
  ['多选', '多选题'],
  ['填空', '填空题'],
  ['single', '单选题'],
  ['multiple', '多选题'],
  ['boolean', '判断题'],
  ['fill', '填空题'],
])

function toFields(keys, values) {
  const input = {},
    options = {}
  keys.forEach((k, i) => {
    if (!k) return
    if (k.length === 1) options[k] = values[i]
    else input[k] = values[i]
  })
  if (Object.keys(options).length) input.options = options
  else if (Array.isArray(input.options))
    input.options = Object.fromEntries(input.options.map((v, i) => [letters[i], v]))
  const type = String(input.type ?? '')
    .trim()
    .toLowerCase()
  input.type = types.get(type) ?? type
  return input
}

function limit(rows) {
  if (!rows.length) throw Error('没有找到题目，请检查文件内容')
  if (rows.length > maxRows) throw Error('一次最多导入 5000 道题，请拆分后导入')
}

function tableRows(data) {
  const nonempty = (row) => row.some((v) => v != null && String(v).trim())
  const start = data.findIndex(nonempty)
  if (start < 0) throw Error('表格为空')
  const headers = data[start].map(headerName)
  for (const key of ['type', 'stem', 'answer'])
    if (!headers.includes(key)) throw Error('表头缺少「' + titles[key][0] + '」列，请保留模板的第一行')
  const used = headers.filter(Boolean)
  if (used.length !== new Set(used).size) throw Error('表头存在重复列')
  const records = []
  for (let i = start + 1; i < data.length; i++) {
    if (!nonempty(data[i])) continue
    records.push({ line: i + 1, input: toFields(headers, data[i]) })
  }
  limit(records)
  return { records }
}

function jsonRows(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw Error('JSON 格式有误，请检查引号、括号和逗号')
  }
  if (data?.format === backupType || data?.key === key)
    throw Error('这是进度备份，请前往「我的 → 进度备份」恢复')
  const list = Array.isArray(data) ? data : data?.questions
  if (!Array.isArray(list)) throw Error('JSON 需要题目数组或包含 questions 的题库')
  limit(list)
  const records = list.map((obj, i) => {
    const row = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}
    return { line: i + 1, input: toFields(Object.keys(row).map(headerName), Object.values(row)) }
  })
  return { records, name: typeof data.name === 'string' ? data.name : '' }
}

export function parseText(raw, extension = '') {
  const text = raw.replace(/^\uFEFF/, '')
  if (!text.trim()) throw Error('请先填写内容')
  if (text.length > maxFile) throw Error('文本过大，请拆分后导入')
  if (extension === 'json' || /^\s*[\[{]/.test(text)) return jsonRows(text)
  const parsed = Papa.parse(text, { delimitersToGuess: ['\t', ',', ';'], preview: maxRows + 3 })
  if (parsed.meta.truncated) throw Error('一次最多导入 5000 道题，请拆分后导入')
  if (parsed.errors.some((e) => e.type === 'Quotes')) throw Error('表格引号未配对，请检查内容')
  return tableRows(parsed.data)
}

export async function parseFile(file) {
  if (file.size > maxFile) throw Error('文件不能超过 5 MB，请拆分后导入')
  const ext = file.name.split('.').pop().toLowerCase()
  const name = file.name.replace(/\.[^.]+$/, '')
  if (!['xlsx', 'csv', 'tsv', 'json', 'txt'].includes(ext))
    throw Error('请使用 .xlsx、CSV 或 JSON。旧版 .xls 请先另存为 .xlsx')
  const buffer = await file.arrayBuffer()
  let data
  if (ext === 'xlsx') {
    let size = 0,
      rows
    // Check the ZIP directory without inflating it before the spreadsheet parser runs.
    try {
      unzipSync(new Uint8Array(buffer), {
        filter: (entry) => {
          size += entry.originalSize
          return false
        },
      })
      if (size <= 24 * 1024 * 1024) rows = await readSheet(buffer)
    } catch {
      throw Error('Excel 读取失败，请使用未加密的 .xlsx 文件')
    }
    if (!rows) throw Error('工作簿解压后过大，请移除图片或拆分表格')
    data = tableRows(rows)
  } else {
    let text
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    } catch {
      text = new TextDecoder('gb18030').decode(buffer)
    }
    data = parseText(text, ext)
  }
  return { ...data, name: data.name || name }
}

// Validate without mutating a bank. Only the rows explicitly approved in the preview are added.
export function checkRows(records, existing = []) {
  const seen = new Map(existing.map((q) => [questionIdentity(q), { question: q }]))
  const rows = records.map(({ line, input }) => {
    try {
      const question = cleanQuestion(input)
      const signature = questionIdentity(question)
      const prev = seen.get(signature)
      if (prev) {
        const from = prev.line ? '第 ' + prev.line + ' 行' : '本库第 ' + prev.question.id + ' 题'
        if (JSON.stringify(question.answer) !== JSON.stringify(prev.question.answer)) {
          if (prev.line) prev.error = '与第 ' + line + ' 行答案冲突'
          return { line, error: '与' + from + '答案冲突' }
        }
        return { line, error: '与' + from + '重复', duplicate: true }
      }
      const row = { line, question }
      seen.set(signature, row)
      return row
    } catch (error) {
      return { line, error: error.message }
    }
  })
  return { valid: rows.filter((r) => !r.error), skipped: rows.filter((r) => r.error) }
}
