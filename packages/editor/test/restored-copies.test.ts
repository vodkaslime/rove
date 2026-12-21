import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { DocumentRepository } from '../src/host/documents.js'
import { defaultRetention } from '../src/shared/document-retention.js'
import { trashRetentionId } from '../src/shared/trash-retention.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { prepareRestoredCopies } from '../../../tests/fixtures/restored-copies.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-restored-copies-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), copies = await prepareRestoredCopies(repo, root)
  return { root, runtime, repository, repo, copies, read: (path: string) => readFile(join(root, path), 'utf8') }
}

test('completed restorations have separate review, exact downloads and cleanup preserving live hard links, history and attachments', async t => {
  const f = await fixture(t), copy = f.copies.clean!
  assert.deepEqual(await f.repo.trash(), { entries: [], errors: [] })
  assert.equal((await f.repo.previewTrashRetention(0)).entries.length, 0)
  const all = await f.repo.previewTrashRetention(0, 'restored')
  assert.equal(all.entries.length, 5)
  assert.equal(all.entries.find(entry => entry.key === f.copies.legacy!.key)!.restoredAt, undefined)
  assert.equal(all.entries.find(entry => entry.key === f.copies['stage-change']!.key)!.restoredChanged, true)
  const selected = all.entries.find(entry => entry.key === copy.key)!
  for (const variant of ['original', 'captured', 'restored'] as const) {
    const file = selected.files.find(file => file.path.endsWith('/' + variant + '.md'))!
    const bytes = await f.repo.retainedMarkdownTrash(copy.key, variant, 0, 512 * 1024, file.version)
    assert.equal(Buffer.from(bytes.data, 'base64').toString('utf8'), await f.read(file.path))
  }
  const current = await f.read(copy.restoredPath), before = await stat(join(f.root, copy.restoredPath))
  assert.equal(before.ino, (await stat(join(f.root, copy.base, 'restored.md'))).ino)
  const history = await f.repo.sourceFileHistory(copy.restoredPath), revisions = await Promise.all(history.entries.map(row => f.repo.sourceFileRevision(copy.restoredPath, row.key)))
  const result = await f.repo.cleanTrash(all, [trashRetentionId(selected)])
  assert.equal(result.error, undefined); assert.equal(result.deleted.length, 1)
  assert.equal(existsSync(join(f.root, copy.base)), false)
  assert.equal(await f.read(copy.restoredPath), current); assert.equal((await stat(join(f.root, copy.restoredPath))).ino, before.ino)
  assert.deepEqual(await Promise.all(history.entries.map(row => f.repo.sourceFileRevision(copy.restoredPath, row.key))), revisions)
  assert.equal(await f.read('Notes/assets/keep.txt'), 'Attachment remains after restoration cleanup\n')
  assert.equal((await f.repo.previewTrashRetention(0, 'restored')).entries.length, 4)
  assert.deepEqual(await f.repo.pendingTrashCleanup(), { entries: [], errors: [] })
})

test('the separate automatic policy measures restoration age and keeps changed, legacy and recent copies', async t => {
  const f = await fixture(t), owner = f.repo.retentionScope({ ...defaultRetention, trashEnabled: true })
  t.after(() => owner.dispose())
  const originals = await Promise.all(Object.values(f.copies).map(copy => f.read(copy.restoredPath)))
  assert.equal((await owner.run()).restoredEntries, 0)
  assert.equal((await f.repo.previewTrashRetention(0, 'restored')).entries.length, 5)
  const aged = await f.repo.previewTrashRetention(30, 'restored')
  assert.equal(aged.entries.length, 3); assert.equal(aged.protected, 2)
  await owner.configure({ ...defaultRetention, restoredEnabled: true })
  const deadline = Date.now() + 10000
  while (['waiting', 'running'].includes(owner.getStatus().phase) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 30))
  const result = owner.getStatus(); assert.equal(result.phase, 'ready', JSON.stringify(result))
  assert.equal(result.restoredEntries, 1); assert.equal(result.protectedRestored, 3); assert.equal(result.trashEntries, 0)
  assert.equal(existsSync(join(f.root, f.copies.clean!.base)), false)
  for (const name of ['captured-change', 'stage-change', 'legacy', 'recent']) assert.ok(existsSync(join(f.root, f.copies[name]!.base)))
  assert.deepEqual(await Promise.all(Object.values(f.copies).map(copy => f.read(copy.restoredPath))), originals)
  await owner.configure(defaultRetention); assert.equal(owner.getStatus().phase, 'disabled')
})

test('changed retained bytes, completion receipts and invalid scopes refuse stale review or download without unlinking copies', async t => {
  const f = await fixture(t), copy = f.copies.clean!, preview = await f.repo.previewTrashRetention(0, 'restored')
  const entry = preview.entries.find(entry => entry.key === copy.key)!, file = entry.files.find(row => row.path.endsWith('/captured.md'))!
  await writeFile(join(f.root, file.path), '# A new late outside write\n')
  await assert.rejects(f.repo.retainedMarkdownTrash(copy.key, 'captured', 0, 1024, file.version), /changed/)
  await assert.rejects(f.repo.cleanTrash(preview, [trashRetentionId(entry)]), /selection changed/)
  await assert.rejects(f.repo.previewTrashRetention(0, 'unknown' as never), /Choose document Trash/)
  await assert.rejects(f.repo.retainedMarkdownTrash(copy.key, '../outside' as never, 0, 1024, file.version), /Choose a retained/)
  const fresh = await f.repo.previewTrashRetention(0, 'restored'), forged = { ...fresh, entries: fresh.entries.map(row => ({ ...row, restoredAt: '2000-01-01T00:00:00Z' })) }
  await assert.rejects(f.repo.cleanTrash(forged, [trashRetentionId(entry)]), /selection changed/)
  assert.equal((await f.repo.pendingTrashCleanup()).entries.length, 0)
  assert.equal((await readdir(join(f.root, copy.base))).length, 4)
})

test('interrupted completed-copy deletion stays discoverable after restart and requires explicit continuation', async t => {
  const f = await fixture(t), copy = f.copies.clean!, preview = await f.repo.previewTrashRetention(0, 'restored')
  const entry = preview.entries.find(row => row.key === copy.key)!, original = await f.read(copy.restoredPath)
  const result = await f.repo.cleanTrash(preview, [trashRetentionId(entry)], () => {
    if (!existsSync(join(f.root, copy.base, 'original.md'))) throw new Error('Stopped after the first unlink')
  })
  assert.ok(result.pending); assert.match(result.error!, /Stopped after/)
  const next = f.repository(), owner = next.retentionScope({ ...defaultRetention, restoredEnabled: true }); t.after(() => owner.dispose())
  assert.equal((await owner.run()).phase, 'attention')
  assert.equal((await next.pendingTrashCleanup()).entries[0]!.entries[0]!.restoredPath, copy.restoredPath)
  assert.equal((await next.resumeTrashCleanup(result.pending!)).error, undefined)
  assert.equal(await f.read(copy.restoredPath), original)
  assert.equal(existsSync(join(f.root, copy.base)), false)
})

test('restoration interrupted before completion is excluded until its original recovery finishes', async t => {
  const f = await fixture(t), path = 'Notes/unfinished.md', source = '# Unfinished restoration\n'
  await f.repo.saveSourceFile(path, source, null); await f.repo.trashSelection(await f.repo.previewTrashSelection([path]))
  const entry = (await f.repo.trash()).entries.find(row => row.originalPath === path)!
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) {
    if (property === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
      if (String(args[1]).includes('"state":"restored"')) throw new Error('Stopped before completion receipt')
      return target.writeText(...args)
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  await assert.rejects(f.repository(fs).restoreMarkdownTrash(entry.key, entry.version), /Stopped before completion/)
  assert.equal((await f.repo.previewTrashRetention(0, 'restored')).entries.some(row => row.key === entry.key), false)
  assert.equal((await f.repo.trash()).entries.find(row => row.key === entry.key)!.interrupted, true)
  await f.repository().restoreMarkdownTrash(entry.key, entry.version)
  const completed = (await f.repo.previewTrashRetention(0, 'restored')).entries.find(row => row.key === entry.key)!
  assert.ok(completed.restoredAt); assert.equal(await f.read(path), source)
})

test('damaged completion records and read-only policy leave completed copies and restored files intact', async t => {
  const f = await fixture(t), copy = f.copies.clean!, before = await f.read(copy.restoredPath)
  const readonly = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  const preview = await readonly.previewTrashRetention(0, 'restored')
  await assert.rejects(readonly.cleanTrash(preview, preview.entries.map(trashRetentionId)), /policy/)
  const manifest = JSON.parse(await f.read(copy.base + '/entry.json')); manifest.restore.completedAt = 'invalid'
  await writeFile(join(f.root, copy.base, 'entry.json'), JSON.stringify(manifest))
  await assert.rejects(f.repo.previewTrashRetention(0, 'restored'), /fully checked/)
  assert.equal(await f.read(copy.restoredPath), before)
  assert.equal((await readdir(join(f.root, copy.base))).length, 4)
})

test('missing retained leaves remain discoverable for manual review without authorizing automatic disposal', async t => {
  const f = await fixture(t), copy = f.copies.clean!, before = await f.read(copy.restoredPath)
  await rm(join(f.root, copy.base, 'captured.md'))
  const preview = await f.repo.previewTrashRetention(0, 'restored'), entry = preview.entries.find(row => row.key === copy.key)
  assert.ok(entry, 'Remaining restoration copies must stay discoverable after one leaf disappears')
  assert.equal(entry.capturedChanged, true); assert.equal(entry.files.length, 3)
  const result = await f.repo.runRetention({ ...defaultRetention, restoredEnabled: true }, () => {}, () => {})
  assert.equal(result.restoredEntries, 0); assert.equal(result.protectedRestored, 4)
  assert.equal((await f.repo.cleanTrash(preview, [trashRetentionId(entry)])).error, undefined)
  assert.equal(await f.read(copy.restoredPath), before)
  assert.equal(existsSync(join(f.root, copy.base)), false)
})
