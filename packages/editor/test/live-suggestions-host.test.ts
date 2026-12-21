import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { EditorState, TextSelection, type Transaction } from 'prosemirror-state'
import { history, undo } from 'prosemirror-history'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../../runtime/test/editor-host-fixture.js'
import { DocumentSession } from '../src/client/documents.js'
import { DocumentCommentStore } from '../src/client/document-comment-store.js'
import { LiveBlockSession } from '../src/client/live-block-session.js'
import { NativeDocumentCodec } from '../src/host/native-document.js'
import { captureBlockSuggestion } from '../src/shared/document-block-suggestions.js'
import { captureCommentPassage } from '../src/shared/document-comment-anchors.js'
import { sameDocumentContent } from '../src/shared/document-source.js'
import type { LiveBlockRequest, LiveBlockResponse } from '../src/shared/live-blocks.js'
import { documentText, type NoteDocument } from '../src/shared/document.js'
import type { EditorInfo } from '../src/client/controller.js'
import { stageAttachment } from '../src/shared/document-attachments.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { nativeCorpus, paragraph } from '../../../tests/native-document-fixture.js'

const body = () => [paragraph(crypto.randomUUID(), '')]
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done }); return { promise, resolve } }
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-live-suggestions-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const path = 'Notes/shared.rove.json', original = nativeCorpus(), clients: { notes: DocumentSession; store: DocumentCommentStore }[] = []
  original.blocks.push(paragraph('last', 'Independent writing'))
  await mkdir(join(root, 'Notes')); await writeFile(join(root, path), JSON.stringify(original))
  const saved = async () => JSON.parse(await readFile(join(root, path), 'utf8')) as NoteDocument
  t.after(async () => { for (const client of clients) { client.store.dispose(); await client.notes.dispose() }; await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const connect = async (name: string, role: 'read' | 'write' = 'write') => {
    const call = await editorHostFixture(runtime.ctx, name)
    const info: EditorInfo = { name, workspaceId: crypto.randomUUID(), root, maxBytes: 1e6,
      settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
    const notes = new DocumentSession(info, call); await notes.open(path)
    const id = original.id, epoch = notes.document(id)!.epoch, codec = new NativeDocumentCodec(notes.document(id)!.current.document)
    let state = EditorState.create({ doc: codec.node, plugins: [history()] }), live!: LiveBlockSession
    let intercept: ((request: LiveBlockRequest, send: () => Promise<LiveBlockResponse>) => Promise<LiveBlockResponse>) | undefined
    const requests: LiveBlockRequest[] = []
    await notes.joinLiveBlocks(id, role, joined => live = new LiveBlockSession(joined, {
      state: () => state, document: () => notes.document(id)!.current.document,
      exchange: async request => { requests.push(structuredClone(request)); const send = () => notes.exchangeLiveBlocks(request); return intercept ? intercept(request, send) : send() },
      leave: () => notes.leaveLiveBlockRoom(joined), changed: () => notes.liveBlocksChanged(id),
      apply: (transaction, document, record) => { state = state.apply(transaction); notes.acceptLiveBlocks(id, document, record) },
    }))
    const dispatch = (transaction: Transaction) => {
      live.local([transaction]); state = state.apply(transaction)
      if (transaction.docChanged) {
        const document = codec.document(state.doc, notes.document(id)!.current.document)
        notes.update({ blocks: document.blocks, ...(document.comments ? { comments: document.comments } : {}) }, { id, epoch })
      }
    }
    const store = new DocumentCommentStore(notes, id, epoch, 0, () => ({ get prosemirrorState() { return state }, prosemirrorView: { dispatch } }) as never, notes.commentAuthor)
    clients.push({ notes, store })
    return { notes, store, live, id, call, requests, get state() { return state }, flush: () => live.flush(true),
      intercept: (fn?: typeof intercept) => { intercept = fn },
      edit: (text: string) => { let at = 0; state.doc.descendants((node, position) => { if (node.attrs.id === 'last') at = position + 2 }); dispatch(state.tr.insertText(text, at)) },
      select: (from: number, to: number) => dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to))),
      undoTyping: () => undo(state, dispatch) }
  }
  const suggest = async (client: Awaited<ReturnType<typeof connect>>) => {
    const suggestion = captureBlockSuggestion(client.notes.document(original.id)!.current.document, ['paragraph', 'callout'])
    suggestion.blocks[0] = paragraph('paragraph', 'Proposed introduction')
    suggestion.blocks[1]!.children!.push({ id: 'suggested-image', type: 'image', props: { url: 'rove-file:Notes%2Fimage.png#image%2Fpng', alt: 'Suggested media' } })
    const thread = await client.store.createBlockSuggestedThread(body(), suggestion); await client.flush()
    return { thread: thread.id, comment: thread.comments[0]!.id, suggestion }
  }
  return { root, original, connect, saved, suggest, runtime }
}

test('live structural acceptance uses original Host transactions and guarded whole-document undo/redo', async t => {
  const f = await fixture(t), a = await f.connect('writer'), target = await f.suggest(a), b = await f.connect('reviewer')
  const before = await f.saved(), receipt = await b.store.acceptSuggestion(target.thread, target.comment)
  await a.flush(); const after = await f.saved()
  assert.deepEqual(after.blocks.slice(0, 2), target.suggestion.blocks)
  assert.deepEqual(after.blocks.slice(2), before.blocks.slice(2))
  assert.equal(after.comments![target.thread]!.comments[target.comment]!.blockSuggestion!.decision!.accepted, true)
  assert.equal(a.state.doc.textContent, b.state.doc.textContent)
  assert.ok(sameDocumentContent(a.notes.document(a.id)!.current.document, after))
  assert.ok(sameDocumentContent(b.notes.document(b.id)!.current.document, after))
  assert.equal(b.notes.document(b.id)!.proposalUndo?.revision, b.notes.document(b.id)!.revision)
  await b.notes.undoDocumentEdit(receipt); await a.flush()
  assert.ok(sameDocumentContent(await f.saved(), before))
  await b.notes.undoDocumentEdit({ ...receipt, revision: b.notes.document(b.id)!.revision }, () => true, true); await a.flush()
  assert.ok(sameDocumentContent(await f.saved(), after))
  assert.ok(a.notes.document(a.id)!.liveEditing); assert.ok(b.notes.document(b.id)!.liveEditing)
  b.edit('Later '); await b.flush(); await a.flush()
  await assert.rejects(b.notes.undoDocumentEdit({ ...receipt, revision: b.notes.document(b.id)!.revision }), /changed after accepting/)
  assert.match(documentText((await f.saved()).blocks), /Later Independent writing/)
  assert.equal(f.runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})

test('live text acceptance saves its decision with the replacement and leaves existing pane typing undo independent', async t => {
  const f = await fixture(t), a = await f.connect('text'), b = await f.connect('peer')
  a.select(3, 8)
  const passage = captureCommentPassage(a.state.doc, 3, 8)
  const thread = await a.store.createSuggestedThread(body(), { passage, replacements: ['Welcome'] }); await a.flush(); await b.flush()
  b.edit('Peer '); await b.flush(); await a.flush()
  const receipt = await a.store.acceptSuggestion(thread.id, thread.comments[0]!.id); await b.flush()
  assert.match(documentText((await f.saved()).blocks), /^Welcome world/)
  assert.equal((await f.saved()).comments![thread.id]!.comments[thread.comments[0]!.id]!.suggestion!.decision!.accepted, true)
  assert.equal(b.undoTyping(), true); await b.flush(); await a.flush()
  assert.match(documentText((await f.saved()).blocks), /^Welcome world/)
  assert.doesNotMatch(documentText((await f.saved()).blocks), /Peer Independent/)
  await assert.rejects(a.notes.undoDocumentEdit(receipt), /document changed/)
})

test('a peer winning the authority version race refuses the suggestion without stopping ordinary live editing', async t => {
  const f = await fixture(t), a = await f.connect('writer'), target = await f.suggest(a), b = await f.connect('peer')
  const entered = deferred(), release = deferred()
  a.intercept(async (request, send) => { if (request.proposal) { entered.resolve(); await release.promise }; return send() })
  const accepting = a.store.acceptSuggestion(target.thread, target.comment)
  const rejected = assert.rejects(accepting, /document changed/)
  await entered.promise; b.edit('Peer won '); await b.flush(); release.resolve(); await rejected
  await a.flush(); assert.equal(a.live.error, ''); assert.equal(a.live.pending, 0)
  const saved = await f.saved(); assert.match(documentText(saved.blocks), /Peer won Independent/)
  assert.deepEqual(saved.blocks.slice(0, 2), f.original.blocks.slice(0, 2))
  assert.equal(saved.comments![target.thread]!.comments[target.comment]!.blockSuggestion!.decision, undefined)
  a.intercept(); a.edit('Still editing '); await a.flush(); await b.flush()
  assert.match(documentText((await f.saved()).blocks), /Still editing/)
})

test('input written while an accepted reply is delayed is rebased and never included in proposal undo', async t => {
  const f = await fixture(t), a = await f.connect('writer'), target = await f.suggest(a), b = await f.connect('peer')
  const saved = deferred(), release = deferred()
  a.intercept(async (request, send) => { const result = await send(); if (request.proposal) { saved.resolve(); await release.promise }; return result })
  const accepting = a.store.acceptSuggestion(target.thread, target.comment)
  await saved.promise; a.edit('While saving '); release.resolve(); await accepting; await b.flush()
  const document = await f.saved()
  assert.equal(document.blocks[0]!.content && documentText([document.blocks[0]!]), 'Proposed introduction')
  assert.match(documentText(document.blocks), /While saving Independent/)
  assert.equal(a.notes.document(a.id)!.proposalUndo, undefined)
  assert.equal(a.undoTyping(), true); await a.flush(); await b.flush()
  assert.doesNotMatch(documentText((await f.saved()).blocks), /While saving/)
  assert.equal((await f.saved()).comments![target.thread]!.comments[target.comment]!.blockSuggestion!.decision!.accepted, true)
})

test('lost proposal acknowledgment reuses the immutable request without duplicate publication', async t => {
  const f = await fixture(t), a = await f.connect('writer'), target = await f.suggest(a)
  let lost = false
  a.intercept(async (request, send) => { const result = await send(); if (request.proposal && !lost) { lost = true; throw new Error('Lost proposal acknowledgment') }; return result })
  await assert.rejects(a.store.acceptSuggestion(target.thread, target.comment), /Lost proposal acknowledgment/)
  const accepted = await readFile(join(f.root, 'Notes/shared.rove.json'), 'utf8')
  assert.equal(a.live.pending, 1); await a.flush()
  assert.equal(a.live.pending, 0); assert.equal(a.live.error, '')
  assert.equal(await readFile(join(f.root, 'Notes/shared.rove.json'), 'utf8'), accepted)
  const proposals = a.requests.filter(request => request.proposal)
  assert.equal(proposals.length, 2); assert.deepEqual(proposals[0]!.proposal, proposals[1]!.proposal)
  assert.deepEqual(a.notes.document(a.id)!.current.document.blocks.slice(0, 2), target.suggestion.blocks)
})

test('canonical proposal sources preserve a peer private attachment receipt and new out-of-schema block fields', async t => {
  const f = await fixture(t), a = await f.connect('writer'), b = await f.connect('peer')
  const suggestion = captureBlockSuggestion(a.notes.document(a.id)!.current.document, ['callout'])
  suggestion.blocks[0]!.content = [{ type: 'text', text: 'Reviewed callout', styles: {} }]
  Object.assign(suggestion.blocks[0]!, { privateMetadata: { originalFields: ['kept', null] } })
  const thread = await a.store.createBlockSuggestedThread(body(), suggestion); await a.flush(); await b.flush()
  const current = b.notes.document(b.id)!.current.document
  const receipt = { blockId: 'image', ref: { attachmentId: 'sha256:' + 'a'.repeat(64), name: 'private.png', bytes: 123 } as FileAttachmentRef,
    mediaType: 'image/png', previousUrl: String(current.blocks.find(block => block.id === 'image')!.props!.url) }
  b.notes.update({ blocks: stageAttachment(current.blocks, receipt) }); await b.flush()
  await a.store.acceptSuggestion(thread.id, thread.comments[0]!.id); await b.flush()
  const snapshot = b.notes.document(b.id)!, saved = await f.saved()
  assert.deepEqual(snapshot.current.document.blocks.find(block => block.id === 'callout'), suggestion.blocks[0])
  assert.deepEqual(saved.blocks.find(block => block.id === 'callout'), suggestion.blocks[0])
  assert.deepEqual(snapshot.current.document.blocks.find(block => block.id === 'image')!.props!.rovePendingAttachment, receipt)
  assert.equal(snapshot.base!.document.blocks.find(block => block.id === 'image')!.props!.rovePendingAttachment, undefined)
  assert.equal(saved.blocks.find(block => block.id === 'image')!.props!.rovePendingAttachment, undefined)
  assert.equal(snapshot.dirty, true)
})

test('the original Host rejects read-only and changed-payload proposal replay before writing', async t => {
  const f = await fixture(t), a = await f.connect('writer'), target = await f.suggest(a), reader = await f.connect('reader', 'read')
  await assert.rejects(reader.store.acceptSuggestion(target.thread, target.comment), /not available/)
  const current = a.notes.document(a.id)!.current.document, id = crypto.randomUUID()
  const request = { ...reader.live.client.request(), proposal: { id, before: current, after: { ...current, title: 'Denied' } } }
  await assert.rejects(reader.notes.exchangeLiveBlocks(request), /read-only/)
  const before = await f.saved()
  await a.store.acceptSuggestion(target.thread, target.comment)
  const command = a.requests.find(request => request.proposal)!, accepted = await f.saved()
  await assert.rejects(a.notes.exchangeLiveBlocks({ ...command, proposal: { ...command.proposal!, after: before } }), /Invalid/)
  assert.deepEqual(await f.saved(), accepted)
})
