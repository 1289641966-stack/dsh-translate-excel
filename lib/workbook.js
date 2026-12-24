/**
 * Surgical XLSX updates for the project vocabulary workbook.
 *
 * The workbook is a ZIP of XML parts. The uncompressed contents of every part
 * outside xl/worksheets/*.xml and xl/tables/*.xml are carried unchanged. This
 * keeps the workbook's existing theme, styles, filters, print titles and
 * other parts untouched, while appended rows stay inside the real Excel tables.
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib'

export class WorkbookError extends Error {
  constructor(code, message, options) {
    super(message, options)
    this.name = 'WorkbookError'
    this.code = code
  }
}

export const SHEET_SPECS = Object.freeze([
  Object.freeze({ kind: 'vocabulary', name: '词汇', header: '英文单词' }),
  Object.freeze({ kind: 'phrases', name: '短语', header: '英文短语' }),
])

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
const UTF8_FLAG = 0x0800

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

export function readZip(buffer,limit=Infinity) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new WorkbookError('WORKBOOK_INVALID', '工作簿文件为空或已损坏。')
  }
  let eocd = -1
  const lower = Math.max(0, buffer.length - 0xffff - 22)
  for (let i = buffer.length - 22; i >= lower; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) { eocd = i; break }
  }
  if (eocd < 0) throw new WorkbookError('WORKBOOK_INVALID', '工作簿不是有效的 XLSX 压缩包。')
  const totalEntries = buffer.readUInt16LE(eocd + 10)
  const centralSize = buffer.readUInt32LE(eocd + 12)
  const centralOffset = buffer.readUInt32LE(eocd + 16)
  if (totalEntries === 0xffff || centralOffset === 0xffffffff || centralSize === 0xffffffff) {
    throw new WorkbookError('WORKBOOK_INVALID', '暂不支持 ZIP64 格式的工作簿。')
  }
  if (centralOffset + centralSize > buffer.length) {
    throw new WorkbookError('WORKBOOK_INVALID', '工作簿的目录信息不完整。')
  }
  const entries = []
  let cursor = centralOffset
  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) {
      throw new WorkbookError('WORKBOOK_INVALID', '工作簿的目录条目已损坏。')
    }
    const versionMadeBy = buffer.readUInt16LE(cursor + 4)
    const flags = buffer.readUInt16LE(cursor + 8)
    const method = buffer.readUInt16LE(cursor + 10)
    const dosTime = buffer.readUInt16LE(cursor + 12)
    const dosDate = buffer.readUInt16LE(cursor + 14)
    const expectedCrc = buffer.readUInt32LE(cursor + 16)
    const compressedSize = buffer.readUInt32LE(cursor + 20)
    const uncompressedSize = buffer.readUInt32LE(cursor + 24)
    const nameLength = buffer.readUInt16LE(cursor + 28)
    const extraLength = buffer.readUInt16LE(cursor + 30)
    const commentLength = buffer.readUInt16LE(cursor + 32)
    const internalAttributes = buffer.readUInt16LE(cursor + 36)
    const externalAttributes = buffer.readUInt32LE(cursor + 38)
    const localOffset = buffer.readUInt32LE(cursor + 42)
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new WorkbookError('WORKBOOK_INVALID', '暂不支持 ZIP64 格式的工作簿。')
    }
    if ((flags & 0x1) !== 0) throw new WorkbookError('WORKBOOK_INVALID', '不能修改已加密的工作簿。')
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8')
    const next = cursor + 46 + nameLength + extraLength + commentLength
    if (next > buffer.length) throw new WorkbookError('WORKBOOK_INVALID', '工作簿的目录条目已损坏。')
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      throw new WorkbookError('WORKBOOK_INVALID', `工作簿条目 ${name} 的本地头无效。`)
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26)
    const localExtraLength = buffer.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    if (dataStart + compressedSize > buffer.length) {
      throw new WorkbookError('WORKBOOK_INVALID', `工作簿条目 ${name} 的数据不完整。`)
    }
    if(uncompressedSize>limit)throw new Error('文档解压后过大')
    limit-=uncompressedSize
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize)
    let data
    try {
      if (method === 0) data = Buffer.from(compressed)
      else if (method === 8) data = inflateRawSync(compressed,{maxOutputLength:Math.max(1,uncompressedSize)})
      else throw new Error(`unsupported zip method ${method}`)
    } catch (error) {
      throw new WorkbookError('WORKBOOK_INVALID', `无法解压工作簿条目 ${name}。`, { cause: error })
    }
    if(data.length!==uncompressedSize)throw Error("文档长度不匹配")
    if (crc32(data) !== expectedCrc) {
      throw new WorkbookError('WORKBOOK_INVALID', `工作簿条目 ${name} 的校验和不匹配。`)
    }
    entries.push({
      name, data, versionMadeBy, dosTime, dosDate, internalAttributes, externalAttributes,
      utf8: (flags & UTF8_FLAG) !== 0,
    })
    cursor = next
  }
  return entries
}

function writeZip(entries) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data)
    const compressed = deflateRawSync(data, { level: 9 })
    const checksum = crc32(data)
    const flags = entry.utf8 ? UTF8_FLAG : 0
    const local = Buffer.alloc(30)
    local.writeUInt32LE(LOCAL_SIGNATURE, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(flags, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(entry.dosTime, 10)
    local.writeUInt16LE(entry.dosDate, 12)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    localParts.push(local, name, compressed)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(CENTRAL_SIGNATURE, 0)
    central.writeUInt16LE(entry.versionMadeBy || 20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(flags, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt16LE(entry.dosTime, 12)
    central.writeUInt16LE(entry.dosDate, 14)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(entry.internalAttributes || 0, 36)
    central.writeUInt32LE(entry.externalAttributes || 0, 38)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, name)
    offset += local.length + name.length + compressed.length
  }
  const central = Buffer.concat(centralParts)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(EOCD_SIGNATURE, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(0, 20)
  return Buffer.concat([...localParts, central, end])
}

function decodeXml(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, entity) => {
    const lower = entity.toLowerCase()
    if (lower === 'amp') return '&'
    if (lower === 'lt') return '<'
    if (lower === 'gt') return '>'
    if (lower === 'quot') return '"'
    if (lower === 'apos') return "'"
    if (lower.startsWith('#x')) return String.fromCodePoint(Number.parseInt(lower.slice(2), 16))
    if (lower.startsWith('#')) return String.fromCodePoint(Number.parseInt(lower.slice(1), 10))
    return whole
  })
}

function escapeXmlText(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r/g, '&#13;')
}

function parseAttrs(source) {
  const attrs = {}
  const pattern = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let match
  while ((match = pattern.exec(source)) !== null) attrs[match[1]] = decodeXml(match[2] ?? match[3] ?? '')
  return attrs
}

function columnNumber(letters) {
  let number = 0
  for (const char of letters) number = number * 26 + char.charCodeAt(0) - 64
  return number
}

function columnLetters(number) {
  let value = number
  let letters = ''
  while (value > 0) {
    const remainder = (value - 1) % 26
    letters = String.fromCharCode(65 + remainder) + letters
    value = Math.floor((value - 1) / 26)
  }
  return letters
}

function parseRange(reference) {
  const bare = String(reference).replace(/^.*!/, '').replace(/\$/g, '')
  const match = /^([A-Z]{1,3})(\d+)(?::([A-Z]{1,3})(\d+))?$/.exec(bare)
  if (!match) throw new WorkbookError('WORKBOOK_INVALID', `无法识别的表格范围：${reference}`)
  const startCol = columnNumber(match[1])
  const startRow = Number(match[2])
  return {
    startCol, startRow,
    endCol: match[3] ? columnNumber(match[3]) : startCol,
    endRow: match[4] ? Number(match[4]) : startRow,
    toA1: () => `${columnLetters(startCol)}${startRow}:${columnLetters(match[3] ? columnNumber(match[3]) : startCol)}${match[4] ? Number(match[4]) : startRow}`,
  }
}

export function normalizeTerm(value) {
  return String(value).trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US')
}

function extractTextNodes(fragment) {
  const text = []
  const pattern = /<t\b[^>]*>([\s\S]*?)<\/t>/g
  let match
  while ((match = pattern.exec(fragment)) !== null) text.push(decodeXml(match[1]))
  return text.join('')
}

function resolvePartPath(baseDir, target) {
  if (target.startsWith('/')) return target.replace(/^\/+/, '')
  return baseDir ? `${baseDir}/${target}`.replace(/\/+/g, '/') : target
}

function normalizeZipPath(value) {
  const segments = []
  for (const part of value.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') segments.pop()
    else segments.push(part)
  }
  return segments.join('/')
}

function relationships(xml) {
  const map = new Map()
  const pattern = /<Relationship\b([^>]*?)\/?>/g
  let match
  while ((match = pattern.exec(xml)) !== null) {
    const attrs = parseAttrs(match[1])
    if (attrs.Id && attrs.Target) map.set(attrs.Id, attrs)
  }
  return map
}

function extractCellText(inner, type, sharedStrings) {
  if (type === 'inlineStr') {
    const inline = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(inner)
    return inline ? extractTextNodes(inline[1]) : ''
  }
  const value = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)
  if (!value) return ''
  if (type === 's') return sharedStrings[Number(value[1])] ?? ''
  return decodeXml(value[1])
}

function parseCells(fragment) {
  const cells = new Map()
  const pattern = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
  let match
  while ((match = pattern.exec(fragment)) !== null) {
    const attrs = parseAttrs(match[1])
    if (attrs.r) cells.set(attrs.r.replace(/\$/g, ''), { attrs, inner: match[2] ?? '' })
  }
  return cells
}

function mergeCellsForRow(fragment, sharedStrings) {
  const cells = new Map()
  for (const [ref, cell] of parseCells(fragment)) {
    cells.set(ref, extractCellText(cell.inner, cell.attrs.t || 'n', sharedStrings))
  }
  return cells
}

/**
 * Parse a workbook buffer into the two vocabulary tables.
 * The returned object is mutable through applyProposals().
 */
export function loadWorkbook(buffer) {
  const entries = readZip(buffer)
  const byName = new Map(entries.map(entry => [entry.name, entry]))
  const readText = (name) => {
    const entry = byName.get(name)
    if (!entry) return undefined
    return entry.data.toString('utf8').replace(/^\uFEFF/, '')
  }
  const workbookXml = readText('xl/workbook.xml')
  const workbookRels = readText('xl/_rels/workbook.xml.rels')
  if (!workbookXml || !workbookRels) {
    throw new WorkbookError('WORKBOOK_INVALID', '工作簿缺少 workbook.xml 或其关系文件。')
  }
  const relById = relationships(workbookRels)
  let sharedStrings = []
  const sharedXml = readText('xl/sharedStrings.xml')
  if (sharedXml) {
    const pattern = /<si\b[^>]*>([\s\S]*?)<\/si>/g
    let match
    while ((match = pattern.exec(sharedXml)) !== null) sharedStrings.push(extractTextNodes(match[1]))
  }

  const sheetNodes = []
  const sheetPattern = /<sheet\b([^>]*?)\/?>/g
  let sheetMatch
  while ((sheetMatch = sheetPattern.exec(workbookXml)) !== null) {
    const attrs = parseAttrs(sheetMatch[1])
    const relIdKey = Object.keys(attrs).find(key => key === 'r:id' || key.endsWith(':id'))
    if (relIdKey) sheetNodes.push({ attrs, relId: attrs[relIdKey] })
  }

  const sheets = new Map()
  for (const spec of SHEET_SPECS) {
    const sheetNode = sheetNodes.find(node => node.attrs.name === spec.name)
    if (!sheetNode) throw new WorkbookError('WORKBOOK_INVALID', `工作簿缺少「${spec.name}」工作表。`)
    const relationship = relById.get(sheetNode.relId)
    if (!relationship) throw new WorkbookError('WORKBOOK_INVALID', `找不到工作表「${spec.name}」的定义。`)
    const sheetPath = normalizeZipPath(resolvePartPath('xl', relationship.Target))
    const sheetXml = readText(sheetPath)
    if (!sheetXml) throw new WorkbookError('WORKBOOK_INVALID', `找不到工作表「${spec.name}」的内容。`)
    const sheetDir = sheetPath.slice(0, sheetPath.lastIndexOf('/'))
    const sheetBase = sheetPath.slice(sheetPath.lastIndexOf('/') + 1)
    const sheetRelsPath = `${sheetDir}/_rels/${sheetBase}.rels`
    const sheetRels = relationships(readText(sheetRelsPath) || '')
    const tablePartMatch = /<tablePart\b([^>]*?)\/?>/.exec(sheetXml)
    if (!tablePartMatch) throw new WorkbookError('WORKBOOK_INVALID', `工作表「${spec.name}」没有使用 Excel 表格。`)
    const tablePartAttrs = parseAttrs(tablePartMatch[1])
    const tableRelIdKey = Object.keys(tablePartAttrs).find(key => key === 'r:id' || key.endsWith(':id'))
    const tableRelationship = tableRelIdKey ? sheetRels.get(tablePartAttrs[tableRelIdKey]) : undefined
    if (!tableRelationship) throw new WorkbookError('WORKBOOK_INVALID', `找不到工作表「${spec.name}」的表格关系。`)
    const tablePath = normalizeZipPath(resolvePartPath(sheetDir, tableRelationship.Target))
    const tableXml = readText(tablePath)
    if (!tableXml) throw new WorkbookError('WORKBOOK_INVALID', `找不到工作表「${spec.name}」的表格定义。`)
    const tableOpen = /<table\b([^>]*)>/.exec(tableXml)
    if (!tableOpen) throw new WorkbookError('WORKBOOK_INVALID', `工作表「${spec.name}」的表格定义无效。`)
    const tableAttrs = parseAttrs(tableOpen[1])
    const range = parseRange(tableAttrs.ref)
    if (range.endCol !== range.startCol + 3) {
      throw new WorkbookError('WORKBOOK_INVALID', `工作表「${spec.name}」的表格应恰好包含四列。`)
    }
    const columns = []
    const columnPattern = /<tableColumn\b([^>]*?)\/?>/g
    let columnMatch
    while ((columnMatch = columnPattern.exec(tableXml)) !== null) columns.push(parseAttrs(columnMatch[1]))
    if (columns.length !== 4
      || columns[0].name !== spec.header
      || columns[1].name !== '英语音标'
      || columns[2].name !== '中文释义'
      || columns[3].name !== '出现次数') {
      throw new WorkbookError('WORKBOOK_INVALID', `工作表「${spec.name}」的表头与现有词汇表格式不一致。`)
    }
    const columnsLetters = [0, 1, 2, 3].map(offset => columnLetters(range.startCol + offset))
    const dataMatch = /<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(sheetXml)
    if (!dataMatch) throw new WorkbookError('WORKBOOK_INVALID', `工作表「${spec.name}」缺少单元格数据。`)
    const rowEntries = []
    const rowPattern = /<row\b([^>]*?)>([\s\S]*?)<\/row>/g
    let rowMatch
    while ((rowMatch = rowPattern.exec(sheetXml)) !== null) rowEntries.push({ attrs: parseAttrs(rowMatch[1]), fragment: rowMatch[0], inner: rowMatch[2] })
    const lookup = new Map()
    const entriesByRow = new Map()
    let lastDataRow = null
    for (const row of rowEntries) {
      const rowNumber = Number(row.attrs.r)
      if (!Number.isInteger(rowNumber) || rowNumber <= range.startRow || rowNumber > range.endRow) continue
      const cells = mergeCellsForRow(row.inner, sharedStrings)
      const term = String(cells.get(`${columnsLetters[0]}${rowNumber}`) ?? '').trim()
      if (!term) continue
      const phonetic = String(cells.get(`${columnsLetters[1]}${rowNumber}`) ?? '').trim()
      const meaning = String(cells.get(`${columnsLetters[2]}${rowNumber}`) ?? '').trim()
      const rawCount = String(cells.get(`${columnsLetters[3]}${rowNumber}`) ?? '0').replace(/,/g, '')
      const count = Number(rawCount)
      const safeCount = Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0
      const entry = { row: rowNumber, term, phonetic, meaning, count: safeCount, rawFragment: row.fragment, rawAttrs: row.attrs }
      entriesByRow.set(rowNumber, entry)
      const normalized = normalizeTerm(term)
      if (!lookup.has(normalized)) lookup.set(normalized, entry)
      lastDataRow = rowNumber
    }
    const styleRow = lastDataRow === null ? undefined : entriesByRow.get(lastDataRow)
    const style = { rowS: styleRow?.rawAttrs.s }
    style.cells = columnsLetters.map(letter => {
      if (!styleRow) return undefined
      const found = parseCells(styleRow.rawFragment).get(`${letter}${styleRow.row}`)
      return found?.attrs.s
    })
    sheets.set(spec.kind, {
      ...spec, path: sheetPath, xml: sheetXml, tablePath, tableXml, range, columnsLetters,
      entriesByRow, lookup, lastDataRow, style, nextRow: Math.max(range.endRow, lastDataRow ?? range.startRow) + 1,
      changed: false,
    })
  }

  return { entries, byName, sheets }
}

function styleAttribute(value) {
  return value === undefined || value === null || value === '' ? '' : ` s="${escapeXmlText(value).replace(/"/g, '&quot;')}"`
}

function buildRowXml(sheet, rowNumber, term, phonetic, meaning, count) {
  const [colTerm, colPhonetic, colMeaning, colCount] = sheet.columnsLetters
  const s = sheet.style
  return `<row r="${rowNumber}"${styleAttribute(s.rowS)}>`
    + `<c r="${colTerm}${rowNumber}"${styleAttribute(s.cells[0])} t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(term)}</t></is></c>`
    + `<c r="${colPhonetic}${rowNumber}"${styleAttribute(s.cells[1])} t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(phonetic)}</t></is></c>`
    + `<c r="${colMeaning}${rowNumber}"${styleAttribute(s.cells[2])} t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(meaning)}</t></is></c>`
    + `<c r="${colCount}${rowNumber}"${styleAttribute(s.cells[3])}><v>${Math.max(0, Math.floor(count))}</v></c>`
    + '</row>'
}

function replaceNumericCell(rowFragment, cellRef, value, fallbackStyle) {
  const pattern = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
  let replaced = false
  const result = rowFragment.replace(pattern, (whole, attrsText) => {
    const attrs = parseAttrs(attrsText)
    if (attrs.r?.replace(/\$/g, '') !== cellRef) return whole
    replaced = true
    const cleanAttrs = attrsText.replace(/\s+t\s*=\s*(?:"[^"]*"|'[^']*')/g, '').replace(/\s*\/\s*$/, '')
    return `<c${cleanAttrs}><v>${Math.max(0, Math.floor(value))}</v></c>`
  })
  if (replaced) return result
  const openEnd = result.lastIndexOf('</row>')
  if (openEnd < 0) throw new WorkbookError('WORKBOOK_INVALID', '无法定位需要更新的行。')
  return `${result.slice(0, openEnd)}<c r="${cellRef}"${styleAttribute(fallbackStyle)}><v>${Math.max(0, Math.floor(value))}</v></c>${result.slice(openEnd)}`
}

function replaceInlineStringCell(rowFragment, cellRef, text, fallbackStyle) {
  const pattern = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
  let replaced = false
  const result = rowFragment.replace(pattern, (whole, attrsText) => {
    const attrs = parseAttrs(attrsText)
    if (attrs.r?.replace(/\$/g, '') !== cellRef) return whole
    replaced = true
    const cleanAttrs = attrsText.replace(/\s+t\s*=\s*(?:"[^"]*"|'[^']*')/g, '').replace(/\s*\/\s*$/, '')
    return `<c${cleanAttrs} t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(text)}</t></is></c>`
  })
  if (replaced) return result
  const openEnd = result.lastIndexOf('</row>')
  if (openEnd < 0) throw new WorkbookError('WORKBOOK_INVALID', '无法定位需要更新的行。')
  return `${result.slice(0, openEnd)}<c r="${cellRef}"${styleAttribute(fallbackStyle)} t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(text)}</t></is></c>${result.slice(openEnd)}`
}

function updatePart(workbook, entryMap, path, xml) {
  const existing = entryMap.get(path)
  if (!existing) throw new WorkbookError('WORKBOOK_INVALID', `找不到需要写回的工作簿部件：${path}`)
  existing.data = Buffer.from(xml, 'utf8')
}

function setTableRange(tableXml, range) {
  const ref = range.toA1()
  return tableXml
    .replace(/(<table\b[^>]*?\bref=")[^"]+(")/, (whole, before, after) => `${before}${ref}${after}`)
    .replace(/(<autoFilter\b[^>]*?\bref=")[^"]+(")/, (whole, before, after) => `${before}${ref}${after}`)
}

/**
 * Append or increment proposals in a parsed workbook.
 *
 * Each proposal has { kind: 'vocabulary' | 'phrases', term, phonetic, meaning,
 * occurrences }. Existing spellings are matched case-insensitively across both
 * tables, so the plugin never creates a cross-sheet duplicate. An existing
 * entry with an empty phonetic cell is enriched without overwriting its
 * vocabulary term, Chinese definition, or any already-present phonetics.
 *
 * @returns {{ buffer: Buffer, records: Array<object>, stats: object }}
 */
export function applyProposals(workbook, proposals) {
  const records = []
  let changedAny = false
  for (const proposal of proposals) {
    const occurrences = Math.max(1, Math.floor(Number(proposal.occurrences) || 1))
    const normalized = normalizeTerm(proposal.term)
    const preferred = workbook.sheets.get(proposal.kind)
    const alternate = workbook.sheets.get(proposal.kind === 'vocabulary' ? 'phrases' : 'vocabulary')
    if (!preferred || !alternate) throw new WorkbookError('WORKBOOK_INVALID', '词汇表结构不完整。')
    let sheet = preferred
    let existing = preferred.lookup.get(normalized)
    if (!existing) {
      const alternateExisting = alternate.lookup.get(normalized)
      if (alternateExisting) { sheet = alternate; existing = alternateExisting }
    }
    if (existing) {
      const before = existing.count
      existing.count += occurrences
      let updatedRow = replaceNumericCell(existing.rawFragment, `${sheet.columnsLetters[3]}${existing.row}`, existing.count, sheet.style.cells[3])
      let phonetic = existing.phonetic
      let phoneticFilled = false
      if (!phonetic && proposal.phonetic) {
        phonetic = proposal.phonetic
        existing.phonetic = phonetic
        phoneticFilled = true
        updatedRow = replaceInlineStringCell(updatedRow, `${sheet.columnsLetters[1]}${existing.row}`, phonetic, sheet.style.cells[1])
      }
      const pattern = new RegExp(`<row\\b[^>]*?\\br="${existing.row}"[^>]*?>[\\s\\S]*?<\\/row>`)
      if (!pattern.test(sheet.xml)) throw new WorkbookError('WORKBOOK_INVALID', `找不到第 ${existing.row} 行。`)
      // A replacer function avoids `$&`, `$'`, ``$` `` and `$$` substitution in
      // text that came from the workbook or from the model.
      sheet.xml = sheet.xml.replace(pattern, () => updatedRow)
      sheet.changed = true
      changedAny = true
      records.push({
        term: existing.term, phonetic, meaning: existing.meaning || proposal.meaning,
        sheet: sheet.kind, sheetName: sheet.name, occurrences,
        before, after: existing.count, status: 'updated', ...(phoneticFilled ? { phoneticFilled } : {}),
      })
    } else {
      const row = sheet.nextRow
      sheet.nextRow += 1
      const phonetic = proposal.phonetic || ''
      const rowXml = buildRowXml(sheet, row, proposal.term, phonetic, proposal.meaning, occurrences)
      if (!sheet.xml.includes('</sheetData>')) throw new WorkbookError('WORKBOOK_INVALID', `工作表「${sheet.name}」缺少表格数据结尾。`)
      sheet.xml = sheet.xml.replace('</sheetData>', () => `${rowXml}</sheetData>`)
      sheet.changed = true
      changedAny = true
      const entry = { row, term: proposal.term, phonetic, meaning: proposal.meaning, count: occurrences }
      sheet.entriesByRow.set(row, entry)
      sheet.lookup.set(normalized, entry)
      sheet.lastDataRow = row
      records.push({
        term: proposal.term, phonetic, meaning: proposal.meaning, sheet: sheet.kind, sheetName: sheet.name,
        occurrences, before: null, after: occurrences, status: 'new',
      })
    }
  }
  if (changedAny) {
    for (const sheet of workbook.sheets.values()) {
      if (!sheet.changed) continue
      const finalEndRow = Math.max(sheet.range.endRow, sheet.nextRow - 1)
      const updatedRange = {
        startCol: sheet.range.startCol, endCol: sheet.range.endCol,
        startRow: sheet.range.startRow, endRow: finalEndRow,
        toA1: () => `${columnLetters(sheet.range.startCol)}${sheet.range.startRow}:${columnLetters(sheet.range.endCol)}${finalEndRow}`,
      }
      const dim = /(<dimension\b[^>]*\bref=")([^"]+)(")/.exec(sheet.xml)
      if (dim) {
        const parsedDim = parseRange(dim[2])
        const dimEndRow = Math.max(parsedDim.endRow, finalEndRow)
        const ref = `${columnLetters(parsedDim.startCol)}${parsedDim.startRow}:${columnLetters(parsedDim.endCol)}${dimEndRow}`
        sheet.xml = sheet.xml.replace(dim[0], () => `${dim[1]}${ref}${dim[3]}`)
      }
      sheet.tableXml = setTableRange(sheet.tableXml, updatedRange)
      sheet.range.endRow = updatedRange.endRow
      updatePart(workbook, workbook.byName, sheet.path, sheet.xml)
      updatePart(workbook, workbook.byName, sheet.tablePath, sheet.tableXml)
    }
  }
  const buffer = changedAny ? writeZip(workbook.entries) : undefined
  return { buffer, records, stats: summarizeWorkbook(workbook), missingPhonetics: missingPhoneticEntries(workbook).length }
}

/**
 * Fill only blank phonetic cells for existing rows. Terms, definitions,
 * occurrence counts, table ranges and all other workbook parts stay unchanged.
 */
export function applyPhoneticUpdates(workbook, updates) {
  const applied = []
  let changed = false
  for (const update of updates) {
    const preferred = workbook.sheets.get(update.kind)
    if (!preferred || !update.phonetic) continue
    const alternate = workbook.sheets.get(update.kind === 'vocabulary' ? 'phrases' : 'vocabulary')
    let sheet = preferred
    let entry = preferred.lookup.get(normalizeTerm(update.term))
    if (!entry && alternate) {
      entry = alternate.lookup.get(normalizeTerm(update.term))
      if (entry) sheet = alternate
    }
    if (!entry || entry.phonetic) continue
    const updatedRow = replaceInlineStringCell(entry.rawFragment, `${sheet.columnsLetters[1]}${entry.row}`, update.phonetic, sheet.style.cells[1])
    const pattern = new RegExp(`<row\\b[^>]*?\\br="${entry.row}"[^>]*?>[\\s\\S]*?<\\/row>`)
    if (!pattern.test(sheet.xml)) throw new WorkbookError('WORKBOOK_INVALID', `找不到第 ${entry.row} 行。`)
    sheet.xml = sheet.xml.replace(pattern, () => updatedRow)
    entry.phonetic = update.phonetic
    entry.rawFragment = updatedRow
    sheet.changed = true
    changed = true
    applied.push({
      kind: sheet.kind, sheetName: sheet.name, row: entry.row, term: entry.term,
      phonetic: entry.phonetic, status: 'filled',
    })
  }
  if (!changed) return { buffer: undefined, applied, updated: 0 }
  for (const sheet of workbook.sheets.values()) {
    if (sheet.changed) updatePart(workbook, workbook.byName, sheet.path, sheet.xml)
  }
  return { buffer: writeZip(workbook.entries), applied, updated: applied.length }
}

export function summarizeWorkbook(workbook) {
  const result = {}
  for (const [kind, sheet] of workbook.sheets) {
    result[kind] = { count: sheet.entriesByRow.size, sheetName: sheet.name, lastRow: sheet.lastDataRow }
  }
  return result
}

export function missingPhoneticEntries(workbook) {
  const missing = []
  for (const sheet of workbook.sheets.values()) {
    for (const entry of sheet.lookup.values()) {
      if (!entry.phonetic) missing.push({ kind: sheet.kind, sheetName: sheet.name, row: entry.row, term: entry.term })
    }
  }
  return missing
}

/** Read-only summary; also validates the workbook's expected structure. */
export function inspectWorkbook(buffer) {
  return summarizeWorkbook(loadWorkbook(buffer))
}
