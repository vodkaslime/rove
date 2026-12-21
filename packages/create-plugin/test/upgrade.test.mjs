import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readWorkspaceSdk, upgradeSdkDependencies } from '../upgrade.mjs'

test('an SDK update aligns canonical dependencies and published peers while retaining author dependencies', () => {
  const manifest = {
    dependencies: { '@deepseek-ai/dsh-typert-protocol': '0.1.0', lodash: '^4.17.21', '@example/shared': 'workspace:*' },
    devDependencies: { '@rove/plugin-tools': '0.1.0', typescript: '^5.8.0' },
    peerDependencies: { '@deepseek-ai/cordis': '^4.0.0' },
    optionalDependencies: { '@deepseek-ai/dsh-tools': '0.1.0' },
    scripts: { build: 'rove-plugin build' },
  }
  const versions = new Map([['@rove/plugin-tools', '0.2.0'], ['@deepseek-ai/cordis', '4.1.0'],
    ['@deepseek-ai/dsh-typert-protocol', '0.2.0'], ['@deepseek-ai/dsh-tools', '0.2.0']])
  const changes = upgradeSdkDependencies(manifest, { packages: [...versions.keys()].map(name => ({ name })) }, versions)
  assert.equal(changes.length, 4)
  assert.equal(manifest.peerDependencies['@deepseek-ai/cordis'], '4.1.0')
  assert.equal(manifest.dependencies['@deepseek-ai/dsh-typert-protocol'], '0.2.0')
  assert.equal(manifest.devDependencies['@rove/plugin-tools'], '0.2.0')
  assert.equal(manifest.optionalDependencies['@deepseek-ai/dsh-tools'], '0.2.0')
  assert.equal(manifest.dependencies.lodash, '^4.17.21')
  assert.equal(manifest.dependencies['@example/shared'], 'workspace:*')
  assert.equal(manifest.devDependencies.typescript, '^5.8.0')
  assert.deepEqual(manifest.scripts, { build: 'rove-plugin build' })
})

test('a removed SDK dependency and a locally shadowed SDK package require author repair', () => {
  const previous = { packages: [{ name: '@deepseek-ai/dsh-removed' }] }
  assert.throws(() => upgradeSdkDependencies({ dependencies: { '@deepseek-ai/dsh-removed': '0.1.0' } }, previous, new Map()), /no longer supplies/)
  assert.throws(() => upgradeSdkDependencies({ dependencies: { '@rove/plugin-tools': 'workspace:*' } }, previous,
    new Map([['@rove/plugin-tools', '0.2.0']])), /workspace replacement/)
})

test('SDK ownership refuses unknown records and paths outside its archive directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-upgrade-metadata-'))
  try {
    await assert.rejects(readWorkspaceSdk(root, {}), /Use migrate/)
    await mkdir(join(root, '.rove-sdk'))
    const release = { schemaVersion: 1, roveVersion: '0.1.0', harnessRevision: 'a'.repeat(40), packageManager: 'pnpm@10.33.0',
      packages: [{ name: '@rove/plugin-tools', version: '0.1.0', file: 'rove-plugin-tools-0.1.0.tgz' }] }
    const write = value => writeFile(join(root, '.rove-sdk/release.json'), JSON.stringify(value))
    await write(release)
    assert.deepEqual(await readWorkspaceSdk(root, {}), release)
    for (const file of ['../author.txt', '../archive.tgz', '/tmp/archive.tgz', 'sub/archive.tgz']) {
      await write({ ...release, packages: [{ ...release.packages[0], file }] })
      await assert.rejects(readWorkspaceSdk(root, {}), /unsupported/)
    }
    await write({ ...release, packages: [...release.packages, ...release.packages] })
    await assert.rejects(readWorkspaceSdk(root, {}), /unsupported/)
    await write({ ...release, packages: [...release.packages, { name: '@rove/cordis', version: '4.0.2', file: 'old-cordis.tgz' }] })
    await assert.rejects(readWorkspaceSdk(root, { '@rove/cordis': '@deepseek-ai/cordis' }), /migrate first/)
  } finally { await rm(root, { recursive: true, force: true }) }
})
