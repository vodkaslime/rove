import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import { SessionId, SessionLogOffset, SessionSeq, SESSION_FORMAT_VERSION, type SessionHeader } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionPersistence } from '@deepseek-ai/dsh-session-persistence'
import { assertConversationDeletionReview, reviewConversationDeletion } from '../src/conversation-deletion.js'

const event = (seq: number, text: string) => ({ seq: SessionSeq(seq), time: 1000 + seq, type: 'user/message' as const,
  surfaceOp: 'append' as const, data: createUserMessage({ content: [{ type: 'text' as const, text }], source: { kind: 'user' } }) })

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-conversation-deletion-'))
  const contexts: Context[] = []
  t.after(async () => { try { for (const ctx of contexts) await ctx.fiber.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const open = async () => {
    const ctx = new Context(); contexts.push(ctx)
    await ctx.plugin(JsonlSessionPersistence, { root: join(root, 'history'), compression: 'none' })
    return ctx.sessionPersistence
  }
  const persistence = await open()
  const seed = async (id: string, fields: Partial<SessionHeader> = {}) => {
    const writer = await persistence.create({ version: SESSION_FORMAT_VERSION, id: SessionId(id), createdAt: 1000,
      cwd: root, isSeeded: false, ...fields }, fields.isSeeded ? { inheritedEventCount: SessionLogOffset(1) } : undefined)
    try { await writer.append([event(0, `Private message for ${id}`), ...(fields.isSeeded
      ? [{ seq: SessionSeq(1), time: 1001, type: 'session/end-seed' as const, data: { inherited: true as const } }] : [])]) }
    finally { await writer.close() }
  }
  return { root, persistence, open, seed }
}

test('deletion review follows dependent children while retaining independent branches and their children', async t => {
  const f = await fixture(t)
  await f.seed('parent')
  await f.seed('child', { origin: 'subagent', parentSession: SessionId('parent') })
  await f.seed('grandchild', { origin: 'subagent', parentSession: SessionId('child') })
  await f.seed('branch', { isSeeded: true, parentSession: SessionId('parent') })
  await f.seed('branch-child', { origin: 'subagent', parentSession: SessionId('branch') })
  await f.seed('unrelated')
  const review = await reviewConversationDeletion(f.persistence, 'parent')
  assert.deepEqual(review.entries.map(row => [row.id, row.kind, row.eventCount]), [
    ['child', 'subagent', 1], ['grandchild', 'subagent', 1], ['parent', 'conversation', 1],
  ])
  assert.deepEqual(review.retainedBranches, ['branch'])
  assert.equal(JSON.stringify(review).includes('Private message'), false, 'Review metadata does not publish transcript contents')
  assert.equal((await f.persistence.list()).length, 6, 'Review never deletes or hides stored histories')
  assert.deepEqual((await reviewConversationDeletion(f.persistence, 'branch')).entries.map(row => [row.id, row.eventCount]), [['branch', 2], ['branch-child', 1]])
  await assert.rejects(reviewConversationDeletion(f.persistence, 'child'), /together with its parent/)
  await assert.rejects(reviewConversationDeletion(f.persistence, 'missing'), /not found/)
  await assert.rejects(reviewConversationDeletion(f.persistence, ''), /identifier is required/)
})

test('review remains comparable across provider restart and changes after a new message or dependent child', async t => {
  const f = await fixture(t)
  await f.seed('parent')
  const first = await reviewConversationDeletion(f.persistence, 'parent')
  const reader = await f.open()
  const reopened = await reviewConversationDeletion(reader, 'parent')
  assert.deepEqual(reopened, first)
  assert.doesNotThrow(() => assertConversationDeletionReview(first, reopened))
  const writer = await f.persistence.open(SessionId('parent'), 'write')
  try { await writer.append([event(1, 'New work after review')]); await writer.flush() }
  finally { await writer.close() }
  const changed = await reviewConversationDeletion(reader, 'parent')
  assert.notEqual(changed.revision, first.revision)
  assert.throws(() => assertConversationDeletionReview(first, changed), /changed after review/)
  await f.seed('new-child', { origin: 'subagent', parentSession: SessionId('parent') })
  const expanded = await reviewConversationDeletion(reader, 'parent')
  assert.throws(() => assertConversationDeletionReview(changed, expanded), /changed after review/)
  assert.deepEqual(expanded.entries.map(row => row.id), ['new-child', 'parent'])
})

test('review uses read ownership and leaves the original live writer active', async t => {
  const f = await fixture(t)
  await f.seed('parent')
  const writer = await f.persistence.open(SessionId('parent'), 'write')
  try {
    const other = await f.open()
    assert.equal((await reviewConversationDeletion(other, 'parent')).entries[0]!.eventCount, 1)
    await assert.rejects(other.open(SessionId('parent'), 'write'), /owned|writer|ownership/i)
    await writer.append([event(1, 'The same writer still works')]); await writer.flush()
    assert.equal((await reviewConversationDeletion(other, 'parent')).entries[0]!.eventCount, 2)
  } finally { await writer.close() }
})

test('a dependent child appearing during review invalidates the result', async t => {
  const f = await fixture(t)
  await f.seed('parent')
  let lists = 0
  const changing = new Proxy(f.persistence, { get(target, key) {
    if (key === 'list') return async (...args: Parameters<SessionPersistence['list']>) => {
      if (++lists === 2) await f.seed('late-child', { origin: 'subagent', parentSession: SessionId('parent') })
      return target.list(...args)
    }
    const value: unknown = Reflect.get(target, key)
    return typeof value === 'function' ? value.bind(target) : value
  } })
  await assert.rejects(reviewConversationDeletion(changing, 'parent'), /changed during review/)
  assert.deepEqual((await reviewConversationDeletion(f.persistence, 'parent')).entries.map(row => row.id), ['late-child', 'parent'])
})

test('cancellation after opening history closes the reader and exposes no partial review', async t => {
  const f = await fixture(t)
  await f.seed('parent')
  const controller = new AbortController()
  let closed = 0
  const cancelling = new Proxy(f.persistence, { get(target, key) {
    if (key === 'open') return async (...args: Parameters<SessionPersistence['open']>) => {
      const reader = await target.open(...args)
      const close = reader.close.bind(reader)
      reader.close = async () => { closed++; await close() }
      controller.abort(new Error('Review cancelled'))
      return reader
    }
    const value: unknown = Reflect.get(target, key)
    return typeof value === 'function' ? value.bind(target) : value
  } })
  await assert.rejects(reviewConversationDeletion(cancelling, 'parent', controller.signal), /Review cancelled/)
  assert.equal(closed, 1)
  assert.equal((await reviewConversationDeletion(f.persistence, 'parent')).entries[0]!.eventCount, 1)
})
