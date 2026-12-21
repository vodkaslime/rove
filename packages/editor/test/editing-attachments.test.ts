import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorService } from '../src/client/service.js'
import type { Draft, EditorInfo, Request } from '../src/client/controller.js'
import { DocumentBlockArchive } from '../src/shared/block-operations.js'
import { persistedAttachmentReferences } from '../src/client/attachment-owners.js'
import { attachmentStorage, type AttachmentLibrary } from '../src/shared/attachment-library.js'
import type { NoteDocument, NoteRecord } from '../src/shared/document.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'

const path = (name: string) => 'Notes/assets/' + 'a'.repeat(64) + '/' + name
const url = (name: string) => 'rove-asset:' + encodeURIComponent(path(name)) + '#text%2Fplain'
const link = (name: string) => '[Attachment](assets/' + 'a'.repeat(64) + '/' + name + ')'
const info: EditorInfo = { name: 'Editor', identity: 'first', workspaceId: 'editing-attachments', root: '/workspace', maxBytes: 1048576,
  settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineNumbers: true, lineWrapping: true, tabSize: 2, autoSave: false } } }
const note = (title = 'Native'): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
  createdAt: '2026-12-13T00:00:00Z', updatedAt: '2026-12-13T00:00:00Z', blocks: [], properties: {}, tags: [] })
const draft = (text: string): Draft => ({ path: 'Notes/draft.md', text, base: '', version: 'v1', anchor: 0, head: 0, eol: '\n' })
function fixture(t: test.TestContext) {
  const storage = new Map<string, string>(), notes = new Map<string, NoteRecord>(), sources = new Map<string, string>(), service = new EditorService()
  let writes = 0, discardStorage = false
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return storage.size }, key: (index: number) => [...storage.keys()][index] ?? null,
    getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { if (!discardStorage) storage.set(key, String(value)) }, removeItem: (key: string) => storage.delete(key),
  } })
  const library: AttachmentLibrary = { entries: ['native.txt', 'source.txt', 'undo.txt', 'redo.txt', 'metadata.txt', 'inactive.txt', 'foreign.txt'].map(name => ({
    path: path(name), name, url: url(name), mediaType: 'text/plain', blockIds: [], status: 'present', bytes: 12, uses: [],
  })), errors: [] }
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.attachments') return structuredClone(library)
    if (method === 'notes.list') return { notes: [], errors: [], folders: ['Notes'] }
    if (method === 'notes.open') return structuredClone(notes.get(String(args?.path)))
    if (method === 'notes.save') { writes++; const record = { path: String(args?.path), document: structuredClone(args?.document) as NoteDocument, version: 'v' + writes }; notes.set(record.path, record); return record }
    if (method === 'open') return { path: args?.path, text: sources.get(String(args?.path)) ?? '', version: 'v1' }
    if (method === 'save' || method === 'files.save') { writes++; sources.set(String(args?.path), String(args?.text)); return { version: 'v' + writes } }
    if (method === 'notes.restoreAsset') return {}
    throw new Error(method)
  }) as Request
  t.after(async () => { await service.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const makeNative = (name: string) => { const document = note(name), record = { path: 'Notes/' + name + '.rove.json', version: 'v1', document }; notes.set(record.path, record); return record }
  return { service, storage, sources, notes, request, library, makeNative, writes: () => writes, discardStorage: () => { discardStorage = true } }
}

test('attachment holds preserve dirty native and source content, deny mutations and retain undo after release', async t => {
  const f = fixture(t), editor = f.service.create(info, f.request), record = f.makeNative('Hold')
  await editor.documents.open(record.path)
  editor.documents.update({ title: 'Unsaved title' })
  editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: link('undo.txt') })
  editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: editor.getSnapshot().text.length, text: link('redo.txt') }); editor.undo()
  const before = editor.getSnapshot().text, native = structuredClone(editor.documents.getSnapshot().current), refs = f.service.editingAttachments(info.workspaceId)
  const release = f.service.holdAttachments(info.workspaceId)
  assert.equal(editor.documents.readDocument(record.document.id).editable, false)
  assert.equal(editor.getSnapshot().busy, true); assert.equal(editor.documents.getSnapshot().organizing, true)
  assert.throws(() => editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: 'Lost changes' }), /operation/)
  assert.throws(() => editor.documents.update({ title: 'Lost title' }), /attachment operation/)
  assert.throws(() => editor.documents.keepSourceDraft(record.document.id, { record, text: '{}' }), /attachment operation/)
  assert.throws(() => f.service.create({ ...info, identity: 'new' }, f.request), /attachment operation/)
  editor.undo(); assert.equal(editor.getSnapshot().text, before)
  assert.deepEqual(f.service.editingAttachments(info.workspaceId), refs); assert.equal(f.writes(), 0)
  release(); release()
  assert.equal(editor.getSnapshot().busy, false); assert.equal(editor.documents.getSnapshot().organizing, false)
  assert.deepEqual(editor.documents.getSnapshot().current, native)
  editor.redo(); assert.equal(editor.getSnapshot().text, link('redo.txt'))
  editor.documents.update({ title: 'Continue writing' }); assert.equal(editor.documents.getSnapshot().current!.document.title, 'Continue writing')
})

test('a rejected partial hold releases earlier editors and in-flight requests block snapshots', async t => {
  const f = fixture(t), first = f.service.create(info, f.request), second = f.service.create({ ...info, identity: 'second' }, f.request)
  const releaseSecond = second.holdAttachments()
  assert.throws(() => f.service.holdAttachments(info.workspaceId), /operation/)
  assert.equal(first.getSnapshot().busy, false); assert.equal(first.documents.getSnapshot().organizing, false)
  releaseSecond()
  let finish!: (value: unknown) => void
  const slow = f.service.create({ ...info, identity: 'slow' }, (() => new Promise<unknown>(resolve => { finish = resolve })) as Request)
  const opening = slow.open('Notes/slow.md')
  await new Promise(resolve => setImmediate(resolve))
  assert.throws(() => f.service.holdAttachments(info.workspaceId), /operation/)
  finish({ path: 'Notes/slow.md', text: '', version: 'v1' }); await opening
  const release = f.service.holdAttachments(info.workspaceId); release()
})

test('guard admission waits for original requests and owner state, preserves invocation timing and cancels without a lingering hold', async t => {
  const f = fixture(t)
  let finish!: (value: unknown) => void
  const editor = f.service.create(info, (() => new Promise<unknown>(resolve => { finish = resolve })) as Request)
  const opening = editor.open('Notes/wait.md')
  assert.equal(typeof finish, 'function', 'original request invocation remains synchronous')
  let acquired = false
  const hold = f.service.acquireAttachmentHold(info.workspaceId, new AbortController().signal).then(release => { acquired = true; return release })
  await new Promise(resolve => setImmediate(resolve)); assert.equal(acquired, false)
  finish({ path: 'Notes/wait.md', text: 'Manual draft', version: 'v1' }); await opening
  const release = await hold
  assert.equal(editor.getSnapshot().busy, true); assert.equal(editor.getSnapshot().text, 'Manual draft')
  release(); assert.equal(editor.getSnapshot().busy, false)
  const next = editor.open('Notes/pending.md'), cancel = new AbortController()
  const waiting = f.service.acquireAttachmentHold(info.workspaceId, cancel.signal), rejected = assert.rejects(waiting, /Cancelled/)
  cancel.abort(new Error('Cancelled')); await rejected
  finish({ path: 'Notes/pending.md', text: 'Continue', version: 'v2' }); await next
  assert.equal(editor.getSnapshot().busy, false); assert.equal(editor.getSnapshot().text, 'Continue')
  const again = await f.service.acquireAttachmentHold(info.workspaceId, new AbortController().signal); again()
  const reentrant = new AbortController()
  const unsubscribe = f.service.subscribe(() => { if (editor.getSnapshot().busy) reentrant.abort(new Error('Cancelled during admission')) })
  await assert.rejects(f.service.acquireAttachmentHold(info.workspaceId, reentrant.signal), /Cancelled during admission/)
  unsubscribe(); assert.equal(editor.getSnapshot().busy, false); assert.equal(editor.documents.getSnapshot().organizing, false)
})

for (const surface of ['source', 'native'] as const) test(`completed ${surface} observation notifies guard admission after its final operation cleanup`, async t => {
  const f = fixture(t)
  let finish!: (value: unknown) => void
  const request = (<T>(method: string, args?: Record<string, unknown>): Promise<T> => {
    if (method === (surface === 'source' ? 'files.observe' : 'notes.observe')) return new Promise<T>(resolve => { finish = value => resolve(value as T) })
    return f.request<T>(method, args)
  }) as Request
  const editor = f.service.create({ ...info, fileSync: surface === 'source' }, request)
  if (surface === 'source') await editor.open('Notes/observed.md')
  else await editor.documents.open(f.makeNative('Observed').path)
  const reading = surface === 'source' ? editor.observe() : editor.documents.observeOnce()
  assert.equal(typeof finish, 'function')
  const holding = f.service.acquireAttachmentHold(info.workspaceId, AbortSignal.timeout(1000))
  finish([]); await reading
  const release = await holding
  assert.equal(editor.getSnapshot().busy, true)
  release(); assert.equal(editor.getSnapshot().busy, false)
  assert.equal(f.writes(), 0)
})

test('one editor reviews native and Markdown drafts owned by another instance without saving or crossing workspaces', async t => {
  const f = fixture(t), first = f.service.create(info, f.request), other = f.service.create({ ...info, identity: 'second' }, f.request)
  const record = f.makeNative('Other'); await other.documents.open(record.path)
  other.documents.update({ blocks: [{ id: 'file', type: 'file', props: { url: url('native.txt') } }] })
  await other.open('Notes/draft.md'); other.applyEdit({ ...other.getSnapshot(), from: 0, to: 0, text: link('source.txt') })
  const foreign = f.service.create({ ...info, workspaceId: 'another-workspace' }, f.request)
  await foreign.open('Notes/foreign.md'); foreign.applyEdit({ ...foreign.getSnapshot(), from: 0, to: 0, text: link('foreign.txt') })
  const before = { source: other.getSnapshot(), document: other.documents.getSnapshot(), writes: f.writes(), storage: [...f.storage] }
  const review = await first.documents.attachmentLibrary()
  assert.ok(review.entries.find(entry => entry.path === path('native.txt'))!.uses.some(use => use.source === 'draft'))
  assert.ok(review.entries.find(entry => entry.path === path('source.txt'))!.uses.some(use => use.source === 'draft'))
  assert.equal(review.entries.find(entry => entry.path === path('foreign.txt'))!.uses.length, 0)
  assert.deepEqual(review.errors, [])
  assert.deepEqual({ source: other.getSnapshot(), document: other.documents.getSnapshot(), writes: f.writes(), storage: [...f.storage] }, before)
})

test('detached CodeMirror undo and redo enumeration retains resources without consuming live history or rewriting source', async t => {
  const f = fixture(t), editor = f.service.create(info, f.request)
  await editor.open('Notes/draft.md')
  editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: link('undo.txt') })
  editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: editor.getSnapshot().text.length, text: link('redo.txt') })
  editor.undo()
  const before = editor.getSnapshot(), stored = [...f.storage]
  const review = await editor.documents.attachmentLibrary()
  assert.ok(review.entries.find(entry => entry.path === path('redo.txt'))!.uses.some(use => use.source === 'session'))
  assert.deepEqual(editor.getSnapshot(), before); assert.deepEqual([...f.storage], stored); assert.equal(f.writes(), 0)
  editor.redo(); assert.equal(editor.getSnapshot().text, link('redo.txt'))
  const after = editor.getSnapshot(), next = await editor.documents.attachmentLibrary()
  assert.ok(next.entries.find(entry => entry.path === path('undo.txt'))!.uses.some(use => use.source === 'session'))
  assert.deepEqual(editor.getSnapshot(), after)
  editor.undo(); assert.equal(editor.getSnapshot().text, link('undo.txt'))
})

test('native block replacement retains previous resources and metadata history remains independently undoable', async t => {
  const f = fixture(t), editor = f.service.create(info, f.request), record = f.makeNative('Metadata')
  await editor.documents.open(record.path)
  const archive = new DocumentBlockArchive([{ id: 'same-block', type: 'file', props: { url: url('undo.txt') } }])
  archive.remember([{ id: 'same-block', type: 'file', props: { url: url('redo.txt') } }]); archive.remember([])
  assert.deepEqual(new Set(archive.attachments().references.map(ref => ref.path)), new Set([path('undo.txt'), path('redo.txt')]))
  assert.equal(archive.attachments().error, undefined)
  editor.documents.editMetadata(record.document.id, record.document, { tags: [], properties: { resource: url('metadata.txt') } })
  editor.documents.editMetadata(record.document.id, editor.documents.getSnapshot().current!.document, { tags: [], properties: {} })
  const observed = await editor.documents.attachmentLibrary()
  assert.ok(observed.entries.find(entry => entry.path === path('metadata.txt'))!.uses.some(use => use.source === 'session'))
  editor.documents.undoMetadata(record.document.id); assert.equal(editor.documents.getSnapshot().current!.document.properties.resource, url('metadata.txt'))
})

test('persisted inactive drafts remain visible with independent corrupt-entry errors and strict workspace isolation', async t => {
  const f = fixture(t), editor = f.service.create(info, f.request)
  f.storage.set('rove.editor.draft.v1.' + info.workspaceId + ':inactive', JSON.stringify(draft(link('inactive.txt'))))
  f.storage.set('rove.editor.draft.v1.other:inactive', JSON.stringify(draft(link('foreign.txt'))))
  f.storage.set('rove.documents.pending.v2.' + info.workspaceId + ':broken', '{unfinished')
  f.storage.set('rove.documents.pending.v2.' + info.workspaceId + ':invalid', '{}')
  const before = [...f.storage], observed = await editor.documents.attachmentLibrary()
  assert.ok(observed.entries.find(entry => entry.path === path('inactive.txt'))!.uses.some(use => use.source === 'draft'))
  assert.equal(observed.entries.find(entry => entry.path === path('foreign.txt'))!.uses.length, 0)
  assert.equal(observed.errors.length, 2); assert.equal(attachmentStorage(observed).incomplete, true)
  assert.deepEqual([...f.storage], before)
})

test('failed-persistence drafts remain protected after a module stops', async t => {
  const f = fixture(t), first = f.service.create(info, f.request), other = f.service.create({ ...info, identity: 'second' }, f.request)
  await other.open('Notes/draft.md'); f.discardStorage()
  other.applyEdit({ ...other.getSnapshot(), from: 0, to: 0, text: link('source.txt') })
  assert.equal(other.getSnapshot().durable, false)
  await other.documents.dispose(); other.dispose()
  const observed = await first.documents.attachmentLibrary()
  assert.ok(observed.entries.find(entry => entry.path === path('source.txt'))!.uses.some(use => use.source === 'draft'))
  assert.equal(f.service.list(info.workspaceId).length, 1)
})

test('an inactive native source draft retains its original resource even after removing it from edited JSON', async t => {
  const f = fixture(t), editor = f.service.create(info, f.request), record = f.makeNative('Source baseline')
  record.document.blocks = [{ id: 'file', type: 'file', props: { url: url('native.txt') } }]
  f.storage.set('rove.documents.pending.v2.' + info.workspaceId + ':inactive', JSON.stringify({ dirty: true,
    sources: { [record.document.id]: { record, text: JSON.stringify({ ...record.document, blocks: [] }) } } }))
  const observed = await editor.documents.attachmentLibrary()
  assert.deepEqual(observed.errors, [])
  assert.ok(observed.entries.find(entry => entry.path === path('native.txt'))!.uses.some(use => use.source === 'session'))
})

test('pending imports make storage ownership incomplete until the original upload finishes', async t => {
  const f = fixture(t)
  let complete!: (ref: FileAttachmentRef) => void
  const editor = f.service.create(info, f.request, () => new Promise(resolve => { complete = resolve }))
  const restoring = editor.documents.restoreAttachment(f.library.entries[0]!, new File(['bytes'], 'native.txt'))
  await Promise.resolve()
  assert.ok((await editor.documents.attachmentLibrary()).errors.some(error => error.message.includes('imports are still pending')))
  complete({ attachmentId: 'sha256:' + 'a'.repeat(64), name: 'native.txt', bytes: 5 } as FileAttachmentRef); await restoring
  assert.deepEqual((await editor.documents.attachmentLibrary()).errors, [])
})

test('unreadable and bounded storage enumeration reports incomplete coverage', t => {
  const f = fixture(t)
  f.storage.set('rove.documents.pending.v2.' + info.workspaceId + ':oversize', JSON.stringify({ dirty: true, documents: Array(257).fill(null) }))
  assert.ok(persistedAttachmentReferences(info.workspaceId).errors.length)
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Storage unavailable') } })
  assert.ok(persistedAttachmentReferences(info.workspaceId).errors.length)
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { length: 10001 } })
  assert.ok(persistedAttachmentReferences(info.workspaceId).errors.length)
  assert.equal(attachmentStorage({ entries: [{ ...f.library.entries[0]!, status: 'unavailable', bytes: undefined }], errors: [] }).incomplete, true)
})
