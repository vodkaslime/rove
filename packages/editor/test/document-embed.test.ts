import test from 'node:test'
import assert from 'node:assert/strict'
import { createContentReference, readContentReference, referenceBlocks, referenceSnapshotBlocks, resolveContentReference } from '../src/shared/document-embed.js'
import { documentReferences } from '../src/shared/document-links.js'
import { documentAssetUrls } from '../src/shared/document-portability.js'
import { documentText, type DocumentBlock, type NoteRecord } from '../src/shared/document.js'
import { DocumentReferenceSource } from '../src/client/document-reference-source.js'
import type { DocumentSession } from '../src/client/documents.js'

const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: { bold: true } }] })
const note = (): NoteRecord => ({ path: 'Notes/source.rove.json', version: '1', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Source',
  createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [
    { ...paragraph('heading', 'Section'), type: 'heading', props: { level: 2 } }, paragraph('first', 'Original paragraph'),
    { ...paragraph('nested', 'Subsection'), type: 'heading', props: { level: 3 } }, paragraph('second', 'Second paragraph'),
    { ...paragraph('end', 'Next section'), type: 'heading', props: { level: 2 } }, paragraph('outside', 'Outside section'),
  ] } })

test('section references follow stable identities and heading levels while retaining rich captured data', async () => {
  const record = note(), target = { documentId: record.document.id, blockId: 'heading' }
  const embed = createContentReference(record, target, 'section'), saved = JSON.stringify(embed)
  assert.deepEqual(readContentReference(embed).snapshot.map(block => block.id), ['heading', 'first', 'nested', 'second'])
  record.document.blocks[0]!.content = paragraph('x', 'Renamed heading').content
  record.document.blocks[1]!.content = paragraph('x', 'Updated source').content
  const result = await resolveContentReference(embed, async () => record, crypto.randomUUID())
  assert.equal(result.issues.length, 0)
  assert.match(documentText(result.blocks), /Renamed heading\nUpdated source/)
  assert.doesNotMatch(documentText(result.blocks), /Outside section/)
  assert.deepEqual(result.blocks[1]!.content, record.document.blocks[1]!.content)
  result.blocks[1]!.content = []
  assert.match(documentText(record.document.blocks), /Updated source/)
  assert.equal(JSON.stringify(embed), saved)
})

test('missing documents and removed blocks retain the insertion snapshot without substituting a similarly named passage', async () => {
  const record = note(), embed = createContentReference(record, { documentId: record.document.id, blockId: 'first' }, 'block')
  record.document.blocks = [paragraph('different-id', 'Original paragraph')]
  for (const read of [async () => record, async (): Promise<NoteRecord> => { throw new Error('Missing source') }]) {
    const result = await resolveContentReference(embed, read, crypto.randomUUID())
    assert.deepEqual(result.issues, ['missing']); assert.equal(result.blocks[0]!.id, 'first')
    assert.equal(documentText(result.blocks), 'Original paragraph')
  }
})

test('a missing source freezes nested saved copies instead of mixing them with later live values', async () => {
  const source = note(), nested = note()
  source.document.blocks = [createContentReference(nested, { documentId: nested.document.id, blockId: 'first' }, 'block')]
  const embed = createContentReference(source, { documentId: source.document.id }, 'document')
  nested.document.blocks[1]!.content = paragraph('x', 'Later nested edit').content
  const calls: string[] = []
  const result = await resolveContentReference(embed, async id => { calls.push(id); if (id === source.document.id) throw new Error('Missing'); return nested }, crypto.randomUUID())
  assert.deepEqual(calls, [source.document.id]); assert.deepEqual(result.issues, ['missing'])
  assert.equal(documentText(result.blocks), 'Original paragraph')
})

test('whole-document and nested block scopes retain children, and invalid heading scopes refuse conversion', () => {
  const record = note(); record.document.blocks[1]!.children = [paragraph('child', 'Nested child')]
  assert.equal(referenceBlocks(record, { documentId: record.document.id }, 'document').length, 6)
  assert.equal(referenceBlocks(record, { documentId: record.document.id, blockId: 'child' }, 'block')[0]!.id, 'child')
  assert.throws(() => referenceBlocks(record, { documentId: record.document.id, blockId: 'first' }, 'section'), /no longer a heading/)
  assert.throws(() => readContentReference({ id: 'invalid', type: 'rove.reference', props: { href: 'javascript:alert(1)', snapshot: [] } }), /Invalid/)
})

test('circular content references stop expansion while retaining independent neighboring content', async () => {
  const a = note(), b = note(), embedB = createContentReference(b, { documentId: b.document.id }, 'document')
  const embedA = createContentReference(a, { documentId: a.document.id }, 'document')
  a.document.blocks.push(embedB); b.document.blocks.push(embedA)
  let reads = 0
  const result = await resolveContentReference(embedB, async id => { reads++; return id === a.document.id ? a : b }, a.document.id)
  assert.deepEqual(result.issues, ['cycle']); assert.match(documentText(result.blocks), /Original paragraph/)
  assert.equal(reads, 1)
})

test('expansion uses one source read per identity and a shared bounded block budget', async () => {
  const source = note(), outer = note(), ref = createContentReference(source, { documentId: source.document.id, blockId: 'first' }, 'block')
  outer.document.blocks = Array.from({ length: 20 }, (_, index) => ({ ...structuredClone(ref), id: 'ref-' + index }))
  const root = createContentReference(outer, { documentId: outer.document.id }, 'document')
  const calls: string[] = []
  let result = await resolveContentReference(root, async id => { calls.push(id); return id === outer.document.id ? outer : source }, crypto.randomUUID())
  assert.equal(result.blocks.length, 20); assert.equal(calls.length, 2)
  outer.document.blocks = Array.from({ length: 1100 }, (_, index) => paragraph('row-' + index, 'body'))
  result = await resolveContentReference(root, async () => outer, crypto.randomUUID())
  assert.deepEqual(result.issues, ['limit']); assert.equal(result.blocks.length, 1000)
})

test('backlinks count the authored embed, not links and references inside its snapshot or arbitrary provider properties', () => {
  const source = note(), other = note()
  source.document.blocks.push(createContentReference(other, { documentId: other.document.id }, 'document'))
  const embed = createContentReference(source, { documentId: source.document.id, blockId: 'first' }, 'block')
  assert.deepEqual(documentReferences([embed]).map(ref => ({ documentId: ref.documentId, blockId: ref.blockId })), [{ documentId: source.document.id, blockId: 'first' }])
  assert.equal(documentReferences([{ ...embed, type: 'unrelated.provider' }]).length, 0)
})

test('static snapshot export preserves rich content and discovers captured attachments without fetching live sources', () => {
  const source = note(), url = 'rove-asset:' + encodeURIComponent('Notes/assets/' + 'a'.repeat(64) + '/image.png') + '#image%2Fpng'
  source.document.blocks.push({ id: 'image', type: 'image', props: { url, alt: 'Original image' } })
  const embed = createContentReference(source, { documentId: source.document.id }, 'document')
  source.document.blocks[1]!.content = paragraph('x', 'Updated later').content
  const exported = referenceSnapshotBlocks([embed])
  assert.equal(exported[0]!.type, 'paragraph'); assert.match(documentText(exported), /Original paragraph/)
  assert.doesNotMatch(documentText(exported), /Updated later/)
  assert.deepEqual(exported[2]!.content, paragraph('first', 'Original paragraph').content)
  assert.deepEqual(documentAssetUrls({ ...source.document, blocks: [embed] }), [url])
})

test('reference reads share a per-session cache, invalidate on refresh and stop with the original editor lifecycle', async () => {
  const record = note(); let reads = 0, dispose!: () => void, removed = false
  const notes = { subscribe: () => () => { removed = true }, onDispose: (fn: () => void) => { dispose = fn },
    resolveLink: async () => { reads++; return record } } as unknown as DocumentSession
  const source = DocumentReferenceSource.for(notes)
  assert.equal(source, DocumentReferenceSource.for(notes))
  const first = source.read(record.document.id), second = source.read(record.document.id)
  assert.equal(first, second); await first; assert.equal(reads, 1)
  source.refresh(); await source.read(record.document.id); assert.equal(reads, 2)
  const stop = source.subscribe(() => {}); stop(); dispose(); assert.equal(removed, true)
  await assert.rejects(() => source.read(record.document.id), /no longer active/)
})
