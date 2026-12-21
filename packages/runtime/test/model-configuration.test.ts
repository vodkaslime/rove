import { createDesktopRuntime } from './desktop-runtime.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClientTransport, testModelProfile, validateModelProfile } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'
import { credentialRef } from '@deepseek-ai/dsh-credentials'

test('model requests resolve credentials without exposing values through settings or recorded errors', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-model-credentials-'))
  const key = 'fixture-key-must-not-be-in-settings'
  const authorizations: string[] = []
  let fail = false
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) { /* Drain the request. */ }
    authorizations.push(request.headers.authorization ?? '')
    if (fail) { response.writeHead(401, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: { message: `Rejected credential ${key}` } })); return }
    respondCompletion(response, { choices: [{ message: { content: 'Connected.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const endpoint = `http://127.0.0.1:${address.port}`
  const runtime = await createDesktopRuntime({ rootDir, profile: { provider: 'fixture', model: 'test', endpoint, apiKey: key } })
  const transport = await createClientTransport(runtime.ctx)
  t.after(async () => {
    await transport.closeAll(); await runtime.dispose()
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(rootDir, { recursive: true, force: true })
  })
  await runtime.ctx.agent.run('Check the model.')
  assert.equal(authorizations[0], `Bearer ${key}`)
  assert.deepEqual(runtime.diagnostics.read().entries, [], 'model configuration must activate its original optional Settings plugin without errors')
  const settings = await transport.request('model-settings', '/api/settings/describe', { type: 'client-request', rpcId: 'model-settings', method: 'settings/describe', payload: { args: {} } })
  assert.doesNotMatch(JSON.stringify(settings), new RegExp(key))
  assert.match(JSON.stringify(settings), /llm-pi-ai/, 'the original adapter Settings section must actually be registered')
  assert.deepEqual(await runtime.ctx.credentials.describe(credentialRef('ROVE_ACTIVE_MODEL_API_KEY')), { configured: true, source: 'app', writable: false })
  fail = true
  await assert.rejects(runtime.ctx.agent.run('Show a failed connection.'), error => {
    assert.doesNotMatch(String(error), new RegExp(key)); return true
  })
  assert.doesNotMatch(JSON.stringify(runtime.ctx.session.events), new RegExp(key))
  assert.doesNotMatch(JSON.stringify(runtime.ctx.agent.native().session.snapshotEvents()), new RegExp(key))
  fail = false
  runtime.diagnostics.clear()
  await runtime.ctx.model.configure({ provider: 'local', model: 'test', endpoint })
  await runtime.ctx.agent.run('Use the keyless endpoint.')
  assert.equal(authorizations.at(-1), 'Bearer rove-local')
  assert.deepEqual(runtime.diagnostics.read().entries, [], 'replacing the model must dispose and register its Settings section cleanly')
})

test('connection checks use the actual adapter, have no tools, and explain authorization and transport failures', async t => {
  let mode: 'ok' | 'auth' | 'not-found' | 'wait' = 'ok'
  const requests: any[] = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    if (mode === 'wait') return
    if (mode !== 'ok') { response.writeHead(mode === 'auth' ? 401 : 404, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: { message: 'fixture-test-secret' } })); return }
    respondCompletion(response, { choices: [{ message: { content: 'OK' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())) })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const profile = { provider: 'test', model: 'test', endpoint: `http://127.0.0.1:${address.port}`, apiKey: 'fixture-test-secret' }
  assert.equal((await testModelProfile(profile)).ok, true)
  assert.ok(!requests[0].tools?.length)
  assert.equal(requests[0].max_tokens ?? requests[0].max_completion_tokens, 16)
  mode = 'auth'
  const denied = await testModelProfile(profile)
  assert.equal(denied.ok, false)
  assert.match(JSON.stringify(denied), /Authentication failed/)
  assert.doesNotMatch(JSON.stringify(denied), /fixture-test-secret/)
  mode = 'not-found'
  assert.match(JSON.stringify(await testModelProfile(profile)), /not found/)
  mode = 'wait'
  assert.match(JSON.stringify(await testModelProfile(profile, undefined, 100)), /respond in time/)
  const abort = new AbortController(); abort.abort()
  assert.match(JSON.stringify(await testModelProfile(profile, abort.signal)), /cancelled/)
  const prior = requests.length
  assert.throws(() => validateModelProfile({ ...profile, endpoint: 'https://user:secret@example.com/v1' }), /without embedded credentials/)
  const invalid = await testModelProfile({ ...profile, apiKey: 'line\nbreak' })
  assert.equal(invalid.ok, false)
  assert.equal(requests.length, prior)
})
