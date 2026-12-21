import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentIndex } from '../src/host/library-index.js'
import { DocumentSession } from '../src/client/documents.js'
import { compareDocuments, documentOutline } from '../src/shared/library.js'
import { documentText, type NoteDocument, type NoteRecord } from '../src/shared/document.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

const document = (title: string): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z', blocks: [], tags: [], properties: {} })

test('full-text search indexes complete files, paginates, filters and reindexes external changes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-library-index-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
  await mkdir(join(root, 'Notes', 'Writing'), { recursive: true })
  const fixture = { ...document('Search target'), tags: ['Linux'], blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'preface '.repeat(500) + '中文全文 needle beyond excerpt', styles: { bold: true } }] }] }
  await writeFile(join(root, 'Notes/Writing/target.rove.json'), JSON.stringify(fixture))
  for (let i = 0; i < 3; i++) await writeFile(join(root, `Notes/other-${i}.rove.json`), JSON.stringify({ ...document('Other ' + i), blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'needle another document', styles: {} }] }] }))
  let reads = 0
  const index = new DocumentIndex(runtime.ctx.fs, path => runtime.ctx.fs.resolve(path, { cwd: root }), async path => { reads++; return repo.open(path) })
  const matches = await index.search({ text: '中文全文 "beyond excerpt"', tag: 'linux', folder: 'Notes/Writing', updatedAfter: '2026-12-09', updatedBefore: '2026-12-11' })
  assert.equal(matches.total, 1); assert.match(matches.notes[0]!.excerpt, /中文全文 needle beyond excerpt/)
  assert.equal(reads, 4)
  const first = await index.search({ text: 'needle', offset: 0, limit: 2 }), second = await index.search({ text: 'needle', offset: 2, limit: 2 })
  assert.equal(first.total, 4); assert.equal(new Set([...first.notes, ...second.notes].map(note => note.id)).size, 4)
  assert.equal(reads, 4, 'unchanged note versions reuse the full-text index')
  const orderedIds = [...first.notes, ...second.notes].map(note => note.id).reverse()
  const ordered = await index.search({ text: 'needle', documentIds: orderedIds, order: 'given', offset: 1, limit: 1 })
  assert.equal(ordered.total, 4); assert.equal(ordered.notes[0]!.id, orderedIds[1])
  assert.equal((await index.search({ text: 'needle', documentIds: [] })).total, 0)
  assert.equal((await index.search({ text: 'bold' })).total, 0, 'style protocol fields are not document text')
  await writeFile(join(root, 'Notes/Writing/target.rove.json'), JSON.stringify({ ...fixture, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'externally replaced contents', styles: {} }] }] }))
  assert.equal((await index.search({ text: 'needle' })).total, 3)
  assert.equal((await index.search({ text: 'externally replaced' })).total, 1)
  assert.equal(reads, 5)
  await rename(join(root, 'Notes/Writing/target.rove.json'), join(root, 'Notes/renamed.rove.json'))
  assert.equal((await index.search({ text: 'externally replaced' })).notes[0]?.path, 'Notes/renamed.rove.json')
  await rm(join(root, 'Notes/renamed.rove.json'))
  assert.equal((await index.search({ text: 'externally replaced' })).total, 0)
  await writeFile(join(root, 'Notes/broken.rove.json'), '{invalid')
  await symlink(tmpdir(), join(root, 'Notes/outside'))
  const result = await repo.search({ text: 'needle' })
  assert.equal(result.total, 3)
  assert.ok(result.errors.some(error => error.path === 'Notes/broken.rove.json'))
  assert.ok(result.errors.some(error => error.path === 'Notes/outside'))
  await assert.rejects(index.search({ limit: 201 }), /search page/)
  await assert.rejects(index.search({ updatedAfter: 'yesterday' }), /ISO date/)
  await assert.rejects(index.search({ updatedAfter: '2026-02-30' }), /ISO date/)
})

test('history restores exact blocks and formatting while retaining both displaced and outside versions', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-library-history-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
  let note = await repo.create('Original title')
  note = await repo.save(note.path, { ...note.document, tags: ['reference'], blocks: [{ id: 'stable', type: 'paragraph', content: [{ type: 'text', text: 'Original words', styles: { bold: true } }] }] }, note.version)
  const original = structuredClone(note.document)
  note = await repo.save(note.path, { ...note.document, title: 'New title', blocks: [{ id: 'stable', type: 'paragraph', content: [{ type: 'text', text: 'New words', styles: { italic: true } }] }] }, note.version)
  const history = await repo.history(note.path)
  const chosen = history.entries.find(entry => entry.excerpt === 'Original words')!
  assert.ok(chosen)
  const preview = await repo.historyRevision(note.path, chosen.key)
  assert.deepEqual(preview.document, original)
  const difference = compareDocuments(preview.document, note.document)
  assert.equal(difference.blocks[0]?.kind, 'changed'); assert.equal(difference.metadata[0]?.name, 'title')
  const restored = await repo.restoreRevision(note.path, chosen.key, chosen.version, note.version)
  assert.equal(restored.document.title, 'Original title')
  assert.deepEqual(restored.document.blocks, original.blocks)
  assert.ok((await repo.history(note.path)).entries.some(entry => entry.title === 'New title'))
  await assert.rejects(repo.restoreRevision(note.path, chosen.key, chosen.version, note.version), /changed outside/)
  const historyPath = join(root, '.rove/documents/history', note.document.id, chosen.key + '.json')
  await writeFile(historyPath, JSON.stringify({ ...original, title: 'Changed history file' }))
  await assert.rejects(repo.restoreRevision(note.path, chosen.key, chosen.version, restored.version), /history revision changed/)
  assert.equal(JSON.parse(await readFile(join(root, note.path), 'utf8')).title, 'Original title')
})

test('document navigation restores favorites and cursor without losing a background draft after a blocked save', async t => {
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const info: EditorInfo = { name: 'library', workspaceId: 'test', root: '/workspace', maxBytes: 1e6, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
  const a: NoteRecord = { path: 'Notes/a.rove.json', version: 'a', document: document('Alpha') }, b: NoteRecord = { path: 'Notes/b.rove.json', version: 'b', document: document('Beta') }
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.list') return { notes: [a, b].map(record => ({ id: record.document.id, title: record.document.title, path: record.path, updatedAt: record.document.updatedAt, tags: [], excerpt: '' })), errors: [] }
    if (method === 'notes.open') return structuredClone(args!.path === a.path ? a : b)
    if (method === 'notes.save') throw new Error('Storage unavailable')
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request)
  let restarted: DocumentSession | undefined
  t.after(async () => { await notes.dispose(); await restarted?.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await notes.initialize(); notes.toggleFavorite(a.document.id); await notes.open(b.path)
  await notes.travel(-1); assert.equal(notes.getSnapshot().current?.document.id, a.document.id)
  assert.equal(notes.canTravel(1), true)
  await notes.dispose()
  restarted = new DocumentSession(info, request); await restarted.initialize()
  assert.equal(restarted.getSnapshot().current?.document.id, a.document.id)
  assert.deepEqual(restarted.getSnapshot().navigation.favorites, [a.document.id])
  await restarted.travel(1); assert.equal(restarted.getSnapshot().current?.document.id, b.document.id)
  const cursor = restarted.getSnapshot().navigation.cursor
  restarted.update({ title: 'Pending edit' })
  await restarted.flush()
  await restarted.travel(-1)
  assert.equal(restarted.getSnapshot().navigation.cursor, cursor - 1)
  assert.equal(restarted.document(b.document.id)?.current.document.title, 'Pending edit')
  assert.equal(restarted.document(b.document.id)?.dirty, true)
  assert.equal(restarted.recoveryDraft().documents?.[0]?.document.title, 'Pending edit')
})

test('outline and block differences preserve structure without inventing moves after an insertion', () => {
  const first = document('Before')
  first.blocks = [{ id: 'heading', type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'Section', styles: {} }], children: [{ id: 'nested', type: 'heading', props: { level: 3 }, content: [{ type: 'text', text: 'Nested', styles: {} }] }] }, { id: 'after', type: 'paragraph', content: [] }]
  assert.deepEqual(documentOutline(first.blocks), [{ id: 'heading', title: 'Section', level: 2 }, { id: 'nested', title: 'Nested', level: 3 }])
  const next = structuredClone(first); next.blocks.unshift({ id: 'new', type: 'paragraph', content: [] })
  assert.deepEqual(compareDocuments(first, next).blocks.map(block => block.kind), ['added'])
  next.blocks[1]!.props!.textColor = 'red'
  assert.equal(compareDocuments(first, next).blocks.find(block => block.id === 'heading')?.kind, 'changed')
  assert.equal(documentText([{ id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'one', styles: { bold: true } }], [{ type: 'text', text: 'two', styles: {} }]] }] } }]), 'one\ttwo')
})

test('a historical restore rejects a stale local preview and retains typing made during its write', async t => {
  const info: EditorInfo = { name: 'restore-race', workspaceId: 'test', root: '/workspace', maxBytes: 1e6, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
  let disk: NoteRecord = { path: 'Notes/one.rove.json', version: 'first', document: document('First') }, saves = 0
  let release: (() => void) | undefined
  const old = { key: 'a'.repeat(64), version: 'history', title: 'Earlier', updatedAt: disk.document.updatedAt, excerpt: '', document: { ...disk.document, title: 'Earlier' } }
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.list') return { notes: [], errors: [] }
    if (method === 'notes.create') return structuredClone(disk)
    if (method === 'notes.restoreRevision') {
      await new Promise<void>(resolve => { release = resolve })
      disk = { ...disk, version: 'restored', document: old.document }; return structuredClone(disk)
    }
    if (method === 'notes.save') { saves++; disk = { ...disk, version: 'saved', document: args!.document as NoteDocument }; return structuredClone(disk) }
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request)
  t.after(async () => { release?.(); await notes.dispose() })
  await notes.create('First')
  const expected = { documentId: disk.document.id, version: disk.version, revision: notes.getSnapshot().revision }
  notes.update({ title: 'Changed locally' })
  await assert.rejects(notes.restoreRevision(old, expected), /Preview the historical version again/)
  await notes.flush()
  const snapshot = notes.getSnapshot()
  const restoring = notes.restoreRevision(old, { documentId: disk.document.id, version: disk.version, revision: snapshot.revision })
  await new Promise(resolve => setTimeout(resolve, 0))
  notes.update({ title: 'Typed during restore' })
  await notes.flush(); assert.equal(saves, 1, 'autosave cannot race a restore')
  release!(); await restoring
  assert.equal(disk.document.title, 'Earlier')
  assert.equal(notes.getSnapshot().current?.document.title, 'Typed during restore')
  assert.equal(notes.getSnapshot().dirty, true)
  assert.match(notes.getSnapshot().error, /Review it before saving/)
  await notes.flush(); assert.equal(disk.document.title, 'Typed during restore')
})
