import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createClientTransport } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'
import { webSearchFixture, type SearchProvider } from '../../../tests/web-search-fixture.js'

const searchRef = 'ROVE_FIXTURE_SEARCH_KEY'
async function until(predicate: () => boolean) {
  const end = Date.now() + 10000
  while (!predicate()) { if (Date.now() > end) throw new Error('Search request did not settle'); await delay(20) }
}

async function fixture(t: test.TestContext, provider: SearchProvider = 'deepseek') {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-web-search-'))
  const service = await webSearchFixture()
  const patch = join(rootDir, 'search.patch.yml')
  await writeFile(patch, JSON.stringify(provider === 'deepseek'
    ? [{ id: 'web-search-deepseek', config: { baseURL: service.baseURL(provider), apiKeyEnv: searchRef } }]
    : [
      { id: 'web-search-deepseek', disabled: true }, { id: 'web', config: { searchProvider: provider } },
      { insert: [{ id: `search-${provider}`, name: `@deepseek-ai/dsh-web-search-${provider}`, config: {
        baseURL: service.baseURL(provider), apiKey: `${provider}-fixture-key`,
        ...(provider === 'exa' ? { searchType: 'neural', highlightsPerResult: 2 } : { model: 'sonar-fixture', maxTokens: 256, searchRecency: 'week' }),
      } }] },
    ]))
  const requests: Array<{ messages: Array<{ role: string; content: unknown }>; tools: Array<{ function: { name: string } }> }> = []
  let planned: string[] | undefined
  const model = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    const queries = planned; planned = undefined
    respondCompletion(response, { choices: [{ message: queries
      ? { tool_calls: [{ id: `search-${requests.length}`, type: 'function', function: { name: 'web_search', arguments: JSON.stringify({ queries }) } }] }
      : { content: 'Search task finished.' } }] })
  })
  await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
  const options = { rootDir, profile: { provider: 'fixture', model: 'search', endpoint: `http://127.0.0.1:${(model.address() as { port: number }).port}`, apiKey: 'separate-model-key' },
    composition: { patches: [patch], settingsPath: join(rootDir, 'profile', 'settings.json') },
  }
  let runtime = await createDesktopRuntime(options)
  let transport = await createClientTransport(runtime.ctx)
  t.after(async () => { try { await runtime.dispose() } finally { model.closeAllConnections(); await new Promise<void>(done => model.close(() => done())); await service.close(); await rm(rootDir, { recursive: true, force: true }) } })
  return { rootDir, service, requests, get ctx() { return runtime.ctx },
    async rpc(method: string, args: Record<string, unknown> = {}) {
      const id = crypto.randomUUID()
      return (await transport.request(id, `/api/${method}`, { type: 'client-request', rpcId: id, method, payload: { args } })).result
    },
    async query(queries: string[]) {
      return runtime.ctx.tools.execute({ agent: runtime.ctx.agent.native(), name: 'web_search', arguments: { queries },
        callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
    },
    async run(queries?: string[]) { planned = queries; return runtime.ctx.agent.run('Find current information and cite sources.') },
    async restart() {
      const resumeSessionId = runtime.ctx.agent.native().id
      await runtime.dispose()
      runtime = await createDesktopRuntime({ ...options, resumeSessionId })
      transport = await createClientTransport(runtime.ctx)
    },
    async timeoutPreset() {
      await runtime.ctx.agentPresets.copy('rove', 'short')
      const preset = await runtime.ctx.agentPresets.resolve('short')
      await writeFile(preset.path, (await readFile(preset.path, 'utf8')).replace('searchTimeoutMs: 60000', 'searchTimeoutMs: 100'))
      await runtime.ctx.agent.select()
      await runtime.ctx.agentPresets.select(runtime.ctx.agent.native(), 'short')
    },
  }
}

test('DeepSeek search uses original credential/settings Remotes, logged requests, source metadata and canonical recovery', async t => {
  const f = await fixture(t)
  assert.ok(f.ctx.appTools.list().some(tool => tool.name === 'web_search'))
  const missing = await f.query(['initial'])
  assert.ok(missing.isError)
  assert.equal(missing.error.info.code, 'WEB_PROVIDER_CREDENTIAL_MISSING')
  assert.match(JSON.stringify(missing), /Settings > Plugins > Plugin configuration > Web search/)
  assert.equal(f.service.requests.length, 0, 'the model key is not reused for search')
  const stored = await f.rpc('credentials/set', { ref: searchRef, value: 'search-key-one' })
  assert.ok(stored.ok, JSON.stringify(stored))
  const described = await f.rpc('credentials/describe', { refs: [searchRef] })
  assert.ok(described.ok)
  assert.match(JSON.stringify(described), /configured.*true/)
  assert.doesNotMatch(JSON.stringify(described), /search-key-one/)
  await f.run(['FIRST_SEARCH', 'FIRST_SEARCH', 'SECOND_SEARCH'])
  assert.equal(f.service.requests.length, 2, 'exact duplicate queries are collapsed')
  assert.ok(f.service.requests.every(row => row.headers['x-api-key'] === 'search-key-one' && row.headers.authorization === 'Bearer search-key-one'))
  const finalTools = JSON.stringify(f.requests.at(-1)!.messages.filter(row => row.role === 'tool'))
  assert.match(finalTools, /SEARCH_RESULT FIRST_SEARCH/)
  assert.match(finalTools, /Cite the relevant URLs/)
  assert.match(finalTools, /Showing the first 8 sources/)
  assert.doesNotMatch(finalTools, /search-key-one|separate-model-key/)
  const log = f.ctx.agent.native().session.snapshotEvents()
  assert.equal(log.filter(event => event.type === 'web/deepseek-search-llm-request').length, 2)
  assert.doesNotMatch(JSON.stringify(log), /search-key-one|separate-model-key/)
  const result = await f.query(['THIRD_SEARCH'])
  assert.equal(result.isError, false)
  assert.equal((result.meta as { sources: unknown[] }).sources.length, 8)
  assert.equal((result.meta as { truncated: boolean }).truncated, true)
  const updated = await f.rpc('settings/update', { ns: 'web-search-deepseek', patch: { maxUses: 2 } })
  assert.ok(updated.ok, JSON.stringify(updated))
  await f.rpc('credentials/set', { ref: searchRef, value: 'search-key-two' })
  await f.restart()
  await f.run(['AFTER_RESTART'])
  assert.equal(f.service.requests.at(-1)!.headers['x-api-key'], 'search-key-two')
  assert.deepEqual(f.service.requests.at(-1)!.body.tools, [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }])
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /SEARCH_RESULT FIRST_SEARCH/)
  const settings = await readFile(join(f.rootDir, 'profile', 'settings.json'), 'utf8')
  assert.doesNotMatch(settings, /search-key/)
  await f.ctx.agent.select()
  await f.ctx.agentPresets.select(f.ctx.agent.native(), 'shell')
  await f.run()
  assert.equal(f.requests.at(-1)!.tools.some(tool => tool.function.name === 'web_search'), false)
  assert.doesNotMatch(JSON.stringify(f.requests.at(-1)!.messages), /Use the web_search tool/)
})

for (const provider of ['deepseek', 'exa', 'perplexity'] as const) {
  test(`${provider} search preserves provider requests, errors, redirect refusal and cancellation`, async t => {
    const f = await fixture(t, provider)
    if (provider === 'deepseek') await f.rpc('credentials/set', { ref: searchRef, value: 'deepseek-fixture-key' })
    await f.run(['PROVIDER_QUERY'])
    const wire = f.service.requests[0]!
    assert.equal(wire.provider, provider)
    assert.equal(wire.headers.authorization, `Bearer ${provider}-fixture-key`)
    if (provider === 'exa') {
      assert.equal(wire.body.numResults, 8)
      assert.equal(wire.body.type, 'neural')
      assert.deepEqual(wire.body.contents, { highlights: { highlightsPerUrl: 2 } })
    } else if (provider === 'perplexity') {
      assert.equal(wire.body.model, 'sonar-fixture')
      assert.equal(wire.body.search_recency_filter, 'week')
      const citations = await f.query(['SEARCH_CITATIONS'])
      assert.equal(citations.isError, false)
      assert.match(JSON.stringify(citations.content), /Perplexity answer/)
      assert.match(JSON.stringify(citations.content), /docs.example.test/)
    } else {
      assert.equal(wire.path, '/deepseek/messages')
      assert.equal(wire.headers['anthropic-version'], '2023-06-01')
      const unsupported = await f.query(['SEARCH_NO_NATIVE_RESULTS'])
      assert.ok(unsupported.isError)
      assert.match(JSON.stringify(unsupported.content), /no web_search_tool_result/)
    }
    for (const query of ['SEARCH_FAIL', 'SEARCH_MALFORMED', 'SEARCH_REDIRECT']) {
      const result = await f.query([query])
      assert.ok(result.isError, query)
      assert.equal(result.error.info.code, 'WEB_PROVIDER_ERROR')
    }
    assert.equal(f.service.redirectHits, 0)
    const empty = await f.query(['SEARCH_EMPTY'])
    assert.equal(empty.isError, false)
    assert.match(JSON.stringify(empty.content), /No results found/)
    const failures: string[] = []
    f.ctx.on('agent/error', event => { failures.push(String(event.error)) })
    const running = f.run(['SEARCH_WAIT']).catch(error => error)
    await until(() => f.service.requests.at(-1)?.query === 'SEARCH_WAIT')
    await f.ctx.agent.cancel()
    const settled = await running
    await until(() => f.service.requests.at(-1)!.cancelled)
    assert.equal(f.ctx.agent.status().phase, 'cancelled', JSON.stringify({ settled: String(settled), failures, native: f.ctx.agent.native().status,
      events: f.ctx.agent.native().session.snapshotEvents().slice(-5) }))
    assert.deepEqual(failures, [])
    const cancelled = f.ctx.agent.native().session.snapshotEvents().findLast(event => event.type === 'turn/end')
    assert.equal(cancelled?.type, 'turn/end')
    if (cancelled?.type === 'turn/end') assert.deepEqual(cancelled.data.reason, { kind: 'aborted', reason: { kind: 'user' } })
    await f.restart()
    await f.run(['RECOVERED_SEARCH'])
    assert.equal(f.ctx.agent.status().phase, 'completed')
    await f.timeoutPreset()
    const timeout = await f.query(['SEARCH_WAIT_TIMEOUT'])
    assert.ok(timeout.isError)
    assert.equal(timeout.error.info.code, 'TOOL_TIMEOUT')
    await until(() => f.service.requests.at(-1)!.cancelled)
  })
}

test('search validation, unavailable selection and provider disposal fail without contacting a different service', async t => {
  const f = await fixture(t)
  await f.rpc('credentials/set', { ref: searchRef, value: 'deepseek-fixture-key' })
  for (const queries of [[], [' '], ['1', '2', '3', '4', '5']]) assert.ok((await f.query(queries)).isError)
  assert.equal(f.service.requests.length, 0)
  await f.ctx.loader.update('include:web-search-deepseek', { disabled: true })
  const result = await f.query(['missing'])
  assert.ok(result.isError)
  assert.equal(result.error.info.code, 'WEB_PROVIDER_CONFIGURED_MISSING')
  const sections = await f.rpc('settings/describe')
  assert.doesNotMatch(JSON.stringify(sections), /web-search-deepseek/)
  assert.equal(f.service.requests.length, 0)
})
