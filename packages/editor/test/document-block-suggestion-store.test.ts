import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { DocumentCommentStore } from '../src/client/document-comment-store.js'
import { DocumentSession } from '../src/client/documents.js'
import { nativeRecoveryAttachments } from '../src/client/attachment-owners.js'
import { captureBlockSuggestion } from '../src/shared/document-block-suggestions.js'
import { attachmentReferences } from '../src/shared/attachment-library.js'
import { documentAssetUrls, encodeDocumentPackage, decodeDocumentPackage, readDocumentArchive, mapDocumentStrings } from '../src/shared/document-portability.js'
import { pendingAttachments } from '../src/shared/document-attachments.js'
import { inlineImage } from '../src/shared/document-inline-images.js'
import type { DocumentBlock } from '../src/shared/document.js'
import { validateDocument, type NoteRecord } from '../src/shared/document.js'
import { validateCommentDraft, type DocumentCommentDraft } from '../src/shared/document-comment-drafts.js'
import { duplicateBlocks } from '../src/shared/block-operations.js'
import { nativeCorpus, paragraph } from '../../../tests/native-document-fixture.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'

const explanation = () => [{ id: crypto.randomUUID(), type: 'paragraph', content: [] }]
const ref = { attachmentId: 'sha256:' + 'a'.repeat(64), bytes: 7, name: 'draft.png' } as FileAttachmentRef
const path = 'Notes/assets/' + 'a'.repeat(64) + '/draft.png'
const url = 'rove-asset:' + encodeURIComponent(path) + '#' + encodeURIComponent('image/png')
async function fixture(t: TestContext) {
  const storage = new Map<string, string>(), sessions: DocumentSession[] = [], stores: DocumentCommentStore[] = []
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  let disk: NoteRecord = { path: 'Notes/blocks.rove.json', version: '1', document: nativeCorpus() }, denied = false, failedImport = false
  disk.document.blocks.find(block => block.id === 'image')!.props!.url = 'rove-asset:' + encodeURIComponent('Notes/assets/' + 'b'.repeat(64) + '/original.png') + '#image%2Fpng'
  let upload = async (_file: File) => ref
  let importWait: Promise<void> | undefined, imports = 0
  const info: EditorInfo = { name: 'blocks', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1e6,
    settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  const request: Request = async (method, args) => {
    if (method === 'notes.open') return structuredClone(disk) as never
    if (method === 'notes.list') return { notes: [{ id: disk.document.id, path: disk.path, title: disk.document.title, updatedAt: disk.document.updatedAt, tags: [], excerpt: '' }], errors: [] } as never
    if (method === 'notes.save') {
      if (denied) throw new Error('Write permission denied.')
      assert.equal(args!.version, disk.version)
      disk = { ...disk, document: validateDocument(structuredClone(args!.document)), version: String(Number(disk.version) + 1) }; return structuredClone(disk) as never
    }
    if (method === 'notes.importAsset') { imports++; await importWait; if (failedImport) throw new Error('Host unavailable'); return { path, mediaType: 'image/png' } as never }
    throw new Error(method)
  }
  const create = () => { const notes = new DocumentSession(info, request, file => upload(file)); sessions.push(notes); return notes }
  const notes = create(); await notes.open(disk.path)
  const id = disk.document.id
  const store = (session = notes) => {
    const store = new DocumentCommentStore(session, id, session.document(id)!.epoch, 0, () => { throw new Error('Structural suggestions must not access a text selection.') }, session.commentAuthor)
    stores.push(store); return store
  }
  const draft = (): DocumentCommentDraft => ({ documentId: id, slot: 0, body: explanation(), blockSuggestion: captureBlockSuggestion(notes.document(id)!.current.document, ['image']) })
  t.after(async () => { denied = false; for (const store of stores) store.dispose(); for (const notes of sessions) await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  return { notes, id, store, create, draft, read: () => structuredClone(disk), deny: () => { denied = true }, failImport: (value: boolean) => { failedImport = value }, upload: (fn: typeof upload) => { upload = fn }, waitImport: (value: Promise<void>) => { importWait = value }, imports: () => imports }
}

test('posting complete rich blocks leaves the body unchanged; independent acceptance and original undo include the decision', async t => {
  const f = await fixture(t), before = f.read(), store = f.store()
  const suggestion = captureBlockSuggestion(before.document, before.document.blocks.map(block => block.id))
  suggestion.blocks.unshift(paragraph('intro', 'Suggested introduction')); suggestion.blocks.reverse()
  const thread = await store.createBlockSuggestedThread(explanation(), suggestion), comment = thread.comments[0]!
  await f.notes.flush(f.id)
  assert.deepEqual(f.read().document.blocks, before.document.blocks)
  assert.deepEqual(comment.metadata.blockSuggestion, suggestion)
  assert.deepEqual(f.read().document.comments![thread.id]!.anchors, [])
  const peer = f.create(); await peer.open(before.path); const peerStore = f.store(peer)
  const receipt = await peerStore.acceptSuggestion(thread.id, comment.id); await peer.flush(f.id)
  assert.deepEqual(f.read().document.blocks, suggestion.blocks)
  assert.equal(f.read().document.comments![thread.id]!.comments[comment.id]!.blockSuggestion!.decision!.accepted, true)
  await peer.undoDocumentEdit(receipt); await peer.flush(f.id)
  assert.deepEqual(f.read().document.blocks, before.document.blocks)
  assert.equal(f.read().document.comments![thread.id]!.comments[comment.id]!.blockSuggestion!.decision, undefined)
  const redo = { ...receipt, revision: peer.document(f.id)!.revision }
  await peer.undoDocumentEdit(redo, () => true, true); await peer.flush(f.id)
  assert.deepEqual(f.read().document.blocks, suggestion.blocks)
  assert.equal(f.read().document.comments![thread.id]!.comments[comment.id]!.blockSuggestion!.decision!.accepted, true)
  await peer.undoDocumentEdit({ ...receipt, revision: peer.document(f.id)!.revision }); await peer.flush(f.id)
  await peerStore.rejectSuggestion(thread.id, comment.id); await peer.flush(f.id)
  assert.deepEqual(f.read().document.blocks, before.document.blocks)
  assert.equal(f.read().document.comments![thread.id]!.comments[comment.id]!.blockSuggestion!.decision!.accepted, false)
  await assert.rejects(peerStore.acceptSuggestion(thread.id, comment.id), /already been decided/)
})

test('changed targets, closed owners and read-only panes cannot publish or accept blocks', async t => {
  const f = await fixture(t), store = f.store(), value = f.draft().blockSuggestion!
  value.blocks = []
  f.notes.setReading(true)
  await assert.rejects(store.createBlockSuggestedThread(explanation(), value), /not available/)
  f.notes.setReading(false)
  const thread = await store.createBlockSuggestedThread(explanation(), value)
  f.notes.update({ blocks: f.notes.document(f.id)!.current.document.blocks.map(block => block.id === 'image' ? { ...block, props: { ...block.props, alt: 'Changed outside suggestion' } } : block) })
  await assert.rejects(store.acceptSuggestion(thread.id, thread.comments[0]!.id), /suggested blocks changed/)
  store.dispose(); await assert.rejects(store.rejectSuggestion(thread.id, thread.comments[0]!.id), /not available/)
})

test('structural drafts persist independently, guard stale composers and retain private media in attachment inventory', async t => {
  const f = await fixture(t), draft = f.draft(), epoch = f.notes.document(f.id)!.epoch
  f.notes.keepCommentDraft(draft, epoch)
  const next = f.notes.updateCommentDraftBlocks(draft, [{ id: 'private-image', type: 'image', props: { url } }])
  assert.throws(() => f.notes.updateCommentDraftBlocks(draft, []), /changed/)
  const references = f.notes.editingAttachments().references.filter(row => row.reference.path === path)
  assert.equal(references.length, 1); assert.equal(references[0]!.use.source, 'draft')
  assert.equal(f.notes.document(f.id)!.dirty, false); assert.equal(f.read().document.comments, undefined)
  await f.notes.dispose(); const restored = f.create(); await restored.initialize()
  assert.deepEqual(restored.commentDraft(f.id, 0), next)
  assert.throws(() => validateCommentDraft({ ...next, passage: {} }))
  assert.throws(() => validateCommentDraft({ ...next, threadId: crypto.randomUUID() }))
  assert.throws(() => validateCommentDraft({ ...next, blockSuggestion: { ...next.blockSuggestion, decision: { accepted: true } } }))
})

test('private upload receipts survive Host failure and restart without touching body or borrowing its same-ID image', async t => {
  const f = await fixture(t), draft = f.draft(), before = f.read(), epoch = f.notes.document(f.id)!.epoch
  f.notes.keepCommentDraft(draft, epoch); f.failImport(true)
  await assert.rejects(f.notes.uploadFile(new File(['fixture'], ref.name, { type: 'image/png' }), { id: f.id, epoch, blockId: 'image', commentSlot: 0 }), /Host unavailable/)
  const pending = f.notes.commentDraft(f.id, 0)!
  assert.equal(pendingAttachments(pending.blockSuggestion!.blocks).length, 1)
  assert.equal(f.notes.document(f.id)!.dirty, false); assert.deepEqual(f.read(), before)
  assert.ok(f.notes.editingAttachments().errors.some(error => /imports are still pending/.test(error.message)))
  await assert.rejects(f.store().createBlockSuggestedThread(explanation(), pending.blockSuggestion!), /Finish importing/)
  await f.notes.dispose(); f.failImport(false); const restored = f.create(); await restored.initialize()
  const completed = restored.commentDraft(f.id, 0)!.blockSuggestion!
  assert.equal(pendingAttachments(completed.blocks).length, 0); assert.equal(completed.blocks[0]!.props!.url, url)
  assert.deepEqual(f.read(), before)
  const store = f.store(restored), thread = await store.createBlockSuggestedThread(explanation(), completed); await restored.flush(f.id)
  assert.ok(attachmentReferences(f.read().document).some(reference => reference.path === path))
  await store.acceptSuggestion(thread.id, thread.comments[0]!.id); await restored.flush(f.id)
  assert.equal(f.read().document.blocks.find(block => block.id === 'image')!.props!.url, url)
})

for (const scope of ['primary', 'private'] as const) test(`${scope} native inline upload batches retain separate receipts through failure and restart`, async t => {
  const f = await fixture(t), before = f.read(), epoch = f.notes.document(f.id)!.epoch
  const tokens = [crypto.randomUUID(), crypto.randomUUID()].map(value => 'rove-pending-image:' + value)
  const blocks: DocumentBlock[] = [{ id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[inlineImage({ url: tokens[0], alt: 'First' }), inlineImage({ url: tokens[1], alt: 'Second' })], [{ type: 'text', text: 'Keep neighbor', styles: {} }]] }] } }]
  if (scope === 'private') { const draft = f.draft(); draft.blockSuggestion!.blocks = blocks; f.notes.keepCommentDraft(draft, epoch) }
  else f.notes.update({ blocks })
  f.failImport(true)
  const uploads = await Promise.allSettled(tokens.map(inlineUrl => f.notes.uploadFile(new File(['fixture'], ref.name, { type: 'image/png' }), { id: f.id, epoch, blockId: 'table', inlineUrl, ...(scope === 'private' ? { commentSlot: 0 } : {}) })))
  assert.ok(uploads.every(result => result.status === 'rejected' && /Host unavailable/.test(result.reason.message)))
  const pending = scope === 'private' ? f.notes.commentDraft(f.id, 0)!.blockSuggestion!.blocks : f.notes.document(f.id)!.current.document.blocks
  assert.equal(pendingAttachments(pending).length, 2)
  assert.equal(f.imports(), 2)
  if (scope === 'private') assert.deepEqual(f.read(), before)
  await f.notes.dispose(); f.failImport(false)
  const restored = f.create(); await restored.initialize()
  const completed = scope === 'private' ? restored.commentDraft(f.id, 0)!.blockSuggestion!.blocks : restored.document(f.id)!.current.document.blocks
  assert.deepEqual(pendingAttachments(completed), [])
  assert.deepEqual(completed[0]!.content, JSON.parse(JSON.stringify(blocks[0]!.content).replace(tokens[0]!, url).replace(tokens[1]!, url)))
  assert.equal(f.imports(), 4)
  if (scope === 'private') assert.deepEqual(f.read(), before)
})

test('a removed native inline placeholder cannot be replaced by a late upload with the same table ID', async t => {
  const f = await fixture(t), epoch = f.notes.document(f.id)!.epoch, inlineUrl = 'rove-pending-image:' + crypto.randomUUID()
  const block: DocumentBlock = { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[inlineImage({ url: inlineUrl })]] }] } }
  f.notes.update({ blocks: [block] })
  let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve })
  f.upload(async () => { await gate; return ref })
  const uploading = f.notes.uploadFile(new File(['fixture'], ref.name, { type: 'image/png' }), { id: f.id, epoch, blockId: 'table', inlineUrl })
  const changed = { ...block, content: JSON.parse(JSON.stringify(block.content).replace(inlineUrl, 'rove-file:replacement.png')) }
  f.notes.update({ blocks: [changed] }); release()
  await assert.rejects(uploading, /target changed/)
  assert.deepEqual(f.notes.document(f.id)!.current.document.blocks, [changed]); assert.equal(f.imports(), 0)
})

test('discarding an in-flight private upload cannot publish into a later draft with the same block ID', async t => {
  const f = await fixture(t), epoch = f.notes.document(f.id)!.epoch, before = f.read()
  let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve })
  f.upload(async () => { await gate; return ref })
  f.notes.keepCommentDraft(f.draft(), epoch)
  const uploading = f.notes.uploadFile(new File(['fixture'], ref.name, { type: 'image/png' }), { id: f.id, epoch, commentSlot: 0, blockId: 'image' })
  f.notes.discardCommentDraft(f.id, 0); const next = f.draft(); f.notes.keepCommentDraft(next, epoch)
  release(); await assert.rejects(uploading, /draft changed/)
  assert.deepEqual(f.notes.commentDraft(f.id, 0), next); assert.deepEqual(f.read(), before)
})

test('private detail imports use the original provider without changing the draft, its history target or the document body', async t => {
  const f = await fixture(t), epoch = f.notes.document(f.id)!.epoch, before = f.read(), draft = f.draft()
  f.notes.keepCommentDraft(draft, epoch)
  const imported = await f.notes.uploadFile(new File(['fixture'], ref.name, { type: 'image/png' }), { id: f.id, epoch, commentSlot: 0 })
  assert.equal(imported, url); assert.equal(f.imports(), 1)
  assert.equal(f.notes.commentDraft(f.id, 0), draft)
  assert.deepEqual(pendingAttachments(draft.blockSuggestion!.blocks), [])
  assert.equal(f.notes.document(f.id)!.dirty, false); assert.equal(f.notes.document(f.id)!.uploading, 0)
  assert.deepEqual(f.read(), before)
})

test('private detail imports refuse discarded composers and read-only transitions at both asynchronous boundaries', async t => {
  for (const phase of ['upload', 'import']) for (const transition of ['discard', 'read']) await t.test(phase + ' / ' + transition, async t => {
    const f = await fixture(t), epoch = f.notes.document(f.id)!.epoch, before = f.read()
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve })
    if (phase === 'upload') f.upload(async () => { await gate; return ref }); else f.waitImport(gate)
    f.notes.keepCommentDraft(f.draft(), epoch)
    const pending = f.notes.uploadFile(new File(['fixture'], ref.name, { type: 'image/png' }), { id: f.id, epoch, commentSlot: 0 })
    if (phase === 'import') while (!f.imports()) await new Promise(resolve => setTimeout(resolve, 1))
    let next: DocumentCommentDraft | undefined
    if (transition === 'discard') { f.notes.discardCommentDraft(f.id, 0); next = f.draft(); f.notes.keepCommentDraft(next, epoch) }
    else f.notes.setReading(true)
    release(); await assert.rejects(pending, /draft changed/)
    if (next) assert.equal(f.notes.commentDraft(f.id, 0), next)
    assert.equal(f.notes.document(f.id)!.uploading, 0); assert.deepEqual(f.read(), before)
    if (phase === 'upload') assert.equal(f.imports(), 0)
  })
})

test('invalid recovered structural draft containers block attachment cleanup inspection', () => {
  for (const commentDrafts of [null, [], 'invalid', { broken: {} }]) {
    const result = nativeRecoveryAttachments({ dirty: true, commentDrafts } as never)
    assert.ok(result.errors.length > 0)
  }
})

test('original-format packages carry before and proposed media, opaque payloads and decisions without flattening the suggestion', async t => {
  const f = await fixture(t), draft = f.draft(), suggestion = draft.blockSuggestion!
  suggestion.blocks = [{ id: 'new-image', type: 'image', props: { url } }, ...duplicateBlocks(f.read().document.blocks.filter(block => block.type === 'provider.unavailable'))]
  await f.store().createBlockSuggestedThread(explanation(), suggestion); await f.notes.flush(f.id)
  const note = f.read().document, urls = documentAssetUrls(note)
  assert.ok(urls.includes(url)); assert.equal(urls.length, 2)
  const files = Object.fromEntries(urls.map((_, index) => ['assets/' + index + '.png', new Uint8Array([index, 1, 2])]))
  const archive = encodeDocumentPackage(note, 'markdown', 'Reading copy', urls.map((url, index) => ({ url, path: 'assets/' + index + '.png', mediaType: 'image/png', bytes: 3 })), files)
  const restored = decodeDocumentPackage(readDocumentArchive(archive))!
  assert.deepEqual(restored.document, note); for (const [path, bytes] of Object.entries(files)) assert.deepEqual(restored.files[path], bytes)
  const changed = mapDocumentStrings(restored.document, value => value === url ? url.replace('Notes', 'Imported') : value)
  assert.ok(documentAssetUrls(changed).some(value => value.includes('Imported')))
})

test('failed document writes do not discard private rich input or allow suggestion publication', async t => {
  const f = await fixture(t), original = f.read(), draft = f.draft()
  f.notes.keepCommentDraft(draft, f.notes.document(f.id)!.epoch)
  f.deny(); f.notes.update({ title: 'Unwritten title' }); await f.notes.flush(f.id)
  const next = f.notes.updateCommentDraftBlocks(draft, [paragraph('retained', 'Typing through a file error')])
  assert.ok(f.notes.getSnapshot().allDurable)
  await assert.rejects(f.store().createBlockSuggestedThread(explanation(), next.blockSuggestion!), /not available/)
  assert.deepEqual(f.read(), original); assert.deepEqual(Object.values(f.notes.recoveryDraft().commentDrafts!)[0], next)
})

test('redo cannot overwrite later writing and keeps complete proposed media in the original retained documents', async t => {
  const f = await fixture(t), suggestion = f.draft().blockSuggestion!, store = f.store()
  suggestion.blocks = [{ id: 'new-image', type: 'image', props: { url } }]
  const thread = await store.createBlockSuggestedThread(explanation(), suggestion); await f.notes.flush(f.id)
  const receipt = await store.acceptSuggestion(thread.id, thread.comments[0]!.id); await f.notes.flush(f.id)
  await f.notes.undoDocumentEdit(receipt); await f.notes.flush(f.id)
  const redo = { ...receipt, revision: f.notes.document(f.id)!.revision }
  assert.ok(f.notes.editingAttachments().references.some(row => row.reference.path === path))
  f.notes.update({ title: 'Newer writing' }); await f.notes.flush(f.id)
  await assert.rejects(f.notes.undoDocumentEdit(redo, () => true, true), /document changed/)
  assert.equal(f.read().document.title, 'Newer writing')
})

test('authorized private uploads complete before graceful disposal', async t => {
  for (const blockId of ['image', undefined]) await t.test(blockId ? 'bound receipt' : 'detail form', async t => {
    const f = await fixture(t), epoch = f.notes.document(f.id)!.epoch, before = f.read()
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve })
    f.upload(async () => { await gate; return ref }); f.notes.keepCommentDraft(f.draft(), epoch)
    const pending = f.notes.uploadFile(new File(['fixture'], ref.name, { type: 'image/png' }), { id: f.id, epoch, commentSlot: 0, blockId }, imported => {
      if (blockId) return
      const draft = f.notes.commentDraft(f.id, 0)!
      f.notes.updateCommentDraftBlocks(draft, draft.blockSuggestion!.blocks.map(block => ({ ...block, props: { ...block.props, url: imported } })))
    })
    const stopping = f.notes.dispose(); release(); await pending; await stopping
    assert.deepEqual(f.read(), before)
    const restored = f.create(); await restored.initialize()
    assert.equal(restored.commentDraft(f.id, 0)!.blockSuggestion!.blocks[0]!.props!.url, url)
  })
})
