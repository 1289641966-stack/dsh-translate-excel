import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync } from 'node:fs'
import { Readable } from 'node:stream'
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { EventEmitter } from 'node:events'
import { apply, atomicWriteFile, openFileWithDefaultApp, sha256Hex } from '../index.js'
import { TRANSLATION_SYSTEM_PROMPT, VOCABULARY_SYSTEM_PROMPT, PHONETICS_SYSTEM_PROMPT, PROOFREADING_SYSTEM_PROMPT } from '../lib/translation.js'
import { loadWorkbook, summarizeWorkbook, missingPhoneticEntries } from '../lib/workbook.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const projectWorkbook = path.resolve(here, 'fixtures', '英语词汇表.xlsx')
const API = '/api/translate-excel'

function makeResponse(onWrite) {
  let finish
  const done = new Promise(resolve => { finish = resolve })
  const listeners = new Map()
  const chunks = []
  return {
    statusCode: 200,
    headers: {},
    writableEnded: false,
    destroyed: false,
    headersSent: false,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value },
    flushHeaders() { this.headersSent = true },
    write(chunk) {
      if (this.destroyed || this.writableEnded) return false
      const buffer = Buffer.from(chunk)
      chunks.push(buffer)
      if (onWrite) onWrite(buffer.toString('utf8'))
      return true
    },
    end(chunk) {
      if (chunk !== undefined) chunks.push(Buffer.from(chunk))
      this.writableEnded = true
      finish()
    },
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(listener)
      return this
    },
    removeListener(event, listener) {
      listeners.set(event, (listeners.get(event) || []).filter(item => item !== listener))
      return this
    },
    emitClientClose() {
      this.destroyed = true
      for (const listener of [...(listeners.get('close') || [])]) listener()
    },
    done,
    text() { return Buffer.concat(chunks).toString('utf8') },
    json() { return JSON.parse(this.text()) },
  }
}

function makeRequest(method, pathname, body, contentType = 'application/json') {
  const headers = {}
  let request
  if (body !== undefined) {
    headers['content-type'] = contentType
    request = Readable.from([Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))])
  } else {
    request = Readable.from([])
  }
  request.method = method
  request.url = API + pathname
  request.headers = headers
  return request
}

function parseEvents(text) {
  return text.split('\n').filter(line => line.trim() !== '').map(line => JSON.parse(line))
}

async function call(handler, method, pathname, body, contentType = 'application/json') {
  const request = makeRequest(method, pathname, body, contentType)
  const response = makeResponse()
  await handler(request, response)
  await response.done
  return { status: response.statusCode, headers: response.headers, json: response.json() }
}

function parseTranslationResponse(response) {
  const raw = response.text()
  const contentType = String(response.headers['content-type'] || '')
  if (contentType.includes('application/x-ndjson')) {
    const events = parseEvents(raw)
    return {
      status: response.statusCode, headers: response.headers, events, raw, stream: true,
      entry: events.find(event => event.type === 'completed')?.entry,
      completed: events.find(event => event.type === 'completed'),
      error: events.find(event => event.type === 'error')?.error,
    }
  }
  let json
  try { json = JSON.parse(raw) } catch { json = undefined }
  return {
    status: response.statusCode, headers: response.headers, events: [], raw, stream: false,
    json, entry: json && json.entry, error: json && json.error,
  }
}

async function callTranslation(handler, text, options = {}) {
  const request = makeRequest('POST', '/translate', { text, ...options })
  const response = makeResponse()
  await handler(request, response)
  await response.done
  return parseTranslationResponse(response)
}

function modelChunks(text) {
  const middle = Math.max(1, Math.floor(text.length / 2))
  return [
    { type: 'text-delta', index: 0, text: text.slice(0, middle) },
    { type: 'text-delta', index: 0, text: text.slice(middle) },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

const vocabJson = (vocabulary = [], phrases = []) => JSON.stringify({ vocabulary, phrases })
const proofJson = (fields) => JSON.stringify(fields)

async function harness(t, {
  maxTextChars = 6000, workbookPath, models, openWorkbookApp, autoWorkbook = false,
  configurable = false, configEditError,
} = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'translate-excel-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const workbook = workbookPath || (autoWorkbook
    ? path.join(process.env.DSH_HOME, 'translate-excel', '英语词汇表.xlsx')
    : path.join(directory, 'copy.xlsx'))
  if (!workbookPath && !autoWorkbook) await copyFile(projectWorkbook, workbook)
  const historyFile = path.join(directory, 'state', 'history.json')
  const routes = []
  const cleanup = []
  const queue = []
  const calls = []
  const streams = []
  const opened = []
  const configEdits = []
  const entry = { id: 'translate-excel' }
  let currentConfig = {
    ...(autoWorkbook ? {} : { workbook }), historyFile, maxTextChars, timeoutMs: 5000, historyLimit: 5, maxOutputTokens: 2048,
  }
  const ctx = {
    effect(factory) {
      const disposer = factory()
      if (typeof disposer === 'function') cleanup.push(disposer)
      return disposer
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => { const index = routes.indexOf(route); if (index >= 0) routes.splice(index, 1) }
      },
    },
    llm: {
      async prepareCall(config, signal, configure) {
        const controls = { maxTokens: config.maxTokens }
        const selected = typeof configure === 'function'
          ? configure(controls, { reasoning: { efforts: [{ id: 'low' }, { id: 'off' }, { id: 'high' }], defaultEffort: 'high' } })
          : { ...controls, reasoningEffort: 'off' }
        const preparedConfig = { ...config, ...selected }
        calls.push({ config: preparedConfig, signal })
        const item = queue.shift()
        if (item instanceof Error) throw item
        return {
          config: preparedConfig,
          async *stream(options) {
            streams.push(options)
            if (typeof item === 'function') {
              const product = item({ options, signal })
              if (product && typeof product[Symbol.asyncIterator] === 'function') {
                for await (const chunk of product) {
                  if (signal?.aborted) return
                  await Promise.resolve()
                  yield chunk
                }
                return
              }
              const result = await product
              const chunks = Array.isArray(result) ? result : modelChunks(result ?? '')
              for (const chunk of chunks) {
                if (signal?.aborted) return
                await Promise.resolve()
                yield chunk
              }
              return
            }
            const chunks = Array.isArray(item) ? item : modelChunks(item ?? '')
            for (const chunk of chunks) {
              if (signal?.aborted) return
              await Promise.resolve()
              yield chunk
            }
          },
        }
      },
    },
    agentDefaultModel: { currentSelection: () => ({ provider: 'fixture-provider', model: 'fixture-model', reasoningEffort: 'max' }) },
    modelController: {
      async catalog() {
        if (typeof models === 'function') return models()
        return models || {
          default: { provider: 'fixture-provider', model: 'fixture-model', reasoningEffort: 'max' },
          routableProviders: ['fixture-provider', 'other-provider'],
          groups: [
            { id: 'fixture-provider', name: 'Fixture Provider', models: [
              { id: 'fixture-model', name: 'Fixture Model', description: 'Private description that need not reach the page' },
              { id: 'proofread-model', name: 'Proofread Model', badge: { text: 'Fast', tone: 'info' } },
            ] },
            { id: 'other-provider', name: 'Other Provider', models: [{ id: 'other-model', name: 'Other Model' }] },
          ],
          failures: [{ id: 'offline', name: 'Offline Provider', message: 'not connected' }],
        }
      },
    },
  }
  const runtime = { openWorkbookApp: openWorkbookApp || (async target => { opened.push(target) }) }
  if (configurable) {
    ctx.fiber = { entry }
    ctx.get = (name) => name !== 'configEditor' ? undefined : {
      async edit(target, change) {
        assert.equal(target, entry)
        if (configEditError) throw configEditError
        const next = change({ ...currentConfig }, {})
        configEdits.push(next)
        // DSH awaits async effect disposers while reloading a plugin. Keep the
        // stand-in faithful so a save triggered from inside a route cannot hide
        // a disposal deadlock behind our own harness.
        await Promise.all(cleanup.splice(0).reverse().map(dispose => dispose()))
        currentConfig = next
        apply(ctx, currentConfig, runtime)
      },
    }
  }
  apply(ctx, currentConfig, runtime)
  assert.equal(routes.length, 2)
  assert.equal(routes[0].auth, 'required')
  assert.equal(routes[0].kind, 'exact')
  assert.equal(routes[0].path, '/api/plugin-check/dsh-translate-excel')
  assert.equal(routes[1].kind, 'prefix')
  assert.equal(routes[1].path, API)
  assert.equal(routes[1].auth, 'required')
  const handler = (...args) => routes[1].handler(...args)
  let closed = false
  const h = {
    directory, workbook, historyFile, routes, cleanup, queue, calls, streams, opened, configEdits, ctx, handler,
    get config() { return currentConfig },
    state: () => call(handler, 'GET', '/state'),
    translate: (text, options) => callTranslation(handler, text, options),
    backfill: async () => {
      const request = makeRequest('POST', '/backfill-phonetics')
      const response = makeResponse()
      await handler(request, response)
      await response.done
      return parseTranslationResponse(response)
    },
    retry: (id, options = {}) => call(handler, 'POST', '/retry-vocabulary', { id, ...options }),
    openWorkbook: () => call(handler, 'POST', '/open-workbook', {}),
    saveLocation: body => call(handler, 'POST', '/workbook-location', body),
    enqueue: (...items) => { queue.push(...items) },
    /** Queue one streamed plain translation followed by one vocabulary JSON response. */
    enqueuePair: (translation, vocabulary = vocabJson()) => { queue.push(translation, vocabulary) },
    close: async () => {
      if (closed) return
      closed = true
      await Promise.all(cleanup.splice(0).reverse().map(dispose => dispose()))
    },
  }
  return h
}

test('state exposes grouped routable models and the current default without provider internals', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const state = await h.state()
  assert.equal(state.status, 200)
  assert.deepEqual(state.json.models, {
    groups: [
      { id: 'fixture-provider', name: 'Fixture Provider', models: [
        { id: 'fixture-model', name: 'Fixture Model' },
        { id: 'proofread-model', name: 'Proofread Model' },
      ] },
      { id: 'other-provider', name: 'Other Provider', models: [{ id: 'other-model', name: 'Other Model' }] },
    ],
    default: { provider: 'fixture-provider', model: 'fixture-model' },
  })
  assert.equal(JSON.stringify(state.json.models).includes('Private description'), false)
  assert.equal(JSON.stringify(state.json.models).includes('not connected'), false)
})

test('state falls back to the current default when the model catalog is unavailable', async t => {
  const h = await harness(t, { models: () => { throw new Error('catalog offline') } })
  t.after(() => h.close())
  const state = await h.state()
  assert.equal(state.status, 200)
  assert.deepEqual(state.json.models, {
    groups: [{ id: 'fixture-provider', name: 'fixture-provider', models: [{ id: 'fixture-model', name: 'fixture-model' }] }],
    default: { provider: 'fixture-provider', model: 'fixture-model' },
  })
})

test('open-workbook launches the configured workbook through the OS opener without changing workbook or history', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const before = await readFile(h.workbook)
  const state = await h.state()
  assert.equal(state.status, 200)
  const opened = await h.openWorkbook()
  assert.equal(opened.status, 200)
  assert.deepEqual(opened.json, { ok: true, name: 'copy.xlsx' })
  assert.deepEqual(h.opened, [h.workbook])
  assert.deepEqual(await readFile(h.workbook), before)
  assert.equal(h.calls.length, 0)
  await assert.rejects(readFile(h.historyFile, 'utf8'), error => error.code === 'ENOENT')
  const wrongMethod = await call(h.handler, 'GET', '/open-workbook')
  assert.equal(wrongMethod.status, 405)
  assert.deepEqual(h.opened, [h.workbook])
})

test('open-workbook reports a missing workbook or a failed application launch clearly', async t => {
  const missing = await harness(t, { workbookPath: path.join(os.tmpdir(), 'translate-excel-open-missing-' + process.pid + '.xlsx') })
  t.after(() => missing.close())
  const missingResult = await missing.openWorkbook()
  assert.equal(missingResult.status, 503)
  assert.equal(missingResult.json.error.code, 'WORKBOOK_MISSING')
  assert.deepEqual(missing.opened, [])

  const broken = await harness(t, { openWorkbookApp: async () => { throw new Error('no spreadsheet application') } })
  t.after(() => broken.close())
  const failed = await broken.openWorkbook()
  assert.equal(failed.status, 503)
  assert.equal(failed.json.error.code, 'WORKBOOK_OPEN_FAILED')
  assert.deepEqual(broken.opened, [])
  assert.equal(broken.calls.length, 0)
})

test('default file launcher uses the platform opener, detaches it, and surfaces spawn failures', async () => {
  for (const [platform, command] of [['win32', 'explorer.exe'], ['darwin', 'open'], ['linux', 'xdg-open']]) {
    let called
    let unrefed = false
    const child = new EventEmitter()
    child.unref = () => { unrefed = true }
    const target = 'C:\\Users\\Test\\英语词汇表.xlsx'
    const pending = openFileWithDefaultApp(target, { platform, spawnImpl: (name, args, options) => {
      called = { name, args, options }
      queueMicrotask(() => { child.emit('spawn') })
      return child
    } })
    await pending
    assert.deepEqual(called, { name: command, args: [target], options: { detached: true, stdio: 'ignore' } })
    assert.equal(unrefed, true)
  }
  const broken = new EventEmitter()
  const pending = openFileWithDefaultApp('/tmp/book.xlsx', { platform: 'linux', spawnImpl: () => {
    queueMicrotask(() => { broken.emit('error', new Error('launcher unavailable')) })
    return broken
  } })
  await assert.rejects(pending, /launcher unavailable/)
})

test('choosing a new workbook location copies current data, persists the path, and routes later translations there', async t => {
  const h = await harness(t, { configurable: true })
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  const chosen = path.join(h.directory, 'chosen')
  await mkdir(chosen)
  const beforeState = await h.state()
  assert.equal(beforeState.json.workbook.path, h.workbook)
  assert.equal(beforeState.json.workbook.canRelocate, true)
  const destination = path.join(chosen, '我的词汇表.xlsx')
  const saved = await h.saveLocation({ directory: chosen, fileName: '我的词汇表' })
  assert.equal(saved.status, 200)
  assert.deepEqual(saved.json, {
    ok: true, changed: true, mode: 'copied', workbook: { name: '我的词汇表.xlsx', path: destination },
  })
  assert.deepEqual(await readFile(destination), original)
  assert.deepEqual(await readFile(h.workbook), original)
  assert.equal(h.configEdits.length, 1)
  assert.equal(h.configEdits[0].workbook, destination)
  assert.equal(h.configEdits[0].historyLimit, 5)
  assert.equal(h.config.workbook, destination)

  const after = await h.state()
  assert.equal(after.status, 200)
  assert.equal(after.json.workbook.path, destination)
  assert.equal(after.json.workbook.name, '我的词汇表.xlsx')
  assert.deepEqual(after.json.workbook.stats, beforeState.json.workbook.stats)
  assert.equal(after.json.workbook.canRelocate, true)

  h.enqueuePair('Hello world.', vocabJson([{ term: 'world', phonetic: '/wɜrld/', meaning: '世界' }], []))
  const translated = await h.translate('你好，世界。')
  assert.equal(translated.status, 200)
  assert.equal(translated.entry.vocabStatus, 'saved')
  assert.deepEqual(await readFile(h.workbook), original, 'the former workbook remains untouched after switching')
  const updated = summarizeWorkbook(loadWorkbook(await readFile(destination)))
  assert.equal(updated.vocabulary.count, beforeState.json.workbook.stats.vocabulary.count + 1)
  assert.equal(updated.phrases.count, beforeState.json.workbook.stats.phrases.count)
})

test('an existing destination is never overwritten and is adopted only after explicit confirmation', async t => {
  const h = await harness(t, { configurable: true })
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  const chosen = path.join(h.directory, 'existing')
  await mkdir(chosen)
  const destination = path.join(chosen, '英语词汇表.xlsx')
  const sentinel = Buffer.from('existing bytes must survive, even when they are not a workbook')
  await writeFile(destination, sentinel)

  const conflict = await h.saveLocation({ directory: chosen, fileName: '英语词汇表.xlsx' })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.json.error.code, 'WORKBOOK_DESTINATION_EXISTS')
  assert.deepEqual(await readFile(destination), sentinel)
  assert.equal(h.configEdits.length, 0)
  assert.equal(h.config.workbook, h.workbook)

  const invalid = await h.saveLocation({ directory: chosen, fileName: '英语词汇表.xlsx', useExisting: true })
  assert.equal(invalid.status, 409)
  assert.equal(invalid.json.error.code, 'WORKBOOK_DESTINATION_INVALID')
  assert.deepEqual(await readFile(destination), sentinel)
  assert.equal(h.configEdits.length, 0)
  assert.equal((await h.state()).json.workbook.path, h.workbook)

  const existingBytes = await readFile(projectWorkbook)
  await writeFile(destination, existingBytes)
  const adopted = await h.saveLocation({ directory: chosen, fileName: '英语词汇表.xlsx', useExisting: true })
  assert.equal(adopted.status, 200)
  assert.deepEqual(adopted.json, {
    ok: true, changed: true, mode: 'usedExisting', workbook: { name: '英语词汇表.xlsx', path: destination },
  })
  assert.deepEqual(await readFile(destination), existingBytes)
  assert.deepEqual(await readFile(h.workbook), original)
  assert.equal(h.configEdits.length, 1)
  assert.equal(h.config.workbook, destination)
  const state = await h.state()
  assert.equal(state.json.workbook.path, destination)
  assert.deepEqual(state.json.workbook.stats, summarizeWorkbook(loadWorkbook(existingBytes)))
})

test('workbook location validation rejects unsafe names and invalid folders without changing anything', async t => {
  const plain = await harness(t)
  t.after(() => plain.close())
  const initialState = await plain.state()
  assert.equal(initialState.json.workbook.canRelocate, false)
  const folder = path.join(plain.directory, 'new-folder')
  await mkdir(folder)
  const unavailable = await plain.saveLocation({ directory: folder, fileName: 'book.xlsx' })
  assert.equal(unavailable.status, 503)
  assert.equal(unavailable.json.error.code, 'CONFIG_UNAVAILABLE')
  assert.deepEqual(await readdir(folder), [])

  const h = await harness(t, { configurable: true })
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  for (const fileName of ['', '   ', '../escape.xlsx', 'sub/escape.xlsx', 'sub\\escape.xlsx', 'foo.xls', 'CON.xlsx', 'name.', 'bad:name.xlsx', '.xlsx']) {
    const result = await h.saveLocation({ directory: folder, fileName })
    assert.equal(result.status, 400, fileName)
    assert.equal(result.json.error.code, 'INVALID_WORKBOOK_NAME', fileName)
  }
  for (const directory of [path.join(h.directory, 'missing-folder'), 'relative-folder', path.join(h.workbook, 'not-a-folder')]) {
    const result = await h.saveLocation({ directory, fileName: 'book.xlsx' })
    assert.equal(result.status, 400, directory)
    assert.equal(result.json.error.code, 'INVALID_SAVE_LOCATION', directory)
  }
  assert.deepEqual(await readdir(folder), [])
  assert.deepEqual(await readFile(h.workbook), original)
  assert.equal(h.configEdits.length, 0)

  const unchanged = await h.saveLocation({ directory: path.dirname(h.workbook), fileName: path.basename(h.workbook) })
  assert.equal(unchanged.status, 200)
  assert.equal(unchanged.json.changed, false)
  assert.equal(unchanged.json.mode, 'unchanged')
  assert.equal(h.configEdits.length, 0)
})

test('a profile-save failure keeps the previous active location and reports the failure', async t => {
  const h = await harness(t, { configurable: true, configEditError: new Error('profile write failed') })
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  const chosen = path.join(h.directory, 'chosen')
  await mkdir(chosen)
  const destination = path.join(chosen, '新位置.xlsx')
  const saved = await h.saveLocation({ directory: chosen, fileName: '新位置.xlsx' })
  assert.equal(saved.status, 503)
  assert.equal(saved.json.error.code, 'LOCATION_SAVE_FAILED')
  assert.deepEqual(await readFile(destination), original, 'the verified copy is left as a recoverable duplicate')
  assert.deepEqual(await readFile(h.workbook), original)
  assert.equal(h.configEdits.length, 0)
  assert.equal(h.config.workbook, h.workbook)
  const state = await h.state()
  assert.equal(state.status, 200)
  assert.equal(state.json.workbook.path, h.workbook)
})

test('the selected available model drives translation and vocabulary while the DSH default stays unchanged', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  await h.state()
  h.enqueuePair('Hello world.', vocabJson([{ term: 'world', phonetic: '/wɜrld/', meaning: '世界' }], []))
  const selected = { provider: 'other-provider', model: 'other-model' }
  const result = await h.translate('你好，世界。', { model: selected })
  assert.equal(result.status, 200)
  assert.equal(result.entry.translation, 'Hello world.')
  assert.deepEqual(result.entry.model, selected)
  assert.deepEqual(result.events.find(event => event.type === 'start').model, selected)
  assert.equal(h.calls.length, 2)
  assert.deepEqual(h.calls.map(item => [item.config.provider, item.config.model]), [['other-provider', 'other-model'], ['other-provider', 'other-model']])
  assert.equal((await h.state()).json.models.default.model, 'fixture-model')
  assert.deepEqual(h.ctx.agentDefaultModel.currentSelection(), { provider: 'fixture-provider', model: 'fixture-model', reasoningEffort: 'max' })
})

test('a fresh GitHub-style install seeds an empty workbook in DSH_HOME and writes vocabulary into it', async t => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'translate-excel-home-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(async () => {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    await rm(home, { recursive: true, force: true })
  })
  const h = await harness(t, { autoWorkbook: true })
  t.after(() => h.close())

  const initialState = await h.state()
  assert.equal(initialState.status, 200)
  assert.equal(initialState.json.workbook.name, '英语词汇表.xlsx')
  assert.equal(initialState.json.workbook.stats.vocabulary.count, 0)
  assert.equal(initialState.json.workbook.stats.phrases.count, 0)
  assert.equal(existsSync(h.workbook), true, 'the default workbook is created before the first read')

  h.enqueuePair('Hello world.', vocabJson([{ term: 'world', phonetic: '/wɜrld/', meaning: '世界' }], []))
  const result = await h.translate('你好，世界。')
  assert.equal(result.status, 200)
  assert.equal(result.entry.vocabStatus, 'saved')

  const after = summarizeWorkbook(loadWorkbook(await readFile(h.workbook)))
  assert.equal(after.vocabulary.count, 1)
  assert.equal(after.phrases.count, 0)
})

test('an unavailable or malformed model selection is rejected before any model call', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  await h.state()
  for (const model of [{ provider: 'fixture-provider', model: 'missing' }, { provider: '', model: 'fixture-model' }, 'fixture-model']) {
    const result = await h.translate('你好。', { model })
    assert.equal(result.status, 400)
    assert.equal(result.error.code, 'MODEL_UNAVAILABLE')
    assert.equal(result.entry, undefined)
  }
  assert.equal(h.calls.length, 0)
})

test('AI proofreading pass keeps the streamed translation, emits progress, and uses the chosen model', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  await h.state()
  const draft = 'Quantum entanglement is a key resource.'
  h.enqueue(draft)
  h.enqueue(proofJson({ verdict: 'pass', revisedTranslation: 'The model must not replace a passing draft.', summary: '准确、完整、自然，无需修改。', issues: [] }))
  h.enqueue(vocabJson([{ term: 'entanglement', phonetic: '/ɪnˈtæŋɡəlmənt/', meaning: '纠缠' }], []))
  const result = await h.translate('量子纠缠是核心资源。', { proofreading: true, model: { provider: 'other-provider', model: 'other-model' } })
  assert.equal(result.status, 200)
  assert.equal(result.entry.translation, draft)
  assert.deepEqual(result.entry.model, { provider: 'other-provider', model: 'other-model' })
  assert.equal(result.entry.proofreading.status, 'passed')
  assert.equal(result.entry.proofreading.originalTranslation, draft)
  assert.equal(result.entry.proofreading.revisedTranslation, draft)
  assert.equal(result.entry.proofreading.summary, '准确、完整、自然，无需修改。')
  assert.deepEqual(result.entry.proofreading.issues, [])
  assert.deepEqual(result.entry.proofreading.model, { provider: 'other-provider', model: 'other-model' })
  assert.equal(result.entry.records.length, 1)
  assert.equal(result.entry.vocabStatus, 'saved')
  assert.deepEqual(result.events.map(event => event.type), [
    'start', 'translation_delta', 'translation_delta', 'translation_done', 'proofreading_done', 'phase', 'completed',
  ])
  assert.equal(result.events.find(event => event.type === 'translation_done').next, 'proofreading')
  assert.equal(result.events.find(event => event.type === 'proofreading_done').proofreading.status, 'passed')
  assert.equal(h.calls.length, 3)
  assert.deepEqual(h.calls.map(item => item.config.model), ['other-model', 'other-model', 'other-model'])
  assert.equal(h.streams[1].system, PROOFREADING_SYSTEM_PROMPT)
  assert.equal(h.streams[2].system, VOCABULARY_SYSTEM_PROMPT)
  assert.match(h.streams[1].messages[0].content[0].text, /量子纠缠是核心资源。/)
  assert.match(h.streams[1].messages[0].content[0].text, /Quantum entanglement is a key resource\./)
  const persisted = JSON.parse(await readFile(h.historyFile, 'utf8'))
  assert.equal(persisted.entries[0].proofreading.status, 'passed')
})

test('AI proofreading revision becomes the final translation and vocabulary is extracted from it', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const original = 'Quantum entanglement is a core resource for quantum info science.'
  const revised = 'Quantum entanglement is a key resource for quantum information science.'
  const issue = { original: '核心资源', draft: 'core resource', suggestion: 'key resource', reason: '搭配更自然' }
  h.enqueue(original)
  h.enqueue(proofJson({ verdict: 'revise', revisedTranslation: revised, summary: '修正一处搭配并补全术语。', issues: [issue] }))
  h.enqueue(vocabJson([{ term: 'entanglement', phonetic: '/ɪnˈtæŋɡəlmənt/', meaning: '纠缠' }], []))
  const result = await h.translate('量子纠缠是量子信息科学的核心资源。', { proofreading: true })
  assert.equal(result.status, 200)
  assert.equal(result.entry.translation, revised)
  assert.equal(result.entry.proofreading.status, 'revised')
  assert.equal(result.entry.proofreading.originalTranslation, original)
  assert.equal(result.entry.proofreading.revisedTranslation, revised)
  assert.deepEqual(result.entry.proofreading.issues, [issue])
  assert.equal(result.events.find(event => event.type === 'translation_done').translation, original)
  const done = result.events.find(event => event.type === 'proofreading_done').proofreading
  assert.equal(done.revisedTranslation, revised)
  assert.match(h.streams[2].messages[0].content[0].text, /Quantum entanglement is a key resource for quantum information science\./)
  assert.equal(h.streams[2].messages[0].content[0].text.includes('quantum info science'), false)
  assert.equal(result.entry.records[0].status, 'updated')
  assert.equal(result.entry.vocabStatus, 'saved')
  const persisted = JSON.parse(await readFile(h.historyFile, 'utf8'))
  assert.equal(persisted.entries[0].translation, revised)
  assert.equal(persisted.entries[0].proofreading.status, 'revised')
})

test('a failed AI proofreading pass is reported but keeps the translation and completes vocabulary', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const draft = 'Quantum entanglement is a key resource.'
  h.enqueue(draft)
  h.enqueue('not json')
  h.enqueue('still not json')
  h.enqueue(vocabJson([{ term: 'entanglement', phonetic: '/ɪnˈtæŋɡəlmənt/', meaning: '纠缠' }], []))
  const result = await h.translate('量子纠缠是核心资源。', { proofreading: true })
  assert.equal(result.status, 200)
  assert.equal(result.entry.translation, draft)
  assert.equal(result.entry.proofreading.status, 'failed')
  assert.equal(result.entry.proofreading.error.code, 'MODEL_BAD_OUTPUT')
  assert.equal(result.entry.vocabStatus, 'saved')
  assert.equal(result.entry.records.length, 1)
  assert.equal(result.entry.proofreading.revisedTranslation, undefined)
  assert.equal(h.calls.length, 4)
  assert.deepEqual(h.calls.map(item => item.config.model), ['fixture-model', 'fixture-model', 'fixture-model', 'fixture-model'])
  assert.equal(h.streams[1].system, PROOFREADING_SYSTEM_PROMPT)
  assert.equal(h.streams[2].system, PROOFREADING_SYSTEM_PROMPT)
  assert.equal(h.streams[3].system, VOCABULARY_SYSTEM_PROMPT)
  const done = result.events.find(event => event.type === 'proofreading_done').proofreading
  assert.equal(done.status, 'failed')
  assert.equal(result.entry.vocabStatus, 'saved')
})

test('streaming translates both directions in order, then commits Excel and history', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  const before = summarizeWorkbook(loadWorkbook(original))
  const initialState = await h.state()
  assert.equal(initialState.status, 200)
  assert.equal(initialState.json.ok, true)
  assert.equal(initialState.json.workbook.name, 'copy.xlsx')
  assert.equal(initialState.json.workbook.stats.vocabulary.count, before.vocabulary.count)
  assert.equal(initialState.json.workbook.stats.phrases.count, before.phrases.count)
  assert.deepEqual(initialState.json.history, [])
  assert.deepEqual(initialState.json.limits, { maxTextChars: 6000 })

  h.enqueuePair(
    'Quantum workbookfixtureword supports workbook fixture phrase.',
    vocabJson(
      [{ term: 'quantum', phonetic: '/ˈkwɑntəm/', meaning: '量子' }, { term: 'workbookfixtureword', phonetic: '/ˈwɜrkˌbʊkfɪkstʃərwɜrd/', meaning: '工作簿测试词' }, { term: 'invented', phonetic: '/ɪnˈvɛntəd/', meaning: '编造的' }],
      [{ term: 'workbook fixture phrase', phonetic: '/ˈwɜrkˌbʊk ˈfɪkstʃər freɪz/', meaning: '工作簿测试短语' }],
    ),
  )
  const zh = await h.translate('量子纠缠是一种关键资源。')
  assert.equal(zh.status, 200)
  assert.equal(zh.stream, true)
  assert.equal(zh.headers['content-type'], 'application/x-ndjson; charset=utf-8')
  assert.equal(zh.headers['cache-control'], 'no-store, no-transform')
  assert.equal(zh.entry.sourceLang, 'zh')
  assert.equal(zh.entry.targetLang, 'en')
  assert.equal(zh.entry.translation, 'Quantum workbookfixtureword supports workbook fixture phrase.')
  assert.equal(zh.entry.vocabStatus, 'saved')
  assert.equal(zh.entry.records.length, 3)
  assert.equal(zh.entry.records.some(record => record.term === 'invented'), false)
  assert.equal(zh.entry.records.find(record => record.term === 'quantum').phonetic, '/ˈkwɑntəm/')
  assert.equal(zh.entry.records.find(record => record.term === 'workbookfixtureword').phonetic, '/ˈwɜrkˌbʊkfɪkstʃərwɜrd/')
  assert.equal(zh.entry.missingPhonetics, 2)
  assert.deepEqual(zh.events.map(event => event.type), [
    'start', 'translation_delta', 'translation_delta', 'translation_done', 'phase', 'completed',
  ])
  assert.equal(zh.events.find(event => event.type === 'phase').phase, 'saving')
  assert.equal(h.calls.length, 2)
  assert.equal(h.streams.length, 2)
  assert.equal(h.calls[0].config.provider, 'fixture-provider')
  assert.equal(h.calls[0].config.model, 'fixture-model')
  assert.equal(h.calls[0].config.reasoningEffort, 'off')
  assert.equal(h.calls[1].config.reasoningEffort, 'off')
  assert.equal(h.streams[0].system, TRANSLATION_SYSTEM_PROMPT)
  assert.equal(h.streams[1].system, VOCABULARY_SYSTEM_PROMPT)
  assert.equal(h.streams[0].messages[0].role, 'user')
  assert.match(h.streams[0].messages[0].content[0].text, /量子纠缠是一种关键资源。/)
  assert.match(h.streams[1].messages[0].content[0].text, /Quantum workbookfixtureword supports workbook fixture phrase\./)
  assert.match(h.streams[1].messages[0].content[0].text, /translation 英文译文/)
  assert.doesNotMatch(h.streams[0].system, /只返回一个 JSON 对象/)

  const afterZh = summarizeWorkbook(loadWorkbook(await readFile(h.workbook)))
  assert.equal(afterZh.vocabulary.count, before.vocabulary.count + 1)
  assert.equal(afterZh.phrases.count, before.phrases.count + 1)
  assert.ok(afterZh.phrases.lastRow > before.phrases.lastRow)

  h.enqueuePair(
    '打开那扇门。',
    vocabJson([{ term: 'open', phonetic: '/ˈoʊpən/', meaning: '打开' }, { term: 'door', phonetic: '/dɔr/', meaning: '门' }], [{ term: 'open the door', phonetic: '/ˈoʊpən ðə dɔr/', meaning: '打开门' }]),
  )
  const en = await h.translate('Open the door.')
  assert.equal(en.status, 200)
  assert.equal(en.entry.sourceLang, 'en')
  assert.equal(en.entry.targetLang, 'zh')
  assert.equal(en.entry.translation, '打开那扇门。')
  assert.equal(en.entry.vocabStatus, 'saved')
  assert.equal(en.entry.records.length, 3)
  assert.equal(en.entry.records.find(record => record.term === 'open the door').sheet, 'phrases')
  assert.equal(en.entry.records.find(record => record.term === 'open the door').phonetic, '/ˈoʊpən ðə dɔr/')
  assert.match(h.streams[3].messages[0].content[0].text, /input 英文原文/)
  const history = JSON.parse(await readFile(h.historyFile, 'utf8'))
  assert.equal(history.version, 1)
  assert.equal(history.entries.length, 2)
  assert.equal(history.entries[1].input, 'Open the door.')
  const state = await h.state()
  assert.equal(state.json.history.length, 2)
  assert.equal(state.json.history[0].input, 'Open the door.')
  assert.equal(state.json.history[1].input, '量子纠缠是一种关键资源。')
  assert.equal(state.json.workbook.stats.vocabulary.count, en.entry.stats.vocabulary.count)
})

test('the first translation delta is flushed while the model is still generating and before vocabulary work starts', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  let releaseFirst
  const gate = new Promise(resolve => { releaseFirst = resolve })
  let sawFirstDelta
  const firstDelta = new Promise(resolve => { sawFirstDelta = resolve })
  h.enqueue(async function* () {
    yield { type: 'text-delta', index: 0, text: 'Quantum ' }
    await gate
    yield { type: 'text-delta', index: 0, text: 'result.' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  })
  h.enqueue(vocabJson([{ term: 'quantum', phonetic: '/ˈkwɑntəm/', meaning: '量子' }], []))
  const request = makeRequest('POST', '/translate', { text: '量子结果。' })
  let notified = false
  const response = makeResponse((chunk) => {
    if (notified) return
    for (const event of parseEvents(chunk)) {
      if (event.type === 'translation_delta') { notified = true; sawFirstDelta() }
    }
  })
  const pending = h.handler(request, response)
  await firstDelta
  assert.equal(response.writableEnded, false, 'the stream stays open while the translation is still generating')
  assert.equal(h.calls.length, 1, 'vocabulary model call has not started yet')
  assert.equal(h.streams.length, 1)
  const partialEvents = parseEvents(response.text())
  assert.equal(partialEvents[0].type, 'start')
  assert.deepEqual(partialEvents.at(-1), { type: 'translation_delta', text: 'Quantum ' })
  assert.equal(partialEvents.some(event => event.type === 'translation_done' || event.type === 'completed'), false)
  releaseFirst()
  await pending
  await response.done
  const events = parseEvents(response.text())
  assert.deepEqual(events.map(event => event.type), [
    'start', 'translation_delta', 'translation_delta', 'translation_done', 'phase', 'completed',
  ])
  assert.equal(events.find(event => event.type === 'translation_done').translation, 'Quantum result.')
  assert.equal(events.at(-1).entry.translation, 'Quantum result.')
  assert.equal(h.calls.length, 2, 'vocabulary extraction starts only after translation_done')
  assert.equal(h.streams[1].system, VOCABULARY_SYSTEM_PROMPT)
})

test('existing workbook entries increment instead of duplicating', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const baseline = summarizeWorkbook(loadWorkbook(await readFile(h.workbook)))
  const translation = 'Quantum entanglement stays robust.'
  const vocabulary = vocabJson(
    [{ term: 'quantum', phonetic: '/ˈkwɑntəm/', meaning: '量子' }, { term: 'entanglement', phonetic: '/ɪnˈtæŋɡəlmənt/', meaning: '纠缠' }],
    [{ term: 'quantum entanglement', phonetic: '/ˌkwɑntəm ɛnˈtæŋɡəlmənt/', meaning: '量子纠缠' }],
  )
  h.enqueuePair(translation, vocabulary)
  h.enqueuePair(translation, vocabulary)
  const first = await h.translate('量子资源很有用。')
  const second = await h.translate('量子资源很有用。')
  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  const vocabFirst = first.entry.records.find(record => record.term === 'quantum')
  const vocabSecond = second.entry.records.find(record => record.term === 'quantum')
  assert.equal(vocabSecond.status, 'updated')
  assert.equal(vocabSecond.before, vocabFirst.after)
  assert.equal(vocabSecond.after, vocabFirst.after + 1)
  const phraseFirst = first.entry.records.find(record => record.sheet === 'phrases')
  const phraseSecond = second.entry.records.find(record => record.sheet === 'phrases')
  assert.equal(phraseSecond.status, 'updated')
  assert.equal(phraseSecond.after, phraseFirst.after + 1)
  const after = summarizeWorkbook(loadWorkbook(await readFile(h.workbook)))
  assert.equal(after.vocabulary.count, baseline.vocabulary.count)
  assert.equal(after.phrases.count, baseline.phrases.count)
})

test('input validation and HTTP method errors are explicit and do not call the model', async t => {
  const h = await harness(t, { maxTextChars: 50 })
  t.after(() => h.close())
  const empty = await h.translate('   \n ')
  assert.equal(empty.status, 400)
  assert.equal(empty.stream, false)
  assert.equal(empty.error.code, 'EMPTY_INPUT')
  const unsupported = await h.translate('12345 !!!')
  assert.equal(unsupported.status, 400)
  assert.equal(unsupported.error.code, 'UNSUPPORTED_LANGUAGE')
  const tooLong = await h.translate('中'.repeat(51))
  assert.equal(tooLong.status, 400)
  assert.equal(tooLong.error.code, 'INPUT_TOO_LONG')
  assert.equal(h.calls.length, 0)
  const method = await call(h.handler, 'POST', '/state', {})
  assert.equal(method.status, 405)
  assert.equal(method.headers.allow, 'GET')
  assert.equal(method.json.error.code, 'METHOD_NOT_ALLOWED')
  const notFound = await call(h.handler, 'GET', '/missing')
  assert.equal(notFound.status, 404)
  assert.equal(notFound.json.error.code, 'NOT_FOUND')
  const wrongType = await call(h.handler, 'POST', '/translate', '{}', 'text/plain')
  assert.equal(wrongType.status, 415)
  assert.equal(wrongType.json.error.code, 'INVALID_REQUEST')
  const malformed = await call(h.handler, 'POST', '/translate', '{bad json')
  assert.equal(malformed.status, 400)
  assert.equal(malformed.json.error.code, 'INVALID_REQUEST')
  const badRetry = await call(h.handler, 'POST', '/retry-vocabulary', {})
  assert.equal(badRetry.status, 400)
  assert.equal(badRetry.json.error.code, 'INVALID_REQUEST')
})

test('a malformed first vocabulary answer is retried once after the translation is already delivered', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  h.enqueue('Hello, world.')
  h.enqueue('This is not JSON at all.')
  h.enqueue(vocabJson([{ term: 'world', phonetic: '/wɜrld/', meaning: '世界' }], []))
  const result = await h.translate('你好，世界。')
  assert.equal(result.status, 200)
  assert.equal(result.entry.translation, 'Hello, world.')
  assert.equal(result.entry.vocabStatus, 'saved')
  assert.equal(result.entry.records.length, 1)
  assert.equal(result.entry.records[0].term, 'world')
  assert.equal(h.calls.length, 3)
  assert.deepEqual(result.events.filter(event => event.type === 'translation_delta').map(event => event.text), ['Hello,', ' world.'])
  assert.equal(result.events.findIndex(event => event.type === 'translation_done') < result.events.findIndex(event => event.type === 'completed'), true)
})

test('translation failure before any completed translation emits an error event and never touches Excel or history', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  h.enqueue([{ type: 'finish', reason: { kind: 'error', failure: { message: 'fixture failure' } } }])
  const result = await h.translate('Hello there.')
  assert.equal(result.status, 200)
  assert.equal(result.stream, true)
  assert.equal(result.entry, undefined)
  assert.equal(result.error.code, 'MODEL_FAILED')
  assert.deepEqual(result.events.map(event => event.type), ['start', 'error'])
  assert.equal(h.calls.length, 1)
  assert.deepEqual(await readFile(h.workbook), original)
  const state = await h.state()
  assert.deepEqual(state.json.history, [])
})

test('a truncated translation is reported specifically and not retried', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  h.enqueue([
    { type: 'text-delta', index: 0, text: 'This response was cut' },
    { type: 'finish', reason: { kind: 'max-tokens' } },
  ])
  const result = await h.translate('请翻译这段很长的文字。')
  assert.equal(result.status, 200)
  assert.equal(result.error.code, 'MODEL_TRUNCATED')
  assert.equal(result.entry, undefined)
  assert.equal(h.calls.length, 1)
  assert.deepEqual(await readFile(h.workbook), original)
  assert.deepEqual(result.events.filter(event => event.type === 'translation_delta').map(event => event.text), ['This response was cut'])
})

test('vocabulary failure after translation was shown keeps the translation as a retryable partial record', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  h.enqueue('Quantum entanglement stays robust.')
  h.enqueue('bad')
  h.enqueue('still bad')
  const partial = await h.translate('量子纠缠仍然稳健。')
  assert.equal(partial.status, 200)
  assert.equal(partial.entry.translation, 'Quantum entanglement stays robust.')
  assert.equal(partial.entry.vocabStatus, 'failed')
  assert.equal(partial.entry.vocabError.code, 'MODEL_BAD_OUTPUT')
  assert.deepEqual(partial.entry.records, [])
  assert.equal(partial.events.find(event => event.type === 'translation_done').translation, 'Quantum entanglement stays robust.')
  assert.equal(partial.events.at(-1).type, 'completed')
  assert.equal(partial.events.some(event => event.type === 'phase'), false)
  assert.equal(h.calls.length, 3)
  assert.deepEqual(await readFile(h.workbook), original)
  const state = await h.state()
  assert.equal(state.json.history.length, 1)
  assert.equal(state.json.history[0].id, partial.entry.id)
  assert.equal(state.json.history[0].vocabStatus, 'failed')
})

test('a truncated vocabulary response is kept partial and no workbook write happens', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  h.enqueue('Hello, world.')
  h.enqueue([
    { type: 'text-delta', index: 0, text: '{"vocabulary":[{"term":"world"' },
    { type: 'finish', reason: { kind: 'max-tokens' } },
  ])
  const partial = await h.translate('你好，世界。')
  assert.equal(partial.entry.translation, 'Hello, world.')
  assert.equal(partial.entry.vocabStatus, 'failed')
  assert.equal(partial.entry.vocabError.code, 'MODEL_TRUNCATED')
  assert.equal(h.calls.length, 2)
  assert.deepEqual(await readFile(h.workbook), original)
})

test('retry-vocabulary reuses the shown translation, writes once, and is idempotent', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  h.enqueue('Quantum entanglement stays robust.')
  h.enqueue('bad')
  h.enqueue('still bad')
  const partial = await h.translate('量子纠缠仍然稳健。')
  assert.equal(partial.entry.vocabStatus, 'failed')
  const id = partial.entry.id
  const goodVocabulary = vocabJson(
    [{ term: 'quantum', phonetic: '/ˈkwɑntəm/', meaning: '量子' }, { term: 'entanglement', phonetic: '/ɪnˈtæŋɡəlmənt/', meaning: '纠缠' }],
    [{ term: 'quantum entanglement', phonetic: '/ˌkwɑntəm ɛnˈtæŋɡəlmənt/', meaning: '量子纠缠' }],
  )
  await h.state()
  h.enqueue(goodVocabulary)
  const retried = await h.retry(id, { model: { provider: 'other-provider', model: 'other-model' } })
  assert.equal(retried.status, 200)
  assert.equal(retried.json.entry.id, id)
  assert.equal(retried.json.entry.createdAt, partial.entry.createdAt)
  assert.equal(retried.json.entry.vocabStatus, 'saved')
  assert.equal(retried.json.entry.vocabError, undefined)
  assert.equal(retried.json.entry.records.length, 3)
  assert.equal(h.calls.length, 4)
  assert.equal(h.calls[3].config.provider, 'other-provider')
  assert.equal(h.calls[3].config.model, 'other-model')
  const afterFirstRetry = summarizeWorkbook(loadWorkbook(await readFile(h.workbook)))
  const beforeSecondRetry = await readFile(h.workbook)
  const again = await h.retry(id)
  assert.equal(again.status, 200)
  assert.equal(again.json.entry.vocabStatus, 'saved')
  assert.equal(h.calls.length, 4, 'an already-saved record is not extracted or counted again')
  assert.deepEqual(await readFile(h.workbook), beforeSecondRetry)
  assert.equal(summarizeWorkbook(loadWorkbook(beforeSecondRetry)).vocabulary.count, afterFirstRetry.vocabulary.count)
  const history = JSON.parse(await readFile(h.historyFile, 'utf8'))
  assert.equal(history.entries.length, 1)
  assert.equal(history.entries[0].vocabStatus, 'saved')
  assert.equal(history.entries[0].records.length, 3)
})

test('an Excel failure after the translation was shown also yields a retryable partial record', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  h.enqueue('Quantum result.')
  h.enqueue(async () => {
    await unlink(h.workbook)
    return vocabJson([{ term: 'quantum', phonetic: '/ˈkwɑntəm/', meaning: '量子' }], [])
  })
  const partial = await h.translate('量子结果。')
  assert.equal(partial.entry.translation, 'Quantum result.')
  assert.equal(partial.entry.vocabStatus, 'failed')
  assert.equal(partial.entry.vocabError.code, 'WORKBOOK_MISSING')
  assert.equal(partial.entry.records.length, 0)
  await assert.rejects(readFile(h.workbook), error => error.code === 'ENOENT')
  const state = await h.state()
  assert.equal(state.status, 503)
  assert.equal(state.json.error.code, 'WORKBOOK_MISSING')
})

test('a closed HTTP connection aborts the model call before it can touch Excel or history', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  let started
  const streamStarted = new Promise(resolve => { started = resolve })
  let sawAbort = false
  h.enqueue(async ({ signal }) => {
    started()
    await new Promise(resolve => {
      if (signal.aborted) { sawAbort = true; resolve(); return }
      signal.addEventListener('abort', () => { sawAbort = true; resolve() }, { once: true })
    })
    return []
  })
  const request = makeRequest('POST', '/translate', { text: '你好，世界。' })
  const response = makeResponse()
  const pending = h.handler(request, response)
  await streamStarted
  response.emitClientClose()
  await pending
  assert.equal(sawAbort, true)
  assert.equal(response.writableEnded, false, 'no response is written to a disconnected client')
  assert.deepEqual(await readFile(h.workbook), original)
  await assert.rejects(readFile(h.historyFile, 'utf8'), error => error.code === 'ENOENT')
  assert.equal(h.calls.length, 1)
})

test('unloading aborts an active model call and rejects queued work before commit', async t => {
  const h = await harness(t)
  const original = await readFile(h.workbook)
  let started
  const streamStarted = new Promise(resolve => { started = resolve })
  const waitForAbort = async ({ signal }) => {
    started()
    await new Promise(resolve => {
      if (signal.aborted) { resolve(); return }
      signal.addEventListener('abort', resolve, { once: true })
    })
    return []
  }
  h.enqueue(waitForAbort, waitForAbort)
  const first = h.translate('你好，第一句。')
  await streamStarted
  const second = h.translate('你好，第二句。')
  const third = h.translate('你好，第三句。')
  for (let i = 0; i < 200 && h.calls.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal((await h.state()).status, 200)
  assert.equal((await h.saveLocation({ directory: h.directory, fileName: 'new.xlsx' })).status, 409)
  assert.equal(h.calls.length, 2, 'the third request is still waiting in the queue')
  h.close()
  const [firstResult, secondResult, thirdResult] = await Promise.all([first, second, third])
  assert.equal(firstResult.status, 200)
  assert.equal(firstResult.error.code, 'PLUGIN_DISPOSED')
  assert.equal(secondResult.status, 200)
  assert.equal(thirdResult.status, 503)
  assert.equal(thirdResult.error.code, 'PLUGIN_DISPOSED')
  assert.equal(secondResult.error.code, 'PLUGIN_DISPOSED')
  assert.equal(h.calls.length, 2, 'queued work never starts the model after unload')
  assert.deepEqual(await readFile(h.workbook), original)
  await assert.rejects(readFile(h.historyFile, 'utf8'), error => error.code === 'ENOENT')
})

test('a corrupt history file is preserved while committed translations still succeed', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  await mkdir(path.dirname(h.historyFile), { recursive: true })
  const corrupt = '{this is not valid history'
  await writeFile(h.historyFile, corrupt, 'utf8')
  h.enqueuePair('Hello, world.', vocabJson([{ term: 'world', phonetic: '/wɜrld/', meaning: '世界' }], []))
  const result = await h.translate('你好，世界。')
  assert.equal(result.status, 200)
  assert.equal(result.entry.translation, 'Hello, world.')
  assert.equal(result.entry.vocabStatus, 'saved')
  assert.equal(await readFile(h.historyFile, 'utf8'), corrupt, 'the damaged file must not be overwritten')
  const state = await h.state()
  assert.equal(state.status, 200)
  assert.deepEqual(state.json.history, [])
})

test('atomicWriteFile checks the expected hash and leaves the original and folder clean on conflict', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'translate-excel-atomic-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const target = path.join(directory, 'book.xlsx')
  await writeFile(target, 'original')
  await assert.rejects(atomicWriteFile(target, Buffer.from('updated'), { expectedHash: sha256Hex(Buffer.from('different')) }),
    error => error.code === 'WORKBOOK_CHANGED' && error.status === 409)
  assert.equal(await readFile(target, 'utf8'), 'original')
  assert.deepEqual(await readdir(directory), ['book.xlsx'])
  await atomicWriteFile(target, Buffer.from('updated'), { expectedHash: sha256Hex(Buffer.from('original')) })
  assert.equal(await readFile(target, 'utf8'), 'updated')
  assert.deepEqual(await readdir(directory), ['book.xlsx'])
})

test('a missing workbook yields a clear state error', async t => {
  const h = await harness(t, { workbookPath: path.join(os.tmpdir(), 'translate-excel-does-not-exist-' + process.pid + '.xlsx') })
  t.after(() => h.close())
  const state = await h.state()
  assert.equal(state.status, 503)
  assert.equal(state.json.ok, false)
  assert.equal(state.json.error.code, 'WORKBOOK_MISSING')
})

test('backfill-phonetics fills only blank IPA cells in streamed batches and leaves counts and history untouched', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const initial = await h.state()
  assert.equal(initial.json.workbook.stats.vocabulary.count, 10)
  assert.equal(initial.json.workbook.stats.phrases.count, 6)
  assert.equal(initial.json.workbook.missingPhonetics, 2)
  assert.deepEqual(initial.json.history, [])
  h.enqueue(JSON.stringify({ phonetics: [
    { id: '0', phonetic: '[ˌpi di ˈɛfs]' },
    { id: '1', phonetic: '/nu ˈmɛθəd/' },
  ] }))
  const result = await h.backfill()
  assert.equal(result.status, 200)
  assert.equal(result.stream, true)
  assert.deepEqual(result.events.map(event => event.type), ['start', 'progress', 'completed'])
  assert.equal(result.completed.ok, true)
  assert.equal(result.completed.total, 2)
  assert.equal(result.completed.updated, 2)
  assert.equal(result.completed.remaining, 0)
  assert.equal(result.completed.stats.vocabulary.count, 10)
  assert.equal(result.completed.stats.phrases.count, 6)
  assert.equal(h.calls.length, 1)
  assert.equal(h.streams[0].system, PHONETICS_SYSTEM_PROMPT)
  assert.match(h.streams[0].messages[0].content[0].text, /0\tPDFs/)
  assert.match(h.streams[0].messages[0].content[0].text, /1\tnew method/)
  const updated = loadWorkbook(await readFile(h.workbook))
  assert.equal(updated.sheets.get('vocabulary').lookup.get('pdfs').phonetic, '/ˌpi di ˈɛfs/')
  assert.equal(updated.sheets.get('phrases').lookup.get('new method').phonetic, '/nu ˈmɛθəd/')
  assert.equal(updated.sheets.get('vocabulary').lookup.get('quantum').phonetic, '/ˈkwɑntəm/')
  assert.deepEqual(missingPhoneticEntries(updated), [])
  assert.deepEqual(summarizeWorkbook(updated), initial.json.workbook.stats)
  const afterward = await h.state()
  assert.equal(afterward.json.workbook.missingPhonetics, 0)
  assert.deepEqual(afterward.json.history, [])
  const again = await h.backfill()
  assert.deepEqual(again.events.map(event => event.type), ['start', 'completed'])
  assert.equal(again.completed.total, 0)
  assert.equal(again.completed.updated, 0)
  assert.equal(h.calls.length, 1, 'nothing to do does not call the model again')
})

test('history is capped to the configured limit', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  for (let i = 0; i < 6; i += 1) {
    h.enqueuePair('Hello world.')
    const result = await h.translate(`你好世界${i}。`)
    assert.equal(result.entry.vocabStatus, 'saved')
  }
  const history = JSON.parse(await readFile(h.historyFile, 'utf8'))
  assert.equal(history.entries.length, 5)
  const state = await h.state()
  assert.equal(state.json.history.length, 5)
  assert.equal(state.json.history[0].input, '你好世界5。')
})

test('parallel model results merge against the latest workbook', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const vocab = vocabJson([{ term: 'quantum', phonetic: '/ˈkwɑntəm/', meaning: '量子' }], [])
  let release
  const gate = new Promise(resolve => { release = resolve })
  const model = async () => {
    if (h.calls.length === 2) release()
    await gate
    return 'Quantum systems.'
  }
  h.enqueue(model, model, vocab, vocab)
  const results = await Promise.all([h.translate('量子系统。'), h.translate('量子体系。')])
  for (const res of results) assert.ok(res.entry?.records.length, JSON.stringify(res.entry || res.error))
  const records = results.map(result => result.entry.records[0]).sort((a,b) => a.after - b.after)
  assert.equal(records[0].after, records[1].before)
  assert.equal(JSON.parse(await readFile(h.historyFile, 'utf8')).entries.length, 2)
})

test('slow vocabulary retry releases workbook queue and preserves intervening history', {timeout:5000},async t=>{
 const h=await harness(t)
 t.after(()=>h.close())
 h.enqueue('Quantum entanglement stays robust.')
 h.enqueue('bad');h.enqueue('bad')
 const {entry}=await h.translate('量子纠缠仍然稳健。')
 assert.equal(entry.vocabStatus,'failed')
 let ready,release
 const waiting=new Promise(resolve=>{ready=resolve})
 const gate=new Promise(resolve=>{release=resolve})
 h.enqueue(async()=>{ready();await gate;return vocabJson([{term:'quantum',meaning:'量子',phonetic:'/kw/'}])})
 const retry=h.retry(entry.id)
 await waiting
 h.enqueue('Science is useful.')
 h.enqueue(vocabJson([{term:'science',meaning:'科学',phonetic:'/s/'}]))
 const second=await h.translate('科学很有用。')
 release()
 assert.equal((await retry).json.entry.vocabStatus,'saved')
 const history=(await h.state()).json.history
 assert.ok(history.some(x=>x.id===second.entry.id))
 assert.ok(history.some(x=>x.id===entry.id&&x.vocabStatus==='saved'))
})

test('recover committed workbook after history failure once, block divergent workbook',async t=>{
 const {workbookJournal}=await import('../lib/journal.js')
 const {sha256Hex}=await import('../lib/workbook-io.js')
 const h=await harness(t)
 t.after(()=>h.close())
 const opt={historyFile:h.historyFile,workbookPath:h.workbook,historyLimit:5}
 let rows=[]
 const load=()=>rows.slice()
 const first=workbookJournal(opt,load,()=>{throw Error('full')})
 const hash=sha256Hex(await readFile(h.workbook))
 const saved=await first.commit(hash,Buffer.from('next'),{id:'a'})
 assert.equal(saved.historyPending,true)
 const second=workbookJournal(opt,load,x=>{rows=x})
 await writeFile(h.workbook,'changed')
 await assert.rejects(second.recover(),{code:'RECOVERY_REQUIRED'})
 await writeFile(h.workbook,'next')
 await second.recover();await second.recover()
 assert.deepEqual(rows,[{id:'a'}])
})
