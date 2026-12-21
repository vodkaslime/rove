import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, open, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository, DocumentService } from '../src/host/documents.js'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import { attachmentStorage, type AttachmentLibrary } from '../src/shared/attachment-library.js'
import { collectSourceAttachments, emptyAttachmentReferences } from '../src/client/attachment-owners.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const url = (path: string) => 'rove-asset:' + encodeURIComponent(path) + '#text%2Fplain'
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-retention-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository()
  const put = async (path: string, text: string) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), text) }
  const version = async (path: string) => (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(path, { cwd: root })))!.version
  const asset = async (name: string, folder = 'Notes') => repo.importAsset(await runtime.ctx.attachments.saveFile({ data: Buffer.from(name), name }), 'text/plain', folder)
  return { root, runtime, repository, repo, put, version, asset }
}

test('single-file recovery retains reviewed, relocated and late-written attachment references after restart', async t => {
  const f = await fixture(t)
  await f.put('docs/guide.md', '# Guide\n![Before](old.svg)\n'); await f.put('docs/old.svg', '<svg/>'); await f.put('docs/late.svg', '<svg/>')
  const held = await open(join(f.root, 'docs/guide.md'), 'r+'); t.after(() => held.close())
  const preview = await f.repo.previewMarkdownMove('docs/guide.md', await f.version('docs/guide.md'), 'Writing/guide.md')
  assert.equal((await f.repo.applyMarkdownMove(preview.key)).complete, true)
  await held.truncate(0); await held.writeFile('# Late\n![Late](late.svg)\n'); await held.sync()
  // Remove live and ordinary history copies to isolate operation-custody uses.
  await rm(join(f.root, 'Writing/guide.md')); await rm(join(f.root, '.rove/documents/file-history'), { recursive: true, force: true })
  const restarted = f.repository(), inventory = await restarted.attachmentLibrary()
  assert.deepEqual(inventory.errors, [])
  const before = inventory.entries.find(entry => entry.path === 'docs/old.svg')!
  assert.ok(before.uses.some(use => use.path.endsWith('0-before.txt') && use.recovery))
  assert.ok(before.uses.some(use => use.path.endsWith('0-after.txt') && use.recovery), 'after links resolve against Writing, not the capture directory')
  assert.ok(inventory.entries.find(entry => entry.path === 'docs/late.svg')!.uses.some(use => use.path.endsWith('/original.md') && use.recovery))
  await f.put('.rove/documents/file-moves/' + preview.key + '/0-before.txt', 'corrupt snapshot')
  const damaged = await restarted.attachmentLibrary()
  assert.ok(damaged.errors.some(error => error.path.endsWith('0-before.txt')))
  assert.ok(damaged.entries.find(entry => entry.path === 'docs/old.svg')!.uses.some(use => use.path.endsWith('0-after.txt')))
  assert.ok(damaged.entries.find(entry => entry.path === 'docs/late.svg')!.uses.length)
  assert.equal(attachmentStorage(damaged).incomplete, true)
})

test('block-transfer before and after snapshots protect distinct assets even when documents and history are gone', async t => {
  const f = await fixture(t), old = await f.asset('old.txt'), added = await f.asset('added.txt')
  let source = await f.repo.create('Source'), destination = await f.repo.create('Destination')
  source = await f.repo.save(source.path, { ...source.document, blocks: [{ id: 'transfer', type: 'file', props: { url: url(added.path) } }] }, source.version)
  destination = await f.repo.save(destination.path, { ...destination.document, blocks: [{ id: 'existing', type: 'file', props: { url: url(old.path) } }] }, destination.version)
  const preview = await f.repo.previewBlockTransfer({ kind: 'copy', source: source.path, sourceVersion: source.version, destination: destination.path, destinationVersion: destination.version, ids: ['transfer'] })
  assert.equal((await f.repo.applyBlockTransfer(preview.key)).state, 'complete')
  await rm(join(f.root, source.path)); await rm(join(f.root, destination.path)); await rm(join(f.root, '.rove/documents/history'), { recursive: true, force: true })
  const inventory = await f.repository().attachmentLibrary()
  assert.deepEqual(inventory.errors, [])
  assert.ok(inventory.entries.find(entry => entry.path === old.path)!.uses.some(use => use.path.endsWith('0-before.txt') && use.recovery))
  assert.ok(inventory.entries.find(entry => entry.path === added.path)!.uses.some(use => use.path.endsWith('0-after.txt') && use.recovery))
  await f.put('.rove/documents/block-transfers/' + preview.key + '/0-before.txt', 'corrupted')
  const damaged = await f.repository().attachmentLibrary()
  assert.ok(damaged.errors.some(error => error.path.endsWith('0-before.txt')))
  assert.ok(damaged.entries.find(entry => entry.path === added.path)!.uses.some(use => use.path.endsWith('0-after.txt')))
  assert.equal(attachmentStorage(damaged).unreferenced, 0)
})

test('library-move recovery scans after snapshots and captured files independently of damaged originals', async t => {
  const f = await fixture(t)
  await f.put('Notes/guide.md', '# Guide\n![Before](old.svg)\n'); await f.put('Notes/old.svg', '<svg/>'); await f.put('Notes/late.svg', '<svg/>')
  const held = await open(join(f.root, 'Notes/guide.md'), 'r+'); t.after(() => held.close())
  const preview = await f.repo.previewLibraryMove(['Notes/guide.md'], 'Notes/Moved')
  assert.equal((await f.repo.applyLibraryMove(preview.key)).complete, true)
  await held.truncate(0); await held.writeFile('# Late\n![Late](late.svg)\n'); await held.sync()
  await rm(join(f.root, 'Notes/Moved/guide.md')); await rm(join(f.root, '.rove/documents/file-history'), { recursive: true, force: true })
  await f.put('.rove/documents/library-moves/' + preview.key + '/0-before.txt', 'corrupt snapshot')
  const inventory = await f.repository().attachmentLibrary()
  assert.ok(inventory.errors.some(error => error.path.endsWith('0-before.txt')))
  assert.ok(inventory.entries.find(entry => entry.path === 'Notes/old.svg')!.uses.some(use => use.path.endsWith('0-after.txt')))
  assert.ok(inventory.entries.find(entry => entry.path === 'Notes/late.svg')!.uses.some(use => use.path.endsWith('0-captured')))
})

test('configured editor scopes and repair recovery protect assets without current document uses', async t => {
  const f = await fixture(t)
  const service = new DocumentService(f.runtime.ctx.fs, f.runtime.ctx.attachments, () => f.runtime.ctx.sandboxPolicy.resolve())
  const first = service.forWorkspace(f.root, 'first'), second = service.forWorkspace(f.root, 'second')
  second.setLibraryFolders(['Writing/.private'])
  const ref = await f.runtime.ctx.attachments.saveFile({ data: Buffer.from('shared original'), name: 'shared.txt' })
  const asset = await second.importAsset(ref, 'text/plain', 'Writing/.private')
  let note = await second.create('Second editor')
  note = await second.save(note.path, { ...note.document, blocks: [{ id: 'media', type: 'file', props: { url: url(asset.path) } }] }, note.version)
  let inventory = await first.attachmentLibrary()
  assert.deepEqual(inventory.errors, []); assert.deepEqual(inventory.folders, ['Notes', 'Writing/.private'])
  assert.ok(inventory.entries.find(entry => entry.path === asset.path)!.uses.some(use => use.documentId === note.document.id && use.source === 'document'))
  await rm(join(f.root, note.path)); await rm(join(f.root, '.rove/documents/history'), { recursive: true, force: true })
  await f.put(asset.path, 'corrupt bytes')
  const inspection = await second.inspectAsset(asset.path)
  await second.repairAsset(asset.path, inspection.version!, inspection.digest!, ref, 'text/plain')
  inventory = await first.attachmentLibrary()
  const repaired = inventory.entries.find(entry => entry.path === asset.path)!
  assert.equal(repaired.status, 'present'); assert.equal(repaired.bytes, ref.bytes)
  assert.ok(repaired.uses.some(use => use.recovery && use.path.includes('attachment-recovery/')))
  assert.equal(attachmentStorage(inventory).unreferenced, 0)
  const otherWorkspace = service.forWorkspace(join(f.root, 'elsewhere'), 'unrelated')
  assert.equal((await otherWorkspace.attachmentLibrary()).entries.length, 0)
})

test('source drafts protect newly introduced attachments and unfinished JSON makes review incomplete', async t => {
  const f = await fixture(t), asset = await f.asset('draft.txt'), record = await f.repo.create('Draft owner')
  const info: EditorInfo = { name: 'drafts', identity: crypto.randomUUID(), workspaceId: crypto.randomUUID(), root: f.root, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
  const inventory = await f.repo.attachmentLibrary()
  const request = ((method: string) => { assert.equal(method, 'notes.attachments'); return Promise.resolve(structuredClone(inventory)) }) as Request
  const document = { ...record.document, blocks: [{ id: 'new', type: 'file', props: { url: url(asset.path) } }] }
  const session = new DocumentSession(info, request, undefined, { dirty: true, sources: { [document.id]: { record, text: JSON.stringify(document) } } })
  const checked = await session.attachmentLibrary()
  assert.ok(checked.entries.find(entry => entry.path === asset.path)!.uses.some(use => use.source === 'draft'))
  assert.equal(attachmentStorage(checked).unreferenced, 0)
  await session.dispose()
  const invalid = new DocumentSession({ ...info, workspaceId: crypto.randomUUID() }, request, undefined, { dirty: true, sources: { [document.id]: { record, text: '{unfinished' } } })
  const incomplete = await invalid.attachmentLibrary()
  assert.ok(incomplete.errors.some(error => error.message.includes('source draft')))
  assert.equal(attachmentStorage(incomplete).incomplete, true)
  await invalid.dispose()
})

test('a reused pre-move attachment path cannot hide historical uses of the relocated original', async t => {
  const f = await fixture(t), asset = await f.asset('historical.txt')
  let note = await f.repo.create('Historical reference')
  note = await f.repo.save(note.path, { ...note.document, blocks: [{ id: 'file', type: 'file', props: { url: url(asset.path) } }] }, note.version)
  await f.repo.save(note.path, { ...note.document, blocks: [] }, note.version)
  const move = await f.repo.previewFolderMove('Notes', 'Archive')
  const moved = await f.repo.applyLibraryMove(move.key, async (_before, after, commit) => { if (commit) f.repo.setLibraryFolders([...after]) })
  assert.equal(moved.complete, true, moved.error)
  await f.put(asset.path, 'An independent file at the old path')
  const restarted = f.repository(); restarted.setLibraryFolders(['Notes', 'Archive'])
  const inventory = await restarted.attachmentLibrary(), relocated = asset.path.replace('Notes/', 'Archive/')
  assert.deepEqual(inventory.errors, [])
  assert.ok(inventory.entries.find(entry => entry.path === relocated)!.uses.some(use => use.source === 'history'))
  assert.equal(inventory.entries.find(entry => entry.path === relocated)!.bytes, asset.bytes)
  assert.equal(await readFile(join(f.root, asset.path), 'utf8'), 'An independent file at the old path')
})

test('a missing Trash snapshot cannot hide attachments added by a late writer to its captured original', async t => {
  const f = await fixture(t)
  await f.put('Notes/removed.md', '# Removed\n'); await f.put('Notes/late.svg', '<svg/>')
  const held = await open(join(f.root, 'Notes/removed.md'), 'r+'); t.after(() => held.close())
  const selection = await f.repo.previewTrashSelection(['Notes/removed.md'])
  assert.equal((await f.repo.trashSelection(selection)).removed.length, 1)
  const entry = (await f.repo.trash()).entries[0]!
  await held.truncate(0); await held.writeFile('# Late\n![Late](late.svg)\n'); await held.sync()
  await rm(join(f.root, '.rove/documents/markdown-trash', entry.key, 'original.md'))
  await rm(join(f.root, '.rove/documents/file-history'), { recursive: true, force: true })
  const readonly = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  const inventory = await readonly.attachmentLibrary()
  assert.ok(inventory.errors.some(error => error.path.endsWith('/original.md')))
  assert.ok(inventory.entries.find(entry => entry.path === 'Notes/late.svg')!.uses.some(use => use.source === 'trash' && use.path.endsWith('/captured.md')))
  assert.equal(await readFile(join(f.root, '.rove/documents/markdown-trash', entry.key, 'captured.md'), 'utf8'), '# Late\n![Late](late.svg)\n')
})

test('storage review counts existing bytes once, separates missing files and reports damaged recovery roots', async t => {
  const f = await fixture(t), asset = await f.asset('unused.txt')
  await f.put('.rove/documents/block-transfers/' + crypto.randomUUID() + '/0-before.txt', 'unpublished snapshot')
  const inventory = await f.repo.attachmentLibrary()
  assert.ok(inventory.errors.some(error => error.path.includes('block-transfers/')))
  const totals = attachmentStorage(inventory)
  assert.equal(totals.files, 1); assert.equal(totals.bytes, asset.bytes); assert.equal(totals.unreferenced, 1); assert.equal(totals.incomplete, true)
  assert.equal(await readFile(join(f.root, asset.path), 'utf8'), 'unused.txt', 'inventory never mutates workspace assets')
  const missing: AttachmentLibrary = { entries: [{ path: asset.path, name: asset.name, mediaType: asset.mediaType, url: url(asset.path), status: 'missing', blockIds: [], uses: [] }], errors: [] }
  assert.deepEqual(attachmentStorage(missing), { files: 0, bytes: 0, unreferenced: 0, unreferencedBytes: 0, missing: 1, incomplete: false })
})

test('private-only workspace resources are inspected by the original Host without publishing draft content', async t => {
  const f = await fixture(t)
  await f.put('writing.md', 'Original body.\n'); await f.put('media/private.pdf', '%PDF-1.7\nPrivate local bytes.\n')
  await symlink(join(f.root, 'media/private.pdf'), join(f.root, 'media/linked.pdf'))
  await symlink(join(f.root, 'media'), join(f.root, 'linked-media'))
  const draft = '[PDF](media/private.pdf) [Missing](media/missing.pdf) [Symlink](media/linked.pdf) [Directory symlink](linked-media/private.pdf)'
  const observations = emptyAttachmentReferences(); collectSourceAttachments(observations, 'writing.md', draft, 'draft')
  const info: EditorInfo = { fileSync: true, name: 'private-attachments', workspaceId: crypto.randomUUID(), root: f.root, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
  let requested: unknown
  const request = (async (method, args) => {
    assert.equal(method, 'notes.attachments'); requested = args
    return f.repo.attachmentLibrary(args?.paths as string[])
  }) as Request
  const session = new DocumentSession(info, request); t.after(() => session.dispose())
  session.retainAttachmentOwner(() => observations)
  assert.equal((await f.repo.attachmentLibrary()).entries.length, 0, 'the saved body owns no resources')
  const inventory = await session.attachmentLibrary(), pdf = inventory.entries.find(entry => entry.path === 'media/private.pdf')!
  assert.deepEqual(requested, { paths: [...observations.references.map(row => row.reference.path)].sort((a, b) => a.split('/').at(-1)!.localeCompare(b.split('/').at(-1)!) || a.localeCompare(b)) })
  assert.equal(pdf.status, 'present'); assert.equal(pdf.bytes, (await readFile(join(f.root, pdf.path))).byteLength)
  assert.ok(pdf.version); assert.equal(pdf.uses.length, 1); assert.equal(pdf.uses[0]!.source, 'draft')
  assert.equal(inventory.entries.find(entry => entry.path === 'media/missing.pdf')!.status, 'missing')
  for (const path of ['media/linked.pdf', 'linked-media/private.pdf']) {
    assert.equal(inventory.entries.find(entry => entry.path === path)!.status, 'unavailable')
    assert.ok(inventory.errors.some(error => error.path === path && /symbolic links/.test(error.message)))
  }
  assert.equal(await readFile(join(f.root, 'writing.md'), 'utf8'), 'Original body.\n')
  for (const path of ['../outside.pdf', '/outside.pdf', 'media/../private.pdf', 'media\\private.pdf', '']) await assert.rejects(f.repo.attachmentLibrary([path]), /Invalid workspace attachment read/)
  await assert.rejects(f.repo.attachmentLibrary(Array(25001).fill('media/private.pdf')), /25000/)
})
