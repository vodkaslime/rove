import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile, open } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { readPluginArchive, packageNameFromSpec } from '@rove/harness-desktop/project-manager'

const tar = createRequire(import.meta.url)('../../../vendor/harness-desktop/node_modules/tar') as typeof import('../../../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-package-files-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'package'))
  return { root, async pack(manifest: unknown, entries = ['package']) {
    await writeFile(join(root, 'package/package.json'), JSON.stringify(manifest))
    const path = join(root, 'plugin 文件.tgz')
    await tar.c({ gzip: true, file: path, cwd: root }, entries)
    return path
  } }
}
const manifest = { name: '@example/monitor', version: '1.2.3', dsh: { bundle: { patch: './cordis.patch.yml' } } }

test('local plugin inspection keeps exact package bytes and leaves registry-spec validation intact', async t => {
  const f = await fixture(t)
  const path = await f.pack(manifest)
  const result = await readPluginArchive(path)
  assert.equal(result.name, manifest.name); assert.equal(result.version, manifest.version)
  assert.deepEqual(result.bytes, await readFile(path))
  await rm(path)
  assert.ok(result.bytes.length, 'selected bytes are an independent snapshot')
  assert.throws(() => packageNameFromSpec('file:' + path), /unsupported/)
  assert.throws(() => packageNameFromSpec('https://example.org/plugin.tgz'), /unsupported/)
})

test('malformed, ambiguous and non-bundle archives are refused before any package operation', async t => {
  const f = await fixture(t)
  const invalid = join(f.root, 'invalid.tgz')
  await writeFile(invalid, 'not an npm archive')
  await assert.rejects(readPluginArchive(invalid), /archive|TAR_/i)
  await assert.rejects(readPluginArchive(await f.pack({ ...manifest, dsh: undefined })), /dsh.bundle.patch/)
  await assert.rejects(readPluginArchive(await f.pack({ ...manifest, name: '../escape' })), /package name/)
  await assert.rejects(readPluginArchive(await f.pack(manifest, ['package/package.json', 'package/package.json'])), /one regular/)
})

test('local package selection rejects directories and oversized files before parsing', async t => {
  const f = await fixture(t)
  await assert.rejects(readPluginArchive(f.root), /package file/)
  const path = join(f.root, 'oversized.tgz')
  const handle = await open(path, 'w')
  try { await handle.truncate(64 * 1024 * 1024 + 1) } finally { await handle.close() }
  await assert.rejects(readPluginArchive(path), /64 MiB/)
})
