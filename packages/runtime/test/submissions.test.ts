import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRoveRuntime, type TerminalContext } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

const capture = (text: string): TerminalContext => ({ captureId: text, capturedAt: new Date().toISOString(), text,
  kind: 'screen', buffer: 'normal', truncated: false, cols: 80, rows: 24,
  terminal: { id: 'terminal-one', name: 'Shell', initialCwd: '/tmp', phase: 'ready', revision: 1 } })
async function until(check: () => boolean) {
  const deadline = Date.now() + 5000
  while (!check()) { assert.ok(Date.now() < deadline, 'expected observed runtime state'); await new Promise(resolve => setTimeout(resolve, 10)) }
}

test('native admissions use the original FIFO and steering inbox with message-owned terminal context and durable replay', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-submit-'))
  const requests: unknown[] = []
  let held: ServerResponse | undefined
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    if (requests.length === 1) { held = response; return }
    respondCompletion(response, { choices: [{ message: { content: 'Task completed.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address(); assert.ok(address && typeof address === 'object')
  const profile = { provider: 'fixture', model: 'queue', endpoint: `http://127.0.0.1:${address.port}` }
  let runtime = await createRoveRuntime({ rootDir, profile })
  t.after(async () => { server.closeAllConnections(); await runtime.dispose(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(rootDir, { recursive: true, force: true }) })
  const agent = runtime.ctx.agent.native()
  await runtime.ctx.agent.submit('First task', 'queue', 'first')
  await until(() => !!held)
  const queuedCapture = capture('ONLY_QUEUED_CAPTURE')
  queuedCapture.terminal.observedDirectory = { path: '/recorded/local-directory', capturedAt: '2026-12-01T00:00:00.000Z' }
  await runtime.ctx.agent.submit('Second task', 'queue', 'second', [queuedCapture])
  queuedCapture.text = 'MUTATED_AFTER_SUBMISSION'
  queuedCapture.terminal.observedDirectory.path = '/mutated-directory'
  await runtime.ctx.agent.submit('Duplicate request must not repeat', 'queue', 'second')
  await runtime.ctx.agent.submit('Discard this attached task', 'queue', 'discarded', [capture('DISCARDED_CAPTURE')])
  const discarded = agent.inbox.nextTurn.find(message => message.source.kind === 'user' && 'rpcId' in message.source && message.source.rpcId === 'discarded')!
  agent.inbox.remove(discarded.id)
  await runtime.ctx.agent.submit('Correct the current task', 'steer', 'steering', [capture('ONLY_STEERING_CAPTURE')])
  assert.equal(agent.inbox.nextTurn.length, 1)
  assert.equal(agent.inbox.nextStep.length, 1)
  assert.doesNotMatch(JSON.stringify(requests[0]), /ONLY_QUEUED_CAPTURE|ONLY_STEERING_CAPTURE/)
  respondCompletion(held!, { choices: [{ message: { tool_calls: [{ id: 'read-files', type: 'function', function: { name: 'glob', arguments: '{"pattern":"*"}' } }] } }] })
  await agent.whenIdle()
  assert.equal(requests.length, 3)
  assert.match(JSON.stringify(requests[1]), /ONLY_STEERING_CAPTURE/)
  assert.doesNotMatch(JSON.stringify(requests[1]), /ONLY_QUEUED_CAPTURE|Second task/)
  assert.match(JSON.stringify(requests[2]), /ONLY_QUEUED_CAPTURE|Second task/)
  assert.doesNotMatch(JSON.stringify(requests[2]), /MUTATED_AFTER_SUBMISSION|Duplicate request|DISCARDED_CAPTURE/)
  assert.match(JSON.stringify(requests[2]), /recorded\/local-directory/)
  assert.doesNotMatch(JSON.stringify(requests[2]), /mutated-directory/)
  const events = agent.session.snapshotEvents()
  const notices = events.filter(event => event.type === 'user/message' && event.data.source.kind === 'plugin' && event.data.source.plugin === 'rove-terminal-context')
  assert.equal(notices.length, 2)
  await runtime.dispose()
  runtime = await createRoveRuntime({ rootDir, profile, resumeSessionId: agent.id })
  await runtime.ctx.agent.submit('Continue after reopening', 'queue', 'resumed')
  await runtime.ctx.agent.native().whenIdle()
  assert.match(JSON.stringify(requests.at(-1)), /ONLY_QUEUED_CAPTURE/)
  assert.match(JSON.stringify(requests.at(-1)), /ONLY_STEERING_CAPTURE/)
  assert.match(JSON.stringify(requests.at(-1)), /recorded\/local-directory/)
})

test('desktop cancellation retains queued work while invalid and no-model attachment admissions preserve the inbox', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-submit-cancel-'))
  let requests = 0
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) { /* consume the actual model request */ }
    requests++
    if (requests === 1) return
    respondCompletion(response, { choices: [{ message: { content: 'The queued task completed.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address(); assert.ok(address && typeof address === 'object')
  const runtime = await createRoveRuntime({ rootDir, profile: { provider: 'fixture', model: 'queue', endpoint: `http://127.0.0.1:${address.port}` } })
  t.after(async () => { server.closeAllConnections(); await runtime.dispose(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(rootDir, { recursive: true, force: true }) })
  await runtime.ctx.agent.submit('Keep running', 'queue', 'running')
  await until(() => requests === 1)
  await runtime.ctx.agent.submit('Keep this queued task', 'queue', 'queued', [capture('RETAINED_CAPTURE')])
  await runtime.ctx.agent.cancel(true)
  await runtime.ctx.agent.native().whenIdle()
  assert.equal(requests, 1)
  assert.equal(runtime.ctx.agent.status().phase, 'cancelled')
  assert.equal(runtime.ctx.agent.native().inbox.nextTurn.length, 1)
  await runtime.ctx.agent.submit('Resume retained work', 'queue', 'resume-queue')
  await runtime.ctx.agent.native().whenIdle()
  assert.equal(requests, 3)
  assert.equal(runtime.ctx.agent.status().phase, 'completed')
  await assert.rejects(runtime.ctx.agent.submit('', 'queue', 'bad'), /Enter a message/)
  await runtime.ctx.model.configure(null)
  await assert.rejects(runtime.ctx.agent.submit('Explain', 'queue', 'no-model', [capture('NO_MODEL')]), /Connect a model/)
  assert.equal(runtime.ctx.agent.native().inbox.nextTurn.length, 0)
})
