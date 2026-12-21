import test from 'node:test'
import assert from 'node:assert/strict'
import { recipientLocalCopies, recipientLocalDownload, recipientRecoveryChanged, recipientRecoveryUnavailable } from '../src/client/recipient-recovery.js'

const origin = 'http://127.0.0.1:12456', id = 'c63d87f2-b87e-42d4-ac37-013da5451b93'
const key = (prefix: string, address = origin) => prefix + 'document-invitation:' + address + ':' + id + ':recipient'
const nativeKey = key('rove.documents.pending.v2.'), sourceKey = key('rove.editor.draft.v1.')
const storage = (entries: Record<string, string>) => ({ get length() { return Object.keys(entries).length }, key: (index: number) => Object.keys(entries)[index] ?? null, getItem: (key: string) => entries[key] ?? null })
const source = (text = '\ufeff# Local\r\n\nDraft\r\n') => ({ path: 'Notes/local.md', text, base: '# Saved\n', version: 'v1', anchor: 0, head: 0, eol: '\r\n' })
const document = { format: 'rove-document', schemaVersion: 1, id, title: 'Local writing', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: { authored: ['保留', null] }, blocks: [{ id: 'first', type: 'paragraph', content: [{ type: 'text', text: 'Private writing', styles: {} }], opaque: { keep: true } }] }

test('local native copies preserve the original document and exact recovery record without storage writes', () => {
  const raw = JSON.stringify({ dirty: true, documents: [{ path: 'Notes/local.rove.json', version: 'v1', document }], bases: { [id]: { original: 'retained' } }, unknown: ['opaque', null] }, null, 1)
  const entries = { [nativeKey]: raw }, before = JSON.stringify(entries), store = storage(entries)
  const { records, error } = recipientLocalCopies(origin, store)
  assert.equal(error, undefined); assert.equal(records.length, 1)
  assert.equal(records[0]!.copies[0]!.preview, 'Private writing')
  assert.deepEqual(JSON.parse(recipientLocalDownload(store, records[0]!, 0).text), document)
  assert.equal(recipientLocalDownload(store, records[0]!).text, raw)
  assert.equal(JSON.stringify(entries), before)
})

test('Markdown downloads retain BOM, mixed endings, Unicode and other original source buffers', () => {
  const draft = { ...source(), others: [{ ...source('第二段\n'), path: 'Notes/other.md' }] }
  const store = storage({ [sourceKey]: JSON.stringify(draft) }), record = recipientLocalCopies(origin, store).records[0]!
  assert.equal(record.copies.length, 2)
  assert.deepEqual(Buffer.from(recipientLocalDownload(store, record, 0).text), Buffer.from(draft.text))
  assert.equal(recipientLocalDownload(store, record, 1).text, '第二段\n')
})

test('inspection is limited to the exact origin and original recipient recovery keys', () => {
  const raw = JSON.stringify(source()), store = storage({
    [sourceKey]: raw, [key('rove.editor.draft.v1.', origin + '.example')]: raw,
    [key('rove.documents.navigation.v1.')]: raw, [sourceKey + ':workspace']: raw,
    'rove.editor.draft.v1.workspace:editor': raw, [sourceKey.replace(id, 'invitation-secret')]: raw,
  })
  assert.deepEqual(recipientLocalCopies(origin, store).records.map(row => row.key), [sourceKey])
})

test('malformed records remain exact downloadable data and do not hide valid neighbors', () => {
  for (const raw of ['{"broken":', 'null', JSON.stringify({ dirty: true, documents: [{ path: 'x', document: { format: 'future' } }] })]) {
    const store = storage({ [nativeKey]: raw, [sourceKey]: JSON.stringify(source()) }), found = recipientLocalCopies(origin, store)
    assert.equal(found.records.length, 2)
    const record = found.records.find(row => row.key === nativeKey)!
    assert.equal(record.incomplete, true); assert.equal(record.copies.length, 0)
    assert.equal(recipientLocalDownload(store, record).text, raw)
  }
})

test('unapplied native source and private discussion data remain in the original record download', () => {
  const raw = JSON.stringify({ dirty: true, documents: [], sources: { [id]: { record: { document }, text: 'unfinished source' } }, commentDrafts: { private: { text: 'Private suggestion' } } })
  const store = storage({ [nativeKey]: raw }), record = recipientLocalCopies(origin, store).records[0]!
  assert.equal(record.incomplete, true)
  assert.equal(recipientLocalDownload(store, record).text, raw)
})

test('changed or removed storage refuses a stale download and refresh reads the current copy', () => {
  const entries = { [sourceKey]: JSON.stringify(source()) }, store = storage(entries), record = recipientLocalCopies(origin, store).records[0]!
  entries[sourceKey] = JSON.stringify(source('Changed by another tab'))
  assert.throws(() => recipientLocalDownload(store, record, 0), { message: recipientRecoveryChanged })
  assert.equal(recipientLocalCopies(origin, store).records[0]!.copies[0]!.text, 'Changed by another tab')
  delete entries[sourceKey]
  assert.throws(() => recipientLocalDownload(store, record), { message: recipientRecoveryChanged })
})

test('empty original records are omitted and unreadable storage produces an explicit error', () => {
  const blank = { ...source(''), path: '', base: '', version: null }
  assert.deepEqual(recipientLocalCopies(origin, storage({ [nativeKey]: '{"dirty":false,"documents":[]}', [sourceKey]: JSON.stringify(blank) })), { records: [] })
  assert.equal(recipientLocalCopies(origin, { length: 10001, key: () => null, getItem: () => null }).error, recipientRecoveryUnavailable)
  assert.equal(recipientLocalCopies(origin, { get length(): number { throw new Error('Denied') }, key: () => null, getItem: () => null }).error, recipientRecoveryUnavailable)
})
