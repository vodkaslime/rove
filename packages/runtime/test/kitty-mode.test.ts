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

test('the Kitty package preserves reviewable source and exposes validated settings through the original Host', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-kitty-host-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null, composition: { settingsPath: join(root, 'settings.json') } })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const ctx = runtime.ctx, key = 'package:@rove/kitty-mode'
  await ctx.modules.loadProjectModules()
  assert.equal(ctx.modules.list().find(item => item.name === key)?.startup, 'manual')
  assert.equal(ctx.settings.describe().some(item => item.ns.startsWith('rove-kitty-')), false)
  const source = await ctx.modules.inspect(key)
  const archive = join(root, 'kitty.tgz'), unpacked = join(root, 'unpacked')
  await ctx.modules.exportPackage(key, source.digest, { name: '@example/kitty', version: '1.0.0' }, archive)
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
  const plugin = await execute('cordis_define', { plugin: { kind: 'new', idPrefix: 'kitty' }, name: 'Kitty settings', purpose: 'Verify the shipped settings contract', code: { host: source.source } })
  await execute('cordis_run', { ...plugin, mode: 'run' })
  const row = () => ctx.settings.describe().find(item => item.ns.startsWith('rove-kitty-'))!
  const defaults = {
    type: 'cyber',
    cyber: { coat: 'tuxedo', size: 32, intervalSeconds: 30, edge: 'top', glow: 'vivid' },
    siamese: { coat: 'seal', accessory: 'none', pace: 'playful', size: 32, intervalSeconds: 30, edge: 'top' },
    orange: { coat: 'honey', expression: 'bright', pace: 'amble', size: 32, intervalSeconds: 30, edge: 'top' },
  }
  assert.deepEqual(row().value, defaults)
  for (const [path, value] of [
    [['type'], 'ginger'], [['cyber', 'coat'], 'siamese'], [['cyber', 'glow'], 'flashing'],
    [['siamese', 'size'], 999], [['siamese', 'coat'], 'tuxedo'], [['siamese', 'accessory'], 'hat'],
    [['orange', 'expression'], 'laser'], [['orange', 'pace'], 'playful'],
    [['orange', 'intervalSeconds'], 0], [['orange', 'intervalSeconds'], 10.5], [['orange', 'intervalSeconds'], 181],
  ] as const) {
    await assert.rejects(ctx.settings.mutate(row().ns, [{ op: 'set', path: [...path], value }], row().revision))
  }
  const revision = row().revision
  await ctx.settings.mutate(row().ns, [{ op: 'set', path: ['cyber', 'coat'], value: 'cream' }], revision)
  await assert.rejects(ctx.settings.mutate(row().ns, [{ op: 'set', path: ['type'], value: 'siamese' }], revision), /revision|conflict/i)
  await ctx.settings.mutate(row().ns, [
    { op: 'set', path: ['type'], value: 'siamese' },
    { op: 'set', path: ['siamese', 'accessory'], value: 'ribbon' },
    { op: 'set', path: ['siamese', 'size'], value: 24 },
    { op: 'set', path: ['orange', 'size'], value: 40 },
    { op: 'set', path: ['orange', 'expression'], value: 'curious' },
  ], row().revision)
  const profiles = row().value as typeof defaults
  assert.equal(profiles.cyber.coat, 'cream')
  assert.equal(profiles.cyber.size, 32)
  assert.equal(profiles.siamese.size, 24)
  assert.equal(profiles.orange.size, 40)
  for (const type of ['big-orange', 'cyber', 'siamese']) {
    await ctx.settings.mutate(row().ns, [{ op: 'set', path: ['type'], value: type }], row().revision)
    assert.deepEqual(row().value, { ...profiles, type })
  }
  // Restart the real Host runner with each previous flat profile. Migration
  // must persist through the existing provider and preserve the user's choice.
  for (const coat of ['ginger', 'tuxedo', 'cream', 'cute', 'big-orange']) {
    await ctx.settings.mutate(row().ns, [
      ...['type', 'cyber', 'siamese', 'orange'].map(field => ({ op: 'unset' as const, path: [field] })),
      { op: 'set', path: ['coat'], value: coat }, { op: 'set', path: ['size'], value: 24 },
      { op: 'set', path: ['edge'], value: 'bottom' }, { op: 'set', path: ['glow'], value: 'soft' },
      { op: 'set', path: ['intervalSeconds'], value: 17 },
    ], row().revision)
    await ctx.dynamicModules.stop(plugin.pluginId)
    await execute('cordis_run', { ...plugin, mode: 'run' })
    const migrated = row().value as typeof defaults
    assert.equal(migrated.type, coat === 'cute' ? 'siamese' : coat === 'big-orange' ? 'big-orange' : 'cyber')
    assert.equal(migrated.cyber.coat, ['tuxedo', 'ginger', 'cream'].includes(coat) ? coat : 'tuxedo')
    assert.equal(migrated.cyber.glow, 'soft')
    for (const profile of [migrated.cyber, migrated.siamese, migrated.orange]) {
      assert.equal(profile.size, 24)
      assert.equal(profile.edge, 'bottom')
      assert.equal(profile.intervalSeconds, 17)
    }
    const saved = JSON.parse(await readFile(join(root, 'settings.json'), 'utf8'))[row().ns]
    assert.equal(saved.type, migrated.type)
    for (const field of ['coat', 'size', 'edge', 'glow', 'intervalSeconds']) assert.equal(field in saved, false)
  }
  // Retiring a type must preserve all its settings and never overwrite an
  // explicitly configured replacement. The ordinary Host owns this migration.
  for (const [coat, mapped] of [['milk', 'seal'], ['blush', 'chocolate'], ['mist', 'blue']]) {
    await ctx.settings.mutate(row().ns, [
      { op: 'set', path: ['type'], value: 'cute' },
      { op: 'unset', path: ['siamese'] },
      { op: 'set', path: ['cute'], value: { coat, size: 40, edge: 'bottom', intervalSeconds: 19, accessory: 'ribbon', pace: 'gentle' } },
    ], row().revision)
    await ctx.dynamicModules.stop(plugin.pluginId)
    await execute('cordis_run', { ...plugin, mode: 'run' })
    assert.deepEqual((row().value as typeof defaults).siamese, {
      coat: mapped, size: 40, edge: 'bottom', intervalSeconds: 19, accessory: 'ribbon', pace: 'gentle',
    })
    const saved = JSON.parse(await readFile(join(root, 'settings.json'), 'utf8'))[row().ns]
    assert.equal(saved.type, 'siamese')
    assert.equal('cute' in saved, false)
  }
  await ctx.settings.mutate(row().ns, [
    { op: 'set', path: ['type'], value: 'big-orange' },
    { op: 'set', path: ['cute'], value: { coat: 'milk', size: 24, pace: 'playful' } },
  ], row().revision)
  await ctx.dynamicModules.stop(plugin.pluginId)
  await execute('cordis_run', { ...plugin, mode: 'run' })
  assert.equal((row().value as typeof defaults).type, 'big-orange')
  assert.equal((row().value as typeof defaults).siamese.coat, 'blue')
  assert.equal((row().value as typeof defaults).siamese.size, 40)
  assert.equal((row().value as typeof defaults).siamese.pace, 'gentle')
  // The retired slit-eye expression migrates without changing the cat's other
  // choices or either of the independent companion profiles.
  const beforeExpression = structuredClone(row().value) as typeof defaults
  await ctx.settings.mutate(row().ns, [{ op: 'set', path: ['orange', 'expression'], value: 'sleepy' }], row().revision)
  await ctx.dynamicModules.stop(plugin.pluginId)
  await execute('cordis_run', { ...plugin, mode: 'run' })
  assert.deepEqual(row().value, { ...beforeExpression, orange: { ...beforeExpression.orange, expression: 'bright' } })
  assert.equal(JSON.parse(await readFile(join(root, 'settings.json'), 'utf8'))[row().ns].orange.expression, 'bright')
  await ctx.dynamicModules.stop(plugin.pluginId)
  assert.equal(row(), undefined)
  assert.equal(ctx.session.events.some(event => event.type === 'model/request'), false)
})
