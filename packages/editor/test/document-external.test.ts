import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mergeDocuments } from '../src/shared/document-merge.js'
import { documentText, type NoteDocument, type NoteRecord } from '../src/shared/document.js'
import { DocumentBuffer } from '../src/client/document-buffer.js'
import type { Request } from '../src/client/controller.js'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

const paragraph = (id: string, text: string) => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
const original = (): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Shared writing', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [paragraph('a', 'alpha beta gamma'), paragraph('b', 'Second paragraph'), paragraph('c', 'Third paragraph')] })
test('three-way document merging combines independent text, formatting, metadata, movement and opaque block data', () => {
  const base = original(), mine = structuredClone(base), disk = structuredClone(base)
  mine.blocks[0] = paragraph('a', 'ALPHA beta gamma'); disk.blocks[0] = paragraph('a', 'alpha beta GAMMA')
  mine.blocks[0]!.props = { backgroundColor: 'yellow' }; disk.blocks[0]!.props = { textColor: 'red' }
  mine.blocks = [mine.blocks[1]!, mine.blocks[0]!, mine.blocks[2]!]
  disk.blocks[1] = paragraph('b', 'Externally improved second paragraph')
  mine.tags.push('local'); disk.properties.owner = 'external'
  disk.blocks.push({ id: 'custom', type: 'future-chart', props: { source: { nested: [1, 2, 3] } } })
  const saved = JSON.stringify([base, mine, disk]), result = mergeDocuments(base, mine, disk)
  assert.equal(result.unresolved, 0); assert.equal(documentText(result.document.blocks).includes('ALPHA beta GAMMA'), true)
  assert.deepEqual(result.document.blocks.map(block => block.id), ['b', 'a', 'c', 'custom'])
  assert.deepEqual(result.document.blocks[1]!.props, { backgroundColor: 'yellow', textColor: 'red' })
  assert.deepEqual(result.document.blocks[3], disk.blocks[3]); assert.deepEqual(result.document.tags, ['local']); assert.equal(result.document.properties.owner, 'external')
  assert.equal(JSON.stringify([base, mine, disk]), saved)
})
test('overlapping text and deletion/edit conflicts require explicit choices and never insert textual conflict markers', () => {
  const base = original(), mine = structuredClone(base), disk = structuredClone(base)
  mine.blocks[0] = paragraph('a', 'My wording'); disk.blocks[0] = paragraph('a', 'Outside wording')
  mine.blocks.splice(1, 1); disk.blocks[1] = paragraph('b', 'Keep this changed block')
  const preview = mergeDocuments(base, mine, disk)
  assert.equal(preview.unresolved, 2)
  const choices = Object.fromEntries(preview.conflicts.map(row => [row.id, 'disk' as const]))
  const accepted = mergeDocuments(base, mine, disk, choices)
  assert.equal(accepted.unresolved, 0); assert.match(documentText(accepted.document.blocks), /Outside wording/); assert.match(documentText(accepted.document.blocks), /Keep this changed block/)
  assert.doesNotMatch(JSON.stringify(accepted.document), /<<<<<<<|=======|>>>>>>>/)
})
test('conflicting block orders and parent cycles remain explicit while retaining independently added content', () => {
  const base = original(), mine = structuredClone(base), disk = structuredClone(base)
  mine.blocks = [mine.blocks[1]!, mine.blocks[0]!, mine.blocks[2]!, paragraph('mine', 'Local addition')]
  disk.blocks = [disk.blocks[0]!, disk.blocks[2]!, disk.blocks[1]!, paragraph('disk', 'External addition')]
  const preview = mergeDocuments(base, mine, disk)
  assert.ok(preview.conflicts.some(row => row.path[0] === 'order'))
  const chosen = mergeDocuments(base, mine, disk, Object.fromEntries(preview.conflicts.map(row => [row.id, 'local' as const])))
  assert.deepEqual(new Set(chosen.document.blocks.map(block => block.id)), new Set(['a', 'b', 'c', 'mine', 'disk']))
  const left = structuredClone(base), right = structuredClone(base)
  left.blocks = [{ ...left.blocks[1]!, children: [left.blocks[0]!] }, left.blocks[2]!]
  right.blocks = [{ ...right.blocks[0]!, children: [right.blocks[1]!] }, right.blocks[2]!]
  const cycle = mergeDocuments(base, left, right)
  assert.ok(cycle.conflicts.some(row => row.path[0] === 'structure'))
  const resolved = mergeDocuments(base, left, right, Object.fromEntries(cycle.conflicts.map(row => [row.id, 'disk' as const])))
  assert.equal(resolved.unresolved, 0); assert.equal(resolved.document.blocks[0]!.children?.[0]?.id, 'b')
})
test('opaque identities and URLs are atomic; legacy drafts require a whole-document choice', () => {
  const base = original(), mine = structuredClone(base), disk = structuredClone(base)
  base.blocks[0]!.props = { url: 'https://example.com/a.png' }; mine.blocks[0]!.props = { url: 'https://other.com/a.png' }; disk.blocks[0]!.props = { url: 'https://example.com/b.png' }
  assert.equal(mergeDocuments(base, mine, disk).unresolved, 1)
  const legacy = mergeDocuments(undefined, mine, disk); assert.equal(legacy.unresolved, 1)
  assert.deepEqual(mergeDocuments(undefined, mine, disk, { '["document"]': 'disk' }).document, disk)
  assert.throws(() => mergeDocuments(base, mine, { ...disk, id: crypto.randomUUID() }), /identity changed/)
})

test('a block conversion concurrent with another content edit requires a coherent complete block choice', () => {
  const base = original(), mine = structuredClone(base), disk = structuredClone(base)
  mine.blocks[0] = { id: 'a', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'My table', styles: {} }]] }] } }
  disk.blocks[0] = paragraph('a', 'A different paragraph')
  const preview = mergeDocuments(base, mine, disk)
  assert.equal(preview.unresolved, 1); assert.deepEqual(preview.conflicts[0]!.path, ['blocks', 'a', 'data'])
  for (const side of ['local', 'disk'] as const) {
    const accepted = mergeDocuments(base, mine, disk, { [preview.conflicts[0]!.id]: side })
    assert.equal(accepted.unresolved, 0); assert.deepEqual(accepted.document.blocks[0], side === 'local' ? mine.blocks[0] : disk.blocks[0])
  }
})

function bufferFixture() {
  let disk: NoteRecord = { path: 'Notes/shared.rove.json', version: 'v1', document: original() }, version = 1
  let readGate: Promise<void> | undefined
  const request = (async (method, args) => {
    if (method === 'notes.open') { await readGate; return structuredClone(disk) }
    if (method === 'notes.save') {
      assert.equal(args!.version, disk.version)
      disk = { ...disk, version: 'v' + ++version, document: structuredClone(args!.document) as NoteDocument }; return structuredClone(disk)
    }
    throw new Error(method)
  }) as Request
  const buffer = new DocumentBuffer(structuredClone(disk), 1, request, () => {})
  return { buffer, read: () => disk, outside: (document: NoteDocument) => { disk = { ...disk, version: 'outside-' + ++version, document }; return structuredClone(disk) }, gate: (value?: Promise<void>) => { readGate = value } }
}
test('external observation refreshes clean buffers, retains local drafts, guards merge previews and supports complete merge undo', async t => {
  const f = bufferFixture(), buffer = f.buffer; t.after(() => buffer.dispose())
  const external = f.outside({ ...f.read().document, title: 'Outside title' })
  buffer.observe({ path: external.path, version: 'v1', record: external })
  assert.equal(buffer.getSnapshot().current.document.title, 'Outside title'); assert.equal(buffer.getSnapshot().dirty, false); assert.equal(buffer.getSnapshot().epoch, 1)
  buffer.update({ blocks: [paragraph('a', 'My writing'), ...external.document.blocks.slice(1)] })
  const disk = f.outside({ ...external.document, properties: { category: 'External property' } }), local = buffer.getSnapshot().current.document
  buffer.observe({ path: disk.path, version: external.version, record: disk })
  assert.equal(buffer.getSnapshot().conflict, true); assert.deepEqual(buffer.getSnapshot().current.document, local)
  const expected = { revision: buffer.getSnapshot().revision, version: external.version, diskVersion: disk.version }
  await buffer.merge({}, expected); await buffer.flush()
  assert.equal(f.read().document.properties.category, 'External property'); assert.match(documentText(f.read().document.blocks), /My writing/)
  buffer.undoMerge(); await buffer.flush(); assert.deepEqual(f.read().document, local)
  await assert.rejects(buffer.merge({}, expected), /Refresh the comparison/)
})
test('late observations and disk writes cannot replace newer typing or bless a stale merge preview', async t => {
  const f = bufferFixture(), buffer = f.buffer; let release!: () => void
  t.after(async () => { release?.(); buffer.retire() })
  const before = buffer.getSnapshot().current
  buffer.update({ title: 'My title' })
  const disk = f.outside({ ...before.document, properties: { external: true } })
  buffer.observe({ path: disk.path, version: before.version, record: disk })
  const expected = { revision: buffer.getSnapshot().revision, version: before.version, diskVersion: disk.version }
  f.gate(new Promise(resolve => { release = resolve }))
  const merging = assert.rejects(buffer.merge({}, expected), /Refresh the comparison/)
  buffer.update({ title: 'Typed during merge' }); release(); await merging
  assert.equal(buffer.getSnapshot().current.document.title, 'Typed during merge'); assert.equal(f.read().document.title, before.document.title)
  f.gate(); const changed = f.outside({ ...disk.document, title: 'A third version' })
  await assert.rejects(buffer.merge({}, { ...expected, revision: buffer.getSnapshot().revision }), /changed again/)
  assert.equal(buffer.getSnapshot().external?.version, changed.version)
  buffer.observe({ path: disk.path, version: 'not-current', record: changed }); assert.equal(buffer.getSnapshot().current.document.title, 'Typed during merge')
  buffer.observe({ path: disk.path, version: before.version, error: 'The disk document is missing. Your version is retained.' })
  assert.equal(buffer.getSnapshot().conflict, true); assert.equal(buffer.getSnapshot().dirty, true)
})

test('an invalid combined editor schema is rejected before publishing or saving a merged document', async t => {
  const f = bufferFixture(), buffer = f.buffer; t.after(() => buffer.retire())
  const before = buffer.getSnapshot().current
  buffer.update({ title: 'My title' })
  const external = f.outside({ ...before.document, properties: { owner: 'outside' } })
  buffer.observe({ path: before.path, version: before.version, record: external })
  const local = buffer.getSnapshot(), expected = { revision: local.revision, version: before.version, diskVersion: external.version }
  await assert.rejects(buffer.merge({}, expected, () => { throw new Error('Invalid combined schema') }), /Invalid combined schema/)
  assert.deepEqual(buffer.getSnapshot().current, local.current)
  assert.deepEqual(buffer.getSnapshot().base, local.base)
  assert.deepEqual(buffer.getSnapshot().external, external)
  assert.equal(buffer.getSnapshot().conflict, true); assert.equal(buffer.getSnapshot().revision, local.revision)
  await buffer.flush(); assert.deepEqual(f.read(), external)
})
test('provider-backed observation detects outside changes, unreadable files and missing documents without writing or escaping the workspace', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-external-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root), record = await repository.create('Observed')
  const requested = [{ path: record.path, version: record.version }]
  assert.deepEqual(await repository.observe(requested), requested)
  const bytes = JSON.stringify({ ...record.document, title: 'Another editor' }); await writeFile(join(root, record.path), bytes)
  assert.equal((await repository.observe(requested))[0]?.record?.document.title, 'Another editor')
  assert.equal(await readFile(join(root, record.path), 'utf8'), bytes)
  await writeFile(join(root, record.path), '{ broken')
  assert.match((await repository.observe(requested))[0]!.error!, /could not be read/)
  await rm(join(root, record.path)); assert.match((await repository.observe(requested))[0]!.error!, /missing/)
  assert.match((await repository.observe([{ path: '../outside.rove.json', version: 'v1' }]))[0]!.error!, /could not be read/)
  await assert.rejects(repository.observe(Array.from({ length: 25 }, () => requested[0]!)), /Invalid document observation/)
})
