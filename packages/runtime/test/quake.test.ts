import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { createDesktopRuntime } from './desktop-runtime.js'
import { readModulePackage } from '../dist/module-packages.js'

const require = createRequire(import.meta.url)
const tar = require('tar')

test('the Quake package preserves reviewable source and exposes validated settings through the original Host', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-quake-host-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null, settingsPath: join(root, 'settings.json') })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const ctx = runtime.ctx, key = 'package:@rove/quake'
  await ctx.modules.loadProjectModules()
  assert.equal(ctx.modules.list().find(item => item.name === key)?.startup, 'manual')
  assert.equal(ctx.settings.describe().some(item => item.ns.startsWith('rove-quake-')), false)
  const source = await ctx.modules.inspect(key)
  const archive = join(root, 'quake.tgz'), unpacked = join(root, 'unpacked')
  await ctx.modules.exportPackage(key, source.digest, { name: '@example/quake', version: '1.0.0' }, archive)
  await mkdir(unpacked)
  await tar.x({ file: archive, cwd: unpacked })
  const shared = await readModulePackage(join(unpacked, 'package'))
  assert.equal(shared.source, source.source)
  assert.equal(shared.clientSource, source.clientSource)
  assert.equal(shared.manifestText, source.manifestText)
  assert.equal(JSON.parse(await readFile(join(unpacked, 'package/package.json'), 'utf8')).exports['.'], './plugin.js')
  const agent = ctx.agent.native()
  const execute = async (name: string, args: unknown) => {
    const result = await ctx.agents.withInitiator(agent, () => ctx.tools.execute({ name, arguments: args, agent,
      callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal }))
    assert.equal(result.isError, false, JSON.stringify(result.content))
    return result.value as { pluginId: string; packageId: string }
  }
  const plugin = await execute('cordis_define', { plugin: { kind: 'new', idPrefix: 'quake' }, name: 'Quake settings', purpose: 'Verify the shipped settings contract', code: { host: source.source } })
  await execute('cordis_run', { ...plugin, mode: 'run' })
  const row = () => ctx.settings.describe().find(item => item.ns.startsWith('rove-quake-'))!
  assert.deepEqual(row().value, { scope: 'app', strength: 'medium', enterTrigger: 'all' })
  for (const [field, value] of [['scope', 'window'], ['strength', 'extreme'], ['enterTrigger', 'any-key']] as const) {
    await assert.rejects(ctx.settings.mutate(row().ns, [{ op: 'set', path: [field], value }], row().revision))
  }
  const revision = row().revision
  await ctx.settings.mutate(row().ns, [{ op: 'set', path: ['scope'], value: 'pane' }], revision)
  assert.equal((row().value as { scope: string }).scope, 'pane')
  await assert.rejects(ctx.settings.mutate(row().ns, [{ op: 'set', path: ['scope'], value: 'app' }], revision), /revision|conflict/i)
  await ctx.dynamicModules.stop(plugin.pluginId)
  assert.equal(row(), undefined)
  assert.equal(ctx.session.events.some(event => event.type === 'model/request'), false)
})
