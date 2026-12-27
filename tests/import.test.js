import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { zipSync } from 'fflate'
import { parseText, parseFile, checkRows, maxFile } from '../src/importQuestions.js'
import { createBank, initialLibrary } from '../src/banks.js'
import { backupData, portableBank } from '../src/backup.js'

test('实际 Excel 模板读取首张工作表，支持四种题型和题目 JSON 往返', async () => {
  const bytes = await readFile(new URL('../src/template.xlsx', import.meta.url))
  const data = await parseFile(new File([bytes], '数据结构.XLSX'))
  assert.equal(data.name, '数据结构')
  const { valid, skipped } = checkRows(data.records)
  assert.deepEqual(skipped, [])
  assert.deepEqual(
    valid.map((r) => r.question.answer),
    ['B', 'A', 'AC', ['先序', '后序']],
  )
  const questions = valid.map((r) => r.question)
  const bank = createBank('数据结构', [], questions)
  const exported = portableBank(bank)
  const json = await parseFile(new File([JSON.stringify(exported)], '测试.json'))
  assert.equal(json.name, bank.name)
  assert.deepEqual(
    checkRows(json.records).valid.map((r) => r.question),
    questions,
  )
  assert.equal(checkRows(json.records, bank.questions).valid.length, 0)
})

test('CSV 支持 BOM、引号、逗号和换行，粘贴支持制表符、别名和空行', () => {
  const csv = parseText(
    '\uFEFF题目类型,题干,选项A,选项B,正确答案,答案解析,章节,难度\r\n单选,"甲,乙",0,1,b,"第 1 行\n第 2 行",数制,较难\r\n',
  )
  const { valid } = checkRows(csv.records)
  assert.equal(valid[0].question.why, '第 1 行\n第 2 行')
  assert.equal(valid[0].question.stem, '甲,乙')
  assert.equal(valid[0].question.options.A, '0')
  const pasted = checkRows(
    parseText('类型\t问题\t答案\n判断\t命题一\tTRUE\n\n填空题\t填两空\t甲|乙\n判断题\t\t错').records,
  )
  assert.deepEqual(
    pasted.valid.map((q) => q.line),
    [2, 4],
  )
  assert.deepEqual(
    pasted.valid.map((q) => q.question.answer),
    ['A', ['甲', '乙']],
  )
  assert.equal(pasted.skipped[0].line, 5)
})

test('导入按题目和选项去重，冲突行不覆盖，跳过非法选项', () => {
  const data = parseText(
    '题型,题目,A,B,答案\n单选,相同题,甲,乙,B\n单选,相同题,甲,乙,B\n单选,相同题,甲,乙,A\n单选,相同题,另一个,乙,A\n单选,错选项,甲,乙,D\n判断,合法题,,,对',
  )
  const result = checkRows(data.records)
  assert.deepEqual(
    result.valid.map((q) => q.line),
    [5, 7],
  )
  assert.deepEqual(
    result.skipped.map((q) => q.line),
    [2, 3, 4, 6],
  )
  assert.equal(result.skipped[1].duplicate, true)
  const bank = createBank('已有', [], [result.valid[0].question])
  const before = JSON.stringify(bank)
  const checked = checkRows(data.records, bank.questions)
  assert.equal(checked.valid.length, 1)
  assert.equal(JSON.stringify(bank), before)
})

test('JSON 数组可用中英文列名，保留 0 与布尔值', () => {
  const { records } = parseText(
    JSON.stringify([
      { 题型: '判断', 题干: '零为真', 答案: false },
      { type: 'multiple', stem: '两个选项', options: ['甲', '乙', '丙'], answer: ['C', 'B'] },
      { type: 'fill', stem: '零', answer: 0 },
      null,
    ]),
  )
  const { valid, skipped } = checkRows(records)
  assert.deepEqual(
    valid.map((q) => q.question.answer),
    ['B', 'BC', ['0']],
  )
  assert.equal(skipped.length, 1)
})

test('文件、行数、解压体积和表头有边界，拒绝错误的备份入口', async () => {
  for (const text of [
    '',
    '题目,答案\n未写类型,对',
    '题型,题目,题干,答案\n判断,问题,问题,对',
    '[无效 JSON]',
    '题型,题目,答案\n判断,"不配对,对',
    JSON.stringify(backupData(initialLibrary())),
  ])
    assert.throws(() => parseText(text))
  const many = '题型,题目,答案\n' + '判断,测试,对\n'.repeat(5001)
  assert.throws(() => parseText(many), /5000/)
  await assert.rejects(parseFile(new File(['x'], '旧表.xls')), /另存为/)
  await assert.rejects(parseFile(new File(['坏文件'], 'a.xlsx')), /读取失败/)
  await assert.rejects(parseFile(new File([new Uint8Array(maxFile + 1)], 'a.xlsx')), /5 MB/)
  const zip = zipSync({ 'large.xml': new Uint8Array(24 * 1024 * 1024 + 1) }, { level: 1 })
  await assert.rejects(parseFile(new File([zip], 'a.xlsx')), /过大/)
})
