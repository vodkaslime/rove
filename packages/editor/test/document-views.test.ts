import test from 'node:test'
import assert from 'node:assert/strict'
import { DocumentSession } from '../src/client/documents.js'
import { validateDocumentViews } from '../src/shared/document-views.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { NoteRecord } from '../src/shared/document.js'

const info: EditorInfo = { name: 'views', workspaceId: 'test', root: '/workspace', maxBytes: 1e6,
  settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }

function fixture() {
  const storage = new Map<string, string>(), disk = new Map<string, NoteRecord>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  let version = 0, fail = false
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.list') return { notes: [...disk.values()].map(record => ({ id: record.document.id, path: record.path, title: record.document.title, updatedAt: record.document.updatedAt, tags: [], excerpt: '' })), errors: [] }
    if (method === 'notes.open') { const record = disk.get(args!.path as string); if (!record) throw new Error('Missing file'); return structuredClone(record) }
    if (method === 'notes.resolveLink') { const record = [...disk.values()].find(record => record.document.id === args!.id); if (!record) throw new Error('Missing file'); return structuredClone(record) }
    if (method === 'notes.create') {
      const id = crypto.randomUUID(), path = 'Notes/' + id + '.rove.json'
      const record: NoteRecord = { path, version: String(++version), document: { format: 'rove-document', schemaVersion: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), blocks: [], tags: [], properties: {}, ...args!.document as object, id, title: args!.title as string } }
      disk.set(path, record); return structuredClone(record)
    }
    if (method === 'notes.save') {
      if (fail) throw new Error('Storage unavailable')
      const record = disk.get(args!.path as string)!
      if (record.version !== args!.version) throw new Error('The file changed outside this editor.')
      const next = { ...record, version: String(++version), document: structuredClone(args!.document) as NoteRecord['document'] }
      disk.set(record.path, next); return structuredClone(next)
    }
    throw new Error(method)
  }) as Request
  return { request, disk, storage, fail: () => { fail = true }, cleanup: () => Reflect.deleteProperty(globalThis, 'localStorage') }
}

test('document tabs retain stable editing generations, pins and positions while reopening actual files', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let restored: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restored?.dispose(); f.cleanup() })
  await notes.create('Alpha')
  const a = notes.getSnapshot().current!, epochA = notes.getSnapshot().epoch
  notes.update({ title: 'Alpha edited' }); await notes.flush()
  notes.rememberPosition(a.document.id, { anchor: 3, head: 5, scrollTop: 240 })
  notes.setReading(true)
  assert.equal(notes.getSnapshot().reading[0], true)
  notes.togglePinned(a.document.id)
  await notes.create('Beta')
  assert.equal(notes.getSnapshot().reading[0], undefined, 'a new document opens ready to write')
  const b = notes.getSnapshot().current!
  await notes.open(a.path)
  assert.equal(notes.getSnapshot().epoch, epochA, 'an unchanged file retains its editor/undo identity')
  assert.equal(notes.getSnapshot().openDocuments.length, 2)
  assert.equal(notes.getSnapshot().openDocuments[0]!.pinned, true)
  await assert.rejects(notes.closeDocument(a.document.id), /Unpin/)
  await notes.closeDocument(b.document.id)
  notes.setReading(true)
  assert.equal(notes.getSnapshot().openDocuments.length, 1)
  await notes.dispose()
  restored = new DocumentSession(info, f.request); await restored.initialize()
  assert.equal(restored.getSnapshot().current?.document.title, 'Alpha edited')
  assert.equal(restored.getSnapshot().openDocuments[0]?.pinned, true)
  assert.equal(restored.position(a.document.id)?.scrollTop, 240)
  assert.equal(restored.getSnapshot().reading[0], true)
  await restored.create('Gamma')
  f.disk.set(a.path, { ...f.disk.get(a.path)!, version: 'outside', document: { ...a.document, title: 'Outside words' } })
  const old = restored.getSnapshot().openDocuments.find(tab => tab.id === a.document.id)!.epoch
  await restored.open(a.path)
  assert.notEqual(restored.getSnapshot().epoch, old, 'external changes invalidate the retained editor')
  assert.equal(restored.getSnapshot().current?.document.title, 'Outside words')
})

test('failed saves retain each draft while navigation continues; stale generations cannot edit another note', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  t.after(async () => { await notes.dispose(); f.cleanup() })
  await notes.create('First')
  const first = notes.getSnapshot().current!, firstEpoch = notes.getSnapshot().epoch
  await notes.create('Second')
  const second = notes.getSnapshot().current!
  assert.throws(() => notes.update({ title: 'Stale callback' }, { id: first.document.id, epoch: firstEpoch + 100 }), /no longer active/)
  assert.equal(notes.getSnapshot().current!.document.title, 'Second')
  notes.update({ title: 'Pending second' }); f.fail()
  await assert.rejects(notes.closeDocument(second.document.id), /Resolve the current save/)
  await notes.open(first.path)
  assert.equal(notes.getSnapshot().current?.document.title, 'First')
  assert.equal(notes.document(second.document.id)?.current.document.title, 'Pending second')
  assert.equal(notes.getSnapshot().openDocuments.length, 2)
  assert.equal(notes.recoveryDraft().current?.document.title, 'Pending second')
  await notes.saveCopy('Safe copy', second.document.id)
  assert.equal(notes.getSnapshot().openDocuments.length, 2)
  assert.ok(!notes.getSnapshot().openDocuments.some(tab => tab.id === second.document.id))
  assert.equal(f.disk.get(second.path)?.document.title, 'Second')
})

test('closing the final document stays empty on restart without deleting the file', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let restored: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restored?.dispose(); f.cleanup() })
  await notes.create('Saved')
  await notes.closeDocument(notes.getSnapshot().current!.document.id)
  assert.equal(notes.getSnapshot().current, undefined)
  assert.equal(notes.getSnapshot().openDocuments.length, 0)
  assert.equal(f.disk.size, 1)
  await notes.dispose(); restored = new DocumentSession(info, f.request); await restored.initialize()
  assert.equal(restored.getSnapshot().current, undefined)
  assert.equal(restored.getSnapshot().notes.length, 1)
})

test('restored view metadata rejects unsafe paths, duplicate identities and invalid positions', () => {
  const id = crypto.randomUUID()
  assert.deepEqual(validateDocumentViews({ tabs: [{ id, path: 'Notes/../outside.rove.json' }] }), { tabs: [] })
  assert.deepEqual(validateDocumentViews({ selected: 'unrelated', tabs: [{ id, path: 'Notes/valid.rove.json', pinned: true, position: { anchor: -1, head: 2, scrollTop: 0, version: '1' } }, { id, path: 'Notes/duplicate.rove.json' }] }),
    { tabs: [{ id, path: 'Notes/valid.rove.json', pinned: true }] })
})

test('tab capacity rejects a clean duplicate before creating a file, but permits a recovery copy', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  t.after(async () => { await notes.dispose(); f.cleanup() })
  for (let i = 0; i < 24; i++) await notes.create('Document ' + i)
  await assert.rejects(notes.saveCopy('Too many tabs'), /Close a document/)
  assert.equal(f.disk.size, 24)
  const original = notes.getSnapshot().current!
  notes.update({ title: 'Only pending copy' }); f.fail(); await notes.flush()
  await notes.saveCopy('Recovered at capacity')
  assert.equal(notes.getSnapshot().openDocuments.length, 24)
  assert.equal(notes.getSnapshot().current?.document.title, 'Recovered at capacity')
  assert.equal(f.disk.get(original.path)?.document.title, original.document.title)
})

test('mixed source and native panes retain original documents, slots and active format across restart and closing either side', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let restored: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restored?.dispose(); f.cleanup() })
  await notes.create('Native writing')
  const original = notes.getSnapshot().current!, epoch = notes.getSnapshot().epoch
  notes.split(); notes.selectSurface('source')
  assert.equal(notes.getSnapshot().sourceSlot, 1)
  assert.equal(notes.getSnapshot().navigation.surface, 'source')
  assert.equal(notes.getSnapshot().current?.document.id, original.document.id)
  assert.equal(notes.canEditModuleBlock(original.document.id, epoch, 0), true)
  notes.activatePane(0)
  assert.equal(notes.getSnapshot().navigation.surface, 'document')
  notes.update({ title: 'Retained native change' }); await notes.flush()
  notes.rememberPosition(original.document.id, { anchor: 2, head: 2, scrollTop: 120 }, 0)
  notes.selectSurface('source')
  await notes.dispose()
  restored = new DocumentSession(info, f.request); await restored.initialize()
  assert.deepEqual(restored.getSnapshot().paneSlots, [0, 1])
  assert.equal(restored.getSnapshot().sourceSlot, 1)
  assert.equal(restored.getSnapshot().activePane, 1)
  assert.equal(restored.getSnapshot().navigation.surface, 'source')
  assert.equal(restored.getSnapshot().current?.document.title, 'Retained native change')
  assert.equal(restored.position(original.document.id, 0)?.scrollTop, 120)
  await restored.create('Another native document')
  assert.equal(restored.getSnapshot().sourceSlot, 1)
  assert.equal(restored.getSnapshot().activePane, 0)
  const second = restored.getSnapshot().current!
  restored.closePane(0)
  assert.deepEqual(restored.getSnapshot().paneSlots, [1])
  assert.equal(restored.getSnapshot().sourceSlot, undefined)
  assert.equal(restored.getSnapshot().navigation.surface, 'source')
  restored.split()
  assert.equal(restored.getSnapshot().sourceSlot, 1)
  assert.deepEqual(restored.getSnapshot().paneSlots, [1, 0])
  await restored.open(second.path)
  assert.equal(restored.getSnapshot().activePane, 1)
  restored.closePane(0)
  assert.deepEqual(restored.getSnapshot().paneSlots, [0])
  assert.equal(restored.getSnapshot().navigation.surface, 'document')
  assert.equal(restored.getSnapshot().current?.document.id, second.document.id)
})

test('mixed link navigation uses the visible native owner and withdraws hidden native block callbacks', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  t.after(async () => { await notes.dispose(); f.cleanup() })
  await notes.create('Linked document')
  const native = notes.getSnapshot().current!, epoch = notes.getSnapshot().epoch
  notes.selectSurface('source')
  assert.equal(notes.canEditModuleBlock(native.document.id, epoch, 0), false, 'a hidden single native view cannot keep accepting module edits')
  notes.selectSurface('document')
  notes.showInOtherPane()
  notes.selectSurface('source')
  assert.equal(notes.canEditModuleBlock(native.document.id, epoch, 1), false)
  assert.equal(notes.canEditModuleBlock(native.document.id, epoch, 0), true)
  const before = JSON.stringify([...f.disk])
  assert.equal(await notes.openLink(native.document.id, 1), 0)
  assert.equal(notes.getSnapshot().sourceSlot, 1)
  assert.equal(notes.getSnapshot().navigation.surface, 'document')
  notes.showSource(0, true)
  assert.equal(notes.getSnapshot().activePane, 1)
  notes.selectSurface('document'); notes.showInOtherPane()
  assert.equal(notes.getSnapshot().sourceSlot, undefined)
  assert.equal(notes.canEditModuleBlock(native.document.id, epoch, 1), true)
  assert.equal(JSON.stringify([...f.disk]), before)
})

test('saved source slots require a real split and preserve stable reversed pane identities', () => {
  const valid = validateDocumentViews({ tabs: [], panes: [null, null], slots: [1, 0], sourceSlot: 1, activePane: 1 })!
  assert.equal(valid.sourceSlot, 1)
  assert.deepEqual(valid.slots, [1, 0])
  for (const sourceSlot of [null, -1, 2, '1', NaN]) assert.equal(validateDocumentViews({ ...valid, sourceSlot })?.sourceSlot, undefined)
  assert.equal(validateDocumentViews({ tabs: [], slots: [1], sourceSlot: 1 })?.sourceSlot, undefined)
})

test('closing a hidden native tab leaves the single source view selected', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  t.after(async () => { await notes.dispose(); f.cleanup() })
  await notes.create('Retained tab')
  const retained = notes.getSnapshot().current!
  await notes.create('Hidden tab')
  const hidden = notes.getSnapshot().current!
  notes.selectSurface('source')
  const before = JSON.stringify([...f.disk])
  await notes.closeDocument(hidden.document.id)
  assert.equal(notes.getSnapshot().navigation.surface, 'source')
  assert.deepEqual(notes.getSnapshot().openDocuments.map(tab => tab.id), [retained.document.id])
  assert.equal(JSON.stringify([...f.disk]), before)
  await notes.open(retained.path)
  assert.equal(notes.getSnapshot().navigation.surface, 'document')
  assert.equal(notes.getSnapshot().current?.document.id, retained.document.id)
})

test('two source panes retain stable reversed slots, native ownership and layout across restart', async t => {
  const f = fixture(), notes = new DocumentSession(info, f.request)
  let restored: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restored?.dispose(); f.cleanup() })
  await notes.create('Retained native')
  const native = notes.getSnapshot().current!, epoch = notes.getSnapshot().epoch
  notes.selectSurface('source'); notes.showSource(0, true)
  assert.deepEqual(notes.getSnapshot().sourceSlots, [0, 1])
  assert.equal(notes.getSnapshot().current, undefined)
  assert.equal(notes.canEditModuleBlock(native.document.id, epoch, 0), false)
  notes.activatePane(0)
  assert.equal(notes.getSnapshot().navigation.surface, 'source')
  notes.closePane(0)
  assert.deepEqual(notes.getSnapshot().paneSlots, [1])
  assert.equal(notes.getSnapshot().navigation.surface, 'source')
  notes.showSource(1, true)
  assert.deepEqual(notes.getSnapshot().paneSlots, [1, 0])
  assert.deepEqual(notes.getSnapshot().sourceSlots, [1, 0])
  await notes.dispose(); restored = new DocumentSession(info, f.request); await restored.initialize()
  assert.deepEqual(restored.getSnapshot().paneSlots, [1, 0])
  assert.deepEqual(restored.getSnapshot().sourceSlots, [1, 0])
  assert.equal(restored.getSnapshot().activePane, 1)
  assert.equal(restored.getSnapshot().navigation.surface, 'source')
  assert.equal(restored.getSnapshot().current, undefined)
  await restored.open(native.path)
  assert.deepEqual(restored.getSnapshot().sourceSlots, [1])
  assert.equal(restored.getSnapshot().current?.document.id, native.document.id)
  restored.closePane(0)
  assert.deepEqual(restored.getSnapshot().paneSlots, [0])
  assert.equal(restored.getSnapshot().navigation.surface, 'document')
  assert.equal(f.disk.size, 1)
})

test('multiple source view metadata tolerates legacy records but rejects invalid or duplicate source slots', () => {
  const split = { tabs: [], panes: [null, null], slots: [1, 0], activePane: 1 }
  assert.deepEqual(validateDocumentViews({ ...split, sourceSlots: [1, 0] })?.sourceSlots, [1, 0])
  assert.equal(validateDocumentViews({ ...split, sourceSlot: 1 })?.sourceSlot, 1)
  for (const sourceSlots of [[], [0, 0], [0, 1, 0], [2], ['1'], [null], '0']) {
    assert.equal(validateDocumentViews({ ...split, sourceSlots })?.sourceSlots, undefined)
  }
  assert.equal(validateDocumentViews({ tabs: [], slots: [1], sourceSlots: [1] })?.sourceSlots, undefined)
})
