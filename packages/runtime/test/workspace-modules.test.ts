import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, access } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { CordisDynamicPluginId, CordisDynamicPluginRunId } from '@deepseek-ai/dsh-cordis-host-runner'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { createClientTransport } from '../dist/index.js'
import { createDesktopRuntime } from './desktop-runtime.js'

async function fixture(t: test.TestContext, parent = tmpdir()) {
  const root = await mkdtemp(join(parent, '.rove-workspace-modules-'))
  const directories = [join(root, 'project-a'), join(root, 'project-b')]
  await Promise.all(directories.map(path => mkdir(path)))
  let runtime = await createDesktopRuntime({ rootDir: directories[0], profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const first = runtime.ctx.agent.native()
  const workspace = await runtime.ctx.workspaceRegistry.create(directories[1]!)
  const created = await runtime.ctx.sessionController.create({ workspaceId: workspace.id })
  await runtime.ctx.agent.select(created.sessionId)
  const second = runtime.ctx.agent.native()
  await runtime.ctx.agent.select(first.id)
  return {
    directories, first, second,
    get ctx() { return runtime.ctx },
    in<T>(agent: Agent, work: () => T) { return runtime.ctx.agents.withInitiator(agent, work) },
    async restart() {
      await runtime.dispose()
      runtime = await createDesktopRuntime({ rootDir: directories[0], profile: null, resumeSessionId: first.id })
      await runtime.ctx.agent.select(second.id)
      const resumed = runtime.ctx.agent.native()
      return { first: runtime.ctx.agent.native(first.id), second: resumed }
    },
  }
}

test('global module source is shared while live runs and views retain workspace ownership', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  const { ctx, first, second } = f
  assert.equal(first.session.header.cwd, f.directories[0])
  assert.equal(second.session.header.cwd, f.directories[1])
  const a = await f.in(first, () => ctx.modules.createGenerated({ name: 'shared-name', description: 'Shared source' }))
  assert.equal(a.sessionId, first.id)
  assert.equal(a.manifestPath, join(ctx.modules.modulesDir, 'shared-name/module.json'))
  await assert.rejects(f.in(second, () => ctx.modules.createGenerated({ name: 'shared-name', description: 'Duplicate' })), /already exists/)

  const b = await f.in(second, () => ctx.modules.mountManifest('shared-name'))
  assert.notEqual(a.runId, b.runId)
  assert.equal((await f.in(first, () => ctx.modules.inspect('shared-name'))).manifest.description, 'Shared source')
  assert.equal((await f.in(second, () => ctx.modules.inspect('shared-name'))).manifest.description, 'Shared source')
  assert.equal(f.in(first, () => ctx.moduleViews.list())[0]?.text, 'Shared source')
  assert.equal(f.in(second, () => ctx.moduleViews.list())[0]?.text, 'Shared source')
  assert.deepEqual(ctx.moduleViews.list(f.directories[0]).map(view => view.module), ['shared-name'])
  assert.deepEqual(ctx.moduleViews.list(f.directories[1]).map(view => view.module), ['shared-name'])
  await assert.rejects(access(join(f.directories[1], '.rove/modules/shared-name/module.json')), { code: 'ENOENT' })
})

test('global module drafts are visible across workspace sessions', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  const { ctx, first, second } = f
  const source = `return { inject: ['moduleViews', 'workspace'], apply(ctx) {
    ctx.moduleViews.publish({ module: 'shared-draft', title: 'Shared', text: ctx.workspace.rootDir, values: {} });
  } }`
  const draft = await f.in(first, () => ctx.modules.proposeSource({
    name: 'shared-draft', description: 'Global draft', summary: 'Review a global module', capabilities: [], baseDigest: null, source,
  }))
  const review = await f.in(second, () => ctx.modules.inspectDraft(draft.id))
  assert.equal(review.author?.sessionId, first.id)
  assert.equal(f.in(first, () => ctx.modules.modulesDir), f.in(second, () => ctx.modules.modulesDir))
  const applied = await f.in(second, () => ctx.modules.applyDraft(draft.id, review.digest))
  assert.equal(applied.status, 'active')
  assert.equal((await f.in(second, () => ctx.modules.inspect('shared-draft'))).manifest.scope, 'global')
  assert.equal(f.in(second, () => ctx.moduleViews.list())[0]?.text, f.directories[1])
  assert.equal((await f.in(second, () => ctx.modules.listDrafts()))[0]?.status, 'applied')
})

test('direct Client Remote activation keeps explicit view directories without turning a user gesture into an Agent action', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  const { ctx, first, second } = f
  const transport = await createClientTransport(ctx)
  const changes: Array<{ rootDir: string; count: number }> = []
  ctx.on('module/views', (views, rootDir) => { changes.push({ rootDir, count: views.length }) })
  const request = (method: string, args: object) => {
    const rpcId = crypto.randomUUID()
    return ctx.agents.withoutInitiator(() => transport.request(rpcId, `/api/dynamicCordisRunner/${method}`, {
      type: 'client-request', rpcId, method: `dynamicCordisRunner/${method}`, payload: { args },
    }))
  }
  const source = (directory: string) => `return { inject: ['moduleViews', 'workspace', 'agents'], apply(ctx) {
    const publish = () => {
      ctx.moduleViews.publish({ module: 'remote-view', title: 'Remote', text: 'Explicit workspace', values: {} }, ${JSON.stringify(directory)});
      return { agentless: ctx.agents.currentInitiator() === undefined, launchRoot: ctx.workspace.rootDir };
    };
    publish(); harness.handle('publish', publish);
  } }`
  const runs = []
  for (const [index, agent] of [first, second].entries()) {
    const defined = ctx.dynamicCordisRunner.define({ sessionId: agent.id, plugin: { kind: 'new', idPrefix: 'view' }, name: 'Remote view', purpose: 'Explicit workspace publication', code: { host: source(f.directories[index]!), client: 'return () => {}' } })
    const response = await request('runHostHalf', { agentId: agent.id, pluginId: defined.pluginId, packageId: defined.packageId, mode: 'run', requestId: null, approveFutureVersions: false })
    assert.equal(response.result.ok, true, JSON.stringify(response))
    if (!response.result.ok) throw new Error('Remote activation failed')
    const result = response.result.value as { ok: boolean; pluginRunId: string }
    assert.equal(result.ok, true)
    runs.push({ pluginId: defined.pluginId, pluginRunId: result.pluginRunId })
  }
  await ctx.agent.select(first.id)
  const invoked = await request('invoke', { ...runs[1], method: 'publish', args: null })
  assert.deepEqual(invoked.result, { ok: true, value: { ok: true, value: { agentless: true, launchRoot: f.directories[0] } } })
  for (const directory of f.directories) assert.equal(ctx.moduleViews.list(directory).length, 1)
  assert.deepEqual(changes.at(-1), { rootDir: f.directories[1], count: 1 })
  const stopped = await request('stopFromPanel', { agentId: second.id, pluginId: runs[1]!.pluginId })
  assert.equal(stopped.result.ok, true)
  assert.equal(ctx.moduleViews.list(f.directories[0]).length, 1)
  assert.deepEqual(ctx.moduleViews.list(f.directories[1]), [])
  assert.deepEqual(changes.at(-1), { rootDir: f.directories[1], count: 0 })
})

test('original file tools and subprocess defaults use each initiating Session directory after selection changes', { timeout: 30000 }, async t => {
  // Harness deliberately permits platform temporary areas. Exercise sibling
  // workspace denial outside those areas without changing its policy.
  const f = await fixture(t, fileURLToPath(new URL('.', import.meta.url)))
  const { ctx, first, second } = f
  const call = (agent: Agent, name: string, args: object) => ctx.tools.execute({ agent, name, arguments: args, callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
  await ctx.agent.select(second.id)
  for (const [index, agent] of [first, second].entries()) {
    assert.equal(ctx.sandboxPolicy.resolve({ session: agent.session }).workspaceRoot, f.directories[index])
    const result = await call(agent, 'write', { file_path: 'owned.txt', content: `Project ${index}` })
    assert.equal(result.isError, false, JSON.stringify(result))
    assert.equal(await readFile(join(f.directories[index]!, 'owned.txt'), 'utf8'), `Project ${index}`)
    const command = await f.in(agent, () => ctx.terminal.run(process.execPath, ['-e', 'process.stdout.write(process.cwd())']))
    assert.equal(command.code, 0)
    assert.equal(command.stdout, f.directories[index])
  }
  const refused = await call(second, 'write', { file_path: join(f.directories[0]!, 'wrong-project.txt'), content: 'Outside B' })
  assert.equal(refused.isError, true)
  await assert.rejects(access(join(f.directories[0]!, 'wrong-project.txt')), { code: 'ENOENT' })
})

test('one installed source package provides independent project runs and withdraws both with its original Cordis owner', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  const { ctx, first, second } = f
  const draft = await f.in(first, () => ctx.modules.proposeSource({ name: 'counter-source', description: 'Reusable counter', summary: 'Save counter', capabilities: [], baseDigest: null,
    source: 'let value = 0; harness.handle("read", () => ++value); return () => {}',
  }))
  const review = await f.in(first, () => ctx.modules.inspectDraft(draft.id))
  await f.in(first, () => ctx.modules.applyDraft(draft.id, review.digest))
  const owner = ctx.plugin({ inject: ['modules'], async apply(pluginCtx) {
    await pluginCtx.modules.registerPackage({ name: 'workspace-counter', version: '1.0.0', directory: join(f.directories[0]!, '.rove/modules/counter-source') })
  } })
  await owner
  const key = 'package:workspace-counter'
  const [a, b] = await Promise.all([first, second].map(agent => f.in(agent, () => ctx.modules.mountManifest(key))))
  assert.notEqual(a!.pluginId, b!.pluginId)
  assert.equal(await f.in(first, () => ctx.modules.invoke(key, a!.runId!, 'read')), 1)
  assert.equal(await f.in(first, () => ctx.modules.invoke(key, a!.runId!, 'read')), 2)
  assert.equal(await f.in(second, () => ctx.modules.invoke(key, b!.runId!, 'read')), 1)
  await f.in(first, () => ctx.modules.stop(key))
  assert.equal(f.in(second, () => ctx.modules.list()).find(item => item.name === key)?.status, 'active')
  await owner.dispose()
  for (const agent of [first, second]) {
    assert.equal(f.in(agent, () => ctx.modules.list()).some(item => item.name === key), false)
    assert.equal(ctx.dynamicCordisRunner.listPlugins(agent).some(item => item.pluginId === a!.pluginId || item.pluginId === b!.pluginId), false)
  }
})
