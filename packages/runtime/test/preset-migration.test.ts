import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { migrateUserPresets } from '../src/preset-migration.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-preset-migration-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const previous = join(root, 'agent-presets'), destination = join(root, 'agent-presets-v2')
  await mkdir(join(previous, 'team', 'skills'), { recursive: true })
  const original = "# Team tools\n- name: '@rove/harness-tool-cordis'\n- name: '@rove/harness-tool-fs'\n"
  await writeFile(join(previous, 'team', 'agent.cordis.yml'), original)
  await writeFile(join(previous, 'team', 'skills', 'guide.md'), 'Keep the team conventions.\n')
  return { root, previous, destination, original }
}

test('preset migration preserves the previous generation and never replaces later user edits', async t => {
  const f = await fixture(t)
  await migrateUserPresets(f.previous, f.destination)
  assert.equal(await readFile(join(f.previous, 'team', 'agent.cordis.yml'), 'utf8'), f.original)
  const migrated = await readFile(join(f.destination, 'team', 'agent.cordis.yml'), 'utf8')
  assert.match(migrated, /# Team tools/)
  assert.match(migrated, /@deepseek-ai\/dsh-tool-cordis/)
  assert.match(migrated, /registerInspectProviders: false/)
  assert.match(migrated, /@deepseek-ai\/dsh-tool-fs/)
  assert.equal(await readFile(join(f.destination, 'team', 'skills', 'guide.md'), 'utf8'), 'Keep the team conventions.\n')
  const report = JSON.parse(await readFile(join(f.destination, 'rove-migration.json'), 'utf8'))
  assert.deepEqual(report.changed, ['team/agent.cordis.yml'])
  assert.deepEqual(report.warnings, [])
  await writeFile(join(f.destination, 'team', 'agent.cordis.yml'), '# User revision\n[]\n')
  await rm(join(f.destination, 'team', 'skills'), { recursive: true })
  await migrateUserPresets(f.previous, f.destination)
  assert.equal(await readFile(join(f.destination, 'team', 'agent.cordis.yml'), 'utf8'), '# User revision\n[]\n')
  await assert.rejects(stat(join(f.destination, 'team', 'skills')), { code: 'ENOENT' })
})

test('invalid preset configurations are retained with diagnostics without losing valid presets', async t => {
  const f = await fixture(t)
  const invalid = '- name: [\n'
  await mkdir(join(f.previous, 'broken'))
  await writeFile(join(f.previous, 'broken', 'agent.cordis.yml'), invalid)
  await migrateUserPresets(f.previous, f.destination)
  assert.equal(await readFile(join(f.destination, 'broken', 'agent.cordis.yml'), 'utf8'), invalid)
  const report = JSON.parse(await readFile(join(f.destination, 'rove-migration.json'), 'utf8'))
  assert.equal(report.warnings[0].file, 'broken/agent.cordis.yml')
  assert.match(await readFile(join(f.destination, 'team', 'agent.cordis.yml'), 'utf8'), /dsh-tool-cordis/)
})

test('failed copying leaves no published generation and can be retried after repair', async t => {
  const f = await fixture(t)
  await symlink(join(f.previous, 'team', 'agent.cordis.yml'), join(f.previous, 'linked.yml'))
  await assert.rejects(migrateUserPresets(f.previous, f.destination), /linked or special files/)
  await assert.rejects(stat(f.destination), { code: 'ENOENT' })
  assert.deepEqual(await readdir(f.root), ['agent-presets'])
  assert.equal(await readFile(join(f.previous, 'team', 'agent.cordis.yml'), 'utf8'), f.original)
  await rm(join(f.previous, 'linked.yml'))
  await migrateUserPresets(f.previous, f.destination)
  assert.ok((await stat(f.destination)).isDirectory())
})

test('custom source and instructions retain their text and report legacy references for review', async t => {
  const f = await fixture(t)
  const code = "import '@rove/harness-tools';\nthrow new Error('Do not execute migration input')\n"
  await writeFile(join(f.previous, 'team', 'custom.mjs'), code)
  await writeFile(join(f.previous, 'team', 'README.md'), 'Use @rove/harness-mcp-client for tools.\n')
  const result = await migrateUserPresets(f.previous, f.destination)
  assert.equal(await readFile(join(f.destination, 'team', 'custom.mjs'), 'utf8'), code)
  assert.deepEqual(result!.warnings.map(row => row.file).sort(), ['team/README.md', 'team/custom.mjs'])
  assert.match(result!.warnings.find(row => row.file.endsWith('.mjs'))!.message, /@rove\/harness-tools/)
})

test('concurrent startups publish one complete generation and clean their staging directories', async t => {
  const f = await fixture(t)
  await Promise.all(Array.from({ length: 4 }, () => migrateUserPresets(f.previous, f.destination)))
  assert.deepEqual((await readdir(f.root)).sort(), ['agent-presets', 'agent-presets-v2'])
  assert.match(await readFile(join(f.destination, 'team', 'agent.cordis.yml'), 'utf8'), /dsh-tool-cordis/)
  await migrateUserPresets(join(f.root, 'missing'), join(f.root, 'fresh'))
  assert.deepEqual(JSON.parse(await readFile(join(f.root, 'fresh', 'rove-migration.json'), 'utf8')).changed, [])
})
