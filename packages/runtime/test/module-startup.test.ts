import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRoveRuntime } from '../dist/index.js'

const host = 'let value = 0; harness.handle("read", () => ++value); return () => {}'
const client = 'return { apply() {} }'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-module-startup-'))
  let runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  return {
    rootDir, get ctx() { return runtime.ctx },
    async restart() { await runtime.dispose(); runtime = await createRoveRuntime({ rootDir, profile: null }) },
    async install(name: string, clientSource?: string) {
      const draft = await runtime.ctx.modules.proposeSource({ name, description: name, summary: 'Keep this capability', capabilities: [], source: host, clientSource, baseDigest: null })
      const review = await runtime.ctx.modules.inspectDraft(draft.id)
      await runtime.ctx.modules.applyDraft(draft.id, review.digest, 'prepare')
      return runtime.ctx.modules.inspect(name)
    },
  }
}

test('reviewed startup choices restore custom Host modules, preserve manual modules and respect Disable', async t => {
  const f = await fixture(t)
  const saved = await f.install('startup-counter')
  await f.install('manual-counter')
  await f.ctx.modules.setStartup(saved.key, true, saved.digest)
  await f.restart()
  const counter = f.ctx.modules.list().find(row => row.name === saved.key)!
  assert.equal(counter.startup, 'automatic')
  assert.equal(counter.status, 'active')
  assert.equal(f.ctx.modules.list().find(row => row.name === 'manual-counter')!.status, 'available')
  assert.equal(await f.ctx.modules.invoke(saved.key, counter.runId!, 'read'), 1)
  await f.ctx.modules.loadProjectModules()
  assert.equal(await f.ctx.modules.invoke(saved.key, counter.runId!, 'read'), 2)
  await f.ctx.modules.stop(saved.key)
  await f.restart()
  assert.equal(f.ctx.modules.list().find(row => row.name === saved.key)!.status, 'disabled')
  await f.ctx.modules.mountManifest(saved.key, saved.digest)
  await f.ctx.modules.setStartup(saved.key, false)
  assert.equal(f.ctx.modules.list().find(row => row.name === saved.key)!.status, 'active')
  await f.restart()
  assert.equal(f.ctx.modules.list().find(row => row.name === saved.key)!.status, 'available')
})

test('changed source pauses startup until the new bytes are reviewed, without losing other choices', async t => {
  const f = await fixture(t)
  const saved = await f.install('changing-counter')
  const other = await f.install('other-counter')
  await f.ctx.modules.setStartup(saved.key, true, saved.digest)
  await f.ctx.modules.setStartup(other.key, true, other.digest)
  await writeFile(join(f.rootDir, '.rove/modules/changing-counter/index.js'), host + '\n// External edit')
  await assert.rejects(f.ctx.modules.setStartup(saved.key, true, saved.digest), /changed after review/i)
  await f.restart()
  assert.equal(f.ctx.modules.list().find(row => row.name === saved.key)!.startup, 'changed')
  assert.equal(f.ctx.modules.list().find(row => row.name === saved.key)!.status, 'available')
  assert.equal(f.ctx.modules.list().find(row => row.name === other.key)!.status, 'active')
  const current = await f.ctx.modules.inspect(saved.key)
  await f.ctx.modules.setStartup(saved.key, true, current.digest)
  await f.restart()
  assert.equal(f.ctx.modules.list().find(row => row.name === saved.key)!.status, 'active')
  assert.equal(JSON.parse(await readFile(join(f.rootDir, '.rove/module-state.json'), 'utf8')).startup[saved.key], current.digest)
})

test('Client startup prepares exact saved source without an Agent run request and Stop withdraws its eligibility', async t => {
  const f = await fixture(t)
  const saved = await f.install('startup-interface', client)
  await f.ctx.modules.setStartup(saved.key, true, saved.digest)
  await f.restart()
  const candidates = await f.ctx.modules.startupClients()
  assert.equal(candidates.length, 1)
  const { module, plugin } = candidates[0]!
  assert.equal(module.status, 'available')
  assert.equal(plugin.latestRun, undefined)
  assert.equal(plugin.activeRun, undefined)
  await f.ctx.modules.stop(module.name)
  assert.deepEqual(await f.ctx.modules.startupClients(), [])
  assert.equal(f.ctx.modules.list().find(row => row.name === module.name)!.status, 'disabled')
})

test('an unchanged template can use manual startup and an invalid startup record fails explicitly', async t => {
  const f = await fixture(t)
  await f.ctx.modules.createGenerated({ name: 'manual-template', description: 'A note', template: 'note' })
  await f.ctx.modules.setStartup('manual-template', false)
  await f.restart()
  assert.equal(f.ctx.modules.list().find(row => row.name === 'manual-template')!.status, 'available')
  const path = join(f.rootDir, '.rove/module-state.json')
  const state = JSON.parse(await readFile(path, 'utf8'))
  state.startup['manual-template'] = true
  await writeFile(path, JSON.stringify(state))
  await assert.rejects(f.ctx.modules.loadProjectModules(), /Invalid module startup state/)
})

test('installed module packages retain their own startup choice and changed package source pauses it', async t => {
  const f = await fixture(t)
  await f.install('package-counter')
  const directory = join(f.rootDir, '.rove/modules/package-counter')
  const name = 'package:@startup/counter'
  const register = async (version: string) => {
    await f.ctx.modules.registerPackage({ name: '@startup/counter', version, directory })
    await f.ctx.modules.openProject()
  }
  await register('1.0.0')
  const saved = await f.ctx.modules.inspect(name)
  await f.ctx.modules.setStartup(name, true, saved.digest)
  await f.restart(); await register('1.0.0')
  assert.equal(f.ctx.modules.list().find(row => row.name === name)!.status, 'active')
  assert.equal(f.ctx.modules.list().find(row => row.name === 'package-counter')!.status, 'available')
  await writeFile(join(directory, 'index.js'), host + '\n// Package update')
  await f.restart(); await register('2.0.0')
  const updated = f.ctx.modules.list().find(row => row.name === name)!
  assert.equal(updated.version, '2.0.0')
  assert.equal(updated.startup, 'changed')
  assert.equal(updated.status, 'available')
})

test('startup inspection leaves an Agent-requested Client update awaiting its original approval', async t => {
  const f = await fixture(t)
  const saved = await f.install('reviewed-interface', client)
  await f.ctx.modules.setStartup(saved.key, true, saved.digest)
  await f.restart()
  const plugin = (await f.ctx.modules.startupClients())[0]!.plugin
  const next = f.ctx.dynamicCordisRunner.define({ sessionId: f.ctx.agent.native().id, plugin: { kind: 'existing', pluginId: plugin.pluginId }, name: 'An unreviewed update', purpose: 'Different code', code: { host, client: client + '\n// Unsaved version' } })
  await f.ctx.dynamicCordisRunner.run(f.ctx.agent.native(), next.pluginId, next.packageId, 'run')
  const request = f.ctx.dynamicCordisRunner.inspectPlugin(f.ctx.agent.native(), next.pluginId).latestRun!.approvalRequestId
  assert.ok(request)
  assert.deepEqual(await f.ctx.modules.startupClients(), [])
  assert.equal(f.ctx.dynamicCordisRunner.inspectPlugin(f.ctx.agent.native(), next.pluginId).latestRun!.approvalRequestId, request)
})
