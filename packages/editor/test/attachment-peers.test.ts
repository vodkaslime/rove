import test from 'node:test'
import assert from 'node:assert/strict'
import { AttachmentPeers } from '../src/host/attachment-peers.js'
import type { AttachmentReferences } from '../src/shared/attachment-library.js'
import { attachmentPeerDomain, type AttachmentPeerStorage, type StoredAttachmentPeer } from '../src/host/attachment-peer-storage.js'

const empty = (): AttachmentReferences => ({ references: [], errors: [] })
const refs = (name: string): AttachmentReferences => ({ references: [{ reference: { path: 'Notes/assets/' + name, url: 'rove-asset:' + encodeURIComponent('Notes/assets/' + name), name, mediaType: 'text/plain', blockIds: [] },
  use: { documentId: name, title: name, path: 'Notes/' + name + '.md', source: 'session', owner: 'editor', blockIds: [] } }], errors: [] })
async function open(t: test.TestContext, owner: AttachmentPeers, workspaceId = 'a', pageId = crypto.randomUUID(), recoveryId?: string, recoveryLock = false) {
  const abort = new AbortController(), stream = owner.follow({ workspaceId, pageId, ...(recoveryId ? { recoveryId } : {}), ...(recoveryLock ? { recoveryLock } : {}) }, abort.signal)[Symbol.asyncIterator]()
  const first = await stream.next(); assert.equal(first.value?.type, 'ready')
  const ticket = first.value!.ticket
  t.after(async () => { abort.abort(); await stream.return?.() })
  return { ticket, pageId, abort, stream, answer: async (references = empty()) => {
    const frame = await stream.next(); assert.equal(frame.value?.type, 'inspect')
    return owner.report({ workspaceId, ticket, requestId: frame.value!.requestId, references })
  } }
}
const signal = () => new AbortController().signal

async function answerHold(owner: AttachmentPeers, peer: Awaited<ReturnType<typeof open>>, references = empty()) {
  const frame = await peer.stream.next(); assert.equal(frame.value?.type, 'hold')
  assert.equal(await owner.report({ workspaceId: 'a', ticket: peer.ticket, requestId: frame.value!.requestId, references }), true)
  return frame.value!.requestId
}

test('guard holds every live window through mutation, includes closed recovery and releases exact holds', async t => {
  const owner = new AttachmentPeers(() => true), first = await open(t, owner), second = await open(t, owner), closed = await open(t, owner)
  t.after(() => owner.dispose())
  await owner.close({ workspaceId: 'a', ticket: closed.ticket, references: refs('closed-recovery') })
  let finish!: () => void, entered = false
  const waiting = new Promise<void>(resolve => { finish = resolve })
  const operation = owner.guard('a', first.ticket, signal(), async (references, lifetime) => {
    entered = true
    assert.deepEqual(new Set(references.references.map(row => row.reference.name)), new Set(['draft', 'undo', 'closed-recovery']))
    await waiting; lifetime.throwIfAborted(); return 'done'
  })
  const a = await answerHold(owner, first, refs('draft')); assert.equal(entered, false)
  const b = await answerHold(owner, second, refs('undo'))
  await new Promise(resolve => setImmediate(resolve)); assert.equal(entered, true)
  await assert.rejects(owner.review('a', first.ticket, signal()), /attachment operation/)
  finish(); assert.equal(await operation, 'done')
  assert.deepEqual((await first.stream.next()).value, { type: 'release', ticket: first.ticket, requestId: a })
  assert.deepEqual((await second.stream.next()).value, { type: 'release', ticket: second.ticket, requestId: b })
})

test('cancelled guards release responders and membership changes invalidate guarded work', async t => {
  const owner = new AttachmentPeers(() => true), first = await open(t, owner), second = await open(t, owner)
  t.after(() => owner.dispose())
  const cancel = new AbortController(), operation = owner.guard('a', first.ticket, cancel.signal, async () => assert.fail('Must not mutate'))
  const rejected = assert.rejects(operation, /Cancelled/)
  await answerHold(owner, first); cancel.abort(new Error('Cancelled')); await rejected
  assert.equal((await first.stream.next()).value?.type, 'release')
  // The unanswered queued hold is removed; only its matching release remains.
  assert.equal((await second.stream.next()).value?.type, 'release')
  let entered!: () => void
  const active = new Promise<void>(resolve => { entered = resolve })
  const next = owner.guard('a', first.ticket, signal(), async (_, lifetime) => {
    entered(); await new Promise<void>((_, reject) => lifetime.addEventListener('abort', () => reject(lifetime.reason), { once: true }))
  })
  const invalidated = assert.rejects(next, /windows changed/)
  await answerHold(owner, first); await answerHold(owner, second); await active
  second.abort.abort(); await invalidated
  assert.equal((await first.stream.next()).value?.type, 'release')
})

test('partial and disconnected owners cannot authorize cleanup or release known references', async t => {
  const owner = new AttachmentPeers(() => true), first = await open(t, owner), second = await open(t, owner)
  t.after(() => owner.dispose())
  const operation = owner.guard('a', first.ticket, signal(), async () => assert.fail('Must not mutate'))
  const rejected = assert.rejects(operation, /Busy/)
  await answerHold(owner, first, { references: [], errors: [{ path: '', message: 'Busy' }] }); await answerHold(owner, second, refs('retained')); await rejected
  assert.equal((await first.stream.next()).value?.type, 'release'); assert.equal((await second.stream.next()).value?.type, 'release')
  second.abort.abort()
  await assert.rejects(owner.guard('a', first.ticket, signal(), async () => assert.fail('Must not mutate')), /reconnect/)
})

test('review collects fresh references from every page, preserves workspace isolation and does not mutate snapshots', async t => {
  const owner = new AttachmentPeers(id => ['a', 'b'].includes(id)), first = await open(t, owner), second = await open(t, owner), foreign = await open(t, owner, 'b')
  t.after(() => owner.dispose())
  const original = refs('second'), before = structuredClone(original)
  const pending = owner.review('a', first.ticket, signal())
  assert.equal(await first.answer(refs('first')), true); assert.equal(await second.answer(original), true)
  const result = await pending
  assert.equal(result.windows, 2); assert.equal(result.responding, 2); assert.deepEqual(result.errors, [])
  assert.deepEqual(new Set(result.references.map(row => row.reference.name)), new Set(['first', 'second']))
  assert.equal(result.references.find(row => row.reference.name === 'second')!.use.window, second.pageId)
  assert.deepEqual(original, before); assert.notEqual(foreign.ticket, first.ticket)
  original.references.length = 0
  second.abort.abort()
  const again = owner.review('a', first.ticket, signal()); await first.answer()
  const held = await again
  assert.ok(held.references.some(row => row.reference.name === 'second')); assert.equal(held.responding, 1)
  assert.ok(held.errors.some(row => row.message.includes('disconnected')))
})

test('generation replacement rejects stale tickets and late request receipts', async t => {
  const owner = new AttachmentPeers(() => true), first = await open(t, owner), second = await open(t, owner)
  t.after(() => owner.dispose())
  const review = owner.review('a', first.ticket, signal()); await first.answer()
  const old = await second.stream.next()
  const replacement = await open(t, owner, 'a', second.pageId)
  await assert.rejects(owner.report({ workspaceId: 'a', ticket: second.ticket, requestId: old.value!.requestId, references: refs('late') }), /connection changed/)
  const interrupted = await review
  assert.ok(interrupted.errors.some(row => row.message.includes('windows changed')))
  assert.equal(await owner.report({ workspaceId: 'a', ticket: replacement.ticket, requestId: old.value!.requestId, references: refs('late') }), false)
  const next = owner.review('a', first.ticket, signal()); await first.answer(); await replacement.answer(refs('current'))
  const result = await next
  assert.deepEqual(result.errors, []); assert.equal(result.windows, 2); assert.equal(result.references[0]!.reference.name, 'current')
})

test('nonresponsive windows retain their last references and cannot satisfy a later review with expired replies', async t => {
  const owner = new AttachmentPeers(() => true, 50), first = await open(t, owner), second = await open(t, owner)
  t.after(() => owner.dispose())
  const seed = owner.review('a', first.ticket, signal()); await first.answer(); await second.answer(refs('kept')); await seed
  const pending = owner.review('a', first.ticket, signal()); await first.answer()
  const frame = await second.stream.next(), failed = await pending
  assert.ok(failed.references.some(row => row.reference.name === 'kept')); assert.equal(failed.responding, 1)
  assert.ok(failed.errors.some(row => row.message.includes('did not answer')))
  assert.equal(await owner.report({ workspaceId: 'a', ticket: second.ticket, requestId: frame.value!.requestId, references: empty() }), false)
  const next = owner.review('a', first.ticket, signal()); await first.answer(); await second.answer(empty())
  assert.deepEqual((await next).references, [])
})

test('cancelled review does not cancel another caller sharing the same snapshot requests', async t => {
  const owner = new AttachmentPeers(() => true), first = await open(t, owner), second = await open(t, owner)
  t.after(() => owner.dispose())
  const controller = new AbortController(), aborted = owner.review('a', first.ticket, controller.signal)
  const asserted = assert.rejects(aborted, /cancelled/)
  const other = owner.review('a', second.ticket, signal())
  controller.abort(new Error('cancelled')); await asserted
  await first.answer(refs('one')); await second.answer(refs('two'))
  assert.equal((await other).responding, 2)
})

test('a membership change in another workspace does not invalidate a review', async t => {
  const owner = new AttachmentPeers(() => true), first = await open(t, owner)
  t.after(() => owner.dispose())
  const pending = owner.review('a', first.ticket, signal()); await open(t, owner, 'b'); await first.answer()
  assert.deepEqual((await pending).errors, [])
})

test('oversized snapshots fail visibly and retain known ownership', async t => {
  const owner = new AttachmentPeers(() => true), first = await open(t, owner)
  t.after(() => owner.dispose())
  const seed = owner.review('a', first.ticket, signal()); await first.answer(refs('keep')); await seed
  const pending = owner.review('a', first.ticket, signal()), large = refs('too-large')
  large.references[0]!.use.title = 'x'.repeat(4 * 1024 * 1024)
  assert.equal(await first.answer(large), false)
  const result = await pending
  assert.equal(result.references[0]!.reference.name, 'keep'); assert.equal(result.responding, 0)
  assert.ok(result.errors.some(row => row.message.includes('limit')))
})

test('unknown workspaces, foreign tickets and disposed owners cannot be used for review', async t => {
  const owner = new AttachmentPeers(id => ['a', 'b'].includes(id)), first = await open(t, owner)
  await assert.rejects(owner.follow({ workspaceId: 'foreign', pageId: crypto.randomUUID() }, signal())[Symbol.asyncIterator]().next(), /not registered/)
  await assert.rejects(owner.review('b', first.ticket, signal()), /connection changed/)
  owner.dispose()
  await assert.rejects(owner.review('a', first.ticket, signal()), /stopped/)
})

test('an incomplete fresh scan preserves earlier references until a complete answer replaces them', async t => {
  const owner = new AttachmentPeers(() => true), first = await open(t, owner)
  t.after(() => owner.dispose())
  const seed = owner.review('a', first.ticket, signal()); await first.answer(refs('previous')); await seed
  const pending = owner.review('a', first.ticket, signal()), partial = refs('current')
  partial.errors.push({ path: '', message: 'Some editing-session attachments could not be inspected.' })
  await first.answer(partial)
  const result = await pending
  assert.deepEqual(new Set(result.references.map(row => row.reference.name)), new Set(['previous', 'current']))
  assert.equal(result.errors.length, 1)
  const complete = owner.review('a', first.ticket, signal()); await first.answer(refs('current'))
  assert.deepEqual((await complete).references.map(row => row.reference.name), ['current'])
})

function durable() {
  let records: StoredAttachmentPeer[] = [], fail = false
  const storage: AttachmentPeerStorage = { read: () => structuredClone(records), write: async next => {
    if (fail) throw new Error('Disk unavailable')
    records = attachmentPeerDomain.global.schema.parse({ peers: next }).peers
  } }
  return { storage, fail: (value: boolean) => { fail = value } }
}

test('a complete same-profile recovery replaces a terminated lock owner durably with recovered references', async t => {
  const medium = durable(), owner = new AttachmentPeers(() => true, 5000, medium.storage), profile = crypto.randomUUID()
  t.after(() => owner.dispose())
  const old = await open(t, owner, 'a', crypto.randomUUID(), profile, true)
  const prior = owner.review('a', old.ticket, signal()); await old.answer(refs('before-crash')); await prior
  old.abort.abort(); await old.stream.return?.()
  const reopened = await open(t, owner, 'a', crypto.randomUUID(), profile, true)
  const owners = await owner.recoveryCandidates('a', reopened.ticket)
  assert.deepEqual(owners, [{ pageId: old.pageId, generation: old.ticket }])
  assert.equal(await owner.recover({ workspaceId: 'a', ticket: reopened.ticket, owners, references: refs('recovered-draft') }, signal()), true)
  assert.deepEqual(medium.storage.read().map(row => row.pageId), [reopened.pageId])
  assert.equal(medium.storage.read()[0]!.references.references[0]!.reference.name, 'recovered-draft')
  assert.equal(medium.storage.read()[0]!.recoveryLock, true)
  await owner.dispose()
  const restarted = new AttachmentPeers(() => true, 5000, medium.storage); t.after(() => restarted.dispose())
  const next = await open(t, restarted, 'a', crypto.randomUUID(), profile, true)
  assert.deepEqual(await restarted.recoveryCandidates('a', next.ticket), [{ pageId: reopened.pageId, generation: '' }])
})

test('recovery excludes live, legacy, other-profile and other-workspace owners and refuses incomplete or failed replacement', async t => {
  const medium = durable(), owner = new AttachmentPeers(() => true, 5000, medium.storage), profile = crypto.randomUUID()
  t.after(() => owner.dispose())
  const current = await open(t, owner, 'a', crypto.randomUUID(), profile, true)
  const old = await open(t, owner, 'a', crypto.randomUUID(), profile, true)
  const legacy = await open(t, owner, 'a', crypto.randomUUID(), profile)
  const foreign = await open(t, owner, 'a', crypto.randomUUID(), crypto.randomUUID(), true)
  const elsewhere = await open(t, owner, 'b', crypto.randomUUID(), profile, true)
  const live = await open(t, owner, 'a', crypto.randomUUID(), profile, true)
  for (const peer of [old, legacy, foreign, elsewhere]) { peer.abort.abort(); await peer.stream.return?.() }
  const owners = await owner.recoveryCandidates('a', current.ticket)
  assert.deepEqual(owners.map(row => row.pageId), [old.pageId])
  const request = { workspaceId: 'a', ticket: current.ticket, owners, references: empty() }
  assert.equal(await owner.recover({ ...request, references: { references: [], errors: [{ path: '', message: 'Corrupt recovery' }] } }, signal()), false)
  for (const peer of [legacy, foreign, elsewhere, live, current]) {
    assert.equal(await owner.recover({ ...request, owners: [{ pageId: peer.pageId, generation: peer.ticket }] }, signal()), false)
  }
  medium.fail(true); await assert.rejects(owner.recover(request, signal()), /could not be saved/)
  assert.equal(medium.storage.read().length, 6)
  medium.fail(false); assert.equal(await owner.recover(request, signal()), true)
  assert.equal(medium.storage.read().length, 5)
})

test('recovery refuses stale generations, cancellation and concurrent attachment mutation guards', async t => {
  const owner = new AttachmentPeers(() => true), profile = crypto.randomUUID(); t.after(() => owner.dispose())
  const current = await open(t, owner, 'a', crypto.randomUUID(), profile, true)
  const old = await open(t, owner, 'a', crypto.randomUUID(), profile, true)
  old.abort.abort(); await old.stream.return?.()
  const owners = await owner.recoveryCandidates('a', current.ticket)
  const request = { workspaceId: 'a', ticket: current.ticket, owners, references: empty() }
  const again = await open(t, owner, 'a', old.pageId, profile, true)
  assert.equal(await owner.recover(request, signal()), false)
  again.abort.abort(); await again.stream.return?.()
  assert.equal(await owner.recover(request, signal()), false)
  const fresh = { ...request, owners: await owner.recoveryCandidates('a', current.ticket) }, aborted = new AbortController()
  aborted.abort(new Error('Cancelled'))
  await assert.rejects(owner.recover(fresh, aborted.signal), /Cancelled/)
  assert.equal(await owner.recover(fresh, signal()), true)
  const guarded = owner.guard('a', current.ticket, signal(), async () => {
    await assert.rejects(owner.recover(fresh, signal()), /attachment operation/)
  })
  await answerHold(owner, current); await guarded
  assert.equal((await current.stream.next()).value?.type, 'release')
})

test('durable registration and acknowledged snapshots survive an owner restart as disconnected references', async t => {
  const medium = durable(), owner = new AttachmentPeers(() => true, 5000, medium.storage)
  const first = await open(t, owner), second = await open(t, owner)
  assert.equal(medium.storage.read().length, 2)
  const review = owner.review('a', first.ticket, signal()); await first.answer(); await second.answer(refs('persisted')); await review
  await owner.dispose()
  const restarted = new AttachmentPeers(() => true, 5000, medium.storage); t.after(() => restarted.dispose())
  const connected = await open(t, restarted, 'a', first.pageId)
  const after = restarted.review('a', connected.ticket, signal()); await connected.answer()
  const result = await after
  assert.equal(result.windows, 2); assert.equal(result.responding, 1)
  assert.equal(result.references[0]!.reference.name, 'persisted')
  assert.match(result.errors[0]!.message, /disconnected/)
})

test('clean close retires an empty window and keeps recovery references without a disconnected-window error', async t => {
  const medium = durable(), owner = new AttachmentPeers(() => true, 5000, medium.storage)
  t.after(() => owner.dispose())
  const first = await open(t, owner), second = await open(t, owner), emptyWindow = await open(t, owner)
  assert.equal(await owner.close({ workspaceId: 'a', ticket: emptyWindow.ticket, references: empty() }), true)
  assert.equal(medium.storage.read().length, 2)
  assert.equal(await owner.close({ workspaceId: 'a', ticket: second.ticket, references: refs('recovery') }), true)
  const pending = owner.review('a', first.ticket, signal()); await first.answer()
  const result = await pending
  assert.equal(result.windows, 1); assert.equal(result.responding, 1); assert.equal(result.recoveryWindows, 1)
  assert.equal(result.references[0]!.use.windowClosed, true); assert.deepEqual(result.errors, [])
  await assert.rejects(owner.close({ workspaceId: 'a', ticket: second.ticket, references: empty() }), /connection changed/)
})

test('only a complete fresh scan from the same recovery profile can supersede cleanly closed references', async t => {
  const medium = durable(), owner = new AttachmentPeers(() => true, 5000, medium.storage), recoveryId = crypto.randomUUID()
  t.after(() => owner.dispose())
  const closed = await open(t, owner, 'a', crypto.randomUUID(), recoveryId)
  await owner.close({ workspaceId: 'a', ticket: closed.ticket, references: refs('retained') })
  const foreign = await open(t, owner, 'a', crypto.randomUUID(), crypto.randomUUID())
  const first = owner.review('a', foreign.ticket, signal()); await foreign.answer()
  assert.equal((await first).recoveryWindows, 1)
  const reopened = await open(t, owner, 'a', crypto.randomUUID(), recoveryId)
  const partial = owner.review('a', foreign.ticket, signal()); await foreign.answer(); await reopened.answer({ references: [], errors: [{ path: '', message: 'Partial scan' }] })
  assert.equal((await partial).recoveryWindows, 1)
  const complete = owner.review('a', foreign.ticket, signal()); await foreign.answer(); await reopened.answer()
  const result = await complete
  assert.equal(result.recoveryWindows, 0); assert.deepEqual(result.references, []); assert.deepEqual(result.errors, [])
  assert.equal(medium.storage.read().length, 2)
})

test('failed persistence never acknowledges a new snapshot or releases known ownership and can be retried', async t => {
  const medium = durable(), owner = new AttachmentPeers(() => true, 5000, medium.storage), first = await open(t, owner)
  t.after(() => owner.dispose())
  const seed = owner.review('a', first.ticket, signal()); await first.answer(refs('known')); await seed
  medium.fail(true)
  const rejected = owner.review('a', first.ticket, signal()); assert.equal(await first.answer(), false)
  const result = await rejected
  assert.equal(result.responding, 0); assert.equal(result.references[0]!.reference.name, 'known')
  assert.ok(result.errors.some(error => error.message.includes('could not be saved')))
  await assert.rejects(owner.close({ workspaceId: 'a', ticket: first.ticket, references: empty() }), /Disk unavailable/)
  assert.equal(medium.storage.read()[0]!.references.references[0]!.reference.name, 'known')
  medium.fail(false)
  const retry = owner.review('a', first.ticket, signal()); await first.answer()
  assert.deepEqual((await retry).errors, [])
})

test('incomplete final recovery scans cannot retire a live window or forget its earlier references', async t => {
  const medium = durable(), owner = new AttachmentPeers(() => true, 5000, medium.storage), first = await open(t, owner)
  t.after(() => owner.dispose())
  const seed = owner.review('a', first.ticket, signal()); await first.answer(refs('known')); await seed
  assert.equal(await owner.close({ workspaceId: 'a', ticket: first.ticket, references: { references: [], errors: [{ path: '', message: 'Unreadable recovery' }] } }), false)
  assert.equal(medium.storage.read()[0]!.closed, false)
  assert.equal(medium.storage.read()[0]!.references.references[0]!.reference.name, 'known')
})

test('stored owner schema rejects corrupt, duplicated and oversized records instead of skipping them', () => {
  const peer = { workspaceId: 'a', pageId: crypto.randomUUID(), closed: false, references: refs('known') }
  assert.throws(() => attachmentPeerDomain.global.schema.parse({ peers: [{ ...peer, references: { references: [], errors: 'broken' } }] }))
  assert.throws(() => attachmentPeerDomain.global.schema.parse({ peers: [peer, peer] }))
  peer.references.references[0]!.use.title = 'x'.repeat(4 * 1024 * 1024)
  assert.throws(() => attachmentPeerDomain.global.schema.parse({ peers: [peer] }))
})
