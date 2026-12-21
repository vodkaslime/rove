import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, link, symlink, chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { DocumentRepository } from '../src/host/documents.js'
import { trashRetentionId } from '../src/shared/trash-retention.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-trash-retention-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const native = await repo.create('Retained native'), keep = await repo.create('Keep this note')
  const markdown = '\ufeff# Retained Markdown\r\n\r\nKeep exact source.\n'
  await writeFile(join(root, 'Notes/retained.md'), markdown)
  await mkdir(join(root, 'Notes/assets'), { recursive: true }); await writeFile(join(root, 'Notes/assets/keep.txt'), 'Retained attachment bytes')
  await repo.trashDocument(native.path, native.version)
  await repo.trashSelection(await repo.previewTrashSelection(['Notes/retained.md']))
  const trash = await repo.trash(), entries = trash.entries
  assert.equal(trash.errors.length, 0); assert.equal(entries.length, 2)
  return { root, runtime, repo, native, keep, markdown, entries }
}

test('reviewed native and Markdown Trash disposal retains saved notes, attachments and original history files', async t => {
  const f = await fixture(t), original = await readFile(join(f.root, f.keep.path))
  const history = join(f.root, '.rove/documents/history', f.native.document.id), versions = await readdir(history)
  const before = await Promise.all(versions.map(name => readFile(join(history, name))))
  assert.equal((await f.repo.previewTrashRetention(30)).entries.length, 0)
  const preview = await f.repo.previewTrashRetention(0)
  assert.equal(preview.entries.length, 2); assert.ok(preview.entries.every(entry => entry.files.at(-1)?.path.endsWith('/entry.json')))
  const result = await f.repo.cleanTrash(preview, preview.entries.map(trashRetentionId))
  assert.equal(result.pending, undefined); assert.equal(result.deleted.length, 2); assert.ok(result.bytes > 0)
  assert.deepEqual(await f.repo.trash(), { entries: [], errors: [] })
  assert.deepEqual(await f.repo.pendingTrashCleanup(), { entries: [], errors: [] })
  assert.deepEqual(await readFile(join(f.root, f.keep.path)), original)
  assert.equal(await readFile(join(f.root, 'Notes/assets/keep.txt'), 'utf8'), 'Retained attachment bytes')
  assert.deepEqual(await readdir(history), versions)
  assert.deepEqual(await Promise.all(versions.map(name => readFile(join(history, name)))), before)
  assert.ok((await readdir(join(f.root, '.rove/documents/file-history'))).length > 0)
})

test('age reviews and individual selection leave other notes available for ordinary restoration', async t => {
  const f = await fixture(t), entry = f.entries.find(entry => entry.kind === 'markdown')!
  const path = join(f.root, '.rove/documents/markdown-trash', entry.key, 'entry.json'), manifest = JSON.parse(await readFile(path, 'utf8'))
  manifest.deletedAt = new Date(Date.now() - 45 * 86400000).toISOString(); await writeFile(path, JSON.stringify(manifest))
  await writeFile(join(f.root, '.rove/documents/markdown-trash', entry.key, 'captured.md'), '# Later writing from another application\n')
  const preview = await f.repo.previewTrashRetention(30)
  assert.equal(preview.entries.length, 1); assert.equal(preview.entries[0]?.kind, 'markdown'); assert.equal(preview.protected, 1)
  assert.equal(preview.entries[0]?.capturedChanged, true)
  const hiddenWarning = { ...preview, entries: preview.entries.map(entry => ({ ...entry, capturedChanged: undefined })) }
  await assert.rejects(f.repo.cleanTrash(hiddenWarning, preview.entries.map(trashRetentionId)), /selection changed/)
  await f.repo.cleanTrash(preview, preview.entries.map(trashRetentionId))
  const native = (await f.repo.trash()).entries[0]!
  const restored = await f.repo.restoreTrash(native.key, native.version)
  assert.equal(restored.document.id, f.native.document.id); assert.equal(restored.path, f.native.path)
  for (const value of [-1, 0.5, 36501, NaN]) await assert.rejects(f.repo.previewTrashRetention(value), /valid document Trash age/)
})

test('stale bytes, new directory leaves and symbolic links refuse the complete deletion selection', async t => {
  const f = await fixture(t), preview = await f.repo.previewTrashRetention(0), native = preview.entries.find(entry => entry.kind === 'document')!
  const path = join(f.root, native.files[0]!.path), text = await readFile(path, 'utf8')
  await writeFile(path, text.replace('Retained native', 'Changed outside'))
  await assert.rejects(f.repo.cleanTrash(preview, preview.entries.map(trashRetentionId)), /selection changed/)
  assert.equal((await f.repo.trash()).entries.length, 2); assert.equal((await f.repo.pendingTrashCleanup()).entries.length, 0)
  const unexpected = join(f.root, '.rove/documents/trash', native.key, 'outside.txt')
  await writeFile(unexpected, 'Keep me'); await assert.rejects(f.repo.previewTrashRetention(0), /unexpected file/)
  await rm(unexpected); await symlink(join(f.root, f.keep.path), unexpected)
  await assert.rejects(f.repo.previewTrashRetention(0), /unexpected file|symbolic links/)
  assert.equal(await readFile(unexpected, 'utf8'), await readFile(join(f.root, f.keep.path), 'utf8'))
})

test('partial deletion remains visible and resumes explicitly after repository restart while restore is fenced', async t => {
  const f = await fixture(t), preview = await f.repo.previewTrashRetention(0), markdown = preview.entries.find(entry => entry.kind === 'markdown')!
  const first = join(f.root, markdown.files[0]!.path), captured = join(f.root, '.rove/documents/markdown-trash', markdown.key, 'captured.md')
  const result = await f.repo.cleanTrash(preview, [trashRetentionId(markdown)], () => { if (!existsSync(first)) throw new Error('Fixture interruption after the first owned unlink') })
  assert.ok(result.pending); assert.match(result.error!, /Fixture interruption/); assert.equal(existsSync(first), false)
  assert.equal(await readFile(captured, 'utf8'), f.markdown)
  const restarted = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => f.runtime.ctx.sandboxPolicy.resolve())
  assert.equal((await restarted.pendingTrashCleanup()).entries[0]?.entries[0]?.key, markdown.key)
  const entry = f.entries.find(entry => entry.kind === 'markdown')!
  await assert.rejects(restarted.restoreMarkdownTrash(entry.key, entry.version), /unfinished deletion/)
  const unexpected = join(f.root, '.rove/documents/markdown-trash', markdown.key, 'late.txt'); await writeFile(unexpected, 'Late writer')
  assert.match((await restarted.resumeTrashCleanup(result.pending!)).error!, /unexpected file/)
  assert.equal(await readFile(captured, 'utf8'), f.markdown); await rm(unexpected)
  const finished = await restarted.resumeTrashCleanup(result.pending!)
  assert.equal(finished.pending, undefined); assert.deepEqual(finished.deleted, [trashRetentionId(markdown)])
  assert.equal((await restarted.pendingTrashCleanup()).entries.length, 0); assert.equal((await restarted.trash()).entries.length, 1)
})

test('cancellation before admission creates no journal, and cancellation after admission requires explicit continuation', async t => {
  const f = await fixture(t), preview = await f.repo.previewTrashRetention(0), selected = preview.entries.map(trashRetentionId)
  await assert.rejects(f.repo.cleanTrash(preview, selected, () => { throw new Error('Cancelled before admission') }), /Cancelled/)
  assert.equal((await f.repo.pendingTrashCleanup()).entries.length, 0); assert.equal((await f.repo.trash()).entries.length, 2)
  let checks = 0
  const result = await f.repo.cleanTrash(preview, selected, () => { if (++checks > 1) throw new Error('Cancelled after admission') })
  assert.ok(result.pending); assert.equal(result.bytes, 0); assert.equal((await f.repo.trash()).entries.length, 2)
  const native = f.entries.find(entry => entry.kind !== 'markdown')!
  await assert.rejects(f.repo.restoreTrash(native.key, native.version), /unfinished deletion/)
  assert.equal((await f.repo.resumeTrashCleanup(result.pending!)).pending, undefined)
})

test('permanent cleanup only unlinks retained copies and leaves externally restored hard links intact', async t => {
  const f = await fixture(t), preview = await f.repo.previewTrashRetention(0), native = preview.entries.find(entry => entry.kind === 'document')!
  const restored = join(f.root, 'Notes/outside-restored.rove.json')
  await link(join(f.root, native.files[0]!.path), restored)
  const bytes = await readFile(restored)
  await assert.rejects(f.repo.cleanTrash(preview, [trashRetentionId(native)]), /selection changed/)
  const refreshed = await f.repo.previewTrashRetention(0)
  assert.equal((await f.repo.cleanTrash(refreshed, [trashRetentionId(native)])).pending, undefined)
  assert.deepEqual(await readFile(restored), bytes); assert.equal((await f.repo.trash()).entries.length, 1)
})

test('original filesystem policy and malformed cleanup journals refuse destructive work', async t => {
  const f = await fixture(t)
  const readonly = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  const preview = await readonly.previewTrashRetention(0)
  await assert.rejects(readonly.cleanTrash(preview, preview.entries.map(trashRetentionId)), /filesystem policy/)
  assert.equal((await f.repo.pendingTrashCleanup()).entries.length, 0)
  const directory = join(f.root, '.rove/documents/trash-cleanup'); await mkdir(directory, { recursive: true })
  await writeFile(join(directory, crypto.randomUUID() + '.json'), JSON.stringify({ format: 'rove-trash-cleanup', schemaVersion: 1, key: 'wrong', entries: [] }))
  assert.equal((await f.repo.pendingTrashCleanup()).errors.length, 1)
  await assert.rejects(f.repo.previewTrashRetention(0), /cleanup record is damaged/)
  assert.equal((await f.repo.trash()).entries.length, 2)
})

test('a changed last selected copy prevents every remaining deletion after interruption', async t => {
  const f = await fixture(t), preview = await f.repo.previewTrashRetention(0)
  let checks = 0
  const paused = await f.repo.cleanTrash(preview, preview.entries.map(trashRetentionId), () => { if (++checks > 1) throw new Error('Pause after recording admission') })
  assert.ok(paused.pending)
  const first = preview.entries[0]!.files[0]!, last = preview.entries.at(-1)!.files[0]!
  const before = await readFile(join(f.root, first.path))
  await writeFile(join(f.root, last.path), 'Keep this outside edit')
  const result = await f.repo.resumeTrashCleanup(paused.pending!)
  assert.equal(result.pending, paused.pending); assert.match(result.error!, /selection changed/)
  assert.equal(result.bytes, 0); assert.deepEqual(result.deleted, [])
  assert.deepEqual(await readFile(join(f.root, first.path)), before)
  assert.equal(await readFile(join(f.root, last.path), 'utf8'), 'Keep this outside edit')
  assert.equal((await f.repo.pendingTrashCleanup()).entries.length, 1)
})

test('actual directory write denial retains all copies and allows an explicit retry', async t => {
  if (process.platform === 'win32' || process.getuid?.() === 0) { t.skip('Uses real POSIX directory permissions'); return }
  const f = await fixture(t), preview = await f.repo.previewTrashRetention(0), native = preview.entries.find(entry => entry.kind === 'document')!
  const directory = join(f.root, '.rove/documents/trash', native.key)
  const before = await Promise.all(native.files.map(file => readFile(join(f.root, file.path))))
  await chmod(directory, 0o555)
  let pending: string | undefined
  try {
    const result = await f.repo.cleanTrash(preview, [trashRetentionId(native)])
    pending = result.pending; assert.ok(pending); assert.match(result.error!, /EACCES|EPERM/); assert.equal(result.bytes, 0)
    assert.deepEqual(await Promise.all(native.files.map(file => readFile(join(f.root, file.path)))), before)
    const readonly = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
    assert.match((await readonly.resumeTrashCleanup(pending!)).error!, /filesystem policy/)
  } finally { await chmod(directory, 0o755) }
  assert.equal((await f.repo.resumeTrashCleanup(pending!)).pending, undefined)
  assert.equal((await f.repo.trash()).entries.length, 1)
})

test('an unfinished Markdown restoration protects its staged and original copies', async t => {
  const f = await fixture(t), entry = f.entries.find(entry => entry.kind === 'markdown')!
  const base = join(f.root, '.rove/documents/markdown-trash', entry.key), path = join(base, 'entry.json')
  const original = await readFile(path, 'utf8'), manifest = JSON.parse(original)
  await writeFile(join(base, 'restored.md'), f.markdown)
  manifest.state = 'restoring'; manifest.restore = { destination: entry.originalPath, digest: manifest.digest }
  await writeFile(path, JSON.stringify(manifest))
  await assert.rejects(f.repo.previewTrashRetention(0), /Finish restoring this document/)
  assert.equal((await f.repo.pendingTrashCleanup()).entries.length, 0)
  assert.equal(await readFile(join(base, 'restored.md'), 'utf8'), f.markdown)
  assert.equal(await readFile(join(base, 'captured.md'), 'utf8'), f.markdown)
  assert.equal((await f.repo.trash()).entries.length, 2)
})
