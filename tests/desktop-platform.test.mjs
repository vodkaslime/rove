import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { desktopReleaseTarget, desktopNodeArchive, desktopArtifactNames } from '../scripts/desktop-release-target.mjs'
import { desktopConfig, linuxDesktopConfig } from '../apps/desktop/electron-builder.config.mjs'
import { signMacOSSeedStore, verifyMacOSSeedStore } from '../vendor/harness-desktop-release/macos-seed-store.mjs'
import { archivePnpmStore, extractPnpmStoreArchives } from '../vendor/harness-desktop/lib/seed-store.js'
import { buildWindowsSigningEnvironment, createRedactedWindowsSigningError } from '../vendor/harness-desktop-release/windows-sign.mjs'

const require = createRequire(new URL('../vendor/harness-desktop-release/package.json', import.meta.url))
const { Packr } = require('msgpackr')

test('platform seeds require a host that can execute their original Node target', () => {
  for (const [platform, arch, name, flag] of [
    ['linux', 'x64', 'linux-x64', '--linux'], ['linux', 'arm64', 'linux-arm64', '--linux'],
    ['darwin', 'arm64', 'mac-arm64', '--mac'], ['darwin', 'x64', 'mac-x64', '--mac'],
    ['win32', 'x64', 'win-x64', '--win'],
  ]) {
    const target = desktopReleaseTarget(platform, arch, platform, arch)
    assert.equal(target.name, name)
    assert.equal(target.builderPlatform, flag)
    assert.equal(target.builderArch, `--${arch}`)
  }
  assert.equal(desktopReleaseTarget('darwin', 'x64', 'darwin', 'arm64').name, 'mac-x64')
  assert.throws(() => desktopReleaseTarget('darwin', 'arm64', 'darwin', 'x64'), /Apple Silicon/)
  assert.throws(() => desktopReleaseTarget('win32', 'x64', 'linux', 'x64'), /Windows x64/)
  assert.throws(() => desktopReleaseTarget('linux', 'arm64', 'linux', 'x64'), /matching native/)
  assert.throws(() => desktopReleaseTarget('win32', 'arm64', 'win32', 'arm64'), /unsupported target/)
})

test('official runtime archives select Windows ZIP and POSIX tar paths', () => {
  assert.deepEqual(desktopNodeArchive('24.19.0', { platform: 'win32', arch: 'x64' }), {
    folder: 'node-v24.19.0-win-x64', name: 'node-v24.19.0-win-x64.zip', executable: 'node.exe', sourceExecutable: 'node.exe',
  })
  assert.deepEqual(desktopNodeArchive('24.19.0', { platform: 'darwin', arch: 'arm64' }), {
    folder: 'node-v24.19.0-darwin-arm64', name: 'node-v24.19.0-darwin-arm64.tar.gz', executable: 'node', sourceExecutable: 'bin/node',
  })
})

test('Linux delivery names agree with the installed Electron Builder architecture expansion', () => {
  const { Arch, getArtifactArchName } = createRequire(require.resolve('app-builder-lib/package.json'))('builder-util')
  for (const arch of ['x64', 'arm64']) {
    const names = desktopArtifactNames('0.1.0-alpha.7', 'linux', arch)
    const builtName = linuxDesktopConfig({}).artifactName.replace('${version}', '0.1.0-alpha.7').replace('${os}', 'linux')
      .replace('${arch}', getArtifactArchName(Arch[arch], 'AppImage')).replace('${ext}', 'AppImage')
    assert.equal(names.updater, builtName)
    assert.equal(names.application.includes(`rove-0.1.0-alpha.7-linux-${getArtifactArchName(Arch[arch], 'deb')}.deb`), true)
    assert.equal(names.application.includes(`rove-0.1.0-alpha.7-linux-${getArtifactArchName(Arch[arch], 'rpm')}.rpm`), true)
  }
})

test('release configuration retains Linux behavior and requires original signing on macOS and Windows', async () => {
  assert.deepEqual(desktopConfig({}, 'linux', {}), linuxDesktopConfig({}))
  assert.throws(() => desktopConfig({}, 'darwin', {}), /ROVE_DESKTOP_MACOS_SIGNING_IDENTITY/)
  const identity = { ROVE_DESKTOP_MACOS_SIGNING_IDENTITY: 'Example Company (TEAMID1234)', ROVE_DESKTOP_MACOS_TEAM_ID: 'TEAMID1234' }
  assert.throws(() => desktopConfig({}, 'darwin', identity), /notar|APPLE/)
  const config = desktopConfig({}, 'darwin', { ...identity, APPLE_KEYCHAIN_PROFILE: 'fixture-profile' })
  assert.equal(config.mac.forceCodeSigning, true)
  assert.equal(config.mac.hardenedRuntime, true)
  assert.equal(config.mac.notarize, true)
  assert.deepEqual(config.mac.target, ['dmg', 'zip'])
  assert.equal(typeof config.afterSign, 'function')
  assert.equal(typeof config.artifactBuildCompleted, 'function')
  await config.artifactBuildCompleted({ file: 'rove-fixture.zip' })
  assert.throws(() => desktopConfig({}, 'win32', {}), /ROVE_DESKTOP_WINDOWS_CER_FILE/)
})

test('adapted Windows signing uses only its explicit token fields and redacts failure output', () => {
  const env = buildWindowsSigningEnvironment({ SystemRoot: 'C:\\Windows', MODEL_API_KEY: 'inherited', ROVE_DESKTOP_WINDOWS_TOKEN_PIN: 'old-pin' }, {
    certificateFile: 'C:\\release\\public.cer', signTool: 'C:\\tools\\signtool.exe', path: 'C:\\release\\Rove.exe',
    isNest: true, tokenPin: 'fixture-pin', keyContainer: 'fixture-container',
  })
  assert.equal(env.MODEL_API_KEY, undefined)
  assert.equal(env.ROVE_DESKTOP_WINDOWS_TOKEN_PIN, 'fixture-pin')
  assert.equal(env.ROVE_DESKTOP_WINDOWS_SIGN_APPEND, '1')
  assert.equal(env.ROVE_DESKTOP_WINDOWS_SIGN_TARGET, 'C:\\release\\Rove.exe')
  assert.equal(Object.keys(env).some(name => name.startsWith('DSH_DESKTOP_')), false)
  const error = createRedactedWindowsSigningError({ code: 1, stderr: 'failed fixture-pin', message: 'unsafe command fixture-pin' }, 'Rove.exe', ['fixture-pin'])
  assert.match(error.message, /<redacted>/)
  assert.equal(error.message.includes('fixture-pin'), false)
  const cmd = readFileSync(new URL('../vendor/harness-desktop-release/windows-sign.cmd', import.meta.url), 'ascii')
  assert.match(cmd, /setlocal DisableDelayedExpansion\r\n/)
  assert.equal(cmd.replaceAll('\r\n', '').includes('\n'), false)
  assert.match(cmd, /set "ROVE_DESKTOP_WINDOWS_TOKEN_PIN="\r\n/)
})

// Adapted from Harness's macos-seed-store.spec.ts: the test signer avoids
// claiming Apple qualification while exercising real CAS and SQLite updates.
test('original seed signing rewrites shared native references and preserves the store after signer failure', async t => {
  const root = mkdtempSync(join(tmpdir(), 'rove-macos-seed-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const packr = new Packr({ moreTypes: true, useRecords: true })
  const native = Buffer.concat([Buffer.from('cffaedfe', 'hex'), Buffer.from('native-code')])
  const digest = createHash('sha512').update(native).digest('hex')
  const file = join(root, 'v11/files', digest.slice(0, 2), digest.slice(2))
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, native)
  const databasePath = join(root, 'v11/index.db')
  const database = new DatabaseSync(databasePath)
  database.exec('CREATE TABLE package_index (key TEXT PRIMARY KEY, data BLOB NOT NULL) WITHOUT ROWID')
  for (const name of ['a', 'b']) database.prepare('INSERT INTO package_index (key, data) VALUES (?, ?)').run(name,
    packr.pack({ algo: 'sha512', files: new Map([['native.node', { checkedAt: 1, digest, mode: 0o644, size: native.length }]]) }))
  database.close()
  const before = readFileSync(databasePath)
  const identity = { signingIdentity: 'Example Company (TEAMID1234)', teamId: 'TEAMID1234' }
  await assert.rejects(signMacOSSeedStore(root, 'org.rove.desktop', identity, {
    signer: async path => { appendFileSync(path, 'partial-signature'); throw new Error('signer unavailable') },
  }), /signer unavailable/)
  assert.deepEqual(readFileSync(file), native)
  assert.deepEqual(readFileSync(databasePath), before)
  const result = await signMacOSSeedStore(root, 'org.rove.desktop', identity, {
    signer: async (path, id) => { assert.equal(id, `org.rove.desktop.seed.${digest.slice(0, 32)}`); appendFileSync(path, 'signed') },
  })
  assert.deepEqual(result, { signedFiles: 1, prunedOrphans: 0, updatedIndexRows: 2 })
  assert.equal(existsSync(file), false)
  const updated = new DatabaseSync(databasePath, { readOnly: true })
  const references = [...updated.prepare('SELECT data FROM package_index').iterate()].map(row => packr.unpack(row.data).files.get('native.node'))
  updated.close()
  const signedDigest = createHash('sha512').update(Buffer.concat([native, Buffer.from('signed')])).digest('hex')
  assert.equal(references.length, 2)
  assert.equal(references.every(value => value.digest === signedDigest && value.size === native.length + 6), true)
  assert.equal(verifyMacOSSeedStore(root, identity, path => assert.equal(createHash('sha512').update(readFileSync(path)).digest('hex'), signedDigest)), 1)
  const seed = mkdtempSync(join(tmpdir(), 'rove-signed-seed-'))
  t.after(() => rmSync(seed, { recursive: true, force: true }))
  archivePnpmStore(seed, root)
  assert.equal(existsSync(root), false)
  extractPnpmStoreArchives(seed, root)
  assert.equal(verifyMacOSSeedStore(root, identity, path => assert.equal(createHash('sha512').update(readFileSync(path)).digest('hex'), signedDigest)), 1)
  const restored = new DatabaseSync(databasePath, { readOnly: true })
  const record = packr.unpack(restored.prepare('SELECT data FROM package_index WHERE key = ?').get('a').data)
  restored.close()
  assert.equal(record.files.get('native.node').digest, signedDigest)
})
