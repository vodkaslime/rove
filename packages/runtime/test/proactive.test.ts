import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRoveRuntime } from '../dist/index.js'
import { planningFixture, planningReply, planningTool } from '../../../tests/planning-fixture.js'

test('observations are retained without delivery, then explicit delivery is bounded and deduplicated', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-proactive-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })

  const observed: string[] = []
  const unsubscribe = runtime.ctx.proactive.subscribe(event => observed.push(event.id))
  t.after(unsubscribe)
  const agent = runtime.ctx.agent.native()
  const first = runtime.ctx.agents.withInitiator(agent, () => runtime.ctx.proactive.observe({
    type: 'test.signal', source: 'test', summary: 'A test signal', detail: `Diagnostic heading\n${'x'.repeat(10000)}\nActionable trailing error`,
    context: { huge: 'x'.repeat(5000) }, dedupKey: 'test.signal:one',
  }))
  assert.equal(agent.inbox.nextStep.length, 0)
  assert.equal(observed.length, 1)
  assert.equal(first.type, 'test.signal')
  assert.equal(runtime.ctx.proactive.list({ workspaceRoot: rootDir }).length, 1)
  const delivered = runtime.ctx.proactive.deliver(first, 'suggest', { maxExcerptLength: 128 })
  assert.equal(delivered.status, 'delivered')
  assert.equal(delivered.wokeAgent, false)
  assert.equal(agent.inbox.nextStep.length, 1)
  assert.match(agent.inbox.nextStep[0]!.content[0]!.text, /A test signal/)
  assert.match(agent.inbox.nextStep[0]!.content[0]!.text, /Diagnostic heading/)
  assert.match(agent.inbox.nextStep[0]!.content[0]!.text, /Actionable trailing error/)
  assert.ok(agent.inbox.nextStep[0]!.content[0]!.text.length < 9000)

  const duplicate = runtime.ctx.agents.withInitiator(agent, () => runtime.ctx.proactive.observe({
    type: 'test.signal', source: 'test', summary: 'A test signal', dedupKey: 'test.signal:one',
  }))
  assert.equal(runtime.ctx.proactive.deliver(duplicate, 'suggest').status, 'deduplicated')
  assert.equal(agent.inbox.nextStep.length, 1)

  const wakeEvent = runtime.ctx.agents.withInitiator(agent, () => runtime.ctx.proactive.observe({
    type: 'test.followup', source: 'test', summary: 'An explicit follow-up', policy: 'followup',
  }))
  const wake = runtime.ctx.proactive.deliver(wakeEvent, 'followup')
  assert.equal(wake.status, 'delivered')
  assert.equal(wake.wokeAgent, true)
  await agent.whenIdle()
})

test('an event without a live session is retained but cannot wake a cold Agent', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-proactive-cold-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null, deferSessionStart: true })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const result = runtime.ctx.proactive.deliver(runtime.ctx.proactive.observe({ type: 'test.cold', source: 'test', summary: 'Cold signal' }), 'followup')
  assert.equal(result.status, 'no-agent')
  assert.equal(runtime.ctx.proactive.list().length, 1)
  await runtime.startSession()
  assert.equal(runtime.ctx.agent.native().inbox.nextStep.length, 0)
})

test('quiet completion uses the real Tool conclusion without another model request and cannot suppress a user request', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-proactive-completion-'))
  const model = await planningFixture()
  const runtime = await createRoveRuntime({ rootDir, profile: { provider: 'fixture', model: 'proactive', endpoint: model.endpoint } })
  t.after(async () => { await runtime.dispose(); await model.close(); await rm(rootDir, { recursive: true, force: true }) })
  const agent = runtime.ctx.agent.native()
  const event = runtime.ctx.proactive.observe({ type: 'terminal.visible-command-failed', source: 'terminal', summary: 'Expected no-match result' })
  model.respond((_body, response) => planningTool(response, 'proactive_complete', { eventId: event.id }))
  assert.equal(runtime.ctx.proactive.deliver(event, 'followup').wokeAgent, true)
  await agent.whenIdle()
  assert.equal(model.requests.length, 1, 'a quiet completion must not spend a second request on acknowledgment')
  let events = agent.session.snapshotEvents()
  assert.equal(events.findLast(event => event.type === 'turn/end')?.data.reason.kind, 'completed')
  const result = events.findLast(event => event.type === 'tool/result')
  assert.equal(result?.data.message.content[0]?.isError, false)
  assert.match(JSON.stringify(result?.data.message.content), /no-suggestion/)

  let attempted = false
  model.respond((_body, response) => {
    if (!attempted) { attempted = true; planningTool(response, 'proactive_complete', { eventId: event.id }) }
    else planningReply(response, 'The user still receives an answer.')
  })
  const answer = await runtime.ctx.agent.run('Explain the result.')
  assert.equal(answer.text, 'The user still receives an answer.')
  events = agent.session.snapshotEvents()
  assert.equal(events.findLast(event => event.type === 'tool/result')?.data.message.content[0]?.isError, true)
  assert.equal(model.requests.length, 3)
})

test('failed foreground commands publish a diagnosis suggestion and user cancellation stays quiet', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-proactive-terminal-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const agent = runtime.ctx.agent.native()
  const failed = await runtime.ctx.agents.withInitiator(agent, () => runtime.ctx.terminal.run(process.execPath, [
    '-e', 'setTimeout(() => {}, 5000)',
  ], { timeoutMs: 1000 }))
  assert.equal(failed.timedOut, true)
  const events = runtime.ctx.proactive.list({ workspaceRoot: rootDir })
  assert.equal(events.length, 1)
  assert.equal(events[0]!.type, 'terminal.command-failed')
  assert.equal(events[0]!.context?.timedOut, true)
  assert.equal(agent.inbox.nextStep.length, 0)

  const controller = new AbortController()
  const pending = runtime.ctx.agents.withInitiator(agent, () => runtime.ctx.terminal.run(process.execPath, [
    '-e', 'setTimeout(() => {}, 5000)',
  ], { signal: controller.signal }))
  setTimeout(() => controller.abort(), 500).unref()
  const cancelled = await pending
  assert.equal(cancelled.aborted, true)
  assert.equal(runtime.ctx.proactive.list({ workspaceRoot: rootDir }).length, 1)
})
