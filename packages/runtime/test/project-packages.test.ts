import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm, access } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRoveRuntime } from '../dist/index.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-project-packages-'))
  let runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  return {
    rootDir, get ctx() { return runtime.ctx },
    async restart() { await runtime.dispose(); runtime = await createRoveRuntime({ rootDir, profile: null }) },
    define(code: { host?: string; client?: string }) {
      return runtime.ctx.dynamicCordisRunner.define({ sessionId: runtime.ctx.agent.native().id, plugin: { kind: 'new', idPrefix: 'keep' }, name: 'Saved capability', purpose: 'A reusable project capability', code })
    },
  }
}
const host = 'let value = 0; harness.handle("read", () => ++value); return () => {}'
const client = 'return { inject: ["slots"], apply(ctx) { ctx.slots.register({ name: "rove.workspace", id: "saved" }, () => React.createElement("p", null, "Saved UI")) } }'

test('saving and installing a running Host plugin promotes its identity without resetting handlers or copying a live instance', async t => {
  const f = await fixture(t)
  const pkg = f.define({ host })
  const first = await f.ctx.dynamicModules.run(pkg.pluginId, pkg.packageId)
  assert.equal(first.ok, true)
  const runId = f.ctx.dynamicModules.list()[0]!.activeRun!.pluginRunId
  const invoke = () => f.ctx.dynamicCordisRunner.invoke(pkg.pluginId, runId, 'read', null)
  assert.deepEqual(await invoke(), { ok: true, value: 1 })
  const draft = await f.ctx.dynamicModules.save(pkg.pluginId, pkg.packageId, 'kept-plugin')
  const review = await f.ctx.modules.inspectDraft(draft.id)
  const installed = await f.ctx.modules.applyDraft(draft.id, review.digest)
  assert.equal(installed.pluginId, pkg.pluginId)
  assert.equal(installed.packageId, pkg.packageId)
  assert.equal(installed.runId, runId)
  assert.equal(f.ctx.dynamicModules.list().length, 1)
  assert.equal(f.ctx.dynamicModules.list()[0]!.projectName, 'kept-plugin')
  assert.deepEqual(await invoke(), { ok: true, value: 2 })
  assert.equal(await readFile(join(f.rootDir, '.rove/modules/kept-plugin/index.js'), 'utf8'), host)
  await f.ctx.dynamicModules.stop(pkg.pluginId)
  assert.equal(f.ctx.modules.list().find(module => module.name === 'kept-plugin')!.status, 'disabled')
  await f.restart()
  assert.equal(f.ctx.modules.list().find(module => module.name === 'kept-plugin')!.status, 'disabled')
})

test('both source halves survive draft and app restarts, require explicit activation, and share one Harness definition', async t => {
  const f = await fixture(t)
  const pkg = f.define({ host, client })
  const draft = await f.ctx.dynamicModules.save(pkg.pluginId, pkg.packageId, 'interactive-project')
  await f.restart()
  const review = await f.ctx.modules.inspectDraft(draft.id)
  assert.equal(review.source, host)
  assert.equal(review.clientSource, client)
  assert.equal(review.manifest.schemaVersion, 2)
  const installed = await f.ctx.modules.applyDraft(draft.id, review.digest, 'prepare')
  assert.equal(installed.status, 'available')
  assert.equal(installed.hasClientHalf, true)
  assert.equal(f.ctx.dynamicModules.list()[0]!.activeRun, undefined)
  assert.equal(await readFile(join(f.rootDir, '.rove/modules/interactive-project/client.js'), 'utf8'), client)
  const second = await f.ctx.modules.mountManifest('interactive-project', undefined, undefined, 'prepare')
  assert.equal(second.pluginId, installed.pluginId)
  assert.equal(second.packageId, installed.packageId)
  const requested = await f.ctx.modules.mountManifest('interactive-project')
  assert.equal(requested.status, 'awaiting-approval')
  await f.ctx.modules.stopAll()
  assert.equal(f.ctx.dynamicModules.list()[0]!.latestRun!.approvalRequestId, undefined)
  await f.restart()
  assert.equal(f.ctx.modules.list().find(module => module.name === 'interactive-project')!.status, 'disabled')
  assert.equal(f.ctx.dynamicModules.list().length, 0)
})

test('Client-only modules review and guard exact bytes, back up both halves, and remove retired entry files', async t => {
  const f = await fixture(t)
  const proposal = { name: 'client-project', description: 'A saved interface', summary: 'Save the interface', capabilities: [], baseDigest: null, clientSource: client }
  const draft = await f.ctx.modules.proposeSource(proposal)
  const original = await f.ctx.modules.inspectDraft(draft.id)
  const draftFile = join(f.rootDir, '.rove/module-drafts', `${draft.id}.json`)
  const tampered = JSON.parse(await readFile(draftFile, 'utf8'))
  tampered.clientSource += '\n// changed after review'
  await writeFile(draftFile, JSON.stringify(tampered))
  await assert.rejects(f.ctx.modules.applyDraft(draft.id, original.digest, 'prepare'), /changed after review/)
  const reviewed = await f.ctx.modules.inspectDraft(draft.id)
  await f.ctx.modules.applyDraft(draft.id, reviewed.digest, 'prepare')
  await assert.rejects(access(join(f.rootDir, '.rove/modules/client-project/index.js')))
  const current = await f.ctx.modules.inspect('client-project')
  assert.equal(current.source, undefined)
  const update = await f.ctx.modules.proposeSource({ ...proposal, source: host, clientSource: client + '\n// new', baseDigest: current.digest })
  const updateReview = await f.ctx.modules.inspectDraft(update.id)
  const clientPath = join(f.rootDir, '.rove/modules/client-project/client.js')
  await writeFile(clientPath, client + '\n// external edit')
  await assert.rejects(f.ctx.modules.applyDraft(update.id, updateReview.digest, 'prepare'), /installed files changed/)
  await writeFile(clientPath, current.clientSource!)
  await writeFile(join(f.rootDir, '.rove/modules/client-project/README.md'), 'Preserve project notes')
  await f.ctx.modules.applyDraft(update.id, updateReview.digest, 'prepare')
  const applied = await f.ctx.modules.inspectDraft(update.id)
  assert.equal(await readFile(join(applied.backupPath!, 'client.js'), 'utf8'), current.clientSource)
  assert.equal(await readFile(join(f.rootDir, '.rove/modules/client-project/README.md'), 'utf8'), 'Preserve project notes')
  const both = await f.ctx.modules.inspect('client-project')
  const hostOnly = await f.ctx.modules.proposeSource({ ...proposal, source: host, clientSource: undefined, baseDigest: both.digest })
  await f.ctx.modules.applyDraft(hostOnly.id, (await f.ctx.modules.inspectDraft(hostOnly.id)).digest)
  assert.equal((await f.ctx.modules.inspect('client-project')).manifest.schemaVersion, 1)
  await assert.rejects(access(clientPath))
  const hostReview = await f.ctx.modules.inspectDraft(hostOnly.id)
  assert.equal(await readFile(join(hostReview.backupPath!, 'index.js'), 'utf8'), host)
  assert.equal(await readFile(join(hostReview.backupPath!, 'client.js'), 'utf8'), client + '\n// new')
})
