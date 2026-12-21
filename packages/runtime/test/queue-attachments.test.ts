import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createClientTransport, type TerminalContext } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

const sharp = createRequire(new URL('../../../vendor/harness-attachment-local/package.json', import.meta.url))('sharp')

test('editing mixed queued input retains admitted evidence, original ownership and durable model context', { timeout: 30000 }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-queue-edit-'))
  const requests: unknown[] = []
  const held = Promise.withResolvers<ServerResponse>()
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    if (requests.length === 1) held.resolve(response)
    else respondCompletion(response, { choices: [{ message: { content: 'Reviewed queued evidence.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address(); assert.ok(address && typeof address === 'object')
  const profile = { provider: 'fixture', model: 'queue-images', endpoint: `http://127.0.0.1:${address.port}`, imageInput: true }
  let runtime = await createDesktopRuntime({ rootDir, profile })
  t.after(async () => {
    server.closeAllConnections()
    try { await runtime.dispose() } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(rootDir, { recursive: true, force: true })
    }
  })
  const agent = runtime.ctx.agent.native()
  const controller = runtime.ctx.sessionController
  const transport = await createClientTransport(runtime.ctx)
  const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#467b71' } }).png().toBuffer()
  const capture: TerminalContext = { captureId: 'queue-evidence', capturedAt: new Date().toISOString(), text: 'EDIT_RETAINS_TERMINAL',
    kind: 'screen', buffer: 'normal', truncated: false, cols: 80, rows: 24,
    terminal: { id: 'terminal-one', name: 'Shell', initialCwd: rootDir, phase: 'ready', revision: 1 } }
  await runtime.ctx.agent.submit('Hold the first request', 'queue', 'first')
  const response = await held.promise
  await runtime.ctx.agent.submit('', 'queue', 'mixed', [capture], [
    { type: 'text', text: 'REPLACED_FIRST_TEXT' },
    { type: 'image', mediaType: 'image/png', data: image.toString('base64') },
    { type: 'text', text: 'REPLACED_SECOND_TEXT' },
  ])
  const original = agent.inbox.nextTurn[0]!
  assert.deepEqual(original.content.map(block => block.type), ['text', 'image', 'text'])
  controller.updateQueue({ sessionId: agent.id, itemId: original.id, action: { kind: 'edit', content: [{ type: 'text', text: 'Revised mixed message' }] } })
  const edited = agent.inbox.nextTurn[0]!
  assert.deepEqual(edited.content, [{ type: 'text', text: 'Revised mixed message' }, original.content[1]])
  assert.equal(edited.id, original.id)
  assert.deepEqual(edited.source, original.source)
  assert.deepEqual(original.content.map(block => block.type), ['text', 'image', 'text'], 'The previous frozen occurrence remains unchanged')

  const rpcId = crypto.randomUUID()
  const refused = await transport.request(rpcId, '/api/session/updateQueue', { type: 'client-request', rpcId, method: 'session/updateQueue',
    payload: { args: { request: { sessionId: agent.id, itemId: original.id, action: { kind: 'edit', content: [original.content[1]] } } } } })
  assert.equal(refused.result.ok, false)
  assert.match(JSON.stringify(refused), /QUEUE_EDIT_NON_TEXT/)
  assert.deepEqual(agent.inbox.nextTurn[0], edited)

  controller.updateQueue({ sessionId: agent.id, itemId: original.id, action: { kind: 'edit', content: [] } })
  assert.deepEqual(agent.inbox.nextTurn[0]!.content, [original.content[1]])
  controller.updateQueue({ sessionId: agent.id, itemId: original.id, action: { kind: 'edit', content: [{ type: 'text', text: 'Text added to image' }] } })
  assert.deepEqual(agent.inbox.nextTurn[0]!.content, [original.content[1], { type: 'text', text: 'Text added to image' }])
  controller.updateQueue({ sessionId: agent.id, itemId: original.id, action: { kind: 'steer' } })
  controller.updateQueue({ sessionId: agent.id, itemId: original.id, action: { kind: 'edit', content: [{ type: 'text', text: 'FINAL_EDITED_EVIDENCE' }] } })
  assert.equal(agent.inbox.nextTurn.length, 0)
  assert.equal(agent.inbox.nextStep[0]!.id, original.id)
  assert.deepEqual(agent.inbox.nextStep[0]!.source, original.source)

  await runtime.ctx.agent.submit('REMOVE_PLAIN_MESSAGE', 'queue', 'plain')
  const plain = agent.inbox.nextTurn[0]!
  assert.throws(() => controller.updateQueue({ sessionId: agent.id, itemId: plain.id, action: { kind: 'edit', content: [{ type: 'text', text: '  ' }] } }), /non-whitespace/)
  controller.updateQueue({ sessionId: agent.id, itemId: plain.id, action: { kind: 'remove' } })
  assert.throws(() => controller.updateQueue({ sessionId: agent.id, itemId: plain.id, action: { kind: 'edit', content: [{ type: 'text', text: 'Do not recreate' }] } }), /no longer pending/)

  respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: 'before-queue', type: 'function', function: { name: 'glob', arguments: '{"pattern":"*.unrelated-fixture"}' } }] } }] })
  await agent.whenIdle()
  assert.equal(requests.length, 2)
  assert.doesNotMatch(JSON.stringify(requests[0]), /EDIT_RETAINS_TERMINAL|data:image/)
  assert.match(JSON.stringify(requests[1]), /FINAL_EDITED_EVIDENCE/)
  assert.match(JSON.stringify(requests[1]), /EDIT_RETAINS_TERMINAL/)
  assert.match(JSON.stringify(requests[1]), /data:image\/png;base64,/)
  assert.doesNotMatch(JSON.stringify(requests), /REPLACED_FIRST_TEXT|REPLACED_SECOND_TEXT|REMOVE_PLAIN_MESSAGE/)
  assert.throws(() => controller.updateQueue({ sessionId: agent.id, itemId: original.id, action: { kind: 'edit', content: [{ type: 'text', text: 'Already consumed' }] } }), /no longer pending/)
  await runtime.dispose()
  runtime = await createDesktopRuntime({ rootDir, profile, resumeSessionId: agent.id })
  await runtime.ctx.agent.submit('Continue after restart', 'queue', 'resumed')
  await runtime.ctx.agent.native().whenIdle()
  assert.match(JSON.stringify(requests.at(-1)), /FINAL_EDITED_EVIDENCE/)
  assert.match(JSON.stringify(requests.at(-1)), /EDIT_RETAINS_TERMINAL/)
  assert.match(JSON.stringify(requests.at(-1)), /data:image\/png;base64,/)
})
