/**
 * Translate · Excel vocabulary — DSH Host half.
 *
 * The browser half is a separate static module (client.js). This half owns
 * the model call, vocabulary validation, surgical XLSX updates, local
 * conversation history, and the owner-only HTTP bridge consumed by the page.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, stat, unlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PluginError } from './lib/errors.js'
import {
  SYSTEM_PROMPT, DEFAULT_LIMITS, detectDirection, buildUserPrompt, createBoundary,
  parseModelResult, validateTranslation, prepareProposals,
} from './lib/translation.js'
import {
  WorkbookError, loadWorkbook, summarizeWorkbook, applyProposals,
} from './lib/workbook.js'

export const inject = ['webServer', 'llm', 'agentDefaultModel']

const API_PREFIX = '/api/translate-excel'
const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url))
const MAX_BODY_BYTES = 128 * 1024

function boundedInteger(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.floor(number)))
}

function resolveSettings(config) {
  const input = config && typeof config === 'object' ? config : {}
  const workbookPath = path.resolve(PLUGIN_DIR, typeof input.workbook === 'string' && input.workbook.trim()
    ? input.workbook.trim() : '../英语词汇表.xlsx')
  const defaultStateRoot = path.join(process.env.DSH_HOME?.trim() || path.join(os.homedir(), '.dsh'), 'translate-excel')
  const historyFile = typeof input.historyFile === 'string' && input.historyFile.trim()
    ? path.resolve(PLUGIN_DIR, input.historyFile.trim())
    : path.join(defaultStateRoot, 'history.json')
  return {
    workbookPath,
    historyFile,
    maxTextChars: boundedInteger(input.maxTextChars, DEFAULT_LIMITS.maxTextChars, 50, 20_000),
    maxVocabulary: boundedInteger(input.maxVocabulary, DEFAULT_LIMITS.maxVocabulary, 1, 60),
    maxPhrases: boundedInteger(input.maxPhrases, DEFAULT_LIMITS.maxPhrases, 1, 60),
    maxOutputTokens: boundedInteger(input.maxOutputTokens, 4096, 512, 16_384),
    timeoutMs: boundedInteger(input.timeoutMs, 120_000, 5_000, 600_000),
    historyLimit: boundedInteger(input.historyLimit, 80, 1, 500),
  }
}

function createExclusiveQueue(isDisposed) {
  let tail = Promise.resolve()
  return (task) => {
    const guarded = async () => {
      if (isDisposed()) {
        throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
      }
      return task()
    }
    const next = tail.then(guarded, guarded)
    tail = next.then(() => undefined, () => undefined)
    return next
  }
}

function describeFsError(error) {
  if (error && typeof error === 'object' && 'code' in error) return String(error.code)
  return 'unknown error'
}

/** SHA-256 used to verify that a workbook is still the exact version we read. */
export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex')
}

/**
 * Write a sibling temporary file, optionally verify the destination still has
 * the expected content, then atomically replace it. Exported for unit tests.
 */
export async function atomicWriteFile(target, data, options = {}) {
  const directory = path.dirname(target)
  await mkdir(directory, { recursive: true })
  const temporary = path.join(directory, `.${path.basename(target)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`)
  let handle
  try {
    handle = await open(temporary, 'wx')
    await handle.writeFile(data)
    await handle.sync()
    await handle.close()
    handle = undefined
    if (options.expectedHash !== undefined) {
      let current
      try {
        current = await readFile(target)
      } catch {
        throw new PluginError('WORKBOOK_CHANGED', '词汇表刚刚被其它程序修改，本次未写入，请重新发送翻译。', 409)
      }
      if (sha256Hex(current) !== options.expectedHash) {
        throw new PluginError('WORKBOOK_CHANGED', '词汇表刚刚被其它程序修改，本次未写入，请重新发送翻译。', 409)
      }
    }
    await rename(temporary, target)
  } catch (error) {
    if (handle) await handle.close().catch(() => {})
    await unlink(temporary).catch(() => {})
    throw error
  }
}

function sendJson(response, status, payload) {
  if (response.writableEnded || response.destroyed) return
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.setHeader('x-content-type-options', 'nosniff')
  response.setHeader('content-length', String(body.length))
  response.end(body)
}

async function readJsonBody(request) {
  const contentType = String(request.headers['content-type'] || '').toLowerCase()
  if (!contentType.startsWith('application/json')) {
    request.resume()
    throw new PluginError('INVALID_REQUEST', '请求格式无效。', 415)
  }
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) {
      request.resume()
      throw new PluginError('REQUEST_TOO_LARGE', '请求内容过大。', 413)
    }
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('not an object')
    return value
  } catch {
    throw new PluginError('INVALID_REQUEST', '请求内容不是有效的 JSON。', 400)
  }
}

function errorStatus(error) {
  if (error instanceof PluginError) return error.status
  return 500
}

function publicError(error) {
  if (error instanceof PluginError) return { code: error.code, message: error.message }
  if (error instanceof WorkbookError) {
    return { code: error.code, message: error.message }
  }
  return { code: 'INTERNAL', message: '插件内部错误，请重试。' }
}

function logWarning(...parts) {
  try { console.warn('[translate-excel]', ...parts) } catch { /* logging must never break a request */ }
}

/**
 * Mount the Host half.
 * @param {object} ctx - Cordis Host context with webServer, llm and agentDefaultModel.
 * @param {object} [config] - Workbook, history and request settings from the bundle row.
 */
export function apply(ctx, config = {}) {
  const settings = resolveSettings(config)
  let disposed = false
  const exclusive = createExclusiveQueue(() => disposed)
  const activeRequests = new Set()

  async function readWorkbookSnapshot() {
    let buffer
    try {
      buffer = await readFile(settings.workbookPath)
    } catch (error) {
      if (describeFsError(error) === 'ENOENT') {
        throw new PluginError('WORKBOOK_MISSING', '找不到项目词汇表，请检查插件配置中的 workbook 路径。', 503)
      }
      throw new PluginError('WORKBOOK_READ_FAILED', '无法读取词汇表，请确认文件可访问。', 503)
    }
    let stats
    try {
      stats = summarizeWorkbook(loadWorkbook(buffer))
    } catch (error) {
      if (error instanceof WorkbookError) throw new PluginError(error.code, error.message, 422)
      throw error
    }
    let mtimeMs = Date.now()
    try { mtimeMs = (await stat(settings.workbookPath)).mtimeMs } catch { /* use fallback */ }
    return { buffer, stats, mtimeMs, sha256: sha256Hex(buffer) }
  }

  async function readHistory() {
    let raw
    try {
      raw = await readFile(settings.historyFile, 'utf8')
    } catch (error) {
      if (describeFsError(error) === 'ENOENT') return []
      throw new Error(`无法读取翻译历史（${describeFsError(error)}）`)
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new Error('翻译历史文件不是有效的 JSON')
    }
    const entries = Array.isArray(parsed) ? parsed : parsed?.version === 1 ? parsed.entries : undefined
    if (!Array.isArray(entries)) throw new Error('翻译历史文件结构无效')
    return entries.filter(entry => entry && typeof entry === 'object'
      && typeof entry.id === 'string' && typeof entry.input === 'string' && typeof entry.translation === 'string')
      .slice(-settings.historyLimit)
  }

  async function writeHistory(entries) {
    await atomicWriteFile(settings.historyFile, Buffer.from(`${JSON.stringify({ version: 1, entries }, null, 2)}\n`, 'utf8'))
  }

  function workbookPayload(stats) {
    return { name: path.basename(settings.workbookPath), stats }
  }

  async function getState() {
    return exclusive(async () => {
      const snapshot = await readWorkbookSnapshot()
      let history = []
      try {
        history = await readHistory()
      } catch (error) {
        // A damaged history file must not make the connected workbook unusable,
        // and is preserved on disk rather than overwritten by the next read.
        logWarning('Could not read translation history:', error?.message || error)
      }
      return {
        ok: true,
        workbook: { ...workbookPayload(snapshot.stats), updatedAt: new Date(snapshot.mtimeMs).toISOString() },
        limits: { maxTextChars: settings.maxTextChars },
        history: history.slice().reverse(),
      }
    })
  }

  function throwIfCancelled(signal) {
    if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
    if (signal?.aborted) throw new PluginError('REQUEST_CANCELLED', '请求已取消。', 499)
  }

  async function requestModel(text, direction, clientSignal) {
    throwIfCancelled(clientSignal)
    let selection
    try {
      selection = ctx.agentDefaultModel.currentSelection()
    } catch {
      selection = undefined
    }
    if (!selection || typeof selection.provider !== 'string' || typeof selection.model !== 'string') {
      throw new PluginError('MODEL_UNAVAILABLE', '当前没有可用的默认模型，请先在 DSH 中选择模型。', 503)
    }
    const boundary = createBoundary(text)
    const userPrompt = buildUserPrompt(text, direction, boundary)
    const controller = new AbortController()
    activeRequests.add(controller)
    let timedOut = false
    const abortFromCaller = () => controller.abort()
    const abortedError = () => {
      if (disposed) return new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
      if (timedOut) return new PluginError('MODEL_TIMEOUT', '翻译超时，请稍后重试。', 504)
      return new PluginError('REQUEST_CANCELLED', '请求已取消。', 499)
    }
    if (clientSignal) {
      clientSignal.addEventListener('abort', abortFromCaller, { once: true })
      if (clientSignal.aborted) abortFromCaller()
    }
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, settings.timeoutMs)
    try {
      let prepared
      try {
        prepared = await ctx.llm.prepareCall({
          provider: selection.provider,
          model: selection.model,
          maxTokens: settings.maxOutputTokens,
        }, controller.signal)
      } catch (error) {
        if (controller.signal.aborted) throw abortedError()
        if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
        logWarning('Model preparation failed:', error?.message || error)
        throw new PluginError('MODEL_FAILED', '翻译模型调用失败，请稍后重试。', 502)
      }
      let output = ''
      let blockOutput = ''
      let finish
      try {
        for await (const chunk of prepared.stream({
          ...prepared.config,
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: [{ type: 'text', text: userPrompt }] }],
          signal: controller.signal,
        })) {
          if (chunk.type === 'text-delta') output += chunk.text
          else if (chunk.type === 'block-end' && chunk.block?.type === 'text') blockOutput += chunk.block.text
          else if (chunk.type === 'finish') finish = chunk.reason
        }
      } catch (error) {
        if (controller.signal.aborted) throw abortedError()
        if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
        logWarning('Model stream failed:', error?.message || error)
        throw new PluginError('MODEL_FAILED', '翻译模型调用失败，请稍后重试。', 502)
      }
      if (controller.signal.aborted) throw abortedError()
      if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
      if (finish?.kind === 'error') {
        logWarning('Model finished with an error:', finish.failure?.message || finish.failure?.code || 'unknown')
        throw new PluginError('MODEL_FAILED', '翻译模型调用失败，请稍后重试。', 502)
      }
      if (finish?.kind === 'aborted') throw new PluginError('REQUEST_CANCELLED', '请求已取消。', 499)
      if (finish?.kind === 'max-tokens') {
        throw new PluginError('MODEL_TRUNCATED', '译文或词汇过多而被截断，请缩短原文后重试。', 502)
      }
      if (finish?.kind !== 'stop') {
        logWarning('Model returned an unexpected finish:', finish?.kind || 'missing')
        throw new PluginError('MODEL_BAD_OUTPUT', '模型没有正常结束，请重试。', 502)
      }
      const raw = output.trim() !== '' ? output : blockOutput
      if (raw.trim() === '') throw new PluginError('MODEL_BAD_OUTPUT', '模型返回了空结果，请重试。', 502)
      return raw
    } finally {
      clearTimeout(timer)
      if (clientSignal) clientSignal.removeEventListener('abort', abortFromCaller)
      activeRequests.delete(controller)
    }
  }

  async function translateWithModel(text, direction, clientSignal) {
    let lastError
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        throwIfCancelled(clientSignal)
        const raw = await requestModel(text, direction, clientSignal)
        const parsed = parseModelResult(raw)
        validateTranslation(parsed.translation, direction)
        return parsed
      } catch (error) {
        lastError = error
        const retryable = error instanceof PluginError && error.code === 'MODEL_BAD_OUTPUT'
        if (!retryable || attempt === 1) throw error
        logWarning('Model output was unusable; retrying once.')
      }
    }
    throw lastError
  }

  async function translate(input, clientSignal) {
    if (typeof input?.text !== 'string') throw new PluginError('EMPTY_INPUT', '请输入要翻译的中文或英文。', 400)
    const text = input.text.normalize('NFC').replace(/\r\n?/g, '\n').trim()
    if (text === '') throw new PluginError('EMPTY_INPUT', '请输入要翻译的中文或英文。', 400)
    if (text.length > settings.maxTextChars) {
      throw new PluginError('INPUT_TOO_LONG', `单次最多支持 ${settings.maxTextChars} 个字符，请分段后重试。`, 400)
    }
    const direction = detectDirection(text)
    if (!direction) {
      throw new PluginError('UNSUPPORTED_LANGUAGE', '未检测到中文或英文，请输入完整的句子。', 400)
    }
    return exclusive(async () => {
      throwIfCancelled(clientSignal)
      // Fail before spending a model call when the workbook is missing, locked
      // for reading or no longer follows the expected two-table format.
      await readWorkbookSnapshot()
      throwIfCancelled(clientSignal)
      const parsed = await translateWithModel(text, direction, clientSignal)
      throwIfCancelled(clientSignal)
      const proposals = prepareProposals(parsed, direction, text, settings)

      // Re-read after the model call so edits made in Excel meanwhile survive.
      let committed = { stats: undefined, records: [] }
      let latest
      if (proposals.length > 0) {
        latest = await readWorkbookSnapshot()
        throwIfCancelled(clientSignal)
        let result
        try {
          const workbook = loadWorkbook(latest.buffer)
          result = applyProposals(workbook, proposals)
        } catch (error) {
          if (error instanceof WorkbookError) throw new PluginError(error.code, error.message, 422)
          throw error
        }
        if (!result.buffer) throw new PluginError('WORKBOOK_WRITE_FAILED', '未能生成词汇表更新。', 500)
        try {
          await atomicWriteFile(settings.workbookPath, result.buffer, { expectedHash: latest.sha256 })
        } catch (error) {
          if (error instanceof PluginError) throw error
          logWarning('Workbook write failed:', error?.message || error)
          throw new PluginError('WORKBOOK_WRITE_FAILED', '无法写入词汇表，请关闭正在占用该文件的 Excel 窗口并确认目录可写后重试。', 503)
        }
        committed = { stats: result.stats, records: result.records }
      } else {
        latest = await readWorkbookSnapshot()
        throwIfCancelled(clientSignal)
        committed.stats = latest.stats
      }

      const entry = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        sourceLang: direction.sourceLang,
        targetLang: direction.targetLang,
        input: text,
        translation: parsed.translation,
        records: committed.records,
        stats: committed.stats,
        workbook: path.basename(settings.workbookPath),
      }
      try {
        const history = await readHistory()
        history.push(entry)
        if (history.length > settings.historyLimit) history.splice(0, history.length - settings.historyLimit)
        await writeHistory(history)
      } catch (error) {
        // The workbook is the deliverable; a history write problem must not
        // pretend that a committed translation failed.
        logWarning('Could not persist translation history:', error?.message || error)
      }
      return { ok: true, entry }
    })
  }

  async function handle(request, response) {
    let pathname
    try {
      pathname = new URL(request.url || '/', 'http://localhost').pathname
    } catch {
      sendJson(response, 400, { ok: false, error: { code: 'INVALID_REQUEST', message: '请求地址无效。' } })
      return
    }
    try {
      if (pathname === `${API_PREFIX}/state`) {
        if (request.method !== 'GET') {
          response.setHeader('allow', 'GET')
          throw new PluginError('METHOD_NOT_ALLOWED', '不支持的请求方法。', 405)
        }
        sendJson(response, 200, await getState())
        return
      }
      if (pathname === `${API_PREFIX}/translate`) {
        if (request.method !== 'POST') {
          response.setHeader('allow', 'POST')
          throw new PluginError('METHOD_NOT_ALLOWED', '不支持的请求方法。', 405)
        }
        const body = await readJsonBody(request)
        const requestController = new AbortController()
        const abortOnDisconnect = () => {
          if (!response.writableEnded) requestController.abort()
        }
        if (typeof response.on === 'function') response.on('close', abortOnDisconnect)
        if (response.destroyed) requestController.abort()
        try {
          sendJson(response, 200, await translate(body, requestController.signal))
        } finally {
          if (typeof response.removeListener === 'function') response.removeListener('close', abortOnDisconnect)
        }
        return
      }
      throw new PluginError('NOT_FOUND', '找不到请求的接口。', 404)
    } catch (error) {
      if (!(error instanceof PluginError) && !(error instanceof WorkbookError)) {
        logWarning('Unhandled request error:', error?.message || error)
      }
      sendJson(response, errorStatus(error), { ok: false, error: publicError(error) })
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    auth: 'required',
    handler: (request, response) => handle(request, response),
  }), 'translate-excel: owner-only HTTP bridge')

  ctx.effect(() => () => {
    disposed = true
    for (const controller of activeRequests) controller.abort()
    activeRequests.clear()
  }, 'translate-excel: cancel active model requests on unload')
}
