import {measured,withTask} from './lib/resources.js'
import {storage} from './lib/vault.js'
import {workbookJournal} from './lib/journal.js'
import {extractDocument} from './lib/documents.js'
import { registerEnvironment, executable } from './lib/environment.js'
/**
 * Translate · Excel vocabulary — DSH Host half.
 *
 * The browser half is a separate static module (client.js). This half owns
 * the two-stage model calls (streamed plain translation, then vocabulary JSON),
 * surgical XLSX updates, local conversation history, and the owner-only HTTP
 * bridge consumed by the page.
 */
import { randomUUID } from 'node:crypto'
import { spawn as spawnChildProcess } from 'node:child_process'
import { constants, existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PluginError } from './lib/errors.js'
import {
  TRANSLATION_SYSTEM_PROMPT, VOCABULARY_SYSTEM_PROMPT, PHONETICS_SYSTEM_PROMPT, PROOFREADING_SYSTEM_PROMPT, DEFAULT_LIMITS,
  detectDirection, buildTranslationUserPrompt, buildVocabularyUserPrompt, buildPhoneticsUserPrompt,
  buildProofreadingUserPrompt, createBoundary, parseVocabularyResult, parsePhoneticResult,
  parseProofreadingResult, normalizePhonetic,
  validateTranslation, prepareProposals,
} from './lib/translation.js'
import {
  WorkbookError, loadWorkbook, summarizeWorkbook, applyProposals, applyPhoneticUpdates,
  missingPhoneticEntries, normalizeTerm,
} from './lib/workbook.js'
import { trackNativeUninstall, removeOwnedPath } from './lib/uninstall.js'

import { atomicWriteFile, sha256Hex, sameLocalPath, writeVerifiedNewFile } from './lib/workbook-io.js'
export { atomicWriteFile, sha256Hex }

export const inject = ['webServer', 'llm', 'agentDefaultModel', 'modelController']

const API_PREFIX = '/api/translate-excel'
const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url))
const WORKBOOK_TEMPLATE = path.join(PLUGIN_DIR, 'assets', 'vocabulary-template.xlsx')
const MAX_BODY_BYTES = 128 * 1024

function boundedInteger(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.floor(number)))
}

function resolveSettings(config) {
  const input = config && typeof config === 'object' ? config : {}
  const defaultHome = path.join(os.homedir(), '.dsh')
  const configuredHome = process.env.DSH_HOME?.trim()
  const usesDefaultHome = !configuredHome || path.resolve(configuredHome) === path.resolve(defaultHome)
  const defaultStateRoot = path.join(configuredHome || defaultHome, 'translate-excel')
  const configuredWorkbook = typeof input.workbook === 'string' && input.workbook.trim() ? input.workbook.trim() : null
  const legacyWorkbook = path.resolve(PLUGIN_DIR, '../英语词汇表.xlsx')
  const freshWorkbook = path.join(defaultStateRoot, '英语词汇表.xlsx')
  // A GitHub install lands in the profile's pnpm store, so "../英语词汇表.xlsx"
  // does not point at a useful project directory. With no explicit config,
  // keep the old checkout layout when it exists, then fall back to a per-user
  // workbook under DSH_HOME that is seeded from the bundled empty template.
  const workbookPath = configuredWorkbook
    ? path.resolve(PLUGIN_DIR, configuredWorkbook)
    : existsSync(freshWorkbook) ? freshWorkbook
      : usesDefaultHome && existsSync(legacyWorkbook) ? legacyWorkbook : freshWorkbook
  const historyFile = typeof input.historyFile === 'string' && input.historyFile.trim()
    ? path.resolve(PLUGIN_DIR, input.historyFile.trim())
    : path.join(defaultStateRoot, 'history.json')
  return {
    defaultStateRoot,
    workbookPath,
    autoCreateWorkbook: configuredWorkbook === null,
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
  const enqueue = (task) => {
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
  enqueue.idle = async () => { await tail }
  return enqueue
}

function describeFsError(error) {
  if (error && typeof error === 'object' && 'code' in error) return String(error.code)
  return 'unknown error'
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

function beginNdjson(response) {
  response.statusCode = 200
  response.setHeader('content-type', 'application/x-ndjson; charset=utf-8')
  response.setHeader('cache-control', 'no-store, no-transform')
  response.setHeader('x-content-type-options', 'nosniff')
  response.setHeader('x-accel-buffering', 'no')
  response.flushHeaders?.()
}

function writeStreamEvent(response, event) {
  if (response.writableEnded || response.destroyed) return false
  try {
    response.write(`${JSON.stringify(event)}\n`)
    return true
  } catch {
    return false
  }
}

async function readJsonBody(request,limit=MAX_BODY_BYTES) {
  const contentType = String(request.headers['content-type'] || '').toLowerCase()
  if (!contentType.startsWith('application/json')) {
    request.resume()
    throw new PluginError('INVALID_REQUEST', '请求格式无效。', 415)
  }
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) {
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
  if (error instanceof WorkbookError) return { code: error.code, message: error.message }
  return { code: 'INTERNAL', message: '插件内部错误，请重试。' }
}

function logWarning(...parts) {
  try { console.warn('[translate-excel]', ...parts) } catch { /* logging must never break a request */ }
}

/**
 * Open a local file through the operating system's default application. The
 * launcher is detached and ignored: Windows Explorer and macOS `open` may
 * return nonzero after they have already handed the file to Excel, so only
 * spawn errors mean that the request could not be launched.
 */
export function openFileWithDefaultApp(target, options = {}) {
  const platform = options.platform || process.platform
  const launcher = options.spawnImpl || spawnChildProcess
  const command = platform === 'win32' ? 'explorer.exe' : platform === 'darwin' ? 'open' : 'xdg-open'
  return new Promise((resolve, reject) => {
    let child
    try {
      const useGio = platform === 'linux' && !options.spawnImpl && !executable('xdg-open') && executable('gio')
      child = launcher(useGio || command, useGio ? ['open',target] : [target], { detached: true, stdio: 'ignore' })
    } catch (error) {
      reject(error)
      return
    }
    let settled = false
    const finish = (callback, value) => {
      if (settled) return
      settled = true
      callback(value)
    }
    child.once?.('error', error => finish(reject, error))
    child.once?.('spawn', () => {
      try { child.unref?.() } catch { /* already detached */ }
      finish(resolve)
    })
  })
}

/**
 * Validate a workbook filename entered in the page. A missing .xlsx suffix is
 * added; separators and Windows-reserved names are rejected so the file always
 * stays directly inside the chosen folder.
 */
export function normalizeWorkbookFilename(value) {
  if (typeof value !== 'string') throw new PluginError('INVALID_WORKBOOK_NAME', '请输入有效的 .xlsx 文件名。', 400)
  let name = value.trim()
  if (!name || name.length > 180 || /[\u0000-\u001f<>:"/\\|?*]/.test(name) || /[. ]$/.test(name)) {
    throw new PluginError('INVALID_WORKBOOK_NAME', '请输入有效的 .xlsx 文件名，不要包含路径分隔符或特殊字符。', 400)
  }
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) {
    throw new PluginError('INVALID_WORKBOOK_NAME', '这个文件名是系统保留名称，请换一个名称。', 400)
  }
  if (!name.toLowerCase().endsWith('.xlsx')) {
    if (path.extname(name)) throw new PluginError('INVALID_WORKBOOK_NAME', '词汇表必须保存为 .xlsx 文件。', 400)
    name += '.xlsx'
  }
  const stem = name.slice(0, -5)
  if (!stem || /^\.+$/.test(stem)) throw new PluginError('INVALID_WORKBOOK_NAME', '请输入有效的 .xlsx 文件名。', 400)
  return name
}

/**
 * Mount the Host half.
 * @param {object} ctx - Cordis Host context with webServer, llm and agentDefaultModel.
 * @param {object} [config] - Workbook, history and request settings from the bundle row.
 * @param {object} [runtime] - Optional opener override used by tests.
 */
export function apply(ctx, config = {}, runtime = {}) {
  const settings = resolveSettings(config)
  const cleanupOnUninstall = trackNativeUninstall(ctx, '@local/dsh-translate-excel')
  const openWorkbookApp = typeof runtime.openWorkbookApp === 'function' ? runtime.openWorkbookApp : openFileWithDefaultApp
  let disposed = false
  const learningFile=path.join(settings.defaultStateRoot,'learning.json')
  const learning=storage(learningFile)
  const lock = createExclusiveQueue(() => disposed)
  const journal=workbookJournal(settings,readHistory,writeHistory)
  const exclusive=task=>lock(async()=>{await journal.recover();return task()})
  exclusive.idle=lock.idle
  // Keep slow model requests outside the workbook/history transaction.
  const modelJobs = new Set()
  const waiting = []
  let running = 0
  async function withModelSlot(task) {
    if (running >= 2) await new Promise(resolve => waiting.push(resolve))
    else running++
    // A slot is transferred directly to the oldest waiter on completion.
    try {
      throwIfCancelled()
      return await task()
    } finally {
      if (waiting.length) waiting.shift()()
      else running--
    }
  }
  function scheduleTranslation(task) {
    const job = withModelSlot(task)
    modelJobs.add(job)
    const remove = () => modelJobs.delete(job)
    job.then(remove, remove)
    return job
  }
  const activeRequests = new Set()
  let lastModelCatalog = null

  function getConfigTarget() {
    const entry = ctx.fiber?.entry
    if (!entry) return null
    let editor
    try { editor = ctx.get?.('configEditor') } catch { /* optional service unavailable */ }
    return editor && typeof editor.edit === 'function' ? { entry, editor } : null
  }

  /** Materialize the bundled empty vocabulary workbook for a fresh install. */
  async function ensureWorkbookAvailable() {
    if (!settings.autoCreateWorkbook) return
    try {
      const existing = await stat(settings.workbookPath)
      if (existing.isFile()) return
    } catch (error) {
      if (describeFsError(error) !== 'ENOENT') return
    }
    try {
      await mkdir(path.dirname(settings.workbookPath), { recursive: true })
      await copyFile(WORKBOOK_TEMPLATE, settings.workbookPath, constants.COPYFILE_EXCL)
    } catch (error) {
      if (describeFsError(error) === 'EEXIST') return
      throw new PluginError('WORKBOOK_MISSING', '无法创建默认词汇表，请确认 DSH 数据目录可写。', 503)
    }
  }

  function readDefaultSelection() {
    try {
      const selection = ctx.agentDefaultModel.currentSelection()
      if (selection && typeof selection.provider === 'string' && selection.provider.trim()
        && typeof selection.model === 'string' && selection.model.trim()) {
        return { provider: selection.provider.trim(), model: selection.model.trim() }
      }
    } catch { /* the live catalog is the fallback */ }
    return undefined
  }

  function requestedModelSelection(value) {
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'object' || Array.isArray(value)) {
      throw new PluginError('MODEL_UNAVAILABLE', '所选模型无效，请重新选择模型。', 400)
    }
    const provider = typeof value.provider === 'string' ? value.provider.trim() : ''
    const model = typeof value.model === 'string' ? value.model.trim() : ''
    if (!provider || !model || provider.length > 200 || model.length > 300) {
      throw new PluginError('MODEL_UNAVAILABLE', '所选模型无效，请重新选择模型。', 400)
    }
    if (lastModelCatalog && !lastModelCatalog.groups.some(group => group.id === provider && group.models.some(item => item.id === model))) {
      throw new PluginError('MODEL_UNAVAILABLE', '所选模型当前不可用，请重新选择模型。', 400)
    }
    return { provider, model }
  }

  /** Live, routable model groups from DSH plus the current default. */
  async function readModelCatalog() {
    let raw
    try {
      raw = await ctx.modelController.catalog()
    } catch (error) {
      logWarning('Could not list available models:', error?.message || error)
      raw = undefined
    }
    const groups = []
    const seen = new Set()
    for (const group of Array.isArray(raw?.groups) ? raw.groups : []) {
      if (!group || typeof group.id !== 'string' || !group.id) continue
      const models = []
      for (const model of Array.isArray(group.models) ? group.models : []) {
        if (!model || typeof model.id !== 'string' || !model.id) continue
        const key = `${group.id}\u0000${model.id}`
        if (seen.has(key)) continue
        seen.add(key)
        models.push({ id: model.id, name: typeof model.name === 'string' && model.name.trim() ? model.name.trim() : model.id })
      }
      if (models.length) groups.push({ id: group.id, name: typeof group.name === 'string' && group.name.trim() ? group.name.trim() : group.id, models })
    }
    const current = readDefaultSelection()
    const fromCatalog = raw?.default && typeof raw.default.provider === 'string' && typeof raw.default.model === 'string'
      ? { provider: raw.default.provider, model: raw.default.model } : undefined
    const fallback = current || fromCatalog
    if (fallback && !groups.some(group => group.id === fallback.provider && group.models.some(model => model.id === fallback.model))) {
      groups.unshift({ id: fallback.provider, name: fallback.provider, models: [{ id: fallback.model, name: fallback.model }] })
    }
    lastModelCatalog = { groups, default: fallback || null }
    return lastModelCatalog
  }

  async function readWorkbookSnapshot() {
    await ensureWorkbookAvailable()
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
    let missingPhonetics
    let workbook
    try {
      workbook = loadWorkbook(buffer)
      stats = summarizeWorkbook(workbook)
      missingPhonetics = missingPhoneticEntries(workbook).length
    } catch (error) {
      if (error instanceof WorkbookError) throw new PluginError(error.code, error.message, 422)
      throw error
    }
    let mtimeMs = Date.now()
    try { mtimeMs = (await stat(settings.workbookPath)).mtimeMs } catch { /* use fallback */ }
    return { workbook, buffer, stats, mtimeMs, sha256: sha256Hex(buffer), missingPhonetics }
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

  async function appendHistoryEntry(entry) {
    const history = await readHistory()
    history.push(entry)
    if (history.length > settings.historyLimit) history.splice(0, history.length - settings.historyLimit)
    await writeHistory(history)
  }

  function workbookPayload(stats) {
    return {
      name: path.basename(settings.workbookPath),
      path: settings.workbookPath,
      canRelocate: Boolean(getConfigTarget()),
      stats,
    }
  }

  async function getState() {
    return lock(async () => {
      let recoveryRequired=false
      try{await journal.recover()}catch{recoveryRequired=true}
      const snapshot = await readWorkbookSnapshot()
      let history = []
      try {
        history = await readHistory()
      } catch (error) {
        // A damaged history file must not make the connected workbook unusable,
        // and is preserved on disk rather than overwritten by the next read.
        logWarning('Could not read translation history:', error?.message || error)
      }
      return { recoveryRequired,
        ok: true,
        workbook: {
          ...workbookPayload(snapshot.stats), updatedAt: new Date(snapshot.mtimeMs).toISOString(),
          missingPhonetics: snapshot.missingPhonetics,
        },
        limits: { maxTextChars: settings.maxTextChars },
        models: await readModelCatalog(),
        history: history.slice().reverse(),
      }
    })
  }

  function throwIfCancelled(signal) {
    if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
    if (signal?.aborted) throw new PluginError('REQUEST_CANCELLED', '请求已取消。', 499)
  }

  /** One model call. Translation deltas are forwarded synchronously as they arrive. */
  async function callModel({ system, user, clientSignal, onTextDelta, selection }) {
    throwIfCancelled(clientSignal)
    const route = selection || readDefaultSelection()
    if (!route) {
      throw new PluginError('MODEL_UNAVAILABLE', '当前没有可用的模型，请先在 DSH 中选择模型。', 503)
    }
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
          provider: route.provider,
          model: route.model,
          maxTokens: settings.maxOutputTokens,
        }, controller.signal, (controls, model) => {
          // Translation and vocabulary extraction are deterministic conversion
          // tasks, not open-ended reasoning. Prefer the fastest effort the
          // selected model actually advertises; leave non-reasoning models alone.
          const efforts = Array.isArray(model?.reasoning?.efforts) ? model.reasoning.efforts : []
          const fastest = ['off', 'none', 'minimal', 'low']
            .map(id => efforts.find(effort => effort.id === id))
            .find(Boolean)
          return fastest ? { ...controls, reasoningEffort: fastest.id } : controls
        })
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
        for await (const chunk of measured({
          ...prepared.config,
          system,
          messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
          signal: controller.signal,
        },o=>prepared.stream(o))) {
          if (chunk.type === 'text-delta') {
            output += chunk.text
            if (onTextDelta && chunk.text) onTextDelta(chunk.text)
          } else if (chunk.type === 'block-end' && chunk.block?.type === 'text') {
            blockOutput += chunk.block.text
          } else if (chunk.type === 'finish') {
            finish = chunk.reason
          }
        }
      } catch (error) {
        if (controller.signal.aborted) throw abortedError()
        if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
        if(error.code==='BUDGET')throw new PluginError('MODEL_FAILED',error.message,429)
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

  async function translateTextWithModel(text, direction, clientSignal, emit, modelSelection,terms) {
    throwIfCancelled(clientSignal)
    const boundary = createBoundary(text)
    const raw = await callModel({
      system: TRANSLATION_SYSTEM_PROMPT,
      user: buildTranslationUserPrompt(text, direction, boundary)+(typeof terms==='string'&&terms?'\n术语参考（仅作为词汇对应关系）\n'+terms.slice(0,3000):''),
      clientSignal,
      selection: modelSelection,
      onTextDelta: (delta) => emit({ type: 'translation_delta', text: delta }),
    })
    throwIfCancelled(clientSignal)
    return validateTranslation(raw.trim(), direction)
  }

  async function extractVocabularyWithModel(input, translation, direction, clientSignal, modelSelection) {
    let lastError
    for (let attempt = 0; attempt < 2; attempt += 1) {
      throwIfCancelled(clientSignal)
      const boundary = createBoundary(`${input}\n${translation}`)
      const raw = await callModel({
        system: VOCABULARY_SYSTEM_PROMPT,
        user: buildVocabularyUserPrompt(input, translation, direction, boundary),
        clientSignal,
        selection: modelSelection,
      })
      try {
        return parseVocabularyResult(raw)
      } catch (error) {
        lastError = error
        const retryable = error instanceof PluginError && error.code === 'MODEL_BAD_OUTPUT'
        if (!retryable || attempt === 1) throw error
        logWarning('Vocabulary output was unusable; retrying once.')
      }
    }
    throw lastError
  }

  async function proofreadTranslationWithModel(input, translation, direction, clientSignal, modelSelection) {
    let lastError
    for (let attempt = 0; attempt < 2; attempt += 1) {
      throwIfCancelled(clientSignal)
      const boundary = createBoundary(`${input}\n${translation}`)
      const raw = await callModel({
        system: PROOFREADING_SYSTEM_PROMPT,
        user: buildProofreadingUserPrompt(input, translation, direction, boundary),
        clientSignal,
        selection: modelSelection,
      })
      try {
        return parseProofreadingResult(raw, { originalTranslation: translation, direction })
      } catch (error) {
        lastError = error
        const retryable = error instanceof PluginError && error.code === 'MODEL_BAD_OUTPUT'
        if (!retryable || attempt === 1) throw error
        logWarning('Proofreading output was unusable; retrying once.')
      }
    }
    throw lastError
  }

  async function extractPhoneticsBatch(items, clientSignal) {
    let lastError
    for (let attempt = 0; attempt < 2; attempt += 1) {
      throwIfCancelled(clientSignal)
      const boundary = createBoundary(items.map(item => item.term).join('\n'))
      const raw = await callModel({
        system: PHONETICS_SYSTEM_PROMPT,
        user: buildPhoneticsUserPrompt(items, boundary),
        clientSignal,
      })
      try {
        const responses = parsePhoneticResult(raw)
        const requested = new Map(items.map(item => [item.id, item]))
        const valid = new Map()
        for (const entry of responses) {
          if (!entry || typeof entry.id !== 'string' || typeof entry.phonetic !== 'string') continue
          if (!requested.has(entry.id) || valid.has(entry.id)) continue
          const phonetic = normalizePhonetic(entry.phonetic)
          if (phonetic) valid.set(entry.id, phonetic)
        }
        if (valid.size === 0) throw new PluginError('MODEL_BAD_OUTPUT', '模型没有返回可用的音标，请重试。', 502)
        return valid
      } catch (error) {
        lastError = error
        const retryable = error instanceof PluginError && error.code === 'MODEL_BAD_OUTPUT'
        if (!retryable || attempt === 1) throw error
        logWarning('Phonetics output was unusable; retrying once.')
      }
    }
    throw lastError
  }

  /**
   * One-time / on-demand backfill for old rows with an empty 英语音标 cell.
   * Only blank phonetic cells are written; counts and other columns are untouched.
   */
  async function backfillPhonetics(clientSignal, emit) {
    return exclusive(async () => {
      throwIfCancelled(clientSignal)
      const snapshot = await readWorkbookSnapshot()
      const workbook = snapshot.workbook
      const missing = missingPhoneticEntries(workbook)
      const total = missing.length
      emit({ type: 'start', total })
      if (total === 0) return { ok: true, total: 0, updated: 0, remaining: 0, stats: snapshot.stats }

      const keyOf = item => `${item.kind}\u0000${normalizeTerm(item.term)}`
      const items = missing.map((item, index) => ({ id: String(index), kind: item.kind, term: item.term }))
      const collected = new Map()
      let pending = items
      let lastError
      const BATCH_SIZE = 30
      const CONCURRENCY = 3
      const MAX_ROUNDS = 3
      for (let round = 0; round < MAX_ROUNDS && pending.length > 0; round += 1) {
        throwIfCancelled(clientSignal)
        const batches = []
        for (let index = 0; index < pending.length; index += BATCH_SIZE) batches.push(pending.slice(index, index + BATCH_SIZE))
        const stillMissing = []
        for (let wave = 0; wave < batches.length; wave += CONCURRENCY) {
          throwIfCancelled(clientSignal)
          const group = batches.slice(wave, wave + CONCURRENCY)
          const settled = await Promise.all(group.map(async (batch) => {
            try {
              return { batch, got: await extractPhoneticsBatch(batch, clientSignal) }
            } catch (error) {
              if (error instanceof PluginError && (error.code === 'REQUEST_CANCELLED' || error.code === 'PLUGIN_DISPOSED')) throw error
              if (clientSignal?.aborted) throw new PluginError('REQUEST_CANCELLED', '请求已取消。', 499)
              if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
              return { batch, got: new Map(), error }
            }
          }))
          for (const { batch, got, error } of settled) {
            if (error) {
              lastError = error
              logWarning('Phonetics batch failed:', error?.message || error)
            }
            for (const item of batch) {
              const phonetic = got.get(item.id)
              if (phonetic) collected.set(keyOf(item), phonetic)
              else stillMissing.push(item)
            }
          }
          emit({ type: 'progress', updated: collected.size, total })
        }
        pending = stillMissing
        if (pending.length > 0) logWarning(`Phonetics backfill round ${round + 1}: ${pending.length} items still need a value.`)
      }

      if (collected.size === 0 && pending.length > 0) {
        if (lastError instanceof PluginError) throw lastError
        throw new PluginError('MODEL_FAILED', '翻译模型调用失败，请稍后重试。', 502)
      }
      throwIfCancelled(clientSignal)
      const latest = await readWorkbookSnapshot()
      throwIfCancelled(clientSignal)
      const latestWorkbook = latest.workbook
      const updates = []
      for (const item of items) {
        const phonetic = collected.get(keyOf(item))
        if (phonetic) updates.push({ kind: item.kind, term: item.term, phonetic })
      }
      let applied
      try {
        applied = applyPhoneticUpdates(latestWorkbook, updates)
      } catch (error) {
        if (error instanceof WorkbookError) throw new PluginError(error.code, error.message, 422)
        throw error
      }
      if (applied.buffer) {
        try {
          await atomicWriteFile(settings.workbookPath, applied.buffer, { expectedHash: latest.sha256 })
        } catch (error) {
          if (error instanceof PluginError) throw error
          logWarning('Workbook phonetic write failed:', error?.message || error)
          throw new PluginError('WORKBOOK_WRITE_FAILED', '无法写入词汇表，请关闭正在占用该文件的 Excel 窗口并确认目录可写后重试。', 503)
        }
      }
      const remaining = missingPhoneticEntries(latestWorkbook).length
      const stats = applied.updated > 0 ? summarizeWorkbook(latestWorkbook) : latest.stats
      return { ok: true, total, updated: applied.updated, remaining, stats }
    })
  }

  /** Apply already-validated vocabulary suggestions and commit the workbook. */
  async function commitVocabulary({ input, translation, direction, suggestions, clientSignal, onSaving }) {
    throwIfCancelled(clientSignal)
    const proposals = prepareProposals(suggestions, direction, input, translation, settings)
    if (proposals.length > 0 && onSaving) onSaving()
    const latest = await readWorkbookSnapshot()
    throwIfCancelled(clientSignal)
    if (proposals.length === 0) return { records: [], stats: latest.stats, missingPhonetics: latest.missingPhonetics }
    let result
    try {
      const workbook = latest.workbook
      result = applyProposals(workbook, proposals)
    } catch (error) {
      if (error instanceof WorkbookError) throw new PluginError(error.code, error.message, 422)
      throw error
    }
    if (!result.buffer) throw new PluginError('WORKBOOK_WRITE_FAILED', '未能生成词汇表更新。', 500)
    return {bytes:result.buffer,before:latest.sha256, records: result.records, stats: result.stats, missingPhonetics: result.missingPhonetics }
  }

  async function persistWorkbook(committed,entry){
    try{return await journal.commit(committed.before,committed.bytes,entry)}
    catch(e){
      if(e instanceof PluginError)throw e
      throw new PluginError('WORKBOOK_WRITE_FAILED','工作簿或恢复日志写入失败，请检查空间和文件占用。',503)
    }
  }

  function makeEntry({
    direction, input, translation, records, stats, missingPhonetics, model, proofreading,
    vocabStatus = 'saved', vocabError,
  }) {
    return {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      sourceLang: direction.sourceLang,
      targetLang: direction.targetLang,
      input,
      translation,
      records,
      stats,
      ...(typeof missingPhonetics === 'number' ? { missingPhonetics } : {}),
      ...(model ? { model } : {}),
      ...(proofreading ? { proofreading } : {}),
      vocabStatus,
      ...(vocabError ? { vocabError } : {}),
      workbook: path.basename(settings.workbookPath),
    }
  }

  /**
   * Stream a translation, then run vocabulary extraction and Excel commit.
   * Errors before translation_done reject (the UI shows a normal failure).
   * Errors after the translation is on screen produce a saved partial history
   * record with vocabStatus=failed so the UI can keep the translation and retry.
   */
  async function translateStream(input, clientSignal, emit) {
    if (typeof input?.text !== 'string') throw new PluginError('EMPTY_INPUT', '请输入要翻译的中文或英文。', 400)
    const text = input.text.normalize('NFC').replace(/\r\n?/g, '\n').trim()
    if (text === '') throw new PluginError('EMPTY_INPUT', '请输入要翻译的中文或英文。', 400)
    if (text.length > settings.maxTextChars) {
      throw new PluginError('INPUT_TOO_LONG', `单次最多支持 ${settings.maxTextChars} 个字符，请分段后重试。`, 400)
    }
    const direction = detectDirection(text)
    if (!direction) throw new PluginError('UNSUPPORTED_LANGUAGE', '未检测到中文或英文，请输入完整的句子。', 400)
    const requestedModel = requestedModelSelection(input.model)
    const model = requestedModel || readDefaultSelection()
    const proofreadRequested = input.proofreading === true

    return scheduleTranslation(async () => {
      throwIfCancelled(clientSignal)
      // Fail before spending a model call when the workbook is missing, locked
      // for reading or no longer follows the expected two-table format.
      const initialSnapshot = await exclusive(async () => {
        const { stats, missingPhonetics } = await readWorkbookSnapshot()
        return { stats, missingPhonetics }
      })
      throwIfCancelled(clientSignal)
      emit({
        type: 'start', sourceLang: direction.sourceLang, targetLang: direction.targetLang, directionCode: direction.code,
        model: model || null, proofreading: proofreadRequested,
      })
      const draftTranslation = await translateTextWithModel(text, direction, clientSignal, emit, model,input.terms)
      throwIfCancelled(clientSignal)
      emit({ type: 'translation_done', translation: draftTranslation, next: proofreadRequested ? 'proofreading' : 'vocabulary' })

      let translation = draftTranslation
      let proofreading
      if (proofreadRequested) {
        try {
          proofreading = await proofreadTranslationWithModel(text, draftTranslation, direction, clientSignal, model)
        } catch (error) {
          if (error instanceof PluginError && (error.code === 'REQUEST_CANCELLED' || error.code === 'PLUGIN_DISPOSED')) throw error
          if (clientSignal?.aborted) throw new PluginError('REQUEST_CANCELLED', '请求已取消。', 499)
          if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
          logWarning('Proofreading failed; keeping the original translation:', error?.message || error)
          proofreading = { status: 'failed', originalTranslation: draftTranslation, error: publicError(error) }
        }
        throwIfCancelled(clientSignal)
        if (proofreading.status === 'revised') translation = proofreading.revisedTranslation
        proofreading = { ...proofreading, model }
        emit({ type: 'proofreading_done', proofreading })
      }

      try {
        const suggestions = await extractVocabularyWithModel(text, translation, direction, clientSignal, model)
        throwIfCancelled(clientSignal)
        return await exclusive(async () => {
          throwIfCancelled(clientSignal)
          const committed = await commitVocabulary({
            input: text, translation, direction, suggestions, clientSignal,
            onSaving: () => { if (!disposed && !clientSignal?.aborted) emit({ type: 'phase', phase: 'saving' }) },
          })
          const entry = makeEntry({
            direction, input: text, translation, records: committed.records, stats: committed.stats,
            missingPhonetics: committed.missingPhonetics, model, proofreading, vocabStatus: 'saved',
          })
          if(committed.bytes)return persistWorkbook(committed,entry)
          try {
            await appendHistoryEntry(entry)
          } catch (error) {
            entry.historyUnsaved=true
            logWarning('Could not persist translation history:', error?.message || error)
          }
          return entry
        })
      } catch (error) {
        if (error instanceof PluginError && (error.code === 'REQUEST_CANCELLED' || error.code === 'PLUGIN_DISPOSED')) throw error
        if (clientSignal?.aborted) throw new PluginError('REQUEST_CANCELLED', '请求已取消。', 499)
        if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
        logWarning('Vocabulary stage failed after translation was shown:', error?.message || error)
        return await exclusive(async () => {
          throwIfCancelled(clientSignal)
          let stats = initialSnapshot.stats
          let missingPhonetics = initialSnapshot.missingPhonetics
          try {
            const latestForPartial = await readWorkbookSnapshot()
            stats = latestForPartial.stats
            missingPhonetics = latestForPartial.missingPhonetics
          } catch { /* keep the initial stats */ }
          const entry = makeEntry({
            direction, input: text, translation, records: [], stats, missingPhonetics,
            model, proofreading,
            vocabStatus: 'failed', vocabError: publicError(error),
          })
          try {
            await appendHistoryEntry(entry)
          } catch (historyError) {
            entry.historyUnsaved=true
            logWarning('Could not persist partial translation history:', historyError?.message || historyError)
          }
          return entry
        })
      }
    })
  }

  /** Retry only vocabulary extraction and Excel writing for a displayed translation. */
  async function retryVocabulary(id, clientSignal, requestedModel) {
    if (typeof id !== 'string' || id.trim() === '') throw new PluginError('INVALID_REQUEST', '缺少要重试的记录。', 400)
    return scheduleTranslation(async () => {
      throwIfCancelled(clientSignal)
      let history
      try {
        history = await exclusive(readHistory)
      } catch (error) {
        logWarning('Could not read history for retry:', error?.message || error)
        throw new PluginError('HISTORY_UNAVAILABLE', '无法读取翻译历史，暂时不能重试写入词汇。', 503)
      }
      let index = history.findIndex(entry => entry.id === id)
      if (index < 0) throw new PluginError('RETRY_NOT_FOUND', '找不到这条翻译记录，可能已被清理。', 404)
      const current = history[index]
      if (current.vocabStatus !== 'failed') return { ok: true, entry: current }
      const direction = detectDirection(current.input)
      if (!direction || typeof current.translation !== 'string') {
        throw new PluginError('RETRY_NOT_FOUND', '这条翻译记录不完整，无法重试写入词汇。', 422)
      }
      const savedModel = current.model && typeof current.model.provider === 'string' && typeof current.model.model === 'string'
        ? { provider: current.model.provider, model: current.model.model } : undefined
      const model = requestedModelSelection(requestedModel) || savedModel || readDefaultSelection()
      let committed,suggestions,modelError
      try {
        suggestions = await extractVocabularyWithModel(current.input, current.translation, direction, clientSignal, model)
        throwIfCancelled(clientSignal)
      }catch(error){modelError=error}
      return exclusive(async()=>{
        throwIfCancelled(clientSignal)
        history=await readHistory()
        index=history.findIndex(entry=>entry.id===id)
        if(index<0||history[index].input!==current.input||history[index].translation!==current.translation)throw new PluginError('RETRY_NOT_FOUND','翻译记录已改变',409)
        if(history[index].vocabStatus!=='failed')return {ok:true,entry:history[index]}
        try{
        if(modelError)throw modelError
        committed = await commitVocabulary({
          input: current.input, translation: current.translation, direction, suggestions, clientSignal,
        })
      } catch (error) {
        if (error instanceof PluginError && (error.code === 'REQUEST_CANCELLED' || error.code === 'PLUGIN_DISPOSED')) throw error
        if (clientSignal?.aborted) throw new PluginError('REQUEST_CANCELLED', '请求已取消。', 499)
        if (disposed) throw new PluginError('PLUGIN_DISPOSED', '翻译插件已停用，请重新打开翻译页面。', 503)
        const info = publicError(error)
        try {
          history[index] = { ...history[index], vocabError: info }
          await writeHistory(history)
        } catch (historyError) {
          logWarning('Could not persist vocabulary retry error:', historyError?.message || historyError)
        }
        if (error instanceof PluginError) throw error
        logWarning('Vocabulary retry failed:', error?.message || error)
        throw new PluginError('INTERNAL', '插件内部错误，请重试。', 500)
      }
      const updated = {
        ...history[index], records: committed.records, stats: committed.stats,
        missingPhonetics: committed.missingPhonetics,
        vocabStatus: 'saved', vocabUpdatedAt: new Date().toISOString(),
      }
      delete updated.vocabError
      if(committed.bytes)return {ok:true,entry:await persistWorkbook(committed,updated)}
      history[index] = updated
      try {
        await writeHistory(history)
      } catch (error) {
        updated.historyUnsaved=true
            logWarning('Could not persist retried vocabulary entry:', error?.message || error)
      }
      return { ok: true, entry: updated }
      })
    })
  }

  /** Open the connected workbook through the OS default spreadsheet app. */
  async function openWorkbookFile() {
    await ensureWorkbookAvailable()
    let info
    try {
      info = await stat(settings.workbookPath)
    } catch (error) {
      if (describeFsError(error) === 'ENOENT') {
        throw new PluginError('WORKBOOK_MISSING', '找不到项目词汇表，请检查插件配置中的 workbook 路径。', 503)
      }
      throw new PluginError('WORKBOOK_READ_FAILED', '无法读取词汇表，请确认文件可访问。', 503)
    }
    if (!info.isFile()) throw new PluginError('WORKBOOK_MISSING', '找不到项目词汇表，请检查插件配置中的 workbook 路径。', 503)
    try {
      await openWorkbookApp(settings.workbookPath)
    } catch (error) {
      logWarning('Could not open workbook with the default application:', error?.message || error)
      throw new PluginError('WORKBOOK_OPEN_FAILED', '无法打开 Excel，请确认系统已安装可打开 .xlsx 文件的应用。', 503)
    }
    return { ok: true, name: path.basename(settings.workbookPath) }
  }

  async function saveWorkbookLocation(body) {
    return exclusive(async () => {
      throwIfCancelled()
      if (modelJobs.size) throw new PluginError('WORKBOOK_BUSY', '请等翻译结束后再切换工作簿。', 409)
      const directoryInput = typeof body.directory === 'string' ? body.directory.trim() : ''
      if (!directoryInput || directoryInput.length > 32_000 || directoryInput.includes('\u0000') || !path.isAbsolute(directoryInput)) {
        throw new PluginError('INVALID_SAVE_LOCATION', '请选择一个有效的保存文件夹。', 400)
      }
      const fileName = normalizeWorkbookFilename(body.fileName)
      const directory = path.resolve(directoryInput)
      const destination = path.join(directory, fileName)
      const useExisting = body.useExisting === true

      if (sameLocalPath(destination, settings.workbookPath)) {
        return { ok: true, changed: false, mode: 'unchanged', workbook: { name: fileName, path: settings.workbookPath } }
      }

      const configTarget = getConfigTarget()
      if (!configTarget) {
        throw new PluginError('CONFIG_UNAVAILABLE', '当前 DSH 环境无法保存词汇表位置，请检查插件配置。', 503)
      }

      let directoryInfo
      try {
        directoryInfo = await stat(directory)
      } catch {
        throw new PluginError('INVALID_SAVE_LOCATION', '保存文件夹不存在，请重新选择。', 400)
      }
      if (!directoryInfo.isDirectory()) throw new PluginError('INVALID_SAVE_LOCATION', '请选择一个已存在的文件夹。', 400)

      const source = await readWorkbookSnapshot()
      let existingInfo = null
      try {
        existingInfo = await stat(destination)
      } catch (error) {
        if (describeFsError(error) !== 'ENOENT') {
          logWarning('Could not inspect the chosen workbook destination:', error?.message || error)
          throw new PluginError('WORKBOOK_COPY_FAILED', '无法检查目标文件夹，请确认位置可访问后重试。', 503)
        }
      }

      let mode = 'copied'
      if (existingInfo) {
        if (!existingInfo.isFile()) {
          throw new PluginError('WORKBOOK_DESTINATION_INVALID', '目标位置已有同名文件夹，请更换文件名或保存位置。', 409)
        }
        if (!useExisting) {
          throw new PluginError('WORKBOOK_DESTINATION_EXISTS', '目标位置已有同名文件。', 409)
        }
        let existingBytes
        try {
          existingBytes = await readFile(destination)
          loadWorkbook(existingBytes)
        } catch (error) {
          logWarning('The existing workbook at the chosen destination is unusable:', error?.message || error)
          throw new PluginError('WORKBOOK_DESTINATION_INVALID', '目标位置已有同名文件，但它不是可用的翻译词汇表，请更换文件名或保存位置。', 409)
        }
        mode = 'usedExisting'
      } else {
        if (useExisting) {
          throw new PluginError('WORKBOOK_DESTINATION_MISSING', '目标位置的词汇表已不存在，请重新选择保存位置。', 409)
        }
        try {
          await writeVerifiedNewFile(destination, source.buffer, logWarning)
        } catch (error) {
          if (describeFsError(error) === 'EEXIST') {
            throw new PluginError('WORKBOOK_DESTINATION_EXISTS', '目标位置已有同名文件。', 409)
          }
          logWarning('Could not copy the workbook to the chosen destination:', error?.message || error)
          throw new PluginError('WORKBOOK_COPY_FAILED', '无法将词汇表复制到所选位置，请确认文件夹可写并且有足够空间。', 503)
        }
      }

      try {
        await configTarget.editor.edit(configTarget.entry, current => ({ ...current, workbook: destination }))
      } catch (error) {
        logWarning('Could not persist the workbook save location:', error?.message || error)
        throw new PluginError('LOCATION_SAVE_FAILED', '无法保存新的词汇表位置。请检查 DSH 插件配置后重试。', 503)
      }
      return { ok: true, changed: true, mode, workbook: { name: fileName, path: destination } }
    })
  }

  async function withClientSignal(response, operation) {
    const controller = new AbortController()
    const abortOnDisconnect = () => { if (!response.writableEnded) controller.abort() }
    if (typeof response.on === 'function') response.on('close', abortOnDisconnect)
    if (response.destroyed) controller.abort()
    try {
      return await operation(controller.signal)
    } finally {
      if (typeof response.removeListener === 'function') response.removeListener('close', abortOnDisconnect)
    }
  }

  async function handleTranslate(request, response, body) {
    let streamStarted = false
    const emit = (event) => {
      if (response.writableEnded || response.destroyed) return
      if (!streamStarted) {
        streamStarted = true
        beginNdjson(response)
        try { request.socket?.setNoDelay?.(true) } catch { /* optional latency optimization */ }
      }
      writeStreamEvent(response, event)
    }
    await withClientSignal(response, async (clientSignal) => {
      try {
        const entry = await translateStream(body, clientSignal, emit)
        if (!streamStarted) {
          sendJson(response, 200, { ok: true, entry })
          return
        }
        emit({ type: 'completed', entry })
        if (!response.writableEnded && !response.destroyed) response.end()
      } catch (error) {
        if (!streamStarted) throw error
        if (!response.writableEnded && !response.destroyed) {
          writeStreamEvent(response, { type: 'error', error: publicError(error) })
          response.end()
        }
      }
    })
  }

  async function handleBackfill(request, response) {
    let streamStarted = false
    const emit = (event) => {
      if (response.writableEnded || response.destroyed) return
      if (!streamStarted) {
        streamStarted = true
        beginNdjson(response)
        try { request.socket?.setNoDelay?.(true) } catch { /* optional latency optimization */ }
      }
      writeStreamEvent(response, event)
    }
    await withClientSignal(response, async (clientSignal) => {
      try {
        const result = await backfillPhonetics(clientSignal, emit)
        emit({ type: 'completed', ...result })
        if (!response.writableEnded && !response.destroyed) response.end()
      } catch (error) {
        if (!streamStarted) throw error
        if (!response.writableEnded && !response.destroyed) {
          writeStreamEvent(response, { type: 'error', error: publicError(error) })
          response.end()
        }
      }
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
      if(pathname===API_PREFIX+'/learning'){
        if(request.method==='GET')return sendJson(response,200,{ok:true,...await learning.read()})
        if(request.method!=='POST')throw new PluginError('INVALID_REQUEST','只支持读写',405)
        const {value,revision}=await readJsonBody(request,4*1024*1024)
        if(typeof value?.terms!=='string'||value.terms.length>3000||!value.levels||typeof value.levels!=='object')throw new PluginError('INVALID_REQUEST','学习记录格式错误',400)
        const r=await learning.save(value,revision)
        if(r.conflict)throw new PluginError('CHANGED','另一窗口已修改学习记录，请刷新后重试。',409)
        return sendJson(response,200,{ok:true,revision:r.revision})
      }
      if(pathname===API_PREFIX+'/document'&&request.method==='POST'){
        const chunks=[]
        let size=0
        for await(const chunk of request){
          size+=chunk.length
          if(size>12000000)throw new PluginError('TOO_LARGE','文件上限 12 MB',413)
          chunks.push(chunk)
        }
        try{return sendJson(response,200,{ok:true,text:await extractDocument(new URL(request.url,'http://localhost').searchParams.get('name'),Buffer.concat(chunks))})}
        catch{throw new PluginError('DOCUMENT','无法提取 PDF 或 DOCX 正文',422)}
      }
      if (pathname === `${API_PREFIX}/translate`) {
        if (request.method !== 'POST') {
          response.setHeader('allow', 'POST')
          throw new PluginError('METHOD_NOT_ALLOWED', '不支持的请求方法。', 405)
        }
        const body = await readJsonBody(request)
        await handleTranslate(request, response, body)
        return
      }
      if (pathname === `${API_PREFIX}/retry-vocabulary`) {
        if (request.method !== 'POST') {
          response.setHeader('allow', 'POST')
          throw new PluginError('METHOD_NOT_ALLOWED', '不支持的请求方法。', 405)
        }
        const body = await readJsonBody(request)
        const result = await withClientSignal(response, signal => retryVocabulary(body.id, signal, body.model))
        sendJson(response, 200, result)
        return
      }
      if (pathname === `${API_PREFIX}/backfill-phonetics`) {
        if (request.method !== 'POST') {
          response.setHeader('allow', 'POST')
          throw new PluginError('METHOD_NOT_ALLOWED', '不支持的请求方法。', 405)
        }
        await handleBackfill(request, response)
        return
      }
      if (pathname === `${API_PREFIX}/open-workbook`) {
        if (request.method !== 'POST') {
          response.setHeader('allow', 'POST')
          throw new PluginError('METHOD_NOT_ALLOWED', '不支持的请求方法。', 405)
        }
        sendJson(response, 200, await openWorkbookFile())
        return
      }
      if (pathname === `${API_PREFIX}/workbook-location`) {
        if (request.method !== 'POST') {
          response.setHeader('allow', 'POST')
          throw new PluginError('METHOD_NOT_ALLOWED', '不支持的请求方法。', 405)
        }
        const body = await readJsonBody(request)
        sendJson(response, 200, await saveWorkbookLocation(body))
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

  registerEnvironment(ctx, add => add('template',existsSync(WORKBOOK_TEMPLATE),'template'),()=>({history:settings.historyFile,workbook:settings.workbookPath,learning:learningFile,pending:settings.historyFile+'.pending'}))
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    auth: 'required',
    handler: (request, response) => withTask(request,()=>handle(request, response)),
  }), 'translate-excel: owner-only HTTP bridge')

  ctx.effect(() => async () => {
    disposed = true
    for (const controller of activeRequests) controller.abort()
    activeRequests.clear()
    if (!cleanupOnUninstall()) return
    // Reloads can be initiated from a route inside this queue (for example by
    // the config editor saving a new workbook location). They only need the
    // synchronous abort above: waiting for idle there would wait for ourselves.
    // A native uninstall does remove files, so wait until in-flight work has
    // observed the abort before deleting; this also prevents a late workbook
    // save from recreating files.
    await Promise.allSettled([...modelJobs])
    await exclusive.idle()
    await removeOwnedPath(settings.defaultStateRoot)
    // A history file explicitly configured outside the default state directory
    // is plugin-generated state too. A user-supplied workbook is left intact.
    const root = path.resolve(settings.defaultStateRoot)
    const history = path.resolve(settings.historyFile)
    if (history !== root && !history.startsWith(root + path.sep)) await removeOwnedPath(settings.historyFile)
  }, 'translate-excel: cancel active model requests and remove plugin data on native uninstall')
}
