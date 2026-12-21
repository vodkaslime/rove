import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createClientTransport } from '../dist/index.js'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionSearchValue } from '@deepseek-ai/dsh-api-session-controller/types'
import { seedSearchHistory, seedSearchChildren } from '../../../tests/session-search-fixture.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-session-search-'))
  const records = await seedSearchHistory(rootDir)
  const runtimes: Awaited<ReturnType<typeof createDesktopRuntime>>[] = []
  t.after(async () => {
    for (const runtime of runtimes) await runtime.dispose()
    await rm(rootDir, { recursive: true, force: true })
  })
  return { rootDir, records, async open() {
    const runtime = await createDesktopRuntime({ rootDir, profile: null })
    runtimes.push(runtime)
    const transport = await createClientTransport(runtime.ctx)
    const request = (query: string, id = crypto.randomUUID()) => transport.request(id, '/api/session/search', {
      type: 'client-request', rpcId: id, method: 'session/search', payload: { args: { request: { query } } },
    })
    const search = async (query: string) => {
      const response = await request(query)
      assert.ok(response.result.ok, JSON.stringify(response))
      return response.result.value as SessionSearchValue
    }
    return { ...runtime, transport, request, search }
  } }
}

test('the original search Remote reads cold canonical messages, literal phrases and live changes without running Agents', async t => {
  const f = await fixture(t)
  await rm(join(f.rootDir, '.rove/sessions'), { recursive: true })
  const runtime = await f.open()
  const { ctx, search } = runtime
  assert.equal(ctx.agents.get(SessionId(f.records[0]!.id)), undefined)
  const history = join(f.rootDir, '.rove/history')
  const files = (await readdir(history, { recursive: true, withFileTypes: true }))
    .filter(file => file.isFile() && /\.jsonl(?:\.zstd)?$/.test(file.name)).map(file => join(file.parentPath, file.name))
  assert.ok(files.length >= f.records.length)
  const before = await Promise.all(files.map(name => readFile(name)))
  const user = await search('cobalt constellation')
  assert.deepEqual(user.items.map(row => row.sessionId), [f.records[0]!.id])
  assert.match(user.items[0]!.snippet, /cobalt constellation/)
  const assistant = await search('amber lighthouse')
  assert.deepEqual(assistant.items.map(row => row.sessionId), [f.records[1]!.id])
  assert.match(assistant.items[0]!.snippet, /<img src=x onerror=alert\(1\)>/)
  assert.deepEqual((await search('AI')).items, [])
  assert.deepEqual((await search('cobalt OR amber')).items, [])
  assert.equal(ctx.agents.get(SessionId(f.records[0]!.id)), undefined)
  assert.equal(ctx.agent.liveAgents().length, 1)
  const after = await Promise.all(files.map(name => readFile(name)))
  assert.deepEqual(after, before, 'search must not alter the canonical logs')
  await ctx.agent.select(f.records[0]!.id)
  const owner = ctx.agent.native()
  owner.session.append('user/message', createUserMessage({ content: [{ type: 'text', text: 'Live silver orchard' }], source: { kind: 'user' } }), { surfaceOp: 'append' })
  assert.deepEqual((await search('silver orchard')).items.map(row => row.sessionId), [owner.id])
  await runtime.dispose()
  const restarted = await f.open()
  assert.deepEqual((await restarted.search('silver orchard')).items.map(row => row.sessionId), [owner.id])
  assert.equal(restarted.ctx.agents.get(owner.id), undefined)
})

test('an unreadable derived index preserves history and opens after repair and original provider restart', async t => {
  const f = await fixture(t)
  const path = join(f.rootDir, '.rove/search.sqlite')
  await writeFile(path, 'not a SQLite database')
  const runtime = await f.open()
  assert.equal((await runtime.ctx.session.list()).some(row => row.id === f.records[0]!.id), true)
  const failed = await runtime.request('cobalt')
  assert.equal(failed.result.ok, false)
  if (!failed.result.ok) assert.match(failed.result.error.message, /search failed/)
  assert.equal(await readFile(path, 'utf8'), 'not a SQLite database')
  await runtime.dispose()
  await rm(path)
  const repaired = await f.open()
  assert.deepEqual((await repaired.search('cobalt')).items.map(row => row.sessionId), [f.records[0]!.id])
})

test('original search rejects invalid input and propagates Remote cancellation to the provider', async t => {
  const f = await fixture(t)
  const runtime = await f.open()
  for (const query of ['', ' ', 'x'.repeat(501), 'bad\0query']) {
    const response = await runtime.request(query)
    assert.equal(response.result.ok, false)
    if (!response.result.ok) assert.equal(response.result.error.code, 'gateway/bad-request')
  }
  const provider = runtime.ctx.sessionQuery
  const original = provider.searchSessions.bind(provider)
  let entered!: () => void
  const reached = new Promise<void>(resolve => { entered = resolve })
  let aborted = false
  provider.searchSessions = async (_request, exec) => new Promise((_resolve, reject) => {
    exec!.signal!.addEventListener('abort', () => { aborted = true; reject(exec!.signal!.reason) }, { once: true })
    entered()
  })
  const id = crypto.randomUUID()
  const request = runtime.request('cobalt', id)
  try {
    await reached
    await runtime.transport.close(id)
    const response = await request
    assert.equal(response.result.ok, false)
    assert.equal(aborted, true)
  } finally { provider.searchSessions = original }
  assert.equal((await runtime.search('cobalt')).items.length, 1)
})

test('the original controller bounds results and Unicode snippets and returns a narrower query after overflow', async t => {
  const f = await fixture(t)
  const runtime = await f.open()
  for (let index = 0; index < 23; index++) {
    await runtime.ctx.agent.select()
    const session = runtime.ctx.agent.native().session
    session.append('user/message', createUserMessage({ source: { kind: 'user' },
      content: [{ type: 'text', text: `${'😀 '.repeat(100)}common telescope numbered ${index} ${'😀 '.repeat(100)}` }] }), { surfaceOp: 'append' })
    await runtime.ctx.sessions.flush(session)
  }
  const result = await runtime.search('common telescope')
  assert.equal(result.items.length, 20)
  assert.equal(result.hasMore, true)
  assert.equal(new Set(result.items.map(item => item.sessionId)).size, 20)
  for (const item of result.items) {
    assert.ok([...item.snippet].length <= 240)
    assert.equal(item.snippet.isWellFormed(), true)
  }
  const specific = await runtime.search('common telescope numbered 22')
  assert.equal(specific.items.length, 1)
  assert.equal(specific.hasMore, false)
})

test('cold child message hits retain original direct-parent catalogs and one-shot modes without running Agents', async t => {
  const f = await fixture(t)
  const children = await seedSearchChildren(f.rootDir)
  await rm(join(f.rootDir, '.rove/sessions'), { recursive: true })
  const runtime = await f.open()
  const before = runtime.ctx.agents.list().map(agent => agent.id)
  const summaries = await runtime.ctx.session.clientSummaries()
  for (const [query, id, parentId, mode] of [
    [children.childQuery, children.childId, children.parentId, 'continuable'],
    [children.grandchildQuery, children.grandchildId, children.childId, 'one-shot'],
  ] as const) {
    const hits = await runtime.search(query)
    assert.ok(hits.items.some(hit => hit.sessionId === id), JSON.stringify(hits))
    const summary = summaries.find(row => row.sessionId === id)
    assert.equal(summary?.origin, 'subagent')
    assert.equal(summary?.parentSessionId, parentId)
    const catalog = await runtime.ctx.subagents.listChildren(SessionId(parentId))
    const child = catalog.find(row => row.id === id)
    assert.equal(child?.kind, 'child')
    assert.equal(child?.kind === 'child' ? child.mode : undefined, mode)
  }
  assert.deepEqual(runtime.ctx.agents.list().map(agent => agent.id), before)
  assert.equal((await runtime.ctx.session.list()).some(row => row.id === children.childId), false)
})
