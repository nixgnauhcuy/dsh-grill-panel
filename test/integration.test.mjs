import { test } from 'node:test'
import assert from 'node:assert/strict'

import { apply, inject, name as pluginName } from '../src/index.js'

/** Minimal stand-in for the registrant context the Host plugin asks for. */
function fakeContext() {
  const registered = []
  const ctx = {
    sessionProjections: {
      register: async (definition) => {
        registered.push(definition)
        return { stateOf: () => undefined, dispose() {} }
      },
    },
    get(serviceName) {
      return this[serviceName]
    },
  }
  return { ctx, registered }
}

function toolCall(skill, turn = 1, step = 1) {
  return {
    type: 'tool/call',
    data: { turn, step, callId: `call-${turn}-${step}`, name: 'skill', arguments: JSON.stringify({ name: skill }) },
  }
}

function assistantMessage(text, turn = 1, step = 1, extra = {}) {
  return {
    type: 'assistant/message',
    data: { turn, step, message: { content: text }, stream: [], ...extra },
  }
}

const ROUND_ONE = [
  '❓ **Q1** - **Transport**: Which transport?',
  '',
  '- **A**: stdio',
  '- **B**: SSE',
  '',
  '➡️ A: it exists already.',
].join('\n')

const ROUND_TWO = [
  '❓ **Q1** - **Rollout**: When?',
  '',
  '- **A**: now',
  '- **B**: later',
  '',
  '➡️ B.',
].join('\n')

test('registers a versioned projection under the grillMe key', async () => {
  const { ctx, registered } = fakeContext()
  assert.equal(pluginName, 'grill-me')
  assert.deepEqual([...inject], ['sessionProjections'])

  await apply(ctx)

  assert.equal(registered.length, 1)
  const definition = registered[0]
  assert.equal(definition.key, 'grillMe')
  assert.equal(definition.stateVersion, 1)
  assert.equal(typeof definition.init, 'function')
  assert.equal(typeof definition.apply, 'function')
  assert.equal(typeof definition.wire.view, 'function')
  assert.equal(definition.wire.summary, undefined)
})

test('folds an armed round and keeps the previous reference for noise', async () => {
  const { ctx, registered } = fakeContext()
  await apply(ctx)
  const definition = registered[0]

  let state = definition.init({}, 0)
  assert.deepEqual(state, { armed: false, round: null })

  state = definition.apply(state, toolCall('grilling'))
  assert.equal(state.armed, true)
  assert.equal(state.round, null)

  const afterNoise = definition.apply(state, { type: 'turn/end', data: {} })
  assert.equal(afterNoise, state, 'unrelated events must not allocate')

  state = definition.apply(state, assistantMessage(ROUND_ONE))
  assert.ok(state.round, 'expected a round')
  assert.equal(state.round.roundId, 't1s1')
  assert.equal(state.round.questions.length, 1)
  assert.equal(state.round.questions[0].options.length, 2)
})

test('a later reply in the same turn replaces the round', async () => {
  const { ctx, registered } = fakeContext()
  await apply(ctx)
  const definition = registered[0]

  let state = definition.apply(definition.init({}, 0), toolCall('grilling'))
  state = definition.apply(state, assistantMessage(ROUND_ONE, 1, 1))
  const first = state.round.roundId
  state = definition.apply(state, assistantMessage(ROUND_TWO, 1, 3))
  assert.notEqual(state.round.roundId, first)
  assert.equal(state.round.roundId, 't1s3')
  assert.equal(state.round.questions[0].title, 'Rollout')
})

test('an unrelated Skill call disarms without dropping the round', async () => {
  const { ctx, registered } = fakeContext()
  await apply(ctx)
  const definition = registered[0]

  let state = definition.apply(definition.init({}, 0), toolCall('grilling'))
  state = definition.apply(state, assistantMessage(ROUND_ONE))
  const roundId = state.round.roundId

  state = definition.apply(state, toolCall('brainstorming', 1, 4))
  assert.equal(state.armed, false)
  assert.equal(state.round.roundId, roundId, 'the previous round stays readable')

  const ignored = definition.apply(state, assistantMessage(ROUND_TWO, 1, 5))
  assert.equal(ignored, state, 'unarmed replies must not be parsed')
})

test('an interrupted reply is never treated as a round', async () => {
  const { ctx, registered } = fakeContext()
  await apply(ctx)
  const definition = registered[0]

  let state = definition.apply(definition.init({}, 0), toolCall('grilling'))
  const next = definition.apply(state, assistantMessage(ROUND_ONE, 1, 1, { interrupted: true }))
  assert.equal(next, state)
})

test('the wire view is the state itself and survives a JSON round trip', async () => {
  const { ctx, registered } = fakeContext()
  await apply(ctx)
  const definition = registered[0]

  let state = definition.apply(definition.init({}, 0), toolCall('grilling'))
  state = definition.apply(state, assistantMessage(ROUND_ONE))

  const view = definition.wire.view(state)
  assert.equal(view, state)
  assert.deepEqual(JSON.parse(JSON.stringify(view)), view)
  assert.deepEqual(definition.wire.viewSchema.parse(JSON.parse(JSON.stringify(view))), view)
})

test('a malformed round is refused instead of rendered', async () => {
  const { ctx, registered } = fakeContext()
  await apply(ctx)
  const definition = registered[0]

  let state = definition.apply(definition.init({}, 0), toolCall('grilling'))
  const next = definition.apply(state, assistantMessage('Just chatting about the plan.'))
  assert.equal(next, state)
  assert.equal(next.round, null)
})
