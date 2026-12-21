import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionSeq } from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createClientTransport, type ClientTransportPage } from '../src/client-transport.js'
import type { ConversationEventSearchPage } from '../../conversation-events/src/search.js'

declare module '@deepseek-ai/dsh-session' {
  interface SessionEventMap { 'rove/remote-search-fixture': { literal: string; arbitrary: { count: number } } }
}

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-event-remotes-'))
  const runtimes: Awaited<ReturnType<typeof createDesktopRuntime>>[] = []
  t.after(async () => { for (const runtime of runtimes) await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  return { async open() {
    const runtime = await createDesktopRuntime({ rootDir, profile: null })
    runtimes.push(runtime)
    const transport = await createClientTransport(runtime.ctx)
    t.after(() => transport.closeAll())
    return { ...runtime, transport }
  } }
}

function invoke(page: ClientTransportPage, method: string, args: object, id: string = crypto.randomUUID()) {
  return page.request(id, `/api/roveConversationEvents/${method}`, {
    type: 'client-request', rpcId: id, method: `roveConversationEvents/${method}`, payload: { args },
  }).then(response => response.result)
}

test('generated event Remotes preserve cold external events, validate input and withdraw with the original Loader', async t => {
  const f = await fixture(t), seed = await f.open()
  const session = seed.ctx.agent.native().session
  session.append('user/message', createUserMessage({ content: [{ type: 'text', text: 'remote hibiscus evidence' }], source: { kind: 'user' } }), { surfaceOp: 'append' })
  await seed.dispose()
  const runtime = await f.open()
  const writer = await runtime.ctx.sessionPersistence.open(session.id, 'write')
  let event!: SessionEvent<'rove/remote-search-fixture'>
  try {
    const snapshot = await writer.read()
    event = { type: 'rove/remote-search-fixture', seq: SessionSeq(snapshot.events.length), time: Date.now(), ignorable: true,
      data: { literal: 'remote hibiscus <script>window.injected = true</script>', arbitrary: { count: 7 } } }
    await writer.append([event]); await writer.flush()
  } finally { await writer[Symbol.asyncDispose]() }
  const agents = runtime.ctx.agents.list().map(agent => agent.id)
  const page = runtime.transport.createPage()
  const result = await invoke(page, 'search', { request: { query: 'remote hibiscus', limit: 100 } })
  assert.equal(result.ok, true)
  const hits = result.value as ConversationEventSearchPage
  assert.ok(hits.items.some(hit => hit.type === event.type && hit.seq === event.seq))
  const exact = await invoke(page, 'read', { sessionId: session.id, seq: event.seq })
  assert.equal(exact.ok, true)
  assert.deepEqual(JSON.parse(exact.value as string), event)
  const invalid = await invoke(page, 'search', { request: { query: 'remote hibiscus', limit: '3' } })
  assert.equal(invalid.ok, false)
  if (!invalid.ok) assert.equal(invalid.error.code, 'gateway/input-invalid')
  assert.deepEqual(runtime.ctx.agents.list().map(agent => agent.id), agents)
  assert.equal(runtime.ctx.agents.get(session.id), undefined)
  assert.deepEqual(runtime.ctx.typert.local.get('roveConversationEvents/search')?.cancellation, { parameter: 'signal' })
  await runtime.ctx.loader.resolve('include').subtree!.remove('conversation-events')
  await runtime.ctx.loader.await()
  assert.equal(runtime.ctx.typert.local.get('roveConversationEvents/search'), undefined)
  const withdrawn = await invoke(page, 'search', { request: { query: 'remote hibiscus', limit: 10 } })
  assert.equal(withdrawn.ok, false)
  if (!withdrawn.ok) assert.equal(withdrawn.error.code, 'gateway/definition-unavailable')
})

test('page cancellation reaches original history reads while another Client keeps its independent request', { timeout: 15000 }, async t => {
  const f = await fixture(t), runtime = await f.open()
  const provider = runtime.ctx.sessionQuery, original = provider.observeSession.bind(provider)
  const waiting = new Set<AbortSignal>()
  let release!: () => void
  const acquired = new Promise<void>(resolve => { release = resolve })
  let hold = true
  provider.observeSession = async (id, options) => {
    if (hold) await new Promise<void>((resolve, reject) => {
      const signal = options!.signal!
      waiting.add(signal)
      if (waiting.size === 2) release()
      signal.addEventListener('abort', () => { waiting.delete(signal); reject(signal.reason) }, { once: true })
    })
    return original(id, options)
  }
  t.after(() => { provider.observeSession = original })
  const first = runtime.transport.createPage(), second = runtime.transport.createPage()
  const request = { sessionId: runtime.ctx.session.selectedId, seq: 0 }
  const firstCall = invoke(first, 'read', request, 'shared-read')
  const secondCall = invoke(second, 'read', request, 'shared-read')
  await acquired
  await first.close('shared-read')
  const cancelled = await firstCall
  assert.equal(cancelled.ok, false)
  if (!cancelled.ok) assert.equal(cancelled.error.code, 'gateway/cancelled')
  assert.equal(waiting.size, 1)
  await second.dispose()
  assert.equal((await secondCall).ok, false)
  assert.equal(waiting.size, 0)
  hold = false
  const retry = await invoke(first, 'read', request)
  assert.equal(retry.ok, true)
})
