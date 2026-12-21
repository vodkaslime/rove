import test from 'node:test'
import assert from 'node:assert/strict'
import { LiveBlockAuthority, type LiveBlockStorage } from '../src/host/live-blocks.js'
import type { NoteRecord, NoteDocument } from '../src/shared/document.js'
import { nativeCorpus, paragraph } from '../../../tests/native-document-fixture.js'

async function fixture(document = nativeCorpus()) {
  let record: NoteRecord = { path: 'Notes/shared.rove.json', document, version: '1' }, fail = false, deny = false, saves = 0
  const storage: LiveBlockStorage = { run: async work => work(), read: async () => structuredClone(record), version: async () => record.version,
    writable: async () => { if (deny) throw new Error('Read-only policy') },
    save: async (path, next, version) => { if (fail) throw new Error('Disk write failed'); assert.equal(version, record.version); saves++; record = { path, document: next, version: String(Number(version) + 1) }; return structuredClone(record) } }
  const authority = new LiveBlockAuthority(storage), access = authority.scope(), joined = await access.join(record.path, record.version, 'write')
  const proposal = (after: NoteDocument) => ({ ...joined, steps: [], sourceEpoch: 0, proposal: { id: crypto.randomUUID(), before: structuredClone(record.document), after } })
  return { access, joined, proposal, get record() { return structuredClone(record) }, get saves() { return saves }, fail: (value: boolean) => { fail = value }, deny: (value: boolean) => { deny = value } }
}

test('failed authoritative proposal saves publish neither body, metadata, source epoch nor an acceptance receipt', async () => {
  const f = await fixture(), before = f.record, after = structuredClone(before.document)
  after.title = 'Reviewed title'; after.blocks.unshift(paragraph('intro', 'Reviewed body'))
  const request = f.proposal(after)
  f.fail(true); await assert.rejects(f.access.exchange(request), /Disk write failed/)
  assert.deepEqual(f.record, before); assert.equal(f.saves, 0)
  const untouched = await f.access.exchange({ ...f.joined, steps: [], sourceEpoch: 0 })
  assert.equal(untouched.source, undefined); assert.equal(untouched.version, 0)
  f.fail(false); f.deny(true); await assert.rejects(f.access.exchange(request), /Read-only policy/)
  assert.deepEqual(f.record, before)
  f.deny(false); const accepted = await f.access.exchange(request)
  assert.equal(accepted.proposalAccepted, true); assert.deepEqual(f.record.document, after); assert.equal(f.saves, 1)
  assert.equal((await f.access.exchange(request)).proposalAccepted, true); assert.equal(f.saves, 1)
  await f.access.dispose()
})

test('canonical source is repeated until acknowledged, including proposals with only metadata changes', async () => {
  const f = await fixture(), after = { ...f.record.document, title: 'Reviewed title' }, request = f.proposal(after)
  const accepted = await f.access.exchange(request)
  assert.equal(accepted.version, 0); assert.equal(accepted.source?.epoch, 1)
  assert.deepEqual(accepted.source?.document, after)
  const lost = await f.access.exchange({ ...f.joined, steps: [], sourceEpoch: 0 })
  assert.deepEqual(lost.source, accepted.source)
  const acknowledged = await f.access.exchange({ ...f.joined, steps: [], sourceEpoch: 1 })
  assert.equal(acknowledged.source, undefined); assert.equal(f.saves, 1)
  const peer = await f.access.join(f.record.path, f.record.version, 'read')
  assert.equal(peer.sourceEpoch, 1); assert.deepEqual(peer.record.document, after)
  await assert.rejects(f.access.exchange({ ...f.joined, steps: [], sourceEpoch: 2 }), /Invalid/)
  await f.access.dispose()
})

test('authority validates proposal identity, transport limits and schema before committing any source', async () => {
  const f = await fixture(), before = f.record
  for (const after of [{ ...before.document, id: crypto.randomUUID() }, { ...before.document, createdAt: '2020-01-01T00:00:00Z' }, { ...before.document, blocks: [...before.document.blocks, before.document.blocks[0]!] }])
    await assert.rejects(f.access.exchange(f.proposal(after)))
  await assert.rejects(f.access.exchange({ ...f.proposal({ ...before.document, title: 'Changed' }), steps: [{}] }), /Invalid/)
  await assert.rejects(f.access.exchange(f.proposal({ ...before.document, blocks: [paragraph('large', 'x'.repeat(2 * 1024 * 1024))] })), /message limit/)
  assert.deepEqual(f.record, before); assert.equal(f.saves, 0)
  const next = { ...before.document, blocks: [paragraph('intro', 'Valid after failures'), ...before.document.blocks] }
  await f.access.exchange(f.proposal(next)); assert.deepEqual(f.record.document, next)
  await f.access.dispose()
})

test('a proposal larger than the original step batch is refused without truncating its body or publishing its metadata', async () => {
  const original = nativeCorpus(); original.blocks = Array.from({ length: 70 }, (_, index) => paragraph('p' + index, 'Before ' + index))
  const f = await fixture(original), before = f.record, after = structuredClone(original)
  after.title = 'Not published'; after.blocks = after.blocks.map((block, index) => ({ ...block, content: [{ type: 'text', text: 'After ' + index, styles: {} }] }))
  await assert.rejects(f.access.exchange(f.proposal(after)), /message limit/)
  assert.deepEqual(f.record, before); assert.equal(f.saves, 0)
  await f.access.dispose()
})
