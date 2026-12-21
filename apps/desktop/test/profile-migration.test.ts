import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSeedMetadata } from '@rove/harness-desktop/project-manager'
import { profileMigrationHooks, previousProfilePlugins, requiresProfileMigration } from '../electron/profile-migration.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-profile-migration-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const make = async (name: string, legacy: boolean) => {
    const path = join(root, name)
    await mkdir(join(path, 'desktop-packages'), { recursive: true })
    const packages = []
    for (const name of ['@rove/cli', '@rove/desktop', legacy ? '@rove/cordis' : '@deepseek-ai/cordis'].sort((a, b) => a.localeCompare(b))) {
      const body = Buffer.from(`Fixture archive: ${name}`)
      const file = name.replace('@', '').replace('/', '-') + '.tgz'
      await writeFile(join(path, 'desktop-packages', file), body)
      packages.push({ name, version: '0.1.0-alpha.1', file, bytes: body.length, integrity: 'sha512-' + createHash('sha512').update(body).digest('base64') })
    }
    await writeFile(join(path, 'desktop-packages.json'), JSON.stringify({ schemaVersion: 1, packages }))
    createSeedMetadata(path, { schemaVersion: 1, version: '0.1.0-alpha.1', hostProtocolVersion: 1, nodeVersion: process.versions.node, pnpmVersion: '11.7.0' })
    return path
  }
  return { root, make }
}

test('legacy detection covers old package identities and desktop-only bundle lists at the same release', async t => {
  const f = await fixture(t)
  const old = await f.make('old', true), current = await f.make('current', false)
  assert.equal(requiresProfileMigration(old), true)
  assert.deepEqual(previousProfilePlugins(old), [])
  assert.equal(requiresProfileMigration(current), false)
  assert.equal(previousProfilePlugins(current), undefined)
  const manifest = JSON.parse(await readFile(join(current, 'package.json'), 'utf8'))
  manifest.dsh.profile.bundles = ['@rove/desktop']
  await writeFile(join(current, 'package.json'), JSON.stringify(manifest))
  assert.equal(requiresProfileMigration(current), true)
  assert.deepEqual(previousProfilePlugins(current), [])
})

test('old compiled plugin dependencies require an author rebuild and old core archives still undergo integrity verification', async t => {
  const f = await fixture(t), old = await f.make('old', true)
  const path = join(old, 'node_modules/@example/old')
  await mkdir(path, { recursive: true })
  await writeFile(join(path, 'package.json'), JSON.stringify({ name: '@example/old', version: '1.0.0', peerDependencies: { '@rove/cordis': '*' }, dsh: { bundle: { patch: './cordis.patch.yml' } } }))
  await writeFile(join(path, 'cordis.patch.yml'), '[]\n')
  const manifest = JSON.parse(await readFile(join(old, 'package.json'), 'utf8'))
  manifest.dsh.profile.bundles.push('@example/old')
  const before = JSON.stringify(manifest)
  await writeFile(join(old, 'package.json'), before)
  assert.throws(() => previousProfilePlugins(old), /must rebuild it with rove-create-plugin migrate/)
  assert.equal(await readFile(join(old, 'package.json'), 'utf8'), before)
  await writeFile(join(old, 'desktop-packages/rove-cordis.tgz'), 'changed')
  assert.throws(() => previousProfilePlugins(old), /desktop package set/)
})

test('staged patches and assets retain immutable backups through later migrations and reject linked files', async t => {
  const f = await fixture(t), old = await f.make('old', true), staged = await f.make('staged', false)
  const patch = "- id: bash\n  name: '@rove/harness-bash-sandbox'\n"
  await writeFile(join(old, 'cordis.patch.yml'), patch)
  await writeFile(join(staged, 'cordis.patch.yml'), patch)
  await writeFile(join(old, 'source.mjs'), 'export function apply() {}\n')
  await profileMigrationHooks.prepareProject!(old, staged)
  assert.equal(await readFile(join(old, 'cordis.patch.yml'), 'utf8'), patch)
  assert.match(await readFile(join(staged, 'cordis.patch.yml'), 'utf8'), /@deepseek-ai\/dsh-bash-sandbox/)
  const report = JSON.parse(await readFile(join(staged, 'rove-profile-migration.json'), 'utf8'))
  assert.equal(await readFile(join(staged, report.backup, 'cordis.patch.yml'), 'utf8'), patch)
  const next = await f.make('next', false)
  // A later edit introduces an old package name again. Keep both backups.
  await writeFile(join(staged, 'cordis.patch.yml'), patch + '# Later edit\n')
  await cp(join(staged, 'cordis.patch.yml'), join(next, 'cordis.patch.yml'))
  await profileMigrationHooks.prepareProject!(staged, next)
  const nextReport = JSON.parse(await readFile(join(next, 'rove-profile-migration.json'), 'utf8'))
  assert.notEqual(report.backup, nextReport.backup)
  assert.equal(await readFile(join(next, report.backup, 'cordis.patch.yml'), 'utf8'), patch)
  assert.equal(await readFile(join(next, nextReport.backup, 'cordis.patch.yml'), 'utf8'), patch + '# Later edit\n')
  assert.equal(await readFile(join(next, 'source.mjs'), 'utf8'), 'export function apply() {}\n')
  await symlink(join(old, 'source.mjs'), join(old, 'linked.mjs'))
  const rejected = await f.make('rejected', false)
  await assert.rejects(profileMigrationHooks.prepareProject!(old, rejected), /linked or special files/)
})
