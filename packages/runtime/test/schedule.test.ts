import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ServerResponse } from 'node:http'
import type { ScheduleView } from '@deepseek-ai/dsh-schedule'
import { createRoveRuntime } from '../dist/index.js'
import { planningFixture, planningReply } from '../../../tests/planning-fixture.js'

async function until(check: () => boolean | Promise<boolean>) {
  const started = performance.now()
  while (!await check()) {
    assert.ok(performance.now() - started < 10000, 'schedule state did not settle')
    await new Promise(done => setTimeout(done, 10))
  }
}

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-schedule-'))
  const model = await planningFixture()
  const options = { rootDir, profile: { provider: 'fixture', model: 'schedule', endpoint: model.endpoint } }
  let runtime = await createRoveRuntime(options)
  t.after(async () => { await runtime.dispose(); await model.close(); await rm(rootDir, { recursive: true, force: true }) })
  return { model, get ctx() { return runtime.ctx }, async call(name: string, args: object) {
    model.call(name, args)
    await runtime.ctx.agent.run(`Use ${name} for this reminder request.`)
    return JSON.parse(String(model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')!.content))
  }, stop: () => runtime.dispose(), async reopen(resumeSessionId: string) {
    model.respond((_body, response) => planningReply(response, 'The reminder was presented.'))
    runtime = await createRoveRuntime({ ...options, resumeSessionId })
  } }
}

test('Schedule tools belong to each root, reject invalid rules and keep independent session records', async t => {
  const f = await fixture(t)
  const parent = f.ctx.agent.native()
  assert.ok(f.ctx.tools.schemas(parent).some(tool => tool.name === 'schedule_create'))
  assert.ok(!f.ctx.tools.schemas().some(tool => tool.name.startsWith('schedule_')))
  assert.equal((await f.call('schedule_create', { prompt: 'Too frequent', every_seconds: 1 })).code, 'frequency_too_high')
  assert.equal((await f.call('schedule_create', { prompt: 'Missing rule' })).code, 'invalid_selector')
  assert.equal((await f.call('schedule_create', { prompt: 'Past', at: '2000-01-01T00:00:00Z' })).code, 'not_future')
  const first = await f.call('schedule_create', { prompt: 'Parent reminder', after_seconds: 3600 }) as ScheduleView
  assert.equal(first.deliveryMode, 'session-local')
  await f.ctx.agent.select()
  await f.ctx.agentPresets.select(f.ctx.agent.native(), 'shell')
  assert.deepEqual(await f.call('schedule_list', {}), [])
  assert.equal((await f.call('schedule_delete', { id: first.id })).deleted, false)
  const second = await f.call('schedule_create', { prompt: 'Shell reminder', at: new Date(Date.now() + 3600000).toISOString() }) as ScheduleView
  assert.equal(second.kind, 'at')
  await f.ctx.agent.select(parent.id)
  assert.deepEqual((await f.call('schedule_list', {}) as ScheduleView[]).map(row => row.prompt), ['Parent reminder'])
  assert.equal((await f.call('schedule_delete', { id: first.id })).deleted, true)
  assert.equal((await f.call('schedule_delete', { id: first.id })).code, 'schedule_not_found')
  assert.deepEqual(await f.call('schedule_list', {}), [])
  const time = parent.session.snapshotEvents().filter(event => event.type === 'user/message' && event.data.source.kind === 'plugin' && event.data.source.plugin === 'time-context')
  assert.ok(time.length > 0)
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /Time sampled while preparing turn/)
})

test('a real due timer waits for the running turn and delivers one attributed reminder at idle', async t => {
  const f = await fixture(t)
  const owner = f.ctx.agent.native()
  const schedule = await f.call('schedule_create', { prompt: 'Review the running build', after_seconds: 1 }) as ScheduleView
  let held: ServerResponse | undefined
  f.model.respond((_body, response) => { held = response })
  const running = f.ctx.agent.run('Keep working until the held response completes.')
  await until(() => Boolean(held))
  await new Promise(done => setTimeout(done, Math.max(0, Date.parse(schedule.scheduledAt) - Date.now()) + 100))
  assert.equal(owner.session.snapshotEvents().filter(event => event.type === 'schedule/change' && event.data.operation === 'dispatch').length, 0)
  f.model.respond((_body, response) => planningReply(response, 'Review the running build now.'))
  planningReply(held!, 'The initial work has settled.')
  await running
  await until(() => owner.session.snapshotEvents().some(event => event.type === 'user/message' && event.data.source.kind === 'plugin' && event.data.source.plugin === 'schedule') && owner.status === 'idle')
  const messages = owner.session.snapshotEvents().filter(event => event.type === 'user/message' && event.data.source.kind === 'plugin' && event.data.source.plugin === 'schedule')
  assert.equal(messages.length, 1)
  assert.match(JSON.stringify(messages[0]), /\[SCHEDULE REMINDER\]/)
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /Review the running build/)
  assert.deepEqual(await f.call('schedule_list', {}), [])
})

test('cold reminders resume from canonical history and repeated rules skip missed occurrences', async t => {
  const f = await fixture(t)
  const owner = f.ctx.agent.native()
  await f.call('schedule_create', { prompt: 'Review after reopening', after_seconds: 60 })
  const repeating = await f.call('schedule_create', { prompt: 'Recurring workspace review', every_seconds: 300 }) as ScheduleView
  await f.stop()
  const oldEventCount = owner.session.snapshotEvents().length
  // Simulate time spent with the app closed; production keeps its original
  // wall clock and timers, and the preceding test uses a real timer deadline.
  const initialTarget = Date.parse(repeating.scheduledAt)
  t.mock.timers.enable({ apis: ['Date'], now: initialTarget + 7 * 300000 + 1000 })
  assert.equal(owner.session.snapshotEvents().length, oldEventCount)
  await f.reopen(owner.id)
  const resumed = f.ctx.agent.native()
  await until(() => resumed.session.snapshotEvents().filter(event => event.type === 'schedule/change' && event.data.operation === 'dispatch').length === 2 && resumed.status === 'idle')
  const messages = resumed.session.snapshotEvents().filter(event => event.type === 'user/message' && event.data.source.kind === 'plugin' && event.data.source.plugin === 'schedule')
  assert.equal(messages.length, 2)
  assert.match(JSON.stringify(messages), /SCHEDULE REMINDER BATCH/)
  assert.match(JSON.stringify(messages), new RegExp(new Date(initialTarget + 7 * 300000).toISOString().replaceAll('.', '\\.')))
  const remaining = await f.call('schedule_list', {}) as ScheduleView[]
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0]!.id, repeating.id)
  assert.equal(remaining[0]!.scheduledAt, new Date(initialTarget + 8 * 300000).toISOString())
  assert.equal((await f.call('schedule_delete', { id: repeating.id })).deleted, true)
  await f.stop()
  await f.reopen(owner.id)
  assert.deepEqual(await f.call('schedule_list', {}), [])
  assert.equal(f.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'schedule/change' && event.data.operation === 'dispatch').length, 2)
})

test('delegated children do not acquire root-owned reminder tools', async t => {
  const f = await fixture(t)
  let childTools: string[] | undefined
  const off = f.ctx.on('agent/created', ({ agent }) => {
    if (!f.ctx.agents.roots().includes(agent)) childTools = f.ctx.tools.schemas(agent).map(tool => tool.name)
  })
  t.after(off)
  f.model.call('subagent', { description: 'Inspect child scope', prompt: 'Report that the child is available.' })
  await f.ctx.agent.run('Delegate this scope check.')
  await until(() => childTools !== undefined)
  assert.ok(!childTools!.some(name => name.startsWith('schedule_')))
})
