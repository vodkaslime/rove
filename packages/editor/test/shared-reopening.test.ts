import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { DocumentSession } from '../src/client/documents.js'
import type { NoteRecord } from '../src/shared/document.js'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
function fixture(t: test.TestContext) {
  const storage = new Map<string, string>(), id = crypto.randomUUID(), now = new Date().toISOString()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value) },
  } })
  const info: EditorInfo = { name: id, workspaceId: id, root: '/workspace', maxBytes: 1048576, sharingSync: true,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  const note: NoteRecord = { path: 'Notes/shared.rove.json', version: 'v1', document: {
    format: 'rove-document', schemaVersion: 1, id, title: 'Original title', createdAt: now, updatedAt: now,
    tags: [], properties: {}, blocks: [{ id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Original text.', styles: {} }] }],
  } }
  const calls: string[] = []
  let shared: boolean | Promise<boolean> = true
  let joinDelay: Promise<void> | undefined
  const joining = deferred<void>()
  const request = (async (method, args) => {
    calls.push(method)
    if (joinDelay && (method === 'liveBlocks.join' || method === 'liveText.join')) { joining.resolve(); await joinDelay; throw new Error('Delayed join failed') }
    if (method === 'sharing.document') return shared
    if (method === 'notes.open') return structuredClone(note)
    if (method === 'notes.list') return { notes: [{ id, path: note.path, title: note.document.title, tags: [], updatedAt: now, excerpt: 'Original text.' }], errors: [] }
    if (method === 'notes.save') return { ...note, document: args!.document, version: 'v2' }
    if (method === 'open') return { path: args!.path, text: '# Original\n', version: 'v1' }
    if (method === 'files.observe') return []
    if (method === 'save') return { version: 'v2' }
    if (method === 'liveText.join') return { path: args!.path, text: '# Original\n', fileVersion: 'v1', version: 0, role: 'write', room: 'room', clientID: 'owner', token: 'session' }
    if (method === 'liveText.exchange') return { room: 'room', from: 0, version: 0, headVersion: 0, fileVersion: 'v1', updates: [] }
    if (method === 'liveText.leave') return
    throw new Error('Unexpected request: ' + method)
  }) as Request
  return { info, note, calls, request, storage, sharing: (value: typeof shared) => { shared = value }, joining: joining.promise, holdJoin: (value: Promise<void>) => { joinDelay = value } }
}

test('native reopening consults exact identity and joins only active sharing without ordinary saves', async t => {
  const f = fixture(t), notes = new DocumentSession(f.info, f.request)
  let joins = 0
  notes.coordinateSharedOpening(async id => { assert.equal(id, f.note.document.id); joins++ })
  t.after(async () => { await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  f.sharing(false); await notes.open(f.note.path); assert.equal(joins, 0)
  f.sharing(true); await notes.open(f.note.path); assert.equal(joins, 1)
  assert.equal(notes.getSnapshot().organizing, false)
  assert.equal(f.calls.includes('notes.save'), false)
})

test('native typing during sharing lookup is retained and cannot flush or automatically join', async t => {
  const f = fixture(t), pending = deferred<boolean>(), notes = new DocumentSession(f.info, f.request)
  let joins = 0
  notes.coordinateSharedOpening(async () => { joins++ }); f.sharing(pending.promise)
  t.after(async () => { await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const opening = notes.open(f.note.path)
  await new Promise(resolve => setImmediate(resolve))
  notes.update({ title: 'Typing during opening' }); await notes.flush()
  assert.equal(f.calls.includes('notes.save'), false)
  pending.resolve(true); await opening; await notes.flush()
  assert.equal(joins, 0); assert.equal(f.calls.includes('notes.save'), false)
  assert.equal(notes.getSnapshot().conflict, true)
  assert.equal(notes.recoveryDraft().documents![0]!.document.title, 'Typing during opening')
})

test('native recovered drafts and automatic join never publish before original review', async t => {
  const f = fixture(t), recovered = { ...f.note, document: { ...f.note.document, title: 'Private recovered title' } }
  const notes = new DocumentSession(f.info, f.request, undefined, { dirty: true, documents: [recovered], bases: { [f.note.document.id]: f.note } })
  let joins = 0; notes.coordinateSharedOpening(async () => { joins++ })
  t.after(async () => { await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await notes.initialize()
  await assert.rejects(notes.joinLiveBlocks(f.note.document.id, 'write', () => { throw new Error('Must not construct a session') }, undefined, true))
  assert.equal(joins, 0); assert.equal(f.calls.includes('notes.save'), false)
  assert.equal(notes.recoveryDraft().documents![0]!.document.title, 'Private recovered title')
  await notes.dispose(); assert.equal(f.calls.includes('notes.save'), false)
})

test('native module stop waits for lookup and retains typing without late joins or saves', async t => {
  const f = fixture(t), pending = deferred<boolean>(), notes = new DocumentSession(f.info, f.request)
  let joins = 0; notes.coordinateSharedOpening(async () => { joins++ }); f.sharing(pending.promise)
  const opening = notes.open(f.note.path); await new Promise(resolve => setImmediate(resolve))
  notes.update({ title: 'Keep on stop' })
  const closing = notes.dispose(); pending.resolve(true); await Promise.all([opening, closing])
  assert.equal(joins, 0); assert.equal(f.calls.includes('notes.save'), false)
  assert.match([...f.storage.values()].join('\n'), /Keep on stop/)
  Reflect.deleteProperty(globalThis, 'localStorage')
})

test('Markdown reopening uses the original session and stopped sharing remains ordinary', async t => {
  const f = fixture(t), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  f.sharing(false); await editor.open('Notes/plain.md'); assert.equal(editor.getSnapshot().liveEditing, undefined)
  f.sharing(true); await editor.open('Notes/shared.md'); assert.equal(editor.getSnapshot().liveEditing?.role, 'write')
  assert.equal(f.calls.filter(method => method === 'liveText.join').length, 1)
  assert.equal(f.calls.includes('save'), false)
  await editor.leaveLiveText()
  f.sharing(false); editor.switchDocument(editor.getSnapshot().documents.find(row => row.path === 'Notes/plain.md')!.id)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(editor.getSnapshot().liveEditing, undefined)
})

test('Markdown typing during lookup stays private across stop and refuses an automatic save', async t => {
  const f = fixture(t), pending = deferred<boolean>(), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  f.sharing(pending.promise)
  const opening = editor.open('Notes/shared.md'); await new Promise(resolve => setImmediate(resolve))
  editor['dispatch']({ changes: { from: editor['state'].doc.length, insert: 'Private during opening' } })
  await editor.flushDocument(editor.getSnapshot().documentId)
  const closing = editor.prepareStop(); pending.resolve(true); await Promise.all([opening, closing])
  assert.equal(f.calls.includes('save'), false); assert.equal(f.calls.includes('liveText.join'), false)
  assert.equal(editor.getSnapshot().conflict, true)
  assert.match(editor.recoveryDraft().text, /Private during opening/)
})

test('Markdown restored private content cannot enter automatic collaboration or ordinary saving', async t => {
  const f = fixture(t), draft = { path: 'Notes/shared.md', text: '# Original\nPrivate recovery', base: '# Original\n', version: 'v1', anchor: 0, head: 0, eol: '\n' as const }
  const editor = new EditorController({ ...f.info, fileSync: true }, f.request, () => {}, draft)
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(editor.getSnapshot().conflict, true)
  await assert.rejects(editor.joinLiveText('write', undefined, true))
  await editor.prepareStop()
  assert.equal(f.calls.includes('save'), false); assert.equal(f.calls.includes('liveText.join'), false)
  assert.equal(editor.recoveryDraft().text, draft.text)
})


test('native ordinary saving stays held through the original live join, including late input', async t => {
  const f = fixture(t), pending = deferred<void>(), notes = new DocumentSession(f.info, f.request)
  f.holdJoin(pending.promise)
  notes.coordinateSharedOpening(id => notes.joinLiveBlocks(id, 'write', () => { throw new Error('Must not construct a failed session') }, undefined, true))
  t.after(async () => { await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const opening = notes.open(f.note.path); await f.joining
  notes.update({ title: 'Typing during session join' }); await notes.flush()
  assert.equal(f.calls.includes('notes.save'), false)
  pending.resolve(); await opening; await notes.flush()
  assert.equal(notes.getSnapshot().conflict, true); assert.equal(f.calls.includes('notes.save'), false)
  assert.equal(notes.recoveryDraft().documents![0]!.document.title, 'Typing during session join')
})

test('Markdown ordinary saving stays held through the original live join, including late input', async t => {
  const f = fixture(t), pending = deferred<void>(), editor = new EditorController(f.info, f.request, () => {})
  f.holdJoin(pending.promise)
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const opening = editor.open('Notes/shared.md'); await f.joining
  assert.equal(editor.getSnapshot().busy, true)
  editor['dispatch']({ changes: { from: editor['state'].doc.length, insert: 'Private during join' } })
  await editor.flushDocument(editor.getSnapshot().documentId)
  assert.equal(f.calls.includes('save'), false)
  pending.resolve(); await opening; await editor.prepareStop()
  assert.equal(editor.getSnapshot().conflict, true); assert.equal(f.calls.includes('save'), false)
  assert.match(editor.recoveryDraft().text, /Private during join/)
})

test('a restored background Markdown draft also requires review while the clean foreground rejoins', async t => {
  const f = fixture(t), draft = { path: 'Notes/foreground.md', text: '# Original\n', base: '# Original\n', version: 'v1', anchor: 0, head: 0, eol: '\n' as const,
    others: [{ path: 'Notes/background.md', text: '# Original\nPrivate background', base: '# Original\n', version: 'v1', anchor: 0, head: 0, eol: '\n' as const }] }
  const editor = new EditorController({ ...f.info, fileSync: true }, f.request, () => {}, draft)
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(editor.getSnapshot().liveEditing?.role, 'write')
  const background = editor.getSnapshot().documents.find(row => row.path === 'Notes/background.md')!
  editor.switchDocument(background.id)
  assert.equal(editor.getSnapshot().conflict, true)
  await editor.prepareStop()
  assert.equal(f.calls.includes('save'), false)
  assert.match(editor.recoveryDraft().text, /Private background/)
})

test('reviewing an unchanged native recovery adopts the saved peer version without rewriting it', async t => {
  const f = fixture(t), base = structuredClone(f.note)
  f.note.document.title = 'Peer title already saved'; f.note.version = 'v2'
  const notes = new DocumentSession(f.info, f.request, undefined, { dirty: true, documents: [base], bases: { [base.document.id]: base } })
  t.after(async () => { await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await notes.initialize()
  const state = notes.document(base.document.id)!
  assert.equal(state.conflict, true)
  await notes.mergeExternal(base.document.id, {}, { revision: state.revision, version: base.version, diskVersion: f.note.version })
  await notes.flush(); await notes.dispose()
  assert.equal(f.calls.includes('notes.save'), false)
  assert.equal(notes.document(base.document.id)!.current.version, 'v2')
  assert.equal(notes.document(base.document.id)!.current.document.title, 'Peer title already saved')
})

for (const shared of [false, true]) test(`awaiting an existing Markdown buffer waits for ${shared ? 'active' : 'stopped'} sharing lookup`, async t => {
  const f = fixture(t), editor = new EditorController(f.info, f.request, () => {})
  const pending = deferred<boolean>()
  t.after(async () => { pending.resolve(shared); await editor.prepareStop(); editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  f.sharing(false)
  await editor.open('Notes/first.md'); await editor.open('Notes/second.md')
  f.sharing(pending.promise)
  let settled = false
  const opening = editor.open('Notes/first.md').then(() => { settled = true })
  try {
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(editor.getSnapshot().busy, true)
    assert.equal(settled, false, 'The public open promise must retain the original sharing operation')
  } finally { pending.resolve(shared); await opening }
  assert.equal(editor.getSnapshot().busy, false)
  assert.equal(editor.getSnapshot().path, 'Notes/first.md')
  assert.equal(editor.getSnapshot().text, '# Original\n')
  assert.equal(editor.getSnapshot().liveEditing?.role, shared ? 'write' : undefined)
  assert.equal(f.calls.filter(method => method === 'liveText.join').length, shared ? 1 : 0)
  assert.equal(f.calls.includes('save'), false)
})
