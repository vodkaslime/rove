import test from 'node:test'
import assert from 'node:assert/strict'
import type { ChatNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import { ConversationNodeAssembler } from '../../../vendor/harness-client-ui-conversation/src/client/conversation/assembler.js'
import { ChatSnapshotBuilder } from '../../../vendor/harness-client-ui-chat/src/client/conversation-nodes/chat-snapshot-builder.js'
import { messageDefinition } from '../../../vendor/harness-client-ui-chat/src/client/conversation-nodes/message.js'
import { assistantDefinition } from '../../../vendor/harness-client-ui-chat/src/client/conversation-nodes/assistant.js'
import { toolDefinition } from '../../../vendor/harness-client-ui-chat/src/client/conversation-nodes/tool.js'
import { turnTailDefinition } from '../../../vendor/harness-client-ui-chat/src/client/conversation-nodes/turn-tail.js'
import { proactiveCheckStatus, quietProactiveTurn } from '../src/client/proactive-status.js'

/** Exercise the real transcript projection, including incremental and replayed Turn data. */
function transcript() {
  const assembler = new ConversationNodeAssembler({
    entries: () => [messageDefinition, assistantDefinition, toolDefinition, turnTailDefinition],
    fallbackEntry: () => undefined,
  }, { entries: () => [{ target: 'chat', create: () => new ChatSnapshotBuilder() }] })
  assembler.activateTarget('chat')
  const events: Parameters<typeof assembler.append>[0][] = []
  const append = (type: string, data: unknown, surfaceOp?: string) => {
    const entry = { type: 'event', event: { type, data, seq: events.length + 1, time: events.length + 1, ...(surfaceOp ? { surfaceOp } : {}) } } as Parameters<typeof assembler.append>[0]
    events.push(entry)
    assembler.append(entry)
    assembler.flush()
  }
  append('turn/start', { turn: 1 })
  append('step/start', { turn: 1, step: 1 })
  append('user/message', { id: 'event-1', role: 'user', content: [{ type: 'text', text: '[Rove proactive event] command failed' }],
    source: { kind: 'plugin', plugin: 'rove-proactive', form: 'notice', proactiveWake: true, proactiveEventId: 'event-1' } }, 'append')
  const state = (wokeAgent = true) => {
    const snapshot = assembler.get('chat')!
    const node = snapshot.nodes.values().find(item => item.kind === 'context') as ChatNode<'context'>
    assert.ok(node)
    return proactiveCheckStatus(snapshot, node, wokeAgent)
  }
  const answer = (text: string, reasoning?: string) => append('assistant/message', { turn: 1, step: 1, stream: [],
    message: { role: 'assistant', id: 'reply-1', source: { provider: 'fixture', model: 'fixture' },
      content: [...(reasoning ? [{ type: 'reasoning', text: reasoning }] : []), ...(text ? [{ type: 'text', text }] : [])] } }, 'append')
  const end = (kind: string) => {
    append('step/end', { turn: 1, step: 1 })
    append('turn/end', { turn: 1, reason: { kind } })
  }
  const replay = (skip = 0) => { assembler.replaceWindow(events.slice(skip), skip > 0); assembler.flush() }
  const quiet = (eventId = 'event-1') => {
    append('tool/call', { turn: 1, step: 1, callId: 'complete', name: 'proactive_complete', arguments: JSON.stringify({ eventId }) })
    append('tool/result', { turn: 1, step: 1, message: { source: { callId: 'complete' },
      content: [{ type: 'tool-result', content: [{ type: 'text', text: JSON.stringify({ eventId, outcome: 'no-suggestion' }) }] }] } }, 'append')
  }
  const hidesProcess = () => quietProactiveTurn(assembler.get('chat')!, 1)
  return { append, state, answer, end, replay, quiet, hidesProcess }
}

test('a silent successful review visibly settles and stays settled during later work and replay', () => {
  const t = transcript()
  assert.equal(t.state(), 'checking')
  t.answer('', 'Calling proactive completion tool')
  assert.equal(t.hidesProcess(), false)
  t.quiet()
  t.end('completed')
  assert.equal(t.state(), 'quiet')
  assert.equal(t.hidesProcess(), true)
  t.append('turn/start', { turn: 2 })
  assert.equal(t.state(), 'quiet')
  t.replay()
  assert.equal(t.state(), 'quiet')
  assert.equal(t.hidesProcess(), true)
})

test('failed, stopped, blocked and truncated turns cannot masquerade as quiet success', () => {
  for (const [reason, expected] of [['error', 'failed'], ['aborted', 'stopped'], ['interrupted', 'stopped'], ['blocked', 'incomplete'], ['max-tokens', 'incomplete']]) {
    const t = transcript()
    t.answer('', 'Reviewing the terminal result')
    t.end(reason!)
    assert.equal(t.state(), expected)
    assert.equal(t.hidesProcess(), false)
    t.replay()
    assert.equal(t.state(), expected)
  }
})

test('a real reply and a tool-only run do not receive the empty-review label', () => {
  const reply = transcript()
  reply.answer('Which file are you looking for?')
  reply.end('completed')
  assert.equal(reply.state(), 'reviewed')
  assert.equal(reply.hidesProcess(), false)
  const tool = transcript()
  tool.append('tool/call', { turn: 1, step: 1, callId: 'inspect', name: 'read', arguments: '{}' })
  tool.end('completed')
  assert.equal(tool.state(), 'reviewed')
  assert.equal(tool.hidesProcess(), false)
})

test('a pending clarification has its own state and resumes when its answer arrives', () => {
  const t = transcript()
  t.append('tool/call', { turn: 1, step: 1, callId: 'question', name: 'ask_user_question', arguments: '{"questions":[]}' })
  assert.equal(t.state(), 'waiting')
  assert.equal(t.hidesProcess(), false)
  t.append('tool/result', { turn: 1, step: 1, message: { source: { callId: 'question' },
    content: [{ type: 'tool-result', content: [{ type: 'text', text: '{"answers":[{"id":"file","custom":"report"}]}' }] }] } }, 'append')
  assert.equal(t.state(), 'checking')
  t.answer('Search for report with this command.')
  t.end('completed')
  assert.equal(t.state(), 'reviewed')
})

test('injected observations and incomplete history do not claim an independent completed check', () => {
  const t = transcript()
  t.quiet()
  t.end('completed')
  assert.equal(t.state(false), 'context')
  t.replay(1)
  assert.equal(t.state(), 'context')
  assert.equal(t.hidesProcess(), false)
})

test('missing or mismatched quiet outcomes are not presented as intentional silence', () => {
  const empty = transcript()
  empty.answer('')
  empty.end('completed')
  assert.equal(empty.state(), 'incomplete')
  assert.equal(empty.hidesProcess(), false)
  const unrelated = transcript()
  unrelated.quiet('another-event')
  unrelated.end('completed')
  assert.equal(unrelated.state(), 'reviewed')
  assert.equal(unrelated.hidesProcess(), false)
})

test('mixed observations or intervening user work cannot hide a Turn process', () => {
  for (const source of [
    { kind: 'plugin', plugin: 'rove-proactive', proactiveWake: true, proactiveEventId: 'event-2' },
    { kind: 'user' },
  ]) {
    const t = transcript()
    t.append('user/message', { id: 'another-input', role: 'user', source, content: [{ type: 'text', text: 'Another request' }] }, 'append')
    t.answer('', 'Reviewing the terminal result')
    t.quiet()
    t.end('completed')
    assert.equal(t.state(), 'reviewed')
    assert.equal(t.hidesProcess(), false)
  }
})
