import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { EditorState, type Transaction } from 'prosemirror-state'
import { history, undo, redo } from 'prosemirror-history'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../../runtime/test/editor-host-fixture.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { stageAttachment } from '../src/shared/document-attachments.js'
import { DocumentBuffer } from '../src/client/document-buffer.js'
import { DocumentSession } from '../src/client/documents.js'
import { LiveBlockSession } from '../src/client/live-block-session.js'
import { NativeDocumentCodec } from '../src/host/native-document.js'
import { documentText, type NoteRecord } from '../src/shared/document.js'
import type { LiveBlockJoined, LiveBlockResponse } from '../src/shared/live-blocks.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { HistoryEntry } from '../src/shared/library.js'
import { nativeCorpus } from '../../../tests/native-document-fixture.js'
import { docToBlocks } from '@blocknote/core'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-live-blocks-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const buffers: DocumentBuffer[] = [], original = nativeCorpus(), path = 'Notes/live.rove.json'
  await mkdir(join(root, 'Notes')); await writeFile(join(root, path), JSON.stringify(original))
  t.after(async () => { for (const buffer of buffers) await buffer.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const connect = async (name: string, role: 'read' | 'write' = 'write') => {
    const call = await editorHostFixture(runtime.ctx, name), record = await call<NoteRecord>('notes.open', { path })
    const joined = await call<LiveBlockJoined>('liveBlocks.join', { path, fileVersion: record.version, role })
    let fail = false, lose = false, wholeSaves = 0
    const request = (async (method, args) => { if (method === 'notes.save') wholeSaves++; return call(method, args) }) as Request
    const buffer = new DocumentBuffer(record, 1, request, () => {}), codec = new NativeDocumentCodec(record.document)
    let state = EditorState.create({ doc: codec.schema.nodeFromJSON(joined.node), plugins: [history()] })
    const session = new LiveBlockSession(joined, {
      state: () => state, document: () => buffer.getSnapshot().current.document,
      exchange: async request => {
        if (fail) throw new Error('Disconnected fixture')
        const response = await call<LiveBlockResponse>('liveBlocks.exchange', { ...request })
        if (lose) { lose = false; throw new Error('Lost acknowledgment fixture') }
        return response
      },
      leave: () => call('liveBlocks.leave', { room: joined.room, clientID: joined.clientID, token: joined.token }),
      apply: (transaction, document, saved) => { state = state.apply(transaction); buffer.acceptLive(document, saved) },
      changed: () => buffer.liveChanged(),
    })
    buffers.push(buffer); buffer.attachLive(session)
    const dispatch = (transaction: Transaction) => {
      session.local([transaction]); state = state.apply(transaction)
      const document = codec.document(state.doc, buffer.getSnapshot().current.document)
      buffer.update({ blocks: document.blocks, ...(document.comments ? { comments: document.comments } : {}) })
    }
    return { buffer, session, call, joined, get state() { return state }, get wholeSaves() { return wholeSaves },
      edit: (value: string, from = 3) => dispatch(state.tr.insertText(value, from)),
      undo: () => undo(state, dispatch), redo: () => redo(state, dispatch),
      flush: () => session.flush(true), fail: (value = true) => { fail = value }, lose: () => { lose = true } }
  }
  return { root, runtime, original, path, connect, read: async () => JSON.parse(await readFile(join(root, path), 'utf8')) as NoteRecord['document'] }
}

test('native original Host modules and buffers converge, autosave rich blocks and preserve independent undo/history', async t => {
  const f = await fixture(t), a = await f.connect('left'), b = await f.connect('right')
  a.edit('LEFT '); b.edit('RIGHT ', 8); await a.flush(); await b.flush(); await a.flush()
  assert.equal(documentText((await f.read()).blocks.slice(0, 1)), 'LEFT HelloRIGHT  world')
  assert.deepEqual((await f.read()).blocks.slice(1), f.original.blocks.slice(1))
  assert.deepEqual(a.buffer.getSnapshot().current.document, b.buffer.getSnapshot().current.document)
  assert.equal(a.buffer.getSnapshot().dirty, false); assert.equal(b.buffer.getSnapshot().dirty, false)
  assert.equal(a.wholeSaves + b.wholeSaves, 0)
  assert.ok(a.undo()); await a.flush(); await b.flush(); assert.equal(documentText((await f.read()).blocks.slice(0, 1)), 'HelloRIGHT  world')
  assert.ok(a.redo()); await a.flush(); await b.flush(); assert.equal(a.state.doc.textContent, b.state.doc.textContent)
  const revisions = await a.call<{ entries: HistoryEntry[]; errors: string[] }>('notes.history', { path: f.path })
  assert.deepEqual(revisions.errors, []); assert.ok(revisions.entries.length >= 3)
  assert.equal(f.runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})

test('native lost acknowledgment retains its immutable metadata receipt and newer local metadata with concurrent peer edits', async t => {
  const f = await fixture(t), a = await f.connect('left'), b = await f.connect('right')
  a.lose(); a.edit('FIRST '); a.buffer.update({ title: 'First name' }); await a.flush()
  assert.match(a.session.error, /Lost acknowledgment/); assert.equal(a.buffer.getSnapshot().dirty, true)
  a.buffer.update({ title: 'Newer name' }); a.edit('SECOND ')
  const before = b.buffer.getSnapshot().current.document
  b.buffer.editMetadata(before, { tags: before.tags, properties: { ...before.properties, peer: true } }); b.edit('PEER ', 8); await b.flush()
  await a.flush(); await b.flush()
  const saved = await f.read()
  assert.equal(saved.title, 'Newer name'); assert.equal(saved.properties.peer, true)
  assert.equal((documentText(saved.blocks).match(/FIRST/g) ?? []).length, 1)
  assert.equal((documentText(saved.blocks).match(/SECOND/g) ?? []).length, 1)
  assert.equal(a.buffer.getSnapshot().dirty, false); assert.equal(b.buffer.getSnapshot().dirty, false)
  assert.deepEqual(a.buffer.getSnapshot().current.document, b.buffer.getSnapshot().current.document)
})

test('native disconnected drafts and conflicting metadata remain private until explicit retry or leave/review', async t => {
  const f = await fixture(t), a = await f.connect('left'), b = await f.connect('right')
  a.fail(); a.edit('private '); await a.flush()
  assert.match(a.session.error, /Disconnected/); assert.match(a.state.doc.textContent, /^private/)
  const first = a.buffer.getSnapshot().current.document, second = b.buffer.getSnapshot().current.document
  a.buffer.editMetadata(first, { tags: first.tags, properties: { ...first.properties, collision: 'local' } })
  b.buffer.editMetadata(second, { tags: second.tags, properties: { ...second.properties, collision: 'peer' } }); await b.flush()
  a.fail(false); await a.flush(); assert.match(a.session.error, /concurrently/)
  assert.equal((await f.read()).properties.collision, 'peer'); assert.doesNotMatch(documentText((await f.read()).blocks), /private/)
  await a.buffer.leaveLive(); assert.equal(a.buffer.getSnapshot().conflict, true); assert.equal(a.buffer.getSnapshot().dirty, true)
  assert.equal(a.buffer.getSnapshot().current.document.properties.collision, 'local'); assert.match(documentText(a.buffer.getSnapshot().current.document.blocks), /^private/)
  assert.equal(a.wholeSaves, 0)
})

test('native read-only buffers reject metadata/body changes and scope credentials cannot cross original modules', async t => {
  const f = await fixture(t), a = await f.connect('left'), b = await f.connect('reader', 'read')
  assert.throws(() => b.buffer.update({ title: 'changed' }), /read-only/)
  const before = b.buffer.getSnapshot().current.document
  assert.throws(() => b.buffer.editMetadata(before, { tags: [], properties: {} }), /read-only/)
  await assert.rejects(b.call('liveBlocks.exchange', { ...a.session.client.request() }), /ended/)
  a.edit('visible '); await a.flush(); await b.flush(); assert.match(b.state.doc.textContent, /^visible/)
  assert.equal(b.buffer.getSnapshot().dirty, false); assert.equal(b.wholeSaves, 0)
  await assert.rejects(a.buffer.relocate('Notes/other.rove.json', 2), /Leave live/)
})

test('native outside-file changes retire the room and keep the original buffer for comparison', async t => {
  const f = await fixture(t), a = await f.connect('left')
  a.fail(); a.edit('local '); await a.flush()
  const outside = { ...f.original, title: 'Outside revision' }; await writeFile(join(f.root, f.path), JSON.stringify(outside))
  a.fail(false); await a.flush(); assert.match(a.session.error, /outside/)
  await a.buffer.leaveLive(); const state = a.buffer.getSnapshot()
  assert.equal(state.conflict, true); assert.equal(state.dirty, true); assert.equal(a.wholeSaves, 0)
  assert.match(documentText(state.current.document.blocks), /^local/); assert.equal((await f.read()).title, outside.title)
})

test('joining a native document refreshes a clean pane before periodic observation catches a peer save', async t => {
  const f = await fixture(t), call = await editorHostFixture(f.runtime.ctx, 'joining'), info = await call<EditorInfo>('info')
  const notes = new DocumentSession(info, call); t.after(() => notes.dispose())
  await notes.open(f.path)
  const peer = await f.connect('peer'); peer.edit('Fresh '); await peer.flush()
  assert.doesNotMatch(documentText(notes.document(f.original.id)!.current.document.blocks), /^Fresh/)
  await notes.joinLiveBlocks(f.original.id, 'write', joined => {
    const codec = new NativeDocumentCodec(joined.record.document)
    let state = EditorState.create({ doc: codec.schema.nodeFromJSON(joined.node) })
    return new LiveBlockSession(joined, {
      state: () => state, document: () => notes.document(f.original.id)!.current.document,
      exchange: request => notes.exchangeLiveBlocks(request), leave: () => notes.leaveLiveBlockRoom(joined),
      apply: (transaction, document, saved) => { state = state.apply(transaction); notes.acceptLiveBlocks(f.original.id, document, saved) },
      changed: () => notes.liveBlocksChanged(f.original.id),
    })
  })
  await notes.retryLiveBlocks(f.original.id)
  assert.match(documentText(notes.document(f.original.id)!.current.document.blocks), /^Fresh/)
  assert.equal(notes.document(f.original.id)!.dirty, false); assert.equal(notes.document(f.original.id)!.liveEditing!.error, '')
})

test('native rejoining refreshes equivalent canonical cells from the acknowledged Host file without another save', async t => {
  const f = await fixture(t), call = await editorHostFixture(f.runtime.ctx, 'rejoining'), info = await call<EditorInfo>('info')
  const notes = new DocumentSession(info, call); t.after(() => notes.dispose())
  await notes.open(f.path)
  const record = notes.document(f.original.id)!.current, codec = new NativeDocumentCodec(record.document)
  const table = docToBlocks(codec.node).find(block => block.id === 'table')!
  const equivalent = { ...record.document, blocks: record.document.blocks.map(block => block.id === 'table' ? { ...block, content: table.content as typeof block.content } : block) }
  assert.notDeepEqual(equivalent.blocks, record.document.blocks)
  assert.equal(new NativeDocumentCodec(equivalent).node.eq(codec.node), true)
  notes.acceptLiveBlocks(f.original.id, equivalent, { ...record, document: equivalent })
  assert.equal(notes.document(f.original.id)!.dirty, false)
  const bytes = await readFile(join(f.root, f.path), 'utf8')
  await notes.joinLiveBlocks(f.original.id, 'read', joined => {
    assert.deepEqual(notes.document(f.original.id)!.current.document, record.document)
    let state = EditorState.create({ doc: codec.node })
    return new LiveBlockSession(joined, {
      state: () => state, document: () => notes.document(f.original.id)!.current.document,
      exchange: request => notes.exchangeLiveBlocks(request), leave: () => notes.leaveLiveBlockRoom(joined),
      apply: (transaction, document, saved) => { state = state.apply(transaction); notes.acceptLiveBlocks(f.original.id, document, saved) },
      changed: () => notes.liveBlocksChanged(f.original.id),
    })
  })
  await notes.retryLiveBlocks(f.original.id)
  assert.equal(notes.document(f.original.id)!.liveEditing!.role, 'read')
  assert.equal(notes.document(f.original.id)!.current.version, record.version)
  assert.equal(await readFile(join(f.root, f.path), 'utf8'), bytes)
})

for (const boundary of ['notes.open', 'liveBlocks.join']) test(`native joining never replaces typing that arrives during ${boundary}`, async t => {
  const f = await fixture(t), call = await editorHostFixture(f.runtime.ctx, 'joining'), info = await call<EditorInfo>('info')
  let joining = false
  const request: Request = async (method, args) => {
    if (joining && method === boundary) notes.update({ title: 'Typed while joining' })
    return call(method, args)
  }
  const notes = new DocumentSession(info, request); t.after(() => notes.dispose())
  await notes.open(f.path); joining = true
  await assert.rejects(notes.joinLiveBlocks(f.original.id, 'write', () => { throw new Error('Must not create a live session.') }), /Save and resolve|draft is retained/)
  assert.equal(notes.document(f.original.id)!.current.document.title, 'Typed while joining')
  assert.equal(notes.document(f.original.id)!.dirty, true); assert.equal(notes.document(f.original.id)!.liveEditing, undefined)
  assert.equal((await f.read()).title, f.original.title)
})

for (const acknowledged of [false, true]) test(`native recovery merges a ${acknowledged ? 'lost-acknowledgment' : 'disconnected'} draft with saved peer properties`, async t => {
  const f = await fixture(t), a = await f.connect('left'), b = await f.connect('right')
  if (acknowledged) a.lose(); else a.fail()
  a.edit('Recovered once '); a.buffer.update({ title: 'Private title' }); await a.flush()
  assert.ok(a.session.error)
  const pending = JSON.parse(JSON.stringify(a.buffer.getSnapshot())) as ReturnType<DocumentBuffer['getSnapshot']>
  a.fail(); await a.buffer.dispose()
  const before = b.buffer.getSnapshot().current.document
  b.buffer.editMetadata(before, { tags: before.tags, properties: { ...before.properties, peer: 'Saved while absent' } }); await b.flush()
  const diskBeforeRecovery = await readFile(join(f.root, f.path), 'utf8')
  const call = await editorHostFixture(f.runtime.ctx, 'restored')
  const restored = new DocumentBuffer(pending.current, 2, call, () => {}, true, pending.base)
  t.after(() => restored.dispose())
  await restored.recover()
  const state = restored.getSnapshot()
  assert.equal(state.conflict, true); assert.equal(state.dirty, true)
  assert.equal(await readFile(join(f.root, f.path), 'utf8'), diskBeforeRecovery)
  await restored.merge({}, { revision: state.revision, version: state.current.version, diskVersion: state.external!.version })
  await restored.flush()
  const saved = await f.read()
  assert.equal(saved.title, 'Private title'); assert.equal(saved.properties.peer, 'Saved while absent')
  assert.equal((documentText(saved.blocks).match(/Recovered once/g) ?? []).length, 1)
  assert.deepEqual(saved.blocks.slice(1), f.original.blocks.slice(1))
  assert.equal(restored.getSnapshot().dirty, false)
  const peerVersion = b.buffer.getSnapshot().current.version
  if (acknowledged) {
    // The Host already saved this lost-acknowledgment draft. Identical recovery
    // must keep its version and leave the peer's original live session usable.
    assert.equal(restored.getSnapshot().current.version, peerVersion)
    assert.equal(await readFile(join(f.root, f.path), 'utf8'), diskBeforeRecovery)
    await b.flush(); assert.equal(b.session.error, '')
  } else {
    assert.notEqual(restored.getSnapshot().current.version, peerVersion)
    await b.flush(); assert.match(b.session.error, /outside/)
  }
})


test('private pending attachment receipts stay dirty and recoverable while peer content is confirmed', async t => {
  const f = await fixture(t), a = await f.connect('left'), b = await f.connect('right'), before = a.buffer.getSnapshot().current.document
  const receipt = { blockId: 'image', ref: { attachmentId: 'sha256:' + 'a'.repeat(64), name: 'image.svg', bytes: 100 } as FileAttachmentRef, mediaType: 'image/svg+xml', previousUrl: String(before.blocks.find(row => row.id === 'image')!.props!.url) }
  a.buffer.update({ blocks: stageAttachment(before.blocks, receipt) })
  await a.flush(); b.edit('peer '); await b.flush(); await a.flush()
  const snapshot = a.buffer.getSnapshot()
  assert.equal(snapshot.dirty, true)
  assert.deepEqual(snapshot.current.document.blocks.find(row => row.id === 'image')!.props!.rovePendingAttachment, receipt)
  assert.equal(snapshot.base!.document.blocks.find(row => row.id === 'image')!.props!.rovePendingAttachment, undefined)
  assert.equal((await f.read()).blocks.find(row => row.id === 'image')!.props!.rovePendingAttachment, undefined)
  assert.match(documentText(snapshot.current.document.blocks), /^peer/)
})

test('joined buffers refuse whole-document replacements and retirement until the participant leaves', async t => {
  const f = await fixture(t), a = await f.connect('left'), before = a.buffer.getSnapshot()
  const changed = { ...before.current.document, title: 'Replacement' }
  assert.throws(() => a.buffer.applySource(changed, before.revision), /Leave live/)
  assert.throws(() => a.buffer.applyProposal(changed, before.revision, crypto.randomUUID()), /Leave live/)
  assert.throws(() => a.buffer.undoSource(), /Leave live/)
  assert.throws(() => a.buffer.undoHistory(before.revision), /Leave live/)
  assert.throws(() => a.buffer.retire(), /Leave live/)
  assert.equal(a.buffer.getSnapshot(), before)
  await a.buffer.leaveLive(); a.buffer.applySource(changed, before.revision); await a.buffer.flush()
  assert.equal((await f.read()).title, 'Replacement'); assert.equal(a.wholeSaves, 1)
})

test('opening a saved snapshot while joined retains the native editor epoch and receives peer changes as steps', async t => {
  const f = await fixture(t), a = await f.connect('left'), b = await f.connect('right'), before = a.buffer.getSnapshot()
  b.edit('peer '); await b.flush()
  const latest = await a.call<NoteRecord>('notes.open', { path: f.path })
  await a.buffer.refresh(latest, 50)
  assert.equal(a.buffer.getSnapshot().epoch, before.epoch)
  assert.deepEqual(a.buffer.getSnapshot().current.document, before.current.document)
  a.edit('local '); await a.flush(); await b.flush()
  assert.equal(a.buffer.getSnapshot().epoch, before.epoch)
  assert.match(documentText((await f.read()).blocks), /peer/); assert.match(documentText((await f.read()).blocks), /local/)
  assert.equal(a.buffer.getSnapshot().dirty, false); assert.equal(a.wholeSaves, 0)
})

test('clean native polling keeps the original buffer snapshot stable for contextual controls and selection', async t => {
  const f = await fixture(t), a = await f.connect('left'), before = a.buffer.getSnapshot(), selection = a.state.selection
  await a.flush(); await a.flush()
  assert.equal(a.buffer.getSnapshot(), before)
  assert.equal(a.state.selection, selection)
  a.buffer.update({ title: 'An actual change' }); await a.flush()
  assert.notEqual(a.buffer.getSnapshot(), before)
  assert.equal((await f.read()).title, 'An actual change')
  const saved = a.buffer.getSnapshot(); await a.flush(); assert.equal(a.buffer.getSnapshot(), saved)
})
