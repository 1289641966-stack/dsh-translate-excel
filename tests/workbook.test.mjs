import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  WorkbookError, loadWorkbook, applyProposals, applyPhoneticUpdates, summarizeWorkbook,
  missingPhoneticEntries, normalizeTerm,
} from '../lib/workbook.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const originalPath = path.resolve(here, 'fixtures', '英语词汇表.xlsx')

test('fixture workbook loads with both four-column tables including IPA', async () => {
  const buffer = await readFile(originalPath)
  const workbook = loadWorkbook(buffer)
  const summary = summarizeWorkbook(workbook)
  assert.deepEqual(Object.keys(summary), ['vocabulary', 'phrases'])
  assert.equal(summary.vocabulary.sheetName, '词汇')
  assert.equal(summary.phrases.sheetName, '短语')
  assert.equal(summary.vocabulary.count, 10)
  assert.equal(summary.phrases.count, 6)
  assert.equal(workbook.sheets.get('vocabulary').range.startRow, 5)
  assert.deepEqual(workbook.sheets.get('vocabulary').columnsLetters, ['B', 'C', 'D', 'E'])
  const quantum = workbook.sheets.get('vocabulary').lookup.get('quantum')
  assert.equal(quantum.term, 'quantum')
  assert.equal(quantum.phonetic, '/ˈkwɑntəm/')
  assert.equal(quantum.meaning, '量子，量子的')
  assert.equal(workbook.sheets.get('phrases').lookup.get('mutual information').count, 50)
  assert.equal(workbook.sheets.get('phrases').lookup.get('mutual information').phonetic, '/ˈmjuʧuəl ˌɪnfərˈmeɪʃən/')
  assert.deepEqual(missingPhoneticEntries(workbook).map(item => [item.kind, item.term]), [
    ['vocabulary', 'PDFs'], ['phrases', 'new method'],
  ])
})

test('new entries append with IPA and existing entries increment or fill a blank IPA without overwriting definitions', async () => {
  const original = await readFile(originalPath)
  const originalCopy = Buffer.from(original)
  const baseline = loadWorkbook(original)
  const before = summarizeWorkbook(baseline)
  const quantumBefore = baseline.sheets.get('vocabulary').lookup.get('quantum').count
  const quantumIpa = baseline.sheets.get('vocabulary').lookup.get('quantum').phonetic
  const pdfsWordBefore = baseline.sheets.get('vocabulary').lookup.get('pdfs').count
  const pdfsWordIpaBefore = baseline.sheets.get('vocabulary').lookup.get('pdfs').phonetic
  const pdfsPhraseBefore = baseline.sheets.get('phrases').lookup.get('pdfs').count
  const mutualBefore = baseline.sheets.get('phrases').lookup.get('mutual information').count
  const mutualIpa = baseline.sheets.get('phrases').lookup.get('mutual information').phonetic
  const vocabularyStyle = baseline.sheets.get('vocabulary').style
  const newWord = 'workbookfixtureword'
  const newPhrase = 'workbook fixture phrase'
  const specialPhrase = 'R&D fixture phrase'
  assert.equal(pdfsWordIpaBefore, '')
  assert.equal(baseline.sheets.get('vocabulary').lookup.has(newWord), false)
  assert.equal(baseline.sheets.get('phrases').lookup.has(newPhrase), false)
  assert.equal(baseline.sheets.get('phrases').lookup.has(specialPhrase.toLowerCase()), false)
  const result = applyProposals(baseline, [
    { kind: 'vocabulary', term: newWord, phonetic: '/ˈwɜrkˌbʊk/ˌfɪkstʃərˌwɜrd/', meaning: '工作簿测试词', occurrences: 3 },
    { kind: 'vocabulary', term: 'quantum', phonetic: '/ˈkwɑntəm/', meaning: '不应覆盖既有释义', occurrences: 2 },
    { kind: 'vocabulary', term: 'PDFs', phonetic: '/ˌpi di ˈɛfs/', meaning: '不应覆盖既有释义', occurrences: 1 },
    { kind: 'phrases', term: 'mutual information', phonetic: '/should-not-overwrite/', meaning: '不应覆盖既有释义', occurrences: 4 },
    { kind: 'phrases', term: newPhrase, phonetic: '/ˈwɜrkˌbʊk ˈfɪkstʃər freɪz/', meaning: '工作簿测试短语', occurrences: 1 },
    { kind: 'phrases', term: specialPhrase, phonetic: '/ˌɑr ænd di ˈfɪkstʃər freɪz/', meaning: '研发与 <测试> & 更多', occurrences: 1 },
  ])
  assert.ok(result.buffer)
  assert.equal(result.records.length, 6)
  const newWordRecord = result.records.find(record => record.term === newWord)
  assert.equal(newWordRecord.term, newWord)
  assert.equal(newWordRecord.phonetic, '/ˈwɜrkˌbʊk/ˌfɪkstʃərˌwɜrd/')
  assert.equal(newWordRecord.meaning, '工作簿测试词')
  assert.equal(newWordRecord.sheet, 'vocabulary')
  assert.equal(newWordRecord.sheetName, '词汇')
  assert.equal(newWordRecord.occurrences, 3)
  assert.equal(newWordRecord.before, null)
  assert.equal(newWordRecord.after, 3)
  assert.equal(newWordRecord.status, 'new')
  const quantumRecord = result.records.find(record => record.term === 'quantum')
  assert.deepEqual({ before: quantumRecord.before, after: quantumRecord.after, status: quantumRecord.status }, { before: quantumBefore, after: quantumBefore + 2, status: 'updated' })
  assert.equal(quantumRecord.meaning, baseline.sheets.get('vocabulary').lookup.get('quantum').meaning)
  assert.equal(quantumRecord.phonetic, quantumIpa)
  assert.equal(quantumRecord.phoneticFilled, undefined)
  const pdfsRecord = result.records.find(record => record.term === 'PDFs')
  assert.equal(pdfsRecord.sheet, 'vocabulary')
  assert.equal(pdfsRecord.before, pdfsWordBefore)
  assert.equal(pdfsRecord.after, pdfsWordBefore + 1)
  assert.equal(pdfsRecord.phonetic, '/ˌpi di ˈɛfs/')
  assert.equal(pdfsRecord.phoneticFilled, true)
  assert.equal(pdfsPhraseBefore, 5)
  const mutualRecord = result.records.find(record => record.term === 'mutual information')
  assert.equal(mutualRecord.after, mutualBefore + 4)
  assert.equal(mutualRecord.meaning, '互信息')
  assert.equal(mutualRecord.phonetic, mutualIpa)
  assert.equal(mutualRecord.phoneticFilled, undefined)
  const updated = loadWorkbook(result.buffer)
  const after = summarizeWorkbook(updated)
  assert.equal(after.vocabulary.count, before.vocabulary.count + 1)
  assert.equal(after.phrases.count, before.phrases.count + 2)
  assert.equal(after.vocabulary.lastRow, before.vocabulary.lastRow + 1)
  assert.equal(after.phrases.lastRow, before.phrases.lastRow + 2)
  assert.equal(updated.sheets.get('vocabulary').lookup.get(newWord).count, 3)
  assert.equal(updated.sheets.get('vocabulary').lookup.get(newWord).phonetic, '/ˈwɜrkˌbʊk/ˌfɪkstʃərˌwɜrd/')
  assert.equal(updated.sheets.get('vocabulary').lookup.get(newWord).meaning, '工作簿测试词')
  assert.equal(updated.sheets.get('vocabulary').lookup.get('quantum').count, quantumBefore + 2)
  assert.equal(updated.sheets.get('vocabulary').lookup.get('quantum').phonetic, quantumIpa)
  assert.equal(updated.sheets.get('vocabulary').lookup.get('pdfs').count, pdfsWordBefore + 1)
  assert.equal(updated.sheets.get('vocabulary').lookup.get('pdfs').phonetic, '/ˌpi di ˈɛfs/')
  assert.equal(updated.sheets.get('phrases').lookup.get('pdfs').count, pdfsPhraseBefore)
  assert.equal(updated.sheets.get('phrases').lookup.get('pdfs').phonetic, '/ˌpi di ˈɛfs/')
  assert.equal(updated.sheets.get('phrases').lookup.get('mutual information').count, mutualBefore + 4)
  assert.equal(updated.sheets.get('phrases').lookup.get('mutual information').phonetic, mutualIpa)
  assert.equal(updated.sheets.get('phrases').lookup.get('workbook fixture phrase').meaning, '工作簿测试短语')
  assert.equal(updated.sheets.get('phrases').lookup.get('workbook fixture phrase').phonetic, '/ˈwɜrkˌbʊk ˈfɪkstʃər freɪz/')
  assert.equal(updated.sheets.get('phrases').lookup.get('r&d fixture phrase').meaning, '研发与 <测试> & 更多')
  assert.equal(result.missingPhonetics, 1)
  assert.equal(result.stats.vocabulary.count, before.vocabulary.count + 1)
  for (const sheet of updated.sheets.values()) {
    const ref = sheet.range.toA1()
    assert.match(sheet.tableXml, new RegExp(`<table[^>]*\\bref="${ref}"`))
    assert.match(sheet.tableXml, new RegExp(`<autoFilter[^>]*\\bref="${ref}"`))
    assert.match(sheet.xml, new RegExp(`<dimension[^>]*\\bref="B2:E${sheet.range.endRow}"`))
  }
  assert.equal(updated.sheets.get('vocabulary').xml.includes('workbookfixtureword'), true)
  assert.equal(updated.sheets.get('phrases').xml.includes('R&amp;D fixture phrase'), true)
  assert.equal(updated.sheets.get('phrases').xml.includes('研发与 &lt;测试&gt; &amp; 更多'), true)
  const newWordRow = updated.sheets.get('vocabulary').lastDataRow
  const rowStyle = vocabularyStyle.rowS ? ` s="${vocabularyStyle.rowS}"` : ''
  const cellStyle = vocabularyStyle.cells[0] ? ` s="${vocabularyStyle.cells[0]}"` : ''
  assert.ok(updated.sheets.get('vocabulary').xml.includes(`<row r="${newWordRow}"${rowStyle}><c r="B${newWordRow}"${cellStyle} t="inlineStr">`))
  assert.ok(updated.sheets.get('vocabulary').xml.includes(`<c r="C${newWordRow}"`))
  assert.deepEqual(original, originalCopy, 'applyProposals must not mutate the input buffer')
})

test('applyPhoneticUpdates fills only blank IPA cells and preserves existing IPA and counts', async () => {
  const original = await readFile(originalPath)
  const workbook = loadWorkbook(original)
  const before = summarizeWorkbook(workbook)
  const result = applyPhoneticUpdates(workbook, [
    { kind: 'phrases', term: 'new method', phonetic: '/nu ˈmɛθəd/' },
    { kind: 'vocabulary', term: 'PDFs', phonetic: '/ˌpi di ˈɛfs/' },
    { kind: 'vocabulary', term: 'quantum', phonetic: '/do-not-overwrite/' },
    { kind: 'vocabulary', term: 'not-in-book', phonetic: '/noʊt/' },
  ])
  assert.equal(result.updated, 2)
  assert.ok(result.buffer)
  const updated = loadWorkbook(result.buffer)
  assert.deepEqual(summarizeWorkbook(updated), before)
  assert.equal(updated.sheets.get('vocabulary').lookup.get('pdfs').phonetic, '/ˌpi di ˈɛfs/')
  assert.equal(updated.sheets.get('phrases').lookup.get('new method').phonetic, '/nu ˈmɛθəd/')
  assert.equal(updated.sheets.get('vocabulary').lookup.get('quantum').phonetic, '/ˈkwɑntəm/')
  assert.deepEqual(missingPhoneticEntries(updated), [])
  assert.equal(applyPhoneticUpdates(loadWorkbook(result.buffer), []).updated, 0)
})

test('other workbook parts keep their exact uncompressed contents', async () => {
  const original = await readFile(originalPath)
  const before = loadWorkbook(original)
  const changed = new Set(['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/tables/table1.xml', 'xl/tables/table2.xml'])
  const result = applyProposals(before, [
    { kind: 'vocabulary', term: 'partpreservationtest', phonetic: '/pɑrt/', meaning: '部件保留测试', occurrences: 1 },
    { kind: 'phrases', term: 'part preservation phrase', phonetic: '/pɑrt ˌprɛzərˈveɪʃən freɪz/', meaning: '部件保留短语', occurrences: 1 },
  ])
  const after = loadWorkbook(result.buffer)
  assert.deepEqual([...before.byName.keys()], [...after.byName.keys()])
  for (const [name, entry] of before.byName) {
    if (!changed.has(name)) assert.deepEqual(after.byName.get(name).data, entry.data, name)
  }
  assert.deepEqual(before.sheets.get('vocabulary').style, after.sheets.get('vocabulary').style)
  assert.deepEqual(before.sheets.get('phrases').style, after.sheets.get('phrases').style)
  assert.match(after.byName.get('xl/styles.xml').data.toString('utf8'), /<cellXfs count="\d+">/)
  assert.match(after.byName.get('xl/workbook.xml').data.toString('utf8'), /_xlnm\.Print_Titles/)
})

test('literal dollar patterns in generated terms, IPA and meanings are never expanded as replacements', async () => {
  const original = await readFile(originalPath)
  const term = 'cost $& value'
  const meaning = "含 $&、$$、$'、$` 与 $1 的测试释义"
  const result = applyProposals(loadWorkbook(original), [
    { kind: 'phrases', term, phonetic: '/kɔst $& ˈvælju/', meaning, occurrences: 1 },
    { kind: 'vocabulary', term: 'replacementtest', phonetic: '/rɪˈpleɪsmənt/', meaning: '替换测试 $& $$', occurrences: 1 },
  ])
  const updated = loadWorkbook(result.buffer)
  const saved = updated.sheets.get('phrases').lookup.get(normalizeTerm(term))
  assert.equal(saved.term, term)
  assert.equal(saved.meaning, meaning)
  assert.equal(saved.phonetic, '/kɔst $& ˈvælju/')
  assert.equal(updated.sheets.get('vocabulary').lookup.get('replacementtest').meaning, '替换测试 $& $$')
  assert.ok(updated.sheets.get('phrases').xml.includes('cost $&amp; value'))
  assert.equal(updated.sheets.get('phrases').xml.includes('</sheetData>amp;'), false)
  assert.equal((updated.sheets.get('phrases').xml.match(/<\/sheetData>/g) || []).length, 1)
})

test('reapplying to updated workbook increments without adding duplicate rows or overwriting IPA', async () => {
  const buffer = await readFile(originalPath)
  const proposal = { kind: 'vocabulary', term: 'repeatfixtureword', phonetic: '/rɪˈpit/', meaning: '重复测试词', occurrences: 1 }
  const first = applyProposals(loadWorkbook(buffer), [proposal])
  const afterFirst = summarizeWorkbook(loadWorkbook(first.buffer))
  const second = applyProposals(loadWorkbook(first.buffer), [{ ...proposal, phonetic: '/different/' }])
  const afterSecond = summarizeWorkbook(loadWorkbook(second.buffer))
  assert.equal(second.records[0].status, 'updated')
  assert.equal(second.records[0].before, 1)
  assert.equal(second.records[0].after, 2)
  assert.equal(second.records[0].phonetic, '/rɪˈpit/')
  assert.equal(afterSecond.vocabulary.count, afterFirst.vocabulary.count)
  assert.equal(afterSecond.vocabulary.lastRow, afterFirst.vocabulary.lastRow)
})

test('no proposals is a true no-op and corrupt input is rejected cleanly', async () => {
  const original = await readFile(originalPath)
  const workbook = loadWorkbook(original)
  const result = applyProposals(workbook, [])
  assert.equal(result.buffer, undefined)
  assert.deepEqual(result.records, [])
  assert.equal(result.missingPhonetics, 2)
  assert.throws(() => loadWorkbook(Buffer.from('not a zip')), error => error instanceof WorkbookError && error.code === 'WORKBOOK_INVALID')
})
