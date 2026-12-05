/**
 * Invocation evidence: which committed session events prove that the Skill
 * `grilling` is driving this conversation. Host-only; the Client never decides
 * arming itself.
 */

/** Parse a `skill` tool call into the Skill name it invoked, or null. */
export function skillNameFromToolCall(name, args) {
  if (name !== 'skill' || typeof args !== 'string' || args === '') return null
  try {
    const parsed = JSON.parse(args)
    if (typeof parsed !== 'object' || parsed === null) return null
    const value = parsed.name
    return typeof value === 'string' ? value : null
  } catch {
    return null
  }
}

/**
 * Skill name carried by an injected `user/message`, or null.
 * The Skill tool re-enters the conversation as a user message whose `source`
 * names the Skill; the source sits on the message when the event carries one.
 */
export function skillNameFromUserMessage(data) {
  if (typeof data !== 'object' || data === null) return null
  const message = typeof data.message === 'object' && data.message !== null ? data.message : undefined
  const source = (message && message.source) || data.source
  if (typeof source !== 'object' || source === null) return null
  if (source.kind !== 'skill-invocation') return null
  return typeof source.name === 'string' ? source.name : null
}

/** Plain text of an assistant message, ignoring non-text blocks. */
export function assistantText(message) {
  if (typeof message === 'string') return message
  if (typeof message !== 'object' || message === null) return ''
  const content = message.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (typeof block === 'string') parts.push(block)
    else if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n')
}
