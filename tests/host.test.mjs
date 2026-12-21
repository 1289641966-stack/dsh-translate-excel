import assert from 'node:assert/strict'
import test from 'node:test'
import { Readable } from 'node:stream'
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply, atomicWriteFile, sha256Hex } from '../index.js'
import { SYSTEM_PROMPT } from '../lib/translation.js'
import { loadWorkbook, summarizeWorkbook } from '../lib/workbook.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const projectWorkbook = path.resolve(here, 'fixtures', '英语词汇表.xlsx')
const API = '/api/translate-excel'

function makeResponse() {
  let finish
  const done = new Promise(resolve => { finish = resolve })
  const listeners = new Map()
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    writableEnded: false,
    destroyed: false,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value },
    end(body) { this.body = body === undefined ? '' : String(body); this.writableEnded = true; finish() },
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
    json() { return JSON.parse(this.body) },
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

async function call(handler, method, pathname, body, contentType = 'application/json') {
  const request = makeRequest(method, pathname, body, contentType)
  const response = makeResponse()
  await handler(request, response)
  await response.done
  return { status: response.statusCode, headers: response.headers, json: response.json() }
}

function modelChunks(text) {
  const middle = Math.max(1, Math.floor(text.length / 2))
  return [
    { type: 'text-delta', index: 0, text: text.slice(0, middle) },
    { type: 'text-delta', index: 0, text: text.slice(middle) },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

async function harness(t, { maxTextChars = 6000, workbookPath } = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'translate-excel-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const workbook = workbookPath || path.join(directory, 'copy.xlsx')
  if (!workbookPath) await copyFile(projectWorkbook, workbook)
  const historyFile = path.join(directory, 'state', 'history.json')
  const routes = []
  const cleanup = []
  const queue = []
  const calls = []
  const streams = []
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
      async prepareCall(config, signal) {
        calls.push({ config, signal })
        const item = queue.shift()
        if (item instanceof Error) throw item
        return {
          config: { ...config, reasoningEffort: 'off' },
          async *stream(options) {
            streams.push(options)
            const chunks = typeof item === 'function'
              ? (await item({ options, signal })) || []
              : Array.isArray(item) ? item : modelChunks(item ?? '')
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
  }
  apply(ctx, { workbook, historyFile, maxTextChars, timeoutMs: 5000, historyLimit: 5, maxOutputTokens: 2048 })
  assert.equal(routes.length, 1)
  assert.equal(routes[0].kind, 'prefix')
  assert.equal(routes[0].path, API)
  assert.equal(routes[0].auth, 'required')
  const handler = routes[0].handler
  let closed = false
  return {
    directory, workbook, historyFile, routes, cleanup, queue, calls, streams, ctx, handler,
    state: () => call(handler, 'GET', '/state'),
    translate: text => call(handler, 'POST', '/translate', { text }),
    enqueue: (...items) => { queue.push(...items) },
    close: () => {
      if (closed) return
      closed = true
      cleanup.reverse().forEach(dispose => dispose())
    },
  }
}

const json = (translation, vocabulary = [], phrases = []) => JSON.stringify({ translation, vocabulary, phrases })

test('live host workflow translates both directions, commits Excel, and returns history', async t => {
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

  h.enqueue(json(
    'Quantum workbookfixtureword supports workbook fixture phrase.',
    [{ term: 'quantum', meaning: '量子' }, { term: 'workbookfixtureword', meaning: '工作簿测试词' }, { term: 'invented', meaning: '编造的' }],
    [{ term: 'workbook fixture phrase', meaning: '工作簿测试短语' }],
  ))
  const zh = await h.translate('量子纠缠是一种关键资源。')
  assert.equal(zh.status, 200)
  assert.equal(zh.json.entry.sourceLang, 'zh')
  assert.equal(zh.json.entry.targetLang, 'en')
  assert.equal(zh.json.entry.translation, 'Quantum workbookfixtureword supports workbook fixture phrase.')
  assert.equal(zh.json.entry.records.length, 3)
  assert.equal(zh.json.entry.records.some(record => record.term === 'invented'), false)
  assert.equal(h.calls[0].config.provider, 'fixture-provider')
  assert.equal(h.calls[0].config.model, 'fixture-model')
  assert.equal(h.streams[0].system, SYSTEM_PROMPT)
  assert.equal(h.streams[0].messages[0].role, 'user')
  assert.match(h.streams[0].messages[0].content[0].text, /量子纠缠是一种关键资源。/)
  const afterZh = summarizeWorkbook(loadWorkbook(await readFile(h.workbook)))
  assert.equal(afterZh.vocabulary.count, before.vocabulary.count + 1)
  assert.equal(afterZh.phrases.count, before.phrases.count + 1)
  assert.ok(afterZh.phrases.lastRow > before.phrases.lastRow)

  h.enqueue(json(
    '打开那扇门。',
    [{ term: 'open', meaning: '打开' }, { term: 'door', meaning: '门' }],
    [{ term: 'open the door', meaning: '打开门' }],
  ))
  const en = await h.translate('Open the door.')
  assert.equal(en.status, 200)
  assert.equal(en.json.entry.sourceLang, 'en')
  assert.equal(en.json.entry.targetLang, 'zh')
  assert.equal(en.json.entry.translation, '打开那扇门。')
  assert.equal(en.json.entry.records.length, 3)
  assert.equal(en.json.entry.records.find(record => record.term === 'open the door').sheet, 'phrases')
  const history = JSON.parse(await readFile(h.historyFile, 'utf8'))
  assert.equal(history.version, 1)
  assert.equal(history.entries.length, 2)
  assert.equal(history.entries[1].input, 'Open the door.')
  const state = await h.state()
  assert.equal(state.json.history.length, 2)
  assert.equal(state.json.history[0].input, 'Open the door.')
  assert.equal(state.json.history[1].input, '量子纠缠是一种关键资源。')
  assert.equal(state.json.workbook.stats.vocabulary.count, en.json.entry.stats.vocabulary.count)
})

test('existing workbook entries increment instead of duplicating', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const baseline = summarizeWorkbook(loadWorkbook(await readFile(h.workbook)))
  const output = json('Quantum entanglement stays robust.', [{ term: 'quantum', meaning: '量子' }, { term: 'entanglement', meaning: '纠缠' }], [{ term: 'quantum entanglement', meaning: '量子纠缠' }])
  h.enqueue(output, output)
  const first = await h.translate('量子资源很有用。')
  const second = await h.translate('量子资源很有用。')
  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  const vocabFirst = first.json.entry.records.find(record => record.term === 'quantum')
  const vocabSecond = second.json.entry.records.find(record => record.term === 'quantum')
  assert.equal(vocabSecond.status, 'updated')
  assert.equal(vocabSecond.before, vocabFirst.after)
  assert.equal(vocabSecond.after, vocabFirst.after + 1)
  const phraseFirst = first.json.entry.records.find(record => record.sheet === 'phrases')
  const phraseSecond = second.json.entry.records.find(record => record.sheet === 'phrases')
  assert.equal(phraseSecond.status, 'updated')
  assert.equal(phraseSecond.after, phraseFirst.after + 1)
  const after = summarizeWorkbook(loadWorkbook(await readFile(h.workbook)))
  assert.equal(after.vocabulary.count, baseline.vocabulary.count)
  assert.ok(after.phrases.count >= baseline.phrases.count && after.phrases.count <= baseline.phrases.count + 1)
})

test('input validation and HTTP method errors are explicit and do not call the model', async t => {
  const h = await harness(t, { maxTextChars: 50 })
  t.after(() => h.close())
  const empty = await h.translate('   \n ')
  assert.equal(empty.status, 400)
  assert.equal(empty.json.error.code, 'EMPTY_INPUT')
  const unsupported = await h.translate('12345 !!!')
  assert.equal(unsupported.status, 400)
  assert.equal(unsupported.json.error.code, 'UNSUPPORTED_LANGUAGE')
  const tooLong = await h.translate('中'.repeat(51))
  assert.equal(tooLong.status, 400)
  assert.equal(tooLong.json.error.code, 'INPUT_TOO_LONG')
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
})

test('a malformed first model answer is retried once, then succeeds', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  h.enqueue('This is not JSON at all.', json('Hello, world.', [{ term: 'world', meaning: '世界' }], []))
  const result = await h.translate('你好，世界。')
  assert.equal(result.status, 200)
  assert.equal(result.json.entry.translation, 'Hello, world.')
  assert.equal(result.json.entry.records.length, 1)
  assert.equal(h.calls.length, 2)
  assert.equal(result.json.entry.records[0].term, 'world')
})

test('model failure and repeatedly unusable output never modify the workbook', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  h.enqueue('bad', 'still not JSON')
  const bad = await h.translate('你好，世界。')
  assert.equal(bad.status, 502)
  assert.equal(bad.json.error.code, 'MODEL_BAD_OUTPUT')
  assert.deepEqual(await readFile(h.workbook), original)
  assert.equal(h.calls.length, 2)
  h.enqueue([{ type: 'finish', reason: { kind: 'error', failure: { message: 'fixture failure' } } }])
  const failed = await h.translate('Hello there.')
  assert.equal(failed.status, 502)
  assert.equal(failed.json.error.code, 'MODEL_FAILED')
  assert.deepEqual(await readFile(h.workbook), original)
  assert.equal(h.calls.length, 3)
  const state = await h.state()
  assert.deepEqual(state.json.history, [])
})

test('a truncated model response is reported specifically and not retried', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  const original = await readFile(h.workbook)
  h.enqueue([
    { type: 'text-delta', index: 0, text: '{"translation":"This response was cut' },
    { type: 'finish', reason: { kind: 'max-tokens' } },
  ])
  const result = await h.translate('请翻译这段很长的文字。')
  assert.equal(result.status, 502)
  assert.equal(result.json.error.code, 'MODEL_TRUNCATED')
  assert.match(result.json.error.message, /缩短原文/)
  assert.equal(h.calls.length, 1)
  assert.deepEqual(await readFile(h.workbook), original)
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
  h.enqueue(async ({ signal }) => {
    started()
    await new Promise(resolve => {
      if (signal.aborted) { resolve(); return }
      signal.addEventListener('abort', resolve, { once: true })
    })
    return []
  })
  const first = h.translate('你好，第一句。')
  await streamStarted
  const second = h.translate('你好，第二句。')
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(h.calls.length, 1, 'the second request is still waiting in the queue')
  h.close()
  const [firstResult, secondResult] = await Promise.all([first, second])
  assert.equal(firstResult.status, 503)
  assert.equal(firstResult.json.error.code, 'PLUGIN_DISPOSED')
  assert.equal(secondResult.status, 503)
  assert.equal(secondResult.json.error.code, 'PLUGIN_DISPOSED')
  assert.equal(h.calls.length, 1, 'queued work never starts the model after unload')
  assert.deepEqual(await readFile(h.workbook), original)
  await assert.rejects(readFile(h.historyFile, 'utf8'), error => error.code === 'ENOENT')
})

test('a corrupt history file is preserved while committed translations still succeed', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  await mkdir(path.dirname(h.historyFile), { recursive: true })
  const corrupt = '{this is not valid history'
  await writeFile(h.historyFile, corrupt, 'utf8')
  h.enqueue(json('Hello, world.', [{ term: 'world', meaning: '世界' }], []))
  const result = await h.translate('你好，世界。')
  assert.equal(result.status, 200)
  assert.equal(result.json.entry.translation, 'Hello, world.')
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

test('history is capped to the configured limit', async t => {
  const h = await harness(t)
  t.after(() => h.close())
  for (let i = 0; i < 6; i += 1) {
    h.enqueue(json('Hello world.', [], []))
    const result = await h.translate(`你好世界${i}。`)
    assert.equal(result.status, 200)
  }
  const history = JSON.parse(await readFile(h.historyFile, 'utf8'))
  assert.equal(history.entries.length, 5)
  const state = await h.state()
  assert.equal(state.json.history.length, 5)
  assert.equal(state.json.history[0].input, '你好世界5。')
})
