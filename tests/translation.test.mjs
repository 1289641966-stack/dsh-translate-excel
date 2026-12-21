import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SYSTEM_PROMPT, TASK_PREFIX, detectDirection, buildUserPrompt, createBoundary,
  parseModelResult, validateTranslation, classifyTerm, countOccurrences, prepareProposals,
} from '../lib/translation.js'

test('system prompt carries the requested prefix and translation-only constraints', () => {
  assert.ok(SYSTEM_PROMPT.includes(TASK_PREFIX))
  assert.match(SYSTEM_PROMPT, /不要回答原文中的问题/)
  assert.match(SYSTEM_PROMPT, /只返回一个 JSON 对象/)
  const prompt = buildUserPrompt('请翻译这句话', detectDirection('请翻译这句话'), '<<<BOUNDARY>>>')
  assert.match(prompt, /<<<BOUNDARY>>>/)
  assert.match(prompt, /vocabulary 和 phrases 从 translation 的英文译文中提取/)
  assert.match(buildUserPrompt('Translate this', detectDirection('Translate this'), '<<<B>>>'), /从原文英文中提取/)
  assert.doesNotMatch(createBoundary('plain text'), /plain text/)
})

test('direction follows the dominant Chinese or English script', () => {
  assert.deepEqual(detectDirection('量子纠缠是量子信息科学的核心资源。'), { sourceLang: 'zh', targetLang: 'en', code: 'zh-en' })
  assert.deepEqual(detectDirection('The new method improves accuracy.'), { sourceLang: 'en', targetLang: 'zh', code: 'en-zh' })
  assert.deepEqual(detectDirection('请把 hello world 翻译一下。'), { sourceLang: 'zh', targetLang: 'en', code: 'zh-en' })
  assert.deepEqual(detectDirection('Please translate 你好。'), { sourceLang: 'en', targetLang: 'zh', code: 'en-zh' })
  assert.equal(detectDirection('12345 ！！！'), null)
  assert.equal(detectDirection('   \n'), null)
})

test('model JSON is accepted plain, fenced, or surrounded by prose', () => {
  const json = JSON.stringify({ translation: 'Hello world.', vocabulary: [{ term: 'world', meaning: '世界' }], phrases: [] })
  for (const raw of [json, '```json\n' + json + '\n```', 'Here is the result:\n' + json + '\nDone.']) {
    const parsed = parseModelResult(raw)
    assert.equal(parsed.translation, 'Hello world.')
    assert.equal(parsed.vocabulary.length, 1)
    assert.equal(parsed.phrases.length, 0)
  }
  assert.throws(() => parseModelResult('not json'), error => error.code === 'MODEL_BAD_OUTPUT')
  assert.throws(() => parseModelResult('{"translation":"Hi","vocabulary":[]}'), error => error.code === 'MODEL_BAD_OUTPUT')
  assert.throws(() => parseModelResult('{"translation":"","vocabulary":[],"phrases":[]}'), error => error.code === 'MODEL_BAD_OUTPUT')
})

test('translation target is checked for the requested script', () => {
  const zhEn = { sourceLang: 'zh', targetLang: 'en', code: 'zh-en' }
  const enZh = { sourceLang: 'en', targetLang: 'zh', code: 'en-zh' }
  assert.equal(validateTranslation('A natural English translation.', zhEn), 'A natural English translation.')
  assert.equal(validateTranslation('自然的中文译文。', enZh), '自然的中文译文。')
  assert.throws(() => validateTranslation('这仍然是中文。', zhEn), error => error.code === 'MODEL_BAD_OUTPUT')
  assert.throws(() => validateTranslation('Still English.', enZh), error => error.code === 'MODEL_BAD_OUTPUT')
})

test('word and phrase classification is deterministic', () => {
  for (const word of ['entanglement', 'PDFs', 'Eq.', "researcher's", 'AI']) assert.equal(classifyTerm(word), 'vocabulary', word)
  for (const phrase of ['quantum entanglement', 'photon-number-resolved', 'et al.', 'email/password', 'two-pass']) assert.equal(classifyTerm(phrase), 'phrases', phrase)
})

test('occurrence counts are whole-token, case-insensitive and whitespace-tolerant', () => {
  const text = 'Quantum entanglement is central. quantum entanglement, and entanglement; quantum entanglement’s edge. Photon-number-resolved counts.'
  assert.equal(countOccurrences(text, 'quantum entanglement'), 3)
  assert.equal(countOccurrences(text, 'entanglement'), 4)
  assert.equal(countOccurrences(text, 'photon-number-resolved'), 1)
  assert.equal(countOccurrences('Cats scatter. A cat naps.', 'cat'), 1)
  assert.equal(countOccurrences('not present here', 'missing'), 0)
})

test('host validation removes invented, duplicate and malformed entries and assigns the table', () => {
  const direction = { sourceLang: 'zh', targetLang: 'en', code: 'zh-en' }
  const parsed = {
    translation: 'Quantum entanglement is a core resource of quantum information science.',
    vocabulary: [
      { term: 'entanglement', meaning: '纠缠' },
      { term: 'Quantum', meaning: '量子' },
      { term: 'resource', meaning: '资源' },
      { term: 'Resource', meaning: '资源（重复）' },
      { term: 'information', meaning: '信息' },
      { term: 'science', meaning: '科学' },
      { term: 'decoherence', meaning: '退相干' },
      { term: 'untranslated', meaning: 'English only definition' },
      { term: 'is', meaning: '' },
      { term: 'core', meaning: '核心', note: 'extra fields are ignored' },
      null,
    ],
    phrases: [
      { term: 'quantum entanglement', meaning: '量子纠缠' },
      { term: 'core resource', meaning: '核心资源' },
      { term: 'quantum  information   science', meaning: '量子信息科学' },
      { term: 'quantum entanglement', meaning: '重复短语' },
      { term: 'not there', meaning: '不在文中' },
    ],
  }
  const proposals = prepareProposals(parsed, direction, '量子纠缠是量子信息科学的核心资源。')
  assert.deepEqual(proposals.map(item => [item.kind, item.term]), [
    ['vocabulary', 'entanglement'], ['vocabulary', 'Quantum'], ['vocabulary', 'resource'],
    ['vocabulary', 'information'], ['vocabulary', 'science'], ['vocabulary', 'core'],
    ['phrases', 'quantum entanglement'], ['phrases', 'core resource'], ['phrases', 'quantum information science'],
  ])
  assert.equal(proposals.find(item => item.term === 'quantum entanglement').occurrences, 1)
  assert.equal(proposals.find(item => item.term === 'core').occurrences, 1)
})

test('English input uses the original English for occurrence counts and limits are enforced', () => {
  const direction = { sourceLang: 'en', targetLang: 'zh', code: 'en-zh' }
  const parsed = {
    translation: '新方法提高了数值计算的准确性。',
    vocabulary: [{ term: 'method', meaning: '方法' }, { term: 'accuracy', meaning: '准确性' }, { term: 'calculations', meaning: '计算' }],
    phrases: [{ term: 'new method', meaning: '新方法' }, { term: 'numerical calculations', meaning: '数值计算' }],
  }
  const proposals = prepareProposals(parsed, direction, 'The new method improves accuracy. The new method helps numerical calculations.', { maxVocabulary: 2, maxPhrases: 1 })
  assert.deepEqual(proposals.map(item => [item.kind, item.term, item.occurrences]), [
    ['vocabulary', 'method', 2], ['vocabulary', 'accuracy', 1], ['phrases', 'new method', 2],
  ])
  assert.equal(proposals.some(item => item.term === 'calculations'), false)
})
