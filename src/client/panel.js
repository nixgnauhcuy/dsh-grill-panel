/**
 * Grill Me — Client half.
 *
 * Registers the `grill-me` right-sidebar tab type and renders the answer panel
 * from the `grillMe` session projection. Answers leave through the session's
 * conversation scope, never through the composer draft.
 *
 * Concatenated into `lib/client.js` by `scripts/build-client.mjs`: no imports,
 * no JSX, no module syntax beyond `export function` (stripped at build). React
 * and `h` come from the enclosing factory scope.
 */

const KIND = 'grill-me'
const SLOT_NAME = 'sidebar.right.pane.tab'
const TITLE_SLOT = 'sidebar.right.pane.tab.title'
const PROJECTION_KEY = 'grillMe'
const OPEN_TIMEOUT_MS = 2000
const OPEN_RETRY_MS = 50

/** Sessions whose auto-open was switched off by the user. */
const autoOffSessions = new Set()
/** Round ids this Client observed live (re-attach only needs its own memory). */
const seenRounds = new Map()
/** Round ids already answered and sent. */
const sentRounds = new Map()
/** Round ids the user closed the panel on. */
const dismissedRounds = new Map()

const T = {
  text: 'var(--dsw-alias-label-primary, #ececf1)',
  text2: 'var(--dsw-alias-label-secondary, #b9b9c3)',
  text3: 'var(--dsw-alias-label-tertiary, #8d8d97)',
  caption: 'var(--dsw-alias-label-tertiary, #8d8d97)',
  border: 'var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14))',
  borderSoft: 'var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.08))',
  borderStrong: 'var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.2))',
  selected: 'var(--dsw-alias-border-selected, #8ab4f8)',
  hover: 'var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.06))',
  active: 'var(--dsw-alias-interactive-bg-active, rgba(255, 255, 255, 0.12))',
  fill: 'var(--dsw-alias-button-primary-fill, #4c6ef5)',
  onFill: 'var(--dsw-alias-label-primary-foreground, #ffffff)',
  error: 'var(--dsw-alias-label-error, #ff8a80)',
  radius: 'var(--dsw-radius-md, 8px)',
  radiusSm: 'var(--dsw-radius-sm, 6px)',
  radiusXs: 'var(--dsw-radius-xs, 5px)',
  layer: 'var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.03))',
}

const S = {
  root: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, color: T.text, fontSize: 13, lineHeight: 1.55 },
  scroll: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '12px 12px 16px', display: 'flex', flexDirection: 'column', gap: 12 },
  head: { display: 'flex', flexDirection: 'column', gap: 8, padding: '0 2px' },
  headRow: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  headTitle: { fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: T.text3 },
  headMeta: { fontSize: 11, color: T.text3, fontVariantNumeric: 'tabular-nums' },
  bar: { height: 3, borderRadius: 2, background: T.hover, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 2, background: T.selected, transition: 'width 200ms ease' },
  card: { display: 'flex', flexDirection: 'column', gap: 8, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: 12, background: T.layer },
  cardHead: { display: 'flex', gap: 9, alignItems: 'flex-start' },
  badge: { flex: '0 0 auto', width: 22, height: 22, borderRadius: 999, border: `1px solid ${T.border}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: T.text3, fontFamily: 'ui-monospace, monospace' },
  badgeActive: { flex: '0 0 auto', width: 22, height: 22, borderRadius: 999, border: `1px solid ${T.selected}`, color: T.selected, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, fontFamily: 'ui-monospace, monospace' },
  title: { flex: '1 1 auto', fontSize: 13.5, fontWeight: 600, color: T.text, paddingTop: 1 },
  body: { whiteSpace: 'pre-wrap', color: T.text2, fontSize: 12.5, margin: 0 },
  recommendation: { display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 12, color: T.text2, margin: 0, padding: '6px 8px', borderRadius: T.radiusSm, background: T.hover },
  recoArrow: { flex: '0 0 auto', color: T.selected },
  options: { display: 'flex', flexDirection: 'column', gap: 6, margin: 0 },
  row: { display: 'flex', alignItems: 'flex-start', gap: 9, padding: '8px 10px', borderRadius: T.radiusSm, cursor: 'pointer', border: `1px solid ${T.borderSoft}`, background: 'transparent' },
  rowRecommended: {
    borderColor: T.selected,
    background: 'color-mix(in srgb, var(--dsw-alias-border-selected, #8ab4f8) 12%, transparent)',
  },
  rowSelected: { borderColor: T.selected, background: T.active },
  chip: { flex: '0 0 auto', minWidth: 13, fontSize: 11, fontWeight: 600, fontFamily: 'ui-monospace, monospace', color: T.text3, marginTop: 2 },
  optionText: { flex: '1 1 auto', whiteSpace: 'pre-wrap', color: T.text2, fontSize: 12.5 },
  optionTextSelected: { flex: '1 1 auto', whiteSpace: 'pre-wrap', color: T.text, fontSize: 12.5 },
  pill: { flex: '0 0 auto', fontSize: 10, padding: '1px 7px', borderRadius: 999, border: `1px solid ${T.border}`, color: T.text3, alignSelf: 'flex-start', marginTop: 1 },
  pillRecommended: { border: `1px solid ${T.selected}`, color: T.selected, fontWeight: 600 },
  textarea: { width: '100%', boxSizing: 'border-box', resize: 'vertical', minHeight: 42, padding: '7px 9px', borderRadius: T.radiusSm, border: `1px solid ${T.border}`, background: 'transparent', color: T.text, font: 'inherit', fontSize: 12.5 },
  labelSmall: { display: 'block', fontSize: 11, color: T.text3, margin: '2px 0 5px' },
  footer: { flex: '0 0 auto', borderTop: `1px solid ${T.border}`, padding: '10px 12px 12px', display: 'flex', flexDirection: 'column', gap: 8 },
  footerRow: { display: 'flex', gap: 10, alignItems: 'center' },
  button: { width: '100%', padding: '9px 12px', borderRadius: T.radius, border: 'none', background: T.fill, color: T.onFill, font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
  buttonDisabled: { width: '100%', padding: '9px 12px', borderRadius: T.radius, border: 'none', background: T.active, color: T.text3, font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'not-allowed' },
  link: { flex: '0 0 auto', background: 'none', border: 'none', padding: 0, color: T.text3, font: 'inherit', fontSize: 11, cursor: 'pointer', textDecoration: 'underline' },
  hint: { flex: '1 1 auto', fontSize: 11, color: T.text3 },
  error: { color: T.error, fontSize: 12, whiteSpace: 'pre-wrap' },
  sentTitle: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, fontSize: 12.5, fontWeight: 600, color: 'var(--dsw-alias-state-success-primary, #3fb950)' },
  sent: { fontFamily: 'ui-monospace, monospace', fontSize: 12, whiteSpace: 'pre-wrap', background: T.layer, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, padding: 8, color: T.text2 },
  empty: { padding: '26px 12px', color: T.text3, fontSize: 12.5, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 },
  emptyGlyph: { fontSize: 22, lineHeight: 1, opacity: 0.55, marginBottom: 2 },
  emptyTitle: { fontWeight: 600, color: T.text, fontSize: 13 },
  sentHint: { fontSize: 11, color: T.text3 },
  tabTitle: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 },
}

// ---------------------------------------------------------------- services

function service(ctx, name) {
  try {
    return ctx.get(name)
  } catch {
    return undefined
  }
}

function snapshotOf(observable, fallback) {
  if (!observable) return fallback
  try {
    if (typeof observable.getSnapshot === 'function') return observable.getSnapshot()
    if (typeof observable.value !== 'undefined') return observable.value
    if (typeof observable.getValue === 'function') return observable.getValue()
  } catch {
    return fallback
  }
  return fallback
}

function watch(observable, listener) {
  if (!observable || typeof observable.subscribe !== 'function') return () => {}
  try {
    const handle = observable.subscribe(listener)
    if (typeof handle === 'function') return handle
    if (handle && typeof handle.unsubscribe === 'function') return () => handle.unsubscribe()
  } catch {
    /* an unreadable observable must not break the panel */
  }
  return () => {}
}

function sessionFace(ctx, sessionId) {
  if (!sessionId) return undefined
  const sessions = service(ctx, 'sessions')
  if (!sessions) return undefined
  try {
    if (typeof sessions.scope === 'function') {
      const scope = sessions.scope(sessionId)
      if (scope && typeof sessions.sessionOf === 'function') {
        const face = sessions.sessionOf(scope)
        if (face) return face
      }
    }
    if (typeof sessions.binding === 'function') {
      const binding = sessions.binding(sessionId)
      if (binding && binding.session) return binding.session
    }
  } catch {
    /* treat as not mounted yet */
  }
  return undefined
}

function projectionFace(ctx, sessionId) {
  const face = sessionFace(ctx, sessionId)
  if (!face || !face.projections || typeof face.projections.faceOf !== 'function') return undefined
  try {
    return face.projections.faceOf(PROJECTION_KEY)
  } catch {
    return undefined
  }
}

/** Read the round out of the projection snapshot: `{ status, round }`. */
function readRound(ctx, sessionId) {
  const observable = projectionFace(ctx, sessionId)
  if (!observable) return { status: 'pending', round: null }
  const raw = snapshotOf(observable, undefined)
  if (raw === undefined || raw === null) return { status: 'ready', round: null }
  let value = raw
  if (typeof raw === 'object' && raw !== null && 'value' in raw && (('ver' in raw) || ('seq' in raw))) value = raw.value
  if (typeof value !== 'object' || value === null) return { status: 'ready', round: null }
  const round = value.round
  if (typeof round !== 'object' || round === null || !Array.isArray(round.questions)) return { status: 'ready', round: null }
  return { status: 'ready', round }
}

/** Send one answer batch through the session's conversation scope. */
async function submitThroughSession(ctx, sessionId, text) {
  const sessions = service(ctx, 'sessions')
  if (!sessions) throw new Error('session service unavailable')
  const senders = []
  try {
    if (typeof sessions.scope === 'function') {
      const scope = sessions.scope(sessionId)
      if (scope) senders.push(scope.conversation, typeof scope.get === 'function' ? scope.get('conversation') : undefined)
    }
  } catch {
    /* fall through to the binding path */
  }
  try {
    if (typeof sessions.binding === 'function') {
      const binding = sessions.binding(sessionId)
      if (binding) senders.push(binding.conversation, typeof binding.get === 'function' ? binding.get('conversation') : undefined)
    }
  } catch {
    /* ignore */
  }
  for (const conversation of senders) {
    if (conversation && typeof conversation.send === 'function') {
      await conversation.send(text)
      return
    }
  }
  // Last resort: the session face itself. Same prompt API, `queue` mode, still
  // without touching the composer draft.
  const face = sessionFace(ctx, sessionId)
  if (face && typeof face.prompt === 'function') {
    const result = await face.prompt([{ type: 'text', text }], 'queue')
    if (result && result.ok === false) {
      const code = result.error && result.error.code ? result.error.code : 'unknown'
      throw new Error(`the session refused the message (${code})`)
    }
    return
  }
  throw new Error('this session is not mounted; cannot deliver the answers')
}

function languageOf(ctx) {
  const locale = service(ctx, 'locale')
  const candidates = []
  if (locale && typeof locale === 'object') {
    for (const key of ['current', 'locale', 'lang', 'language', 'langCode']) {
      if (typeof locale[key] === 'string') candidates.push(locale[key])
      if (typeof locale[key] === 'function') {
        try {
          const value = locale[key]()
          if (typeof value === 'string') candidates.push(value)
        } catch {
          /* ignore */
        }
      }
    }
  }
  try {
    if (typeof document !== 'undefined' && document.documentElement && typeof document.documentElement.lang === 'string') {
      candidates.push(document.documentElement.lang)
    }
  } catch {
    /* ignore */
  }
  for (const candidate of candidates) {
    if (/^zh/i.test(candidate)) return 'zh'
  }
  return 'en'
}

function makeT(ctx) {
  const table = (typeof STRINGS === 'object' && STRINGS && STRINGS[languageOf(ctx)]) || (typeof STRINGS === 'object' && STRINGS && STRINGS.en) || {}
  const fallback = (typeof STRINGS === 'object' && STRINGS && STRINGS.en) || {}
  return (key, ...args) => {
    const value = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : fallback[key]
    if (typeof value === 'function') return value(...args)
    if (typeof value !== 'string') return key
    return value.replace(/\{(\w+)\}/g, (match, name) => {
      if (name === 'n' && args.length > 0) return String(args[0])
      const index = Number(name)
      if (Number.isInteger(index) && index >= 0 && index < args.length) return String(args[index])
      return match
    })
  }
}

// ---------------------------------------------------------------- opening

const opening = new Set()

/** Open (or reveal) the panel for one session, retrying while the host settles. */
function openFor(ctx, sessionId) {
  if (!sessionId || opening.has(sessionId)) return
  opening.add(sessionId)
  const deadline = Date.now() + OPEN_TIMEOUT_MS

  const attempt = () => {
    const release = () => opening.delete(sessionId)
    try {
      const tabs = service(ctx, 'sidebarRightTabs')
      const right = service(ctx, 'sidebarRight')
      const slots = service(ctx, 'slots')
      if (!tabs || !right || !slots || typeof tabs.get !== 'function') return retry()
      if (!tabs.get(KIND)) return retry()
      const mounted = snapshotOf(right.mounted, undefined)
      if (mounted !== sessionId) return retry()
      if (typeof slots.entriesOfSlot === 'function') {
        const declared = slots.entriesOfSlot(SLOT_NAME).some((entry) => entry && entry.options && entry.options.key === KIND)
        if (!declared) return retry()
      }
      const open = snapshotOf(right.openTabs, [])
      const existing = Array.isArray(open) ? open.find((row) => row && row.sessionId === sessionId && row.kind === KIND) : undefined
      if (existing) {
        if (typeof right.focus === 'function') right.focus(existing.tabId || existing.id)
      } else if (typeof right.openTab === 'function') {
        right.openTab(KIND, { revealIfOpened: false })
      }
      release()
      return
    } catch {
      return retry()
    }
  }

  const retry = () => {
    if (Date.now() > deadline) {
      opening.delete(sessionId)
      return
    }
    setTimeout(attempt, OPEN_RETRY_MS)
  }

  attempt()
}

// ---------------------------------------------------------------- React

function useRound(ctx, sessionId) {
  const [state, setState] = react.useState(() => ({ status: 'pending', round: null }))

  react.useEffect(() => {
    if (!sessionId) return undefined
    let disposed = false
    let timer = null
    let off = () => {}
    let tries = 0

    const read = () => {
      if (disposed) return
      const next = readRound(ctx, sessionId)
      setState((previous) => (previous.status === next.status && previous.round === next.round ? previous : next))
    }

    const attach = () => {
      const observable = projectionFace(ctx, sessionId)
      if (!observable) return false
      off = watch(observable, read)
      read()
      return true
    }

    const refresh = () => {
      const sessions = service(ctx, 'sessions')
      if (sessions && typeof sessions.refreshProjections === 'function') {
        Promise.resolve()
          .then(() => sessions.refreshProjections(sessionId))
          .then(read)
          .catch(() => {})
      }
    }

    const tick = () => {
      if (disposed) return
      if (attach()) {
        refresh()
        return
      }
      tries += 1
      if (tries < 20) timer = setTimeout(tick, 100)
    }

    tick()
    return () => {
      disposed = true
      if (timer) clearTimeout(timer)
      off()
    }
  }, [ctx, sessionId])

  return state
}

function answersFor(round, byId) {
  return round ? byId : {}
}

function autoSubmits(round, question) {
  return round.questions.length === 1 && question.selection === 'single' && question.options.length >= 2
}

// ---------------------------------------------------------------- glyphs

/**
 * The chip glyph: a question mark drawn on `currentColor`, so the tab strip
 * picks its own ink.
 * @param {{ size?: number, className?: string }} props - rendered size and class.
 * @returns {import('react').ReactElement} the glyph.
 */
function GrillGlyph(props) {
  const size = (props && props.size) || 13
  const className = props && props.className
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': 'true',
    className,
    style: { flex: '0 0 auto', display: 'block' },
  },
    h('path', {
      d: 'M5.9 6.2C5.9 4.9 6.8 4 8 4s2.1.9 2.1 2.1c0 1-.6 1.6-1.4 2-.8.4-1.2.9-1.2 1.7v.4',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    }),
    h('circle', { cx: 7.9, cy: 12.1, r: 0.95, fill: 'currentColor' }))
}

/**
 * The tab chip's title: the glyph followed by the tab's own title. Registered
 * under `sidebar.right.pane.tab.title`, which the host seat renders inside the
 * chip instead of the plain string.
 * @param {{ useTabInfo?: () => { tab?: { title?: string } } }} props - the injected tab hook.
 * @returns {import('react').ReactElement} the chip content.
 */
function TabTitle(props) {
  let title = 'Grill Me'
  try {
    const info = props && typeof props.useTabInfo === 'function' ? props.useTabInfo() : null
    if (info && info.tab && typeof info.tab.title === 'string' && info.tab.title) title = info.tab.title
  } catch {
    /* the chip falls back to the plain title */
  }
  return h('span', { style: S.tabTitle },
    h(GrillGlyph, { size: 13 }),
    h('span', null, title))
}

function OptionRow(props) {
  const { option, checked, disabled, selection, groupId, index, recommended, t, onSelect } = props
  const [hover, setHover] = react.useState(false)
  const style = checked
    ? { ...S.row, ...S.rowRecommended, ...S.rowSelected }
    : recommended
      ? { ...S.row, ...S.rowRecommended, ...(hover ? { background: T.hover } : null) }
      : (hover ? { ...S.row, background: T.hover } : S.row)
  return h('label', {
    style,
    htmlFor: `${groupId}-${index}`,
    onMouseEnter: () => setHover(true),
    onMouseLeave: () => setHover(false),
  },
    h('input', {
      id: `${groupId}-${index}`,
      type: selection === 'multi' ? 'checkbox' : 'radio',
      name: groupId,
      checked,
      disabled,
      style: { accentColor: T.selected, marginTop: 3, width: 14, height: 14, flex: '0 0 auto' },
      onChange: onSelect,
    }),
    h('span', { style: S.chip }, option.label),
    h('span', { style: checked ? S.optionTextSelected : S.optionText }, option.text),
    recommended ? h('span', { style: { ...S.pill, ...S.pillRecommended } }, t('recommended')) : null)
}

function QuestionCard(props) {
  const { question, answer, disabled, t, onPick, onCustom, onAutoSubmit } = props
  const picked = Array.isArray(answer && answer.picked) ? answer.picked : []
  const custom = (answer && answer.custom) || ''
  const recommendation = (question.recommendation || '').trim()
  const recommendedCodes = new Set(recommendedOptions(question))
  const groupId = `grill-me-${question.id}`
  const answered = picked.length > 0 || custom.trim().length > 0

  const rows = question.options.map((option, index) => h(OptionRow, {
    key: option.label,
    option,
    index,
    groupId,
    t,
    checked: picked.includes(index),
    disabled,
    selection: question.selection,
    recommended: recommendedCodes.has(String(option.code || option.label || '').toLowerCase()),
    onSelect: () => {
      onPick(question, index)
      if (onAutoSubmit) onAutoSubmit(question, index)
    },
  }))

  const customField = h('div', { key: 'custom' },
    question.options.length ? h('label', { style: S.labelSmall, htmlFor: `${groupId}-custom` }, t('custom')) : null,
    h('textarea', {
      id: `${groupId}-custom`,
      value: custom,
      rows: 2,
      disabled,
      placeholder: t('customPlaceholder'),
      style: S.textarea,
      'aria-label': t('custom'),
      onChange: (event) => onCustom(question, event.target.value),
      onKeyDown: (event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          if (typeof props.onSubmitShortcut === 'function') props.onSubmitShortcut()
        }
      },
    }))

  return h('div', { style: S.card },
    h('div', { style: S.cardHead },
      h('span', { style: answered ? S.badgeActive : S.badge }, String(question.n)),
      h('span', { style: S.title, id: `${groupId}-title` }, question.title || '')),
    question.body ? h('div', { style: S.body }, question.body) : null,
    recommendation
      ? h('div', { style: S.recommendation },
        h('span', { style: S.recoArrow }, '\u2192'),
        h('span', null, recommendation))
      : null,
    question.options.length
      ? h('div', {
        style: S.options,
        role: question.selection === 'multi' ? 'group' : 'radiogroup',
        'aria-labelledby': `${groupId}-title`,
      }, rows)
      : null,
    customField)
}

function Panel(props) {
  const { ctx, sessionId } = props
  const t = makeT(ctx)
  const reading = useRound(ctx, sessionId)
  const round = reading.round
  const [draft, setDraft] = react.useState({ roundId: null, byId: {} })
  const [phase, setPhase] = react.useState({ kind: 'idle' })
  const [autoOff, setAutoOff] = react.useState(() => (sessionId ? autoOffSessions.has(sessionId) : false))

  const byId = answersFor(round, draft.roundId === (round && round.roundId) ? draft.byId : {})

  if (round && draft.roundId !== round.roundId) {
    setDraft({ roundId: round.roundId, byId: {} })
    setPhase({ kind: 'idle' })
  }

  const sending = phase.kind === 'sending'
  const disabled = sending || phase.kind === 'sent'

  const setAnswers = (next) => {
    if (!round) return
    setDraft({ roundId: round.roundId, byId: next })
  }

  const submit = (answers) => {
    if (!round || sending) return
    const text = serializeAnswers(round, answers)
    if (!text) return
    setPhase({ kind: 'sending' })
    submitThroughSession(ctx, sessionId, text).then(() => {
      sentRounds.set(sessionId, round.roundId)
      setPhase({ kind: 'sent', text })
    }).catch((error) => {
      const message = String((error && error.message) || error || 'unknown error')
      setPhase({ kind: 'error', message })
    })
  }

  const pick = (question, index) => {
    const current = byId[question.id] || {}
    const picked = Array.isArray(current.picked) ? current.picked : []
    const nextPicked = question.selection === 'multi'
      ? (picked.includes(index) ? picked.filter((value) => value !== index) : picked.concat([index]))
      : [index]
    setAnswers({ ...byId, [question.id]: { picked: nextPicked, custom: '' } })
  }

  const typeCustom = (question, value) => {
    setAnswers({ ...byId, [question.id]: { picked: [], custom: value } })
  }

  const canSubmit = Boolean(round) && !disabled && hasAnyAnswer(round, byId)

  const submitShortcut = () => {
    if (canSubmit) submit(byId)
  }

  const toggleAuto = () => {
    if (!sessionId) return
    if (autoOff) autoOffSessions.delete(sessionId)
    else autoOffSessions.add(sessionId)
    setAutoOff(!autoOff)
  }

  const total = round ? round.questions.length : 0
  const answeredCount = round
    ? round.questions.filter((question) => {
      const answer = byId[question.id]
      if (!answer) return false
      return (Array.isArray(answer.picked) && answer.picked.length > 0)
        || String(answer.custom || '').trim().length > 0
    }).length
    : 0
  const header = round
    ? h('div', { style: S.head },
      h('div', { style: S.headRow },
        h('span', { style: S.headTitle }, t('title')),
        h('span', { style: S.headMeta }, `${t('progress', answeredCount, total)} · ${t('count', total)}`)),
      h('div', {
        style: S.bar,
        role: 'progressbar',
        'aria-valuemin': 0,
        'aria-valuemax': total,
        'aria-valuenow': answeredCount,
      }, h('div', { style: { ...S.barFill, width: `${total ? Math.round((answeredCount / total) * 100) : 0}%` } })))
    : null

  let content
  if (!sessionId) {
    content = h('div', { style: S.empty }, t('pending'))
  } else if (reading.status === 'pending' && !round) {
    content = h('div', { style: S.empty }, t('pending'))
  } else if (!round) {
    content = h('div', { style: S.empty },
      h('span', { style: S.emptyGlyph }, '\u2753'),
      h('div', { style: S.emptyTitle }, t('emptyTitle')),
      h('div', null, t('emptyBody')))
  } else {
    content = round.questions.map((question) => h(QuestionCard, {
      key: question.id,
      question,
      answer: byId[question.id],
      disabled,
      t,
      onPick: pick,
      onCustom: typeCustom,
      onSubmitShortcut: submitShortcut,
      onAutoSubmit: (targetQuestion, index) => {
        if (!autoSubmits(round, targetQuestion) || sending) return
        submit({ ...byId, [targetQuestion.id]: { picked: [index], custom: '' } })
      },
    }))
  }

  const footer = round
    ? h('div', { style: S.footer },
      phase.kind === 'error' ? h('div', { style: S.error, role: 'alert' }, `${t('errorPrefix')}${phase.message}`) : null,
      phase.kind === 'sent'
        ? h('div', null,
          h('div', { style: S.sentTitle }, h('span', null, '\u2713'), h('span', null, t('sent'))),
          h('div', { style: S.sent }, phase.text),
          h('div', { style: { ...S.sentHint, marginTop: 6 } }, t('hint')))
        : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          h('button', {
            type: 'button',
            style: canSubmit ? S.button : S.buttonDisabled,
            disabled: !canSubmit,
            onClick: () => submit(byId),
          }, phase.kind === 'sending' ? t('sending') : (phase.kind === 'error' ? t('retry') : t('submit'))),
          h('div', { style: S.footerRow },
            h('span', { style: S.hint }, autoOff ? t('offHint') : t('hint')),
            h('button', { type: 'button', style: S.link, onClick: toggleAuto }, autoOff ? t('turnOn') : t('turnOff')))))
    : null

  return h('div', { style: S.root },
    h('div', { style: S.scroll },
      header,
      Array.isArray(content) ? content : content),
    footer)
}

// ---------------------------------------------------------------- lifecycle

function pickSessionId(props) {
  if (!props || typeof props !== 'object') return null
  const direct = props.sessionId
    || (props.session && (props.session.sessionId || props.session.id))
    || (props.tab && (props.tab.sessionId || (props.tab.record && props.tab.record.sessionId)))
  return typeof direct === 'string' ? direct : null
}

/** Watch the on-screen session and open the panel when a new round lands. */
function startTracker(ctx) {
  const right = service(ctx, 'sidebarRight')
  const mounted = right && right.mounted
  if (!mounted || typeof mounted.subscribe !== 'function' || typeof mounted.getSnapshot !== 'function') {
    return () => {}
  }

  let current = null

  const evaluate = () => {
    const state = current
    if (!state) return
    const { round } = readRound(ctx, state.sessionId)
    if (!state.initialized) {
      state.initialized = true
      state.lastRoundId = round ? round.roundId : null
      if (round
        && seenRounds.get(state.sessionId) === round.roundId
        && sentRounds.get(state.sessionId) !== round.roundId
        && dismissedRounds.get(state.sessionId) !== round.roundId) {
        openFor(ctx, state.sessionId)
      }
      return
    }
    if (!round || round.roundId === state.lastRoundId) return
    state.lastRoundId = round.roundId
    seenRounds.set(state.sessionId, round.roundId)
    if (autoOffSessions.has(state.sessionId)) return
    if (sentRounds.get(state.sessionId) === round.roundId) return
    if (dismissedRounds.get(state.sessionId) === round.roundId) return
    openFor(ctx, state.sessionId)
  }

  const detach = () => {
    if (current && current.off) current.off()
    current = null
  }

  const track = (sessionId) => {
    if (!sessionId) return
    const observable = projectionFace(ctx, sessionId)
    if (!observable) return
    current = { sessionId, off: watch(observable, evaluate), initialized: false, lastRoundId: null }
    const sessions = service(ctx, 'sessions')
    if (sessions && typeof sessions.refreshProjections === 'function') {
      Promise.resolve().then(() => sessions.refreshProjections(sessionId)).catch(() => {})
    }
    evaluate()
  }

  const offMounted = watch(mounted, () => {
    const sessionId = snapshotOf(mounted, undefined)
    if (current && current.sessionId === sessionId) return
    detach()
    track(sessionId)
  })

  const initial = snapshotOf(mounted, undefined)
  if (initial) track(initial)

  return () => {
    offMounted()
    detach()
  }
}

/**
 * Register the tab type, its body, and the round tracker; every registration is
 * an effect on this plugin's fiber.
 * @param ctx - the Client plugin context.
 */
export function apply(ctx) {
  ctx.inject(['sidebarRightTabs', 'sidebarRight', 'slots'], (injected) => {
    const disposers = []

    const definition = {
      id: KIND,
      kind: KIND,
      multiple: false,
      keepMounted: false,
      title: () => 'Grill Me',
    }
    let typeDisposer
    try {
      typeDisposer = injected.sidebarRightTabs.register({
        ...definition,
        guide: [{
          id: KIND,
          order: 900,
          title: () => 'Grill Me',
          description: () => 'Answer the current Grill Me round',
          icon: GrillGlyph,
        }],
      })
    } catch {
      typeDisposer = injected.sidebarRightTabs.register(definition)
    }
    if (typeDisposer) disposers.push(typeDisposer)

    const Body = (props) => {
      const info = props && props.hooks && typeof props.hooks.tabInfo === 'function' ? props.hooks.tabInfo() : null
      const right = service(ctx, 'sidebarRight')
      const sessionId = pickSessionId(props) || pickSessionId(info) || snapshotOf(right && right.mounted, null)
      return h(Panel, { ctx, sessionId, info })
    }
    Body.displayName = 'GrillMePanel'

    const bodyDisposer = injected.slots.register({ name: SLOT_NAME, key: KIND }, Body)
    if (bodyDisposer) disposers.push(bodyDisposer)

    const titleDisposer = registerTitleSeat(injected)
    if (titleDisposer) disposers.push(titleDisposer)

    const closeDisposer = registerCloseHandler(injected, ctx)
    if (closeDisposer) disposers.push(closeDisposer)

    disposers.push(startTracker(ctx))

    return () => {
      for (const dispose of disposers) {
        try {
          if (typeof dispose === 'function') dispose()
        } catch {
          /* a failed teardown must not break the rest */
        }
      }
    }
  })
}

function registerTitleSeat(injected) {
  try {
    const disposer = injected.slots.register({ name: TITLE_SLOT, key: KIND }, TabTitle)
    return typeof disposer === 'function' ? disposer : null
  } catch {
    /* an older host without the title seat keeps the plain string title */
    return null
  }
}

function registerCloseHandler(injected, ctx) {
  const right = injected.sidebarRight
  if (!right || typeof right.registerCloseHandler !== 'function') return null
  try {
    return right.registerCloseHandler(KIND, (...args) => {
      try {
        const record = args.find((value) => value && typeof value === 'object')
        const direct = args.find((value) => typeof value === 'string')
        const sessionId = (record && (record.sessionId || (record.record && record.record.sessionId))) || direct
        if (!sessionId) return
        const { round } = readRound(ctx, sessionId)
        if (!round) return
        dismissedRounds.set(sessionId, round.roundId)
      } catch {
        /* bookkeeping only: a throw would veto the host's close */
      }
    })
  } catch {
    return null
  }
}
