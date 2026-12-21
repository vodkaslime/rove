import { createDesktopRuntime } from './desktop-runtime.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { PluginInventorySnapshot } from '@deepseek-ai/dsh-host-plugin-inventory/types'
import { createClientTransport } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'
import * as TerminalPreferences from '../../../apps/desktop/electron/terminal-preferences.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-plugin-settings-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  const transport = await createClientTransport(runtime.ctx)
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const request = async (method: string, args: Record<string, unknown> = {}) => {
    const id = crypto.randomUUID()
    return (await transport.request(id, `/api/${method}`, { type: 'client-request', rpcId: id, method, payload: { args } })).result
  }
  const namespaces = async () => {
    const result = await request('settings/describe')
    assert.ok(result.ok, JSON.stringify(result))
    return (result.value as { namespaces: Array<{ ns: string; revision: number; value: Record<string, unknown> }> }).namespaces
  }
  const update = async (ns: string, patch: Record<string, unknown>) => {
    const section = (await namespaces()).find(row => row.ns === ns)!
    const result = await request('settings/update', { ns, patch, expectedRevision: section.revision })
    assert.ok(result.ok, JSON.stringify(result))
    return section.revision
  }
  return { ...runtime, rootDir, request, namespaces, update }
}

test('original inventory reports real application Loader entries and their live lifecycle', async t => {
  const f = await fixture(t)
  const inventory = async () => {
    const result = await f.request('pluginInventory/list')
    assert.ok(result.ok, JSON.stringify(result))
    return result.value as PluginInventorySnapshot
  }
  const initial = await inventory()
  assert.ok(initial.agentPresets?.some(preset => preset.id === 'rove' && preset.rows.some(row => row.moduleName === '@deepseek-ai/dsh-tool-cordis')))
  assert.deepEqual(initial.entries.map(row => row.entryId), [...f.ctx.loader.entries()].filter(entry => !entry.options.group).map(entry => entry.id))
  for (const id of ['bash', 'agent-loop', 'settings', 'plugin-inventory', 'dynamic-runner', 'terminal']) {
    assert.equal(initial.entries.find(row => row.entryId === `include:${id}`)?.fiberPhase, 'active', id)
  }
  assert.equal(initial.entries.find(row => row.entryId === 'include:bash')?.moduleName, '@deepseek-ai/dsh-bash-sandbox')
  assert.equal(initial.entries.find(row => row.entryId === 'include:terminal')?.moduleName, 'cordis:rove-terminal')
  assert.ok(f.ctx.get('system'))
  await f.ctx.loader.update('include:system', { disabled: true })
  assert.equal(f.ctx.get('system'), undefined)
  assert.deepEqual((await inventory()).entries.find(row => row.entryId === 'include:system'), {
    entryId: 'include:system', moduleName: 'cordis:rove-system', enabled: false, fiberPhase: null,
  })
  await f.ctx.loader.update('include:system', { disabled: false })
  assert.ok(f.ctx.get('system'))
  assert.equal((await inventory()).entries.find(row => row.entryId === 'include:system')?.fiberPhase, 'active')
  await f.ctx.loader.resolve('include').subtree!.remove('system')
  assert.equal((await inventory()).entries.some(row => row.entryId === 'include:system'), false)
  await assert.rejects(f.request('pluginInventory/disable', { entryId: 'include:bash' }), /404/)
})

test('plugin settings change real shell execution, reject invalid and stale writes, and reset to composition defaults', { timeout: 15000 }, async t => {
  const f = await fixture(t)
  const base = (await f.namespaces()).find(row => row.ns === 'shell')!
  const revision = await f.update('shell', { timeoutMs: 1000, maxOutputBytes: 16 })
  const output = await f.ctx.shell.run(f.ctx.shell.resolve({ command: "printf 'abcdefghijklmnopqrstuvwxyz'" }))
  assert.equal(output.stdout.truncated, true)
  assert.ok(output.stdout.spillPath)
  assert.equal(await readFile(output.stdout.spillPath, 'utf8'), 'abcdefghijklmnopqrstuvwxyz')
  const timed = await f.ctx.shell.run(f.ctx.shell.resolve({ command: 'sleep 60' }))
  assert.equal(timed.timedOut, true)
  assert.equal(timed.timeoutMs, 1000)
  const stale = await f.request('settings/update', { ns: 'shell', patch: { maxOutputBytes: 100 }, expectedRevision: revision })
  assert.equal(stale.ok, false)
  if (!stale.ok) assert.equal(stale.error.code, 'settings/conflict')
  const current = (await f.namespaces()).find(row => row.ns === 'shell')!
  const invalid = await f.request('settings/update', { ns: 'shell', patch: { timeoutMs: -1 }, expectedRevision: current.revision })
  assert.equal(invalid.ok, false)
  if (!invalid.ok) assert.equal(invalid.error.code, 'settings/rejected')
  const reset = await f.request('settings/mutate', { ns: 'shell', expectedRevision: current.revision, ops: [
    { op: 'unset', path: ['timeoutMs'] }, { op: 'unset', path: ['maxOutputBytes'] },
  ] })
  assert.ok(reset.ok, JSON.stringify(reset))
  assert.equal(f.ctx.shell.resolve({ command: 'true' }).timeoutMs, base.value.timeoutMs)
  const restored = await f.ctx.shell.run(f.ctx.shell.resolve({ command: "printf 'abcdefghijklmnopqrstuvwxyz'" }))
  assert.equal(restored.stdout.truncated, false)
})

test('saved Agent loop parallelism changes the next actual model tool group', { timeout: 15000 }, async t => {
  const f = await fixture(t)
  let calls = 0, active = 0, peak = 0
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) { /* Drain the actual model request. */ }
    const tool_calls = ++calls % 2 ? [1, 2, 3].map(id => ({ id: `call-${calls}-${id}`, type: 'function', function: { name: 'parallel_probe', arguments: '{}' } })) : undefined
    respondCompletion(response, { choices: [{ message: tool_calls ? { tool_calls } : { content: 'Finished' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); return new Promise<void>(resolve => server.close(() => resolve())) })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  await f.ctx.model.configure({ provider: 'fixture', model: 'fixture', endpoint: `http://127.0.0.1:${address.port}/v1`, apiKey: 'fixture' })
  await f.ctx.sessionController.selectModel({ sessionId: f.ctx.agent.native().id, provider: 'rove', model: 'fixture' })
  f.ctx.tools.register(defineTool({
    name: 'parallel_probe', description: 'Observe overlapping tool execution', parameters: {}, isConcurrencySafe: () => true,
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute() {
      active++; peak = Math.max(peak, active)
      try { await delay(60); return 'done' } finally { active-- }
    },
  }))
  await f.ctx.agent.run('Run three independent calls')
  assert.equal(peak, 1)
  peak = 0
  await f.update('agent-loop', { maxParallelToolCalls: 2 })
  await f.ctx.agent.run('Run three independent calls again')
  assert.equal(peak, 2)
  assert.equal(active, 0)
})

test('original runner object literals can mutate Settings while class instances and stale revisions still fail', async t => {
  const f = await fixture(t)
  await f.ctx.plugin(TerminalPreferences)
  const initial = (await f.namespaces()).find(row => row.ns === 'rove-terminal')!
  assert.ok(initial)
  const agent = f.ctx.agent.native()
  const execute = async (name: string, args: unknown) => {
    const result = await f.ctx.tools.execute({ name, arguments: args, agent, callId: ToolCallId(`settings-${name}`), signal: new AbortController().signal })
    assert.equal(result.isError, false, JSON.stringify(result.content))
    return result.value as { pluginId: string; packageId: string; status?: string }
  }
  const defined = await execute('cordis_define', { plugin: { kind: 'new', idPrefix: 'prefs' }, name: 'Terminal preferences', purpose: 'Configure the existing terminal without restarting it', code: { host: `
    return { inject: ['settings'], async apply(ctx) {
      const read = () => ctx.settings.describe().find(row => row.ns === 'rove-terminal');
      await ctx.settings.mutate('rove-terminal', [{ op: 'set', path: ['colors'], value: { background: '#101820', red: '#f07178' } }], read().revision);
      await ctx.settings.update('rove-terminal', { colors: { cursor: '#d7f064' } }, read().revision);
      await ctx.settings.mutate('rove-terminal', [{ op: 'set', path: [], value: { ...read().user, fontSize: 15 } }], read().revision);
      let refused = 0;
      class Operation { op = 'set'; path = ['fontSize']; value = 24; }
      try { await ctx.settings.mutate('rove-terminal', [new Operation()], read().revision); } catch { refused++; }
      try { await ctx.settings.update('rove-terminal', { colors: { background: new Date() } }, read().revision); } catch { refused++; }
      if (refused !== 2) throw new Error('Settings admitted non-plain data.');
    } };
  ` } })
  assert.equal((await execute('cordis_run', { ...defined, mode: 'run' })).status, 'running')
  const saved = (await f.namespaces()).find(row => row.ns === 'rove-terminal')!
  assert.equal(saved.value.fontSize, 15)
  assert.deepEqual(saved.value.colors, { background: '#101820', red: '#f07178', cursor: '#d7f064' })
  const stale = await f.request('settings/mutate', { ns: saved.ns, expectedRevision: initial.revision, ops: [{ op: 'set', path: ['fontSize'], value: 20 }] })
  assert.equal(stale.ok, false)
  if (!stale.ok) assert.equal(stale.error.code, 'settings/conflict')
  await execute('cordis_stop', { pluginId: defined.pluginId })
  assert.deepEqual((await f.namespaces()).find(row => row.ns === saved.ns)!.value, saved.value)
})
