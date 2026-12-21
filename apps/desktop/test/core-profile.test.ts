import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DesktopProjectManager, createSeedMetadata, type DesktopProjectHooks } from '@rove/harness-desktop/project-manager'
import { resolveDesktopPaths } from '@rove/harness-desktop/paths'
import { DESKTOP_HOST_PROTOCOL_VERSION } from '@rove/harness-desktop/host-protocol'
import { CoreProfileEditor } from '../electron/core-profile.js'
import { profileMigrationHooks } from '../electron/profile-migration.js'

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-core-profile-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const paths = resolveDesktopPaths(root)
  await mkdir(join(paths.profile, 'desktop-packages'), { recursive: true })
  const packages = []
  for (const name of ['@rove/cli', '@rove/desktop'].sort()) {
    const body = Buffer.from(`Fixture archive: ${name}`)
    const file = name.replace('@', '').replace('/', '-') + '.tgz'
    await writeFile(join(paths.profile, 'desktop-packages', file), body)
    packages.push({ name, version: '0.1.0-alpha.2', file, bytes: body.length, integrity: 'sha512-' + createHash('sha512').update(body).digest('base64') })
  }
  await writeFile(join(paths.profile, 'desktop-packages.json'), JSON.stringify({ schemaVersion: 1, packages }))
  createSeedMetadata(paths.profile, { schemaVersion: 1, version: '0.1.0-alpha.2', hostProtocolVersion: DESKTOP_HOST_PROTOCOL_VERSION, nodeVersion: process.versions.node, pnpmVersion: '11.7.0' })
  await writeFile(join(paths.profile, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n')
  await writeFile(join(paths.profile, 'local-plugin.js'), 'export function apply() {}\n')
  const pnpm = join(root, 'pnpm.mjs')
  await writeFile(pnpm, "import assert from 'node:assert/strict'; for (const arg of ['install', '--offline', '--frozen-lockfile', '--trust-lockfile']) assert.ok(process.argv.includes(arg)); process.stdout.write('Frozen configuration dependencies ready\\n')\n")
  const manager = new DesktopProjectManager(paths, { node: process.execPath, pnpm })
  const editor = new CoreProfileEditor(paths.profile)
  const patch = join(paths.profile, 'cordis.patch.yml')
  return { root, paths, manager, editor, patch }
}

test('configuration edits use the original staged transaction and preserve source, local files and rollback', async t => {
  const f = await fixture(t)
  const before = f.editor.read()
  const source = '- id: system\n  disabled: !!js "true"\n'
  f.editor.edit(before.revision, source)
  assert.equal(f.editor.read().draft, source)
  assert.equal(f.editor.read().source, '[]\n')
  await assert.rejects(readFile(f.patch), { code: 'ENOENT' })
  let checks = 0, stops = 0, starts = 0
  const hooks: DesktopProjectHooks = {
    ...profileMigrationHooks,
    async healthCheck(project) {
      checks++
      assert.equal(await readFile(join(project, 'cordis.patch.yml'), 'utf8'), source)
      assert.equal(await readFile(join(project, 'local-plugin.js'), 'utf8'), 'export function apply() {}\n')
      await assert.rejects(readFile(f.patch), { code: 'ENOENT' })
    },
    async beforeActivate() { stops++ }, async afterActivate() { starts++ },
  }
  await f.manager.mutate({ type: 'profile-refresh' }, f.editor.prepare(before.revision, source, hooks))
  assert.deepEqual([checks, stops, starts], [1, 1, 1])
  assert.equal(await readFile(f.patch, 'utf8'), source)
  assert.equal(await readFile(join(f.paths.rollback, 'local-plugin.js'), 'utf8'), 'export function apply() {}\n')
  const current = f.editor.reload()
  assert.equal(current.source, source)
  assert.equal(current.draft, source)
  assert.notEqual(current.revision, before.revision)

  const brokenStart: DesktopProjectHooks = {
    ...profileMigrationHooks, async healthCheck() {}, async beforeActivate() {},
    async afterActivate() {
      if (await readFile(f.patch, 'utf8') !== source) throw new Error('Replacement Host could not start')
    },
  }
  await assert.rejects(f.manager.mutate({ type: 'profile-refresh' }, f.editor.prepare(current.revision, '[]\n', brokenStart)), /Replacement Host could not start/)
  assert.equal(await readFile(f.patch, 'utf8'), source)
  assert.equal(f.editor.read().draft, '[]\n')
  await assert.rejects(readFile(f.paths.lock), { code: 'ENOENT' })
})

test('parse and health failures retain the working profile and draft; a repaired draft can be applied', async t => {
  const f = await fixture(t)
  await writeFile(f.patch, '[]\n')
  const before = f.editor.read()
  let checked = 0, activated = 0
  const hooks: DesktopProjectHooks = {
    ...profileMigrationHooks,
    async healthCheck(project) {
      checked++
      if ((await readFile(join(project, 'cordis.patch.yml'), 'utf8')).includes('missing-plugin')) throw new Error('Missing plugin during Host check')
    },
    async beforeActivate() { activated++ }, async afterActivate() {},
  }
  for (const invalid of ['- id: [', 'config: {}']) {
    await assert.rejects(f.manager.mutate({ type: 'profile-refresh' }, f.editor.prepare(before.revision, invalid, hooks)), /failed to parse|top-level YAML array/)
    assert.equal(f.editor.read().draft, invalid)
    assert.equal(await readFile(f.patch, 'utf8'), '[]\n')
  }
  assert.equal(checked, 0)
  const broken = '- insert:\n    - id: broken\n      name: missing-plugin\n'
  await assert.rejects(f.manager.mutate({ type: 'profile-refresh' }, f.editor.prepare(before.revision, broken, hooks)), /Missing plugin during Host check/)
  assert.equal(f.editor.read().draft, broken)
  assert.equal(activated, 0)
  const repaired = '- id: system\n  disabled: true\n'
  await f.manager.mutate({ type: 'profile-refresh' }, f.editor.prepare(before.revision, repaired, hooks))
  assert.equal(await readFile(f.patch, 'utf8'), repaired)
  assert.equal(activated, 1)
})

test('external edits and package changes are refused before activation, and explicit reload adopts their version', async t => {
  const f = await fixture(t)
  const before = f.editor.read()
  const hooks: DesktopProjectHooks = { ...profileMigrationHooks, async healthCheck() {}, async beforeActivate() { assert.fail('A stale editor must not activate') }, async afterActivate() {} }
  const draft = '- id: system\n  disabled: true\n'
  const external = '# External edit\n[]\n'
  await writeFile(f.patch, external)
  assert.throws(() => f.editor.prepare(before.revision, draft, hooks), /changed.*draft is retained/)
  assert.equal(f.editor.read().draft, draft)
  const current = f.editor.reload()
  assert.equal(current.source, external)
  assert.throws(() => f.editor.edit(before.revision, draft), /editor has changed/)
  const duringCheck = f.editor.prepare(current.revision, draft, {
    ...hooks,
    async healthCheck() { await writeFile(join(f.paths.profile, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n# Package transaction\n') },
  })
  await assert.rejects(f.manager.mutate({ type: 'profile-refresh' }, duringCheck), /installed packages changed/)
  assert.equal(await readFile(f.patch, 'utf8'), external)
  assert.equal(f.editor.read().draft, draft)
  assert.throws(() => f.editor.edit(current.revision, 'x'.repeat(1024 * 1024 + 1)), /at most 1 MiB/)
  assert.throws(() => f.editor.edit(current.revision, {}), /must be text/)
})
