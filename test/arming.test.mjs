import { test } from 'node:test'
import assert from 'node:assert/strict'

import { assistantText, skillNameFromToolCall, skillNameFromUserMessage } from '../src/shared/arming.js'

test('recognises the skill tool call that opens a round', () => {
  assert.equal(skillNameFromToolCall('skill', JSON.stringify({ name: 'grilling' })), 'grilling')
  assert.equal(skillNameFromToolCall('skill', JSON.stringify({ name: 'grill-me' })), 'grill-me')
})

test('ignores other tools and unreadable arguments', () => {
  assert.equal(skillNameFromToolCall('bash', JSON.stringify({ name: 'grilling' })), null)
  assert.equal(skillNameFromToolCall('skill', 'not json'), null)
  assert.equal(skillNameFromToolCall('skill', JSON.stringify({ arguments: {} })), null)
  assert.equal(skillNameFromToolCall(undefined, undefined), null)
})

test('recognises an injected skill-invocation user message', () => {
  assert.equal(
    skillNameFromUserMessage({ source: { kind: 'skill-invocation', name: 'grilling', form: 'instructions' } }),
    'grilling',
  )
  assert.equal(
    skillNameFromUserMessage({ source: { kind: 'skill-invocation', name: 'grill-me' } }),
    'grill-me',
  )
  assert.equal(skillNameFromUserMessage({ source: { kind: 'user' } }), null)
  assert.equal(skillNameFromUserMessage({}), null)
  assert.equal(skillNameFromUserMessage(null), null)
})

test('reads assistant text from string and block content', () => {
  assert.equal(assistantText({ content: 'hello' }), 'hello')
  assert.equal(
    assistantText({ content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }),
    'a\nb',
  )
  assert.equal(assistantText({ content: [{ type: 'tool_use' }] }), '')
  assert.equal(assistantText({}), '')
  assert.equal(assistantText(null), '')
})
