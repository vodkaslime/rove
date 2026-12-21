import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { encodeRecipientRecovery, decodeRecipientRecovery, checkRecipientRecoveryTarget, recoveryPackageConflict, recoveryPackageInvalid, recoveryPackageLimit, recoveryPackageOrigin, recoveryPackageRaw } from '../src/client/recipient-recovery-package.js'
import { recipientRecoveryInvalid } from '../src/client/recipient-offline-editor.js'

const origin = 'https://share.example.test:4268', identity = 'document-invitation:' + origin + ':c63d87f2-b87e-42d4-ac37-013da5451b93'
const sourceKey = 'rove.editor.draft.v1.' + identity + ':recipient', nativeKey = 'rove.documents.pending.v2.' + identity + ':recipient'
const source = { path: 'Notes/local.md', text: '\ufeff# Unpublished 中文\r\n\nExact bytes\r\n', base: '# Original\n', version: 'version-1', anchor: 0, head: 0, eol: '\r\n' }
const record = { key: sourceKey, raw: JSON.stringify(source, null, 1) }
const blob = new Blob(['file bytes\0\n中文'], { type: 'text/plain' })
const resource = { id: 'file-1', path: 'Notes/data.txt', version: 'original-1', name: 'data.txt', bytes: blob.size, mediaType: 'text/plain' }
const asset = { resource, blob }
const decode = (bytes: Uint8Array) => decodeRecipientRecovery(bytes, origin)
const mutate = async (change: (files: Record<string, Uint8Array>, manifest: any) => void) => {
  const files = unzipSync(await encodeRecipientRecovery(record, origin, [asset])), manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
  change(files, manifest); files['manifest.json'] = strToU8(JSON.stringify(manifest)); return zipSync(files)
}

test('portable recovery retains the exact original raw JSON, Markdown bytes, base and binary', async () => {
  const pack = await decode(await encodeRecipientRecovery(record, origin, [asset]))
  assert.equal(pack.record.raw, record.raw); assert.equal(pack.identity, identity)
  assert.equal(pack.record.copies[0]!.text, source.text)
  assert.deepEqual(JSON.parse(pack.record.raw), source)
  assert.deepEqual(new Uint8Array(await pack.attachments[0]!.blob.arrayBuffer()), new Uint8Array(await blob.arrayBuffer()))
  assert.deepEqual(pack.attachments[0]!.resource, resource)
})

test('native legacy/current recovery preserves base and opaque document properties', async () => {
  const document = { format: 'rove-document', schemaVersion: 1, id: '63329ca6-a22d-4b69-9163-8fab93cdfa27', title: 'Private note', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: { opaque: ['中文', null] }, blocks: [{ id: 'one', type: 'paragraph', content: [{ type: 'text', text: 'Changed', styles: {} }] }] }
  const row = { path: 'Notes/local.rove.json', version: 'v1', document }
  const raw = JSON.stringify({ dirty: true, documents: [row], bases: { [document.id]: { ...row, document: { ...document, title: 'Original' } } }, sources: { [document.id]: { record: row, text: '{ unfinished source' } }, commentDrafts: { [document.id + ':0']: { documentId: document.id, slot: 0, threadId: crypto.randomUUID(), body: [{ id: 'private-comment', type: 'paragraph', content: [{ type: 'text', text: 'Unsent private reply', styles: {} }] }] } } }, null, 2)
  for (const key of [nativeKey, nativeKey.replace('.v2.', '.v1.')]) {
    const pack = await decode(await encodeRecipientRecovery({ key, raw }, origin, []))
    assert.equal(pack.record.raw, raw); assert.equal(pack.record.key, key)
    assert.equal(pack.record.copies[0]!.title, 'Private note')
  }
})

test('package import never retargets an invitation to a different origin', async () => {
  const bytes = await encodeRecipientRecovery(record, origin, [])
  await assert.rejects(decodeRecipientRecovery(bytes, 'https://other.example.test'), { message: recoveryPackageOrigin })
})

test('old raw exports cannot silently infer invitation identity from a filename or path', async () => {
  await assert.rejects(decode(strToU8(record.raw)), { message: recoveryPackageRaw })
})

test('checksums refuse altered source and binary data, including same-size replacements', async () => {
  for (const file of ['recovery.json', 'assets/0']) {
    const bytes = await mutate(files => { files[file]![5] ^= 1 })
    await assert.rejects(decode(bytes), { message: recoveryPackageInvalid })
  }
})

test('missing, extra and path-traversing files cannot be silently discarded or extracted', async () => {
  for (const change of [
    (files: Record<string, Uint8Array>) => { delete files['assets/0'] },
    (files: Record<string, Uint8Array>) => { files['unknown.txt'] = strToU8('opaque') },
    (files: Record<string, Uint8Array>) => { files['../outside'] = strToU8('unsafe') },
  ]) await assert.rejects(decode(await mutate(change)), { message: recoveryPackageInvalid })
})

test('unknown schema, manifest fields, resources and duplicate paths are refused', async () => {
  for (const change of [
    (m: any) => { m.version = 2 }, (m: any) => { m.authorization = 'invented' },
    (m: any) => { m.attachments[0].resource.path = '../outside' },
    (m: any) => { m.attachments[0].resource.bytes++ },
    (m: any) => { m.attachments[0].resource.token = 'invented' },
    (m: any) => { m.attachments.push(m.attachments[0]) },
  ]) await assert.rejects(decode(await mutate((_files, manifest) => change(manifest))), { message: recoveryPackageInvalid })
})

test('damaged and future recovery stays untouched instead of being normalized into a supported version', async () => {
  for (const raw of ['{"broken":', JSON.stringify({ ...source, futureData: ['keep'] })]) {
    await assert.rejects(encodeRecipientRecovery({ key: sourceKey, raw }, origin, []), { message: recipientRecoveryInvalid })
  }
})

test('empty targets and identical imports are accepted, while different writing is preserved', async () => {
  const pack = await decode(await encodeRecipientRecovery(record, origin, []))
  for (const raw of [null, record.raw]) checkRecipientRecoveryTarget(pack, { getItem: key => key === sourceKey ? raw : null })
  const newer = JSON.stringify({ ...source, text: 'More recent writing' })
  assert.throws(() => checkRecipientRecoveryTarget(pack, { getItem: key => key === sourceKey ? newer : null }), { message: recoveryPackageConflict })
})

test('legacy native recovery cannot override the current native Store and vice versa', async () => {
  const document = { format: 'rove-document', schemaVersion: 1, id: '63329ca6-a22d-4b69-9163-8fab93cdfa27', title: 'Title', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {}, blocks: [] }
  const raw = JSON.stringify({ dirty: true, documents: [{ path: 'Notes/one.rove.json', version: 'v1', document }] })
  for (const key of [nativeKey, nativeKey.replace('.v2.', '.v1.')]) {
    const pack = await decode(await encodeRecipientRecovery({ key, raw }, origin, []))
    assert.throws(() => checkRecipientRecoveryTarget(pack, { getItem: other => other !== key && other.startsWith('rove.documents.pending.') ? raw : null }), { message: recoveryPackageConflict })
  }
})

test('unsupported companion editor recovery prevents admission before any Store construction', async () => {
  const pack = await decode(await encodeRecipientRecovery(record, origin, []))
  assert.throws(() => checkRecipientRecoveryTarget(pack, { getItem: key => key === nativeKey ? '{"dirty":false,"future":true}' : null }), { message: recipientRecoveryInvalid })
})

test('combined transfer size, duplicate paths and early cancellation are bounded', async () => {
  await assert.rejects(encodeRecipientRecovery(record, origin, [asset, asset]), { message: recoveryPackageInvalid })
  const large = new Blob([new Uint8Array(64 * 1024 * 1024)])
  await assert.rejects(encodeRecipientRecovery(record, origin, [{ resource: { ...resource, bytes: large.size }, blob: large }]), { message: recoveryPackageLimit })
  const controller = new AbortController(); controller.abort()
  await assert.rejects(encodeRecipientRecovery(record, origin, [asset], controller.signal), { name: 'AbortError' })
  await assert.rejects(decodeRecipientRecovery(await encodeRecipientRecovery(record, origin, []), origin, controller.signal), { name: 'AbortError' })
})
