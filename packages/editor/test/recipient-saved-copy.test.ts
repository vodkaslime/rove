import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareRecipientCopy, validateSavedCopy, savedCopyChanged, savedCopyDamaged, savedCopyLimit } from '../src/client/recipient-saved-copy.js'
import type { SharedDocument } from '../src/shared/document-collaboration.js'
import type { Request } from '../src/client/controller.js'

const document: SharedDocument = { kind: 'markdown', record: { path: 'Notes/offline.md', text: '\ufeff# Exact\r\n', version: 'document-v1' } }
const id = 'document-invitation:https://example.test:438fcce4-d08e-47a5-a685-88caf1a34a01'
const row = { id: 'a'.repeat(64), path: 'Notes/clip.wav', version: 'asset-v1', bytes: 600000, name: 'clip.wav', mediaType: 'audio/wav' }
function source() {
  const bytes = Buffer.alloc(row.bytes, 19), reads: Record<string, unknown>[] = []
  return { bytes, reads, recoveryIdentity: id, resources: async () => [{ ...row }], resourceRequest: (async (_method, args) => {
    reads.push(args!)
    const offset = args!.offset as number, length = args!.length as number
    return { data: bytes.subarray(offset, offset + length).toString('base64'), version: row.version, bytes: bytes.length }
  }) as Request }
}

test('offline preparation retains exact source and bounded original resource bytes without grants or credentials', async () => {
  const transport = source(), progress: number[] = []
  const copy = await prepareRecipientCopy(transport, document, new AbortController().signal, value => progress.push(value.completed))
  assert.deepEqual(copy.document, document); assert.deepEqual(Object.keys(copy).sort(), ['attachments', 'document', 'id', 'savedAt', 'schema'])
  assert.deepEqual(Buffer.from(await copy.attachments[0]!.blob.arrayBuffer()), transport.bytes)
  assert.equal(transport.reads.length, 2); assert.ok(transport.reads.every(args => args.length === 512 * 1024)); assert.deepEqual(progress, [0, 1])
  assert.equal(copy.attachments[0]!.blob.type, 'audio/wav')
})

test('a mismatched first resource version cannot be published as the selected offline version', async () => {
  const transport = source(), original = transport.resourceRequest
  transport.resourceRequest = (async (method, args) => ({ ...await original<object>(method, args), version: 'replacement' })) as Request
  await assert.rejects(prepareRecipientCopy(transport, document, new AbortController().signal, () => {}), { message: savedCopyChanged })
})

test('revalidation refuses revoked or changed attachment access after the download', async () => {
  for (const revoked of [false, true]) {
    const transport = source(); let lists = 0
    transport.resources = async () => { if (++lists === 1) return [{ ...row }]; if (revoked) throw new Error('Invitation revoked'); return [] }
    await assert.rejects(prepareRecipientCopy(transport, document, new AbortController().signal, () => {}), { message: revoked ? 'Invitation revoked' : savedCopyChanged })
    assert.equal(transport.reads.length, 2)
  }
})

test('combined attachment limit is enforced before downloading any bytes', async () => {
  const transport = source(); transport.resources = async () => [{ ...row, bytes: 256 * 1024 * 1024 }, { ...row, path: 'Notes/other.wav', bytes: 1 }]
  await assert.rejects(prepareRecipientCopy(transport, document, new AbortController().signal, () => {}), { message: savedCopyLimit })
  assert.equal(transport.reads.length, 0)
})

test('cancellation stops the original lease before later chunks or a snapshot can be returned', async () => {
  const transport = source(), controller = new AbortController(), original = transport.resourceRequest
  transport.resourceRequest = (async (method, args) => { const value = await original(method, args); controller.abort(); return value }) as Request
  await assert.rejects(prepareRecipientCopy(transport, document, controller.signal, () => {}), { name: 'AbortError' })
  assert.equal(transport.reads.length, 1)
})

test('a missing or truncated retained binary cannot masquerade as a complete saved copy', async () => {
  const copy = await prepareRecipientCopy(source(), document, new AbortController().signal, () => {})
  assert.throws(() => validateSavedCopy({ ...copy, attachments: [{ resource: row, blob: new Blob(['partial']) }] }), { message: savedCopyDamaged })
  assert.throws(() => validateSavedCopy({ ...copy, attachments: [...copy.attachments, ...copy.attachments] }), { message: savedCopyDamaged })
  assert.equal(validateSavedCopy(copy), copy)
})

test('cancellation returns while an original bounded carrier request is stalled', async () => {
  const transport = source(), controller = new AbortController()
  let started!: () => void, finish!: (value: unknown) => void
  const waiting = new Promise<void>(resolve => { started = resolve })
  transport.resourceRequest = (async () => { started(); return new Promise<unknown>(resolve => { finish = resolve }) }) as Request
  const preparation = prepareRecipientCopy(transport, document, controller.signal, () => {})
  await waiting; controller.abort()
  await assert.rejects(preparation, { name: 'AbortError' })
  finish({ bytes: row.bytes, version: row.version, data: '' })
})
