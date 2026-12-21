import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { createRoveRuntime } from '../dist/index.js'
import { planningFixture } from '../../../tests/planning-fixture.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-history-tools-'))
  const model = await planningFixture()
  const profile = { provider: 'fixture', model: 'history', endpoint: model.endpoint }
  let runtime = await createRoveRuntime({ rootDir, profile })
  const prior = runtime.ctx.agent.native().id
  await runtime.ctx.agent.run('Record the cobalt constellation release decision.')
  const seq = runtime.ctx.agent.native().session.snapshotEvents().find(event => event.type === 'user/message'
    && JSON.stringify(event.data.content).includes('cobalt constellation'))!.seq
  await runtime.ctx.agent.rename(prior, 'Release decision')
  await runtime.dispose()
  runtime = await createRoveRuntime({ rootDir, profile })
  t.after(async () => { await runtime.dispose(); await model.close(); await rm(rootDir, { recursive: true, force: true }) })
  return { rootDir, model, prior, seq, get ctx() { return runtime.ctx },
    async restart() { const id = runtime.ctx.agent.native().id; await runtime.dispose(); runtime = await createRoveRuntime({ rootDir, profile, resumeSessionId: id }) } }
}

test('the Workspace Agent retrieves cold history through original search, event-read and trace tools with durable results', async t => {
  const f = await fixture(t)
  assert.equal(f.ctx.agents.get(f.prior), undefined)
  f.model.call('session_search', { query: 'cobalt constellation' })
  await f.ctx.agent.run('Find the earlier release decision.')
  const request = f.model.requests.at(-1)!
  const names = request.tools!.map(tool => tool.function.name)
  for (const name of ['session_search', 'session_event_search', 'session_trace', 'session_event_trace', 'session_event_read']) assert.ok(names.includes(name))
  const search = request.messages.findLast(message => message.role === 'tool')
  assert.match(String(search?.content), /Release decision/)
  assert.ok(String(search?.content).includes(f.prior))
  assert.match(String(search?.content), /cobalt constellation/)
  assert.equal(f.ctx.agents.get(f.prior), undefined, 'search must not activate a historical Agent')
  f.model.call('session_event_read', { session_id: f.prior, seq: f.seq })
  await f.ctx.agent.run('Read the exact recorded decision.')
  assert.match(String(f.model.requests.at(-1)!.messages.findLast(message => message.role === 'tool')?.content), /Record the cobalt constellation release decision/)
  const events = await f.ctx.appTools.execute('session_event_search', { session_id: f.prior, query: 'cobalt constellation' })
  assert.match(String(events), /Event search results/)
  assert.match(String(await f.ctx.appTools.execute('session_trace', { session_id: f.prior })), /Ancestors/)
  assert.match(String(await f.ctx.appTools.execute('session_event_trace', { session_id: f.prior, seq: f.seq })), /user\/message/)
  await f.restart()
  await f.ctx.agent.run('Continue from the retrieved decision.')
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /Record the cobalt constellation release decision/)
})

test('original history tools exclude the caller and refuse known foreign-workspace sessions without leaking content', async t => {
  const f = await fixture(t)
  const foreign = f.ctx.sessions.create(SessionId('foreign-history'), { meta: { cwd: join(f.rootDir, 'another-workspace'), createdAt: Date.now() } })
  foreign.append('user/message', createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'FOREIGN_SECRET cobalt constellation' }] }), { surfaceOp: 'append' })
  await f.ctx.sessions.flush(foreign)
  await f.ctx.agent.run('cobalt constellation also appears in this caller conversation.')
  const result = String(await f.ctx.appTools.execute('session_search', { query: 'cobalt constellation' }))
  assert.ok(result.includes(f.prior))
  assert.ok(!result.includes(f.ctx.agent.native().id))
  assert.doesNotMatch(result, /FOREIGN_SECRET|foreign-history/)
  for (const name of ['session_event_search', 'session_event_read', 'session_trace', 'session_event_trace']) {
    await assert.rejects(f.ctx.appTools.execute(name, { session_id: foreign.id,
      ...(name === 'session_event_search' ? { query: 'cobalt' } : {}), ...(name.includes('read') || name === 'session_event_trace' ? { seq: 0 } : {}) }), /not authorized|unauthorized|outside|unavailable/i)
  }
})

test('history search cancellation reaches the original query provider and tools remain preset-owned', async t => {
  const f = await fixture(t)
  await f.ctx.agent.run('Prepare the Workspace tools.')
  const provider = f.ctx.sessionQuery, original = provider.searchSessions.bind(provider)
  let enter!: () => void
  const entered = new Promise<void>(done => { enter = done })
  let aborted = false
  provider.searchSessions = async (_request, execution) => new Promise((_resolve, reject) => {
    execution!.signal!.addEventListener('abort', () => { aborted = true; reject(execution!.signal!.reason) }, { once: true })
    enter()
  })
  const controller = new AbortController()
  const pending = f.ctx.appTools.execute('session_search', { query: 'cobalt' }, { signal: controller.signal })
  const rejected = assert.rejects(pending, /cancelled history search/)
  try { await entered; controller.abort(new Error('cancelled history search')); await rejected; assert.equal(aborted, true) }
  finally { provider.searchSessions = original }
  assert.match(String(await f.ctx.appTools.execute('session_search', { query: 'cobalt' })), /Release decision/)
  await f.ctx.agent.select()
  await f.ctx.agentPresets.select(f.ctx.agent.native(), 'shell')
  await f.ctx.agent.run('Use the Shell preset.')
  assert.equal(f.model.requests.at(-1)!.tools!.some(tool => tool.function.name.startsWith('session_')), false)
})
