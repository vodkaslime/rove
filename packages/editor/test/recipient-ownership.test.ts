import test from 'node:test'
import assert from 'node:assert/strict'
import { acquireRecipientOwnership, recipientAlreadyOpen, recipientOwnershipUnavailable } from '../src/client/recipient-ownership.js'

const lock = { name: 'original', mode: 'exclusive' } as Lock
const manager = (run: (name: string, options: LockOptions, callback: LockGrantedCallback<Promise<void>>) => Promise<unknown>) => ({ request: run }) as LockManager

test('recovery ownership holds the exact original identity until explicit release settles', async () => {
  let finished = false
  const locks = manager(async (name, options, callback) => {
    assert.equal(name, 'rove.recipient.recovery:document-invitation:http://127.0.0.1:3000:grant')
    assert.deepEqual(options, { mode: 'exclusive', ifAvailable: true })
    await callback(lock); finished = true
  })
  const owner = await acquireRecipientOwnership('document-invitation:http://127.0.0.1:3000:grant', undefined, locks)
  await new Promise(resolve => setImmediate(resolve)); assert.equal(finished, false)
  const first = owner.release(); assert.equal(owner.release(), first)
  await first; assert.equal(finished, true)
})
test('an unavailable lock rejects admission instead of waiting or opening another writer', async () => {
  await assert.rejects(acquireRecipientOwnership('same-grant', undefined, manager(async (_name, _options, callback) => callback(null))), { message: recipientAlreadyOpen })
})
test('cancellation before acquisition never asks the browser to hold a lock', async () => {
  const controller = new AbortController(); controller.abort()
  let called = false
  await assert.rejects(acquireRecipientOwnership('cancelled', controller.signal, manager(async () => { called = true })), { name: 'AbortError' })
  assert.equal(called, false)
})
test('cancellation during browser scheduling refuses the late grant and releases its callback', async () => {
  const controller = new AbortController()
  let release!: () => void, requested!: () => void, finished = false
  const waiting = new Promise<void>(resolve => { release = resolve }), started = new Promise<void>(resolve => { requested = resolve })
  const owner = acquireRecipientOwnership('cancelled-late', controller.signal, manager(async (_name, _options, callback) => {
    requested(); await waiting
    try { await callback(lock) } finally { finished = true }
  }))
  await started; controller.abort(); await assert.rejects(owner, { name: 'AbortError' })
  release(); await new Promise(resolve => setImmediate(resolve)); assert.equal(finished, true)
})
test('an admitted owner remains held until original disposal releases it, even after page cancellation', async () => {
  const controller = new AbortController(); let finished = false
  const owner = await acquireRecipientOwnership('admitted', controller.signal, manager(async (_name, _options, callback) => { await callback(lock); finished = true }))
  controller.abort(); await new Promise(resolve => setImmediate(resolve)); assert.equal(finished, false)
  await owner.release(); assert.equal(finished, true)
})
test('unsupported and failed browser coordination cannot silently construct an unprotected editor', async () => {
  await assert.rejects(acquireRecipientOwnership('unsupported', undefined, null), { message: recipientOwnershipUnavailable })
  for (const locks of [manager(() => { throw new Error('Blocked by browser') }), manager(async () => { throw new Error('Blocked by browser') })]) {
    await assert.rejects(acquireRecipientOwnership('failed', undefined, locks), { message: 'Blocked by browser' })
  }
})
