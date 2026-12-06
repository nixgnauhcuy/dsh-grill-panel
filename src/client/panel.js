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
/** Send receipts, keyed by session: `{ roundId, text }`. */
const sentRounds = new Map()
/** Round ids the user closed the panel on. */
const dismissedRounds = new Map()

const SENT_STORE_KEY = 'dsh-grill-panel.sent.v1'
let sentRestored = false

/** Restore the per-tab receipts once, so a reload cannot re-send a round. */
function restoreSent() {
  if (sentRestored) return
  sentRestored = true
  try {
    const storage = globalThis.sessionStorage
    const raw = storage ? storage.getItem(SENT_STORE_KEY) : null
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== 'object') return
    for (const [sessionId, value] of Object.entries(parsed)) {
      if (value && typeof value.roundId === 'string' && typeof value.text === 'string') {
        sentRounds.set(sessionId, {
          roundId: value.roundId,
          text: value.text,
          answers: value.answers && typeof value.answers === 'object' ? value.answers : null,
        })
      }
    }
  } catch {
    /* a blocked store only costs the restore */
  }
}

function sentFor(sessionId) {
  restoreSent()
  return sessionId ? sentRounds.get(sessionId) : undefined
}

function rememberSent(sessionId, receipt) {
  sentRounds.set(sessionId, receipt)
  try {
    const persisted = {}
    for (const [key, value] of sentRounds) persisted[key] = value
    if (globalThis.sessionStorage) globalThis.sessionStorage.setItem(SENT_STORE_KEY, JSON.stringify(persisted))
  } catch {
    /* the in-memory receipt still guards this tab */
  }
}

const T = {
  text: 'var(--dsw-alias-label-primary, #ececf1)',
  text2: 'var(--dsw-alias-label-secondary, #b9b9c3)',
  text3: 'var(--dsw-alias-label-tertiary, #8d8d97)',
  caption: 'var(--dsw-alias-label-tertiary, #8d8d97)',
  border: 'var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14))',
  borderSoft: 'var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.08))',
  borderStrong: 'var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.2))',
  selected: 'var(--dsw-alias-border-selected, #8ab4f8)',
  accent: 'var(--dsw-alias-state-business-primary, #8ab4f8)',
  hover: 'var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.06))',
  active: 'var(--dsw-alias-interactive-bg-active, rgba(255, 255, 255, 0.12))',
  track: 'var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.08))',
  card: 'var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.03)))',
  tile: 'var(--dsw-alias-card-tile-fill, var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.06)))',
  fill: 'var(--dsw-alias-button-primary-fill, #4c6ef5)',
  onFill: 'var(--dsw-alias-label-primary-foreground, #ffffff)',
  dimmed: 'var(--dsw-alias-button-primary-dimmed, rgba(127, 127, 127, 0.2))',
  error: 'var(--dsw-alias-label-error, #ff8a80)',
  radius: 'var(--dsw-radius-md, 8px)',
  radiusSm: 'var(--dsw-radius-sm, 6px)',
  radiusXs: 'var(--dsw-radius-xs, 5px)',
  layer: 'var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.03))',
}

const FS = 'var(--dsh-content-font-size, 13px)'
const FS_TITLE = `calc(${FS} + 0.5px)`
const FS_BODY = `max(10px, calc(${FS} - 0.5px))`
const FS_SMALL = `max(10px, calc(${FS} - 1px))`
const FS_META = `max(10px, calc(${FS} - 2px))`
const FS_MICRO = `max(10px, calc(${FS} - 3px))`

const S = {
  root: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, color: T.text, fontSize: FS, lineHeight: 1.55 },
  scroll: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '12px 12px 16px', display: 'flex', flexDirection: 'column', gap: 12 },
  head: { display: 'flex', flexDirection: 'column', gap: 8, padding: '0 2px' },
  headWrap: { flex: '0 0 auto', padding: '12px 12px 0' },
  headRow: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  headTitle: { fontSize: FS_META, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: T.text3 },
  headMeta: { fontSize: FS_META, color: T.text3, fontVariantNumeric: 'tabular-nums' },
  bar: { height: 4, borderRadius: 2, background: T.track, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 2, background: T.accent, transition: 'width 200ms ease' },
  card: { display: 'flex', flexDirection: 'column', gap: 8, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: 12, background: T.card },
  cardHead: { display: 'flex', gap: 8, alignItems: 'flex-start' },
  badge: { flex: '0 0 auto', width: 22, height: 22, borderRadius: 999, cornerShape: 'round', border: `1px solid ${T.border}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: FS_META, fontWeight: 700, color: T.text3, fontFamily: 'ui-monospace, monospace' },
  badgeActive: { flex: '0 0 auto', width: 22, height: 22, borderRadius: 999, cornerShape: 'round', border: `1px solid ${T.selected}`, color: T.accent, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: FS_META, fontWeight: 700, fontFamily: 'ui-monospace, monospace' },
  title: { flex: '1 1 auto', fontSize: FS_TITLE, fontWeight: 600, color: T.text, paddingTop: 1 },
  body: { whiteSpace: 'pre-wrap', color: T.text2, fontSize: FS_BODY, margin: 0 },
  recommendation: { display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: FS_SMALL, color: T.text2, margin: 0, padding: '6px 8px', borderRadius: T.radiusSm, background: T.tile, whiteSpace: 'pre-wrap' },
  recoArrow: { flex: '0 0 auto', color: T.accent, display: 'inline-flex', marginTop: 2 },
  options: { display: 'flex', flexDirection: 'column', gap: 8, margin: 0 },
  row: { display: 'flex', alignItems: 'flex-start', gap: 9, padding: '9px 10px', borderRadius: T.radiusSm, cursor: 'pointer', border: '1px solid transparent', background: 'transparent' },
  rowRecommended: {
    borderColor: T.selected,
    background: 'color-mix(in srgb, var(--dsw-alias-state-business-primary, #8ab4f8) 12%, transparent)',
  },
  rowSelected: {
    borderColor: T.selected,
    background: 'color-mix(in srgb, var(--dsw-alias-state-business-primary, #8ab4f8) 18%, transparent)',
  },
  rowSelectedHover: {
    background: 'color-mix(in srgb, var(--dsw-alias-state-business-primary, #8ab4f8) 26%, transparent)',
  },
  rowRecommendedHover: {
    background: 'color-mix(in srgb, var(--dsw-alias-state-business-primary, #8ab4f8) 18%, transparent)',
  },
  rowFocused: { outline: `2px solid ${T.selected}`, outlineOffset: 1 },
  chip: { flex: '0 0 auto', minWidth: 13, fontSize: FS_META, fontWeight: 600, fontFamily: 'ui-monospace, monospace', color: T.text3, marginTop: 2 },
  optionText: { flex: '1 1 auto', minWidth: 0, whiteSpace: 'pre-wrap', color: T.text2, fontSize: FS_BODY },
  optionTextSelected: { flex: '1 1 auto', minWidth: 0, whiteSpace: 'pre-wrap', color: T.text, fontSize: FS_BODY },
  pill: { flex: '0 0 auto', fontSize: FS_MICRO, padding: '1px 7px', borderRadius: 999, cornerShape: 'round', border: `1px solid ${T.border}`, color: T.text3, alignSelf: 'flex-start', marginTop: 1 },
  pillRecommended: { border: `1px solid ${T.selected}`, color: T.accent, fontWeight: 600 },
  textarea: { width: '100%', boxSizing: 'border-box', resize: 'vertical', minHeight: 42, padding: '8px 10px', borderRadius: T.radiusSm, border: `1px solid ${T.border}`, background: 'transparent', color: T.text, font: 'inherit', fontSize: FS_BODY },
  labelSmall: { display: 'block', fontSize: FS_META, color: T.text3, margin: '0 0 4px' },
  footer: { flex: '0 0 auto', borderTop: `1px solid ${T.border}`, padding: '10px 12px 12px', display: 'flex', flexDirection: 'column', gap: 8 },
  footerRow: { display: 'flex', gap: 10, alignItems: 'center' },
  button: { width: '100%', padding: '10px 12px', borderRadius: T.radius, border: 'none', background: T.fill, color: T.onFill, font: 'inherit', fontSize: FS, fontWeight: 600, cursor: 'pointer', transition: 'filter 120ms ease' },
  buttonDisabled: { width: '100%', padding: '10px 12px', borderRadius: T.radius, border: 'none', background: T.dimmed, color: T.text3, font: 'inherit', fontSize: FS, fontWeight: 600, cursor: 'not-allowed' },
  buttonHover: { filter: 'brightness(1.08)' },
  buttonPress: { filter: 'brightness(0.94)' },
  reason: { fontSize: FS_META, color: T.text2 },
  link: { flex: '0 0 auto', background: 'none', border: 'none', padding: '5px 4px', color: T.text3, font: 'inherit', fontSize: FS_META, cursor: 'pointer', textDecoration: 'underline' },
  hint: { flex: '1 1 auto', fontSize: FS_META, color: T.text3 },
  error: { color: T.error, fontSize: FS_SMALL, whiteSpace: 'pre-wrap' },
  sentTitle: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, fontSize: FS_BODY, fontWeight: 600, color: 'var(--dsw-alias-state-success-primary, #3fb950)' },
  sent: { fontFamily: 'ui-monospace, monospace', fontSize: FS_SMALL, whiteSpace: 'pre-wrap', background: T.track, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, padding: 8, color: T.text2 },
  empty: { padding: '26px 12px', color: T.text3, fontSize: FS_BODY, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 },
  emptyGlyph: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: T.text3, opacity: 0.55, marginBottom: 2 },
  emptyTitle: { fontWeight: 600, color: T.text, fontSize: FS },
  sentHint: { fontSize: FS_META, color: T.text3 },
  strong: { color: T.text, fontWeight: 600 },
  code: { fontFamily: 'ui-monospace, monospace', fontSize: 'max(10px, 0.92em)', padding: '1px 4px', borderRadius: 4, background: T.track, color: T.text },
  srOnly: { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', clipPath: 'inset(50%)', whiteSpace: 'nowrap', border: 0 },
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
  const sessionRef = react.useRef(sessionId)

  // The tab body stays mounted across sessions; never show the previous
  // session's round while the new projection is still being attached.
  if (sessionRef.current !== sessionId) {
    sessionRef.current = sessionId
    setState({ status: 'pending', round: null })
  }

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

/** A DOM-id-safe fragment for per-session/per-question ids. */
function idPart(value) {
  const text = String(value || '').replace(/[^a-zA-Z0-9_-]+/g, '')
  return text || 'x'
}

/** Render the inline Markdown the round body actually uses (`**bold**`, `code`). */
function inlineNodes(text, prefix) {
  const value = String(text || '')
  const pattern = /`([^`\n]+)`|\*\*([^*\n]+)\*\*/g
  const nodes = []
  let last = 0
  let match = pattern.exec(value)
  while (match) {
    if (match.index > last) nodes.push(value.slice(last, match.index))
    if (match[1] !== undefined) {
      nodes.push(h('code', { key: `${prefix}-code-${nodes.length}`, style: S.code }, match[1]))
    } else {
      nodes.push(h('strong', { key: `${prefix}-bold-${nodes.length}`, style: S.strong }, match[2]))
    }
    last = match.index + match[0].length
    match = pattern.exec(value)
  }
  if (last < value.length) nodes.push(value.slice(last))
  return nodes.length ? nodes : value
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
 * The sent-state tick, drawn on `currentColor` so the receipt picks its ink.
 * @param {{ size?: number }} props - rendered size.
 * @returns {import('react').ReactElement} the tick.
 */
function CheckGlyph(props) {
  const size = (props && props.size) || 13
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': 'true',
    style: { flex: '0 0 auto', display: 'block' },
  },
    h('path', {
      d: 'M3.2 8.4 6.3 11.5 12.8 4.8',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    }))
}

/**
 * The recommendation arrow, drawn on `currentColor`.
 * @param {{ size?: number }} props - rendered size.
 * @returns {import('react').ReactElement} the arrow.
 */
function ArrowGlyph(props) {
  const size = (props && props.size) || 12
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': 'true',
    style: { flex: '0 0 auto', display: 'block' },
  },
    h('path', {
      d: 'M2.6 8h10.2M9.2 4.3 12.9 8l-3.7 3.7',
      stroke: 'currentColor',
      strokeWidth: 1.6,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    }))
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
  const { option, checked, disabled, groupId, index, recommended, t, onSelect } = props
  const [hover, setHover] = react.useState(false)
  const [focused, setFocused] = react.useState(false)
  const base = checked
    ? { ...S.row, ...S.rowRecommended, ...S.rowSelected, ...(hover ? S.rowSelectedHover : null) }
    : recommended
      ? { ...S.row, ...S.rowRecommended, ...(hover ? S.rowRecommendedHover : null) }
      : (hover ? { ...S.row, background: T.hover } : S.row)
  const style = {
    ...(focused ? { ...base, ...S.rowFocused } : base),
    cursor: disabled ? 'default' : 'pointer',
  }
  return h('label', {
    style,
    htmlFor: `${groupId}-${index}`,
    onMouseEnter: () => setHover(true),
    onMouseLeave: () => setHover(false),
    onFocus: (event) => {
      let visible = true
      try {
        visible = typeof event.target.matches === 'function' ? event.target.matches(':focus-visible') : true
      } catch {
        visible = true
      }
      setFocused(visible)
    },
    onBlur: () => setFocused(false),
  },
    h('input', {
      id: `${groupId}-${index}`,
      // Every question takes several picks: the answer lists them in option
      // order and the interviewer reads the combination, so no question forces
      // the single-choice shape.
      type: 'checkbox',
      checked,
      disabled,
      style: { accentColor: T.accent, marginTop: 3, width: 14, height: 14, flex: '0 0 auto' },
      onChange: onSelect,
    }),
    h('span', { style: S.chip }, option.label),
    h('span', { style: checked ? S.optionTextSelected : S.optionText }, option.text),
    recommended ? h('span', { style: { ...S.pill, ...S.pillRecommended } }, t('recommended')) : null)
}

function QuestionCard(props) {
  const { question, answer, disabled, t, onPick, onCustom, scope } = props
  const picked = Array.isArray(answer && answer.picked) ? answer.picked : []
  const custom = answer && typeof answer.custom === 'string' ? answer.custom : ''
  const recommendation = (question.recommendation || '').trim()
  const recommendedCodes = new Set(recommendedOptions(question))
  const groupId = `grill-me-${idPart(scope)}-${idPart(question.id)}`
  const answered = picked.length > 0 || custom.trim().length > 0

  const rows = question.options.map((option, index) => h(OptionRow, {
    key: option.label,
    option,
    index,
    groupId,
    t,
    checked: picked.includes(index),
    disabled,
    recommended: recommendedCodes.has(String(option.code || option.label || '').toLowerCase()),
    onSelect: () => onPick(question, index),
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
    question.body ? h('div', { style: S.body }, inlineNodes(question.body, `${groupId}-body`)) : null,
    recommendation
      ? h('div', { style: S.recommendation },
        h('span', { style: S.recoArrow }, h(ArrowGlyph, { size: 12 })),
        h('span', { style: { flex: '1 1 auto', minWidth: 0 } }, inlineNodes(recommendation, `${groupId}-reco`)))
      : null,
    question.options.length
      ? h('div', {
        style: S.options,
        role: 'group',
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
  const roundKey = round ? `${sessionId || ''}:${round.roundId}` : null
  const roundKeyRef = react.useRef(roundKey)
  roundKeyRef.current = roundKey
  const [draft, setDraft] = react.useState({ key: null, byId: {} })
  const [phase, setPhase] = react.useState({ kind: 'idle' })
  const [autoOff, setAutoOff] = react.useState(() => (sessionId ? autoOffSessions.has(sessionId) : false))
  const [cta, setCta] = react.useState({ hover: false, press: false })
  const [announcement, setAnnouncement] = react.useState('')

  const byId = answersFor(round, draft.key === roundKey ? draft.byId : {})

  react.useEffect(() => {
    if (!roundKey) return
    setAnnouncement(t('loaded', round ? round.questions.length : 0))
  }, [roundKey])

  if (round && draft.key !== roundKey) {
    const sent = sentFor(sessionId)
    const restored = sent
      && sent.roundId === round.roundId
      && sent.answers
      && typeof sent.answers === 'object'
      ? sent.answers
      : {}
    setDraft({ key: roundKey, byId: restored })
    setPhase(sent && sent.roundId === round.roundId ? { kind: 'sent', text: sent.text } : { kind: 'idle' })
  }

  const sending = phase.kind === 'sending'
  const disabled = sending || phase.kind === 'sent'

  const setAnswers = (next) => {
    if (!round) return
    setDraft({ key: roundKey, byId: next })
  }

  const submit = (answers) => {
    if (!round || sending) return
    const text = serializeAnswers(round, answers)
    if (!text) return
    const submittedKey = roundKey
    const submittedRoundId = round.roundId
    setPhase({ kind: 'sending' })
    submitThroughSession(ctx, sessionId, text).then(() => {
      rememberSent(sessionId, { roundId: submittedRoundId, text, answers })
      if (roundKeyRef.current === submittedKey) {
        setPhase({ kind: 'sent', text })
        setAnnouncement(t('sent'))
      }
    }).catch((error) => {
      if (roundKeyRef.current !== submittedKey) return
      const message = String((error && error.message) || error || 'unknown error')
      setPhase({ kind: 'error', message })
    })
  }

  const pick = (question, index) => {
    const current = byId[question.id] || {}
    const picked = Array.isArray(current.picked) ? current.picked : []
    // Picking is additive on every question; clicking a picked option drops it.
    const nextPicked = picked.includes(index)
      ? picked.filter((value) => value !== index)
      : picked.concat([index])
    setAnswers({ ...byId, [question.id]: { picked: nextPicked, custom: '' } })
  }

  const typeCustom = (question, value) => {
    setAnswers({ ...byId, [question.id]: { picked: [], custom: value } })
  }

  const canSubmit = Boolean(round) && !disabled && hasAnyAnswer(round, byId)
  const showReason = !canSubmit && !sending && phase.kind !== 'sent'
  const reasonId = `grill-me-${idPart(roundKey || sessionId || 'panel')}-reason`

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
        h('span', { style: S.headMeta }, t('progress', answeredCount, total))),
      h('div', {
        style: S.bar,
        role: 'progressbar',
        'aria-label': t('progress', answeredCount, total),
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
      h('span', { style: S.emptyGlyph }, h(GrillGlyph, { size: 24 })),
      h('div', { style: S.emptyTitle }, t('emptyTitle')),
      h('div', null, t('emptyBody')))
  } else {
    content = round.questions.map((question) => h(QuestionCard, {
      key: question.id,
      question,
      answer: byId[question.id],
      disabled,
      t,
      scope: `${sessionId || ''}-${round.roundId}`,
      onPick: pick,
      onCustom: typeCustom,
      onSubmitShortcut: submitShortcut,
    }))
  }

  const footer = round
    ? h('div', { style: S.footer },
      phase.kind === 'error' ? h('div', { style: S.error, role: 'alert' }, `${t('errorPrefix')}${phase.message}`) : null,
      phase.kind === 'sent'
        ? h('div', null,
          h('div', { style: S.sentTitle }, h(CheckGlyph, { size: 13 }), h('span', null, t('sent'))),
          h('div', { style: S.sent }, phase.text),
          h('div', { style: { ...S.sentHint, marginTop: 6 } }, t('sentHint')))
        : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          showReason ? h('div', { style: S.reason, id: reasonId }, t('needAnswer')) : null,
          h('button', {
            type: 'button',
            style: canSubmit
              ? { ...S.button, ...(cta.hover ? S.buttonHover : null), ...(cta.press ? S.buttonPress : null) }
              : S.buttonDisabled,
            disabled: !canSubmit,
            'aria-describedby': showReason ? reasonId : undefined,
            onMouseEnter: () => setCta((state) => (state.hover ? state : { ...state, hover: true })),
            onMouseLeave: () => setCta({ hover: false, press: false }),
            onMouseDown: () => setCta((state) => ({ ...state, press: true })),
            onMouseUp: () => setCta((state) => ({ ...state, press: false })),
            onBlur: () => setCta({ hover: false, press: false }),
            onClick: () => submit(byId),
          }, phase.kind === 'sending' ? t('sending') : (phase.kind === 'error' ? t('retry') : t('submit'))),
          h('div', { style: S.footerRow },
            h('span', { style: S.hint }, autoOff ? t('offHint') : t('hint')),
            h('button', { type: 'button', style: S.link, onClick: toggleAuto }, autoOff ? t('turnOn') : t('turnOff')))))
    : null

  return h('div', { style: S.root },
    h('div', { style: S.srOnly, role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, announcement),
    header ? h('div', { style: S.headWrap }, header) : null,
    h('div', { style: S.scroll }, Array.isArray(content) ? content : content),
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
    const sent = sentFor(state.sessionId)
    if (!state.initialized) {
      state.initialized = true
      state.lastRoundId = round ? round.roundId : null
      if (round
        && seenRounds.get(state.sessionId) === round.roundId
        && (!sent || sent.roundId !== round.roundId)
        && dismissedRounds.get(state.sessionId) !== round.roundId) {
        openFor(ctx, state.sessionId)
      }
      return
    }
    if (!round || round.roundId === state.lastRoundId) return
    state.lastRoundId = round.roundId
    seenRounds.set(state.sessionId, round.roundId)
    if (autoOffSessions.has(state.sessionId)) return
    if (sent && sent.roundId === round.roundId) return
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
      // Keep the body mounted so drafts and the sent receipt survive tab switches.
      keepMounted: true,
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
