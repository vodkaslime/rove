import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureReusable, instantiateTemplate, reusableBlocks, sameMetadata } from '../src/shared/document-reuse.js'
import { documentLink } from '../src/shared/document-links.js'
import { validateDocument, type NoteDocument, type NoteRecord } from '../src/shared/document.js'
import { DocumentBuffer } from '../src/client/document-buffer.js'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

function fixture(): NoteDocument {
  const id = crypto.randomUUID()
  return { format: 'rove-document', schemaVersion: 1, id, title: 'Reusable document', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['work'], properties: { language: 'TypeScript', count: 3, enabled: true, provider: { retained: [null, false] } }, blocks: [
    { id: 'parent', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: id, blockId: 'child' }), content: [{ type: 'text', text: 'Child', styles: { bold: true } }] }], children: [{ id: 'child', type: 'paragraph', content: [{ type: 'text', text: 'Nested paragraph', styles: {} }] }] },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'link', href: documentLink({ documentId: id, blockId: 'parent' }), content: [{ type: 'text', text: 'Parent', styles: {} }] }]] }] } },
    { id: 'opaque', type: 'future-provider', props: { link: documentLink({ documentId: id }), calibration: [1, 5, 8], url: 'rove-asset:Notes%2Fassets%2Ffixture.png' }, content: [] },
  ] }
}

test('reusable content remaps structural references, preserves opaque fields and only captures selected roots', () => {
  const original = fixture(), before = structuredClone(original)
  const template = captureReusable(original, 'template')
  assert.notEqual(template.id, original.id); assert.equal(template.reuse, 'template')
  assert.notEqual(template.blocks[0]!.id, 'parent'); assert.notEqual(template.blocks[0]!.children![0]!.id, 'child')
  assert.deepEqual(template.blocks[2]!.props, original.blocks[2]!.props)
  assert.equal((template.blocks[0]!.content as any)[0].href, documentLink({ documentId: template.id, blockId: template.blocks[0]!.children![0]!.id }))
  assert.equal((template.blocks[1]!.content as any).rows[0].cells[0][0].href, documentLink({ documentId: template.id, blockId: template.blocks[0]!.id }))
  const fragment = captureReusable(original, 'fragment', ['parent', 'child'])
  assert.equal(fragment.blocks.length, 1); assert.equal(fragment.blocks[0]!.children!.length, 1)
  const outside = captureReusable(original, 'fragment', ['table'])
  assert.equal((outside.blocks[0]!.content as any).rows[0].cells[0][0].href, documentLink({ documentId: original.id, blockId: 'parent' }))
  const targetId = crypto.randomUUID(), inserted = reusableBlocks(fragment, targetId)
  assert.equal((inserted[0]!.content as any)[0].href, documentLink({ documentId: targetId, blockId: inserted[0]!.children![0]!.id }))
  const first = instantiateTemplate(template), second = instantiateTemplate(template)
  assert.equal(first.reuse, undefined); assert.notEqual(first.blocks[0]!.id, second.blocks[0]!.id)
  assert.deepEqual(first.tags, original.tags); assert.deepEqual(first.properties, original.properties)
  assert.deepEqual(original, before)
  assert.throws(() => captureReusable(original, 'fragment', ['missing']), /Select content/)
  assert.throws(() => validateDocument({ ...original, reuse: 'invalid' }), /Invalid Rove document/)
})

test('metadata saves through the normal queue, groups typing and undoes only metadata after later body edits', async () => {
  let saved: NoteRecord = { path: 'Notes/fixture.rove.json', version: '1', document: fixture() }, writes = 0
  const request = (async (method, args) => { assert.equal(method, 'notes.save'); assert.equal(args!.version, saved.version); saved = { ...saved, version: String(++writes + 1), document: structuredClone(args!.document) as NoteDocument }; return saved }) as Request
  const buffer = new DocumentBuffer(saved, 1, request, () => {})
  const initial = buffer.getSnapshot().current.document
  buffer.editMetadata(initial, { tags: initial.tags, properties: { ...initial.properties, language: 'Rust' } }, 'property:language')
  const next = buffer.getSnapshot().current.document
  buffer.editMetadata(next, { tags: next.tags, properties: { ...next.properties, language: 'Rust and TS' } }, 'property:language')
  buffer.update({ title: 'Later body title', blocks: [{ id: 'new', type: 'paragraph', content: [] }] })
  await buffer.flush(); assert.equal(writes, 1); assert.equal(saved.document.properties.language, 'Rust and TS')
  buffer.undoMetadata(); await buffer.flush()
  assert.equal(saved.document.properties.language, 'TypeScript'); assert.equal(saved.document.title, 'Later body title'); assert.equal(saved.document.blocks[0]!.id, 'new')
  buffer.undoMetadata(true); await buffer.flush(); assert.equal(saved.document.properties.language, 'Rust and TS')
  assert.throws(() => buffer.editMetadata(initial, { tags: [], properties: {} }), /changed elsewhere/)
  assert.throws(() => buffer.editMetadata(buffer.getSnapshot().current.document, { tags: ['x'.repeat(129)], properties: {} }), /Invalid Rove document/)
  assert.equal(sameMetadata({ tags: [], properties: { one: 1, two: 2 } }, { tags: [], properties: { two: 2, one: 1 } }), true)
})

test('metadata typing during a pending write remains dirty and external metadata invalidates old undo', async () => {
  let release!: () => void, first = true, writes = 0
  const gate = new Promise<void>(resolve => { release = resolve })
  const record = { path: 'Notes/fixture.rove.json', version: '1', document: fixture() }
  const buffer = new DocumentBuffer(record, 1, (async (_method, args) => { if (first) { first = false; await gate }; return { ...record, version: String(++writes + 1), document: structuredClone(args!.document) } }) as Request, () => {})
  buffer.editMetadata(record.document, { tags: ['first'], properties: record.document.properties })
  const work = buffer.flush(); await Promise.resolve()
  const next = buffer.getSnapshot().current.document
  buffer.editMetadata(next, { tags: ['latest'], properties: next.properties })
  release(); await work; await buffer.flush(); assert.equal(buffer.getSnapshot().dirty, false); assert.deepEqual(buffer.getSnapshot().current.document.tags, ['latest']); assert.equal(writes, 2)
  await buffer.refresh({ ...record, version: 'outside', document: { ...record.document, tags: ['outside'] } }, 2)
  assert.equal(buffer.metadataHistory().undo, false); assert.throws(() => buffer.undoMetadata(), /changed elsewhere/)
})

test('templates and fragments use ordinary guarded document files, search, lifecycle and current-version previews', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-reuse-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const source = await repo.create('Source', fixture()), sourceBytes = await readFile(join(root, source.path), 'utf8')
  const template = await repo.create('Reusable starter', { ...captureReusable(source.document, 'template'), providerData: { retained: true } })
  const fragment = await repo.create('Small fragment', captureReusable(source.document, 'fragment', ['parent']))
  assert.deepEqual((await repo.open(template.path)).document.properties, source.document.properties)
  assert.deepEqual((await repo.open(template.path)).document['providerData' as keyof NoteDocument], { retained: true })
  assert.deepEqual((await repo.search({ reuse: 'template' })).notes.map(note => note.id), [template.document.id])
  assert.deepEqual((await repo.search({ reuse: 'fragment' })).notes.map(note => note.id), [fragment.document.id])
  assert.equal((await repo.search({ property: 'count', propertyValue: '3' })).total, 3)
  assert.equal((await repo.search({ property: 'enabled', propertyValue: 'false' })).total, 0)
  assert.equal((await repo.search({ text: 'TypeScript' })).total, 3)
  const info: EditorInfo = { name: 'reuse', workspaceId: 'one', root, maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
  const request = (async (method, args) => {
    if (method === 'notes.list') return repo.list()
    if (method === 'notes.open') return repo.open(args!.path as string)
    if (method === 'notes.resolveLink') return repo.resolveLink(args!.id as string)
    if (method === 'notes.create') return repo.create(args!.title as string, args!.document, args!.folder as string)
    if (method === 'notes.save') return repo.save(args!.path as string, args!.document, args!.version as string)
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request); t.after(() => notes.dispose())
  await notes.open(source.path)
  const originalId = notes.getSnapshot().current!.document.id
  await notes.saveReusable(originalId, 'fragment', 'Saved through session', ['table'])
  assert.equal(notes.getSnapshot().current!.document.id, originalId)
  await notes.useTemplate(template.document.id, template.version, 'Created from template')
  const created = notes.getSnapshot().current!
  assert.equal(created.document.reuse, undefined); assert.notEqual(created.document.blocks[0]!.id, template.document.blocks[0]!.id)
  assert.deepEqual(created.document.properties, template.document.properties)
  assert.equal(await readFile(join(root, source.path), 'utf8'), sourceBytes)
  const changed = await repo.save(template.path, { ...template.document, title: 'Changed template' }, template.version)
  await assert.rejects(notes.useTemplate(template.document.id, template.version, 'Stale'), /changed/)
  const moved = await repo.relocate(changed.path, changed.version, 'Notes/moved-template.rove.json')
  assert.equal((await repo.search({ reuse: 'template' })).notes[0]!.path, moved.path)
  await repo.trashDocument(moved.path, moved.version)
  assert.equal((await repo.search({ reuse: 'template' })).total, 0)
  const trash = await repo.trash(); await repo.restoreTrash(trash.entries[0]!.key, trash.entries[0]!.version)
  assert.equal((await repo.search({ reuse: 'template' })).total, 1)
})
