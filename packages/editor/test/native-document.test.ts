import test from 'node:test'
import assert from 'node:assert/strict'
import { Transform } from 'prosemirror-transform'
import { NativeDocumentCodec } from '../src/host/native-document.js'
import { validateDocument, type DocumentBlock, type NoteDocument } from '../src/shared/document.js'
import { createColumns } from '../src/shared/document-columns.js'
import { documentText } from '../src/shared/document.js'

import { nativeCorpus, note, paragraph } from '../../../tests/native-document-fixture.js'

test('headless native schema round-trips rich blocks, layouts, media, metadata and unavailable provider payloads', () => {
  const original = nativeCorpus(), saved = structuredClone(original), codec = new NativeDocumentCodec(original)
  assert.deepEqual(codec.document(codec.node, original), saved)
  assert.deepEqual(original, saved)
  assert.ok(codec.schema.marks.comment); assert.ok(codec.schema.nodes.roveColumn); assert.ok(codec.schema.nodes.roveInlineMath)
})

test('native steps change only the intended passage and canonical conversion retains unrelated opaque fields', () => {
  const original = nativeCorpus(), codec = new NativeDocumentCodec(original)
  const transform = new Transform(codec.node).insert(3, codec.schema.text('New '))
  const changed = validateDocument(codec.document(transform.doc, original))
  assert.equal(documentText(changed.blocks.slice(0, 1)), 'New Hello world')
  assert.deepEqual(changed.blocks.slice(1), original.blocks.slice(1))
  assert.deepEqual(Reflect.get(changed.blocks[0]!, 'privateMetadata'), Reflect.get(original.blocks[0]!, 'privateMetadata'))
  assert.deepEqual(changed.properties, original.properties)
})

test('delete and inverse steps recover the same custom data through the original block archive', () => {
  const original = nativeCorpus(), codec = new NativeDocumentCodec(original), first = codec.node.firstChild!.firstChild!
  const transform = new Transform(codec.node).delete(1, 1 + first.nodeSize), removed = codec.document(transform.doc, original)
  assert.equal(removed.blocks.some(row => row.id === 'paragraph'), false)
  const inverse = transform.steps[0]!.invert(codec.node).apply(transform.doc)
  assert.equal(inverse.failed, null)
  assert.deepEqual(codec.document(inverse.doc!, removed), original)
})

test('native comments keep rich thread bodies and map only their document anchors through edits', () => {
  const original = note([paragraph('body', 'A useful passage.')]), id = crypto.randomUUID(), commentId = crypto.randomUUID()
  original.comments = { [id]: { id, createdAt: original.createdAt, quote: 'useful', anchors: [{ blockId: 'body', from: 3, to: 9, text: 'useful' }],
    comments: { [commentId]: { id: commentId, userId: crypto.randomUUID(), createdAt: original.createdAt, updatedAt: original.updatedAt, body: [paragraph('comment', 'Keep this review.')] } } } }
  const codec = new NativeDocumentCodec(original), transform = new Transform(codec.node).insert(5, codec.schema.text('very '))
  const changed = validateDocument(codec.document(transform.doc, original))
  assert.deepEqual(changed.comments![id]!.comments, original.comments[id]!.comments)
  assert.deepEqual(changed.comments![id]!.anchors, [{ blockId: 'body', from: 8, to: 14, text: 'useful' }])
  assert.deepEqual(codec.document(codec.node, changed), original)
})

test('independent empty-document codecs agree on a stable initial paragraph identity', () => {
  const original = note([]), a = new NativeDocumentCodec(original), b = new NativeDocumentCodec(original)
  assert.ok(a.node.eq(b.node)); assert.equal(original.blocks.length, 0)
})
