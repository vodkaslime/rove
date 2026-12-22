import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { access, copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { inventory } from '../packages/create-plugin/sdk.mjs'
import { sdkReleaseEntry } from '../packages/create-plugin/release.mjs'
import { prepareRemoteHostPredecessor, stageRelease, verifyRelease } from '../scripts/release-delivery.mjs'
import { restoreRelease, stagePublication } from '../scripts/release-publication.mjs'

const require = createRequire(new URL('../vendor/harness-desktop/package.json', import.meta.url))
const tar = require('tar')
const v = '0.1.0-alpha.7', revision = 'a'.repeat(40)
const hash = (bytes, algorithm = 'sha256', encoding = 'hex') => createHash(algorithm).update(bytes).digest(encoding)
const sums = files => [...files].sort((a, b) => a.name.localeCompare(b.name)).map(file => `${file.sha256}  ${file.name}\n`).join('')

async function fixture(t, { origin = 'https://updates.example.org', damagedSdk = false, platform = 'linux', architecture = 'x64', harnessRevision = revision, version: fixtureVersion = v } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'rove-delivery-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = join(root, 'source'), packaged = join(root, 'packaged'), output = join(root, 'delivered'), sdk = join(root, `rove-create-plugin-${fixtureVersion}.tgz`)
  for (const path of ['apps/desktop', 'packages/runtime', 'packages/create-plugin', 'vendor']) await mkdir(join(source, path), { recursive: true })
  for (const path of ['', 'apps/desktop', 'packages/runtime', 'packages/create-plugin']) await writeFile(join(source, path, 'package.json'), JSON.stringify({ version: fixtureVersion }))
  await writeFile(join(source, 'vendor/harness-import.json'), JSON.stringify({ revision: harnessRevision }))
  await mkdir(packaged)
  const target = `${platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : platform}-${architecture}`
  const base = `rove-${fixtureVersion}-${target}`
  const appName = platform === 'darwin' ? `${base}.zip` : platform === 'win32' ? `${base}.exe` : `rove-${fixtureVersion}-linux-${architecture === 'x64' ? 'x86_64' : architecture}.AppImage`
  const debName = platform === 'linux' ? `rove-${fixtureVersion}-linux-${architecture === 'x64' ? 'amd64' : architecture}.deb` : undefined
  const rpmName = platform === 'linux' ? `rove-${fixtureVersion}-linux-${architecture === 'x64' ? 'x86_64' : 'aarch64'}.rpm` : undefined
  const artifactNames = platform === 'darwin' ? [`${base}.dmg`, appName, `${appName}.blockmap`] : platform === 'win32' ? [appName] : [appName, `${base}.tar.gz`, debName, rpmName]
  const metadataName = platform === 'darwin' ? 'alpha-mac.yml' : platform === 'win32' ? 'alpha.yml' : architecture === 'x64' ? 'alpha-linux.yml' : 'alpha-linux-arm64.yml'
  const artifacts = []
  for (const name of artifactNames) {
    const bytes = Buffer.from(`exact qualification bytes for ${name}`)
    await writeFile(join(packaged, name), bytes)
    artifacts.push({ name, bytes: bytes.length, sha256: hash(bytes) })
  }
  const release = { schemaVersion: 1, version: fixtureVersion, platform, architecture, unpackedOnly: false, seedInventorySha256: '1'.repeat(64),
    updateFeed: origin ? { provider: 'generic', url: origin + `/rove/desktop/${target}/` } : null, artifacts }
  const sha512 = hash(await readFile(join(packaged, appName)), 'sha512', 'base64')
  const metadata = { version: fixtureVersion, files: [{ url: appName, size: artifacts.find(item => item.name === appName).bytes, sha512,
    ...(platform === 'win32' ? { blockMapSize: 24 } : {}) }], path: appName, sha512 }
  await writeFile(join(packaged, 'release.json'), JSON.stringify(release))
  await writeFile(join(packaged, 'SHA256SUMS'), sums(artifacts))
  if (origin) await writeFile(join(packaged, metadataName), JSON.stringify(metadata))
  const sdkRoot = join(root, 'sdk-source'), distribution = join(sdkRoot, 'package')
  await mkdir(join(distribution, 'template'), { recursive: true })
  await writeFile(join(distribution, 'package.json'), JSON.stringify({ name: '@rove/create-plugin', version: fixtureVersion, dependencies: { pnpm: '10.33.0' } }))
  await writeFile(join(distribution, 'template/package.json'), '{"name":"example-plugin"}\n')
  await writeFile(join(distribution, 'sdk.json'), JSON.stringify({ schemaVersion: 1, roveVersion: fixtureVersion, packageManager: 'pnpm@10.33.0', harnessRevision, files: await inventory(join(distribution, 'template')) }))
  if (damagedSdk) await writeFile(join(distribution, 'template/package.json'), 'Changed after SDK inventory')
  await tar.c({ file: sdk, cwd: sdkRoot, gzip: true }, ['package'])
  await writeFile(sdk + '.sha256', `${hash(await readFile(sdk))}  ${basename(sdk)}\n`)
  return { root, source, packaged, output, sdk, appName, metadataName, metadata, release,
    stage: () => stageRelease(packaged, sdk, output, { repositoryRoot: source, sourceRevision: revision }) }
}

test('delivery retains exact application and SDK bytes and verifies a versioned publication', async t => {
  const f = await fixture(t)
  const manifest = await f.stage()
  assert.equal(manifest.files.length, 8)
  assert.deepEqual(await readFile(join(f.output, f.appName)), await readFile(join(f.packaged, f.appName)))
  assert.deepEqual(await readFile(join(f.output, `rove-create-plugin-${v}.tgz`)), await readFile(f.sdk))
  assert.equal((await verifyRelease(f.output, { tag: `v${v}`, publication: true, expectedRevision: revision, updateOrigin: 'https://updates.example.org' })).version, v)
  await assert.rejects(f.stage(), { code: 'EEXIST' })
  await assert.rejects(verifyRelease(f.output, { expectedVersion: '0.1.0-alpha.8' }), /version differs/)
  await assert.rejects(verifyRelease(f.output, { tag: 'v0.1.0-alpha.8' }), /tag does not match/)
  await assert.rejects(verifyRelease(f.output, { expectedRevision: 'b'.repeat(40) }), /source revision/)
  await assert.rejects(verifyRelease(f.output, { tag: `v${v}`, publication: true, updateOrigin: 'https://updates.example.org', expectedRevision: 'b'.repeat(40) }), /source revision/)
})

async function publicationFixture(t) {
  const linux = await fixture(t, { origin: null })
  const arm = await fixture(t, { origin: null, platform: 'darwin', architecture: 'arm64' })
  const intel = await fixture(t, { origin: null, platform: 'darwin', architecture: 'x64' })
  // A publication shares the exact Linux-qualified SDK; native hosts do not repack it.
  for (const other of [arm, intel]) {
    await copyFile(linux.sdk, other.sdk)
    await copyFile(linux.sdk + '.sha256', other.sdk + '.sha256')
  }
  for (const item of [linux, arm, intel]) await item.stage()
  const options = { expectedVersion: v, expectedRevision: revision, tag: `v${v}`, requiredTargets: ['linux-x64', 'mac-arm64', 'mac-x64'] }
  return { linux, arm, intel, bundles: [linux.output, arm.output, intel.output], output: join(linux.root, 'publication'), options }
}

test('multi-platform publication preserves target inventories, shares the SDK, and checksums every download', async t => {
  const f = await publicationFixture(t)
  assert.deepEqual(await stagePublication(f.bundles, f.output, f.options), ['linux-x64', 'mac-arm64', 'mac-x64'])
  const files = (await readdir(f.output)).filter(name => name !== 'SHA256SUMS')
  assert.equal(await readFile(join(f.output, 'SHA256SUMS'), 'utf8'), sums(await Promise.all(files.map(async name => ({ name, sha256: hash(await readFile(join(f.output, name))) })))))
  const sdkEntry = sdkReleaseEntry(JSON.parse(await readFile(join(f.output, 'release-manifest.json'), 'utf8')))
  assert.equal(sdkEntry.version, v)
  assert.equal(sdkEntry.sha256, hash(await readFile(f.linux.sdk)))
  assert.equal(sdkEntry.bytes, (await stat(f.linux.sdk)).size)
  for (const [item, platform, architecture] of [[f.linux, 'linux', 'x64'], [f.arm, 'darwin', 'arm64'], [f.intel, 'darwin', 'x64']]) {
    const restored = join(item.root, 'restored')
    await restoreRelease(f.output, restored, { platform, architecture, ...f.options, publication: true })
    for (const name of await readdir(item.output)) assert.deepEqual(await readFile(join(restored, name)), await readFile(join(item.output, name)))
  }
  await assert.rejects(stagePublication(f.bundles, f.output, f.options), { code: 'EEXIST' })
  await writeFile(join(f.output, f.arm.appName), 'Changed after download')
  await assert.rejects(restoreRelease(f.output, join(f.arm.root, 'damaged'), { platform: 'darwin', architecture: 'arm64', tag: `v${v}` }), /integrity verification/)
})

test('publication rejects missing targets, duplicate targets, wrong source, tag, and conflicting SDK bytes', async t => {
  const f = await publicationFixture(t)
  await assert.rejects(stagePublication(f.bundles.slice(0, 2), f.output, f.options), /target set is incomplete/)
  await assert.rejects(stagePublication([f.linux.output, f.linux.output], f.output, f.options), /distinct native targets/)
  await assert.rejects(stagePublication(f.bundles, f.output, { ...f.options, expectedRevision: 'b'.repeat(40) }), /source revision differs/)
  await assert.rejects(stagePublication(f.bundles, f.output, { ...f.options, tag: 'v9.0.0' }), /exact version, tag/)
  const conflicting = await fixture(t, { origin: null, platform: 'darwin', architecture: 'arm64' })
  // Make a different but valid gzip representation of the same SDK.
  const bytes = await readFile(conflicting.sdk)
  bytes[9] = bytes[9] === 3 ? 255 : 3
  await writeFile(conflicting.sdk, bytes)
  await writeFile(conflicting.sdk + '.sha256', `${hash(bytes)}  ${basename(conflicting.sdk)}\n`)
  await conflicting.stage()
  await assert.rejects(stagePublication([f.linux.output, conflicting.output, f.intel.output], f.output, f.options), /Conflicting release asset/)
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('predecessor restoration accepts legacy releases and refuses wrong targets, unsafe names and symlinks', async t => {
  const f = await fixture(t)
  await f.stage()
  await restoreRelease(f.output, join(f.root, 'legacy-restored'), { tag: `v${v}` })
  await assert.rejects(restoreRelease(f.output, join(f.root, 'wrong-target'), { platform: 'darwin', architecture: 'arm64' }), /target does not match/)
  const manifestPath = join(f.output, 'release-manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  await writeFile(manifestPath, JSON.stringify({ ...manifest, version: '../outside' }))
  await assert.rejects(restoreRelease(f.output, join(f.root, 'unsafe')), /Invalid downloaded release version/)
  await writeFile(manifestPath, JSON.stringify(manifest))
  await rm(join(f.output, f.appName))
  await symlink(join(f.packaged, f.appName), join(f.output, f.appName))
  await assert.rejects(restoreRelease(f.output, join(f.root, 'symlink')), /non-empty regular asset/)
})

async function remotePredecessorFixture(t, { metadata = {}, installerVersion = v, includeHost = true } = {}) {
  const f = await fixture(t)
  const portableRoot = join(f.root, 'portable'), application = `rove-${v}-linux-x64`
  const bundle = join(portableRoot, application, 'resources/remote-host')
  const payload = join(f.root, 'host-payload')
  await mkdir(bundle, { recursive: true })
  await writeFile(join(portableRoot, application, 'rove'), 'Unrelated desktop entry\n')
  if (includeHost) {
    await mkdir(join(payload, 'runtime/node'), { recursive: true })
    await writeFile(join(payload, 'package.json'), JSON.stringify({ name: '@rove/desktop', version: installerVersion }))
    await writeFile(join(payload, 'install.mjs'), 'throw new Error("Extraction must not execute the installer")\n')
    await writeFile(join(payload, 'runtime/node/node'), '#!/bin/sh\nexit 19\n', { mode: 0o755 })
    const file = `rove-host-${v}-linux-x64.tar.gz`, archive = join(bundle, file)
    await tar.c({ file: archive, cwd: payload, gzip: true }, ['package.json', 'install.mjs', 'runtime'])
    const bytes = await readFile(archive)
    await writeFile(join(bundle, 'remote-host.json'), JSON.stringify({ schemaVersion: 1, applicationVersion: v,
      platform: 'linux', architecture: 'x64', file, bytes: bytes.length, sha256: hash(bytes), ...metadata }))
  }
  const portableName = `${application}.tar.gz`, portable = join(f.packaged, portableName)
  await tar.c({ file: portable, cwd: portableRoot, gzip: true }, [application])
  const bytes = await readFile(portable)
  Object.assign(f.release.artifacts.find(file => file.name === portableName), { bytes: bytes.length, sha256: hash(bytes) })
  await writeFile(join(f.packaged, 'release.json'), JSON.stringify(f.release))
  await writeFile(join(f.packaged, 'SHA256SUMS'), sums(f.release.artifacts))
  await f.stage()
  return { ...f, bundle, payload, prepared: join(f.root, 'prepared-host'), portableName }
}

test('a verified desktop predecessor supplies its exact bundled Host and executable installer inputs', async t => {
  const f = await remotePredecessorFixture(t)
  const result = await prepareRemoteHostPredecessor(f.output, f.prepared, { tag: `v${v}` })
  assert.equal(result.version, v)
  assert.equal(result.directory, f.prepared)
  assert.deepEqual(result.portable, f.release.artifacts.find(file => file.name === f.portableName))
  assert.deepEqual(await readFile(join(f.prepared, result.archive.name)), await readFile(join(f.bundle, result.archive.name)))
  for (const file of ['package.json', 'install.mjs', 'runtime/node/node']) {
    assert.deepEqual(await readFile(join(f.prepared, 'payload', file)), await readFile(join(f.payload, file)))
  }
  if (process.platform !== 'win32') assert.equal((await stat(join(f.prepared, 'payload/runtime/node/node'))).mode & 0o777, 0o755)
  await assert.rejects(access(join(f.prepared, 'rove')), { code: 'ENOENT' })
  await assert.rejects(prepareRemoteHostPredecessor(f.output, f.prepared), { code: 'EEXIST' })
})

test('remote predecessor extraction rejects a changed release or wrong tag before creating its output', async t => {
  const f = await remotePredecessorFixture(t)
  await assert.rejects(prepareRemoteHostPredecessor(f.output, f.prepared, { tag: 'v0.1.0-alpha.8' }), /tag does not match/)
  await assert.rejects(access(f.prepared), { code: 'ENOENT' })
  await writeFile(join(f.output, f.portableName), 'Replaced download')
  await assert.rejects(prepareRemoteHostPredecessor(f.output, f.prepared), /integrity verification/)
  await assert.rejects(access(f.prepared), { code: 'ENOENT' })
})

test('remote predecessor extraction rejects mismatched or damaged embedded Host packages', async t => {
  for (const metadata of [{ applicationVersion: '0.1.0-alpha.8' }, { architecture: 'arm64' },
    { file: '../unexpected.tar.gz' }, { bytes: 1 }, { sha256: '0'.repeat(64) }]) {
    const f = await remotePredecessorFixture(t, { metadata })
    await assert.rejects(prepareRemoteHostPredecessor(f.output, f.prepared), /does not match|integrity verification/)
    await assert.rejects(access(join(f.prepared, 'payload')), { code: 'ENOENT' })
  }
  const f = await remotePredecessorFixture(t, { installerVersion: '0.1.0-alpha.8' })
  await assert.rejects(prepareRemoteHostPredecessor(f.output, f.prepared), /installer identity differs/)
  const missing = await remotePredecessorFixture(t, { includeHost: false })
  await assert.rejects(prepareRemoteHostPredecessor(missing.output, missing.prepared), { code: 'ENOENT' })
})

for (const [platform, architecture] of [['linux', 'arm64'], ['darwin', 'x64'], ['darwin', 'arm64'], ['win32', 'x64']]) {
  test(`${platform} ${architecture} delivery retains its exact target artifacts and original updater metadata`, async t => {
    for (const origin of ['https://updates.example.org', null]) {
      const f = await fixture(t, { platform, architecture, origin })
      const manifest = await f.stage()
      assert.equal(manifest.platform, platform)
      assert.equal(manifest.architecture, architecture)
      for (const file of f.release.artifacts) assert.deepEqual(await readFile(join(f.output, file.name)), await readFile(join(f.packaged, file.name)))
      await verifyRelease(f.output, { tag: `v${v}`, publication: true, expectedRevision: revision, ...(origin ? { updateOrigin: origin } : {}) })
      if (origin) assert.deepEqual(JSON.parse(await readFile(join(f.output, f.metadataName), 'utf8')), f.metadata)
      else await assert.rejects(access(join(f.output, f.metadataName)), { code: 'ENOENT' })
    }
  })
}

test('native update metadata cannot select another target, filename, size or checksum', async t => {
  for (const [platform, architecture] of [['darwin', 'arm64'], ['win32', 'x64']]) {
    const f = await fixture(t, { platform, architecture })
    const original = f.metadata.files[0]
    for (const changes of [{ url: '../other.zip' }, { url: f.appName.replace(architecture, 'other') }, { size: original.size + 1 }, { sha512: 'wrong' }]) {
      await writeFile(join(f.packaged, f.metadataName), JSON.stringify({ ...f.metadata, files: [{ ...original, ...changes }] }))
      await assert.rejects(f.stage(), /update metadata/)
    }
    await writeFile(join(f.packaged, f.metadataName), JSON.stringify(f.metadata))
    await writeFile(join(f.packaged, 'release.json'), JSON.stringify({ ...f.release, updateFeed: { provider: 'generic', url: 'https://updates.example.org/rove/desktop/linux-x64/' } }))
    await assert.rejects(f.stage(), /target layout/)
    await assert.rejects(access(f.output), { code: 'ENOENT' })
  }
})

test('macOS delivery includes and verifies the ZIP blockmap even without an update feed', async t => {
  const f = await fixture(t, { platform: 'darwin', architecture: 'arm64', origin: null })
  const name = `${f.appName}.blockmap`, path = join(f.packaged, name), bytes = await readFile(path)
  await writeFile(path, 'changed blockmap')
  await assert.rejects(f.stage(), /differs from the completed package/)
  await rm(path)
  await assert.rejects(f.stage(), { code: 'ENOENT' })
  await writeFile(path, bytes)
  await writeFile(join(f.packaged, 'release.json'), JSON.stringify({ ...f.release, artifacts: f.release.artifacts.filter(item => item.name !== name) }))
  await assert.rejects(f.stage(), /exactly the target application artifacts/)
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('Windows updates require the original embedded differential blockmap record', async t => {
  const f = await fixture(t, { platform: 'win32' })
  for (const blockMapSize of [undefined, null, 0, -1, 0.5, '24']) {
    await writeFile(join(f.packaged, f.metadataName), JSON.stringify({ ...f.metadata, files: [{ ...f.metadata.files[0], blockMapSize }] }))
    await assert.rejects(f.stage(), /positive embedded blockMapSize/)
  }
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('unsupported targets and duplicate completion records cannot be delivered', async t => {
  const f = await fixture(t)
  await writeFile(join(f.packaged, 'release.json'), JSON.stringify({ ...f.release, platform: 'win32', architecture: 'arm64' }))
  await assert.rejects(f.stage(), /Unsupported desktop release target/)
  await writeFile(join(f.packaged, 'release.json'), JSON.stringify({ ...f.release, artifacts: [f.release.artifacts[0], f.release.artifacts[0]] }))
  await assert.rejects(f.stage(), /exactly the target application artifacts/)
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('required Wayland qualification refuses an X11-only environment before creating its output', { skip: process.platform !== 'linux' || process.arch !== 'x64' }, async t => {
  const f = await fixture(t)
  const script = fileURLToPath(new URL('../scripts/qualify-release.mjs', import.meta.url))
  const env = { ...process.env, DISPLAY: ':fixture' }
  delete env.WAYLAND_DISPLAY
  await assert.rejects(promisify(execFile)(process.execPath, [script, join(f.root, 'unused-runtime'), f.packaged, f.sdk, f.output,
    '--require-wayland'], { env }), /requires an actual Wayland session/)
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('an unavailable selected PowerShell refuses qualification before staging or creating its output', { skip: process.platform !== 'linux' || process.arch !== 'x64' }, async t => {
  const f = await fixture(t)
  const script = fileURLToPath(new URL('../scripts/qualify-release.mjs', import.meta.url))
  await assert.rejects(promisify(execFile)(process.execPath, [script, join(f.root, 'unused-runtime'), f.packaged, f.sdk, f.output,
    '--powershell', join(f.root, 'absent-powershell')], { env: { ...process.env, DISPLAY: ':fixture' } }), /working PowerShell 7 executable/)
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('Linux qualification refuses a valid native artifact bundle before executing any journey', { skip: process.platform !== 'linux' || process.arch !== 'x64' }, async t => {
  const upstream = JSON.parse(await readFile(new URL('../vendor/harness-import.json', import.meta.url), 'utf8'))
  const current = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const f = await fixture(t, { platform: 'darwin', architecture: 'arm64', harnessRevision: upstream.revision, version: current.version })
  const script = fileURLToPath(new URL('../scripts/qualify-release.mjs', import.meta.url))
  const shellArgs = process.env.ROVE_TEST_PWSH ? ['--powershell', process.env.ROVE_TEST_PWSH] : []
  await assert.rejects(promisify(execFile)(process.execPath, [script, join(f.root, 'unused-runtime'), f.packaged, f.sdk, f.output, ...shellArgs], {
    env: { ...process.env, DISPLAY: ':fixture' },
  }), /qualify Linux x64 artifacts only/)
  const report = JSON.parse(await readFile(join(f.output, 'qualification.json'), 'utf8'))
  assert.equal(report.status, 'failed')
  assert.deepEqual(report.steps, [])
  assert.deepEqual(report.display, { x11: ':fixture', wayland: process.env.WAYLAND_DISPLAY || null, waylandRequired: false })
  if (shellArgs.length) {
    assert.match(report.powerShell.version, /^7\./)
    assert.match(report.powerShell.executableSha256, /^[a-f0-9]{64}$/)
  } else assert.equal(report.powerShell, null)
  await assert.rejects(access(join(f.output, 'portable')), { code: 'ENOENT' })
})

test('incomplete packaging and mismatched source versions cannot create a release', async t => {
  const f = await fixture(t)
  await writeFile(join(f.packaged, 'release.json'), JSON.stringify({ ...f.release, unpackedOnly: true }))
  await assert.rejects(f.stage(), /completed matching application/)
  await writeFile(join(f.packaged, 'release.json'), JSON.stringify(f.release))
  await writeFile(join(f.source, 'packages/runtime/package.json'), '{"version":"0.1.0-alpha.8"}')
  await assert.rejects(f.stage(), /source versions must agree/)
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('changed or linked installers fail before staging', async t => {
  const f = await fixture(t)
  const path = join(f.packaged, f.appName), bytes = await readFile(path)
  await writeFile(path, Buffer.alloc(bytes.length, 0))
  await assert.rejects(f.stage(), /differs from the completed package/)
  await rm(path); await writeFile(join(f.root, 'external'), bytes); await symlink(join(f.root, 'external'), path)
  await assert.rejects(f.stage(), /non-empty regular file/)
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('updater metadata must name and checksum the exact AppImage', async t => {
  const f = await fixture(t)
  for (const changes of [{ version: '0.1.0-alpha.8' }, { files: [{ ...f.metadata.files[0], url: '../unexpected.AppImage' }] }, { files: [{ ...f.metadata.files[0], sha512: 'wrong' }] }, { path: 'different.AppImage' }]) {
    await writeFile(join(f.packaged, 'alpha-linux.yml'), JSON.stringify({ ...f.metadata, ...changes }))
    await assert.rejects(f.stage(), /update metadata/)
  }
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('a valid outer SDK checksum cannot hide changed template contents', async t => {
  const f = await fixture(t, { damagedSdk: true })
  await assert.rejects(f.stage(), /SDK template integrity/)
  await assert.rejects(access(f.output), { code: 'ENOENT' })
})

test('downloaded bundles reject changed and extra files', async t => {
  const f = await fixture(t)
  await f.stage()
  const path = join(f.output, f.appName), bytes = await readFile(path)
  await writeFile(path, 'damaged download')
  await assert.rejects(verifyRelease(f.output), /release integrity/)
  await writeFile(path, bytes)
  await writeFile(join(f.output, 'unexpected'), 'not in the release')
  await assert.rejects(verifyRelease(f.output), /directory differs/)
})

test('qualification feeds cannot become public releases and destination changes are refused', async t => {
  for (const origin of ['https://updates.example.invalid', 'https://updates.example.invalid.', 'https://invalid']) {
    const f = await fixture(t, { origin })
    await f.stage()
    await verifyRelease(f.output)
    await assert.rejects(verifyRelease(f.output, { tag: `v${v}`, publication: true, updateOrigin: origin }), /qualification-only/)
    await assert.rejects(verifyRelease(f.output, { tag: `v${v}`, publication: true, updateOrigin: 'https://updates.example.org' }), /origin differs/)
  }
})

test('manual-download releases do not acquire an update feed during publication', async t => {
  const f = await fixture(t, { origin: null })
  const manifest = await f.stage()
  assert.equal(manifest.files.length, 7)
  await verifyRelease(f.output, { tag: `v${v}`, publication: true })
  await assert.rejects(verifyRelease(f.output, { tag: `v${v}`, publication: true, updateOrigin: 'https://updates.example.org' }), /origin differs/)
})

test('retained predecessors can be staged without claiming the current source revision', async t => {
  const f = await fixture(t, { origin: null })
  await writeFile(join(f.source, 'package.json'), '{"version":"0.1.0-alpha.8"}')
  await assert.rejects(stageRelease(f.packaged, f.sdk, f.output, { repositoryRoot: f.source, expectedVersion: v, sourceRevision: revision }), /cannot claim/)
  const manifest = await stageRelease(f.packaged, f.sdk, f.output, { repositoryRoot: f.source, expectedVersion: v })
  assert.equal(manifest.sourceRevision, null)
  await verifyRelease(f.output)
  await assert.rejects(verifyRelease(f.output, { tag: `v${v}`, publication: true }), /source revision/)
})

test('publication identity is restricted to a matching version tag before building', async () => {
  const invoke = promisify(execFile)
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const script = fileURLToPath(new URL('../scripts/release-delivery.mjs', import.meta.url))
  const env = { ...process.env, GITHUB_REF_TYPE: 'branch', GITHUB_REF_NAME: `v${manifest.version}` }
  await assert.rejects(invoke(process.execPath, [script, 'version', '--publication'], { env }), /exact v<version> tag/)
  env.GITHUB_REF_TYPE = 'tag'; env.GITHUB_REF_NAME = 'v99.0.0'
  await assert.rejects(invoke(process.execPath, [script, 'version', '--publication'], { env }), /exact v<version> tag/)
  env.GITHUB_REF_NAME = `v${manifest.version}`
  const result = await invoke(process.execPath, [script, 'version', '--publication'], { env })
  assert.match(result.stdout, new RegExp(`^version=${manifest.version.replaceAll('.', '\\.')}\\n`))
  assert.match(result.stdout, /\nartifact=rove-linux-x64-/)
})
