import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from './desktop-runtime.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

test('native model requests retain the original provider idle deadline', { timeout: 15000 }, async t => {
  let received = Promise.withResolvers<ServerResponse>()
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) { /* Read the complete model request before advancing provider time. */ }
    received.resolve(response)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-model-timeout-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: {
    provider: 'local', model: 'delayed-model', endpoint: `http://127.0.0.1:${address.port}`,
  } })
  t.after(async () => {
    t.mock.timers.reset()
    await runtime.dispose()
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(rootDir, { recursive: true, force: true })
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const first = runtime.ctx.agent.run('Wait for the local model to read its prompt.')
    .then(value => ({ value, error: undefined }), error => ({ value: undefined, error }))
  const response = await received.promise
  t.mock.timers.tick(61000)
  respondCompletion(response, { choices: [{ message: { content: 'Prompt processing finished.' } }] })
  const completed = await first
  assert.equal(completed.error, undefined)
  assert.equal(completed.value?.text, 'Prompt processing finished.')
  assert.equal(runtime.ctx.agent.status().phase, 'completed')

  received = Promise.withResolvers<ServerResponse>()
  const stalled = assert.rejects(runtime.ctx.agent.run('Wait for a provider that remains idle.'), /idle timeout after 300000ms/)
  await received.promise
  t.mock.timers.tick(300001)
  await stalled
  assert.equal(runtime.ctx.agent.status().phase, 'failed')
})
