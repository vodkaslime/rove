import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DocumentDragPeers } from '../src/host/document-drag-peers.js'
import type { DragPeerFrame, DragPeerGesture, DragSource } from '../src/shared/document-drag-peer.js'
import type { BlockTransferStatus } from '../src/shared/document-block-transfer.js'

const source: DragSource = { source: { format: 'markdown', path: 'Notes/source.md', documentId: 'source', version: 'v1', text: 'Move this.\n', range: { from: 0, to: 11 } }, ids: [] }
const value: BlockTransferStatus = { key: randomUUID(), kind: 'move', source: 'Notes/source.md', destination: 'Notes/target.md', blockIds: [], createdAt: new Date().toISOString(), state: 'complete', files: [{ path: 'Notes/target.md', kind: 'markdown', links: 0 }, { path: 'Notes/source.md', kind: 'markdown', links: 0 }] }
function fixture(timeout = 200) {
  const writes: string[] = [], held = new Set<string>(), events: string[] = [], stops: (() => void)[] = [], pumps: Promise<void>[] = []
  let execute: (check: () => void) => Promise<BlockTransferStatus> = async check => { check(); writes.push(value.key); return value }
  const peers = new DocumentDragPeers(id => ['one', 'two'].includes(id), () => ({ inspect: async () => value, execute: (_, check) => execute(check) }), timeout, 500)
  const client = async (workspaceId = 'one', hook?: (frame: DragPeerFrame) => Promise<{ error?: string; source?: DragSource } | false | undefined>) => {
    const signal = new AbortController(), pageId = randomUUID(), stream = peers.follow({ workspaceId, pageId }, signal.signal)[Symbol.asyncIterator]()
    const ready = (await stream.next()).value!
    assert.equal(ready.type, 'ready')
    const identity = { workspaceId, scope: 'editor', ticket: ready.ticket }, stop = () => signal.abort()
    stops.push(stop)
    const pump = (async () => {
      for (;;) {
        const item = await stream.next(); if (item.done) return
        const frame = item.value
        events.push(frame.type + ':' + identity.ticket)
        if (frame.type === 'release') { held.delete(identity.ticket); continue }
        if (frame.type === 'retire' || frame.type === 'ready') continue
        const response = await hook?.(frame)
        if (response === false) continue
        if (frame.type === 'hold' && !response?.error) held.add(identity.ticket)
        peers.report({ ...identity, requestId: frame.requestId, ...(response ?? (frame.type === 'prepare' ? { source } : {})) })
      }
    })()
    pumps.push(pump)
    return { ...identity, stop, pageId }
  }
  const dispose = async () => { stops.forEach(stop => stop()); peers.dispose(); await Promise.all(pumps) }
  return { peers, client, writes, held, events, dispose, execute: (work: typeof execute) => { execute = work } }
}
async function offered(f: ReturnType<typeof fixture>) {
  const a = await f.client(), b = await f.client(), token = randomUUID()
  f.peers.offer({ ...a, token })
  return { a, b, token, request: { ...b, token } }
}
const signal = () => new AbortController().signal

test('a live gesture resolves once in the same workspace and end does not cancel claimed review', async () => {
  const f = fixture()
  try {
    const { a, request, token } = await offered(f)
    assert.deepEqual(await f.peers.resolve(request, signal()), source)
    f.peers.end({ ...a, token }, false)
    assert.equal(await f.peers.check(request, signal()), true)
    await assert.rejects(f.peers.resolve(request, signal()), /unavailable/)
    assert.deepEqual(f.writes, [])
  } finally { await f.dispose() }
})
test('guessed tokens, foreign workspaces and the source page cannot resolve a gesture', async () => {
  const f = fixture()
  try {
    const { a, b, token } = await offered(f), c = await f.client('two')
    for (const request of [{ ...b, token: randomUUID() }, { ...a, token }, { ...c, token }]) await assert.rejects(f.peers.resolve(request, signal()), /unavailable/)
    assert.deepEqual(await f.peers.resolve({ ...b, token }, signal()), source)
  } finally { await f.dispose() }
})
test('another destination cannot steal a claimed gesture', async () => {
  const f = fixture()
  try {
    const { request, token } = await offered(f), other = await f.client()
    await f.peers.resolve(request, signal())
    await assert.rejects(f.peers.resolve({ ...other, token }, signal()), /unavailable/)
    assert.equal(f.peers.end({ ...other, token }, true), false)
    assert.equal(await f.peers.check(request, signal()), true)
  } finally { await f.dispose() }
})
test('explicit cancellation, new gestures and source disconnect retire uncommitted offers', async () => {
  for (const mode of ['cancel', 'replace', 'disconnect']) {
    const f = fixture()
    try {
      const { a, request, token } = await offered(f)
      if (mode === 'cancel') f.peers.end({ ...a, token }, true)
      if (mode === 'replace') f.peers.offer({ ...a, token: randomUUID() })
      if (mode === 'disconnect') a.stop()
      await assert.rejects(f.peers.resolve(request, signal()), /unavailable/)
      assert.deepEqual(f.writes, [])
    } finally { await f.dispose() }
  }
})
test('new stream generations invalidate the old ticket and captured source', async () => {
  const f = fixture()
  try {
    const { a, request, token } = await offered(f)
    const controller = new AbortController(), next = f.peers.follow({ workspaceId: a.workspaceId, pageId: a.pageId }, controller.signal)[Symbol.asyncIterator]()
    await next.next()
    assert.throws(() => f.peers.offer({ ...a, token: randomUUID() }), /unavailable/)
    await assert.rejects(f.peers.resolve(request, signal()), /unavailable/)
    controller.abort(); await next.return?.()
    assert.equal(f.peers.end({ ...request, token }, true), false)
  } finally { await f.dispose() }
})
test('source selection errors, invalid payloads and missing answers refuse preparation', async () => {
  for (const response of [{ error: 'The document changed. Preview the transfer again.' }, { source: { ...source, source: { ...source.source, path: '../outside.md' } } as DragSource }, false] as const) {
    const f = fixture(30)
    try {
      const a = await f.client('one', async () => response), b = await f.client(), token = randomUUID()
      f.peers.offer({ ...a, token })
      await assert.rejects(f.peers.resolve({ ...b, token }, signal()))
      assert.deepEqual(f.writes, [])
    } finally { await f.dispose() }
  }
})
test('holds cover every other page before the original transfer writer runs', async () => {
  const f = fixture()
  try {
    const { a, b, token, request } = await offered(f), c = await f.client(), foreign = await f.client('two')
    await f.peers.resolve(request, signal())
    f.execute(async check => { check(); assert.deepEqual(f.held, new Set([a.ticket, c.ticket])); assert.ok(!f.held.has(foreign.ticket)); f.writes.push('original'); return value })
    assert.deepEqual(await f.peers.transfer({ ...b, key: value.key, action: 'apply', token }, signal()), value)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(f.held.size, 0); assert.deepEqual(f.writes, ['original'])
    await assert.rejects(f.peers.check(request, signal()), /unavailable/)
  } finally { await f.dispose() }
})
test('dirty third pages refuse writes and release already acquired source holds', async () => {
  const f = fixture()
  try {
    const { b, token, request } = await offered(f)
    await f.client('one', async frame => frame.type === 'hold' ? { error: 'Unsaved peer draft' } : undefined)
    await f.peers.resolve(request, signal())
    await assert.rejects(f.peers.transfer({ ...b, key: value.key, action: 'apply', token }, signal()), /Unsaved peer draft/)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(f.held.size, 0); assert.deepEqual(f.writes, [])
  } finally { await f.dispose() }
})
test('source disconnection and new pages abort a held write at the original guard', async () => {
  for (const mode of ['disconnect', 'join']) {
    const f = fixture()
    try {
      const { a, b, token, request } = await offered(f)
      await f.peers.resolve(request, signal())
      f.execute(async check => { if (mode === 'disconnect') a.stop(); else await f.client(); check(); throw new Error('Writer must not continue') })
      await assert.rejects(f.peers.transfer({ ...b, key: value.key, action: 'apply', token }, signal()), /window/)
      assert.deepEqual(f.writes, [])
    } finally { await f.dispose() }
  }
})
test('undo redo and continuation reuse the original journal and all live peer holds', async () => {
  const f = fixture()
  try {
    const a = await f.client(), b = await f.client()
    f.execute(async check => { check(); assert.ok(f.held.has(a.ticket)); return value })
    for (const action of ['undo', 'redo', 'resume'] as const) {
      assert.deepEqual(await f.peers.transfer({ ...b, key: value.key, action }, signal()), value)
      await new Promise(resolve => setImmediate(resolve))
      assert.equal(f.held.size, 0)
    }
  } finally { await f.dispose() }
})
test('expired reviews and stale reports cannot authorize later writes', async () => {
  const f = fixture()
  try {
    const { a, request } = await offered(f)
    await f.peers.resolve(request, signal())
    assert.equal(f.peers.report({ ...a, requestId: randomUUID(), source }), false)
    await new Promise(resolve => setTimeout(resolve, 520))
    await assert.rejects(f.peers.check(request, signal()), /unavailable/)
  } finally { await f.dispose() }
})
test('writer failures release holds, allowing the existing history to recover', async () => {
  const f = fixture()
  try {
    const { b, token, request } = await offered(f)
    await f.peers.resolve(request, signal())
    f.execute(async () => { throw new Error('Original filesystem failure') })
    await assert.rejects(f.peers.transfer({ ...b, key: value.key, action: 'apply', token }, signal()), /filesystem/)
    await new Promise(resolve => setImmediate(resolve)); assert.equal(f.held.size, 0)
    f.execute(async check => { check(); return value })
    assert.deepEqual(await f.peers.transfer({ ...b, key: value.key, action: 'resume' }, signal()), value)
  } finally { await f.dispose() }
})

test('bounded claimed reviews cannot accumulate indefinitely on one source page', async () => {
  const f = fixture()
  try {
    const a = await f.client(), b = await f.client(), claims: DragPeerGesture[] = []
    for (let index = 0; index < 8; index++) {
      const token = randomUUID(); f.peers.offer({ ...a, token })
      const request = { ...b, token }; await f.peers.resolve(request, signal()); claims.push(request)
    }
    assert.throws(() => f.peers.offer({ ...a, token: randomUUID() }), /could not prepare/)
    f.peers.end(claims[0]!, true)
    assert.equal(f.peers.offer({ ...a, token: randomUUID() }), true)
  } finally { await f.dispose() }
})
test('aborting destination preparation retires the source request without authorizing writes', async () => {
  const f = fixture()
  try {
    const a = await f.client('one', async () => false), b = await f.client(), token = randomUUID(), lifetime = new AbortController()
    f.peers.offer({ ...a, token })
    const pending = f.peers.resolve({ ...b, token }, lifetime.signal)
    lifetime.abort(new Error('Destination closed'))
    await assert.rejects(pending, /Destination closed/)
    await assert.rejects(f.peers.check({ ...b, token }, signal()), /unavailable/)
    assert.deepEqual(f.writes, [])
  } finally { await f.dispose() }
})

test('a pending original journal receipt reaches held peers without being called complete', async () => {
  const f = fixture()
  try {
    const { b, token, request } = await offered(f)
    await f.peers.resolve(request, signal())
    const pending: BlockTransferStatus = { ...value, state: 'pending', error: 'Original write interrupted' }
    f.execute(async check => { check(); return pending })
    assert.deepEqual(await f.peers.transfer({ ...b, key: value.key, action: 'apply', token }, signal()), pending)
    await new Promise(resolve => setImmediate(resolve)); assert.equal(f.held.size, 0)
    await assert.rejects(f.peers.check(request, signal()), /unavailable/)
  } finally { await f.dispose() }
})
