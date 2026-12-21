import { AttachmentId } from '@deepseek-ai/dsh-attachment'
import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectRecipientFiles, recipientFileRecovery, privateFilesUnreviewable } from '../src/client/recipient-file-cleanup.js'
import type { RecipientPrivateAsset, RecipientSavedCopy } from '../src/client/recipient-saved-copy.js'
import type { NoteRecord } from '../src/shared/document.js'
import { resourceUrl } from '../src/shared/markdown-resources.js'
import { stageAttachment } from '../src/shared/document-attachments.js'

const origin = 'https://share.example.test', identity = 'document-invitation:' + origin + ':63329ca6-a22d-4b69-9163-8fab93cdfa27'
const nativeKey = 'rove.documents.pending.v2.' + identity + ':recipient', sourceKey = 'rove.editor.draft.v1.' + identity + ':recipient'
const names = ['body', 'base', 'source', 'comment', 'reading', 'opaque', 'unused'] as const
const path = (name: string) => 'Notes/assets/' + 'a'.repeat(64) + '/' + name + '.txt'
const assets: RecipientPrivateAsset[] = names.map(name => ({ owner: identity, id: identity + ':' + path(name), resource: { id: name, path: path(name), name: name + '.txt', bytes: 4, mediaType: 'text/plain', version: 'v1' }, blob: new Blob(['file']) }))
const native = (...files: string[]): NoteRecord => ({ path: 'Notes/note.rove.json', version: 'v1', document: { format: 'rove-document', schemaVersion: 1, id: 'd3c1fedb-c5da-4ec9-9605-75a172bfb87b', title: 'Retained note', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {}, blocks: files.map(name => ({ id: name, type: 'file', props: { url: resourceUrl(path(name)), name: name + '.txt' } })) } })
const source = (name = 'body') => ({ id: crypto.randomUUID(), path: 'Notes/source.md', text: '[File](assets/' + 'a'.repeat(64) + '/' + name + '.txt)', base: '[Original](assets/' + 'a'.repeat(64) + '/base.txt)', version: 'v1', anchor: 0, head: 0, eol: '\n' as const })
const rows = (entries: Record<string, string>) => recipientFileRecovery(identity, origin, { getItem: key => entries[key] ?? null })
const inspect = (entries: Record<string, string>, copy?: RecipientSavedCopy) => inspectRecipientFiles(identity, origin, rows(entries), copy, assets)
const kept = (value: ReturnType<typeof inspect>) => value.files.filter(row => row.protected).map(row => row.resource.name).sort()

test('native cleanup protects current writing, true bases, unapplied source, private suggestions and opaque asset values', () => {
  const current = native('body'), base = native('base'), parsed = native('source'), proposed = native('comment')
  current.document.properties.opaque = { file: resourceUrl(path('opaque')) }
  const suggestion = { kind: 'blocks', parent: null, before: current.document.blocks, blocks: proposed.document.blocks }
  const data = { dirty: true, documents: [current], bases: { [current.document.id]: base }, sources: { [current.document.id]: { record: current, text: JSON.stringify(parsed.document) } } }
  const result = inspect({ [nativeKey]: JSON.stringify(data) })
  assert.equal(result.blocked, false); assert.deepEqual(kept(result), ['base.txt', 'body.txt', 'opaque.txt', 'source.txt'])
  const resultWithSuggestion = inspect({ [nativeKey]: JSON.stringify({ ...data, commentDrafts: { [current.document.id + ':0']: { documentId: current.document.id, slot: 0, body: [{ id: 'discussion', type: 'paragraph', content: [] }], blockSuggestion: suggestion } } }) })
  assert.equal(resultWithSuggestion.blocked, false); assert.deepEqual(kept(resultWithSuggestion), ['base.txt', 'body.txt', 'comment.txt', 'opaque.txt', 'source.txt'])
})

test('Markdown current/base text and other retained buffers protect relative attachment references', () => {
  const current = source(), other = { ...source('source'), path: 'Notes/other.md' }
  const result = inspect({ [sourceKey]: JSON.stringify({ ...current, others: [other] }) })
  assert.equal(result.blocked, false); assert.deepEqual(kept(result), ['base.txt', 'body.txt', 'source.txt'])
})

test('private Markdown suggestions protect replacement and original passage attachments', () => {
  const draft = source()
  const comment = { documentId: draft.id, slot: 0, body: [{ id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Unsent suggestion', styles: {} }] }], passage: { from: 0, text: draft.text, before: '', after: '' }, replacement: '[Suggested](assets/' + 'a'.repeat(64) + '/comment.txt)' }
  const result = inspect({ [sourceKey]: JSON.stringify({ ...draft, commentDrafts: { '0': comment } }) })
  assert.equal(result.blocked, false); assert.deepEqual(kept(result), ['base.txt', 'body.txt', 'comment.txt'])
})

test('all explicitly saved reading attachments remain protected even when not referenced in the document', () => {
  const record = native('body'), copy: RecipientSavedCopy = { id: identity, schema: 1, savedAt: 1, document: { kind: 'native', record }, attachments: [assets.find(row => row.resource.name === 'reading.txt')!] }
  const result = inspect({}, copy)
  assert.equal(result.blocked, false); assert.deepEqual(kept(result), ['body.txt', 'reading.txt'])
})

test('both legacy recovery and retained clean current records remain protective', () => {
  const result = inspect({ [nativeKey]: JSON.stringify({ dirty: false, current: native('body') }), [nativeKey.replace('.v2.', '.v1.')]: JSON.stringify({ dirty: true, current: native('base') }) })
  assert.equal(result.blocked, false); assert.deepEqual(kept(result), ['base.txt', 'body.txt'])
})

test('unfinished source, damaged JSON and future fields block every deletion while preserving original data', () => {
  const record = native('body')
  for (const raw of ['{"broken":', JSON.stringify({ dirty: false, future: { resource: 'unknown' } }), JSON.stringify({ dirty: true, documents: [record], sources: { [record.document.id]: { record, text: '{ unfinished' } } })]) {
    const entries = { [nativeKey]: raw }, before = JSON.stringify(entries), result = inspect(entries)
    assert.equal(result.blocked, true); assert.equal(kept(result).length, assets.length); assert.equal(JSON.stringify(entries), before)
  }
})

test('native pending attachment receipts block cleanup before and after a source draft parses', () => {
  const record = native('body')
  record.document.blocks = stageAttachment(record.document.blocks, { blockId: 'body', ref: { attachmentId: AttachmentId('sha256:' + 'a'.repeat(64)), name: 'pending.txt', bytes: 4 }, mediaType: 'text/plain', previousUrl: resourceUrl(path('body')) })
  for (const value of [{ dirty: true, documents: [record] }, { dirty: false, sources: { [record.document.id]: { record, text: JSON.stringify(record.document) } } }]) {
    const result = inspect({ [nativeKey]: JSON.stringify(value) }); assert.equal(result.blocked, true); assert.equal(kept(result).length, assets.length)
  }
})

test('private file references in opaque values and retained workspace-file URLs are not missed', () => {
  const record = native(), extra = 'Notes/ordinary.txt', ordinary = { ...assets[0]!, id: identity + ':' + extra, resource: { ...assets[0]!.resource, path: extra, name: 'ordinary.txt' } }
  record.document.properties.opaque = { url: 'rove-file:' + encodeURIComponent(extra) }
  const result = inspectRecipientFiles(identity, origin, rows({ [nativeKey]: JSON.stringify({ dirty: true, documents: [record] }) }), undefined, [ordinary])
  assert.equal(result.blocked, false); assert.equal(result.files[0]!.protected, true)
})

test('unused orphan files are visible without a recovery record and changed data invalidates the review state', () => {
  const empty = inspect({}); assert.equal(empty.blocked, false); assert.deepEqual(kept(empty), [])
  const entries = { [sourceKey]: JSON.stringify(source()) }, first = inspect(entries)
  assert.notEqual(first.state, inspect({ [sourceKey]: JSON.stringify(source('comment')) }).state)
  assert.notEqual(first.state, inspectRecipientFiles(identity, origin, rows(entries), undefined, assets.map(row => ({ ...row, resource: { ...row.resource, version: 'v2' } }))).state)
})

test('file review cannot infer a different origin or ignore oversized recovery', () => {
  assert.throws(() => recipientFileRecovery(identity, 'https://other.test', { getItem: () => null }), { message: privateFilesUnreviewable })
  assert.throws(() => recipientFileRecovery(identity, origin, { getItem: () => 'x'.repeat(32 * 1024 * 1024 + 1) }), { message: privateFilesUnreviewable })
})
