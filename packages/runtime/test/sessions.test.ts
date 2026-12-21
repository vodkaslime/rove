import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdtemp, readFile, rm, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRoveRuntime, type RoveRuntime } from '../dist/index.js'
import { SessionId } from '@deepseek-ai/dsh-session'
import { respondCompletion } from '../../../tests/model-fixture.js'

async function fixture(t: test.TestContext, reply: (index: number) => unknown) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-sessions-'))
  const requests: any[] = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    respondCompletion(response, { choices: [{ message: await reply(requests.length) }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const endpoint = `http://127.0.0.1:${address.port}`
  const options = { rootDir, profile: { provider: 'fixture', model: 'saved-history', endpoint } }
  const runtimes: RoveRuntime[] = []
  t.after(async () => {
    await Promise.all(runtimes.map(runtime => runtime.dispose()))
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(rootDir, { recursive: true, force: true })
  })
  return { rootDir, requests, endpoint, options, async open(resumeSessionId?: string) {
    const runtime = await createRoveRuntime({ ...options, resumeSessionId })
    runtimes.push(runtime)
    return runtime
  } }
}

test('original Client summaries retain blank state, activity and titles without opening cold conversations', async t => {
  const f = await fixture(t, () => ({ content: 'Summary response' }))
  const first = await f.open()
  const id = first.ctx.session.selectedId
  const initial = (await first.ctx.session.clientSummaries()).find(row => row.sessionId === id)!
  assert.equal(initial.blank, true)
  assert.equal(initial.running, false)
  await first.ctx.agent.run('Summarize this conversation')
  await first.ctx.agent.rename(id, 'Durable summary')
  const live = first.ctx.session.live().find(row => row.id === id)!
  assert.equal(live.summary.blank, false)
  assert.equal(live.summary.projections?.values.title, 'Durable summary')
  assert.ok(live.summary.updatedAt >= initial.updatedAt)
  assert.deepEqual(live.jobs, [])
  await first.dispose()
  const reopened = await f.open()
  assert.equal(reopened.ctx.agents.get(SessionId(id)), undefined)
  const summaries = await reopened.ctx.session.clientSummaries()
  const cold = summaries.find(row => row.sessionId === id)!
  assert.equal(cold.blank, false)
  assert.equal(cold.running, false)
  assert.equal(cold.projections?.values.title, 'Durable summary')
  assert.equal(cold.updatedAt, live.summary.updatedAt)
  assert.equal(reopened.ctx.agents.get(SessionId(id)), undefined)
  assert.equal(summaries.find(row => row.sessionId === reopened.ctx.session.selectedId)!.blank, true)
})

test('resume restores the original model conversation and tool cards even without the display log', async t => {
  const f = await fixture(t, index => index === 1 ? { content: null, tool_calls: [
    { id: 'saved-read', type: 'function', function: { name: 'read', arguments: '{"file_path":"remember.txt"}' } },
  ] } : { content: index === 2 ? 'I read the durable marker.' : 'Continuing with the saved result.' })
  await writeFile(join(f.rootDir, 'remember.txt'), 'durable-tool-marker\n')
  const first = await f.open()
  const id = first.ctx.session.sessionId
  await first.ctx.agent.run('Read the marker and remember it.')
  const canonical = first.ctx.agent.native().session.snapshotEvents()
  assert.ok(canonical.some(event => event.type === 'tool/result'))
  const listing = await first.ctx.session.list()
  assert.equal(listing.find(session => session.id === id)?.cwd, f.rootDir)
  await first.dispose()
  await rm(join(f.rootDir, '.rove', 'sessions', `${id}.jsonl`))
  await rm(join(f.rootDir, 'remember.txt'))

  const resumed = await f.open(id)
  assert.equal(resumed.ctx.session.sessionId, id)
  const replayed = resumed.ctx.agent.native().session.snapshotEvents()
  assert.deepEqual(replayed.slice(0, canonical.length), canonical)
  assert.deepEqual(replayed.slice(canonical.length).map(event => event.type), ['session/end-seed'])
  const read = resumed.ctx.session.events.find(event => event.type === 'agent/action' && event.data.phase === 'completed')
  assert.equal((read?.data.resultView as { card?: string })?.card, 'read')
  assert.match(JSON.stringify(read), /durable-tool-marker/)
  assert.equal(f.requests.length, 2, 'opening history must not dispatch a model or rerun a tool')
  await resumed.ctx.agent.run('Continue using the marker you already read.')
  assert.match(JSON.stringify(f.requests[2].messages), /durable-tool-marker/)
  assert.match(JSON.stringify(f.requests[2].messages), /Read the marker and remember it/)
  assert.match(JSON.stringify(f.requests[2].messages), /I read the durable marker/)
  assert.equal(resumed.ctx.session.events.filter(event => event.type === 'user/message').length, 2)
})

test('switching retains a running Agent and attributes results and subsequent model context to its conversation', async t => {
  let entered!: () => void, release!: () => void
  const waiting = new Promise<void>(resolve => { entered = resolve })
  const gate = new Promise<void>(resolve => { release = resolve })
  const f = await fixture(t, async index => {
    if (index === 1) { entered(); await gate }
    return { content: `Response ${index}` }
  })
  const runtime = await f.open()
  const { ctx } = runtime
  const firstId = ctx.session.selectedId
  const firstAgent = ctx.agent.native()
  const first = ctx.agent.run('First conversation marker')
  try {
    await waiting
    const secondId = await ctx.agent.select()
    assert.notEqual(secondId, firstId)
    assert.equal(ctx.agent.hasRunningTasks(), true)
    assert.equal(ctx.agent.statusFor(firstId)?.phase, 'running')
    await ctx.agent.run('Second conversation marker')
    assert.doesNotMatch(JSON.stringify(f.requests[1].messages), /First conversation marker/)
    release()
    await first
    assert.equal(ctx.session.selectedId, secondId)
    assert.deepEqual(ctx.session.events.filter(event => event.type === 'assistant/message').map(event => event.data.text), ['Response 2'])
    assert.equal(ctx.agent.hasRunningTasks(), false)
    await ctx.agent.select(firstId)
    assert.equal(ctx.agent.native(), firstAgent)
    assert.deepEqual(ctx.session.events.filter(event => event.type === 'assistant/message').map(event => event.data.text), ['Response 1'])
    await ctx.agent.run('Continue the first conversation')
    assert.match(JSON.stringify(f.requests[2].messages), /First conversation marker/)
    assert.doesNotMatch(JSON.stringify(f.requests[2].messages), /Second conversation marker/)
    assert.equal(ctx.session.document(secondId).events.filter(event => event.type === 'user/message').length, 1)
  } finally { release(); await first }
})

test('history titles survive restart, listing stays cold, and failed selection preserves the open conversation', async t => {
  const f = await fixture(t, () => ({ content: 'A saved response.' }))
  const first = await f.open()
  const original = first.ctx.session.selectedId
  await first.ctx.agent.run('Name this original conversation')
  await first.ctx.agent.rename(original, 'Original project discussion')
  const other = await first.ctx.agent.select()
  await first.ctx.agent.rename(other, 'Second project discussion')
  await first.dispose()

  const next = await f.open()
  const selected = next.ctx.session.selectedId
  const listing = await next.ctx.session.list()
  assert.equal(listing.find(row => row.id === original)?.title, 'Original project discussion')
  assert.equal(listing.find(row => row.id === other)?.title, 'Second project discussion')
  assert.equal(next.ctx.agent.liveAgents().length, 1, 'history reads must not acquire writers or activate saved Agents')
  await assert.rejects(next.ctx.agent.select('not-a-saved-conversation'), /not found/)
  await assert.rejects(next.ctx.agent.select('../invalid'), /Saved session not found/)
  assert.equal(next.ctx.session.selectedId, selected)
  await next.ctx.agent.select(original)
  assert.equal(next.ctx.session.live().find(row => row.id === original)?.title, 'Original project discussion')
  assert.equal(f.requests.length, 1, 'reopening a conversation does not call its model')
  await next.dispose()
  const resumed = await f.open(original)
  assert.equal(resumed.ctx.session.selectedId, original, 'shutdown releases every retained writer')
})

test('queued project creation retains its initiating Agent across a selection change', async t => {
  const f = await fixture(t, () => ({ content: 'Ready.' }))
  const { ctx } = await f.open()
  const owner = ctx.agent.native()
  let entered!: () => void, release!: () => void
  const waiting = new Promise<void>(resolve => { entered = resolve })
  const gate = new Promise<void>(resolve => { release = resolve })
  const blocker = ctx.modules.mount({ name: 'queue-blocker', version: '1.0.0', description: 'Hold the project mutation queue', source: 'local', plugin: async () => { entered(); await gate } })
  try {
    await waiting
    const pending = ctx.modules.createGenerated({ name: 'queued-note', template: 'note', description: 'Created before switching' })
    const selected = await Promise.race([
      ctx.agent.select(),
      delay(10000, undefined, { ref: false }).then(() => { throw new Error('Conversation selection waited for the held project mutation queue') }),
    ])
    release()
    await blocker
    assert.equal((await pending).sessionId, owner.id)
    assert.equal(ctx.session.selectedId, selected)
    assert.equal(ctx.session.events.filter(event => event.type === 'module/mount').length, 0)
    assert.ok(ctx.session.document(owner.id).events.some(event => event.type === 'module/mount' && JSON.stringify(event.data).includes('queued-note')))
  } finally { release(); await blocker }
})

test('shutdown cancels every running conversation and releases all saved-session writers', async t => {
  let entered!: () => void, release!: () => void
  const waiting = new Promise<void>(resolve => { entered = resolve })
  const gate = new Promise<void>(resolve => { release = resolve })
  const f = await fixture(t, async index => {
    if (index === 2) entered()
    await gate
    return { content: 'This request was cancelled.' }
  })
  const runtime = await f.open()
  const firstId = runtime.ctx.session.selectedId
  const first = assert.rejects(runtime.ctx.agent.run('Keep the first Agent busy'), /cancelled/)
  const secondId = await runtime.ctx.agent.select()
  const second = assert.rejects(runtime.ctx.agent.run('Keep the second Agent busy'), /cancelled/)
  try {
    await waiting
    await runtime.dispose()
    await Promise.all([first, second])
    const resumed = await f.open(firstId)
    await resumed.ctx.agent.select(secondId)
    assert.equal(resumed.ctx.agent.liveAgents().length, 2)
    assert.equal(f.requests.length, 2)
  } finally { release(); await Promise.all([first, second]) }
})

test('project definitions and temporary plugins keep their owners when conversations switch', async t => {
  const f = await fixture(t, () => ({ content: 'Ready.' }))
  const runtime = await f.open()
  const { ctx } = runtime
  const owner = ctx.agent.native()
  const project = await ctx.modules.createGenerated({ name: 'shared-project-note', template: 'note', description: 'A retained module' })
  const defined = ctx.dynamicCordisRunner.define({ sessionId: owner.id, plugin: { kind: 'new', idPrefix: 'live' }, name: 'Retained counter', purpose: 'Verify live state', code: {
    host: 'let count = 0; harness.handle("increment", () => ++count); return () => {}',
  } })
  await ctx.dynamicModules.run(defined.pluginId, defined.packageId)
  const active = ctx.dynamicModules.inspect(defined.pluginId, defined.packageId)
  const runId = ctx.dynamicCordisRunner.snapshot(owner).find(plugin => plugin.pluginId === defined.pluginId)!.activeRun!.pluginRunId
  const before = await ctx.dynamicCordisRunner.invoke(defined.pluginId, runId, 'increment', null)
  assert.equal(before.ok && before.value, 1)
  const secondId = await ctx.agent.select()
  assert.equal(ctx.modules.list().find(row => row.name === project.name)?.sessionId, owner.id)
  assert.equal(ctx.modules.list().find(row => row.name === project.name)?.status, 'active')
  assert.equal(ctx.dynamicModules.list().length, 0)
  assert.equal(ctx.dynamicModules.all().find(row => row.pluginId === active.pluginId)?.sessionId, owner.id)
  assert.deepEqual(await ctx.dynamicCordisRunner.invoke(defined.pluginId, runId, 'increment', null), { ok: true, value: 2 })
  const saved = await ctx.agents.withInitiator(owner, () => ctx.dynamicModules.save(defined.pluginId, defined.packageId, 'promoted-counter'))
  const reviewed = await ctx.modules.inspectDraft(saved.id)
  const promoted = await ctx.modules.applyDraft(saved.id, reviewed.digest)
  assert.equal(promoted.sessionId, owner.id)
  assert.equal(promoted.pluginId, defined.pluginId)
  assert.deepEqual(await ctx.dynamicCordisRunner.invoke(defined.pluginId, runId, 'increment', null), { ok: true, value: 3 }, 'installing from another conversation attaches the same running Host')
  await assert.rejects(ctx.appTools.execute('module_run', { name: project.name }), /belongs to conversation/)
  await assert.rejects(ctx.appTools.execute('module_remove', { name: project.name }), /belongs to conversation/)
  await ctx.modules.mountManifest(project.name)
  assert.equal(ctx.modules.list().find(row => row.name === project.name)?.pluginId, project.pluginId)
  assert.equal(ctx.dynamicCordisRunner.listPlugins(ctx.agent.native()).length, 0, 'project reload must not duplicate the definition in the selected conversation')
  await runtime.stopModules()
  assert.equal(ctx.session.selectedId, secondId)
  assert.equal(ctx.modules.list().find(row => row.name === project.name)?.status, 'disabled')
  assert.equal(ctx.dynamicCordisRunner.snapshot(owner).filter(plugin => plugin.activeRun).length, 0)
})

test('a writer lease refuses duplicate resume; invalid or missing IDs do not create sessions', async t => {
  const f = await fixture(t, () => ({ content: 'Recorded.' }))
  const first = await f.open()
  const id = first.ctx.session.sessionId
  await first.ctx.agent.run('Remember this turn.')
  const before = await readFile(join(f.rootDir, '.rove', 'sessions', `${id}.jsonl`), 'utf8')
  await assert.rejects(f.open(id), /already owned/)
  const child = spawn(process.execPath, ['--input-type=module', '-e', String.raw`
    const { createRoveRuntime } = await import(process.argv[1]);
    try {
      const runtime = await createRoveRuntime({ rootDir: process.argv[2], resumeSessionId: process.argv[3], profile: null });
      await runtime.dispose(); process.exitCode = 1;
    } catch (error) { console.log(error.message); }
  `, new URL('../dist/index.js', import.meta.url).href, f.rootDir, id], { stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL') })
  let stdout = ''
  child.stdout.on('data', chunk => { stdout += chunk })
  const [code] = await once(child, 'exit')
  assert.equal(code, 0)
  assert.match(stdout, /already owned/)
  assert.equal(await readFile(join(f.rootDir, '.rove', 'sessions', `${id}.jsonl`), 'utf8'), before)
  await assert.rejects(f.open('../escape'), /Saved session not found/)
  await assert.rejects(f.open('session-missing'), /Saved session not found/)
  assert.equal((await first.ctx.session.list()).length, 1)
  await first.dispose()
  const reopened = await f.open(id)
  await reopened.ctx.agent.run('Continue after the writer releases ownership.')
  assert.equal(f.requests.length, 2)
})

test('a torn display log preserves earlier preview records and recovers canonical model history', async t => {
  const f = await fixture(t, () => ({ content: 'Canonical reply.' }))
  const first = await f.open()
  const id = first.ctx.session.sessionId
  await first.ctx.model.configure(null)
  await first.ctx.agent.run('Local preview note.')
  await first.ctx.model.configure(f.options.profile)
  await first.ctx.agent.run('Durable model message.')
  await first.dispose()
  const path = join(f.rootDir, '.rove', 'sessions', `${id}.jsonl`)
  await appendFile(path, '{"torn":')
  const resumed = await f.open(id)
  assert.match(resumed.ctx.session.projectionWarning ?? '', /display details were damaged/)
  assert.equal(resumed.ctx.session.events.filter(event => event.type === 'user/message').length, 2)
  assert.ok(resumed.ctx.session.events.some(event => event.type === 'assistant/message' && event.data.text === 'Canonical reply.'))
  await resumed.ctx.agent.run('Another durable message.')
  await resumed.dispose()
  const again = await f.open(id)
  assert.equal(again.ctx.session.events.filter(event => event.type === 'user/message').length, 3)
  assert.match(await readFile(path, 'utf8'), /\{"torn":\n/)
})

test('hard crash after a tool side effect resumes with original unknown-outcome repair and no rerun', { timeout: 20000, skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t, index => index === 1 ? { content: null, tool_calls: [
    { id: 'crashed-tool', type: 'function', function: { name: 'crash_after_effect', arguments: '{}' } },
  ] } : { content: 'I will inspect the effect before deciding what to do next.' })
  const source = String.raw`
    import { appendFile } from 'node:fs/promises';
    const { createRoveRuntime } = await import(process.argv[1]);
    const runtime = await createRoveRuntime({ rootDir: process.argv[2], profile: { provider: 'fixture', model: 'saved-history', endpoint: process.argv[3] } });
    runtime.ctx.appTools.register({ name: 'crash_after_effect', description: 'Crash after a recorded side effect', parameters: {}, async execute() {
      await appendFile(process.argv[2] + '/effect.txt', 'effect\n');
      process.kill(process.pid, 'SIGKILL');
      await new Promise(() => {});
    } });
    console.log(runtime.ctx.session.sessionId);
    try { await runtime.ctx.agent.run('Run the crash fixture once.'); } finally { await runtime.dispose(); }
  `
  const child = spawn(process.execPath, ['--input-type=module', '-e', source, new URL('../dist/index.js', import.meta.url).href, f.rootDir, f.endpoint], { stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL') })
  let stdout = '', stderr = ''
  child.stdout.on('data', chunk => { stdout += chunk })
  child.stderr.on('data', chunk => { stderr += chunk })
  const [code, signal] = await once(child, 'exit')
  assert.equal(signal, 'SIGKILL', `child exited ${code}: ${stderr}`)
  const id = stdout.trim()
  assert.match(id, /^session-/)
  assert.equal(await readFile(join(f.rootDir, 'effect.txt'), 'utf8'), 'effect\n')
  const resumed = await f.open(id)
  const events = resumed.ctx.agent.native().session.snapshotEvents()
  const outcome = events.find(event => event.type === 'tool/result')
  assert.equal(outcome?.type === 'tool/result' && outcome.data.error?.code, 'TOOL_OUTCOME_UNKNOWN')
  assert.ok(events.some(event => event.type === 'turn/end' && event.data.reason.kind === 'interrupted'))
  assert.equal(resumed.ctx.agent.status().phase, 'cancelled')
  assert.equal(f.requests.length, 1)
  const action = resumed.ctx.session.events.find(event => event.type === 'agent/action' && event.data.phase === 'failed')
  assert.match(JSON.stringify(action), /Do not retry blindly/)
  await resumed.ctx.agent.run('Continue without repeating that side effect.')
  assert.match(JSON.stringify(f.requests[1].messages), /Do not retry blindly/)
  assert.equal(await readFile(join(f.rootDir, 'effect.txt'), 'utf8'), 'effect\n')
})
