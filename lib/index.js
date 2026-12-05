/**
 * Grill Me — Host half.
 *
 * Reads committed session events and publishes the current Grill Me round as the
 * `grillMe` session projection, so the Client panel never re-derives it from the
 * rendering tree. The fold is pure and returns the previous state reference for
 * every event it does not use (the change-feed contract).
 *
 * @module dsh-grill-panel
 */

import { GRILLING_SKILLS, parseRound } from './shared/round.js'
import { assistantText, skillNameFromToolCall, skillNameFromUserMessage } from './shared/arming.js'

/** Cordis plugin name. */
export const name = 'grill-me'

/** The projection registry is the whole plugin; without it the fiber stays pending. */
export const inject = ['sessionProjections']

const PROJECTION_KEY = 'grillMe'

function emptyState() {
  return { armed: false, round: null }
}

/** Validate persisted state before it seeds a fold. */
function parseState(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('grillMe: persisted state must be an object')
  }
  const round = value.round
  if (round !== null && (typeof round !== 'object' || typeof round.roundId !== 'string' || !Array.isArray(round.questions))) {
    throw new Error('grillMe: persisted round is malformed')
  }
  return { armed: value.armed === true, round: round === null ? null : round }
}

/** Validate the wire payload before it leaves the Host. */
function parseView(value) {
  if (typeof value !== 'object' || value === null || typeof value.armed !== 'boolean' || !('round' in value)) {
    throw new Error('grillMe: wire view is malformed')
  }
  return value
}

/** Fold one committed event into the projection state. */
function fold(state, event) {
  if (typeof event !== 'object' || event === null) return state
  const data = typeof event.data === 'object' && event.data !== null ? event.data : {}

  switch (event.type) {
    case 'tool/call': {
      const skill = skillNameFromToolCall(data.name, data.arguments)
      if (skill === null) return state
      const armed = GRILLING_SKILLS.includes(skill)
      return armed === state.armed ? state : { ...state, armed }
    }
    case 'user/message': {
      const skill = skillNameFromUserMessage(data)
      if (skill === null) return state
      const armed = GRILLING_SKILLS.includes(skill)
      return armed === state.armed ? state : { ...state, armed }
    }
    case 'assistant/message': {
      if (!state.armed || data.interrupted === true) return state
      const text = assistantText(data.message)
      if (!text) return state
      const parsed = parseRound(text)
      if (parsed === null) return state
      const round = {
        roundId: `t${data.turn}s${data.step}`,
        turn: typeof data.turn === 'number' ? data.turn : 0,
        step: typeof data.step === 'number' ? data.step : 0,
        questions: parsed.questions,
      }
      return { ...state, round }
    }
    default:
      return state
  }
}

/**
 * Register the `grillMe` unit; the registration is an effect on this plugin's
 * fiber, so unloading the plugin removes the key.
 * @param ctx - registrant context carrying the projection registry.
 */
export async function apply(ctx) {
  await ctx.sessionProjections.register({
    key: PROJECTION_KEY,
    stateVersion: 1,
    stateSchema: { parse: parseState },
    init: () => emptyState(),
    apply: fold,
    wire: {
      viewSchema: { parse: parseView },
      view: (state) => state,
    },
  })
}
