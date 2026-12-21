import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { ImageAttachmentRef } from '../../../vendor/harness-attachment/lib/types/index.js'
import type {} from '../../../vendor/harness-subagent/lib/types/index.js'
import type {} from '../../../vendor/harness-api-session-controller/lib/types/index.js'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createClientTransport } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

const sharp = createRequire(new URL('../../../vendor/harness-attachment-local/package.json', import.meta.url))('sharp')
type ModelRequest = { messages: Array<{ role: string; content: unknown }> }
const hasUserText = (body: ModelRequest, text: string) => body.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes(text))
async function until(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 10000
  while (!await check()) { assert.ok(Date.now() < deadline, 'Child image operation did not settle'); await new Promise(done => setTimeout(done, 10)) }
}

test('original child image admission retains request identity, parent authorization and cold attachment reads', { timeout: 30000 }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-child-image-runtime-'))
  const requests: ModelRequest[] = []
  let delegated = false, holdNext = false
  const held = Promise.withResolvers<ServerResponse>()
  const reply = (response: ServerResponse) => respondCompletion(response, { choices: [{ message: { content: 'Reviewed child images.' } }] })
  const server = createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk
    const body = JSON.parse(text) as ModelRequest
    requests.push(body)
    const child = hasUserText(body, 'IMAGE_CHILD_MARKER')
    if (child && holdNext) { holdNext = false; held.resolve(response) }
    else if (child || delegated) reply(response)
    else {
      delegated = true
      respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: 'child', type: 'function', function: {
        name: 'subagent', arguments: JSON.stringify({ description: 'Review image evidence', prompt: 'IMAGE_CHILD_MARKER' }),
      } }] } }] })
    }
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const address = server.address(); assert.ok(address && typeof address === 'object')
  const profile = { provider: 'fixture', model: 'child-images', endpoint: `http://127.0.0.1:${address.port}`, imageInput: true }
  let runtime = await createDesktopRuntime({ rootDir, profile })
  let transport = await createClientTransport(runtime.ctx)
  t.after(async () => {
    server.closeAllConnections()
    try { await transport.closeAll(); await runtime.dispose() } finally {
      await new Promise<void>(done => server.close(() => done())); await rm(rootDir, { recursive: true, force: true })
    }
  })
  const rpc = async (method: string, request: unknown) => {
    const rpcId = crypto.randomUUID()
    return (await transport.request(rpcId, `/api/${method}`, { type: 'client-request', rpcId, method, payload: { args: { request } } })).result
  }
  const parentId = runtime.ctx.agent.native().id
  await runtime.ctx.agent.run('Delegate image inspection')
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  const child = (await runtime.ctx.subagents.listChildren(parentId))[0]!
  assert.equal(child.kind, 'child')
  const image = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#467b71' } }).png().toBuffer()
  const prompt = { parentSessionId: parentId, childSessionId: child.id, mode: 'continuable', delivery: 'queue',
    content: [{ type: 'image', mediaType: 'image/png', data: image.toString('base64'), name: 'runtime-child.png' }] }
  holdNext = true
  const firstId = crypto.randomUUID(), secondId = crypto.randomUUID()
  assert.equal((await rpc('subagents/prompt', { ...prompt, requestId: firstId })).ok, true)
  const response = await held.promise
  assert.equal((await rpc('subagents/prompt', { ...prompt, requestId: secondId })).ok, true)
  reply(response)
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  const handle = await runtime.ctx.sessionPersistence.open(child.id, 'read')
  const log = await handle.read(); await handle.close()
  const messages = log.events.filter(event => event.type === 'user/message').map(event => event.data as {
    source?: { rpcId?: string }; content: Array<{ type: string; attachment?: ImageAttachmentRef }>
  })
  const first = messages.find(message => message.source?.rpcId === firstId)!
  assert.ok(first)
  assert.equal(messages.filter(message => message.source?.rpcId === secondId).length, 1)
  const attachment = first.content.find(part => part.type === 'image')!.attachment!
  assert.equal((await runtime.ctx.sessionController.attachment({ sessionId: child.id, attachmentId: attachment.attachmentId })).data, image.toString('base64'))
  await assert.rejects(runtime.ctx.sessionController.attachment({ sessionId: parentId, attachmentId: attachment.attachmentId }), /not referenced/)
  const unrelated = await runtime.ctx.agent.select()
  const refused = await rpc('subagents/prompt', { ...prompt, parentSessionId: unrelated, requestId: crypto.randomUUID() })
  assert.equal(refused.ok, false)
  assert.match(JSON.stringify(refused), /unauthorized|direct child|parent/i)
  const forged = await rpc('subagents/prompt', { ...prompt, requestId: crypto.randomUUID(), content: [{ type: 'image', attachment }] })
  assert.equal(forged.ok, false, 'Wire prompts must contain image bytes, not fabricated durable references')
  await transport.closeAll(); await runtime.dispose()
  runtime = await createDesktopRuntime({ rootDir, profile, resumeSessionId: parentId })
  transport = await createClientTransport(runtime.ctx)
  assert.equal(runtime.ctx.agents.get(child.id), undefined)
  const before = requests.length
  assert.equal((await runtime.ctx.sessionController.attachment({ sessionId: child.id, attachmentId: attachment.attachmentId })).data, image.toString('base64'))
  assert.equal(runtime.ctx.agents.get(child.id), undefined, 'History image reads must not activate the child')
  assert.equal(requests.length, before)
  const coldImage = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#a15c38' } }).png().toBuffer()
  assert.equal((await rpc('subagents/prompt', { ...prompt, requestId: crypto.randomUUID(), content: [
    { type: 'text', text: 'COLD_CHILD_IMAGE_MARKER' },
    { type: 'image', mediaType: 'image/png', data: coldImage.toString('base64'), name: 'cold-child.png' },
  ] })).ok, true)
  await until(() => requests.slice(before).some(body => hasUserText(body, 'COLD_CHILD_IMAGE_MARKER')))
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  // Parent turns share this endpoint and may follow a child's completion.
  await runtime.ctx.agent.run('PARENT_AFTER_CHILD_IMAGES')
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  assert.ok(hasUserText(requests.at(-1)!, 'PARENT_AFTER_CHILD_IMAGES'))
  assert.doesNotMatch(JSON.stringify(requests.at(-1)), /data:image\/png;base64,/)
  const resumed = requests.slice(before).find(body => hasUserText(body, 'COLD_CHILD_IMAGE_MARKER'))
  assert.ok(resumed, 'The cold child must receive this continuation')
  assert.ok(JSON.stringify(resumed.messages.filter(message => message.role === 'user')).includes(`data:image/png;base64,${coldImage.toString('base64')}`), 'The resumed child must receive the new image bytes')
})
