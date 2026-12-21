import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { submitSubagentInput } from '../electron/subagent-input.js'
import { createDesktopRuntime } from '../../../packages/runtime/test/desktop-runtime.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

async function until(check: () => boolean | Promise<boolean>) {
  const end = Date.now() + 10000
  while (!await check()) { assert.ok(Date.now() < end, 'Subagent input did not settle'); await new Promise(done => setTimeout(done, 10)) }
}

test('native child evidence preserves exact parent admission, source identity, cancellation and cold history', { timeout: 40000 }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-child-evidence-host-'))
  const requests: Array<{ messages: Array<{ role: string; content: unknown }> }> = []
  let spawned = false, forked = false
  const server = createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk
    const body = JSON.parse(text) as typeof requests[number]
    requests.push(body)
    const users = body.messages.filter(message => message.role === 'user').map(message => JSON.stringify(message.content)).join('\n')
    const child = users.includes('HOST_CAPTURE_CHILD') || users.includes('HOST_CAPTURE_ONESHOT')
    if (!child && (!spawned || (!forked && users.includes('CREATE_ONESHOT')))) {
      const oneShot = spawned
      if (oneShot) forked = true; else spawned = true
      respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: oneShot ? 'fork' : 'spawn', type: 'function', function: {
        name: oneShot ? 'subagent_fork' : 'subagent', arguments: JSON.stringify({ description: oneShot ? 'Read only' : 'Evidence', prompt: oneShot ? 'HOST_CAPTURE_ONESHOT' : 'HOST_CAPTURE_CHILD', ...(oneShot ? { run_in_background: false } : {}) }),
      } }] } }] })
    } else respondCompletion(response, { choices: [{ message: { content: 'Evidence reviewed.' } }] })
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const port = (server.address() as { port: number }).port
  const profile = { provider: 'fixture', model: 'child-evidence', endpoint: `http://127.0.0.1:${port}`, imageInput: true }
  let runtime = await createDesktopRuntime({ rootDir, profile })
  t.after(async () => {
    server.closeAllConnections()
    try { await runtime.dispose() } finally { await new Promise<void>(done => server.close(() => done())); await rm(rootDir, { recursive: true, force: true }) }
  })
  const parentId = runtime.ctx.agent.native().id
  await runtime.ctx.agent.run('Create an evidence child')
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  const child = (await runtime.ctx.subagents.listChildren(parentId))[0]!
  assert.equal(child.kind, 'child')
  const address = { parentSessionId: parentId, childSessionId: child.id, mode: 'continuable' }
  await runtime.ctx.terminal.openSession({ id: 'evidence', name: 'Historical evidence', cols: 80, rows: 24 })
  await runtime.ctx.terminal.writeSession('evidence', "printf '\\033[2J\\033[HEVIDENCE_BYTES_739\\n'\n")
  await until(async () => (await runtime.ctx.terminal.readSession('evidence')).text.includes('EVIDENCE_BYTES_739'))
  const capture = await runtime.ctx.terminal.readSession('evidence')
  await runtime.ctx.terminal.closeSession('evidence')
  const read = async () => {
    const handle = await runtime.ctx.sessionPersistence.open(child.id, 'read')
    try { return (await handle.read()).events } finally { await handle.close() }
  }
  const send = (requestId: string, content: unknown = [{ type: 'text', text: 'REVIEW_EVIDENCE' }], target: unknown = address,
    owner: unknown = child.id, evidence: unknown = [capture], signal = new AbortController().signal, delivery = 'queue') =>
    submitSubagentInput(runtime.ctx, '', owner, delivery, requestId, evidence, content, target, signal)

  const unrelated = await runtime.ctx.agent.select()
  await assert.rejects(send(randomUUID(), undefined, { ...address, parentSessionId: unrelated }), /parent|child|unauthor/i)
  await assert.rejects(send(randomUUID(), undefined, { ...address, parentSessionId: '' }), /address/)
  await assert.rejects(send(randomUUID(), undefined, { ...address, mode: 'one-shot' }), /continuable|invalid/i)
  await assert.rejects(send(randomUUID(), undefined, address, parentId), /address/)
  await assert.rejects(send(randomUUID(), undefined, address, child.id, [{ ...capture, text: 'x'.repeat(16001) }]), /capture/i)
  await assert.rejects(send(randomUUID(), [{ type: 'file', receiptId: 'forged' }]), /not uploaded/i)
  await assert.rejects(send(randomUUID(), [{ type: 'image', attachment: { attachmentId: 'forged' } }]), /invalid/i)
  await assert.rejects(send('', []), /identity/)
  await assert.rejects(send(randomUUID(), [], address, child.id, []), /message|context/)
  await assert.rejects(send(randomUUID(), undefined, address, child.id, [capture], AbortSignal.abort(new Error('Caller cancelled'))), /Caller cancelled/)

  const firstId = randomUUID()
  assert.deepEqual(await send(firstId), { accepted: true })
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  const events = await read()
  const first = events.find(event => event.type === 'user/message' && event.data.source.kind === 'user' && 'rpcId' in event.data.source && event.data.source.rpcId === firstId)
  assert.equal(first?.type, 'user/message')
  if (first?.type !== 'user/message') throw new Error('Missing admitted child input')
  assert.deepEqual(first.data.source, { kind: 'user', rpcId: firstId, terminalContexts: [capture] })
  const notices = events.filter(event => event.type === 'user/message' && event.data.source.kind === 'plugin' && event.data.source.plugin === 'rove-terminal-context')
  assert.equal(notices.length, 1)
  assert.equal(runtime.ctx.agent.native().id, unrelated, 'Explicit child delivery must not select or impersonate its parent')
  assert.ok(requests.some(request => request.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes('EVIDENCE_BYTES_739'))))

  const parent = runtime.ctx.agents.get(parentId)!
  const unrelatedParent = runtime.ctx.agent.native()
  const stage = (owner: typeof parent, data: Buffer, name: string) => runtime.ctx.fileUploads.upload(owner,
    { data: data.toString('base64'), name }, new AbortController().signal)
  const fileBytes = Buffer.from('Child file bytes\nwith a null: \0 and Unicode: 世界\n')
  const uploaded = await stage(parent, fileBytes, 'child evidence.txt')
  const empty = await stage(parent, Buffer.alloc(0), 'empty.txt')
  const foreign = await stage(unrelatedParent, Buffer.from('Foreign parent'), 'foreign.txt')
  await assert.rejects(send(randomUUID(), [{ type: 'file', receiptId: foreign.receiptId }], address, child.id, []), /not uploaded/)
  await assert.rejects(send(randomUUID(), [{ type: 'file', receiptId: foreign.receiptId }], { ...address, parentSessionId: unrelated }, child.id, []), /parent|child|unauthor/i)
  assert.ok(runtime.ctx.fileUploads.resolve(unrelatedParent, foreign.receiptId), 'Failed lineage admission must retain the parent receipt')
  const fileRequest = randomUUID()
  await send(fileRequest, [{ type: 'file', receiptId: uploaded.receiptId }, { type: 'file', receiptId: empty.receiptId }], address, child.id, [])
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  assert.equal(runtime.ctx.fileUploads.resolve(parent, uploaded.receiptId), undefined)
  await assert.rejects(send(randomUUID(), [{ type: 'file', receiptId: uploaded.receiptId }], address, child.id, []), /not uploaded/)
  const fileEvent = (await read()).find(event => event.type === 'user/message' && 'rpcId' in event.data.source && event.data.source.rpcId === fileRequest)
  assert.equal(fileEvent?.type, 'user/message')
  if (fileEvent?.type !== 'user/message') throw new Error('Missing child file input')
  const files = fileEvent.data.content.filter(part => part.type === 'file')
  assert.equal(files.length, 2)
  for (const [index, file] of files.entries()) {
    const chunks = []; for await (const chunk of runtime.ctx.attachments.readFileStream(file.attachment)) chunks.push(Buffer.from(chunk))
    assert.deepEqual(Buffer.concat(chunks), index === 0 ? fileBytes : Buffer.alloc(0))
  }
  assert.equal(parent.session.snapshotEvents().some(event => event.type === 'user/message' && 'rpcId' in event.data.source && event.data.source.rpcId === fileRequest), false)

  // Cancellation during the real image store operation must precede inbox admission.
  const sharp = createRequire(new URL('../../../vendor/harness-attachment-local/package.json', import.meta.url))('sharp')
  const bytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#467b71' } }).png().toBuffer()
  const attachments = runtime.ctx.attachments
  const original = attachments.admitPromptContent
  const abort = new AbortController()
  attachments.admitPromptContent = async function (...args) {
    const result = await original.apply(this, args)
    abort.abort(new Error('Cancelled after image admission'))
    return result
  }
  const abortedId = randomUUID()
  const retryFile = await stage(parent, fileBytes, 'retry.txt')
  try { await assert.rejects(send(abortedId, [{ type: 'file', receiptId: retryFile.receiptId }, { type: 'image', mediaType: 'image/png', data: bytes.toString('base64') }], address, child.id, [capture], abort.signal), /Cancelled after image admission/) }
  finally { attachments.admitPromptContent = original }
  assert.equal((await read()).some(event => event.type === 'user/message' && 'rpcId' in event.data.source && event.data.source.rpcId === abortedId), false)
  assert.ok(runtime.ctx.fileUploads.resolve(parent, retryFile.receiptId))
  await send(randomUUID(), [{ type: 'file', receiptId: retryFile.receiptId }], address, child.id, [])
  await until(() => !runtime.ctx.agent.hasRunningTasks())

  await runtime.ctx.agent.select(parentId)
  await runtime.ctx.agent.run('CREATE_ONESHOT')
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  const oneShot = (await runtime.ctx.subagents.listChildren(parentId)).find(row => row.kind === 'child' && row.mode === 'one-shot')!
  assert.ok(oneShot)
  await assert.rejects(send(randomUUID(), [], { ...address, childSessionId: oneShot.id }, oneShot.id), /one-shot|resum|continuable/i)
  const refusedFile = await stage(parent, fileBytes, 'one-shot.txt')
  await assert.rejects(send(randomUUID(), [{ type: 'file', receiptId: refusedFile.receiptId }], { ...address, childSessionId: oneShot.id }, oneShot.id, []), /one-shot|resum|continuable/i)
  assert.ok(runtime.ctx.fileUploads.resolve(parent, refusedFile.receiptId), 'Read-only child refusal must retain the receipt')
  await runtime.dispose()
  runtime = await createDesktopRuntime({ rootDir, profile, resumeSessionId: unrelated })
  assert.equal(runtime.ctx.agents.get(parentId), undefined)
  await assert.rejects(send(randomUUID()), /parent conversation is unavailable/)
  const liveUnrelated = runtime.ctx.agent.native()
  const retained = await stage(liveUnrelated, fileBytes, 'unavailable.txt')
  await assert.rejects(send(randomUUID(), [{ type: 'file', receiptId: retained.receiptId }], address, child.id, []), /parent conversation is unavailable/)
  assert.ok(runtime.ctx.fileUploads.resolve(liveUnrelated, retained.receiptId))
  await runtime.ctx.agent.select(parentId)
  assert.equal(runtime.ctx.agents.get(child.id), undefined)
  const before = requests.length
  const historical = await read()
  assert.equal(runtime.ctx.agents.get(child.id), undefined)
  assert.equal(requests.length, before)
  const coldFile = await stage(runtime.ctx.agents.get(parentId)!, fileBytes, 'cold.txt')
  assert.equal(runtime.ctx.agents.get(child.id), undefined, 'Staging a child draft must not activate the child')
  assert.equal(requests.length, before, 'Staging a child draft must not invoke a model')
  const coldFileId = randomUUID()
  await send(coldFileId, [{ type: 'file', receiptId: coldFile.receiptId }], address, child.id, [])
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  assert.ok((await read()).some(event => event.type === 'user/message' && 'rpcId' in event.data.source && event.data.source.rpcId === coldFileId))
  const captureOnlyId = randomUUID()
  assert.deepEqual(await send(captureOnlyId, [], address, child.id, [capture], new AbortController().signal, 'steer'), { accepted: true })
  await until(() => !runtime.ctx.agent.hasRunningTasks())
  const resumed = await read()
  const captureOnly = resumed.find(event => event.type === 'user/message' && 'rpcId' in event.data.source && event.data.source.rpcId === captureOnlyId)
  assert.equal(captureOnly?.type, 'user/message')
  if (captureOnly?.type === 'user/message') assert.deepEqual(captureOnly.data.content, [], 'Source evidence must not invent user-authored text')
  assert.ok(resumed.length > historical.length)
  assert.equal(resumed.filter(event => event.type === 'user/message' && event.data.source.kind === 'plugin' && event.data.source.plugin === 'rove-terminal-context').length, 2, 'Historical evidence must not be expanded again on cold continuation')
  const historicalFiles = resumed.find(event => event.type === 'user/message' && 'rpcId' in event.data.source && event.data.source.rpcId === fileRequest)
  assert.deepEqual(historicalFiles, fileEvent, 'Canonical child files must survive a Host restart')
})
