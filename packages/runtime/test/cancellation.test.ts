import { respondCompletion } from '../../../tests/model-fixture.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type RequestListener } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRoveRuntime } from '../dist/index.js'

async function fixture(t: test.TestContext, handler: RequestListener, timeout = 2000) {
  const server = createServer(handler)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-cancel-'))
  const runtime = await createRoveRuntime({ rootDir, profile: { provider: 'test', model: 'controlled', endpoint: `http://127.0.0.1:${address.port}` }, agent: { requestTimeoutMs: timeout } })
  t.after(async () => {
    await runtime.dispose()
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(rootDir, { recursive: true, force: true })
  })
  return runtime
}
function deferred<T = void>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

test('cancel aborts an outstanding model request; no late tools execute and a new turn can run', { timeout: 5000 }, async t => {
  const received = deferred()
  let count = 0
  const f = await fixture(t, (_request, response) => {
    count++
    if (count === 1) { received.resolve(); return }
    response.setHeader('content-type', 'application/json')
    respondCompletion(response, { choices: [{ message: { content: 'Recovered' } }] })
  })
  const pending = assert.rejects(f.ctx.agent.run('Wait for a model'), /cancelled/)
  await received.promise
  assert.equal(await f.ctx.agent.cancel(), true)
  await pending
  assert.equal(f.ctx.agent.status().phase, 'cancelled')
  assert.equal(f.ctx.session.events.filter(event => event.type === 'assistant/message').length, 0)
  assert.equal(await f.ctx.agent.cancel(), false)
  assert.equal((await f.ctx.agent.run('Try again')).text, 'Recovered')
  assert.equal(f.ctx.agent.status().phase, 'completed')
})

test('cancellation between tool calls keeps committed results and skips remaining tools and model rounds', { timeout: 5000 }, async t => {
  const entered = deferred()
  const release = deferred<unknown>()
  let requests = 0
  const f = await fixture(t, (_request, response) => {
    requests++
    response.setHeader('content-type', 'application/json')
    respondCompletion(response, { choices: [{ message: { tool_calls: [
      { id: 'first', type: 'function', function: { name: 'gated', arguments: '{}' } },
      { id: 'second', type: 'function', function: { name: 'module_create', arguments: JSON.stringify({ name: 'should-not-exist', description: 'Skipped' }) } },
    ] } }] })
  })
  f.ctx.appTools.register({ name: 'gated', description: 'Controlled work', parameters: {}, execute: async () => { entered.resolve(); return release.promise } })
  const pending = assert.rejects(f.ctx.agent.run('Two actions'), /cancelled/)
  await entered.promise
  await f.ctx.agent.cancel()
  assert.equal(f.ctx.agent.status().phase, 'cancelling')
  await assert.rejects(f.ctx.agent.run('Overlapping turn'), /already running/)
  release.resolve({ committed: true })
  await pending
  assert.equal(requests, 1)
  assert.equal(f.ctx.modules.list().some(module => module.name === 'should-not-exist'), false)
  assert.equal(f.ctx.session.events.filter(event => event.type === 'agent/action' && event.data.phase === 'cancelled').length, 1)
  assert.equal(f.ctx.agent.status().phase, 'cancelled')
})

test('request timeout includes a stalled response body and releases the active-turn guard', { timeout: 5000 }, async t => {
  const f = await fixture(t, (_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.write('{"choices":')
  }, 100)
  await assert.rejects(f.ctx.agent.run('Stalled response'), /timeout/)
  assert.equal(f.ctx.agent.status().phase, 'failed')
  await assert.rejects(f.ctx.agent.run('Another attempt'), /timeout/)
})

test('a cancelled module tool waiting in the mutation queue never writes its draft', { timeout: 5000 }, async t => {
  const f = await fixture(t, () => {})
  const entered = deferred()
  const release = deferred()
  const blocker = f.ctx.modules.mount({ name: 'trusted-blocker', version: '0.1.0', description: 'Hold the mutation queue', source: 'local', plugin: async () => { entered.resolve(); await release.promise } })
  try {
    await entered.promise
    const controller = new AbortController()
    const queued = assert.rejects(f.ctx.appTools.execute('module_propose', {
      name: 'cancelled-draft', description: 'Should never be saved', summary: 'Cancelled while queued', capabilities: [], baseDigest: null, source: 'return () => {}', icon: 'module',
    }, { signal: controller.signal }), /cancelled/)
    controller.abort(new Error('Queued operation cancelled'))
    release.resolve()
    await blocker
    await queued
    assert.deepEqual(await f.ctx.modules.listDrafts(), [])
  } finally { release.resolve(); await blocker }
})

test('runtime shutdown cancels its active request before disposing services', { timeout: 5000 }, async t => {
  const received = deferred()
  const f = await fixture(t, () => { received.resolve() })
  const agent = f.ctx.agent
  const pending = assert.rejects(agent.run('Keep waiting'), /cancelled/)
  await received.promise
  await f.dispose()
  await pending
  await assert.rejects(agent.run('After shutdown'), /has stopped/)
})
