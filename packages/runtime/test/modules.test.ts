import { mkdtemp, readFile, writeFile, mkdir, readdir, rm, symlink, access } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoveRuntime } from '../dist/index.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-modules-'))
  let runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  return { rootDir, get ctx() { return runtime.ctx }, restart: async () => {
    await runtime.dispose()
    runtime = await createRoveRuntime({ rootDir, profile: null })
  } }
}

test('saves editable Host bodies, restores views, preserves provenance and returns serializable DTOs', async t => {
  const f = await fixture(t)
  const description = 'Text with `backticks`, ${expressions}, quotes " and a newline\nend'
  const created = await f.ctx.modules.createGenerated({ name: '9-notes', description, template: 'note' })
  assert.equal(created.source, 'generated')
  assert.equal(created.icon, 'note')
  assert.equal(f.ctx.moduleViews.list()[0]?.text, description)
  const source = await readFile(join(f.rootDir, '.rove/modules/9-notes/index.js'), 'utf8')
  assert.match(source, /ctx\.effect/)
  assert.equal('plugin' in created, false)
  assert.doesNotThrow(() => structuredClone(f.ctx.modules.list()))
  assert.doesNotThrow(() => structuredClone(f.ctx.session.events))
  await f.restart()
  assert.equal(f.ctx.modules.list().find(m => m.name === '9-notes')?.source, 'generated')
  assert.equal(f.ctx.modules.list().find(m => m.name === '9-notes')?.icon, 'note')
  assert.equal(f.ctx.moduleViews.list()[0]?.text, description)
})

test('real metrics update, disable clears effects, and restart preserves disabled state', { timeout: 10000 }, async t => {
  const f = await fixture(t)
  await f.ctx.modules.createGenerated({ name: 'my-machine', description: 'Machine metrics', template: 'system-metrics' })
  const initial = f.ctx.moduleViews.list()[0]!
  assert.ok(Number(initial.values['Memory total (GiB)']) > 0)
  await delay(1100)
  assert.notEqual(f.ctx.moduleViews.list()[0]?.updatedAt, initial.updatedAt)
  await f.ctx.modules.unregister('my-machine')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
  await delay(1100)
  assert.deepEqual(f.ctx.moduleViews.list(), [])
  await f.restart()
  assert.equal(f.ctx.modules.list().find(m => m.name === 'my-machine')?.status, 'disabled')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
  await f.ctx.modules.mountManifest('my-machine')
  assert.equal(f.ctx.moduleViews.list().length, 1)
})

test('preserves a custom semantic icon through source drafts', async t => {
  const f = await fixture(t)
  const draft = await f.ctx.modules.proposeSource({
    name: 'mail-watch', description: 'Watch mail', summary: 'Adds a mail view',
    source: "return { apply(ctx) { ctx.moduleViews.publish({ module: 'mail-watch', title: 'Mail', text: 'Ready', values: {} }) } }",
    capabilities: ['view.publish'], baseDigest: null, icon: 'mail',
  })
  assert.equal((await f.ctx.modules.inspectDraft(draft.id)).manifest.icon, 'mail')
})

test('the Agent module proposal tool accepts an omitted icon and retains it on updates', async t => {
  const f = await fixture(t)
  const source = "return { inject: ['moduleViews'], apply(ctx) { ctx.moduleViews.publish({ module: 'icon-module', title: 'Icon', text: 'Ready', values: {} }) } }"
  const created = await f.ctx.appTools.execute('module_propose', {
    name: 'icon-module', description: 'Icon module', summary: 'Publish an icon test view.', capabilities: ['view.publish'], baseDigest: null, source,
  }) as { id: string }
  assert.equal((await f.ctx.modules.inspectDraft(created.id)).manifest.icon, undefined)
  await f.ctx.modules.applyDraft(created.id, (await f.ctx.modules.inspectDraft(created.id)).digest)
  const current = await f.ctx.modules.inspect('icon-module')
  const updated = await f.ctx.modules.proposeSource({
    name: 'icon-module', description: 'Updated icon module', summary: 'Set an icon.', capabilities: ['view.publish'], baseDigest: current.digest, source, icon: 'activity',
  })
  assert.equal((await f.ctx.modules.inspectDraft(updated.id)).manifest.icon, 'activity')
  await f.ctx.modules.applyDraft(updated.id, (await f.ctx.modules.inspectDraft(updated.id)).digest)
  const changed = await f.ctx.modules.inspect('icon-module')
  const retained = await f.ctx.modules.proposeSource({
    name: 'icon-module', description: 'Retained icon module', summary: 'Retain the existing icon.', capabilities: ['view.publish'], baseDigest: changed.digest, source,
  })
  assert.equal((await f.ctx.modules.inspectDraft(retained.id)).manifest.icon, 'activity')
})

test('Host reload uses current source and a stale file-review digest is refused', async t => {
  const f = await fixture(t)
  await f.ctx.modules.createGenerated({ name: 'my-note', description: 'First text' })
  const entry = join(f.rootDir, '.rove/modules/my-note/index.js')
  const original = await readFile(entry, 'utf8')
  await writeFile(entry, original.replace('First text', 'Edited text'))
  await f.ctx.modules.mountManifest('my-note')
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Edited text')
  const reviewed = await f.ctx.modules.inspect('my-note')
  await writeFile(entry, original.replace('First text', 'Another edit'))
  await assert.rejects(f.ctx.modules.mountManifest('my-note', reviewed.digest), /changed after review/)
  const current = await f.ctx.modules.inspect('my-note')
  await f.ctx.modules.mountManifest('my-note', current.digest)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Another edit')
  await f.restart()
  assert.equal(f.ctx.modules.list().find(m => m.name === 'my-note')?.status, 'available')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
})

test('discovery never evaluates new or edited JavaScript and isolates invalid manifests', async t => {
  const f = await fixture(t)
  await f.ctx.modules.createGenerated({ name: 'good-note', description: 'Still works' })
  await f.ctx.modules.createGenerated({ name: 'edited-note', description: 'Needs review' })
  const marker = join(f.rootDir, 'executed.txt')
  await writeFile(join(f.rootDir, '.rove/modules/edited-note/index.js'), `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, 'executed'); return () => {}`)
  await mkdir(join(f.rootDir, '.rove/modules/bad-note'))
  await writeFile(join(f.rootDir, '.rove/modules/bad-note/module.json'), '{')
  await f.restart()
  assert.equal(f.ctx.modules.list().find(m => m.name === 'good-note')?.status, 'active')
  assert.equal(f.ctx.modules.list().find(m => m.name === 'edited-note')?.status, 'available')
  assert.equal(f.ctx.modules.list().find(m => m.name === 'bad-note')?.status, 'error')
  await assert.rejects(readFile(marker), { code: 'ENOENT' })
})

test('editing only a template Client half withdraws automatic startup trust', async t => {
  const f = await fixture(t)
  await f.ctx.modules.createGenerated({ name: 'saved-filter', description: 'Filter', template: 'output-filter' })
  assert.equal((await f.ctx.modules.inspect('saved-filter')).knownTemplate, true)
  assert.equal(f.ctx.modules.list().find(m => m.name === 'saved-filter')?.startup, 'automatic')
  const entry = join(f.rootDir, '.rove/modules/saved-filter/client.js')
  await writeFile(entry, (await readFile(entry, 'utf8')) + '\n// User modification requires review.\n')
  assert.equal((await f.ctx.modules.inspect('saved-filter')).knownTemplate, false)
  await f.restart()
  const module = f.ctx.modules.list().find(m => m.name === 'saved-filter')!
  assert.equal(module.status, 'available')
  assert.equal(module.startup, 'manual')
})

test('rejects traversal, symlinks, code injection through tools, and overwriting modules', async t => {
  const f = await fixture(t)
  await assert.rejects(f.ctx.modules.createGenerated({ name: '../outside', description: 'Bad path' }))
  await assert.rejects(f.ctx.modules.createGenerated({ name: 'bad-icon', description: 'Bad icon', icon: 'Not a safe icon' }), /icon/i)
  await assert.rejects(f.ctx.modules.createGenerated({ name: 'workspace-inspector', description: 'Reserved' }))
  await assert.rejects(f.ctx.appTools.execute('module_create', { name: 'bad-code', description: 'Bad', source: 'process.exit()' }), /unexpected property|additional propert|source/)
  const result = await Promise.allSettled([
    f.ctx.modules.createGenerated({ name: 'same-name', description: 'First' }),
    f.ctx.modules.createGenerated({ name: 'same-name', description: 'Second' }),
  ])
  assert.equal(result[0]?.status, 'fulfilled')
  assert.equal(result[1]?.status, 'rejected')
  const manifestPath = join(f.rootDir, '.rove/modules/same-name/module.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  await writeFile(manifestPath, JSON.stringify({ ...manifest, entry: '../outside.mjs' }))
  await assert.rejects(f.ctx.modules.mountManifest('same-name'), /index.js/)
  if (process.platform !== 'win32') {
    const outside = join(f.rootDir, 'external')
    await mkdir(outside)
    await symlink(outside, join(f.rootDir, '.rove/modules/symlink-module'))
    await assert.rejects(f.ctx.modules.inspect('symlink-module'), /regular project directory/)
    assert.deepEqual(await readdir(outside), [])
  }
})

test('failed startup disposes already-registered effects and does not report an active module', async t => {
  const f = await fixture(t)
  let cleaned = false
  await assert.rejects(f.ctx.modules.mount({ name: 'broken-plugin', description: 'Fails at startup', version: '1.0.0', source: 'local', plugin: ctx => {
    ctx.effect(() => () => { cleaned = true })
    throw new Error('Startup failure')
  } }), /Startup failure/)
  assert.equal(cleaned, true)
  assert.equal(f.ctx.modules.list().find(m => m.name === 'broken-plugin')?.status, 'error')
})

test('concurrent events are committed in order and match the persisted log', async t => {
  const f = await fixture(t)
  await Promise.all(Array.from({ length: 20 }, (_, index) => f.ctx.session.append('agent/action', { index })))
  const file = join(f.rootDir, '.rove/sessions', f.ctx.session.sessionId + '.jsonl')
  const disk = (await readFile(file, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  assert.deepEqual(disk, f.ctx.session.events)
  assert.deepEqual(disk.map(event => event.id), disk.map((_, index) => index + 1))
})

test('module source is global to the application data home and is discoverable from another workspace', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-global-module-'))
  const firstRoot = join(root, 'first'), secondRoot = join(root, 'second'), dataHome = join(root, 'application-data')
  await Promise.all([mkdir(firstRoot), mkdir(secondRoot), mkdir(dataHome)])
  let first = await createRoveRuntime({ rootDir: firstRoot, dataHome, profile: null })
  t.after(async () => {
    await first.dispose()
    await rm(root, { recursive: true, force: true })
  })
  await first.ctx.modules.createGenerated({ name: 'global-module', description: 'Shared across workspaces' })
  assert.equal(first.ctx.modules.modulesDir, join(dataHome, 'modules'))
  assert.equal(await readFile(join(dataHome, 'modules/global-module/module.json'), 'utf8')
    .then(text => JSON.parse(text).scope), 'global')
  await first.dispose()

  first = await createRoveRuntime({ rootDir: secondRoot, dataHome, profile: null })
  await first.ctx.modules.openProject()
  assert.equal(first.ctx.modules.list().find(module => module.name === 'global-module')?.status, 'active')
  await assert.rejects(access(join(secondRoot, '.rove/modules/global-module/module.json')), { code: 'ENOENT' })
})
