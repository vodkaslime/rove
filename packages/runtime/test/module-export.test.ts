import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { extract } from 'tar'
import { createRoveRuntime } from '../dist/index.js'

const host = 'let value = 0; harness.handle("read", () => ++value); return () => {}\n'
const client = 'return { inject: ["slots"], apply(ctx) { ctx.slots.register({ name: "rove.workspace", id: "export-test" }, () => React.createElement("p", null, "Shared module")) } }\n'

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-module-export-'))
  await mkdir(join(root, 'source')); await mkdir(join(root, 'target'))
  const source = await createRoveRuntime({ rootDir: join(root, 'source'), profile: null })
  const target = await createRoveRuntime({ rootDir: join(root, 'target'), profile: null })
  t.after(async () => { await target.dispose(); await source.dispose(); await rm(root, { recursive: true, force: true }) })
  return { root, source, target,
    async save(code: { host?: string; client?: string }) {
      const pkg = source.ctx.dynamicCordisRunner.define({ sessionId: source.ctx.agent.native().id, plugin: { kind: 'new', idPrefix: 'share' }, name: 'Reusable module', purpose: 'Exported capability', code })
      const draft = await source.ctx.dynamicModules.save(pkg.pluginId, pkg.packageId, 'shared-module')
      const review = await source.ctx.modules.inspectDraft(draft.id)
      await source.ctx.modules.applyDraft(draft.id, review.digest, 'prepare')
      return source.ctx.modules.inspect('shared-module')
    },
    async unpack(file: string) {
      const directory = await mkdtemp(join(root, 'unpacked-'))
      await extract({ file, cwd: directory })
      return join(directory, 'package')
    },
  }
}

test('exported npm source survives relocation, uses original activation and retracts with its package owner', async t => {
  const f = await fixture(t)
  const item = await f.save({ host })
  const before = f.source.ctx.modules.list().find(module => module.name === 'shared-module')!
  const file = join(f.root, 'shared.tgz')
  await writeFile(join(f.source.ctx.modules.modulesDir, 'shared-module', 'private-notes.txt'), 'Do not export auxiliary files')
  await f.source.ctx.modules.exportPackage(item.key, item.digest, { name: '@rove-example/shared-module', version: '1.2.0' }, file)
  assert.equal(f.source.ctx.modules.list().find(module => module.name === item.key)!.runId, before.runId)
  const directory = await f.unpack(file)
  assert.equal(await readFile(join(directory, 'index.js'), 'utf8'), host)
  assert.equal(await readFile(join(directory, 'module.json'), 'utf8'), item.manifestText)
  assert.ok(!(await readdir(directory)).includes('private-notes.txt'))
  const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
  assert.equal(manifest.version, '1.2.0')
  assert.equal(manifest.exports['.'], './plugin.js')
  assert.deepEqual(JSON.parse(await readFile(join(directory, 'cordis.patch.yml'), 'utf8'))[0].insert[0].name, manifest.name)

  // A project module with the same original name can coexist with the package.
  await f.target.ctx.modules.createGenerated({ name: 'shared-module', description: 'Unrelated local note', template: 'note' }, 'local')
  const plugin = await import(pathToFileURL(join(directory, 'plugin.js')).href)
  const changes: string[][] = []
  f.target.ctx.on('module/registry', () => { changes.push(f.target.ctx.modules.list().map(module => module.name)) })
  const owner = f.target.ctx.plugin(plugin)
  await owner
  const key = 'package:@rove-example/shared-module'
  let installed = f.target.ctx.modules.list().find(module => module.name === key)!
  assert.equal(installed.status, 'available')
  assert.equal(installed.pluginId, undefined)
  assert.equal(installed.source, 'package')
  assert.equal(installed.version, '1.2.0')
  assert.ok(changes.at(-1)!.includes(key))
  assert.equal((await f.target.ctx.modules.inspect(key)).source, host)
  installed = await f.target.ctx.modules.mountManifest(key)
  assert.equal(await f.target.ctx.modules.invoke(key, installed.runId!, 'read'), 1)
  assert.equal(await f.target.ctx.modules.invoke(key, installed.runId!, 'read'), 2)
  await owner.dispose()
  assert.equal(f.target.ctx.modules.list().some(module => module.name === key), false)
  assert.ok(!changes.at(-1)!.includes(key))
  assert.equal(f.target.ctx.dynamicModules.all().some(plugin => plugin.pluginId === installed.pluginId), false)
  assert.equal(f.target.ctx.modules.list().find(module => module.name === 'shared-module')!.status, 'active')
  await assert.rejects(f.target.ctx.modules.invoke(key, installed.runId!, 'read'), /no longer active/)
})

test('Host/Client and Client-only exports retain exact source and require original Client activation', async t => {
  for (const code of [{ host, client }, { client }]) await t.test(code.host ? 'both halves' : 'Client only', async t => {
    const f = await fixture(t)
    const item = await f.save(code)
    const file = join(f.root, 'client.tgz')
    await f.source.ctx.modules.exportPackage(item.key, item.digest, { name: 'rove-shared-client', version: '0.1.0' }, file)
    const directory = await f.unpack(file)
    assert.equal(await readFile(join(directory, 'client.js'), 'utf8'), client)
    if (!code.host) assert.ok(!(await readdir(directory)).includes('index.js'))
    const owner = f.target.ctx.plugin(await import(pathToFileURL(join(directory, 'plugin.js')).href))
    await owner
    const key = 'package:rove-shared-client'
    const result = await f.target.ctx.modules.mountManifest(key, undefined, undefined, 'prepare')
    const pkg = f.target.ctx.dynamicModules.inspect(result.pluginId!, result.packageId!)
    assert.deepEqual(pkg.code, code)
    assert.equal(result.runId, undefined)
    await f.target.ctx.modules.unregister(key)
    assert.equal(f.target.ctx.modules.list().find(module => module.name === key)!.status, 'disabled')
    await owner.dispose()
    const reloaded = f.target.ctx.plugin(await import(pathToFileURL(join(directory, 'plugin.js')).href))
    await reloaded
    assert.equal(f.target.ctx.modules.list().find(module => module.name === key)!.status, 'disabled')
  })
})

test('stale source, invalid npm identity and export failures preserve existing files and runtime state', async t => {
  const f = await fixture(t)
  const item = await f.save({ host })
  const file = join(f.root, 'existing.tgz')
  await writeFile(file, 'existing archive')
  const exportTo = (name: string, version: string, target = file) => f.source.ctx.modules.exportPackage(item.key, item.digest, { name, version }, target)
  await assert.rejects(exportTo('file:../../bad', '1.0.0'), /package name/)
  await assert.rejects(exportTo('valid-name', 'latest'), /exact package version/)
  await assert.rejects(exportTo('valid-name', '01.0.0'), /exact package version/)
  await assert.rejects(exportTo('valid-name', '1.0.0', join(f.root, 'missing', 'file.tgz')), /ENOENT/)
  await writeFile(join(f.source.ctx.modules.modulesDir, item.key, 'index.js'), host + '// revised\n')
  await assert.rejects(exportTo('valid-name', '1.0.0'), /changed after inspection/)
  assert.equal(await readFile(file, 'utf8'), 'existing archive')
  assert.ok(!(await readdir(f.root)).some(name => name.startsWith('.rove-export-')))
  assert.equal(f.source.ctx.modules.list().find(module => module.name === item.key)!.status, 'active')
})
