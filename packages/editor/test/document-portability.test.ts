import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { decodeDocumentPackage, encodeDocumentPackage, mapDocumentStrings, readDocumentArchive } from '../src/shared/document-portability.js'
import type { NoteDocument, NoteRecord } from '../src/shared/document.js'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

const note = (): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Portable notes', createdAt: '2026-12-11T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', tags: ['design'], properties: { rating: 4 }, blocks: [
  { id: 'custom', type: 'independent-widget', props: { value: { rows: [1, 2, 3] } }, content: [{ type: 'text', text: 'Keep this data', styles: { bold: true } }] },
] })
const url = 'rove-asset:' + encodeURIComponent('Notes/assets/' + 'a'.repeat(64) + '/diagram.png') + '#image%2Fpng'

test('portable archive preserves unknown blocks and metadata, and refuses incomplete asset manifests', () => {
  const original = note(); original.blocks.push({ id: 'picture', type: 'image', props: { url } })
  const path = 'assets/' + 'a'.repeat(64) + '/diagram.png', bytes = new Uint8Array([1, 2, 3])
  const assets = [{ url, path, mediaType: 'image/png', bytes: 3 }]
  const archive = encodeDocumentPackage(original, 'markdown', '# Portable notes', assets, { [path]: bytes })
  const files = readDocumentArchive(archive), restored = decodeDocumentPackage(files)!
  assert.deepEqual(restored.document, original); assert.deepEqual(restored.files[path], bytes)
  delete files[path]; assert.throws(() => decodeDocumentPackage(files), /missing packaged/)
  assert.equal(original.blocks[1]!.props!.url, url)
  const rewritten = mapDocumentStrings(original, value => value === url ? 'new-asset' : value)
  assert.equal(rewritten.blocks[1]!.props!.url, 'new-asset'); assert.deepEqual(rewritten.blocks[0], original.blocks[0])
})

test('archive import rejects traversal and declared expansion overflow before extracting', () => {
  assert.throws(() => readDocumentArchive(zipSync({ '../outside.md': strToU8('escape') })), /unsafe paths/)
  assert.throws(() => readDocumentArchive(zipSync({ '/outside.md': strToU8('escape') })), /unsafe paths/)
  const archive = zipSync({ 'large.md': strToU8('small') }), view = new DataView(archive.buffer)
  for (let offset = 0; offset < archive.length - 46; offset++) if (view.getUint32(offset, true) === 0x02014b50) view.setUint32(offset + 24, 128 * 1024 * 1024, true)
  assert.throws(() => readDocumentArchive(archive), /transfer limits/)
  const ordinary = readDocumentArchive(zipSync({ 'notes/': new Uint8Array(), 'notes/page.md': strToU8('Readable') }))
  assert.equal(new TextDecoder().decode(ordinary['notes/page.md']), 'Readable')
})

test('document import publishes only after attachment success and does not publish after module stop', async t => {
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const info: EditorInfo = { name: 'imports', workspaceId: 'test', root: '/workspace', maxBytes: 1e6, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
  const created: NoteRecord[] = []; let fail = true, gate: Promise<void> | undefined, release: (() => void) | undefined
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.importAsset') { if (fail) throw new Error('Disk full'); return { path: 'Notes/assets/' + 'b'.repeat(64) + '/diagram.png', mediaType: 'image/png' } }
    if (method === 'notes.create') { const record = { path: 'Notes/import.rove.json', version: '1', document: { ...args!.document as NoteDocument, id: crypto.randomUUID() } }; created.push(record); return record }
    if (method === 'notes.list') return { notes: [], errors: [] }
    throw new Error(method)
  }) as Request
  const session = new DocumentSession(info, request, async () => { await gate; return { kind: 'file', attachmentId: 'sha256:' + 'b'.repeat(64), bytes: 3, name: 'diagram.png' } })
  t.after(async () => { release?.(); await session.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const original = note(); original.blocks.push({ id: 'picture', type: 'image', props: { url } })
  const files = new Map([[url, new File([new Uint8Array([1, 2, 3])], 'diagram.png')]])
  await assert.rejects(session.importDocument(original, files), /Disk full/); assert.equal(created.length, 0)
  fail = false; await session.importDocument(original, files)
  assert.equal(created.length, 1); assert.match(String(created[0]!.document.blocks[1]!.props!.url), /bbbbbbbb/)
  assert.equal(session.getSnapshot().dirty, false); assert.equal(original.blocks[1]!.props!.url, url)
  gate = new Promise(resolve => { release = resolve })
  const importing = session.importDocument(original, files); await new Promise(resolve => setTimeout(resolve, 0))
  const stopping = session.dispose(); release!()
  await assert.rejects(importing, /editor has stopped/); await stopping
  assert.equal(created.length, 1)
})
