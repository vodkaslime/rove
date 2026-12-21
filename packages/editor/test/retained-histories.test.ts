import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { DocumentRepository } from '../src/host/documents.js'
import { defaultRetention } from '../src/shared/document-retention.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { prepareRetentionLibrary } from '../../../tests/fixtures/retention-library.js'

const options = { olderThanDays: 30, keepLatest: 1 }
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-retained-histories-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), library = await prepareRetentionLibrary(repo, root)
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  return { root, runtime, repository, repo, ...library, read: (path: string) => readFile(join(root, path), 'utf8') }
}

test('native and Markdown history can be discovered and reviewed after source removal; latest versions and media remain', async t => {
  const f = await fixture(t), media = await f.read('Notes/assets/keep.txt')
  await rm(join(f.root, f.native.path)); await rm(join(f.root, f.markdown))
  const list = await f.repo.retainedHistories()
  assert.equal(list.errors.length, 0)
  for (const [index, namespace] of f.namespaces.entries()) {
    const row = list.entries.find(row => row.namespace === namespace)!
    assert.equal(row.versions, 4); assert.equal(row.kind, index === 0 ? 'native' : 'markdown')
    assert.deepEqual(row.sourcePaths, index === 0 ? [] : [f.markdown])
    const preview = await f.repo.previewHistoryRetention(namespace, options)
    assert.equal(preview.path, namespace); assert.equal(preview.protected, 1); assert.equal(preview.entries.length, 3)
    const result = await f.repo.cleanHistory(preview, preview.entries.map(row => row.key))
    assert.equal(result.pending, undefined); assert.equal(result.deleted.length, 3)
    assert.equal((await readdir(join(f.root, namespace))).length, 1)
  }
  assert.equal(await f.read('Notes/assets/keep.txt'), media)
  assert.equal((await f.repository().retainedHistories()).entries.filter(row => f.namespaces.includes(row.namespace)).every(row => row.versions === 1), true)
})

test('existing policy excludes unlisted histories until independently opted in; current files and recreated paths stay intact', async t => {
  const f = await fixture(t)
  await mkdir(join(f.root, 'Elsewhere'))
  const moved = 'Elsewhere/moved.rove.json'; await rename(join(f.root, f.native.path), join(f.root, moved))
  const original = await f.read(moved)
  await rm(join(f.root, f.markdown)); f.repo.setLibraryFolders(['Empty'])
  const policy = { ...defaultRetention, historyEnabled: true, historyDays: 30, keepLatest: 1 }
  assert.equal((await f.repo.runRetention(policy, () => {}, () => {})).historyVersions, 0)
  for (const path of f.histories.flat()) assert.ok(existsSync(join(f.root, path)))
  await f.repo.saveSourceFile(f.markdown, '# Recreated at original path\n', null)
  const current = await f.read(f.markdown)
  const result = await f.repo.runRetention({ ...policy, historyAllLocations: true }, () => {}, () => {})
  assert.equal(result.historyVersions, 7); assert.equal(result.error, '')
  assert.equal(await f.read(moved), original); assert.equal(await f.read(f.markdown), current)
  for (const namespace of f.namespaces) assert.equal((await readdir(join(f.root, namespace))).length, 1)
})

test('a stale all-location review rejects every selected file before deletion', async t => {
  const f = await fixture(t), namespace = f.namespaces[0]!
  await rm(join(f.root, f.native.path))
  const preview = await f.repo.previewHistoryRetention(namespace, options), first = preview.entries[0]!.files[0]!.path
  await writeFile(join(f.root, first), await f.read(first) + ' ')
  await assert.rejects(f.repo.cleanHistory(preview, preview.entries.map(row => row.key)), /selection changed/)
  for (const file of f.histories[0]!) assert.ok(existsSync(join(f.root, file)))
  assert.equal((await f.repo.pendingHistoryCleanup()).entries.length, 0)
  await assert.rejects(f.repo.previewHistoryRetention(namespace + '/../outside', options))
})

test('interruption at a missing-source history keeps the original journal and resumes through its original owner', async t => {
  const f = await fixture(t), namespace = f.namespaces[0]!
  await rm(join(f.root, f.native.path))
  const preview = await f.repo.previewHistoryRetention(namespace, options), first = preview.entries[0]!.files[0]!.path
  const result = await f.repo.cleanHistory(preview, preview.entries.map(row => row.key), () => {
    if (!existsSync(join(f.root, first))) throw new Error('Interrupted retained history')
  })
  assert.ok(result.pending); assert.match(result.error!, /Interrupted retained/)
  const next = f.repository(), pending = await next.pendingHistoryCleanup()
  assert.equal(pending.entries[0]!.path, namespace)
  await assert.rejects(next.runRetention({ ...defaultRetention, historyEnabled: true, historyAllLocations: true }, () => {}, () => {}), /Review interrupted/)
  const resumed = await next.resumeHistoryCleanup(result.pending!)
  assert.equal(resumed.pending, undefined); assert.equal((await readdir(join(f.root, namespace))).length, 1)
  assert.deepEqual(await next.pendingHistoryCleanup(), { entries: [], errors: [] })
})

test('damaged snapshots, orphan contexts and symlinked locations remain visible as errors and cannot be cleaned', async t => {
  const f = await fixture(t), native = f.namespaces[0]!, source = f.namespaces[1]!
  const orphan = source + '/' + '0'.repeat(64) + '.location.json'
  await writeFile(join(f.root, orphan), '{}')
  await writeFile(join(f.root, f.histories[0]![0]!), '{ damaged')
  let list = await f.repo.retainedHistories(); assert.equal(list.errors.length, 2)
  await assert.rejects(f.repo.previewHistoryRetention(source, options), /incomplete snapshot/)
  await assert.rejects(f.repo.previewHistoryRetention(native, options))
  await rm(join(f.root, orphan)); await rename(join(f.root, source), join(f.root, 'outside-history'))
  await symlink(join(f.root, 'outside-history'), join(f.root, source))
  list = await f.repo.retainedHistories(); assert.equal(list.errors.length, 2)
  assert.ok(list.errors.some(row => /symbolic/.test(row.message)))
  await assert.rejects(f.repo.previewHistoryRetention(source, options), /symbolic/)
  assert.equal((await readdir(join(f.root, 'outside-history'))).length, 4)
})

test('retained history pagination bounds result sets and rejects invalid offsets', async t => {
  const f = await fixture(t)
  for (let index = 0; index < 55; index++) await mkdir(join(f.root, '.rove/documents/file-history', index.toString(16).padStart(64, '0')))
  const first = await f.repo.retainedHistories(), next = await f.repo.retainedHistories(50)
  assert.equal(first.entries.length, 50); assert.ok(next.entries.length >= 7)
  assert.equal(new Set([...first.entries, ...next.entries].map(row => row.namespace)).size, first.total)
  await assert.rejects(f.repo.retainedHistories(-1), /page/)
  await assert.rejects(f.repo.retainedHistories(0.5), /page/)
})
