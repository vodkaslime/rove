import test from 'node:test'
import assert from 'node:assert/strict'
import { DocumentSession } from '../src/client/documents.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { NoteRecord } from '../src/shared/document.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { documentSource } from '../src/shared/document-source.js'

const info: EditorInfo = { name: 'panes', workspaceId: 'test', root: '/workspace', maxBytes: 1e6,
  settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
function fixture() {
  const storage = new Map<string, string>(), files = new Map<string, NoteRecord>(), writes: string[] = [], persistenceWrites: string[] = []
  let version = 0, failStorage = false
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { if (failStorage) throw new Error('No storage'); persistenceWrites.push(key); storage.set(key, value) } } })
  const failures = new Set<string>(), gates = new Map<string, Promise<void>>()
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.list') return { notes: [...files.values()].map(record => ({ id: record.document.id, path: record.path, title: record.document.title, updatedAt: record.document.updatedAt, tags: [], excerpt: '' })), errors: [] }
    if (method === 'notes.create') {
      const id = crypto.randomUUID(), path = 'Notes/' + id + '.rove.json'
      const record: NoteRecord = { path, version: String(++version), document: { format: 'rove-document', schemaVersion: 1, id, title: args!.title as string, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), blocks: [], tags: [], properties: {} } }
      files.set(path, record); return structuredClone(record)
    }
    const path = args!.path as string
    if (method === 'notes.open') return structuredClone(files.get(path))
    if (method === 'notes.save') {
      writes.push(path); await gates.get(path)
      if (failures.has(path)) throw new Error('Storage unavailable')
      const before = files.get(path)!
      if (before.version !== args!.version) throw new Error('The file changed outside this editor.')
      const next = { ...before, version: String(++version), document: structuredClone(args!.document) as NoteRecord['document'] }
      files.set(path, next); return structuredClone(next)
    }
    throw new Error(method)
  }) as Request
  return { request, files, storage, writes, persistenceWrites, failures, gates, failStorage: (failed = true) => { failStorage = failed }, cleanup: () => Reflect.deleteProperty(globalThis, 'localStorage') }
}

test('unchanged recovery avoids writes but repairs removal, corruption and failed writes without losing drafts', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let restored: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restored?.dispose(); f.cleanup() })
  await notes.create('Recovery'); const original = notes.getSnapshot().current!, id = original.document.id
  f.failures.add(original.path)
  const blocks = [{ id: 'opaque', type: 'future-block', payload: { text: 'Retain exact data', values: [null, true, 42] }, children: [] }]
  notes.update({ title: 'First edit', blocks })
  const key = 'rove.documents.pending.v2.test:panes', read = () => JSON.parse(f.storage.get(key)!)
  const count = () => f.persistenceWrites.filter(value => value === key).length
  assert.equal(read().current, undefined)
  assert.equal(read().documents[0].document.title, 'First edit')
  assert.deepEqual(read().documents[0].document.blocks, blocks)
  assert.deepEqual(read().bases[id], original)
  const written = count()
  notes.togglePinned(id); notes.split(); notes.activatePane(0)
  await notes.flushAll() // Failed-file save/status updates retain the same recovery.
  assert.equal(count(), written)
  assert.equal(notes.getSnapshot().allDurable, true)
  notes.update({ title: 'Latest edit' })
  assert.equal(count(), written + 1)
  assert.equal(read().documents[0].document.title, 'Latest edit')
  f.storage.delete(key); notes.togglePinned(id)
  assert.equal(read().documents[0].document.title, 'Latest edit')
  assert.equal(notes.getSnapshot().allDurable, true)
  f.storage.set(key, '{broken'); f.failStorage(); notes.togglePinned(id)
  assert.equal(notes.getSnapshot().allDurable, false)
  assert.equal(notes.document(id)?.durable, false)
  f.failStorage(false); notes.togglePinned(id)
  assert.equal(notes.getSnapshot().allDurable, true)
  assert.deepEqual(read().documents[0].document.blocks, blocks)
  const getItem = localStorage.getItem
  localStorage.getItem = () => { throw new Error('Storage cannot be read') }
  notes.togglePinned(id)
  assert.equal(notes.getSnapshot().allDurable, false)
  localStorage.getItem = getItem; notes.togglePinned(id)
  assert.equal(notes.getSnapshot().allDurable, true)
  await notes.dispose()
  restored = new DocumentSession(info, f.request); await restored.initialize()
  assert.equal(restored.document(id)?.current.document.title, 'Latest edit')
  assert.deepEqual(restored.document(id)?.current.document.blocks, blocks)
  assert.deepEqual(restored.document(id)?.base, original)
})

test('unserializable in-memory recovery remains retained and visibly undurable', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let restored: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restored?.dispose(); f.cleanup() })
  await notes.create('Invalid extension data'); f.failures.add(notes.getSnapshot().current!.path)
  // Simulate malformed data received from an untyped in-memory extension.
  const blocks = [{ id: 'opaque', type: 'future-block', props: { invalid: 1n } }] as unknown as NoteRecord['document']['blocks']
  assert.doesNotThrow(() => notes.update({ blocks }))
  assert.equal(notes.getSnapshot().allDurable, false)
  assert.deepEqual(notes.recoveryDraft().documents?.[0]?.document.blocks, blocks)
  await notes.dispose()
  assert.doesNotThrow(() => { restored = new DocumentSession(info, f.request, undefined, notes.recoveryDraft()) })
  assert.equal(restored!.getSnapshot().anyDirty, true)
  assert.equal(restored!.getSnapshot().allDurable, false)
  assert.deepEqual(restored!.recoveryDraft().documents?.[0]?.document.blocks, blocks)
})

test('recovery readback matches original Store JSON across saved bases, newer typing and unfinished source', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let release: (() => void) | undefined
  t.after(async () => { release?.(); await notes.dispose(); f.cleanup() })
  await notes.create('First'); const a = notes.getSnapshot().current!
  await notes.create('Second'); const b = notes.getSnapshot().current!
  const target = (record: NoteRecord) => ({ id: record.document.id, epoch: notes.document(record.document.id)!.epoch })
  const verify = () => {
    const expected = { ...notes.recoveryDraft() }; delete expected.current
    assert.equal(f.storage.get('rove.documents.pending.v2.test:panes'), JSON.stringify(expected))
    assert.equal(notes.getSnapshot().allDurable, true)
  }
  notes.update({ title: 'Captured "quote"\n中文\t\\', blocks: [{ id: 'rich', type: 'future-block', props: { nested: [null, false, { retained: 'value' }] } }] }, target(a))
  notes.update({ title: 'Second draft' }, target(b))
  const source = { record: notes.document(b.document.id)!.current, text: '{\n"unfinished": "中文\\n' }
  notes.keepSourceDraft(b.document.id, source); verify()
  f.gates.set(a.path, new Promise<void>(resolve => { release = resolve }))
  const saving = notes.flush(a.document.id)
  notes.update({ title: 'Newer typing' }, target(a)); verify()
  release!(); await saving
  assert.equal(notes.document(a.document.id)!.base!.document.title, 'Captured "quote"\n中文\t\\')
  assert.equal(notes.document(a.document.id)!.current.document.title, 'Newer typing')
  verify()
  notes.keepSourceDraft(b.document.id, { ...source, text: source.text + '\\t\\"' }); verify()
  notes.discardSourceDraft(b.document.id); verify()
})

test('clipboard preparation belongs to its original document and newer feedback wins', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  t.after(async () => { await notes.dispose(); f.cleanup() })
  await notes.create('Clipboard original')
  const current = notes.getSnapshot(), id = current.current!.document.id, target = { id, epoch: current.epoch }
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const first = notes.prepareClipboard(target, 'first', async () => { await gate; return 'copied' })
  await Promise.resolve()
  assert.deepEqual(notes.document(id)?.clipboard, { token: 'first', status: 'preparing' })
  await notes.prepareClipboard(target, 'second', async () => { throw new Error('Image unavailable') })
  assert.deepEqual(notes.document(id)?.clipboard, { token: 'second', status: 'failed' })
  await notes.create('Another note')
  release(); await first
  assert.deepEqual(notes.document(id)?.clipboard, { token: 'second', status: 'failed' })
  assert.equal(notes.document(notes.getSnapshot().current!.document.id)?.clipboard, undefined)
  notes.clearClipboard(id); assert.equal(notes.document(id)?.clipboard, undefined)
  assert.deepEqual(f.files.get(current.current!.path)?.document.blocks, [])
})

test('the original document lifetime drains clipboard work and rejects new work after stopping', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  t.after(() => f.cleanup())
  await notes.create('Clipboard lifetime')
  const current = notes.getSnapshot(), target = { id: current.current!.document.id, epoch: current.epoch }
  let release!: () => void, disposed = false, invoked = false
  const gate = new Promise<void>(resolve => { release = resolve })
  const work = notes.prepareClipboard(target, 'pending', async () => { await gate; return 'cancelled' })
  await Promise.resolve()
  const stop = notes.dispose().then(() => { disposed = true })
  await Promise.resolve(); await Promise.resolve()
  assert.equal(disposed, false); assert.equal(notes.canEditModuleBlock(target.id, target.epoch, 0), false)
  await notes.prepareClipboard(target, 'too-late', async () => { invoked = true; return 'copied' })
  assert.equal(invoked, false)
  release(); await work; await stop
  assert.equal(disposed, true)
  assert.deepEqual(f.files.get(current.current!.path)?.document.blocks, [])
})

test('private clipboard feedback keeps its originating editor and cannot overwrite a newer primary or private copy', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  t.after(async () => { await notes.dispose(); f.cleanup() })
  await notes.create('Private clipboard')
  const state = notes.getSnapshot(), id = state.current!.document.id, target = { id, epoch: state.epoch }
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const old = notes.prepareClipboard({ ...target, clipboardOwner: 'old-private-view' }, 'old', async () => { await gate; return 'copied' })
  await Promise.resolve()
  assert.deepEqual(notes.document(id)?.clipboard, { token: 'old', owner: 'old-private-view', status: 'preparing' })
  await notes.prepareClipboard({ ...target, clipboardOwner: 'new-private-view' }, 'new', async () => 'changed')
  release(); await old
  assert.deepEqual(notes.document(id)?.clipboard, { token: 'new', owner: 'new-private-view', status: 'changed' })
  await notes.prepareClipboard(target, 'primary', async () => 'copied')
  assert.deepEqual(notes.document(id)?.clipboard, { token: 'primary', status: 'copied' })
  assert.deepEqual(f.files.get(state.current!.path)?.document.blocks, [])
  assert.equal(f.writes.length, 0)
})

test('source edits use the canonical save queue, retain metadata and opaque data, and support complete undo', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  t.after(async () => { await notes.dispose(); f.cleanup() })
  await notes.create('Source note'); const record = notes.getSnapshot().current!, id = record.document.id, draft = notes.sourceDraft(id)
  const document = { ...record.document, title: 'Source title', tags: ['source'], properties: { nested: { retained: true } }, blocks: [{ id: 'custom', type: 'future-block', props: { measurement: [1, 2, 3] } }] }
  const edited = { ...draft, text: documentSource(document) }
  notes.keepSourceDraft(id, edited)
  assert.equal(notes.getSnapshot().anyDirty, true); assert.equal(notes.getSnapshot().allDurable, true)
  assert.equal(notes.getSnapshot().current?.document.title, 'Source note')
  await notes.flushAll(); assert.equal(f.writes.length, 0, 'a source draft alone must not write the document')
  await assert.rejects(notes.closeDocument(id), /source draft/); await assert.rejects(notes.relocate(undefined, id), /source draft/)
  notes.applySource(id, edited); await notes.flushAll()
  assert.deepEqual(f.files.get(record.path)?.document, document)
  assert.equal(notes.getSnapshot().sourceDrafts[id], undefined)
  notes.undoSource(id); await notes.flushAll(); assert.deepEqual(f.files.get(record.path)?.document, record.document)
  const current = notes.sourceDraft(id)
  notes.keepSourceDraft(id, { ...current, text: current.text + '\n' }); const writes = f.writes.length
  notes.applySource(id, { ...current, text: current.text + '\n' }); await notes.flushAll()
  assert.equal(f.writes.length, writes, 'formatting an unchanged source must not rewrite the canonical document')
})

test('incomplete source survives restart without saving and refuses a stale or invalid replacement', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request); let restarted: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restarted?.dispose(); f.cleanup() })
  await notes.create('Recover source'); const record = notes.getSnapshot().current!, id = record.document.id
  const draft = { ...notes.sourceDraft(id), text: '{ unfinished source' }
  notes.keepSourceDraft(id, draft)
  assert.throws(() => notes.applySource(id, draft), /valid JSON/)
  await notes.dispose(); assert.equal(f.writes.length, 0)
  const outside = { ...record, version: 'outside', document: { ...record.document, title: 'Outside update' } }; f.files.set(record.path, outside)
  restarted = new DocumentSession(info, f.request); await restarted.initialize()
  assert.equal(restarted.sourceDraft(id).text, draft.text)
  assert.equal(restarted.getSnapshot().current?.document.title, 'Outside update')
  const edited = { ...draft, text: documentSource({ ...record.document, title: 'Old source' }) }
  assert.throws(() => restarted!.applySource(id, edited), /document changed/)
  assert.equal(f.writes.length, 0); assert.deepEqual(f.files.get(record.path), outside)
  restarted.discardSourceDraft(id)
  const fresh = restarted.sourceDraft(id), invalid = { ...fresh, text: documentSource({ ...fresh.record.document, title: 'Rejected schema' }) }
  restarted.keepSourceDraft(id, invalid); const unsubscribe = restarted.onIncoming(() => { throw new Error('Schema validation failed') })
  assert.throws(() => restarted!.applySource(id, invalid), /invalid block data/)
  assert.equal(restarted.sourceDraft(id).text, invalid.text); assert.equal(f.writes.length, 0)
  unsubscribe(); restarted.applySource(id, invalid); await restarted.flushAll()
  assert.equal(f.files.get(record.path)?.document.title, 'Rejected schema')
})

test('source drafts remain owned before mounting a view and survive unavailable recovery storage through the original module owner', async t => {
  const f = fixture(), service = new EditorService()
  t.after(async () => { await service.dispose(); f.cleanup() })
  const first = service.create(info, f.request); await first.documents.create('Retained source')
  const record = first.documents.getSnapshot().current!, id = record.document.id
  f.failStorage(); first.documents.keepSourceDraft(id, { ...first.documents.sourceDraft(id), text: '{ locally retained' })
  assert.equal(first.documents.getSnapshot().allDurable, false); assert.equal(service.hasUnstoredDrafts(), true)
  await first.documents.dispose(); first.dispose()
  const restarted = service.create(info, f.request)
  assert.equal(restarted.documents.sourceDraft(id).text, '{ locally retained')
  await restarted.documents.dispose(); restarted.dispose()
  assert.equal(f.writes.length, 0)
})

test('malformed optional source recovery remains visible and retained without erasing valid source drafts', async t => {
  const f = fixture(), original = new DocumentSession(info, f.request)
  t.after(() => f.cleanup())
  await original.create('Valid source draft'); const record = original.getSnapshot().current!, id = record.document.id
  await original.dispose()
  const key = 'rove.documents.pending.v2.test:panes', valid = { record, text: '{ unfinished but retained' }
  f.storage.set(key, JSON.stringify({ dirty: true, sources: { [id]: valid, invalid: { text: 'malformed retained data' } } }))
  const restored = new DocumentSession(info, f.request)
  assert.deepEqual(restored.sourceDraft(id), valid)
  assert.ok(restored.getSnapshot().listErrors.some(message => message.includes('recovered document source')))
  await restored.dispose()
  assert.deepEqual(JSON.parse(f.storage.get(key)!).sources.invalid, { text: 'malformed retained data' })
  f.storage.set(key, JSON.stringify({ dirty: true, sources: 42 }))
  const malformed = new DocumentSession(info, f.request); await malformed.dispose()
  assert.equal(JSON.parse(f.storage.get(key)!).sources['invalid-recovery'], 42)
  assert.equal(f.writes.length, 0)
})

test('a pending write in one document neither blocks another save nor overwrites its newer typing', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let release: (() => void) | undefined
  t.after(async () => { release?.(); await notes.dispose(); f.cleanup() })
  await notes.create('Alpha'); const a = notes.getSnapshot().current!, aEpoch = notes.document(a.document.id)!.epoch
  notes.split(); await notes.create('Beta'); const b = notes.getSnapshot().current!, bEpoch = notes.document(b.document.id)!.epoch
  assert.deepEqual(notes.getSnapshot().panes, [a.document.id, b.document.id])
  f.gates.set(a.path, new Promise(resolve => { release = resolve }))
  notes.update({ title: 'Alpha first write' }, { id: a.document.id, epoch: aEpoch })
  const saving = notes.flush(a.document.id)
  notes.update({ title: 'Beta independent write' }, { id: b.document.id, epoch: bEpoch })
  await notes.flush(b.document.id)
  assert.equal(f.files.get(b.path)?.document.title, 'Beta independent write')
  assert.equal(f.files.get(a.path)?.document.title, 'Alpha')
  notes.update({ title: 'Alpha typed during save' }, { id: a.document.id, epoch: aEpoch })
  notes.rememberPosition(a.document.id, { anchor: 2, head: 2, scrollTop: 120 })
  notes.closePane(0)
  assert.deepEqual(notes.getSnapshot().panes, [b.document.id])
  release!(); await saving; await notes.flushAll()
  assert.equal(f.files.get(a.path)?.document.title, 'Alpha typed during save')
  assert.equal(notes.position(a.document.id)?.version, f.files.get(a.path)?.version)
  assert.equal(notes.position(a.document.id)?.scrollTop, 120)
  assert.equal(notes.getSnapshot().current?.document.id, b.document.id)
  assert.equal(notes.getSnapshot().anyDirty, false)
})

test('all conflicting drafts and both pane assignments recover independently after restart', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let restored: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restored?.dispose(); f.cleanup() })
  await notes.create('Alpha'); const a = notes.getSnapshot().current!
  notes.split(); await notes.create('Beta'); const b = notes.getSnapshot().current!
  for (const record of [a, b]) {
    f.files.set(record.path, { ...record, version: 'outside-' + record.document.id, document: { ...record.document, title: 'Outside ' + record.document.title } })
    notes.update({ title: 'Pending ' + record.document.title }, { id: record.document.id, epoch: notes.document(record.document.id)!.epoch })
  }
  await notes.flushAll()
  assert.equal(notes.recoveryDraft().documents?.length, 2)
  assert.equal(notes.getSnapshot().allDurable, true)
  await assert.rejects(notes.closeDocument(a.document.id), /Resolve the current save/)
  await notes.dispose()
  restored = new DocumentSession(info, f.request); await restored.initialize()
  assert.deepEqual(restored.getSnapshot().panes, [a.document.id, b.document.id])
  assert.equal(restored.document(a.document.id)?.current.document.title, 'Pending Alpha')
  assert.equal(restored.document(b.document.id)?.current.document.title, 'Pending Beta')
  assert.equal(restored.document(a.document.id)?.conflict, true)
  assert.equal(restored.document(b.document.id)?.conflict, true)
  assert.deepEqual(restored.document(a.document.id)?.base, a)
  assert.deepEqual(restored.document(b.document.id)?.base, b)
  await restored.reloadDisk(a.document.id)
  assert.equal(restored.document(a.document.id)?.current.document.title, 'Outside Alpha')
  assert.equal(restored.recoveryDraft().documents?.length, 1)
  assert.equal(restored.recoveryDraft().documents?.[0]?.document.title, 'Pending Beta')
  assert.equal(f.files.get(b.path)?.document.title, 'Outside Beta')
})

test('module teardown retains every undurable draft even when the selected pane is clean', async t => {
  const f = fixture(), service = new EditorService()
  t.after(async () => { await service.dispose(); f.cleanup() })
  const editor = service.create(info, f.request)
  await editor.documents.create('Alpha'); const a = editor.documents.getSnapshot().current!
  await editor.documents.create('Beta'); const b = editor.documents.getSnapshot().current!
  await editor.documents.create('Clean selection')
  f.failStorage()
  for (const record of [a, b]) {
    f.failures.add(record.path)
    editor.documents.update({ title: 'Retain ' + record.document.title }, { id: record.document.id, epoch: editor.documents.document(record.document.id)!.epoch })
  }
  assert.equal(editor.documents.getSnapshot().dirty, false)
  assert.equal(service.hasUnstoredDrafts(), true)
  await editor.documents.dispose(); editor.dispose()
  const restarted = service.create(info, f.request); await restarted.documents.initialize()
  assert.equal(restarted.documents.recoveryDraft().documents?.length, 2)
  assert.equal(restarted.documents.document(a.document.id)?.current.document.title, 'Retain Alpha')
  assert.equal(restarted.documents.document(b.document.id)?.current.document.title, 'Retain Beta')
  assert.equal(service.hasUnstoredDrafts(), true)
})

test('shutdown during initial library loading keeps every pending draft in recovery', async t => {
  const f = fixture(), original = new DocumentSession(info, f.request)
  await original.create('Pending'); const current = original.getSnapshot().current!
  original.update({ title: 'Keep this draft' }); f.failures.add(current.path); await original.dispose()
  let release: (() => void) | undefined
  const gate = new Promise<void>(resolve => { release = resolve })
  const request = (async (method: string, args?: Record<string, unknown>) => { if (method === 'notes.list') await gate; return f.request(method, args) }) as Request
  const restarting = new DocumentSession(info, request), starting = restarting.initialize()
  t.after(async () => { release?.(); await starting; await restarting.dispose(); f.cleanup() })
  await restarting.dispose(); release!(); await starting
  assert.equal(restarting.recoveryDraft().documents?.[0]?.document.title, 'Keep this draft')
  const saved = [...f.storage].find(([key]) => key.startsWith('rove.documents.pending.v2.'))![1]
  assert.equal(JSON.parse(saved).documents[0].document.title, 'Keep this draft')
})

test('a malformed recovery entry stays preserved and visible as an error without hiding other drafts', async t => {
  const f = fixture(), original = new DocumentSession(info, f.request)
  await original.create('Valid recovered note'); const valid = original.getSnapshot().current!
  await original.dispose()
  const damaged = { malformed: { retained: true } }
  const key = 'rove.documents.pending.v2.test:panes'
  const unrelatedBase = { ...valid, document: { ...valid.document, createdAt: '2000-01-01T00:00:00Z' } }
  f.storage.set(key, JSON.stringify({ dirty: true, documents: [damaged, valid], bases: { [valid.document.id]: unrelatedBase } }))
  const restarting = new DocumentSession(info, f.request)
  assert.equal(restarting.document(valid.document.id)?.base, undefined, 'an unrelated optional base must not prevent recovering the draft')
  t.after(async () => { await restarting.dispose(); f.cleanup() })
  await restarting.initialize()
  assert.equal(restarting.getSnapshot().current?.document.title, 'Valid recovered note')
  assert.ok(restarting.getSnapshot().listErrors.length > 0)
  assert.ok(JSON.parse(f.storage.get(key)!).documents.some((value: unknown) => JSON.stringify(value) === JSON.stringify(damaged)))
  await restarting.dispose()
  f.storage.set(key, JSON.stringify({ dirty: true, documents: damaged }))
  const malformedList = new DocumentSession(info, f.request)
  await malformedList.initialize()
  assert.ok(malformedList.getSnapshot().listErrors.length > 0)
  assert.ok(JSON.parse(f.storage.get(key)!).documents.some((value: unknown) => JSON.stringify(value) === JSON.stringify(damaged)))
  await malformedList.dispose()
})

test('stopping a module before its editor view is opened cannot erase recovery or saved panes', async t => {
  const f = fixture(), original = new DocumentSession(info, f.request)
  t.after(() => f.cleanup())
  await original.create('Alpha'); const a = original.getSnapshot().current!
  original.split(); await original.create('Beta'); const b = original.getSnapshot().current!
  for (const record of [a, b]) {
    f.failures.add(record.path)
    original.update({ title: 'Keep ' + record.document.title }, { id: record.document.id, epoch: original.document(record.document.id)!.epoch })
  }
  await original.dispose()
  const views = f.storage.get('rove.documents.views.v1.test:panes')
  const neverMounted = new DocumentSession(info, f.request)
  await neverMounted.dispose()
  assert.equal(neverMounted.recoveryDraft().documents?.length, 2)
  assert.equal(f.storage.get('rove.documents.views.v1.test:panes'), views)
  const restored = new DocumentSession(info, f.request)
  await restored.initialize()
  assert.equal(restored.document(a.document.id)?.current.document.title, 'Keep Alpha')
  assert.equal(restored.document(b.document.id)?.current.document.title, 'Keep Beta')
  await restored.dispose()
})

for (const deferred of [false, true]) test('an attachment commits to its original document after navigation and before module teardown finishes: ' + (deferred ? 'pending clipboard bytes' : 'pending upload'), async t => {
  const f = fixture()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const request = (async (method: string, args?: Record<string, unknown>) => method === 'notes.importAsset'
    ? { path: 'Notes/assets/image.png', mediaType: 'image/png' } : f.request(method, args)) as Request
  const service = new EditorService(), editor = service.create(info, request, async () => { if (!deferred) await gate; return {} as FileAttachmentRef }), notes = editor.documents
  t.after(async () => { release(); await service.dispose(); f.cleanup() })
  await notes.create('Image owner'); const owner = notes.getSnapshot().current!, epoch = notes.getSnapshot().epoch
  let disposed = false; notes.onDispose(() => { disposed = true })
  const file = new File(['image'], 'image.png', { type: 'image/png' })
  const uploading = notes.uploadFile(deferred ? gate.then(() => file) : file, { id: owner.document.id, epoch }, url => notes.update({ blocks: [{ id: 'image', type: 'image', props: { url } }] }, { id: owner.document.id, epoch }))
  await notes.create('Other document'); const other = notes.getSnapshot().current!
  assert.equal(service.hasUnstoredDrafts(), true, 'even a clean selected note must warn about unfinished uploads')
  await assert.rejects(notes.closeDocument(owner.document.id), /Wait for attachments/)
  await assert.rejects(notes.reloadDisk(owner.document.id), /Wait for attachments/)
  await assert.rejects(notes.saveCopy('Too early', owner.document.id), /Wait for attachments/)
  await assert.rejects(notes.relocate('Notes/moved.rove.json', owner.document.id), /Wait for attachments/)
  await notes.open(owner.path)
  assert.equal(notes.getSnapshot().epoch, epoch, 'reopening an upload keeps its original editor identity')
  await notes.open(other.path)
  const stopping = notes.dispose()
  await Promise.resolve()
  assert.equal(disposed, false)
  await assert.rejects(notes.uploadFile(new File(['late'], 'late.png')), /stopped/)
  release(); await uploading; await stopping
  assert.equal(disposed, true)
  assert.equal(f.files.get(owner.path)?.document.blocks[0]?.props?.url, 'rove-asset:Notes%2Fassets%2Fimage.png#image%2Fpng')
  assert.equal(f.files.get(other.path)?.document.blocks.length, 0)
  assert.equal(notes.getSnapshot().pendingUploads, 0)
})

test('a failed attachment is visible without preventing subsequent text saves or retries', async t => {
  const f = fixture()
  let fail = true
  const request = (async (method: string, args?: Record<string, unknown>) => method === 'notes.importAsset'
    ? { path: 'Notes/assets/image.png', mediaType: 'image/png' } : f.request(method, args)) as Request
  const notes = new DocumentSession(info, request, async () => { if (fail) throw new Error('Upload failed'); return {} as FileAttachmentRef })
  t.after(async () => { await notes.dispose(); f.cleanup() })
  await notes.create('Upload retry'); const current = notes.getSnapshot().current!
  await assert.rejects(notes.uploadFile(new File(['image'], 'image.png')), /Upload failed/)
  assert.match(notes.document(current.document.id)!.uploadError, /Select the file again/)
  assert.equal(notes.getSnapshot().pendingUploads, 0)
  notes.update({ title: 'Text still saves' }); await notes.flush()
  assert.equal(f.files.get(current.path)?.document.title, 'Text still saves')
  fail = false; await notes.uploadFile(new File(['image'], 'image.png'))
  assert.equal(notes.document(current.document.id)!.uploadError, '')
})

test('a durable upload receipt survives revoked Host RPC and imports into the recovered draft after restart', async t => {
  const f = fixture()
  let unavailable = false
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (unavailable) throw new Error('The module Host has stopped')
    if (method === 'notes.importAsset') return { path: 'Notes/assets/recovered.png', mediaType: 'image/png' }
    return f.request(method, args)
  }) as Request
  const ref = { attachmentId: 'sha256:' + 'a'.repeat(64), name: 'recovered.png', bytes: 10 } as FileAttachmentRef
  const notes = new DocumentSession(info, request, async () => ref)
  let restored: DocumentSession | undefined
  t.after(async () => { unavailable = false; await notes.dispose(); await restored?.dispose(); f.cleanup() })
  await notes.create('Receipt recovery')
  notes.update({ blocks: [{ id: 'image', type: 'image', props: { name: ref.name, url: '' } }] }); await notes.flush()
  const current = notes.getSnapshot().current!, target = { id: current.document.id, epoch: notes.getSnapshot().epoch, blockId: 'image' }
  unavailable = true
  await assert.rejects(notes.uploadFile(new File(['image'], ref.name, { type: 'image/png' }), target), /Host has stopped/)
  await notes.dispose()
  assert.ok(JSON.stringify(notes.recoveryDraft()).includes('rovePendingAttachment'))
  assert.equal(f.files.get(current.path)?.document.blocks[0]?.props?.url, '')
  unavailable = false
  restored = new DocumentSession(info, request); await restored.initialize(); await restored.flushAll()
  const image = f.files.get(current.path)!.document.blocks[0]!
  assert.equal(image.props?.url, 'rove-asset:Notes%2Fassets%2Frecovered.png#image%2Fpng')
  assert.equal(image.props?.rovePendingAttachment, undefined)
  assert.equal(restored.getSnapshot().anyDirty, false)
})

test('a slower earlier upload cannot overwrite a later selection for the same image', async t => {
  const f = fixture()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let earlierImport = false
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.importAsset') {
      const name = (args!.ref as FileAttachmentRef).name
      if (name === 'earlier.png') { earlierImport = true; await gate }
      return { path: 'Notes/assets/' + name, mediaType: 'image/png' }
    }
    return f.request(method, args)
  }) as Request
  const notes = new DocumentSession(info, request, async file => ({ attachmentId: 'sha256:' + 'a'.repeat(64), name: file.name, bytes: file.size } as FileAttachmentRef))
  t.after(async () => { release(); await notes.dispose(); f.cleanup() })
  await notes.create('Latest image')
  notes.update({ blocks: [{ id: 'image', type: 'image', props: { url: '' } }] })
  const target = { id: notes.getSnapshot().current!.document.id, epoch: notes.getSnapshot().epoch, blockId: 'image' }
  const earlier = notes.uploadFile(new File(['old'], 'earlier.png'), target)
  while (!earlierImport) await new Promise(resolve => setImmediate(resolve))
  const rejected = assert.rejects(earlier, /target changed/)
  await notes.uploadFile(new File(['new'], 'later.png'), target)
  release(); await rejected; await notes.flush()
  assert.equal(notes.getSnapshot().current?.document.blocks[0]?.props?.url, 'rove-asset:Notes%2Fassets%2Flater.png#image%2Fpng')
  assert.equal(notes.getSnapshot().current?.document.blocks[0]?.props?.rovePendingAttachment, undefined)
  assert.equal(notes.document(target.id)?.uploadError, '')
})

test('same-document panes share one buffer but retain separate positions and the surviving pane identity', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let restored: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restored?.dispose(); f.cleanup() })
  await notes.create('Shared note'); const current = notes.getSnapshot().current!
  notes.rememberPosition(current.document.id, { anchor: 2, head: 2, scrollTop: 10 }, 0)
  notes.setReading(true, 0)
  notes.showInOtherPane()
  assert.deepEqual(notes.getSnapshot().reading, { 0: true }, 'the second view is independently editable')
  assert.deepEqual(notes.getSnapshot().panes, [current.document.id, current.document.id])
  assert.equal(notes.getSnapshot().openDocuments.length, 1)
  notes.rememberPosition(current.document.id, { anchor: 12, head: 12, scrollTop: 500 }, 1)
  notes.update({ title: 'One shared record' }); await notes.flushAll()
  assert.equal(notes.position(current.document.id, 0)?.scrollTop, 10)
  assert.equal(notes.position(current.document.id, 1)?.scrollTop, 500)
  assert.equal(notes.position(current.document.id, 0)?.version, f.files.get(current.path)?.version)
  assert.equal(notes.position(current.document.id, 1)?.version, f.files.get(current.path)?.version)
  await notes.dispose(); restored = new DocumentSession(info, f.request); await restored.initialize()
  assert.deepEqual(restored.getSnapshot().panes, [current.document.id, current.document.id])
  assert.deepEqual(restored.getSnapshot().reading, { 0: true })
  restored.closePane(0)
  assert.deepEqual(restored.getSnapshot().paneSlots, [1])
  assert.equal(restored.position(current.document.id)?.scrollTop, 500)
  restored.showInOtherPane()
  assert.deepEqual(restored.getSnapshot().paneSlots, [1, 0])
  assert.deepEqual(restored.getSnapshot().reading, {}, 'reusing a closed slot does not inherit its reading mode')
  assert.equal(restored.position(current.document.id, 0)?.scrollTop, 10)
})

test('closing a pane during navigation cannot redirect the incoming document into the surviving pane', async t => {
  const f = fixture()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.create' && args?.title === 'Next') await gate
    return f.request(method, args)
  }) as Request
  const notes = new DocumentSession(info, request)
  t.after(async () => { release(); await notes.dispose(); f.cleanup() })
  await notes.create('Alpha'); const original = notes.getSnapshot().current!
  notes.showInOtherPane()
  const opening = notes.create('Next')
  notes.closePane(0)
  assert.deepEqual(notes.getSnapshot().panes, [original.document.id, original.document.id])
  release(); await opening
  const next = notes.getSnapshot().current!
  assert.equal(next.document.title, 'Next')
  assert.deepEqual(notes.getSnapshot().panes, [original.document.id, next.document.id])
  notes.closePane(0)
  assert.deepEqual(notes.getSnapshot().panes, [next.document.id])
  assert.deepEqual(notes.getSnapshot().paneSlots, [1])
})
