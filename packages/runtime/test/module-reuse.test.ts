import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoveRuntime, type ModuleSourceSnapshot } from '../dist/index.js'
import { readModuleSource } from '../dist/module-source.js'

const saved: ModuleSourceSnapshot = {
  manifest: { schemaVersion: 2, name: 'source-kit', version: '1.2.3', description: 'Reusable saved source', source: 'local', scope: 'workspace', entry: 'index.js', clientEntry: 'client.js', capabilities: ['view.publish'] },
  source: `return { inject: ['moduleViews'], apply(ctx) { ctx.moduleViews.publish({ module: 'source-kit', title: 'Imported kit', text: 'Original source', values: {} }); } }`,
  clientSource: `return { inject: ['slots'], apply(ctx) { ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'original-view-id' }, () => React.createElement('p', null, 'Original view'))); } }`,
}
async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-module-reuse-'))
  let runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  return { rootDir, get ctx() { return runtime.ctx }, restart: async () => { await runtime.dispose(); runtime = await createRoveRuntime({ rootDir, profile: null }) } }
}

test('source snapshots exclude extra files, reject malformed entries and never evaluate code', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-import-source-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const directory = join(root, 'source-kit'); await mkdir(directory)
  await writeFile(join(directory, 'module.json'), JSON.stringify(saved.manifest))
  await writeFile(join(directory, 'index.js'), 'throw new Error("This must not execute while importing")')
  await writeFile(join(directory, 'client.js'), saved.clientSource!)
  await writeFile(join(directory, 'settings.json'), '{"credential":"fixture-only"}')
  const snapshot = await readModuleSource(directory)
  assert.match(snapshot.source!, /must not execute/)
  assert.equal(snapshot.clientSource, saved.clientSource)
  assert.equal(JSON.stringify(snapshot).includes('fixture-only'), false)
  await symlink(directory, join(root, 'linked'))
  await assert.rejects(readModuleSource(join(root, 'linked')), /regular directory/)
  await rm(join(directory, 'index.js'))
  await symlink(join(directory, 'settings.json'), join(directory, 'index.js'))
  await assert.rejects(readModuleSource(directory), /regular module file/)
  await writeFile(join(directory, 'module.json'), JSON.stringify({ ...saved.manifest, entry: '../outside.js' }))
  await assert.rejects(readModuleSource(directory), /requires clientEntry/)
})

test('imported source becomes an exact review draft and saves disabled across restart without defining or running a plugin', async t => {
  const f = await fixture(t)
  const draft = await f.ctx.modules.proposeImport(saved, 'my-kit')
  const review = await f.ctx.modules.inspectDraft(draft.id)
  assert.equal(review.source, saved.source)
  assert.equal(review.clientSource, saved.clientSource)
  assert.equal(review.manifest.name, 'my-kit')
  assert.equal(review.manifest.version, '1.2.3')
  assert.equal(review.manifest.source, 'local')
  assert.equal(review.origin, undefined)
  await assert.rejects(readFile(join(f.rootDir, '.rove/modules/my-kit/module.json')), { code: 'ENOENT' })
  await assert.rejects(f.ctx.modules.applyDraft(draft.id, 'stale', 'save'), /changed after review/)
  const module = await f.ctx.modules.applyDraft(draft.id, review.digest, 'save')
  assert.equal(module.status, 'disabled')
  assert.equal(module.startup, 'manual')
  assert.equal(module.pluginId, undefined)
  assert.equal(f.ctx.dynamicModules.all().length, 0)
  assert.equal(f.ctx.moduleViews.list().length, 0)
  assert.equal((await f.ctx.modules.inspectDraft(draft.id)).status, 'applied')
  assert.deepEqual((await readdir(join(f.rootDir, '.rove/modules/my-kit'))).sort(), ['client.js', 'index.js', 'module.json'])
  await f.restart()
  assert.equal(f.ctx.modules.list().find(module => module.name === 'my-kit')?.status, 'disabled')
  assert.equal(f.ctx.moduleViews.list().length, 0)
  assert.equal(f.ctx.dynamicModules.all().length, 0)
  await assert.rejects(f.ctx.modules.proposeImport(saved, 'my-kit'), /already exists/)
  await assert.rejects(f.ctx.modules.proposeImport(saved, '../escape'), /module name/)
  await assert.rejects(f.ctx.modules.proposeImport({ ...saved, clientSource: undefined }, 'missing-half'), /match the manifest/)
})

test('competing imports cannot overwrite a newly saved module and installed source stays independent', async t => {
  const f = await fixture(t)
  const directory = join(f.rootDir, 'installed'); await mkdir(directory)
  await writeFile(join(directory, 'module.json'), JSON.stringify(saved.manifest))
  await writeFile(join(directory, 'index.js'), saved.source!)
  await writeFile(join(directory, 'client.js'), saved.clientSource!)
  await f.ctx.modules.registerPackage({ name: '@fixture/kit', version: '9.0.0', directory })
  const installed = await f.ctx.modules.inspect('package:@fixture/kit')
  const first = await f.ctx.modules.proposeImport(installed, 'local-kit')
  const second = await f.ctx.modules.proposeImport(installed, 'local-kit')
  await f.ctx.modules.applyDraft(first.id, (await f.ctx.modules.inspectDraft(first.id)).digest, 'save')
  const conflicting = await f.ctx.modules.inspectDraft(second.id)
  assert.match(conflicting.conflict!, /files changed/)
  await assert.rejects(f.ctx.modules.applyDraft(second.id, conflicting.digest, 'save'), /files changed/)
  await writeFile(join(f.rootDir, '.rove/modules/local-kit/index.js'), '// Edited local copy\n' + saved.source)
  assert.equal((await f.ctx.modules.inspect('package:@fixture/kit')).digest, installed.digest)
  assert.equal(await readFile(join(directory, 'index.js'), 'utf8'), saved.source)
})

test('saving an update retains the original run and backup, pauses startup and enables the saved version explicitly', async t => {
  const f = await fixture(t)
  await f.ctx.modules.createGenerated({ name: 'work-note', description: 'Original work' })
  const original = await f.ctx.modules.inspect('work-note')
  const run = f.ctx.modules.list().find(module => module.name === 'work-note')!.runId
  const updated = original.source!.replaceAll('Original work', 'Saved update')
  const draft = await f.ctx.modules.proposeSource({ name: 'work-note', description: 'Saved update', summary: 'Save for later', source: updated, capabilities: [], baseDigest: original.digest })
  await f.ctx.modules.applyDraft(draft.id, (await f.ctx.modules.inspectDraft(draft.id)).digest, 'save')
  const module = f.ctx.modules.list().find(module => module.name === 'work-note')!
  assert.equal(module.runId, run)
  assert.equal(module.savedChanges, true)
  assert.equal(module.startup, 'manual')
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Original work')
  const applied = await f.ctx.modules.inspectDraft(draft.id)
  assert.equal(await readFile(join(applied.backupPath!, 'index.js'), 'utf8'), original.source)
  await f.restart()
  assert.equal(f.ctx.moduleViews.list().length, 0)
  await f.ctx.modules.mountManifest('work-note')
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Saved update')
  assert.equal(f.ctx.modules.list().find(module => module.name === 'work-note')!.savedChanges, undefined)
})
