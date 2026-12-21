import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-workspace'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type { CordisDynamicPluginId, CordisDynamicPackageId } from '@deepseek-ai/dsh-cordis-host-runner/types'
import { createDesktopRuntime } from './desktop-runtime.js'
import { templateManifest, templateSource, type ModuleTemplate } from '../dist/module-manifest.js'
import * as TerminalPreferences from '../../../apps/desktop/electron/terminal-preferences.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-module-composition-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  await runtime.ctx.plugin(TerminalPreferences)
  const ctx = runtime.ctx, agent = ctx.agent.native(), runner = ctx.dynamicCordisRunner
  const execute = async (name: string, args: unknown, owner = agent) => {
    const result = await ctx.agents.withInitiator(owner, () => ctx.tools.execute({ name, arguments: args, agent: owner, callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal }))
    assert.equal(result.isError, false, JSON.stringify(result.content))
    return result.value as { pluginId: CordisDynamicPluginId; packageId: CordisDynamicPackageId; status: string }
  }
  const mount = async (name: string, template: ModuleTemplate, owner: Agent = agent) => {
    const manifest = templateManifest({ name, description: name, template }, 'local')
    // Exercise the exact shipped Host body through the original dynamic runner.
    const defined = await execute('cordis_define', { plugin: { kind: 'new', idPrefix: 'proof' }, name, purpose: name, code: { host: templateSource(manifest) } }, owner)
    await execute('cordis_run', { pluginId: defined.pluginId, packageId: defined.packageId, mode: 'run' }, owner)
    const call = async <T>(method: string, args: JsonValue = {}): Promise<T> => {
      const run = runner.snapshot(owner).find(item => item.pluginId === defined.pluginId)?.activeRun
      assert.ok(run, name)
      const result = await runner.invoke(defined.pluginId, run.pluginRunId, method, args)
      assert.equal(result.ok, true, JSON.stringify(result))
      const reply = (result as { ok: true; value: JsonValue }).value as { ok: boolean; value: T; message?: string }
      assert.equal(reply.ok, true, reply.message)
      return reply.value
    }
    return { call, stop: () => execute('cordis_stop', { pluginId: defined.pluginId }, owner),
      start: () => execute('cordis_run', { pluginId: defined.pluginId, packageId: defined.packageId, mode: 'run' }, owner) }
  }
  return { ctx, mount, rootDir }
}

interface Presets {
  namespace: string; revision: number; presets: Record<string, { name: string; values: Record<string, unknown> }>
  terminal: { revision: number; value: Record<string, unknown> }
}

test('preset module persists selected fields, rejects stale writes and retains preferences on disable', async t => {
  const { ctx, mount } = await fixture(t)
  const module = await mount('appearance-kit', 'terminal-presets')
  let state = await module.call<Presets>('read')
  await ctx.settings.update('rove-terminal', { scrollback: 4200, colors: { red: '#aabbcc' } })
  state = await module.call<Presets>('read')
  const saved = await module.call<Presets>('save', { id: 'preset-demo', name: 'Demo', values: { fontSize: 18, background: '#101820' }, revision: state.revision })
  assert.equal(saved.terminal.value.fontSize, state.terminal.value.fontSize, 'saving does not apply')
  await module.call('apply', { id: 'preset-demo', revision: saved.revision, terminalRevision: saved.terminal.revision })
  const applied = await module.call<Presets>('read')
  assert.equal(applied.terminal.value.fontSize, 18)
  assert.equal(applied.terminal.value.scrollback, 4200)
  assert.deepEqual(applied.terminal.value.colors, { red: '#aabbcc', background: '#101820' })
  await ctx.settings.update('rove-terminal', { fontSize: 20 })
  await assert.rejects(module.call('apply', { id: 'preset-demo', revision: applied.revision, terminalRevision: applied.terminal.revision }), /revision|conflict/i)
  assert.equal((ctx.settings.get('rove-terminal') as { fontSize: number }).fontSize, 20)
  await assert.rejects(module.call('save', { id: 'preset-demo', name: 'Lost', values: { fontSize: 14 }, revision: state.revision }), /revision|conflict/i)
  const current = await module.call<Presets>('read')
  await assert.rejects(module.call('save', { id: 'preset-invalid', name: 'Invalid', values: { fontSize: 99 }, revision: current.revision }), /range|maximum|max|32/i)
  await module.stop()
  assert.equal(ctx.settings.get(current.namespace), undefined)
  assert.equal((ctx.settings.get('rove-terminal') as { fontSize: number }).fontSize, 20)
  await module.start()
  assert.deepEqual((await module.call<Presets>('read')).presets, current.presets)
})

test('independent consumers use a discoverable filter over real output and recover from provider withdrawal', { timeout: 30000 }, async t => {
  const { ctx, mount } = await fixture(t)
  const filter = await mount('errors-only', 'output-filter')
  const first = await mount('first-view', 'output-inspector')
  const second = await mount('second-view', 'output-inspector')
  const filters = (await first.call<{ filters: Array<{ key: string; name: string }> }>('list')).filters
  assert.equal(filters.length, 1)
  assert.equal(filters[0]!.name, 'errors-only')
  const settings = await filter.call<{ revision: number }>('read')
  await filter.call('save', { revision: settings.revision, value: { contains: 'ERROR', excludes: 'ignored', caseSensitive: false, limit: 1 } })
  const terminal = await ctx.terminal.openSession({ name: 'Composition shell', connected: false })
  await delay(250)
  await ctx.terminal.writeSession(terminal.id, "printf 'ok\\nerror first\\nERROR second\\nerror ignored\\n'\n")
  let command = (await ctx.terminal.listCommands(terminal.id)).find(item => item.command.includes('error first'))
  for (let attempt = 0; (!command || command.status === 'running') && attempt < 50; attempt++) {
    await delay(100)
    command = (await ctx.terminal.listCommands(terminal.id)).find(item => item.command.includes('error first'))
  }
  assert.ok(command, 'real shell command markers')
  const args = { terminalId: terminal.id, commandId: command.id, filterKey: filters[0]!.key }
  type Output = { capture: { terminal: { id: string }; command: { id: string }; text: string }; result: { lines: Array<{ text: string }>; matched: number; truncated: boolean } }
  const output = await first.call<Output>('read', args)
  assert.equal(output.capture.terminal.id, terminal.id)
  assert.equal(output.capture.command.id, command.id)
  assert.equal(output.result.matched, 2)
  assert.equal(output.result.truncated, true)
  assert.equal(output.result.lines[0]!.text, 'error first')
  assert.deepEqual((await second.call<Output>('read', args)).result, output.result)
  const contract = await ctx.cordisInspect.query('host', filters[0]!.key, 'contract', {}, ctx.agent.native(), new AbortController().signal)
  assert.match(JSON.stringify(contract), /transform\(text: string\)/)
  await filter.stop()
  assert.deepEqual((await first.call<{ filters: unknown[] }>('list')).filters, [])
  await assert.rejects(first.call('read', args), /enabled output filter/)
  assert.ok(ctx.terminal.listSessions().some(item => item.id === terminal.id))
  await filter.start()
  assert.deepEqual((await first.call<Output>('read', args)).result, output.result)
  await first.stop()
  assert.deepEqual((await second.call<Output>('read', args)).result, output.result)
})

test('same-name modules retain distinct settings and filter bindings on a shared Host', async t => {
  const { ctx, mount, rootDir } = await fixture(t)
  const first = await mount('shared-filter', 'output-filter')
  const firstView = await mount('shared-view', 'output-inspector')
  const firstSettings = await first.call<{ revision: number; namespace: string; service: string }>('read')
  await first.call('save', { revision: firstSettings.revision, value: { contains: 'first' } })
  const other = join(rootDir, 'other'); await mkdir(other)
  const workspace = await ctx.workspaceRegistry.create(other)
  const created = await ctx.sessionController.create({ workspaceId: workspace.id })
  await ctx.agent.select(created.sessionId)
  const owner = ctx.agent.native()
  const second = await mount('shared-filter', 'output-filter', owner)
  const secondView = await mount('shared-view', 'output-inspector', owner)
  const secondSettings = await second.call<{ namespace: string; service: string; value: { contains: string } }>('read')
  assert.notEqual(secondSettings.namespace, firstSettings.namespace)
  assert.equal(secondSettings.value.contains, '')
  const filterKeys = async (view: typeof firstView) => (await view.call<{ filters: Array<{ key: string }> }>('list')).filters.map(row => row.key)
  assert.deepEqual(await filterKeys(firstView), [firstSettings.service])
  assert.deepEqual(await filterKeys(secondView), [secondSettings.service])
  await first.stop()
  assert.deepEqual(await filterKeys(firstView), [])
  assert.deepEqual(await filterKeys(secondView), [secondSettings.service])
})

test('terminal document capture pins filter instances and refuses source changes during original Host reads', { timeout: 30000 }, async t => {
  const { ctx, mount } = await fixture(t)
  const filter = await mount('capture-filter', 'output-filter'), output = await mount('document-output', 'terminal-to-editor')
  const settings = await filter.call<{ revision: number; service: string }>('read')
  await filter.call('save', { revision: settings.revision, value: { contains: 'line-', excludes: 'printf', limit: 1 } })
  const shell = process.env.SHELL; process.env.SHELL = '/bin/bash'
  let terminal: Awaited<ReturnType<typeof ctx.terminal.openSession>>
  try { terminal = await ctx.terminal.openSession({ name: 'Document capture', connected: false }) }
  finally { if (shell === undefined) delete process.env.SHELL; else process.env.SHELL = shell }
  await ctx.terminal.writeSession(terminal.id, "printf 'line-one\\nline-two\\n'\n")
  let command = (await ctx.terminal.listCommands(terminal.id)).find(row => row.command.includes('line-one'))
  for (let n = 0; (!command || command.status !== 'completed') && n < 100; n++) {
    await delay(50); command = (await ctx.terminal.listCommands(terminal.id)).find(row => row.command.includes('line-one'))
  }
  assert.equal(command?.status, 'completed')
  const args = { terminalId: terminal.id, commandId: command!.id, filterKey: settings.service }
  type Capture = { text: string; truncated: boolean; filter: { key: string; name: string; instanceId: string }; capture: { text: string; command: { id: string } } }
  const first = await output.call<Capture>('read', args)
  assert.equal(first.text, 'line-one'); assert.equal(first.truncated, true)
  assert.match(first.capture.text, /line-two/); assert.equal(first.capture.command.id, command!.id)
  const pinned = { ...args, filterInstanceId: first.filter.instanceId }
  assert.equal((await output.call<Capture>('read', pinned)).filter.instanceId, first.filter.instanceId)
  await assert.rejects(output.call('read', { ...args, terminalId: 'unrelated-terminal' }), /available terminal/)
  await assert.rejects(output.call('commands', { terminalId: 'unrelated-terminal' }), /available terminal/)
  await filter.stop(); await assert.rejects(output.call('read', pinned), /unavailable/)
  await filter.start(); await assert.rejects(output.call('read', pinned), /filter changed/)
  const replacement = await output.call<Capture>('read', args)
  assert.notEqual(replacement.filter.instanceId, first.filter.instanceId)

  // Hold an actual terminal read at its async boundary, then replace its provider.
  const terminalService = ctx.terminal, originalRead = terminalService.readCommand.bind(terminalService)
  let release!: () => void, arrived!: () => void
  const barrier = new Promise<void>(resolve => { release = resolve }), entered = new Promise<void>(resolve => { arrived = resolve })
  terminalService.readCommand = async (...input) => { const result = await originalRead(...input); arrived(); await barrier; return result }
  t.after(() => { terminalService.readCommand = originalRead; release() })
  const changed = assert.rejects(output.call('read', { ...args, filterInstanceId: replacement.filter.instanceId }), /filter changed/)
  await entered; await filter.stop(); await filter.start(); release(); await changed
  terminalService.readCommand = originalRead
  assert.equal((await ctx.terminal.listCommands(terminal.id)).length, 1, 'capture and reconnect do not execute shell commands')
  assert.equal(ctx.session.events.some(event => event.type === 'model/request'), false)
})
