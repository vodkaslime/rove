import test from 'node:test'
import assert from 'node:assert/strict'
import { recipientLocalCopies, recipientLocalDownload } from '../src/client/recipient-recovery.js'
import { removeRecipientRecovery, recoveryRemovalChanged, recoveryRemovalOrigin, recoveryRemovalUnavailable } from '../src/client/recipient-recovery-removal.js'
import { recipientAlreadyOpen, recipientOwnershipUnavailable } from '../src/client/recipient-ownership.js'

const origin = 'https://writing.example.test', identity = 'document-invitation:' + origin + ':438fcce4-d08e-47a5-a685-88caf1a34a01'
const key = 'rove.editor.draft.v1.' + identity + ':recipient', nativeKey = 'rove.documents.pending.v2.' + identity + ':recipient', legacyKey = nativeKey.replace('.v2.', '.v1.')
const draft = { path: 'note.md', text: '\ufeffPrivate words\r\n', base: 'Original\r\n', version: 'saved', anchor: 0, head: 0, eol: '\r\n' }
const record = { path: 'Notes/old.rove.json', version: 'old', document: { format: 'rove-document', schemaVersion: 1, id: '438fcce4-d08e-47a5-a685-88caf1a34a01', title: 'Earlier writing', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Retained legacy writing', styles: {} }] }] } }
function fixture(raw = JSON.stringify(draft)) {
  const values = new Map([[key, raw], [nativeKey, '{"dirty":false}'], [legacyKey, '{"dirty":false}'], ['unrelated', 'Keep me']])
  let active = false, releases = 0
  const locks = { request: async (name: string, options: LockOptions, callback: LockGrantedCallback<Promise<void>>) => {
    assert.equal(name, 'rove.recipient.recovery:' + identity); assert.equal(options.ifAvailable, true)
    active = true
    try { return await callback({ name, mode: 'exclusive' } as Lock) } finally { active = false; releases++ }
  } } as LockManager
  const storage = { get length() { return values.size }, key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null, removeItem: (key: string) => { assert.ok(active); values.delete(key) } }
  return { values, storage, locks, selected: { key, raw }, releases: () => releases, active: () => active }
}

test('explicit removal commits only the reviewed original key and retains sibling stores', async () => {
  const f = fixture(JSON.stringify({ ...draft, others: [{ ...draft, path: 'second.md', text: 'Second retained document' }] })), before = new Map(f.values)
  await removeRecipientRecovery(f.selected, origin, undefined, f.storage, f.locks)
  before.delete(key); assert.deepEqual(f.values, before); assert.equal(f.releases(), 1); assert.equal(f.active(), false)
})

test('malformed and unknown records can be removed only by exact identity and bytes', async () => {
  for (const raw of ['{ damaged original', JSON.stringify({ futureDrafts: ['Opaque writing'] })]) {
    const f = fixture(raw), selected = recipientLocalCopies(origin, f.storage).records.find(row => row.key === key)!
    assert.equal(selected.incomplete, true); assert.equal(recipientLocalDownload(f.storage, selected).text, raw)
    await removeRecipientRecovery(selected, origin, undefined, f.storage, f.locks)
    assert.equal(f.values.has(key), false); assert.equal(f.releases(), 1)
  }
})

test('clean legacy content, base-only records and unknown empty drafts remain visible without mutation', () => {
  const f = fixture(JSON.stringify({ ...draft, path: '', text: '', base: '', future: 'Retained future content' }))
  const raw = JSON.stringify({ dirty: false, current: record })
  f.values.set(legacyKey, raw); f.values.set(nativeKey, JSON.stringify({ dirty: false, bases: { orphan: record } }))
  const before = new Map(f.values), rows = recipientLocalCopies(origin, f.storage).records
  assert.equal(rows.length, 3)
  const legacy = rows.find(row => row.key === legacyKey)!
  assert.equal(legacy.copies[0]!.preview, 'Retained legacy writing')
  assert.equal(recipientLocalDownload(f.storage, legacy).text, raw)
  assert.equal(rows.find(row => row.key === nativeKey)!.incomplete, true)
  assert.equal(rows.find(row => row.key === key)!.incomplete, true)
  assert.deepEqual(f.values, before)
})

test('a legacy record can be removed without deleting the current native recovery', async () => {
  const f = fixture(), raw = JSON.stringify({ dirty: false, current: record }); f.values.set(legacyKey, raw)
  const current = f.values.get(nativeKey)
  await removeRecipientRecovery({ key: legacyKey, raw }, origin, undefined, f.storage, f.locks)
  assert.equal(f.values.has(legacyKey), false); assert.equal(f.values.get(nativeKey), current); assert.equal(f.values.get(key), f.selected.raw)
})

test('foreign origins and unrelated or malformed keys never acquire ownership or touch storage', async () => {
  const f = fixture(), before = new Map(f.values)
  for (const invalid of [key.replace(origin, origin + '.other'), key + ':workspace', 'rove.editor.draft.v1.workspace:editor', key.replace('438fcce4-d08e-47a5-a685-88caf1a34a01', 'wrong')])
    await assert.rejects(removeRecipientRecovery({ key: invalid, raw: f.selected.raw }, origin, undefined, f.storage, f.locks), { message: recoveryRemovalOrigin })
  assert.deepEqual(f.values, before); assert.equal(f.releases(), 0)
})

test('stale and missing records are refused and the original browser lock is released', async () => {
  const f = fixture(); f.values.set(key, 'Newer content')
  await assert.rejects(removeRecipientRecovery(f.selected, origin, undefined, f.storage, f.locks), { message: recoveryRemovalChanged })
  assert.equal(f.values.get(key), 'Newer content'); assert.equal(f.releases(), 1)
  f.values.delete(key)
  await assert.rejects(removeRecipientRecovery(f.selected, origin, undefined, f.storage, f.locks), { message: recoveryRemovalChanged })
  assert.equal(f.releases(), 2)
})

test('denied reads, throwing deletion and silent deletion failure remain retryable', async () => {
  const f = fixture(), before = new Map(f.values)
  for (const storage of [
    { ...f.storage, getItem: () => { throw new Error('Denied') } },
    { ...f.storage, removeItem: () => { throw new Error('Denied') } },
    { ...f.storage, removeItem: () => {} },
  ]) {
    await assert.rejects(removeRecipientRecovery(f.selected, origin, undefined, storage, f.locks), { message: recoveryRemovalUnavailable })
    assert.deepEqual(f.values, before)
  }
  await removeRecipientRecovery(f.selected, origin, undefined, f.storage, f.locks)
  assert.equal(f.values.has(key), false); assert.equal(f.releases(), 4)
})

test('active editor ownership, cancellation and unsupported browsers never delete recovery', async () => {
  const f = fixture(), before = new Map(f.values), controller = new AbortController(); controller.abort()
  await assert.rejects(removeRecipientRecovery(f.selected, origin, controller.signal, f.storage, f.locks), { name: 'AbortError' })
  await assert.rejects(removeRecipientRecovery(f.selected, origin, undefined, f.storage, null), { message: recipientOwnershipUnavailable })
  const occupied = { request: async (_name: string, _options: LockOptions, callback: LockGrantedCallback<Promise<void>>) => callback(null) } as LockManager
  await assert.rejects(removeRecipientRecovery(f.selected, origin, undefined, f.storage, occupied), { message: recipientAlreadyOpen })
  assert.deepEqual(f.values, before); assert.equal(f.releases(), 0)
})
