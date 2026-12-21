import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DesktopProjectManager, createSeedMetadata } from '@rove/harness-desktop/project-manager'
import { resolveDesktopPaths } from '@rove/harness-desktop/paths'
import { DESKTOP_HOST_PROTOCOL_VERSION } from '@rove/harness-desktop/host-protocol'
import { PackageProgress } from '../electron/package-progress.js'
import { languageSnapshot, languageTranslator } from '../electron/locale.js'

test('package labels carry translated presentation without changing stable operation names or leaking credentials', () => {
  const progress = new PackageProgress(() => 'fixture-secret')
  progress.beginMutation({ type: 'plugin-add', spec: 'https://user:fixture-secret@example.test/plugin.tgz' })
  const snapshot = progress.read()!
  assert.doesNotMatch(JSON.stringify(snapshot), /fixture-secret/)
  assert.equal(snapshot.message?.key, 'Install {package}')
  const t = languageTranslator(() => languageSnapshot('zh'))
  assert.equal(t('Install {package}', { package: snapshot.message!.values.package! }), '安装 https://[redacted]@example.test/plugin.tgz')
  progress.beginMutation({ type: 'profile-refresh' })
  assert.equal(progress.read()!.operation, 'Apply core configuration')
})

test('package output retains retry details, bounds logs, and redacts split credentials before publication', () => {
  const progress = new PackageProgress(() => 'fixture-secret')
  assert.equal(progress.read(), null)
  progress.begin('Install @example/counter@1.0.0')
  assert.equal(progress.read()?.setup, undefined)
  progress.phase('installing')
  assert.equal(progress.read()?.setup, true)
  progress.append('\u001b[31mRetrying request: Bearer fixt')
  assert.equal(progress.read()!.output, '')
  progress.append('ure-secret\u001b[0m\nhttps://user:password@example.test/file\napi_key=another-secret\n')
  assert.match(progress.read()!.output, /Retrying request: Bearer \[redacted\]/)
  assert.doesNotMatch(progress.read()!.output, /fixture-secret|password|another-secret|\u001b/)
  progress.append('long '.repeat(2000))
  progress.append('fixture-secret\nProgress: resolved 8, downloaded 2\n')
  assert.doesNotMatch(progress.read()!.output, /fixture-secret/)
  assert.match(progress.read()!.output, /display limit/)
  progress.append('Package output\n'.repeat(10000))
  assert.ok(progress.read()!.output.length <= 65536)
  progress.finish(new Error('Download failed: fixture-secret'))
  const failed = progress.read()!
  assert.equal(failed.phase, 'failed')
  assert.match(failed.error!, /\[redacted\]/)
  progress.append('Late output\n'); progress.phase('checking')
  assert.deepEqual(progress.read(), failed)
  progress.begin('Update @example/counter to 2.0.0')
  assert.equal(progress.read()!.output, '')
  assert.equal(progress.read()?.setup, undefined, 'a previous installation must not turn later ordinary startup into setup')
  progress.phase('restarting')
  assert.equal(progress.read()?.setup, undefined)
  progress.append('Final line without newline')
  progress.finish()
  assert.equal(progress.read()!.phase, 'completed')
  assert.match(progress.read()!.output, /Final line without newline/)
})

test('quiet package preparation remains setup through health checking and Host restart', () => {
  const progress = new PackageProgress()
  progress.begin('Start Rove')
  progress.phase('checking')
  progress.phase('activating')
  progress.phase('restarting')
  progress.finish()
  assert.equal(progress.read()?.setup, true)
})

test('original package transactions expose live subprocess output and preserve the active profile after failure', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-package-progress-'))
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
  const before = await readFile(join(paths.profile, 'package.json'), 'utf8')
  const pnpm = join(root, 'failed-pnpm.mjs')
  await writeFile(pnpm, "process.stdout.write('Progress: resolved 2, downloaded 1\\n'); setTimeout(() => { process.stderr.write('Download failed\\n'); process.exitCode = 1 }, 50)\n")
  const progress = new PackageProgress()
  progress.begin('Install @example/counter@1.0.0')
  const manager = new DesktopProjectManager(paths, { node: process.execPath, pnpm }, chunk => progress.append(chunk))
  const hooks = { async healthCheck() { assert.fail('A failed package command must not reach the candidate health check') }, async beforeActivate() { assert.fail('A failed package command must not activate') }, async afterActivate() {} }
  await assert.rejects(manager.mutate({ type: 'plugin-add', spec: '@example/counter@1.0.0' }, hooks), /pnpm exited with 1/)
  assert.match(progress.read()!.output, /Progress: resolved 2, downloaded 1/)
  assert.match(progress.read()!.output, /Download failed/)
  assert.equal(await readFile(join(paths.profile, 'package.json'), 'utf8'), before)
  await assert.rejects(readFile(paths.lock), { code: 'ENOENT' })
  for (const directory of await readdir(paths.staging)) assert.deepEqual(await readdir(join(paths.staging, directory)), [])
  // A subsequent ordinary attempt reaches pnpm again after the original lock releases.
  await assert.rejects(manager.mutate({ type: 'plugin-add', spec: '@example/counter@1.0.0' }, hooks), /pnpm exited with 1/)
})
