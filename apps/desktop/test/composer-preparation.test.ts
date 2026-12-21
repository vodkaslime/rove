import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ComposerBlockRegistry } from '../../../vendor/harness-client-ui-conversation/lib/types/client/input/blocks.js'
import { AgentPresetSeatController } from '../../../vendor/harness-client-ui-agent-preset/lib/types/client/seat-store.js'

test('preset preparation cannot clear a model-route block, and provider removal releases only its own contribution', async () => {
  const ctx = new Context()
  const blocks = new ComposerBlockRegistry()
  const sessionId = 'preparation-session' as SessionId
  let release!: () => void, calls = 0
  const held = new Promise<void>(resolve => { release = resolve })
  ctx.provide('conversation', { blocks } as Context['conversation'])
  ctx.provide('remote', { agentPresets: { async select() {
    calls++
    await held
    return { ok: true, value: 'shell' }
  } } } as unknown as Context['remote'])
  const seat = new AgentPresetSeatController(ctx, () => ({ id: sessionId, blank: true, projectionValues: { agentPreset: 'rove' } }))
  const selecting = seat.select('shell')
  await seat.apply()
  assert.equal(calls, 1, 'projection echoes must not start a second selection')
  const state = blocks.storeFor(sessionId)
  assert.equal(state.getSnapshot()?.editable, true)
  blocks.set(sessionId, { reason: 'Choose an available model' })
  assert.equal(state.getSnapshot()?.reason, 'Choose an available model')
  blocks.set(sessionId, undefined)
  assert.equal(state.getSnapshot()?.reason, 'Preparing agent preset…')
  blocks.set(sessionId, { reason: 'Choose an available model' })
  await ctx.fiber.dispose()
  assert.equal(state.getSnapshot()?.reason, 'Choose an available model')
  release()
  await selecting
  blocks.set(sessionId, undefined)
  assert.equal(state.getSnapshot(), undefined)
})

test('failed preset transport restores input and reports a retryable refusal', async () => {
  const ctx = new Context()
  const blocks = new ComposerBlockRegistry()
  const sessionId = 'failed-preparation-session' as SessionId
  ctx.provide('conversation', { blocks } as Context['conversation'])
  ctx.provide('remote', { agentPresets: { async select() { throw new Error('Connection lost') } } } as unknown as Context['remote'])
  try {
    const seat = new AgentPresetSeatController(ctx, () => ({ id: sessionId, blank: true, projectionValues: { agentPreset: 'rove' } }))
    assert.equal(await seat.select('shell'), 'Connection lost')
    assert.equal(blocks.storeFor(sessionId).getSnapshot(), undefined)
    assert.equal(seat.store.getSnapshot().busy, false)
    assert.equal(seat.store.getSnapshot().current, 'rove')
  } finally { await ctx.fiber.dispose() }
})
