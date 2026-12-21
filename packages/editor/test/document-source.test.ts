import test from 'node:test'
import assert from 'node:assert/strict'
import { documentSource, parseDocumentSource, sameDocumentContent, validateSourceDraft } from '../src/shared/document-source.js'
import type { NoteDocument } from '../src/shared/document.js'

const note = (): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Original source', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['reference'], properties: { metadata: { nested: [true, null, 'text'] } },
  blocks: [{ id: 'a', type: 'future-dashboard', props: { settings: { series: [1, 2, 3] } }, content: [{ type: 'future-inline', value: { enabled: true } }], children: [{ id: 'b', type: 'image', props: { url: 'rove-asset:Notes%2Fassets%2Ftest%2Fimage.png#image%2Fpng', alt: 'Preserved attachment' } }] }] })
test('canonical source preserves opaque blocks, attachment references, metadata and unknown top-level fields', () => {
  const original = { ...note(), extensionData: { untouched: ['value'] } }, source = documentSource(original)
  assert.deepEqual(parseDocumentSource(source, original), original)
  const edited = JSON.parse(source) as NoteDocument; edited.title = 'Source edit'; edited.properties.extra = { count: 4 }
  edited.updatedAt = '2020-01-01T00:00:00Z'
  const applied = parseDocumentSource(JSON.stringify(edited), original)
  assert.equal(applied.updatedAt, original.updatedAt); assert.deepEqual(applied.blocks, original.blocks)
  assert.equal(sameDocumentContent(original, { ...original, updatedAt: '2030-01-01T00:00:00Z' }), true)
  assert.equal(sameDocumentContent(applied, original), false)
  assert.throws(() => parseDocumentSource('{ unfinished', original), /valid JSON/)
  assert.throws(() => parseDocumentSource(JSON.stringify({ ...original, id: crypto.randomUUID() }), original), /identity/)
  assert.throws(() => parseDocumentSource(JSON.stringify({ ...original, createdAt: '2020-01-01T00:00:00Z' }), original), /creation time/)
  assert.throws(() => parseDocumentSource(JSON.stringify({ ...original, blocks: [...original.blocks, ...original.blocks] }), original), /duplicate/)
})
test('source draft recovery admits incomplete text but rejects escaping paths and invalid identity records', () => {
  const draft = { record: { document: note(), version: 'v1', path: 'Notes/source.rove.json' }, text: '{ still writing' }
  assert.equal(validateSourceDraft(draft), draft)
  assert.throws(() => validateSourceDraft({ ...draft, record: { ...draft.record, path: 'Notes/../outside.rove.json' } }), /invalid/)
  assert.throws(() => validateSourceDraft({ ...draft, record: { ...draft.record, document: { ...draft.record.document, id: 'broken' } } }), /Invalid/)
})
