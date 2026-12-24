import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = name => readFile(path.join(root, name), 'utf8')

test('bundle manifest, metadata and icon satisfy the DSH plugin contract', async () => {
  const manifest = JSON.parse(await read('package.json'))
  assert.equal(manifest.name, '@local/dsh-translate-excel')
  assert.equal(manifest.private, true)
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.engines.dsh, '^0.3.0-rc.4')
  assert.equal(manifest.exports['.'], './index.js')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.exports['./icon'], './icon.svg')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  for (const dependency of ['@deepseek-ai/dsh-client-locale', '@deepseek-ai/dsh-client-ui-layout', '@deepseek-ai/dsh-client-ui-sidebar', '@deepseek-ai/dsh-client-ui-slots']) {
    assert.ok(manifest.dsh.client.inject.includes(dependency), dependency)
  }
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar-right'), 'right-sidebar tab registration dependency')
  const covered = file => manifest.files.some(pattern => pattern === file
    || (pattern === 'lib/*.js' && /^lib\/[^/]+\.js$/.test(file))
    || (pattern === 'locale/*.json' && /^locale\/[^/]+\.json$/.test(file)))
  for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'README.md', 'lib/workbook.js', 'lib/translation.js', 'lib/errors.js', 'assets/vocabulary-template.xlsx']) {
    assert.ok(covered(file), file)
    assert.ok((await stat(path.join(root, file))).isFile(), file)
  }
  for (const locale of ['en', 'zh']) {
    const metadata = JSON.parse(await read(`locale/${locale}.json`))
    assert.equal(typeof metadata.meta.title, 'string')
    assert.ok(metadata.meta.title.length > 3)
    assert.ok(metadata.meta.description.length > 80)
    assert.equal('detail' in metadata.meta, false, 'README fallback is intentional')
  }
  const icon = await read('icon.svg')
  const iconBytes = Buffer.byteLength(icon)
  assert.ok(iconBytes > 200 && iconBytes < 256 * 1024)
  assert.match(icon, /<svg[^>]*width="36"[^>]*height="36"[^>]*viewBox="0 0 36 36"/)
  assert.doesNotMatch(icon, /<script|<style|<image|<foreignObject|<text|onload=|onclick=/i)
  const patch = await read('cordis.patch.yml')
  assert.match(patch, /insert:/)
  assert.match(patch, /id: translate-excel/)
  assert.match(patch, /name: '@local\/dsh-translate-excel'/)
  assert.doesNotMatch(patch, /^\s*workbook:/m, 'a fresh install must not depend on the checkout layout')
})

test('client module registers the left entry, main page, and both UI locales', async () => {
  const source = await read('client.js')
  let registration
  vm.runInNewContext(source, { window: { __ModuleLoader__: { load(value) { registration = value } } } })
  assert.equal(registration.id, '@local/dsh-translate-excel')
  const ReactStub = { createElement() {}, useState() {}, useEffect() {}, useRef() {}, useCallback() {}, useMemo() {}, useReducer() {} }
  const plugin = registration.factory(id => { if (id === 'react') return ReactStub; throw new Error(`unexpected require ${id}`) })
  assert.deepEqual([...plugin.inject], ['slots', 'locale', 'sidebarRightTabs'])
  const registrations = []
  const cleanups = []
  const dictionaries = {}
  const rightbarTypes = []
  const ctx = {
    effect(factory) { const dispose = factory(); cleanups.push(dispose); return dispose },
    sidebarRightTabs: {
      register(definition) { rightbarTypes.push(definition); return () => {} },
    },
    locale: {
      register(namespace, locale, dictionary) { dictionaries[locale] = dictionary; return () => {} },
      bind() { return key => dictionaries.zh[key] ?? key },
      getLocale() { return { active: 'zh' } },
      subscribe() { return () => {} },
    },
    slots: {
      inject(key, callback) { return callback() },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
  }
  plugin.apply(ctx)
  assert.deepEqual(Object.keys(dictionaries).sort(), ['en', 'zh'])
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())
  for (const key of ['proofreadToggle', 'proofreadingPending', 'proofreadingShort', 'proofreadPassed', 'proofreadRevised', 'proofreadFailed', 'modelLabel', 'modelsEmpty',
    'chooseLocation', 'locationDialogTitle', 'locationSave', 'locationConflictNote', 'locationSavedNew', 'locationPickFailed',
    'proofreadError.MODEL_TIMEOUT', 'proofreadError.MODEL_FAILED', 'proofreadError.MODEL_BAD_OUTPUT', 'proofreadError.MODEL_TRUNCATED', 'proofreadError.UNKNOWN']) {
    assert.equal(typeof dictionaries.zh[key], 'string', 'zh ' + key)
    assert.equal(typeof dictionaries.en[key], 'string', 'en ' + key)
  }
  for (const match of source.matchAll(/\bt\('([^']+)'\)/g)) {
    assert.equal(typeof dictionaries.zh[match[1]], 'string', 'zh missing ' + match[1])
    assert.equal(typeof dictionaries.en[match[1]], 'string', 'en missing ' + match[1])
  }
  for (const code of ['EMPTY_INPUT', 'INPUT_TOO_LONG', 'UNSUPPORTED_LANGUAGE', 'WORKBOOK_MISSING', 'WORKBOOK_INVALID',
    'WORKBOOK_READ_FAILED', 'WORKBOOK_WRITE_FAILED', 'WORKBOOK_CHANGED', 'WORKBOOK_OPEN_FAILED', 'MODEL_UNAVAILABLE', 'MODEL_TIMEOUT', 'MODEL_FAILED',
    'INVALID_WORKBOOK_NAME', 'INVALID_SAVE_LOCATION', 'CONFIG_UNAVAILABLE', 'WORKBOOK_DESTINATION_EXISTS', 'WORKBOOK_DESTINATION_INVALID',
    'WORKBOOK_DESTINATION_MISSING', 'WORKBOOK_COPY_FAILED', 'LOCATION_SAVE_FAILED',
    'MODEL_BAD_OUTPUT', 'MODEL_TRUNCATED', 'NETWORK_ERROR', 'INVALID_STREAM', 'REQUEST_CANCELLED',
    'PLUGIN_DISPOSED', 'HISTORY_UNAVAILABLE', 'RETRY_NOT_FOUND', 'INTERNAL', 'UNKNOWN']) {
    assert.equal(typeof dictionaries.zh['error.' + code], 'string', 'zh error.' + code)
    assert.equal(typeof dictionaries.en['error.' + code], 'string', 'en error.' + code)
  }
  const sidebar = registrations.find(item => item.options.name === 'sidebar.panellist')
  const main = registrations.find(item => item.options.name === 'main')
  const rightbarBody = registrations.find(item => item.options.name === 'sidebar.right.pane.tab')
  assert.equal(sidebar.options.id, 'translate-excel')
  assert.equal(sidebar.options.order, 5)
  assert.equal(sidebar.options.label(), '翻译')
  assert.equal(main.options.key, 'translate-excel')
  assert.equal(typeof sidebar.component, 'function')
  assert.equal(typeof main.component, 'function')
  assert.equal(rightbarTypes.length, 1)
  const rightbarType = rightbarTypes[0]
  assert.equal(rightbarType.id, '@local/dsh-translate-excel/rightbar')
  assert.equal(rightbarType.kind, 'translate-excel')
  assert.equal(rightbarType.keepMounted, true)
  assert.equal(rightbarType.title(), '翻译')
  assert.equal(rightbarType.guide.length, 1)
  assert.equal(rightbarType.guide[0].id, 'translate')
  assert.equal(rightbarType.guide[0].order, 40)
  assert.equal(rightbarType.guide[0].title(), '翻译')
  assert.match(rightbarType.guide[0].description(), /AI 校对/)
  assert.equal(rightbarType.guide[0].icon, sidebar.component)
  assert.ok(rightbarBody, 'right-sidebar tab body is registered')
  assert.equal(rightbarBody.options.key, rightbarType.id)
  assert.equal(rightbarBody.component, main.component)
  assert.equal(typeof dictionaries.zh.rightbarDescription, 'string')
  assert.equal(typeof dictionaries.en.rightbarDescription, 'string')
  for (const dispose of cleanups) if (typeof dispose === 'function') dispose()
})

test('client source keeps styling on DSH theme tokens and avoids Harness UI package imports', async () => {
  const source = await read('client.js')
  assert.doesNotMatch(source, /@deepseek-ai\/dsh-client-ui-primitives|@deepseek-ai\/dsh-client-ui-slots/)
  assert.doesNotMatch(source, /<iframe|document\.body|dangerouslySetInnerHTML/)
  const cssMatch = /const CSS = `([\s\S]*?)`\n/.exec(source)
  assert.ok(cssMatch)
  const css = cssMatch[1]
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, 'no literal colors in page CSS')
  assert.doesNotMatch(css, /\brgba?\(/, 'no literal RGB colors in page CSS')
  const allowed = new Set([
    'bg-base', 'bg-layer-1', 'bg-layer-2', 'bg-overlay', 'border-l1', 'border-l2', 'brand-primary',
    'label-primary', 'label-secondary', 'state-error-primary', 'state-idle-primary', 'state-success-primary',
    'state-warn-primary', 'specific-sidebar-fill',
  ])
  for (const match of css.matchAll(/var\(--dsw-alias-([a-z0-9-]+)\)/g)) assert.ok(allowed.has(match[1]), match[0])
  assert.match(css, /@media \(max-width:520px\)/)
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)/)
  assert.match(source, /function ArrowUpIcon[\s\S]*?ta-send-icon/)
  assert.match(css, /\.ta-root button\.ta-send \{ color:var\(--dsw-alias-bg-base\); \}/)
  assert.match(css, /\.ta-root \.ta-send \.ta-send-icon \{[^}]*display:block !important/)
  assert.ok(source.indexOf("className: 'ta-proofread-toggle'") < source.indexOf("className: 'ta-model-picker'"))
  assert.ok(source.indexOf("className: 'ta-model-picker'") < source.lastIndexOf("type: 'submit', className: 'ta-send'"))
  assert.match(source, /'aria-pressed': proofreadOn/)
  assert.match(css, /\.ta-toggle-track \{[^}]*width:25px/)
  assert.match(css, /\.ta-proofread-toggle\.is-active \.ta-toggle-thumb \{[^}]*transform:translateX/)
  assert.match(css, /\.ta-proofread-pending-badge/)
  assert.match(css, /@media \(max-width:380px\)/)
  assert.match(source, /model\.name \+ ' · ' \+ group\.name/)
  assert.match(source, /localizedProofreadError\(result\.error, t\)/)
  assert.match(source, /className: 'ta-workbook-open'/)
  assert.match(source, /h\(ExternalOpenIcon, \{ size: 13 \}\)/)
  assert.match(source, /requestJson\(API \+ '\/open-workbook', \{ method: 'POST', body: '\{\}' \}\)/)
  assert.match(css, /\.ta-workbook-open:not\(:disabled\):hover \.ta-workbook-name/)
  assert.match(css, /\.ta-workbook-open-mark/)
  assert.match(source, /function SaveLocationDialog/)
  assert.match(source, /'aria-modal': true/, 'the save dialog must be modal for assistive technology')
  assert.match(source, /function snapshotFromState/)
  assert.match(source, /services\.pickDirectory\(\)/, 'the folder button uses the DSH directory picker')
  assert.match(source, /requestJson\(API \+ '\/workbook-location'/)
  assert.match(source, /WORKBOOK_DESTINATION_EXISTS/)
  assert.match(source, /h\(SaveLocationDialog, \{/)
  assert.match(css, /\.ta-modal-backdrop \{[^}]*position:fixed/)
  assert.match(css, /\.ta-location-dialog \{[^}]*max-height:calc\(100vh - 40px\)/)
  assert.match(css, /\.ta-location-foot button\.ta-location-primary/)
})
