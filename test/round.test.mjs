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

test('reads a multi-select hint written in the bold title', () => {
  const zh = [
    '❓ **Q1** - **技术栈（多选）**: 你会用哪些？',
    '',
    '- **A**: web',
    '- **B**: desktop',
    '',
    '➡️ A、B 都行。',
  ].join('\n')
  const en = [
    '❓ **Q1** - **Channels (select all that apply)**: Which ones?',
    '',
    '- **A**: web',
    '- **B**: desktop',
    '',
    '➡️ A and B.',
  ].join('\n')
  assert.equal(parseRound(zh).questions[0].selection, 'multi')
  assert.equal(parseRound(en).questions[0].selection, 'multi')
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

test('parses a round whose options sit behind an inline "选项：" label', () => {
  const markdown = [
    'Q8. 上游版本策略：升到哪一版？',
    '',
    '0.19.0 才有 MTP；0.20.0 修 xact_len。',
    '选项：a) 直接 0.21.0；b) 0.20.1（少一处修复）；c) 回移进 0.18 fork（不动 DCD）。 推荐 a，并做成 Phase 0。',
    '',
    'Q9. 对象规模与句柄模型：4 万个文件怎么暴露？',
    '',
    '选项：a) 会话内懒分配；b) 持久化索引文件；c) 整棵 map 隐藏。 推荐 b（隐藏 + 拒绝写冲突）。',
  ].join('\n')
  const round = parseRound(markdown)
  assert.notEqual(round, null)
  assert.equal(round.questions.length, 2)
  const [first, second] = round.questions
  assert.equal(first.n, 8)
  assert.deepEqual(first.options.map((option) => option.label), ['A', 'B', 'C'])
  assert.equal(first.options[0].text, '直接 0.21.0')
  assert.equal(first.options[2].text, '回移进 0.18 fork（不动 DCD）。')
  assert.equal(first.recommendation, '推荐 a，并做成 Phase 0。')
  assert.deepEqual(recommendedOptions(first), ['a'])
  assert.deepEqual(recommendedOptions(second), ['b'])
  assert.equal(first.body.includes('选项'), false)
  assert.match(second.body, /4 万个文件怎么暴露/u)
  assert.equal(second.body.includes('选项'), false)
})

test('a questionnaire without markers still fails closed on prose alone', () => {
  assert.equal(parseRound('Q1. 先说清楚范围。\nQ2. 再说命名。\n'), null)
})

test('a lone label inside an option text does not split the run', () => {
  const markdown = [
    '❓ **Q1**: Which handle model?',
    '',
    '选项：a) 会话内懒分配，handle = (dirId << 12) | indexInDir；b) 持久化索引；c) 隐藏整棵地图。',
  ].join('\n')
  const round = parseRound(markdown)
  assert.ok(round)
  const [question] = round.questions
  assert.deepEqual(question.options.map((option) => option.label), ['A', 'B', 'C'])
  assert.match(question.options[0].text, /\(dirId << 12\) \| indexInDir/u)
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

test('a single-choice question still carries several picks to the interviewer', () => {
  const round = parseRound(CANONICAL)
  const question = round.questions[0]
  assert.equal(question.selection, 'single')
  assert.equal(
    answerText(question, { picked: [2, 0], custom: '' }),
    'JSON-RPC over stdio / local socket',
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

test('reads questions joined with a full-width bar and closed-paren options', () => {
  const round = parseRound([
    '第一轮：四个必须由你拍板的问题',
    '',
    'Q1｜这个模块的最终形态是哪个？ 构建系统投了票，但没投完。',
    '',
    'A）传输层进 hal：只放 TinyUSB 和 class。',
    'B）保持 modules/usb，内部拆三层。',
    'C）只修 bug，不动结构。',
    '推荐 A，分两步走：先完成 console 移出。',
    '',
    'Q2｜VBUS 的真源放哪？',
    '',
    'A）PMIC 新增独立资源。',
    'B）不改资源模型。',
    'C）抬到 power 模块。',
    '推荐 A，因为充电状态不等于 VBUS。',
  ].join('\n'))
  assert.ok(round, 'expected a round without a question marker')
  assert.equal(round.questions.length, 2)

  const [first, second] = round.questions
  assert.equal(first.body, '这个模块的最终形态是哪个？ 构建系统投了票，但没投完。')
  assert.deepEqual(first.options.map((option) => option.label), ['A', 'B', 'C'])
  assert.equal(first.options[0].text, '传输层进 hal：只放 TinyUSB 和 class。')
  assert.equal(first.recommendation, '推荐 A，分两步走：先完成 console 移出。')
  assert.deepEqual(recommendedOptions(first), ['a'])
  assert.deepEqual(recommendedOptions(second), ['a'])
})

test('a badge on an option is stripped and recommends that option', () => {
  const round = parseRound([
    '❓ **Q2** - **真源放哪？**',
    '',
    'A）PMIC 新增独立资源。【推荐】',
    'B）不改资源模型。',
    'C）抬到 power 模块。',
  ].join('\n'))
  const question = round.questions[0]
  assert.equal(question.options[0].text, 'PMIC 新增独立资源。')
  assert.deepEqual(recommendedOptions(question), ['a'])
})
