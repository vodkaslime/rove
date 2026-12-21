import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionSeq, type Session, type SessionEvent } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-persistence'
import { createDesktopRuntime } from './desktop-runtime.js'
import { readConversationEvent, searchConversationEvents, type ConversationEventCursor } from '../../conversation-events/src/search.js'
import { seedSearchChildren } from '../../../tests/session-search-fixture.js'

declare module '@deepseek-ai/dsh-session' {
  interface SessionEventMap {
    'rove/archive-test': { payload: string; nested: { literal: string }; snow: string }
  }
}

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-event-search-'))
  const runtimes: Awaited<ReturnType<typeof createDesktopRuntime>>[] = []
  t.after(async () => {
    for (const runtime of runtimes) await runtime.dispose()
    await rm(rootDir, { recursive: true, force: true })
  })
  return { rootDir, async open() {
    const runtime = await createDesktopRuntime({ rootDir, profile: null })
    runtimes.push(runtime)
    return runtime
  } }
}

function appendMessage(session: Session, text: string) {
  return session.append('user/message', createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }), { surfaceOp: 'append' })
}

test('raw search finds replaced messages, attempts and decoded external event fields in cold original logs', async t => {
  const f = await fixture(t), seed = await f.open()
  const session = seed.ctx.agent.native().session, id = session.id
  const old = appendMessage(session, 'forgotten orchid evidence')
  session.append('assistant/attempt', { turn: 1, step: 1,
    stream: [{ type: 'text-chunks', time0: 0, index: 0, dt: [], texts: ['unpublished violet attempt'] }] })
  session.append('user/message', createUserMessage({ content: [{ type: 'text', text: 'replacement content' }], source: { kind: 'plugin', plugin: 'test' } }),
    { surfaceOp: { op: 'replace', startSeq: old.seq, endSeq: old.seq }, sourceEventSeqs: [old.seq] })
  await seed.dispose()
  const runtime = await f.open(), provider = runtime.ctx.sessionQuery
  // External plugin events use the original durable ignorable-event mechanism.
  const writer = await runtime.ctx.sessionPersistence.open(id, 'write')
  let unknown!: SessionEvent<'rove/archive-test'>
  try {
    const read = await writer.read()
    unknown = { type: 'rove/archive-test', seq: SessionSeq(read.events.length), time: Date.now(), ignorable: true,
      data: { payload: 'external marigold payload', nested: { literal: 'C:\\workspace\\"quoted"[a+b]' }, snow: '😀'.repeat(300) + 'snow lantern' + '😀'.repeat(300) } }
    await writer.append([unknown]); await writer.flush()
  } finally { await writer[Symbol.asyncDispose]() }
  const history = join(f.rootDir, '.rove/history')
  const paths = (await readdir(history, { recursive: true, withFileTypes: true })).filter(row => row.isFile()).map(row => join(row.parentPath, row.name))
  const before = await Promise.all(paths.map(path => readFile(path)))
  const agents = runtime.ctx.agents.list().map(agent => agent.id)
  for (const query of ['forgotten orchid', 'unpublished violet', 'external marigold', 'C:\\workspace\\"quoted"[a+b]', 'snow lantern', 'rove/archive-test', 'literal']) {
    const page = await searchConversationEvents(provider, { query, limit: 20 }, new AbortController().signal)
    assert.ok(page.items.some(hit => hit.sessionId === id), query)
    for (const hit of page.items) { assert.ok([...hit.snippet].length <= 240); assert.ok(hit.snippet.isWellFormed()) }
  }
  const exact = await readConversationEvent(provider, id, unknown.seq, new AbortController().signal)
  assert.deepEqual(exact, unknown)
  assert.deepEqual(runtime.ctx.agents.list().map(agent => agent.id), agents)
  assert.equal(runtime.ctx.agents.get(id), undefined)
  assert.deepEqual(await Promise.all(paths.map(path => readFile(path))), before)
})

test('bounded pages visit every matching raw event once and keep their captured prefix across live appends', async t => {
  const f = await fixture(t), runtime = await f.open(), provider = runtime.ctx.sessionQuery
  const first = runtime.ctx.agent.native().session
  for (let index = 0; index < 5; index++) appendMessage(first, `pagination copper ${index}`)
  await runtime.ctx.agent.select()
  const second = runtime.ctx.agent.native().session
  for (let index = 0; index < 4; index++) appendMessage(second, `pagination copper second ${index}`)
  await runtime.ctx.sessions.flush(first); await runtime.ctx.sessions.flush(second)
  // The original first-prompt title writer records matching title events too.
  // The raw log, including those events, is the independent expected result.
  const expected = [first, second].flatMap(session => session.snapshotEvents()
    .filter(event => JSON.stringify(event.data).includes('pagination copper')).map(event => `${session.id}:${event.seq}`))
  assert.equal(expected.length, 11)
  let cursor: ConversationEventCursor | undefined
  const found: string[] = []
  let appended: string | undefined
  do {
    const page = await searchConversationEvents(provider, { query: 'pagination copper', limit: 2, cursor }, new AbortController().signal)
    assert.ok(page.items.length <= 2)
    found.push(...page.items.map(hit => `${hit.sessionId}:${hit.seq}`))
    cursor = page.next
    if (!appended && cursor) {
      const target = cursor.sessionId === first.id ? first : second
      const event = appendMessage(target, 'pagination copper appended during paging')
      appended = `${target.id}:${event.seq}`
    }
    assert.ok(found.length <= expected.length, JSON.stringify({ found, expected, latest: page.items }))
  } while (cursor)
  assert.deepEqual(found.slice().sort(), expected.slice().sort())
  assert.equal(new Set(found).size, expected.length)
  const refreshed = await searchConversationEvents(provider, { query: 'appended during paging', limit: 20 }, new AbortController().signal)
  assert.deepEqual(refreshed.items.map(hit => `${hit.sessionId}:${hit.seq}`), [appended])
})

test('cancellation reaches original observations and interrupts a scan while releasing its lease', async t => {
  const f = await fixture(t), runtime = await f.open(), provider = runtime.ctx.sessionQuery
  const session = runtime.ctx.agent.native().session
  for (let index = 0; index < 160; index++) appendMessage(session, `scan row ${index}`)
  const observe = provider.observeSession.bind(provider)
  let disposed = 0
  let observed!: () => void
  const observation = new Promise<void>(resolve => { observed = resolve })
  provider.observeSession = async (id, options) => {
    const lease = await observe(id, options)
    observed()
    return { ...lease, [Symbol.dispose]() { disposed++; lease[Symbol.dispose]() } }
  }
  try {
    const controller = new AbortController()
    const pending = searchConversationEvents(provider, { query: 'absent search phrase', limit: 20 }, controller.signal)
    await observation
    setImmediate(() => controller.abort(new Error('query replaced')))
    await assert.rejects(pending, /query replaced|aborted/i)
    assert.equal(disposed, 1)
    let reached!: () => void
    const started = new Promise<void>(resolve => { reached = resolve })
    provider.observeSession = async (_id, options) => new Promise((_resolve, reject) => {
      assert.ok(options?.signal)
      options.signal.addEventListener('abort', () => reject(options.signal!.reason), { once: true })
      reached()
    })
    const readAbort = new AbortController()
    const reading = readConversationEvent(provider, session.id, 0, readAbort.signal)
    await started; readAbort.abort(new Error('reader closed'))
    await assert.rejects(reading, /reader closed/)
  } finally { provider.observeSession = observe }
})

test('an unreadable original observation is an error and does not become an empty result', async t => {
  const f = await fixture(t), runtime = await f.open(), provider = runtime.ctx.sessionQuery
  appendMessage(runtime.ctx.agent.native().session, 'recoverable cedar result')
  const observe = provider.observeSession.bind(provider)
  provider.observeSession = async () => { throw new Error('Original history reader is unavailable') }
  try {
    await assert.rejects(searchConversationEvents(provider, { query: 'cedar', limit: 20 }, new AbortController().signal), /Original history reader/)
  } finally { provider.observeSession = observe }
  const recovered = await searchConversationEvents(provider, { query: 'cedar', limit: 20 }, new AbortController().signal)
  assert.deepEqual(recovered.items.map(hit => hit.type), ['session/title', 'user/message'])
})

test('cold nested child results retain parent identities without activating their Agents', async t => {
  const f = await fixture(t), children = await seedSearchChildren(f.rootDir), runtime = await f.open()
  const agents = runtime.ctx.agents.list().map(agent => agent.id)
  for (const [query, id, parentId] of [[children.childQuery, children.childId, children.parentId],
    [children.grandchildQuery, children.grandchildId, children.childId]]) {
    const result = await searchConversationEvents(runtime.ctx.sessionQuery, { query: query!, limit: 100 }, new AbortController().signal)
    const hit = result.items.find(row => row.sessionId === id)
    assert.ok(hit); assert.equal(hit.parentId, parentId)
    assert.equal((await readConversationEvent(runtime.ctx.sessionQuery, hit.sessionId, hit.seq, new AbortController().signal)).seq, hit.seq)
  }
  assert.deepEqual(runtime.ctx.agents.list().map(agent => agent.id), agents)
})

test('query changes reject earlier page cursors and exact reads return detached values', async t => {
  const f = await fixture(t), runtime = await f.open(), provider = runtime.ctx.sessionQuery
  const session = runtime.ctx.agent.native().session
  const first = appendMessage(session, 'address indigo one')
  appendMessage(session, 'address indigo two')
  const page = await searchConversationEvents(provider, { query: 'address indigo', limit: 1 }, new AbortController().signal)
  assert.ok(page.next)
  await assert.rejects(searchConversationEvents(provider, { query: 'different query', limit: 1, cursor: page.next }, new AbortController().signal), /Refresh event search/)
  const read = await readConversationEvent(provider, session.id, first.seq, new AbortController().signal)
  assert.notEqual(read, first)
  assert.deepEqual(read, first)
  await assert.rejects(readConversationEvent(provider, session.id, session.seq + 10, new AbortController().signal), /no longer available/)
})

test('application message search scopes workspace and conversation, excludes metadata, and fences cursor scope', async t => {
  const f = await fixture(t), runtime = await f.open(), provider = runtime.ctx.sessionQuery
  const first = runtime.ctx.agent.native().session
  appendMessage(first, 'app-search needle one'); appendMessage(first, 'app-search needle two')
  await runtime.ctx.agent.select(); const second = runtime.ctx.agent.native().session
  appendMessage(second, 'app-search needle other')
  const agents = runtime.ctx.agents.list().map(agent => agent.id)
  const base = { query: 'app-search needle', messagesOnly: true, workspace: f.rootDir, sessionId: first.id, limit: 1 }
  const page = await searchConversationEvents(provider, base, new AbortController().signal)
  assert.equal(page.items.length, 1); assert.equal(page.items[0].sessionId, first.id)
  const next = await searchConversationEvents(provider, {...base,cursor:page.next},new AbortController().signal)
  assert.equal(next.items.length,1);assert.notEqual(next.items[0].seq,page.items[0].seq)
  assert.equal((await searchConversationEvents(provider,{...base,workspace:f.rootDir+'/other'},new AbortController().signal)).items.length,0)
  assert.equal((await searchConversationEvents(provider,{...base,query:'user/message'},new AbortController().signal)).items.length,0)
  await assert.rejects(searchConversationEvents(provider,{...base,sessionId:second.id,cursor:page.next},new AbortController().signal),/Refresh/)
  assert.deepEqual(runtime.ctx.agents.list().map(agent => agent.id),agents)
})
