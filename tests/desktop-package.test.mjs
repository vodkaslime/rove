import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preparePackagedNode } from '../scripts/prepare-packaged-node.mjs'
import { desktopNodeArchive, desktopReleaseTarget } from '../scripts/desktop-release-target.mjs'
import { desktopUpdateFeed } from '../vendor/harness-desktop/lib/update-feed.js'
import { linuxDesktopConfig } from '../apps/desktop/electron-builder.config.mjs'

test('release feeds use explicit HTTPS origins and target-specific generic metadata', () => {
  assert.equal(desktopUpdateFeed(undefined, 'linux', 'x64'), undefined)
  for (const value of ['', 'http://example.org', 'https://user:secret@example.org', 'https://example.org/path', 'https://example.org?token=x', 'https://example.org#x']) {
    assert.throws(() => desktopUpdateFeed(value, 'linux', 'x64'), /HTTPS origin/)
  }
  assert.throws(() => desktopUpdateFeed('https://updates.example.org', 'win32', 'arm64'), /unsupported/)
  for (const [platform, arch, target] of [['darwin', 'arm64', 'mac-arm64'], ['darwin', 'x64', 'mac-x64'], ['win32', 'x64', 'win-x64']]) {
    assert.deepEqual(desktopUpdateFeed('https://updates.example.org', platform, arch), { provider: 'generic', url: `https://updates.example.org/rove/desktop/${target}/` })
    assert.equal(desktopUpdateFeed(undefined, platform, arch), undefined)
  }
  const updateFeed = desktopUpdateFeed('https://updates.example.org/', 'linux', 'arm64')
  assert.deepEqual(updateFeed, { provider: 'generic', url: 'https://updates.example.org/rove/desktop/linux-arm64/' })
  assert.deepEqual(linuxDesktopConfig({ updateFeed }).publish, [updateFeed])
  assert.equal(linuxDesktopConfig({}).publish, null)
})

test('a corrupted cached Node archive is refused before extraction or execution', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-node-integrity-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const cache = join(root, 'downloads'), destination = join(root, 'node')
  await mkdir(cache)
  const { name } = desktopNodeArchive('24.19.0', desktopReleaseTarget())
  await writeFile(join(cache, name), 'damaged cached archive')
  await writeFile(join(cache, 'node-v24.19.0-SHASUMS256.txt'), `${'0'.repeat(64)}  ${name}\n`)
  await assert.rejects(preparePackagedNode('24.19.0', destination, cache), /Node archive checksum mismatch/)
  await assert.rejects(access(destination), { code: 'ENOENT' })
})
