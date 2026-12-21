import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

interface Request { model: string; messages: Array<{ role: string; content?: unknown; tool_calls?: unknown[] }> }
function reply(response: ServerResponse, content: string) { respondCompletion(response, { choices: [{ message: { content } }] }) }
function call(response: ServerResponse, name: string, args: unknown) {
  respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: `call-${name}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] })
}
async function until(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 10000
  while (!await check()) { assert.ok(Date.now() < deadline, 'subagent state did not settle'); await new Promise(resolve => setTimeout(resolve, 10)) }
}
async function fixture(t: test.TestContext, respond: (body: Request, response: ServerResponse) => void) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-subagents-'))
  const requests: Request[] = []
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text) as Request
    requests.push(body); respond(body, response)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  const profile = { provider: 'fixture', model: 'subagent-model', endpoint: `http://127.0.0.1:${port}` }
  let runtime = await createRoveRuntime({ rootDir, profile })
  t.after(async () => { server.closeAllConnections(); await runtime.dispose(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(rootDir, { recursive: true, force: true }) })
  return { rootDir, requests, get ctx() { return runtime.ctx }, stop: () => runtime.dispose(), async restart() {
    const id = runtime.ctx.agent.native().id
    await runtime.dispose()
    runtime = await createRoveRuntime({ rootDir, profile, resumeSessionId: id })
  } }
}

for (const provider of ['spawn', 'fork'] as const) test(`${provider} uses the original child driver, model route, tools, history policy and canonical lineage`, async t => {
  let requested = false, read = false
  const childRequests: Request[] = []
  const f = await fixture(t, (body, response) => {
    const users = body.messages.filter(message => message.role === 'user').map(message => JSON.stringify(message.content))
    if (users.some(text => text.includes('CHILD_TASK_MARKER'))) {
      childRequests.push(body)
      if (!read) { read = true; call(response, 'read', { file_path: 'child.txt' }) }
      else reply(response, 'Child inspected the project file.')
    } else if (users.some(text => text.includes('DELEGATE_NOW')) && !requested) {
      requested = true
      call(response, provider === 'spawn' ? 'subagent' : 'subagent_fork', { description: 'Inspect project file', prompt: 'CHILD_TASK_MARKER read child.txt', run_in_background: false })
    } else reply(response, 'Parent completed its work.')
  })
  await writeFile(join(f.rootDir, 'child.txt'), 'CHILD_FILE_EVIDENCE')
  await f.ctx.agent.run('PARENT_HISTORY_MARKER')
  assert.equal((await f.ctx.agent.run('DELEGATE_NOW')).text, 'Parent completed its work.')
  assert.equal(childRequests.length, 2)
  assert.equal(childRequests[0]!.model, 'subagent-model')
  assert.equal(JSON.stringify(childRequests[0]).includes('PARENT_HISTORY_MARKER'), provider === 'fork')
  assert.match(JSON.stringify(childRequests[1]), /CHILD_FILE_EVIDENCE/)
  const parent = f.ctx.agent.native()
  const children = await f.ctx.subagents.listChildren(parent.id)
  assert.equal(children.length, 1)
  assert.equal(children[0]!.kind, 'child')
  const logs = await f.ctx.sessionPersistence.list()
  const child = logs.find(entry => entry.header.parentSession === parent.id)!
  assert.equal(child.header.origin, 'subagent')
  assert.equal(child.header.cwd, f.rootDir)
  const handle = await f.ctx.sessionPersistence.open(child.header.id, 'read')
  try { assert.ok((await handle.read()).events.some(event => event.type === 'assistant/message' && JSON.stringify(event).includes('Child inspected'))) }
  finally { await handle.close() }
  assert.equal((await f.ctx.session.list()).some(row => row.id === child.header.id), false)
  await assert.rejects(f.ctx.agent.select(child.header.id), /Open this child through its parent/)
  assert.equal(f.ctx.agent.native().id, parent.id)
})

test('continuable children keep the app busy, accept follow-ups after restart and retain ownership checks', async t => {
  let childResponse: ServerResponse | undefined, delegated = false
  const f = await fixture(t, (body, response) => {
    const users = body.messages.filter(message => message.role === 'user').map(message => JSON.stringify(message.content))
    if (users.some(text => text.includes('CHILD_BACKGROUND_MARKER'))) {
      if (users.some(text => text.includes('FOLLOW_UP_MARKER'))) reply(response, 'Child continued from durable history.')
      else childResponse = response
    } else if (!delegated) {
      delegated = true
      call(response, 'subagent', { description: 'Check background state', prompt: 'CHILD_BACKGROUND_MARKER' })
    } else reply(response, 'Parent is free for other work.')
  })
  await f.ctx.agent.run('Start a child and keep working')
  await until(() => Boolean(childResponse))
  assert.notEqual(f.ctx.agent.native().status, 'running')
  assert.equal(f.ctx.agent.hasRunningTasks(), true)
  const child = f.ctx.agents.list().find(agent => agent.session.header.origin === 'subagent')!
  assert.ok(child)
  const parent = f.ctx.agent.native()
  reply(childResponse!, 'Child first result.')
  await until(() => !f.ctx.agent.hasRunningTasks())
  const before = (await f.ctx.subagents.listChildren(parent.id)).length
  await f.restart()
  assert.equal((await f.ctx.subagents.listChildren(f.ctx.agent.native().id)).length, before)
  await f.ctx.subagents.sendMessage(f.ctx.agent.native(), child.id, [{ type: 'text', text: 'FOLLOW_UP_MARKER' }], { signal: new AbortController().signal })
  await until(() => f.requests.some(body => JSON.stringify(body).includes('FOLLOW_UP_MARKER')))
  // Original continuations release their live Agent after settlement. Completion
  // belongs to the durable child history, independent of that residency window.
  await until(async () => {
    const handle = await f.ctx.sessionPersistence.open(child.id, 'read')
    try { return (await handle.read()).events.some(event => event.type === 'assistant/message' && JSON.stringify(event).includes('Child continued')) }
    finally { await handle.close() }
  })
  await until(() => !f.ctx.agent.hasRunningTasks())
  const otherId = await f.ctx.agent.select()
  await assert.rejects(f.ctx.subagents.sendMessage(f.ctx.agent.native(), child.id, [{ type: 'text', text: 'Wrong parent' }], { signal: new AbortController().signal }))
  assert.equal(f.ctx.agent.native().id, otherId)
})

test('a failed child remains a failed tool result in the parent canonical history', async t => {
  let delegated = false
  const f = await fixture(t, (body, response) => {
    if (body.messages.some(row => row.role === 'user' && JSON.stringify(row.content).includes('FAILED_CHILD_MARKER'))) {
      response.statusCode = 500
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ error: { message: 'Fixture child provider unavailable', type: 'server_error' } }))
    } else if (!delegated) {
      delegated = true
      call(response, 'subagent', { description: 'Inspect failure result', prompt: 'FAILED_CHILD_MARKER', run_in_background: false })
    } else reply(response, 'The delegated task failed.')
  })
  await f.ctx.agent.run('Delegate a failing task')
  const result = f.ctx.agent.native().session.snapshotEvents().find(event => event.type === 'tool/result')
  assert.equal(result?.type === 'tool/result' && result.data.message.content[0].isError, true)
  assert.match(JSON.stringify(result), /subagent run failed/)
  const child = (await f.ctx.sessionPersistence.list()).find(row => row.header.origin === 'subagent')!
  const handle = await f.ctx.sessionPersistence.open(child.header.id, 'read')
  try { assert.match(JSON.stringify((await handle.read()).events), /Fixture child provider unavailable/) }
  finally { await handle.close() }
  assert.equal(f.ctx.agent.hasRunningTasks(), false)
})

test('workspace shutdown cancels a background child and releases its original Agent owner', async t => {
  let delegated = false, childStarted = false, childClosed = false
  const f = await fixture(t, (body, response) => {
    if (body.messages.some(row => row.role === 'user' && JSON.stringify(row.content).includes('SHUTDOWN_CHILD_MARKER'))) {
      childStarted = true
      response.on('close', () => { childClosed = true })
    } else if (!delegated) {
      delegated = true
      call(response, 'subagent', { description: 'Wait for shutdown', prompt: 'SHUTDOWN_CHILD_MARKER' })
    } else reply(response, 'Parent completed independently.')
  })
  await f.ctx.agent.run('Start background work')
  await until(() => childStarted)
  assert.equal(f.ctx.agent.hasRunningTasks(), true)
  const agents = f.ctx.agents
  await f.stop()
  await until(() => childClosed)
  assert.equal(agents.list().length, 0)
})

for (const installWhileLive of [true, false]) test(`child packages become reviewed workspace source ${installWhileLive ? 'during residency' : 'after release and restart'}`, async t => {
  let delegated = false, stage = 0, childResponse: ServerResponse | undefined
  const host = 'harness.handle("read", () => "Delivered source"); return () => {}'
  const client = 'return { inject: ["slots"], apply(ctx) {} }'
  const f = await fixture(t, (body, response) => {
    const child = body.messages.some(row => row.role === 'user' && JSON.stringify(row.content).includes('CHILD_DELIVERY_MARKER'))
    if (child && stage === 0) {
      stage++
      call(response, 'cordis_define', { plugin: { kind: 'new', idPrefix: 'child' }, name: 'child-source', purpose: 'Deliver source to the workspace', code: { host, client } })
    } else if (child && stage === 1) {
      const receipt = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(String(body.messages.findLast(row => row.role === 'tool')?.content))
      assert.ok(receipt, JSON.stringify(body.messages.findLast(row => row.role === 'tool')))
      stage++
      call(response, 'module_save_plugin', { pluginId: receipt[1], packageId: receipt[2], name: 'delivered-module', icon: 'module' })
    } else if (child) childResponse = response
    else if (!delegated) {
      delegated = true
      call(response, 'subagent', { description: 'Build a persistent module', prompt: 'CHILD_DELIVERY_MARKER' })
    } else reply(response, 'The child is preparing the module.')
  })
  await f.ctx.agent.run('Delegate a module for workspace review')
  await until(() => Boolean(childResponse))
  const parent = f.ctx.agent.native()
  const child = f.ctx.agents.list().find(agent => agent.session.header.origin === 'subagent')!
  assert.ok(child)
  const draft = (await f.ctx.modules.listDrafts())[0]!
  assert.ok(draft, JSON.stringify(f.requests.at(-1)))
  assert.deepEqual(draft.author, { sessionId: child.id, parentSessionId: parent.id })
  assert.equal(f.ctx.modules.list().some(row => row.name === 'delivered-module'), false)
  await assert.rejects(readFile(join(f.rootDir, '.rove/modules/delivered-module/module.json')), { code: 'ENOENT' })
  const before = await f.ctx.modules.inspectDraft(draft.id)
  assert.equal(before.source, host)
  assert.equal(before.clientSource, client)
  assert.equal(before.origin?.sessionId, child.id)
  const finish = async () => {
    reply(childResponse!, 'Saved the module as a project draft for review.')
    await until(() => f.ctx.agents.get(child.id) === undefined)
    assert.equal(f.ctx.dynamicModules.all().some(row => row.sessionId === child.id), false)
  }
  if (!installWhileLive) { await finish(); await f.restart() }
  const reviewed = await f.ctx.modules.inspectDraft(draft.id)
  assert.deepEqual(reviewed.author, draft.author)
  assert.equal(reviewed.digest, before.digest)
  const installed = await f.ctx.modules.applyDraft(draft.id, reviewed.digest, 'prepare')
  assert.equal(installed.sessionId, parent.id)
  assert.notEqual(installed.pluginId, before.origin?.pluginId)
  assert.equal(installed.status, 'available')
  if (installWhileLive) {
    assert.equal(f.ctx.agents.get(child.id), child)
    assert.equal(f.ctx.dynamicCordisRunner.listPlugins(child).length, 1)
    await finish()
  }
  assert.equal(f.ctx.modules.ownerSession('delivered-module'), parent.id)
  assert.equal((await f.ctx.modules.inspectDraft(draft.id)).status, 'applied')
  assert.equal(await readFile(join(f.rootDir, '.rove/modules/delivered-module/client.js'), 'utf8'), client)
})
