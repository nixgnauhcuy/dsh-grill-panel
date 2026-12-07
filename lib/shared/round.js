/**
 * Pure Grill Me round grammar: one assistant Markdown message → answer cards,
 * and chosen answers → one plain-text reply.
 *
 * No imports, no runtime state, no DOM: this module is shared verbatim by the
 * Host projection (fold) and the Client panel (serialize). The bundle build
 * inlines it, so it must stay dependency-free and use only `export function` /
 * `export const` declarations (the build script strips the `export` keywords).
 */

/** Skill names whose invocation arms the panel for the rest of the session. */
export const GRILLING_SKILLS = ['grilling', 'grill-me']

/** More questions than this in one message is treated as malformed. */
export const MAX_QUESTIONS = 12

/** An option item longer than this stops being a clickable choice. */
const MAX_OPTION_LENGTH = 200

const HEADER = /^\s*(?:[\u2753\u2754\u2755]\s*)?\*{0,2}Q\s*(\d{1,2})\*{0,2}\s*[-\u2013\u2014:.\u00b7\u3001\uff1a\uff5c|]\s*(.*)$/u
const MARKER = /[\u2753\u2754\u2755]/u
const RECOMMEND = /^\s*(?:\u27a1\ufe0f|\u27a1|\u2192)\s*(.*)$/u
const FENCE = /^\s*(?:```|~~~)/
const SEPARATOR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/
const BOLD = /\*\*/g
const MULTI = /(?:select all that apply|choose all that apply|multiple answers|more than one|select multiple|choose multiple|可多选|多选|多项选择)/i
// An option can carry its own recommendation badge ("…【推荐】") instead of a
// ➡️ line; the badge is markup, not option text.
const RECOMMENDED_BADGE = /[【［]\s*推荐\s*[】］]|[（(]\s*推荐\s*[）)]/gu

/** Split a header's remainder into an optional bold title and the body start. */
function splitTitle(rest) {
  const bold = /^\s*\*\*(.+?)\*\*\s*[:\uff1a]?\s*/u.exec(rest)
  if (bold) return { title: bold[1].trim(), body: rest.slice(bold[0].length) }
  return { title: '', body: rest }
}

/** Parse one option-shaped line, or null when the line is prose. */
function optionLine(line) {
  const raw = line.replace(BOLD, '').trim()
  if (!raw) return null
  const stripped = raw.replace(/^[-*+>]\s+/, '')
  let m = /^\(([A-Za-z]{1,2}|\d{1,2})\)\s+(.+)$/u.exec(stripped)
  if (m) return toOption(m[1], m[2])
  // Full-width brackets need no space after the label: "（A）选项" and "A）选项"
  // are how one family of interviewers writes its choice list.
  m = /^（([A-Za-z]{1,2}|\d{1,2})）\s*(.+)$/u.exec(stripped)
  if (m) return toOption(m[1], m[2])
  m = /^([A-Za-z]{1,2}|\d{1,2})[）]\s*(.+)$/u.exec(stripped)
  if (m) return toOption(m[1], m[2])
  m = /^([A-Za-z]{1,2}|\d{1,2})[).:：、]\s+(.+)$/u.exec(stripped)
  if (m) return toOption(m[1], m[2])
  return null
}

/** Trim an option's trailing list punctuation (the "；" before the next label). */
function cleanOptionText(text) {
  return text.trim().replace(/[；;，,、]+$/u, '').trim()
}

function toOption(code, text) {
  const value = String(code)
  const kind = /^\d+$/.test(value) ? 'digit' : value === value.toUpperCase() ? 'upper' : 'lower'
  return { kind, code: value.toLowerCase(), text: cleanOptionText(text) }
}

/** Whether `code` directly follows `prev` inside one option run. */
function isNext(prev, code, kind) {
  if (kind === 'digit') return Number(code) === Number(prev) + 1
  return code.charCodeAt(0) === prev.charCodeAt(0) + 1
}

/**
 * Find the first usable option run: ≥2 sequential items of one style, none long
 * enough to be prose. Returns the option list and the line indexes it consumed.
 */
function extractOptions(lines) {
  const runs = []
  let current = null
  for (let i = 0; i < lines.length; i += 1) {
    const opt = optionLine(lines[i])
    if (!opt) {
      current = null
      continue
    }
    if (current && current.kind === opt.kind && isNext(current.items[current.items.length - 1].code, opt.code, opt.kind)) {
      current.items.push({ ...opt, index: i })
    } else {
      current = { kind: opt.kind, items: [{ ...opt, index: i }] }
      runs.push(current)
    }
  }
  const run = runs.find((candidate) => candidate.items.length >= 2
    && candidate.items.every((item) => item.text.length > 0 && item.text.length <= MAX_OPTION_LENGTH))
  if (!run) return { options: [], used: new Set() }
  const options = run.items.map((item, position) => ({
    code: item.code,
    label: item.kind === 'digit' ? String(item.code) : item.code.toUpperCase(),
    text: item.text,
    index: position,
  }))
  return { options, used: new Set(run.items.map((item) => item.index)) }
}

/**
 * Find an option run written inline, e.g. "A) one B) two" or "A: one B: two".
 * Returns the options, the offset where the run starts, or null.
 */
function inlineOptions(text) {
  const markers = []
  // The label may also follow a Chinese colon: "选项：a) …；b) …" is how one
  // family of interviewers introduces its choice run.
  const pattern = /(^|[\s,;、，；（(：:])([A-Za-z]|\d{1,2})[).:：、]\s+/gu
  let match
  while ((match = pattern.exec(text)) !== null) {
    if (markers.length > MAX_QUESTIONS * 4) return null
    const prefix = match[1]
    // A parenthesised label owns its opening paren: "(A) one (B) two" must not
    // leave a dangling "(" on the end of the previous option.
    const paren = prefix === '(' || prefix === '\uff08'
    markers.push({
      kind: /^\d+$/.test(match[2]) ? 'digit' : match[2] === match[2].toUpperCase() ? 'upper' : 'lower',
      code: match[2].toLowerCase(),
      start: match.index + (paren ? 0 : prefix.length),
      bodyStart: match.index + match[0].length,
    })
  }
  const runs = []
  let current = null
  for (let i = 0; i < markers.length; i += 1) {
    const marker = markers[i]
    if (current && current.kind === marker.kind
      && isNext(current.items[current.items.length - 1].code, marker.code, marker.kind)) {
      current.items.push(marker)
      continue
    }
    // A lone label inside an item's own text ("handle = (dirId << 12) | …") must
    // not break the run around it: skip it when the next label continues the
    // sequence the current run is on.
    const next = markers[i + 1]
    if (current && next && next.kind === current.kind
      && isNext(current.items[current.items.length - 1].code, next.code, current.kind)) {
      continue
    }
    current = { kind: marker.kind, items: [marker] }
    runs.push(current)
  }
  const run = runs.find((candidate) => candidate.items.length >= 2)
  if (!run) return null
  // A run stops when the label sequence breaks. If a stray marker follows the last
  // item ("A … B … (E) …"), the last item must stop before it instead of swallowing
  // the raw "(E) …" text.
  const lastIndex = markers.indexOf(run.items[run.items.length - 1])
  const nextMarker = lastIndex >= 0 ? markers[lastIndex + 1] : undefined
  const items = run.items.map((item, index) => {
    const isLast = index + 1 === run.items.length
    const end = !isLast
      ? run.items[index + 1].start
      : nextMarker
        ? Math.min(nextMarker.start, text.length)
        : text.length
    const raw = text.slice(item.bodyStart, end).trim()
    // An inline run's last item can run straight into the paragraph that explains
    // the choices ("… 只是觉得不专业。不同答案对应…：A 要…"). Stop at such a
    // sentence boundary: a full stop followed by an explanatory clause with a colon.
    const tail = /。\s*[^。]{8,}：/.exec(raw)
    return { ...item, text: cleanOptionText(tail ? raw.slice(0, tail.index + 1) : raw) }
  })
  if (!items.every((item) => item.text.length > 0 && item.text.length <= MAX_OPTION_LENGTH)) return null
  return {
    options: items.map((item, position) => ({
      code: item.code,
      label: item.kind === 'digit' ? String(item.code) : item.code.toUpperCase(),
      text: item.text,
      index: position,
    })),
    start: run.items[0].start,
  }
}

/** Build one question card from its header remainder and body lines. */
function buildQuestion(n, rest, lines) {
  const head = splitTitle(rest)
  const blockLines = [head.body, ...lines]

  let recommendation = ''
  let recommendationClosed = false
  const bodyLines = []
  let inRecommendation = false
  for (const line of blockLines) {
    if (recommendationClosed) continue
    const arrow = RECOMMEND.exec(line)
    if (!inRecommendation && arrow) {
      inRecommendation = true
      recommendation = arrow[1].trim()
      continue
    }
    if (inRecommendation) {
      if (SEPARATOR.test(line)) {
        recommendationClosed = true
        continue
      }
      const part = line.trim()
      if (!part) continue
      recommendation = recommendation ? `${recommendation}\n${part}` : part
      continue
    }
    bodyLines.push(line)
  }

  const lineOptions = extractOptions(bodyLines)
  let remaining = bodyLines
    .filter((_, index) => !lineOptions.used.has(index))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  // Some rounds recommend an option inside a paragraph ("…。 推荐 a，……" or a
  // "推荐 A，……" line of its own) instead of on a ➡️ line. Lift that tail out of
  // the body before the run is cut, or the last option would swallow it.
  if (!recommendation) {
    const marked = '(?:我|我们|个人)?\\s*(?:推荐|建议|suggested?|prefer)\\s*(?:[A-Za-z]|\\d{1,2})[\\s\\S]*'
    const onOwnLine = new RegExp(`(?:^|\\n)\\s*(${marked})$`, 'iu').exec(remaining)
    const inTail = new RegExp(`([。；;！!？?])\\s*(${marked})$`, 'iu').exec(remaining)
    if (onOwnLine) {
      recommendation = onOwnLine[1].trim()
      remaining = remaining.slice(0, onOwnLine.index).trim()
    } else if (inTail && inTail.index >= remaining.length * 0.25) {
      recommendation = inTail[2].trim()
      // Keep the sentence's own full stop; only the recommendation leaves.
      remaining = remaining.slice(0, inTail.index + inTail[1].length).trim()
    }
  }

  let options = lineOptions.options
  let text = remaining
  if (options.length < 2 && remaining) {
    const inline = inlineOptions(remaining)
    if (inline) {
      options = inline.options
      // The label that introduces the run ("选项：", "Options:") is not question
      // text, so it never reaches the card.
      const head = remaining.slice(0, inline.start).trim()
        .replace(/(?:^|\n)\s*(?:选项|options?)\s*[:：]\s*$/iu, '')
        .trim()
      text = head.replace(/[\s:：,，;；\-]+$/u, '')
    }
  }

  // "…痛点。是" — the sentence runs into the options; drop the dangling copula
  // only when it follows a full stop or semicolon.
  text = text.replace(/([。；;])\s*(?:是|为|有)\s*$/u, '$1')

  // Option-shaped lines without a usable run mean a half-written list: refuse it
  // rather than showing prose as an answer card.
  if (options.length === 0 && bodyLines.some((line) => optionLine(line) !== null)) return null

  if (options.length < 2 && text.length === 0) return null

  // Some interviewers badge the option itself ("…【推荐】") instead of writing a
  // recommendation line; strip the badge and let it mark the option.
  const badges = options.filter((option) => option.text.match(RECOMMENDED_BADGE) !== null)
  if (badges.length > 0) {
    for (const option of badges) {
      option.text = cleanOptionText(option.text.replace(RECOMMENDED_BADGE, '').replace(/\s{2,}/gu, ' '))
    }
    if (!recommendation) recommendation = `推荐 ${badges.map((option) => option.label).join(' / ')}`
  }

  // The title is part of the question the reader sees above the options, and it
  // is where models actually write the hint ("**Channels (select all that
  // apply)**"), so it counts for selection just like the body does.
  const selection = MULTI.test(`${head.title}\n${text}\n${lines.join('\n')}`) ? 'multi' : 'single'
  return {
    id: `q${n}`,
    n,
    title: head.title,
    body: text,
    recommendation: recommendation.trim(),
    selection,
    options,
  }
}

/**
 * Parse one assistant message into a round of answer cards.
 * @param {unknown} markdown - the message text.
 * @returns {{ questions: Array<object> } | null} the round, or null when the
 *   message does not carry a confident Grill Me round.
 */
export function parseRound(markdown) {
  if (typeof markdown !== 'string' || markdown.trim() === '') return null

  const lines = markdown.split(/\r?\n/)
  const headers = []
  let fenced = false
  for (let i = 0; i < lines.length; i += 1) {
    if (FENCE.test(lines[i])) {
      fenced = !fenced
      continue
    }
    if (fenced) continue
    const match = HEADER.exec(lines[i])
    if (match) headers.push({ n: Number(match[1]), rest: match[2], line: i, marked: MARKER.test(lines[i]) })
  }

  if (headers.length === 0 || headers.length > MAX_QUESTIONS) return null

  const questions = []
  for (let i = 0; i < headers.length; i += 1) {
    const from = headers[i].line + 1
    const to = i + 1 < headers.length ? headers[i + 1].line : lines.length
    const question = buildQuestion(headers[i].n, headers[i].rest, lines.slice(from, to))
    if (question) questions.push(question)
  }

  if (questions.length === 0) return null
  // A round without a single ❓ is still accepted when it is unmistakably a
  // questionnaire: several questions, each carrying a real choice run. That is
  // the "Q8. … 选项：a) …；b) …" shape, which the marker gate used to reject
  // wholesale. Prose that merely says "Q1." keeps failing closed.
  if (!headers.some((header) => header.marked)) {
    const withOptions = questions.filter((question) => question.options.length >= 2)
    if (questions.length < 2 || withOptions.length < 2) return null
  }
  return { questions }
}

/** Collapse a free-form answer onto one line. */
export function oneLine(text) {
  return String(text).replace(/\s*\n+\s*/g, ' ').trim()
}

/** The text one answer contributes for one question, or '' when unanswered. */
export function answerText(question, answer) {
  if (!answer || typeof answer !== 'object') return ''
  const custom = typeof answer.custom === 'string' ? oneLine(answer.custom) : ''
  if (custom) return custom
  const picked = Array.isArray(answer.picked) ? answer.picked : []
  const texts = picked
    .filter((index) => Number.isInteger(index) && question.options[index])
    .sort((left, right) => left - right)
    .map((index) => question.options[index].text)
  return texts.join(' / ')
}

/** Clause boundary after which a recommendation starts explaining itself. */
const EXPLANATION = /因为|由于|理由|原因|because|since/iu

/**
 * Which options the recommendation points at — "先 A，B 次之。" → ['a', 'b'].
 * A ranking ("A > B > C") marks only its first entry, and the explanatory tail
 * after "因为/由于/…" is ignored. Returns lowercase codes, matching `option.code`.
 */
export function recommendedOptions(question) {
  const text = question && typeof question.recommendation === 'string' ? question.recommendation : ''
  const options = question && Array.isArray(question.options) ? question.options : []
  if (!text || options.length === 0) return []
  const primary = text.split(EXPLANATION)[0].split(/[>＞]/u)[0]
  const found = []
  for (const option of options) {
    const code = String(option.code || option.label || '').toLowerCase()
    if (!code) continue
    const pattern = /^\d+$/.test(code)
      ? new RegExp(`(?<!\\d)${code}(?!\\d)`, 'u')
      : new RegExp(`(?<![A-Za-z])${code}(?![A-Za-z])`, 'iu')
    if (pattern.test(primary)) found.push(code)
  }
  return found
}

/** Whether at least one question in the round carries an answer. */
export function hasAnyAnswer(round, answers) {
  if (!round || !answers) return false
  return round.questions.some((question) => answerText(question, answers[question.id]) !== '')
}

/**
 * Serialize answers into the one user message the panel sends.
 * @param {{ questions: Array<object> } | null} round - the answered round.
 * @param {Record<string, { picked?: number[], custom?: string }>} answers - by question id.
 * @returns {string | null} the message, or null when nothing is answered.
 */
export function serializeAnswers(round, answers) {
  if (!round || !Array.isArray(round.questions)) return null
  const lines = ['Grill Me answers:']
  for (const question of round.questions) {
    const text = answerText(question, answers ? answers[question.id] : undefined)
    if (!text) continue
    const title = (question.title || '').trim() || `Question ${question.n}`
    lines.push(`Q${question.n}. ${title}: ${text}`)
  }
  return lines.length > 1 ? lines.join('\n') : null
}
