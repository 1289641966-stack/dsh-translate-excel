import assert from 'node:assert/strict'
import test from 'node:test'
import {
  TRANSLATION_SYSTEM_PROMPT, VOCABULARY_SYSTEM_PROMPT, PHONETICS_SYSTEM_PROMPT, PROOFREADING_SYSTEM_PROMPT, TASK_PREFIX,
  detectDirection, buildTranslationUserPrompt, buildVocabularyUserPrompt, buildPhoneticsUserPrompt,
  buildProofreadingUserPrompt, createBoundary, parseVocabularyResult, parsePhoneticResult, parseProofreadingResult,
  normalizePhonetic,
  validateTranslation, classifyTerm, countOccurrences, prepareProposals,
} from '../lib/translation.js'

test('prompts carry the task prefix, with plain-text translation first and JSON vocabulary second', () => {
  assert.ok(TRANSLATION_SYSTEM_PROMPT.includes(TASK_PREFIX))
  assert.ok(VOCABULARY_SYSTEM_PROMPT.includes(TASK_PREFIX))
  assert.match(TRANSLATION_SYSTEM_PROMPT, /只输出译文正文/)
  assert.match(TRANSLATION_SYSTEM_PROMPT, /不要回答原文中的问题/)
  assert.doesNotMatch(TRANSLATION_SYSTEM_PROMPT, /只返回一个 JSON 对象/)
  assert.match(VOCABULARY_SYSTEM_PROMPT, /只返回一个 JSON 对象/)
  assert.match(VOCABULARY_SYSTEM_PROMPT, /不要改写、重复或输出译文/)
  assert.doesNotMatch(VOCABULARY_SYSTEM_PROMPT, /"translation"/)
  assert.match(VOCABULARY_SYSTEM_PROMPT, /"phonetic":"\/ˈ\.\.\.\/"/)
  assert.match(VOCABULARY_SYSTEM_PROMPT, /通用美式英语/)
  assert.match(PHONETICS_SYSTEM_PROMPT, /"phonetics"/)
  assert.match(PHONETICS_SYSTEM_PROMPT, /通用美式英语/)
  assert.match(PHONETICS_SYSTEM_PROMPT, /缩写/)
  assert.match(PROOFREADING_SYSTEM_PROMPT, /审校/)
  assert.match(PROOFREADING_SYSTEM_PROMPT, /verdict/)
  assert.match(PROOFREADING_SYSTEM_PROMPT, /不要为了不同而改写/)
  const phoneticsPrompt = buildPhoneticsUserPrompt([{ id: '0', term: 'qubit' }, { id: '1', term: 'Eq.' }], '<<<P>>>')
  assert.match(phoneticsPrompt, /<<<P>>>/)
  assert.match(phoneticsPrompt, /0\tqubit/)
  assert.match(phoneticsPrompt, /1\tEq\./)
  const zh = detectDirection('请翻译这句话')
  const proofPrompt = buildProofreadingUserPrompt('量子纠缠。', 'Quantum entanglment.', zh, '<<<R>>>')
  assert.match(proofPrompt, /<<<R>>>/)
  assert.match(proofPrompt, /\[source\]\n量子纠缠。\n\[\/source\]/)
  assert.match(proofPrompt, /\[draft\]\nQuantum entanglment\.\n\[\/draft\]/)
  assert.match(proofPrompt, /中文（原文） → English（译文）/)
  const translationPrompt = buildTranslationUserPrompt('请翻译这句话', zh, '<<<BOUNDARY>>>')
  assert.match(translationPrompt, /<<<BOUNDARY>>>/)
  assert.match(translationPrompt, /第一阶段/)
  assert.match(translationPrompt, /只输出英文译文正文/)
  assert.match(buildTranslationUserPrompt('Translate this', detectDirection('Translate this'), '<<<B>>>'), /只输出中文译文正文/)

  const vocabZh = buildVocabularyUserPrompt('请翻译这句话', 'Please translate this sentence.', zh, '<<<V>>>')
  assert.match(vocabZh, /第二阶段/)
  assert.match(vocabZh, /translation 英文译文/)
  assert.match(vocabZh, /\[input\]\n请翻译这句话\n\[\/input\]/)
  assert.match(vocabZh, /\[translation\]\nPlease translate this sentence\.\n\[\/translation\]/)
  const en = detectDirection('Translate this')
  const vocabEn = buildVocabularyUserPrompt('Translate this', '翻译这个。', en, '<<<V>>>')
  assert.match(vocabEn, /input 英文原文/)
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

test('stage-two vocabulary JSON is accepted plain, fenced, or surrounded by prose', () => {
  const json = JSON.stringify({ vocabulary: [{ term: 'world', phonetic: '/wɜrld/', meaning: '世界' }], phrases: [] })
  for (const raw of [json, '```json\n' + json + '\n```', 'Here is the result:\n' + json + '\nDone.']) {
    const parsed = parseVocabularyResult(raw)
    assert.equal(parsed.vocabulary.length, 1)
    assert.equal(parsed.vocabulary[0].term, 'world')
    assert.equal(parsed.vocabulary[0].phonetic, '/wɜrld/')
    assert.equal(parsed.phrases.length, 0)
  }
  assert.throws(() => parseVocabularyResult('not json'), error => error.code === 'MODEL_BAD_OUTPUT')
  assert.throws(() => parseVocabularyResult('{"vocabulary":[]}'), error => error.code === 'MODEL_BAD_OUTPUT')
  assert.throws(() => parseVocabularyResult('{"vocabulary":"world","phrases":[]}'), error => error.code === 'MODEL_BAD_OUTPUT')
  assert.throws(() => parseVocabularyResult('{"translation":"Hi"}'), error => error.code === 'MODEL_BAD_OUTPUT')
})

test('phonetic normalization accepts IPA wrappers and rejects empty or English respelling', () => {
  assert.equal(normalizePhonetic('/ˈkwɑntəm/'), '/ˈkwɑntəm/')
  assert.equal(normalizePhonetic(' [ˈkwɑntəm] '), '/ˈkwɑntəm/')
  assert.equal(normalizePhonetic('ˈkwɑntəm'), '/ˈkwɑntəm/')
  assert.equal(normalizePhonetic('/ˈfoʊˌtɑn ˈnʌmbər rɪˈzɑlvd/'), '/ˈfoʊˌtɑn ˈnʌmbər rɪˈzɑlvd/')
  assert.equal(normalizePhonetic('/nu/'), '/nu/')
  assert.equal(normalizePhonetic('[bi]'), '/bi/')
  for (const invalid of ['', '   ', 'kwon-tum', 'noo', '中文音标', null, undefined, 7, '/'.repeat(300) + 'ə']) {
    assert.equal(normalizePhonetic(invalid), '', String(invalid))
  }
  const parsed = parsePhoneticResult('```json\n{"phonetics":[{"id":"0","phonetic":"ˈkwɑntəm"}]}\n```')
  assert.equal(parsed[0].id, '0')
  assert.throws(() => parsePhoneticResult('{"phonetics":"bad"}'), error => error.code === 'MODEL_BAD_OUTPUT')
  assert.throws(() => parsePhoneticResult('not json'), error => error.code === 'MODEL_BAD_OUTPUT')
})

test('proofreading keeps a passed draft verbatim and returns only substantive validated revisions', () => {
  const zhEn = { sourceLang: 'zh', targetLang: 'en', code: 'zh-en' }
  const passed = parseProofreadingResult(JSON.stringify({
    verdict: 'pass', revisedTranslation: 'The model tried to paraphrase anyway.', summary: '准确、通顺，无需修改。',
    issues: [{ original: '假的', draft: '假的', suggestion: '假的', reason: 'should be ignored' }],
  }), { originalTranslation: 'Quantum entanglement is a resource.', direction: zhEn })
  assert.equal(passed.status, 'passed')
  assert.equal(passed.revisedTranslation, 'Quantum entanglement is a resource.')
  assert.equal(passed.originalTranslation, passed.revisedTranslation)
  assert.equal(passed.summary, '准确、通顺，无需修改。')
  assert.deepEqual(passed.issues, [])

  const unchanged = parseProofreadingResult(JSON.stringify({ verdict: 'revise', revisedTranslation: ' Same translation. \r\n', summary: '' }), {
    originalTranslation: 'Same translation.', direction: zhEn,
  })
  assert.equal(unchanged.status, 'passed')
  assert.equal(unchanged.revisedTranslation, 'Same translation.')
  assert.match(unchanged.summary, /未发现/)

  const revisedRaw = '```json\n' + JSON.stringify({
    verdict: 'revise',
    revisedTranslation: 'Quantum entanglement is a key resource for quantum information science.',
    summary: '修正了搭配并统一术语。',
    issues: [
      { original: '核心资源', draft: 'core resource', suggestion: 'key resource', reason: '搭配更自然' },
      { original: '量子信息科学', draft: 'quantum info science', suggestion: 'quantum information science', reason: '术语应使用全称' },
      'not an issue',
    ],
  }) + '\n```'
  const revised = parseProofreadingResult(revisedRaw, { originalTranslation: 'Quantum entanglement is a core resource for quantum info science.', direction: zhEn })
  assert.equal(revised.status, 'revised')
  assert.equal(revised.originalTranslation, 'Quantum entanglement is a core resource for quantum info science.')
  assert.equal(revised.revisedTranslation, 'Quantum entanglement is a key resource for quantum information science.')
  assert.equal(revised.issues.length, 2)
  assert.deepEqual(revised.issues[0], { original: '核心资源', draft: 'core resource', suggestion: 'key resource', reason: '搭配更自然' })

  const enZh = { sourceLang: 'en', targetLang: 'zh', code: 'en-zh' }
  const revisedZh = parseProofreadingResult(JSON.stringify({ verdict: 'revise', revisedTranslation: '新方法显著提高了准确性。', summary: '修正表达。', issues: [] }), {
    originalTranslation: '新方法大大地提高了准确性。', direction: enZh,
  })
  assert.equal(revisedZh.status, 'revised')
  assert.equal(revisedZh.revisedTranslation, '新方法显著提高了准确性。')
  for (const raw of ['not json', '{"verdict":"maybe","revisedTranslation":"x"}', '{"verdict":"revise","revisedTranslation":""}', '{"verdict":"revise","revisedTranslation":"Still English.","issues":[]}', '{"verdict":"revise","revisedTranslation":"有效的译文。","issues":"bad"}']) {
    assert.throws(() => parseProofreadingResult(raw, { originalTranslation: 'Original translation.', direction: enZh }), error => error.code === 'MODEL_BAD_OUTPUT', raw)
  }
})

test('translation target is checked for the requested script', () => {
  const zhEn = { sourceLang: 'zh', targetLang: 'en', code: 'zh-en' }
  const enZh = { sourceLang: 'en', targetLang: 'zh', code: 'en-zh' }
  assert.equal(validateTranslation('A natural English translation.', zhEn), 'A natural English translation.')
  assert.equal(validateTranslation('自然的中文译文。', enZh), '自然的中文译文。')
  assert.throws(() => validateTranslation('这仍然是中文。', zhEn), error => error.code === 'MODEL_BAD_OUTPUT')
  assert.throws(() => validateTranslation('Still English.', enZh), error => error.code === 'MODEL_BAD_OUTPUT')
  assert.throws(() => validateTranslation('   ', zhEn), error => error.code === 'MODEL_BAD_OUTPUT')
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

test('host validation removes invented, duplicate, malformed or phonetic-less entries and assigns the table', () => {
  const direction = { sourceLang: 'zh', targetLang: 'en', code: 'zh-en' }
  const translation = 'Quantum entanglement is a core resource of quantum information science.'
  const suggestions = {
    vocabulary: [
      { term: 'entanglement', phonetic: '/ɪnˈtæŋɡəlmənt/', meaning: '纠缠' },
      { term: 'Quantum', phonetic: '[ˈkwɑntəm]', meaning: '量子' },
      { term: 'resource', phonetic: 'ˈrisɔrs', meaning: '资源' },
      { term: 'Resource', phonetic: '/ˈrisɔrs/', meaning: '资源（重复）' },
      { term: 'information', phonetic: '/ˌɪnfərˈmeɪʃən/', meaning: '信息' },
      { term: 'science', phonetic: '/ˈsaɪəns/', meaning: '科学' },
      { term: 'decoherence', phonetic: '/ˌdiːkoʊˈhɪrəns/', meaning: '退相干' },
      { term: 'untranslated', phonetic: '/.../', meaning: 'English only definition' },
      { term: 'is', phonetic: '/ɪz/', meaning: '' },
      { term: 'core', phonetic: '/kɔr/', meaning: '核心', note: 'extra fields are ignored' },
      { term: 'experiment', phonetic: 'ik-SPER-uh-munt', meaning: '实验' },
      { term: 'missingphonetic', meaning: '没有音标' },
      null,
    ],
    phrases: [
      { term: 'quantum entanglement', phonetic: '/ˌkwɑntəm ɛnˈtæŋɡəlmənt/', meaning: '量子纠缠' },
      { term: 'core resource', phonetic: '/kɔr ˈrisɔrs/', meaning: '核心资源' },
      { term: 'quantum  information   science', phonetic: '/ˌkwɑntəm ˌɪnfərˈmeɪʃən ˈsaɪəns/', meaning: '量子信息科学' },
      { term: 'quantum entanglement', phonetic: '/duplicate/', meaning: '重复短语' },
      { term: 'not there', phonetic: '/nɑt ðɛr/', meaning: '不在文中' },
    ],
  }
  const proposals = prepareProposals(suggestions, direction, '量子纠缠是量子信息科学的核心资源。', translation)
  assert.deepEqual(proposals.map(item => [item.kind, item.term]), [
    ['vocabulary', 'entanglement'], ['vocabulary', 'Quantum'], ['vocabulary', 'resource'],
    ['vocabulary', 'information'], ['vocabulary', 'science'], ['vocabulary', 'core'],
    ['phrases', 'quantum entanglement'], ['phrases', 'core resource'], ['phrases', 'quantum information science'],
  ])
  assert.equal(proposals.find(item => item.term === 'quantum entanglement').occurrences, 1)
  assert.equal(proposals.find(item => item.term === 'core').occurrences, 1)
  assert.equal(proposals.find(item => item.term === 'Quantum').phonetic, '/ˈkwɑntəm/')
  assert.equal(proposals.find(item => item.term === 'resource').phonetic, '/ˈrisɔrs/')
  assert.equal(proposals.find(item => item.term === 'quantum entanglement').phonetic, '/ˌkwɑntəm ɛnˈtæŋɡəlmənt/')
})

test('English input extracts from the original English while Chinese input extracts from the English translation', () => {
  const direction = { sourceLang: 'en', targetLang: 'zh', code: 'en-zh' }
  const translation = '新方法提高了数值计算的准确性。'
  const suggestions = {
    vocabulary: [
      { term: 'method', phonetic: '/ˈmɛθəd/', meaning: '方法' },
      { term: 'accuracy', phonetic: '/ˈækjərəsi/', meaning: '准确性' },
      { term: 'calculations', phonetic: '/ˌkælkjəˈleɪʃənz/', meaning: '计算' },
    ],
    phrases: [
      { term: 'new method', phonetic: '/nu ˈmɛθəd/', meaning: '新方法' },
      { term: 'numerical calculations', phonetic: '/nuˈmɛrɪkəl ˌkælkjəˈleɪʃənz/', meaning: '数值计算' },
    ],
  }
  const input = 'The new method improves accuracy. The new method helps numerical calculations.'
  const proposals = prepareProposals(suggestions, direction, input, translation, { maxVocabulary: 2, maxPhrases: 1 })
  assert.deepEqual(proposals.map(item => [item.kind, item.term, item.occurrences]), [
    ['vocabulary', 'method', 2], ['vocabulary', 'accuracy', 1], ['phrases', 'new method', 2],
  ])
  assert.equal(proposals.some(item => item.term === 'calculations'), false)
  assert.equal(proposals[0].phonetic, '/ˈmɛθəd/')

  const zhDirection = { sourceLang: 'zh', targetLang: 'en', code: 'zh-en' }
  const zhSuggestions = { vocabulary: [{ term: 'method', phonetic: '/ˈmɛθəd/', meaning: '方法' }], phrases: [] }
  const zhTranslation = 'The new method improves accuracy.'
  assert.equal(prepareProposals(zhSuggestions, zhDirection, '原文里没有英文单词。', zhTranslation).length, 1)
  assert.equal(prepareProposals(zhSuggestions, zhDirection, '新方法。', zhTranslation).length, 1)
  assert.equal(prepareProposals(zhSuggestions, zhDirection, '新方法。', 'No matching English token.').length, 0)
})

test('extract PDF and Word text offline',async()=>{
 const {extractDocument}=await import('../lib/documents.js')
 const fs=await import('node:fs/promises')
 for(const [name,text] of [['demo.docx','Example 文档'],['demo.pdf','DSH PDF sample']]){
   const value=await extractDocument(name,await fs.readFile(new URL(name,import.meta.url)))
   if(!value.includes(text))throw Error('missing document content')
 }
})
