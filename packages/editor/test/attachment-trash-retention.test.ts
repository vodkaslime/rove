import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, open, readFile, rm, writeFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import type { AttachmentReferences } from '../src/shared/attachment-library.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const empty = (): AttachmentReferences => ({ references: [], errors: [] })
const signal = () => new AbortController().signal
const directory = (key: string) => '.rove/documents/attachment-trash/' + key
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-trash-retention-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository()
  const trash = async (name: string) => {
    const ref = await runtime.ctx.attachments.saveFile({ data: Buffer.from(name), name }), asset = await repo.importAsset(ref, 'text/plain')
    const moved = await repo.cleanAttachments((await repo.previewAttachmentCleanup(empty(), signal())).files, empty(), signal())
    assert.equal(moved.error, undefined); assert.equal(moved.moved.length, 1)
    return { ref, asset, key: moved.moved[0]!, path: join(root, directory(moved.moved[0]!)) }
  }
  return { root, runtime, repo, repository, trash }
}

test('age review is read-only and explicit deletion removes owned copies while preserving shared provider bytes', async t => {
  const f = await fixture(t), old = await f.trash('old.txt'), recent = await f.trash('recent.txt')
  const path = join(old.path, 'entry.json'), record = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, JSON.stringify({ ...record, createdAt: new Date(Date.now() - 60 * 86400000).toISOString() }))
  const preview = await f.repo.previewAttachmentTrashDeletion(30, empty(), signal())
  assert.deepEqual(preview.entries.map(entry => entry.key), [old.key]); assert.equal(preview.protected, 0)
  assert.equal(await readFile(join(old.path, 'reviewed'), 'utf8'), 'old.txt')
  assert.equal((await f.repo.previewAttachmentTrashDeletion(0, empty(), signal())).entries.length, 2)
  const result = await f.repo.deleteAttachmentTrash(preview.entries, empty(), signal())
  assert.deepEqual(result, { deleted: [old.key], bytes: 14 })
  await assert.rejects(readFile(join(old.path, 'reviewed')), { code: 'ENOENT' })
  await assert.rejects(readFile(join(old.path, 'captured')), { code: 'ENOENT' })
  assert.equal(await readFile(f.runtime.ctx.attachments.fileHostPath(old.ref)!, 'utf8'), 'old.txt')
  assert.deepEqual((await f.repository().attachmentTrash()).entries.map(entry => entry.key), [recent.key])
  await assert.rejects(f.repo.previewAttachmentTrashDeletion(-1, empty(), signal()), /retention age/)
})

test('new saved, historical, draft and direct retained-copy references prevent permanent deletion', async t => {
  const f = await fixture(t), kept = await f.trash('kept.txt'), preview = await f.repo.previewAttachmentTrashDeletion(0, empty(), signal())
  let note = await f.repo.create('Keep retained media')
  note = await f.repo.save(note.path, { ...note.document, blocks: [{ id: 'file', type: 'file', props: { url: 'rove-asset:' + encodeURIComponent(kept.asset.path) + '#text%2Fplain' } }] }, note.version)
  await assert.rejects(f.repo.deleteAttachmentTrash(preview.entries, empty(), signal()), /in use/)
  await f.repo.save(note.path, { ...note.document, blocks: [] }, note.version)
  assert.equal((await f.repo.previewAttachmentTrashDeletion(0, empty(), signal())).protected, 1, 'history retains the resource after its current block is removed')
  const other = await f.trash('draft.txt'), held: AttachmentReferences = { references: [{ reference: { ...other.asset, url: 'rove-asset:' + encodeURIComponent(other.asset.path), blockIds: [] },
    use: { documentId: 'draft', title: 'Draft', path: 'Notes/draft.md', source: 'session', blockIds: [] } }], errors: [] }
  assert.equal((await f.repo.previewAttachmentTrashDeletion(0, held, signal())).protected, 2)
  await mkdir(join(f.root, 'Notes'), { recursive: true })
  await writeFile(join(f.root, 'Notes/direct.md'), '[Retained](../' + directory(other.key) + '/reviewed)')
  assert.equal((await f.repo.previewAttachmentTrashDeletion(0, empty(), signal())).protected, 2)
  assert.equal(await readFile(join(kept.path, 'reviewed'), 'utf8'), 'kept.txt')
})

test('late captured writes and a stale manifest reject the complete batch before removing any copy', async t => {
  const f = await fixture(t), first = await f.trash('first.txt'), second = await f.trash('second.txt')
  const preview = await f.repo.previewAttachmentTrashDeletion(0, empty(), signal()), held = await open(join(second.path, 'captured'), 'r+')
  t.after(() => held.close())
  await held.truncate(0); await held.writeFile('Late outside edit'); await held.sync()
  await assert.rejects(f.repo.deleteAttachmentTrash(preview.entries, empty(), signal()), /changed/)
  assert.equal(await readFile(join(first.path, 'captured'), 'utf8'), 'first.txt')
  assert.equal(await readFile(join(second.path, 'captured'), 'utf8'), 'Late outside edit')
  const next = await f.repo.previewAttachmentTrashDeletion(0, empty(), signal()), manifest = join(first.path, 'entry.json')
  await writeFile(manifest, (await readFile(manifest, 'utf8')) + '\n')
  await assert.rejects(f.repo.deleteAttachmentTrash(next.entries, empty(), signal()), /changed/)
  assert.equal((await f.repo.attachmentTrash()).entries.length, 2)
})

test('deleting retained hard links keeps the restored workspace file and shared attachment unchanged', async t => {
  const f = await fixture(t), kept = await f.trash('restored.txt')
  await f.repo.restoreAttachmentTrash(kept.key, 'reviewed')
  const preview = await f.repo.previewAttachmentTrashDeletion(0, empty(), signal())
  assert.equal(preview.entries[0]!.copies.length, 3)
  const result = await f.repo.deleteAttachmentTrash(preview.entries, empty(), signal())
  assert.equal(result.error, undefined); assert.deepEqual(result.deleted, [kept.key])
  assert.equal(await readFile(join(f.root, kept.asset.path), 'utf8'), 'restored.txt')
  assert.equal(await readFile(f.runtime.ctx.attachments.fileHostPath(kept.ref)!, 'utf8'), 'restored.txt')
  assert.deepEqual((await f.repo.attachmentTrash()).entries, [])
  await writeFile(join(f.root, kept.asset.path), 'Continue editing restored file')
  assert.equal(await readFile(f.runtime.ctx.attachments.fileHostPath(kept.ref)!, 'utf8'), 'restored.txt')
})

test('unknown leaves, symlinks, incomplete scans, cancellation and read-only policy preserve retained bytes', async t => {
  const f = await fixture(t), kept = await f.trash('protected.txt')
  await writeFile(join(kept.path, 'unowned'), 'Outside data')
  await assert.rejects(f.repo.previewAttachmentTrashDeletion(0, empty(), signal()), /unexpected file/)
  await rm(join(kept.path, 'unowned')); await writeFile(join(f.root, 'outside.txt'), 'Outside data')
  await rm(join(kept.path, 'captured')); await symlink(join(f.root, 'outside.txt'), join(kept.path, 'captured'))
  await assert.rejects(f.repo.previewAttachmentTrashDeletion(0, empty(), signal()), /incomplete/)
  assert.equal(await readFile(join(f.root, 'outside.txt'), 'utf8'), 'Outside data')
  await rm(join(kept.path, 'captured')); await writeFile(join(kept.path, 'captured'), 'protected.txt')
  const preview = await f.repo.previewAttachmentTrashDeletion(0, empty(), signal())
  await assert.rejects(f.repo.deleteAttachmentTrash(preview.entries, { references: [], errors: [{ path: '', message: 'Unreadable draft' }] }, signal()), /incomplete/)
  const abort = new AbortController(); abort.abort(new Error('Cancelled deletion'))
  await assert.rejects(f.repo.deleteAttachmentTrash(preview.entries, empty(), abort.signal), /Cancelled/)
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) {
    if (property === 'sandboxMode') return 'read-only'
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = new DocumentRepository(fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only' }) as ReturnType<typeof f.runtime.ctx.sandboxPolicy.resolve>)
  await assert.rejects(repo.deleteAttachmentTrash(preview.entries, empty(), signal()), /policy/)
  assert.equal(await readFile(join(kept.path, 'reviewed'), 'utf8'), 'protected.txt')
  assert.equal(JSON.parse(await readFile(join(kept.path, 'entry.json'), 'utf8')).deleting, undefined)
})

test('a killed Host during deletion leaves remaining copies visible and requires a fresh reviewed continuation', async t => {
  const f = await fixture(t)
  const child = spawn(process.execPath, ['--import', 'tsx/esm', new URL('./fixtures/attachment-deletion-crash.ts', import.meta.url).pathname, f.root], { stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''; child.stdout.on('data', value => { output += value }); child.stderr.on('data', value => { output += value })
  const exited = once(child, 'exit')
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exited } })
  let checkpoint: { key: string } | undefined
  for (let attempt = 0; attempt < 150; attempt++) {
    try { checkpoint = JSON.parse(await readFile(join(f.root, 'deletion-checkpoint.json'), 'utf8')); break } catch {}
    if (child.exitCode !== null) assert.fail(output)
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(checkpoint, output || 'Deletion checkpoint was not reached')
  child.kill('SIGKILL'); assert.equal((await exited)[1], 'SIGKILL')
  const repo = f.repository(), list = await repo.attachmentTrash()
  assert.deepEqual(list.errors, []); assert.equal(list.entries.length, 1); assert.equal(list.entries[0]!.deleting, true)
  assert.equal(list.entries[0]!.captured, undefined)
  assert.equal(Buffer.from((await repo.attachmentTrashFile(checkpoint.key, 'reviewed', 0, 1024)).data, 'base64').toString(), 'Remaining reviewed copy')
  const preview = await repo.previewAttachmentTrashDeletion(0, empty(), signal())
  assert.deepEqual(preview.entries[0]!.copies.map(copy => copy.leaf), ['reviewed'])
  assert.equal((await repo.deleteAttachmentTrash(preview.entries, empty(), signal())).error, undefined)
  assert.deepEqual((await f.repository().attachmentTrash()).entries, [])
})
