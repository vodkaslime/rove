import test from 'node:test'
import assert from 'node:assert/strict'
import { attachmentPeerIdentity } from '../src/client/attachment-peer-identity.js'

function storage(initial?: string) {
  let value = initial
  return { getItem: () => value ?? null, setItem: (_key: string, next: string) => { value = next } }
}

test('a window retains its attachment identity across reload and separate windows remain distinct', () => {
  const first = storage(), second = storage(), identity = attachmentPeerIdentity(() => first)
  assert.equal(attachmentPeerIdentity(() => first), identity)
  assert.notEqual(attachmentPeerIdentity(() => second), identity)
})

test('invalid window identity is replaced without accepting stored protocol input', () => {
  const session = storage('not-a-window'), identity = attachmentPeerIdentity(() => session)
  assert.match(identity, /^[a-f0-9-]{36}$/)
  assert.equal(attachmentPeerIdentity(() => session), identity)
})

test('unavailable window storage cannot reuse another owner and hide its retained references', () => {
  const denied = () => { throw new Error('Storage blocked') }
  assert.notEqual(attachmentPeerIdentity(denied), attachmentPeerIdentity(denied))
  const readonly = { getItem: () => null, setItem: () => { throw new Error('Read only') } }
  assert.notEqual(attachmentPeerIdentity(() => readonly), attachmentPeerIdentity(() => readonly))
})
