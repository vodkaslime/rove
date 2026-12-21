import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentSession } from '../src/client/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { NoteRecord } from '../src/shared/document.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const info: EditorInfo = { name: 'documents', workspaceId: 'one', root: '/workspace', maxBytes: 1048576,
  settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
const sleep = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds))

test('document files preserve blocks, guard outside writes, keep history and publish original attachment bytes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-documents-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  let note = await repo.create('My document')
  assert.equal(JSON.parse(await readFile(join(root, note.path), 'utf8')).document, undefined)
  assert.equal((await repo.list()).notes[0]?.title, 'My document')
  const custom = { id: 'preserve-extension', type: 'future-module-block', props: { provider: 'test', data: { values: [1, 2, 3] } }, content: [] }
  note = await repo.save(note.path, { ...note.document, blocks: [...note.document.blocks, custom] }, note.version)
  assert.deepEqual((await repo.open(note.path)).document.blocks.at(-1), custom)
  await writeFile(join(root, note.path), JSON.stringify({ ...note.document, title: 'External writer' }))
  await assert.rejects(repo.save(note.path, note.document, note.version), /changed outside/)
  assert.equal((await repo.open(note.path)).document.title, 'External writer')
  await assert.rejects(repo.open('../outside.rove.json'), /inside this workspace/)
  await symlink(tmpdir(), join(root, 'escape'))
  await assert.rejects(repo.open('escape/anything.rove.json'), /inside this workspace/)
  const bytes = Uint8Array.from([0, 1, 2, 0xff, 0x89, 0x50])
  const ref = await runtime.ctx.attachments.saveFile({ data: bytes, name: 'fixture.png' })
  const asset = await repo.importAsset(ref, 'image/png')
  assert.deepEqual(new Uint8Array(await readFile(join(root, asset.path))), bytes)
  const first = await repo.asset(asset.path, 0, 3), second = await repo.asset(asset.path, 3, 3)
  assert.deepEqual(new Uint8Array(Buffer.concat([Buffer.from(first.data, 'base64'), Buffer.from(second.data, 'base64')])), bytes)
  assert.equal((await repo.importAsset(ref, 'image/png')).path, asset.path)
  await writeFile(join(root, asset.path), new Uint8Array(bytes.length).fill(42))
  await assert.rejects(repo.importAsset(ref, 'image/png'), /attachment has changed/)
  await assert.rejects(repo.asset('Notes/assets/../../' + note.path, 0, 100), /Invalid attachment path/)
  const copy = await repo.create('A separate copy', note.document)
  assert.notEqual(copy.document.id, note.document.id)
  assert.deepEqual(copy.document.blocks, note.document.blocks)
  assert.equal((await repo.open(note.path)).document.title, 'External writer')
})

test('an unreadable disk file keeps its recovered document editable and permits a separate copy', async t => {
  const pending: NoteRecord = { path: 'Notes/missing.rove.json', version: 'previous', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Recovered words', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), blocks: [{ id: 'one', type: 'paragraph', content: [{ type: 'text', text: 'Keep every word', styles: {} }] }], tags: [], properties: {} } }
  const key = 'rove.documents.pending.v1.one:documents'
  const storage = new Map([[key, JSON.stringify({ current: pending, dirty: true })]])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  let savedCopy: NoteRecord | undefined
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.list') return { notes: [], errors: [] }
    if (method === 'notes.open') throw new Error('The document no longer exists.')
    if (method === 'notes.create') { savedCopy = { path: 'Notes/copy.rove.json', version: 'new', document: { ...args!.document as NoteRecord['document'], id: crypto.randomUUID(), title: args!.title as string } }; return savedCopy }
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request)
  t.after(async () => { await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await notes.initialize()
  assert.equal(notes.getSnapshot().current?.document.title, 'Recovered words')
  assert.equal(notes.getSnapshot().conflict, true)
  assert.equal(notes.getSnapshot().dirty, true)
  assert.equal(notes.getSnapshot().durable, true)
  notes.update({ title: 'Still editable' })
  await notes.saveCopy('Recovered copy')
  assert.equal(savedCopy?.document.title, 'Recovered copy')
  assert.deepEqual(savedCopy?.document.blocks, pending.document.blocks)
  assert.equal(notes.getSnapshot().dirty, false)
  assert.equal(notes.getSnapshot().conflict, false)
})

test('storage failures and a late navigation response cannot discard newer typing', async t => {
  const saved: NoteRecord = { path: 'Notes/first.rove.json', version: 'v1', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'First', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), blocks: [], tags: [], properties: {} } }
  let completeOpen: ((value: NoteRecord) => void) | undefined
  const request = (async (method: string) => {
    if (method === 'notes.list') return { notes: [], errors: [] }
    if (method === 'notes.create') return saved
    if (method === 'notes.open') return new Promise<NoteRecord>(resolve => { completeOpen = resolve })
    if (method === 'notes.save') throw new Error('Storage is unavailable.')
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request)
  t.after(() => notes.dispose())
  await notes.create('First')
  const opening = notes.open('Notes/second.rove.json')
  await sleep(0)
  notes.update({ title: 'Do not discard this typing' })
  assert.equal(notes.getSnapshot().durable, false)
  completeOpen!({ ...saved, path: 'Notes/second.rove.json', document: { ...saved.document, id: crypto.randomUUID(), title: 'Second' } })
  await opening
  assert.equal(notes.getSnapshot().current?.document.title, 'Second')
  assert.equal(notes.document(saved.document.id)?.current.document.title, 'Do not discard this typing')
  await notes.flush(saved.document.id)
  assert.equal(notes.document(saved.document.id)?.dirty, true)
  assert.equal(notes.recoveryDraft().documents?.[0]?.document.title, 'Do not discard this typing')
})

test('typing autosaves actual records and keeps edits made during a pending write', async t => {
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const created: NoteRecord = { path: 'Notes/note.rove.json', version: 'v1', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Untitled', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), blocks: [{ id: 'paragraph', type: 'paragraph', content: [] }], tags: [], properties: {} } }
  let disk = structuredClone(created), writes = 0, finish: (() => void) | undefined
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.create') return structuredClone(disk)
    if (method === 'notes.list') return { notes: [], errors: [] }
    if (method === 'notes.save') {
      const captured = structuredClone(args!.document) as NoteRecord['document']; writes++
      if (writes === 1) await new Promise<void>(resolve => { finish = resolve })
      disk = { ...disk, version: 'v' + (writes + 1), document: captured }; return structuredClone(disk)
    }
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request)
  t.after(async () => { finish?.(); await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await notes.create('Untitled')
  notes.update({ title: 'First automatic write' })
  await sleep(500); assert.equal(writes, 1)
  notes.update({ title: 'Typed while saving' })
  finish!(); await notes.flush()
  assert.equal(disk.document.title, 'Typed while saving')
  assert.equal(notes.getSnapshot().dirty, false)
  assert.equal(writes, 2)
})

test('a saved echo retains unchanged block identities and accepts authoritative metadata and changed blocks', async t => {
  const created: NoteRecord = { path: 'Notes/note.rove.json', version: 'v1', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Initial', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), blocks: [], tags: [], properties: {} } }
  let writes = 0, returned: NoteRecord | undefined
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.create') return structuredClone(created)
    if (method === 'notes.list') return { notes: [], errors: [] }
    if (method === 'notes.save') {
      const document = structuredClone(args!.document) as NoteRecord['document']; writes++
      document.title = 'Server title'; document.updatedAt = '2026-12-14T00:00:00Z'
      if (writes === 2) document.blocks = [{ id: 'server', type: 'paragraph', props: { retained: 'Returned data' }, content: [] }]
      returned = { path: created.path, version: 'v' + (writes + 1), document }; return returned
    }
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request); t.after(() => notes.dispose())
  await notes.create('Initial')
  const submitted = [{ id: 'one', type: 'paragraph', content: [{ type: 'text', text: 'Words', styles: {} }] }]
  notes.update({ blocks: submitted }); await notes.flush()
  const state = notes.document(created.document.id)!
  assert.equal(state.current.document.blocks, submitted)
  assert.equal(state.current.document.title, 'Server title')
  assert.equal(state.current.document.updatedAt, '2026-12-14T00:00:00Z')
  assert.equal(state.current.version, 'v2'); assert.equal(state.base, returned)
  assert.deepEqual(state.current.document, returned!.document)
  notes.update({ title: 'Another edit' }); await notes.flush()
  assert.equal(notes.getSnapshot().current!.document.blocks, returned!.document.blocks)
  assert.deepEqual(notes.getSnapshot().current!.document.blocks, [{ id: 'server', type: 'paragraph', props: { retained: 'Returned data' }, content: [] }])
  assert.equal(notes.getSnapshot().current!.version, 'v3')
})

test('converted content stages local files through the original attachment owner before applying and blocks cleanup while pending', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-converted-assets-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const record = await repo.create('Unchanged source'), before = await readFile(join(root, record.path), 'utf8')
  const url = 'rove-file:media%2Fnote.txt', content = { ...record.document, blocks: [{ id: 'file', type: 'file', props: { url, name: 'note.txt' } }] }
  let release!: () => void, started!: () => void
  const gate = new Promise<void>(resolve => { release = resolve }), entered = new Promise<void>(resolve => { started = resolve })
  const notes = new DocumentSession(info, (async (method, args) => {
    if (method === 'notes.importAsset') return repo.importAsset(args!.ref as Parameters<typeof repo.importAsset>[0], String(args!.mediaType), String(args!.folder))
    throw new Error(method)
  }) as Request, async file => { started(); await gate; return runtime.ctx.attachments.saveFile({ data: new Uint8Array(await file.arrayBuffer()), name: file.name }) })
  t.after(async () => { release(); await notes.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }); Reflect.deleteProperty(globalThis, 'localStorage') })
  let applied = false
  const work = notes.withImportedDocument(content, new Map([[url, new File(['Preserve these bytes.'], 'note.txt', { type: 'text/plain' })]]), converted => {
    applied = true
    assert.ok(notes.editingAttachments().errors.some(error => error.message.includes('imports are still pending')))
    assert.match(String(converted.blocks[0]!.props!.url), /^rove-asset:/)
    assert.deepEqual(converted.properties, content.properties)
    return converted
  })
  await entered; assert.equal(applied, false); assert.throws(() => notes.holdAttachments(), /Wait/)
  release(); const converted = await work
  assert.equal(applied, true); assert.equal(notes.editingAttachments().errors.length, 0)
  const path = decodeURIComponent(String(converted.blocks[0]!.props!.url).slice('rove-asset:'.length).split('#')[0]!)
  assert.equal(await readFile(join(root, path), 'utf8'), 'Preserve these bytes.')
  assert.equal(content.blocks[0]!.props.url, url); assert.equal(await readFile(join(root, record.path), 'utf8'), before)
  const unlock = notes.holdAttachments(); await assert.rejects(notes.withImportedDocument(content, new Map(), () => {}), /Wait/); unlock()
})

test('stopping an editor during converted-content upload withdraws insertion before managed import', async t => {
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } })
  let release!: () => void, started!: () => void, applied = false, imports = 0
  const gate = new Promise<void>(resolve => { release = resolve }), entered = new Promise<void>(resolve => { started = resolve })
  const notes = new DocumentSession(info, (async () => { imports++; throw new Error('Unexpected managed import') }) as Request, async () => {
    started(); await gate; return {} as Awaited<ReturnType<import('../src/client/documents.js').UploadAttachment>>
  })
  t.after(async () => { release(); await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const now = new Date().toISOString(), content = { format: 'rove-document' as const, schemaVersion: 1 as const, id: crypto.randomUUID(), title: 'Copy', createdAt: now, updatedAt: now, blocks: [], tags: [], properties: {} }
  const work = notes.withImportedDocument(content, new Map([['rove-file:media%2Fnote.txt', new File(['Pending'], 'note.txt')]]), () => { applied = true })
  await entered; const stopped = notes.dispose(); release()
  await assert.rejects(work, /stopped/); await stopped
  assert.equal(applied, false); assert.equal(imports, 0)
})
