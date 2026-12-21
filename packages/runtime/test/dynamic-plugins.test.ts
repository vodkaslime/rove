import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-dynamic-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null, agent: { requestTimeoutMs: 1500 } })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const agent = runtime.ctx.agent.native()
  const exec = (name: string, args: unknown = {}, owner = agent) => runtime.ctx.tools.execute({
    name, arguments: args, agent: owner, callId: ToolCallId(`fixture-${name}`), signal: new AbortController().signal,
  })
  const call = async (name: string, args: unknown = {}) => {
    const result = await exec(name, args)
    if (result.isError) throw new Error(result.error.message)
    return result.value as any
  }
  const define = (host: string, pluginId?: string) => call('cordis_define', {
    plugin: pluginId ? { kind: 'existing', pluginId } : { kind: 'new', idPrefix: 'demo' },
    name: 'demo-panel', purpose: 'A temporary developer capability', code: { host },
  })
  return { ...runtime, rootDir, agent, exec, call, define }
}

const source = (label: string) => `harness.handle('read', () => ${JSON.stringify(label)});
return { inject: ['moduleViews', 'tools'], apply(ctx) {
  ctx.moduleViews.publish({ module: 'demo-panel', title: 'Demo', text: ${JSON.stringify(label)}, values: {} });
  harness.registerTool(ctx, harness.defineTool({ name: 'demo_value', description: 'Read the current plugin value', parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute() { return ${JSON.stringify(label)} }
  }));
} }`

test('Host view navigation follows live Fiber ownership, including child scopes and competing publishers', async t => {
  const f = await fixture(t)
  let inventoryChanges = 0
  f.ctx.on('module/registry', () => { inventoryChanges++ })
  const source = `return { inject: ['moduleViews'], apply(ctx) {
    const publish = () => ctx.moduleViews.publish({ module: 'arbitrary-view-id', title: 'Shared label', text: 'First', values: {} });
    publish();
    harness.handle('publish', () => { publish(); return null; });
    harness.handle('remove', () => { ctx.moduleViews.remove('arbitrary-view-id'); return null; });
  } }`
  const first = await f.define(source)
  const running = await f.call('cordis_run', { ...first, mode: 'run' })
  // Native Cordis contributions can create child scopes; the dynamic Host guard remains unchanged.
  const fiber = f.ctx.dynamicCordisRunner.snapshot(f.agent).find(plugin => plugin.pluginId === first.pluginId)!.activeRun!.fiber!
  await fiber.ctx.plugin({ inject: ['moduleViews'], apply(ctx) {
    ctx.moduleViews.publish({ module: 'nested-view', title: 'Nested', text: '', values: {} })
    ctx.moduleViews.publish({ module: 'foreign-view', title: 'Other workspace', text: '', values: {} }, join(f.rootDir, 'other'))
  } })
  const keys = (id: string) => f.ctx.dynamicModules.all().find(plugin => plugin.pluginId === id)!.viewKeys
  assert.deepEqual(keys(first.pluginId), ['arbitrary-view-id', 'nested-view'])
  const before = inventoryChanges
  assert.deepEqual(await f.ctx.dynamicCordisRunner.invoke(first.pluginId, running.pluginRunId, 'publish', null), { ok: true, value: null })
  assert.equal(inventoryChanges, before, 'Live values do not reload the module inventory')
  assert.deepEqual(await f.ctx.dynamicCordisRunner.invoke(first.pluginId, running.pluginRunId, 'remove', null), { ok: true, value: null })
  assert.equal(inventoryChanges, before + 1)
  assert.deepEqual(keys(first.pluginId), ['nested-view'])
  assert.deepEqual(await f.ctx.dynamicCordisRunner.invoke(first.pluginId, running.pluginRunId, 'publish', null), { ok: true, value: null })
  assert.equal(inventoryChanges, before + 2)
  assert.deepEqual(keys(first.pluginId), ['nested-view', 'arbitrary-view-id'])
  const second = await f.define(`return { inject: ['moduleViews'], apply(ctx) {
    ctx.moduleViews.publish({ module: 'arbitrary-view-id', title: 'Shared label', text: 'Second', values: {} });
  } }`)
  await f.call('cordis_run', { ...second, mode: 'run' })
  assert.deepEqual(keys(first.pluginId), ['nested-view'])
  assert.deepEqual(keys(second.pluginId), ['arbitrary-view-id'])
  await f.call('cordis_stop', { pluginId: first.pluginId })
  assert.deepEqual(keys(first.pluginId), [])
  assert.deepEqual(keys(second.pluginId), ['arbitrary-view-id'])
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Second')
  await f.call('cordis_stop', { pluginId: second.pluginId })
  assert.deepEqual(keys(second.pluginId), [])
})

test('saving a plugin package preserves the selected source and refuses another conversation or cancellation', async t => {
  const f = await fixture(t)
  const first = await f.define(source('Original'))
  await f.define(source('Later version'), first.pluginId)
  const saved = await f.call('module_save_plugin', { ...first, name: 'saved-package', icon: 'module' })
  const draft = await f.ctx.modules.inspectDraft(saved.id)
  assert.equal(draft.source, source('Original'))
  assert.equal(draft.author?.sessionId, f.agent.id)
  assert.equal(draft.status, 'pending')
  assert.equal(f.ctx.moduleViews.list().length, 0)
  assert.equal(f.ctx.dynamicModules.list()[0]!.currentPackageId, undefined)
  await f.ctx.agent.select()
  const denied = await f.exec('module_save_plugin', { ...first, name: 'stolen-package', icon: 'module' }, f.ctx.agent.native())
  assert.equal(denied.isError, true)
  const controller = new AbortController()
  controller.abort(new Error('Cancelled before saving'))
  await assert.rejects(f.ctx.agents.withInitiator(f.agent, () => f.ctx.dynamicModules.save(first.pluginId, first.packageId, 'cancelled-package', controller.signal)), /Cancelled before saving/)
  assert.equal((await f.ctx.modules.listDrafts()).length, 1)
})

test('temporary plugins define without execution, update immutable versions, stop, restart, and undefine', async t => {
  const f = await fixture(t)
  const first = await f.define(source('First'))
  assert.equal(f.ctx.moduleViews.list().length, 0)
  await assert.rejects(access(join(f.rootDir, '.rove', 'modules', 'demo-panel')))
  const running = await f.call('cordis_run', { ...first, mode: 'run' })
  assert.equal(running.status, 'running')
  assert.equal(await f.call('demo_value'), 'First')
  const second = await f.define(source('Second'), first.pluginId)
  assert.equal(second.pluginId, first.pluginId)
  assert.notEqual(second.packageId, first.packageId)
  assert.equal(await f.call('demo_value'), 'First')
  await f.call('cordis_run', { ...second, mode: 'update' })
  assert.equal(await f.call('demo_value'), 'Second')
  assert.equal(f.ctx.dynamicModules.inspect(first.pluginId, first.packageId).code.host, source('First'))
  assert.equal((await f.ctx.dynamicCordisRunner.invoke(first.pluginId, running.pluginRunId, 'read', null)).ok, false)
  await f.call('cordis_stop', { pluginId: first.pluginId })
  assert.equal(f.ctx.moduleViews.list().length, 0)
  assert.equal((await f.exec('demo_value')).isError, true)
  assert.equal(f.ctx.dynamicModules.list()[0]?.packages.length, 2)
  await f.call('cordis_run', { ...second, mode: 'run' })
  assert.equal(await f.call('demo_value'), 'Second')
  await f.call('cordis_undefine', { pluginId: first.pluginId })
  assert.equal(f.ctx.dynamicModules.list().length, 0)
  assert.equal(f.ctx.moduleViews.list().length, 0)
})

test('failed replacement retains current and target identities and source, and another session cannot operate the plugin', async t => {
  const f = await fixture(t)
  const first = await f.define(source('Working'))
  await f.call('cordis_run', { ...first, mode: 'run' })
  const broken = await f.define('throw new Error("Repair this version")', first.pluginId)
  const failure = await f.exec('cordis_run', { ...broken, mode: 'update' })
  assert.equal(failure.isError, true)
  assert.equal(f.ctx.moduleViews.list().length, 0)
  const info = f.ctx.dynamicModules.list()[0]!
  assert.equal(info.currentPackageId, first.packageId)
  assert.equal(info.nextPackageId, broken.packageId)
  assert.match(info.latestRun!.error!.message, /Repair this version/)
  const other = await f.ctx.agents.create({ sessionId: SessionId('other-session'), meta: { cwd: f.rootDir } })
  try {
    // Original controllers can own Agents outside Rove's selected-conversation
    // adapter. Global inventory must not require that adapter's ready state.
    assert.equal(f.ctx.dynamicModules.all().find(plugin => plugin.pluginId === first.pluginId)?.sessionId, f.agent.id)
    assert.equal((await f.exec('cordis_inspect_self', { pluginId: first.pluginId }, other.agent)).isError, true)
    assert.equal((await f.exec('cordis_undefine', { pluginId: first.pluginId }, other.agent)).isError, true)
  } finally { await other.dispose() }
  await f.call('cordis_run', { ...first, mode: 'run' })
  assert.equal(await f.call('demo_value'), 'Working')
})

test('live inspection follows provider mount and unmount and returns exact Rove and Harness signatures', async t => {
  const f = await fixture(t)
  const query = (input?: unknown) => f.call('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'services', ...(input ? { input } : {}) })
  assert.ok((await f.call('cordis_inspect_list')).providers.some((provider: any) => provider.id === 'RoveRuntime'))
  const before = await query()
  assert.ok(before.data.services.some((service: any) => service.key === 'fs'))
  assert.ok(!before.data.services.some((service: any) => service.key === 'futureData'))
  const provider = f.ctx.plugin(ctx => { ctx.provide('futureData', { value: 'live' }) })
  await provider
  assert.ok((await query()).data.services.some((service: any) => service.key === 'futureData'))
  await provider.dispose()
  await assert.rejects(query({ service: 'futureData' }), /not mounted/)
  assert.match(JSON.stringify((await query({ service: 'moduleViews' })).data), /publish|ModuleView/)
  const terminals = JSON.stringify((await query({ service: 'terminal' })).data)
  assert.match(terminals, /listSessions\(workspaceRoot\?: string\)/)
  assert.match(terminals, /sessionInfo\(id: string\): TerminalInfo/)
  const modulePages = []
  let offset = 0
  do {
    const page = (await query({ service: 'modules', offset })).data
    modulePages.push(page)
    if (page.nextOffset === undefined) break
    assert.ok(page.nextOffset > offset)
    offset = page.nextOffset
  } while (true)
  assert.match(JSON.stringify(modulePages), /openProject\(\): Promise<void>/)
  assert.match(JSON.stringify((await query({ service: 'fs' })).data), /readText|FileTarget/)
  const toolNames: string[] = []
  let toolOffset: number | undefined
  do {
    const directory = await f.call('cordis_inspect_query', { platform: 'host', provider: 'Tool', method: 'listTools',
      ...(toolOffset === undefined ? {} : { input: { offset: toolOffset } }) })
    toolNames.push(...directory.data.tools.map((tool: { name: string }) => tool.name))
    toolOffset = directory.data.nextOffset
  } while (toolOffset !== undefined)
  assert.ok(toolNames.includes('cordis_define'))
})

test('unknown service and event queries remain failures and point to working discovery directories', async t => {
  const f = await fixture(t)
  for (const { method, field, known } of [
    { method: 'services', field: 'service', known: 'fs' },
    { method: 'events', field: 'event', known: 'terminal/change' },
  ]) {
    const query = { platform: 'host', provider: 'RoveRuntime', method }
    const missing = await f.exec('cordis_inspect_query', { ...query, input: { [field]: 'proposed-module-name' } })
    assert.ok(missing.isError)
    assert.match(missing.error.message, /proposed-module-name/)
    assert.ok(missing.error.message.includes(`method:"${method}"`))
    assert.match(missing.error.message, /omit input/)
    const directory = await f.call('cordis_inspect_query', query)
    const names = directory.data[method].map((row: { key?: string; name?: string }) => row.key ?? row.name)
    assert.ok(names.includes(known))
    assert.ok(!names.includes('proposed-module-name'))
    const exact = await f.exec('cordis_inspect_query', { ...query, input: { [field]: known } })
    assert.equal(exact.isError, false)
  }
  assert.equal(f.ctx.dynamicModules.list().length, 0)
})

test('saving an immutable version creates a reviewable project draft and preserves the running plugin', async t => {
  const f = await fixture(t)
  const pkg = await f.define(source('Keep running'))
  await f.call('cordis_run', { ...pkg, mode: 'run' })
  const draft = await f.ctx.dynamicModules.save(pkg.pluginId, pkg.packageId, 'saved-capability')
  assert.equal(draft.status, 'pending')
  const review = await f.ctx.modules.inspectDraft(draft.id)
  assert.equal(review.source, source('Keep running'))
  assert.deepEqual(review.origin, { sessionId: f.agent.id, pluginId: pkg.pluginId, packageId: pkg.packageId })
  assert.equal(await f.call('demo_value'), 'Keep running')
  // Stop the temporary instance before installing its identical named tool.
  await f.call('cordis_stop', { pluginId: pkg.pluginId })
  await f.ctx.modules.applyDraft(draft.id, review.digest)
  assert.equal(await readFile(join(f.rootDir, '.rove/modules/saved-capability/index.js'), 'utf8'), source('Keep running'))
  assert.equal(await f.call('demo_value'), 'Keep running')
})

test('panel activation attaches to a running Host version; stop-all clears project, temporary, and pending Client work', async t => {
  const f = await fixture(t)
  const pkg = await f.define(source('Panel run'))
  const first = await f.ctx.dynamicModules.run(pkg.pluginId, pkg.packageId)
  assert.equal(first.startedHere, true)
  const attached = await f.ctx.dynamicModules.run(pkg.pluginId, pkg.packageId)
  assert.equal(attached.pluginRunId, first.pluginRunId)
  assert.equal(attached.startedHere, false)
  assert.equal(f.ctx.dynamicModules.list()[0]?.latestRun?.client.status, 'absent')
  await f.ctx.modules.createGenerated({ name: 'project-note', template: 'note', description: 'Project view' }, 'local')
  const client = await f.call('cordis_define', { plugin: { kind: 'new', idPrefix: 'page' }, name: 'Client panel', purpose: 'Pending approval', code: { client: 'return () => {}' } })
  await f.call('cordis_run', { ...client, mode: 'run' })
  assert.equal(f.ctx.dynamicModules.list().find(plugin => plugin.pluginId === client.pluginId)?.latestRun?.status, 'awaiting-approval')
  const stopped = await f.stopModules()
  assert.deepEqual(stopped.sort(), ['project-note', pkg.pluginId, client.pluginId].sort())
  assert.equal(f.ctx.moduleViews.list().length, 0)
  assert.equal((await f.exec('demo_value')).isError, true)
  assert.ok(f.ctx.dynamicModules.list().every(plugin => !plugin.activeRun && !plugin.latestRun?.approvalRequestId))
  await f.ctx.dynamicModules.run(pkg.pluginId, pkg.packageId)
  assert.equal(await f.call('demo_value'), 'Panel run')
})

for (const project of [false, true]) test(`an asynchronous ${project ? 'project' : 'temporary'} Host handler failure wakes the real agent, which inspects and repairs the same plugin`, async t => {
  const f = await fixture(t)
  const brokenSource = `harness.handle('read', () => { throw new Error('Repair the live handler') }); return () => {}`
  let pkg: { pluginId: string; packageId: string }, run: { pluginRunId: string }
  if (project) {
    const draft = await f.ctx.modules.proposeSource({ name: 'repair-project', description: 'Repair a saved capability', summary: 'Install a handler', source: brokenSource, capabilities: [], baseDigest: null })
    const installed = await f.ctx.modules.applyDraft(draft.id, (await f.ctx.modules.inspectDraft(draft.id)).digest)
    pkg = { pluginId: installed.pluginId!, packageId: installed.packageId! }
    run = { pluginRunId: installed.runId! }
  } else {
    pkg = await f.define(brokenSource)
    run = await f.call('cordis_run', { ...pkg, mode: 'run' })
  }
  const requests: any[] = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    const calls = [
      { name: 'cordis_inspect_self', arguments: JSON.stringify({ pluginId: pkg.pluginId, packageId: pkg.packageId }) },
      { name: 'cordis_define', arguments: JSON.stringify({ plugin: { kind: 'existing', pluginId: pkg.pluginId }, name: 'demo-panel', purpose: 'Repair the handler', code: { host: `harness.handle('read', () => 'Repaired'); return () => {}` } }) },
      { name: 'cordis_run', arguments: JSON.stringify({ pluginId: pkg.pluginId, packageId: 'pkg-2', mode: 'update' }) },
    ]
    const call = calls[requests.length - 1]
    respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: `repair-${requests.length}`, type: 'function', function: call }] } : { content: 'The running capability is repaired.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); return new Promise<void>(resolve => server.close(() => resolve())) })
  const address = server.address(); assert.ok(address && typeof address === 'object')
  await f.ctx.model.configure({ provider: 'fixture', model: 'repair-agent', endpoint: `http://127.0.0.1:${address.port}` })
  assert.equal((await f.ctx.dynamicCordisRunner.invoke(pkg.pluginId, run.pluginRunId, 'read', null)).ok, false)
  await f.agent.whenIdle()
  await f.ctx.session.flush()
  assert.equal(requests.length, 4)
  assert.match(JSON.stringify(requests[0].messages), /Repair the live handler/)
  assert.match(JSON.stringify(requests[1].messages), /harness.handle/)
  const updated = f.ctx.dynamicModules.list()[0]!
  assert.equal(updated.pluginId, pkg.pluginId)
  assert.equal(updated.packages.length, 2)
  assert.equal(updated.currentPackageId, 'pkg-2')
  assert.deepEqual(await f.ctx.dynamicCordisRunner.invoke(pkg.pluginId, updated.activeRun!.pluginRunId, 'read', null), { ok: true, value: 'Repaired' })
  assert.equal(f.ctx.agent.status().phase, 'completed')
  assert.ok(f.ctx.session.events.some(event => event.type === 'agent/context' && String(event.data.text).includes('Repair the live handler')))
  if (project) {
    assert.equal(f.ctx.modules.list().find(module => module.name === 'repair-project')!.unsavedChanges, true)
    assert.equal((await f.ctx.modules.inspect('repair-project')).source, brokenSource)
    const draft = await f.ctx.dynamicModules.save(pkg.pluginId, updated.currentPackageId!, 'repair-project')
    await f.ctx.modules.applyDraft(draft.id, (await f.ctx.modules.inspectDraft(draft.id)).digest)
    const saved = f.ctx.modules.list().find(module => module.name === 'repair-project')!
    assert.equal(saved.unsavedChanges, false)
    assert.equal(saved.packageId, updated.currentPackageId)
    assert.equal(f.ctx.dynamicModules.list().length, 1)
    assert.match((await f.ctx.modules.inspect('repair-project')).source!, /Repaired/)
  }
})
