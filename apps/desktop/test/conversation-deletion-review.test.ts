import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../../../packages/runtime/test/desktop-runtime.js'
import { reviewDesktopConversationDeletion } from '../electron/conversation-deletion-review.js'

test('native deletion reviews the live original providers, flushes their history and refuses other data directories', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-delete-review-'))
  const home = join(root, '.rove')
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const ctx = runtime.ctx, id = ctx.agent.native().id
  await ctx.agent.rename(id, 'Review this exact history')
  const result = await reviewDesktopConversationDeletion(ctx, home, id)
  assert.equal(result.title, 'Review this exact history')
  assert.deepEqual(result.review.entries.map(row => row.id), [id])
  assert.equal(result.dataHome, home)
  await assert.rejects(reviewDesktopConversationDeletion(ctx, join(root, 'other'), id), /configured sessionPersistence directory/)
  const entry = ctx.loader.resolve('include:session-query')
  await entry.update({ config: { ...entry.options.config, path: join(root, 'alternate.sqlite') } })
  await ctx.loader.await()
  await assert.rejects(reviewDesktopConversationDeletion(ctx, home, id), /configured sessionQuery directory/)
})

test('native deletion refuses custom storage routes and owners replaced during canonical flush', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-delete-owners-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const ctx = runtime.ctx, id = ctx.agent.native().id, home = join(root, '.rove')
  const domain = ctx.loader.resolve('include:storage-domain')
  await domain.update({ config: { ...domain.options.config, routes: { example: 'json' } } })
  await ctx.loader.await()
  await assert.rejects(reviewDesktopConversationDeletion(ctx, home, id), /JSON storage routes/)
  await domain.update({ config: { backend: 'json', routes: {} } })
  await ctx.loader.await()
  const query = ctx.loader.resolve('include:session-query')
  const persistence = ctx.sessionPersistence, flush = persistence.flush.bind(persistence)
  t.mock.method(persistence, 'flush', async () => { await flush(); await query.update({ disabled: true }); await ctx.loader.await() })
  await assert.rejects(reviewDesktopConversationDeletion(ctx, home, id), /providers changed/)
  await assert.rejects(reviewDesktopConversationDeletion(ctx, home, id), /original dsh-session-query-sqlite provider/)
})
