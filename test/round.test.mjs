import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  parseRound,
  serializeAnswers,
  hasAnyAnswer,
  answerText,
  recommendedOptions,
  GRILLING_SKILLS,
} from '../src/shared/round.js'

/** The shape the installed `grilling` Skill asks the model to emit. */
const CANONICAL = [
  '❓ **Q1** - **Transport for the new client**: Which transport should we use?',
  '',
  '- **A**: JSON-RPC over stdio',
  '- **B**: HTTP + SSE',
  '- **C**: local socket',
  '',
  '➡️ A: it reuses the existing handshake.',
  '',
  '---',
  '',
  '❓ **Q2** - **Scope of the migration**: Should the old endpoint keep working?',
  '',
  '- **A**: keep it forever',
  '- **B**: deprecate with a warning',
  '',
  '➡️ B: cheapest safe path.',
  '',
  '---',
].join('\n')

test('parses a canonical two-question round', () => {
  const round = parseRound(CANONICAL)
  assert.ok(round, 'expected a parsed round')
  assert.equal(round.questions.length, 2)

  const [first, second] = round.questions
  assert.equal(first.n, 1)
  assert.equal(first.title, 'Transport for the new client')
  assert.equal(first.body, 'Which transport should we use?')
  assert.equal(first.selection, 'single')
  assert.deepEqual(first.options.map((option) => option.label), ['A', 'B', 'C'])
  assert.deepEqual(first.options.map((option) => option.text), [
    'JSON-RPC over stdio',
    'HTTP + SSE',
    'local socket',
  ])
  assert.equal(first.recommendation, 'A: it reuses the existing handshake.')

  assert.equal(second.n, 2)
  assert.equal(second.options.length, 2)
})

test('parses a round written as one paragraph per question', () => {
  const text = [
    '❓ **Q1** - **Storage**: Where should drafts live? A) IndexedDB B) localStorage C) user file',
    '',
    '➡️ B, it is already persisted per session.',
  ].join('\n')
  const round = parseRound(text)
  assert.ok(round)
  assert.equal(round.questions.length, 1)
  assert.deepEqual(round.questions[0].options.map((option) => option.text), [
    'IndexedDB',
    'localStorage',
    'user file',
  ])
  assert.equal(round.questions[0].recommendation, 'B, it is already persisted per session.')
})

test('detects multi-select intent only from explicit wording', () => {
  const multi = [
    '❓ **Q1** - **Channels**: Select all that apply.',
    '',
    '- **A**: web',
    '- **B**: desktop',
    '',
    '➡️ A and B.',
  ].join('\n')
  const single = [
    '❓ **Q1** - **Channel**: Pick one.',
    '',
    '- **A**: web',
    '- **B**: desktop',
    '',
    '➡️ A.',
  ].join('\n')
  assert.equal(parseRound(multi).questions[0].selection, 'multi')
  assert.equal(parseRound(single).questions[0].selection, 'single')
})

test('fails closed on anything it cannot prove', () => {
  assert.equal(parseRound('Just a normal assistant reply.\n\nNo questions here.'), null)
  assert.equal(parseRound('❓ **Q1** - **Title only**'), null)
  assert.equal(parseRound('❓ **Q1** - **One option**\n\n- **A**: only one\n\n➡️ A.'), null)
  assert.equal(
    parseRound('```\n❓ **Q1** - **Inside a fence**\n\n- **A**: x\n- **B**: y\n\n➡️ A.\n```'),
    null,
  )
  assert.equal(parseRound('Q1 - **No marker anywhere**\n\n- **A**: x\n- **B**: y\n'), null)
})

test('option labels are never invented from prose', () => {
  const text = [
    '❓ **Q1** - **Open question**: What is the rollout date?',
    '',
    '➡️ Next Tuesday.',
  ].join('\n')
  const round = parseRound(text)
  assert.ok(round)
  assert.equal(round.questions[0].options.length, 0)
  assert.equal(round.questions[0].body, 'What is the rollout date?')
})

test('serializes answers with the full option text', () => {
  const round = parseRound(CANONICAL)
  const [first, second] = round.questions

  const answers = {
    [first.id]: { picked: [2], custom: '' },
    [second.id]: { picked: [], custom: 'deprecate in 0.4' },
  }
  assert.ok(hasAnyAnswer(round, answers))
  assert.equal(answerText(first, answers[first.id]), 'local socket')
  assert.equal(
    serializeAnswers(round, answers),
    [
      'Grill Me answers:',
      'Q1. Transport for the new client: local socket',
      'Q2. Scope of the migration: deprecate in 0.4',
    ].join('\n'),
  )
})

test('multi-select answers keep every selected option', () => {
  const round = parseRound([
    '❓ **Q1** - **Channels**: Select all that apply.',
    '',
    '- **A**: web',
    '- **B**: desktop',
    '',
    '➡️ A and B.',
  ].join('\n'))
  const question = round.questions[0]
  assert.equal(
    answerText(question, { picked: [1, 0], custom: '' }),
    'web / desktop',
  )
})

test('an empty answer set serializes to nothing', () => {
  const round = parseRound(CANONICAL)
  assert.equal(hasAnyAnswer(round, {}), false)
  assert.equal(serializeAnswers(round, {}), null)
  assert.equal(serializeAnswers(round, { [round.questions[0].id]: { picked: [], custom: '  ' } }), null)
})

test('a custom answer wins over a stale selection', () => {
  const round = parseRound(CANONICAL)
  const question = round.questions[0]
  assert.equal(answerText(question, { picked: [0], custom: 'both A and C' }), 'both A and C')
})

test('grill skill names cover both entry points', () => {
  assert.deepEqual([...GRILLING_SKILLS], ['grilling', 'grill-me'])
})

test('an inline parenthesised run does not leak the next "(" into the option', () => {
  const round = parseRound([
    '❓ **Q1** - **141 KB 到底卡你什么**: 拆法取决于痛点。是 (A) 加一个功能要在多处改（新增 BLE 事件要同时动事件分发、状态、页面、日志）；(B) 太长，定位/review 慢；(C) 增量编译慢；(D) 和别人改同一文件老冲突；(E) 只是觉得不专业。不同答案对应完全不同的拆法：A 要按"变更轴"切，B 只要按页切。',
    '',
    '➡️ 先 A。',
  ].join('\n'))

  const question = round.questions[0]
  assert.deepEqual(question.options.map((option) => option.label), ['A', 'B', 'C', 'D', 'E'])
  for (const option of question.options) {
    assert.ok(option.text.length > 0, 'empty option text')
    assert.ok(!/[（(]$/u.test(option.text), `dangling paren: ${option.text}`)
    assert.ok(!/[；;]$/u.test(option.text), `dangling semicolon: ${option.text}`)
  }
  assert.equal(question.body, '拆法取决于痛点。')
  assert.equal(question.options[0].text, '加一个功能要在多处改（新增 BLE 事件要同时动事件分发、状态、页面、日志）')
  assert.equal(question.options[4].text, '只是觉得不专业。')
})

test('a run that breaks sequence stops before the stray label', () => {
  const round = parseRound([
    '❓ **Q1** - **Split**: which one? (A) one； (B) two； (E) three, out of order.',
    '',
    '➡️ A.',
  ].join('\n'))
  const question = round.questions[0]
  assert.deepEqual(question.options.map((option) => option.label), ['A', 'B'])
  assert.equal(question.options[1].text, 'two')
})

test('recommended options are read out of the recommendation line', () => {
  const round = parseRound([
    '❓ **Q1** - **Split**: how?',
    '',
    '- **A**: by change axis',
    '- **B**: by page',
    '- **C**: not at all',
    '',
    '➡️ 先 A，B 次之。',
  ].join('\n'))
  assert.deepEqual(recommendedOptions(round.questions[0]), ['a', 'b'])
})

test('a ranking marks only its first entry', () => {
  const round = parseRound([
    '❓ **Q1** - **Order**: which order?',
    '',
    '- **A**: perf',
    '- **B**: stability',
    '- **C**: structure',
    '- **D**: size',
    '',
    '➡️ 默认排序 A > B > C，D 只记录。',
  ].join('\n'))
  assert.deepEqual(recommendedOptions(round.questions[0]), ['a'])
})

test('an explanatory tail does not become a recommendation', () => {
  const round = parseRound([
    '❓ **Q1** - **Pick**: which?',
    '',
    '- **A**: expensive',
    '- **B**: cheap',
    '- **C**: unknown',
    '',
    '➡️ 选 C，因为 A 的代价高。',
  ].join('\n'))
  assert.deepEqual(recommendedOptions(round.questions[0]), ['c'])
})

test('no recommendation means no highlighted option', () => {
  const round = parseRound(CANONICAL)
  assert.deepEqual(recommendedOptions(round.questions[0]), ['a'])
  assert.deepEqual(recommendedOptions({ options: [], recommendation: '' }), [])
})
