import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorController, type Draft, type EditorInfo, type Request } from '../src/client/controller.js'
import { DocumentBuffer } from '../src/client/document-buffer.js'
import { DocumentSession } from '../src/client/documents.js'
import { seedRecipientPrivateCopy, recipientRecoveryInvalid, recipientRecoverySnapshot } from '../src/client/recipient-offline-editor.js'
import { recipientLocalCopies } from '../src/client/recipient-recovery.js'
import { validateSavedCopy, savedCopyDamaged, type RecipientSavedCopy } from '../src/client/recipient-saved-copy.js'
import type { NoteRecord } from '../src/shared/document.js'

const origin = 'https://offline.example.test'
const id = 'document-invitation:' + origin + ':438fcce4-d08e-47a5-a685-88caf1a34a01'
const sourceKey = 'rove.editor.draft.v1.' + id + ':recipient'
const nativeKey = 'rove.documents.pending.v2.' + id + ':recipient'
const legacyKey = nativeKey.replace('.v2.', '.v1.')
const rawSource = '\ufeff# Exact source\r\n\n中文 😀\r\n'
const source = (text = rawSource): Draft => ({ path: 'Notes/offline.md', text, base: rawSource, version: 'v1', anchor: 0, head: 0, eol: '\r\n' })
const native = (): NoteRecord => ({ path: 'Notes/offline.rove.json', version: 'v1', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(),
  title: 'Offline writing', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {},
  blocks: [{ id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Original words', styles: {} }] }] } })
const copy = (record?: NoteRecord): RecipientSavedCopy => {
  const document = record ? { kind: 'native' as const, record } : { kind: 'markdown' as const, record: { path: source().path, text: rawSource, version: 'v1' } }
  return { id, schema: 1, savedAt: 1, document, base: structuredClone(document), attachments: [] }
}
const info: EditorInfo = { root: '', name: 'Private writing', identity: 'recipient', workspaceId: id, maxBytes: 1048576, fileSync: true, privateDraft: true,
  settings: { revision: 0, writable: false, value: { fontFamily: 'monospace', fontSize: 14, tabSize: 2, lineWrapping: true, lineNumbers: false, autoSave: true, libraryFolders: ['Notes'] } } }
function storage(t: test.TestContext) {
  const values = new Map<string, string>(); let writable = true
  const cleanups: (() => unknown | Promise<unknown>)[] = []
  const store = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, text: string) => { if (writable) values.set(key, text) },
    get length() { return values.size }, key: (index: number) => [...values.keys()][index] ?? null }
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true })
  t.after(async () => { writable = true; for (const cleanup of cleanups) await cleanup(); Reflect.deleteProperty(globalThis, 'localStorage') })
  return { values, store, cleanups, allow: (value: boolean) => { writable = value } }
}

test('a fresh reading copy seeds original recovery with its exact raw text and actual merge base', t => {
  const f = storage(t); seedRecipientPrivateCopy(copy(), origin)
  const saved = JSON.parse(f.values.get(sourceKey)!) as Draft
  assert.equal(saved.text, rawSource); assert.equal(saved.base, rawSource); assert.equal(saved.unbased, false)
  assert.equal(saved.reading, false)
  const recovery = recipientLocalCopies(origin, f.store).records[0]!
  assert.equal(recipientRecoverySnapshot(recovery, 0, origin).document.record.path, saved.path)
  assert.equal((recipientRecoverySnapshot(recovery, 0, origin).document as { record: { text: string } }).record.text, rawSource)
})

test('native and source private saving retain dirty writing and never invoke Host saving', async t => {
  const f = storage(t), requests: string[] = []
  const request = (async (method: string) => { requests.push(method); throw new Error('No Host is available') }) as Request
  seedRecipientPrivateCopy(copy(), origin)
  const editor = new EditorController(info, request, () => {})
  f.cleanups.push(() => editor.dispose())
  editor.applyEdit({ ...editor.getSnapshot(), from: 1, to: 1, text: 'Private ' })
  await editor.save(); await editor.flushDocument(editor.getSnapshot().documentId, true); await editor.flushAll()
  assert.equal(editor.recoveryDraft().text, '\ufeffPrivate ' + rawSource.slice(1))
  assert.equal(editor.recoveryDraft().base, rawSource); assert.equal(editor.getSnapshot().dirty, true)
  assert.equal(JSON.parse(f.values.get(sourceKey)!).text, editor.recoveryDraft().text)
  f.allow(false); editor.applyEdit({ ...editor.getSnapshot(), from: 1, to: 1, text: 'More ' }); await editor.save()
  assert.equal(editor.getSnapshot().durable, false)
  f.allow(true); await editor.save(); assert.equal(editor.getSnapshot().durable, true)
  let changes = 0; const record = native()
  const buffer = new DocumentBuffer(record, 1, request, () => { changes++ }, true, record, 'private')
  f.cleanups.push(() => buffer.dispose())
  buffer.update({ title: 'New private title' }); const count = changes
  await buffer.flush(); await buffer.recover()
  assert.ok(changes > count); assert.equal(buffer.getSnapshot().dirty, true); assert.deepEqual(buffer.getSnapshot().base, record)
  assert.equal(buffer.getSnapshot().conflict, false); assert.deepEqual(requests, [])
})

test('legacy native recovery wins over an older reading snapshot and migrates through the original owner', async t => {
  const f = storage(t), record = native(), changed = { ...record, document: { ...record.document, title: 'Newer legacy writing' } }
  const raw = JSON.stringify({ dirty: true, current: changed, bases: { [record.document.id]: record } })
  f.values.set(legacyKey, raw); seedRecipientPrivateCopy(copy(record), origin)
  assert.equal(f.values.get(legacyKey), raw); assert.equal(f.values.has(nativeKey), false)
  const notes = new DocumentSession(info, (async () => { throw new Error('No Host writes') }) as Request)
  f.cleanups.push(() => notes.dispose())
  assert.equal(notes.document(record.document.id)!.current.document.title, 'Newer legacy writing')
  const migrated = JSON.parse(f.values.get(nativeKey)!)
  assert.equal(migrated.documents[0].document.title, 'Newer legacy writing'); assert.deepEqual(migrated.bases[record.document.id], record)
})

test('newer native recovery, unapplied source and comment drafts survive reading-copy admission', t => {
  const f = storage(t), record = native(), changed = { ...record, document: { ...record.document, title: 'Retained writing' } }
  const comment = { documentId: record.document.id, slot: 0, threadId: crypto.randomUUID(), body: [{ id: 'reply', type: 'paragraph', content: [{ type: 'text', text: 'Private reply', styles: {} }] }] }
  const raw = JSON.stringify({ dirty: true, documents: [changed], sources: { [record.document.id]: { record, text: '{ unfinished source' } }, commentDrafts: { [record.document.id + ':0']: comment } })
  f.values.set(nativeKey, raw); seedRecipientPrivateCopy(copy(record), origin)
  assert.equal(f.values.get(nativeKey), raw)
})

test('source recovery including independent retained buffers takes precedence without being rewritten', t => {
  const f = storage(t)
  const existing = { ...source('Newer writing\r\n'), others: [{ ...source('Another draft'), path: 'Notes/second.md' }] }
  const raw = JSON.stringify(existing); f.values.set(sourceKey, raw)
  seedRecipientPrivateCopy(copy(), origin); assert.equal(f.values.get(sourceKey), raw)
  f.values.set(sourceKey, JSON.stringify({ ...source(), others: [existing] }))
  assert.throws(() => seedRecipientPrivateCopy(copy(), origin), { message: recipientRecoveryInvalid })
})

test('malformed and future recovery are retained byte-for-byte without constructing an owner', t => {
  const f = storage(t), record = native()
  for (const [key, raw] of [[sourceKey, '{damaged'], [sourceKey, JSON.stringify({ ...source(), futureDraft: { text: 'Keep me' } })],
    [nativeKey, JSON.stringify({ dirty: true, futureDocuments: [record] })], [legacyKey, JSON.stringify({ dirty: true, current: { ...record, version: null } })],
    [nativeKey, JSON.stringify({ dirty: true, documents: [record], bases: { [record.document.id]: { ...record, version: 'wrong' } } })]] as const) {
    f.values.clear(); f.values.set(key, raw)
    assert.throws(() => seedRecipientPrivateCopy(copy(record), origin), { message: recipientRecoveryInvalid })
    assert.deepEqual([...f.values], [[key, raw]])
  }
})

test('denied recovery persistence and foreign invitation identities never open a supposedly durable editor', t => {
  const f = storage(t); f.allow(false)
  assert.throws(() => seedRecipientPrivateCopy(copy(), origin), /Draft recovery is unavailable/)
  assert.equal(f.values.size, 0)
  f.allow(true)
  assert.throws(() => seedRecipientPrivateCopy(copy(), 'https://another.example.test'), { message: recipientRecoveryInvalid })
  assert.equal(f.values.size, 0)
})

test('an unnamed source draft cannot be replaced by a reading snapshot', t => {
  const f = storage(t), raw = JSON.stringify({ ...source('Unsaved words'), path: '', base: '', version: null })
  f.values.set(sourceKey, raw)
  assert.throws(() => seedRecipientPrivateCopy(copy(), origin), { message: recipientRecoveryInvalid })
  assert.equal(f.values.get(sourceKey), raw)
})

test('an old source snapshot cannot use an invented merge base or join live writing until whole-version review', async t => {
  const f = storage(t), old = copy(); delete old.base
  seedRecipientPrivateCopy(old, origin)
  const disk = { text: 'Current owner words\n', version: 'v2' }, calls: string[] = []
  const editor = new EditorController({ ...info, privateDraft: false, fileSync: false }, (async (method: string) => { calls.push(method); if (method === 'open') return disk; throw new Error('Unexpected ' + method) }) as Request, () => {})
  f.cleanups.push(() => editor.dispose())
  assert.equal(editor.recoveryDraft().unbased, true); assert.equal(editor.getSnapshot().dirty, true)
  await assert.rejects(editor.joinLiveText('write'), /Review the recovered shared draft/)
  assert.deepEqual(calls, [])
  await editor.reviewLiveRecovery(); const state = editor.getSnapshot()
  const expected = { documentId: state.documentId, revision: state.revision, version: disk.version }
  await assert.rejects(editor.resolveExternal('merge', expected), /no common saved version/)
  await editor.resolveExternal('local', expected)
  assert.equal(editor.recoveryDraft().text, rawSource); assert.equal(editor.recoveryDraft().base, disk.text); assert.equal(editor.recoveryDraft().unbased, undefined)
  assert.equal(editor.getSnapshot().dirty, true)
})

test('saved merge bases must match document kind, path, version and native identity', () => {
  const record = native(), valid = copy(record)
  assert.equal(validateSavedCopy(valid), valid)
  for (const base of [copy().document, { kind: 'native', record: { ...record, path: 'Notes/wrong.rove.json' } },
    { kind: 'native', record: { ...record, version: 'other' } }, { kind: 'native', record: { ...record, document: { ...record.document, id: crypto.randomUUID() } } },
    { kind: 'native', record: { ...record, document: { ...record.document, createdAt: '2025-01-01T00:00:00Z' } } }]) {
    assert.throws(() => validateSavedCopy({ ...valid, base } as RecipientSavedCopy), { message: savedCopyDamaged })
  }
})
