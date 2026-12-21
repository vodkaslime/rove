import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, open, readFile, rm, writeFile, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import type { AttachmentReferences } from '../src/shared/attachment-library.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const empty = (): AttachmentReferences => ({ references: [], errors: [] })
const signal = () => new AbortController().signal
const url = (path: string) => 'rove-asset:' + encodeURIComponent(path) + '#text%2Fplain'
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-cleanup-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository()
  const asset = async (name: string) => repo.importAsset(await runtime.ctx.attachments.saveFile({ data: Buffer.from(name), name }), 'text/plain')
  const put = async (path: string, data: string) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), data) }
  return { root, runtime, repository, repo, asset, put }
}

test('cleanup candidates exclude document, history, Trash, live draft and undo references and ordinary linked files', async t => {
  const f = await fixture(t), used = await f.asset('used.txt'), live = await f.asset('draft.txt'), unused = await f.asset('unused.txt')
  let note = await f.repo.create('Keep')
  note = await f.repo.save(note.path, { ...note.document, blocks: [{ id: 'file', type: 'file', props: { url: url(used.path) } }] }, note.version)
  await f.repo.trashDocument(note.path, note.version)
  await f.put('Notes/ordinary.txt', 'Not a managed attachment')
  const held: AttachmentReferences = { references: [{ reference: { ...live, url: url(live.path), blockIds: [] }, use: { documentId: 'draft', title: 'Draft', path: 'Notes/draft.md', source: 'session', blockIds: [] } }], errors: [] }
  const preview = await f.repo.previewAttachmentCleanup(held, signal())
  assert.deepEqual(preview.files.map(file => file.path), [unused.path]); assert.equal(preview.remaining, 0)
  assert.deepEqual((await f.repo.cleanAttachments(preview.files, held, signal())).error, undefined)
  assert.equal(await readFile(join(f.root, used.path), 'utf8'), 'used.txt')
  assert.equal(await readFile(join(f.root, live.path), 'utf8'), 'draft.txt')
  assert.equal(await readFile(join(f.root, 'Notes/ordinary.txt'), 'utf8'), 'Not a managed attachment')
})

test('recoverable cleanup retains reviewed bytes and late descriptor writes across repository restart and no-replace restoration', async t => {
  const f = await fixture(t), asset = await f.asset('original.txt'), held = await open(join(f.root, asset.path), 'r+')
  t.after(() => held.close())
  const preview = await f.repo.previewAttachmentCleanup(empty(), signal())
  const moved = await f.repo.cleanAttachments(preview.files, empty(), signal())
  assert.equal(moved.moved.length, 1); assert.equal(moved.error, undefined)
  await assert.rejects(readFile(join(f.root, asset.path)), { code: 'ENOENT' })
  await held.truncate(0); await held.writeFile('Late changes from another application'); await held.sync()
  const repo = f.repository(), trash = await repo.attachmentTrash(), entry = trash.entries[0]!
  assert.deepEqual(trash.errors, []); assert.equal(entry.restored, false)
  const content = async (variant: 'reviewed' | 'captured') => Buffer.from((await repo.attachmentTrashFile(entry.key, variant, 0, 1024)).data, 'base64').toString()
  assert.equal(await content('reviewed'), 'original.txt'); assert.equal(await content('captured'), 'Late changes from another application')
  await f.put(asset.path, 'Competing file')
  await assert.rejects(repo.restoreAttachmentTrash(entry.key, 'captured'), /occupied/)
  await assert.rejects(repo.restoreAttachmentTrash(entry.key, 'reviewed'), /occupied/)
  assert.equal(await readFile(join(f.root, asset.path), 'utf8'), 'Competing file')
  await rm(join(f.root, asset.path)); await repo.restoreAttachmentTrash(entry.key, 'reviewed')
  assert.equal(await readFile(join(f.root, asset.path), 'utf8'), 'original.txt')
  assert.equal((await repo.attachmentTrash()).entries[0]!.restored, true)
  await f.put(asset.path, 'Editing the restored copy')
  assert.equal(await content('reviewed'), 'original.txt', 'restored publication must not expose the frozen reviewed inode')
  assert.equal(await content('captured'), 'Late changes from another application')
  await rm(join(f.root, asset.path)); await repo.restoreAttachmentTrash(entry.key, 'captured')
  assert.equal(await readFile(join(f.root, asset.path), 'utf8'), 'Late changes from another application')
  assert.deepEqual((await repo.previewAttachmentCleanup(empty(), signal())).files, [], 'retained recovery protects restored files')
})

test('stale or newly referenced selections reject the entire preflight before moving any file', async t => {
  const f = await fixture(t), first = await f.asset('first.txt'), second = await f.asset('second.txt')
  const preview = await f.repo.previewAttachmentCleanup(empty(), signal())
  await f.put(second.path, 'Changed outside')
  await assert.rejects(f.repo.cleanAttachments(preview.files, empty(), signal()), /changed/)
  assert.equal(await readFile(join(f.root, first.path), 'utf8'), 'first.txt'); assert.deepEqual((await f.repo.attachmentTrash()).entries, [])
  const next = await f.repo.previewAttachmentCleanup(empty(), signal())
  await f.put('Notes/new.md', '[New use](' + first.path.slice('Notes/'.length) + ')')
  await assert.rejects(f.repo.cleanAttachments(next.files, empty(), signal()), /in use|changed/)
  assert.equal(await readFile(join(f.root, second.path), 'utf8'), 'Changed outside')
})

test('incomplete owners, corrupt custody and symbolic links remain visible and prevent cleanup', async t => {
  const f = await fixture(t), first = await f.asset('first.txt')
  await assert.rejects(f.repo.previewAttachmentCleanup({ references: [], errors: [{ path: '', message: 'Disconnected window' }] }, signal()), /incomplete/)
  await assert.rejects(f.repo.cleanAttachments((await f.repo.previewAttachmentCleanup(empty(), signal())).files,
    { references: [], errors: [{ path: '', message: 'Unreadable draft' }] }, signal()), /incomplete/)
  const moved = await f.repo.cleanAttachments((await f.repo.previewAttachmentCleanup(empty(), signal())).files, empty(), signal())
  const manifest = '.rove/documents/attachment-trash/' + moved.moved[0] + '/entry.json'
  await f.put(manifest, '{}')
  assert.equal((await f.repo.attachmentTrash()).errors.length, 1)
  await f.asset('second.txt'); await assert.rejects(f.repo.previewAttachmentCleanup(empty(), signal()), /incomplete/)
  assert.equal(await readFile(join(f.root, '.rove/documents/attachment-trash', moved.moved[0]!, 'reviewed'), 'utf8'), 'first.txt')
  await assert.rejects(f.repo.restoreAttachmentTrash('../outside', 'captured'), /Invalid/)
  await f.put('outside.txt', 'Outside')
  await symlink(join(f.root, 'outside.txt'), join(f.root, first.path))
  const library = await f.repo.attachmentLibrary()
  assert.ok(library.errors.some(error => /symbolic/.test(error.message)))
  assert.equal(await readFile(join(f.root, 'outside.txt'), 'utf8'), 'Outside')
})

test('cancelled cleanup and read-only policy preserve workspace assets', async t => {
  const f = await fixture(t), asset = await f.asset('kept.txt'), preview = await f.repo.previewAttachmentCleanup(empty(), signal())
  const abort = new AbortController(); abort.abort(new Error('Cancelled cleanup'))
  await assert.rejects(f.repo.cleanAttachments(preview.files, empty(), abort.signal), /Cancelled/)
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) {
    if (property === 'sandboxMode') return 'read-only'
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = new DocumentRepository(fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only' }) as ReturnType<typeof f.runtime.ctx.sandboxPolicy.resolve>)
  await assert.rejects(repo.cleanAttachments(preview.files, empty(), signal()), /policy/)
  assert.equal(await readFile(join(f.root, asset.path), 'utf8'), 'kept.txt'); assert.deepEqual((await f.repo.attachmentTrash()).entries, [])
})

test('a killed Host after native capture leaves both copies discoverable and restorable', async t => {
  const f = await fixture(t)
  const child = spawn(process.execPath, ['--import', 'tsx/esm', new URL('./fixtures/attachment-cleanup-crash.ts', import.meta.url).pathname, f.root], { stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''; child.stdout.on('data', value => { output += value }); child.stderr.on('data', value => { output += value })
  const exited = once(child, 'exit')
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exited } })
  let captured: { path: string } | undefined
  for (let attempt = 0; attempt < 150; attempt++) {
    try { captured = JSON.parse(await readFile(join(f.root, 'captured.json'), 'utf8')); break } catch {}
    if (child.exitCode !== null) assert.fail(output)
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(captured, output || 'Capture checkpoint was not reached')
  child.kill('SIGKILL'); assert.equal((await exited)[1], 'SIGKILL')
  const repo = f.repository(), trash = await repo.attachmentTrash()
  assert.deepEqual(trash.errors, []); assert.equal(trash.entries.length, 1)
  const entry = trash.entries[0]!
  for (const variant of ['captured', 'reviewed'] as const) {
    assert.equal(Buffer.from((await repo.attachmentTrashFile(entry.key, variant, 0, 1024)).data, 'base64').toString(), 'Crash-safe attachment')
  }
  await repo.restoreAttachmentTrash(entry.key, 'reviewed')
  assert.equal(await readFile(join(f.root, captured.path), 'utf8'), 'Crash-safe attachment')
})
