import test from 'node:test'
import assert from 'node:assert/strict'
import { SyncReviewSession } from '../src/client/document-sync-review.js'
import type { Request } from '../src/client/controller.js'
import type { SyncReview } from '../src/shared/document-sync.js'
import { resourceUrl } from '../src/shared/markdown-resources.js'

test('comparison resources retain separate per-device bytes, reject uncaptured URLs and release all leases', async () => {
  const path = 'Notes/photo.png', entry = { kind: 'asset' as const, hash: 'a'.repeat(64), bytes: 5 }
  const value: SyncReview = { id: 'review', path, conflict: { path, local: entry, remote: entry },
    local: { entry, resources: [{ path, entry }] }, remote: { entry, resources: [{ path, entry }] } }
  let released = 0, removed = 0
  const session = new SyncReviewSession(value, (async (method, args) => {
    if (method === 'sync.releaseReview') { released++; return null }
    assert.equal(method, 'sync.reviewFile')
    const target = JSON.parse(String(args!.path)); assert.equal(target.id, 'review'); assert.equal(target.path, path)
    const content = target.side === 'local' ? 'local' : 'other'
    return { bytes: 5, data: btoa(content), version: content }
  }) as Request, () => { removed++ })
  const local = session.local.acquireFileUrl(resourceUrl(path)), remote = session.remote.acquireFileUrl(resourceUrl(path))
  const [a, b] = await Promise.all([local.url, remote.url])
  assert.equal(await (await fetch(a)).text(), 'local'); assert.equal(await (await fetch(b)).text(), 'other')
  for (const url of ['https://example.test/photo.png', resourceUrl('Notes/uncaptured.png'), 'file:///etc/passwd'])
    await assert.rejects(session.local.acquireFileUrl(url).url, /not included/)
  await session.dispose(); await session.dispose()
  assert.equal(released, 1); assert.equal(removed, 1)
  await assert.rejects(fetch(a)); await assert.rejects(fetch(b)); local.release(); remote.release()
  await assert.rejects(session.remote.acquireFileUrl(resourceUrl(path)).url, /stopped/)
})

test('closing a comparison prevents late range results from publishing media', async () => {
  const path = 'Notes/sound.wav', entry = { kind: 'asset' as const, hash: 'a'.repeat(64), bytes: 4 }
  const value: SyncReview = { id: 'review', path, conflict: { path, local: entry }, local: { entry, resources: [{ path, entry }] } }
  let complete!: () => void, released = false
  const gate = new Promise<void>(resolve => { complete = resolve })
  const session = new SyncReviewSession(value, (async method => {
    if (method === 'sync.releaseReview') { released = true; complete(); return null }
    await gate; return { bytes: 4, data: btoa('late'), version: 'late' }
  }) as Request, () => {})
  const resource = session.local.acquireFileUrl(resourceUrl(path)), rejected = assert.rejects(resource.url, /closed/)
  await session.dispose(); await rejected; assert.equal(released, true); resource.release()
})
