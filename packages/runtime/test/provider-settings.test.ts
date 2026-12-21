import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createClientTransport } from '../dist/index.js'
import { modelRoute } from '../dist/model-profile.js'
import { startResponsesFixture } from '../../../vendor/harness-subagent-codex/tests/responses-fixture.js'
import { startMessagesFixture } from '../../../vendor/harness-subagent-claude-code/tests/messages-fixture.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-provider-settings-'))
  const settingsPath = join(rootDir, 'settings.json')
  const boot = (resumeSessionId?: string) => createDesktopRuntime({
    rootDir, profile: null, deferSessionStart: true, resumeSessionId, composition: { settingsPath },
  })
  let runtime = await boot()
  await runtime.ctx.model.configure(null)
  let transport = await createClientTransport(runtime.ctx)
  t.after(async () => {
    try { await transport.closeAll(); await runtime.dispose() }
    finally { await rm(rootDir, { recursive: true, force: true }) }
  })
  const request = async (method: string, args: Record<string, unknown> = {}) => {
    const id = crypto.randomUUID()
    return (await transport.request(id, `/api/${method}`, { type: 'client-request', rpcId: id, method, payload: { args } })).result
  }
  const value = async (method: string, args: Record<string, unknown> = {}) => {
    const result = await request(method, args)
    assert.ok(result.ok, JSON.stringify(result))
    return result.value
  }
  const section = async () => {
    const snapshot = await value('settings/describe') as { namespaces: Array<{ ns: string; revision: number; value: unknown }> }
    return snapshot.namespaces.find(row => row.ns === 'llm-pi-ai')!
  }
  const provider = async (route: string, api: string, baseURL: string) => {
    const current = await section()
    await value('settings/mutate', { ns: current.ns, expectedRevision: current.revision, ops: [{
      op: 'set', path: ['providers', route], value: {
        api, baseURL, displayName: route, models: [{ id: 'fixture-model' }], apiKeyEnv: 'ROVE_FIXTURE_PROVIDER_API_KEY',
        retryPolicy: { mode: 'normal', maxRetries: 0 },
      },
    }] })
    await value('credentials/set', { ref: 'ROVE_FIXTURE_PROVIDER_API_KEY', value: 'fixture-provider-secret' })
  }
  return { rootDir, settingsPath, request, value, section, provider, get ctx() { return runtime.ctx },
    start: () => runtime.startSession(),
    async select(route: string) { await runtime.ctx.sessionController.selectModel({ sessionId: runtime.ctx.agent.native().id, provider: route, model: 'fixture-model' }) },
    async restart(id: string) {
      await transport.closeAll(); await runtime.dispose()
      runtime = await boot(id)
      await runtime.ctx.model.configure(null)
      transport = await createClientTransport(runtime.ctx)
      await runtime.startSession()
    },
  }
}

test('original provider settings coexist with native routes, reject stale writes and preserve native credential ownership', async t => {
  const f = await fixture(t)
  const requests: Array<{ authorization: string; path: string }> = []
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) { /* Drain actual requests. */ }
    requests.push({ authorization: request.headers.authorization ?? '', path: request.url ?? '' })
    respondCompletion(response, { choices: [{ message: { content: 'Provider answered.' } }] })
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.closeAllConnections(); return new Promise<void>(done => server.close(() => done())) })
  const address = server.address(); assert.ok(address && typeof address !== 'string')
  const url = `http://127.0.0.1:${address.port}/v1`
  const id = 'model-11111111-1111-1111-1111-111111111111'
  const native = { provider: 'native', model: 'fixture-model', endpoint: url, apiKey: 'fixture-native-secret' }
  await f.ctx.model.configure(native, { selectedId: id, profiles: [{ id, name: 'Saved connection', credentialRequired: true, profile: native }] })
  const stale = await f.section()
  await f.provider('custom', 'openai-completions', url)
  const conflict = await f.request('settings/mutate', { ns: stale.ns, expectedRevision: stale.revision, ops: [{ op: 'unset', path: ['providers', 'custom'] }] })
  assert.equal(conflict.ok, false)
  if (!conflict.ok) assert.equal(conflict.error.code, 'settings/conflict')
  assert.deepEqual(f.ctx.llm.listProviders().map(row => row.id).sort(), ['custom', modelRoute(id)].sort())
  await f.start()
  await f.select(modelRoute(id)); await f.ctx.agent.run('Use the saved connection.')
  await f.select('custom'); await f.ctx.agent.run('Use the custom provider.')
  assert.deepEqual(requests.map(row => row.authorization), ['Bearer fixture-native-secret', 'Bearer fixture-provider-secret'])
  const keyRef = `ROVE_ROUTE_${modelRoute(id).replaceAll('-', '_').toUpperCase()}_API_KEY`
  assert.deepEqual(await f.value('credentials/describe', { refs: [keyRef] }), { [keyRef]: { configured: true, writable: false, source: 'app' } })
  assert.equal((await f.request('credentials/set', { ref: keyRef, value: 'replacement' })).ok, false)
  const current = await f.section()
  await f.value('settings/mutate', { ns: current.ns, expectedRevision: current.revision, ops: [{ op: 'unset', path: ['providers', 'custom'] }] })
  await assert.rejects(f.ctx.agent.run('Do not fall back after removing my provider.'))
  assert.equal(requests.length, 2)
  await f.select(modelRoute(id)); await f.ctx.agent.run('Continue with the explicitly selected saved connection.')
  assert.equal(requests.at(-1)!.authorization, 'Bearer fixture-native-secret')
  const override = await f.section()
  await f.value('settings/mutate', { ns: override.ns, expectedRevision: override.revision, ops: [{ op: 'set', path: ['providers', modelRoute(id), 'baseURL'], value: `${url}/override` }] })
  await f.ctx.model.configure({ ...native, endpoint: `${url}/native-edit` }, { selectedId: id, profiles: [{ id, name: 'Edited saved connection', credentialRequired: true, profile: { ...native, endpoint: `${url}/native-edit` } }] })
  await f.ctx.agent.run('The original user settings override the edited base.')
  assert.equal(requests.at(-1)!.path, '/v1/override/chat/completions')
  const edited = await f.section()
  await f.value('settings/mutate', { ns: edited.ns, expectedRevision: edited.revision, ops: [{ op: 'unset', path: ['providers', modelRoute(id)] }] })
  await f.ctx.agent.run('Resetting the override restores the edited saved profile.')
  assert.equal(requests.at(-1)!.path, '/v1/native-edit/chat/completions')
  assert.doesNotMatch(await readFile(f.settingsPath, 'utf8'), /fixture-(?:native|provider)-secret/)
  assert.doesNotMatch(JSON.stringify(await f.value('settings/describe')), /fixture-(?:native|provider)-secret/)
})

for (const api of ['openai-responses', 'anthropic-messages'] as const) {
  test(`${api} executes original file tools and resumes canonical history through persisted provider settings`, { timeout: 30000 }, async t => {
    const f = await fixture(t)
    const input = { file_path: join(f.rootDir, 'evidence.txt') }
    await writeFile(input.file_path, 'provider-tool-evidence')
    const server = api === 'openai-responses'
      ? await startResponsesFixture([{ kind: 'functionCall', name: 'read', arguments: input }, { kind: 'complete', text: 'Read the evidence.' }, { kind: 'complete', text: 'Resumed with evidence.' }])
      : await startMessagesFixture({ kind: 'tool-use', toolName: 'read', input, finalText: 'Read the evidence.' })
    t.after(() => server.close())
    await f.provider('custom', api, server.baseUrl)
    await f.start(); await f.select('custom')
    assert.equal((await f.ctx.agent.run('Read evidence.txt.')).text, 'Read the evidence.')
    assert.equal(server.requests.length, 2)
    assert.match(JSON.stringify(server.requests[1]!.body), /provider-tool-evidence/)
    const events = f.ctx.agent.native().session.snapshotEvents()
    assert.ok(events.some(event => event.type === 'tool/result' && JSON.stringify(event).includes('provider-tool-evidence')))
    const sessionId = f.ctx.agent.native().id
    await f.restart(sessionId)
    assert.equal(f.ctx.model.status(), 'Models available')
    await f.ctx.agent.run('Continue from the saved result.')
    assert.equal(server.requests.length, 3)
    assert.match(JSON.stringify(server.requests[2]!.body), /provider-tool-evidence/)
    assert.equal(f.ctx.agent.native().session.requestHeader()?.config.provider, 'custom')
    assert.doesNotMatch(JSON.stringify(f.ctx.agent.native().session.snapshotEvents()), /fixture-provider-secret/)
  })

  test(`${api} surfaces request failures, cancels a held stream and recovers on the same route`, { timeout: 30000 }, async t => {
    const f = await fixture(t)
    const failures = createServer(async (request, response) => {
      for await (const _chunk of request) { /* Drain actual requests. */ }
      response.writeHead(503, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Provider unavailable for fixture' } }))
    })
    await new Promise<void>(done => failures.listen(0, '127.0.0.1', done))
    t.after(() => { failures.closeAllConnections(); return new Promise<void>(done => failures.close(() => done())) })
    const address = failures.address(); assert.ok(address && typeof address !== 'string')
    await f.provider('custom', api, `http://127.0.0.1:${address.port}/v1`)
    await f.start(); await f.select('custom')
    await assert.rejects(f.ctx.agent.run('Surface a provider failure.'), /Provider unavailable|503/)
    assert.equal(f.ctx.agent.status().phase, 'failed')
    const held = api === 'openai-responses' ? await startResponsesFixture([{ kind: 'hold' }]) : await startMessagesFixture({ kind: 'hold' })
    t.after(() => held.close())
    await f.provider('custom', api, held.baseUrl)
    const running = assert.rejects(f.ctx.agent.run('Cancel the stalled response.'), /cancelled/)
    await held.requestStarted
    assert.equal(await f.ctx.agent.cancel(), true)
    await running
    assert.equal(f.ctx.agent.status().phase, 'cancelled')
    const recovered = api === 'openai-responses'
      ? await startResponsesFixture([{ kind: 'complete', text: 'Recovered provider.' }])
      : await startMessagesFixture({ kind: 'complete', text: 'Recovered provider.' })
    t.after(() => recovered.close())
    await f.provider('custom', api, recovered.baseUrl)
    assert.equal((await f.ctx.agent.run('Retry after recovery.')).text, 'Recovered provider.')
    assert.equal(f.ctx.agent.native().session.requestHeader()?.config.provider, 'custom')
  })
}
