import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from './desktop-runtime.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

for (const target of ['settings', 'credentials', 'storage-json', 'storage-domain', 'session-persistence', 'session-controller', 'agents', 'llm']) {
  test(`runtime closes while Host ${target} is withdrawn`, { timeout: 30000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), 'rove-host-close-'))
    const runtime = await createDesktopRuntime({ rootDir: root, profile: null, deferSessionStart: true, composition: { settingsPath: join(root, 'settings.json') } })
    try {
      await runtime.startSession()
      await runtime.ctx.loader.resolve(`include:${target}`).update({ disabled: true })
      await runtime.ctx.loader.await()
    } finally {
      try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) }
    }
  })
}

for (const target of ['settings', 'credentials', 'storage-json', 'storage-domain', 'session-persistence', 'session-controller', 'agents', 'llm']) {
  test(`original Host ${target} withdrawal and restoration can reopen the canonical conversation and retain native model configuration`, { timeout: 30000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'rove-host-composition-'))
    const requests: Array<{ body: { messages: unknown[] }; authorization?: string }> = []
    const server = createServer(async (request, response) => {
      let text = ''; for await (const chunk of request) text += chunk
      requests.push({ body: JSON.parse(text), authorization: request.headers.authorization })
      respondCompletion(response, { choices: [{ message: { content: 'Host provider completed.' } }] })
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const address = server.address(); assert.ok(address && typeof address !== 'string')
    const runtime = await createDesktopRuntime({ rootDir: root, profile: null, deferSessionStart: true, composition: { settingsPath: join(root, 'settings.json') } })
    t.after(async () => {
      try { await runtime.dispose() }
      finally { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); await rm(root, { recursive: true, force: true }) }
    })
    const { ctx } = runtime
    await ctx.model.configure({ provider: 'fixture', model: 'fixture', endpoint: `http://127.0.0.1:${address.port}/v1`, apiKey: 'host-replacement-fixture-key' })
    await runtime.startSession()
    const id = ctx.agent.native().id
    await ctx.sessionController.selectModel({ sessionId: id, provider: 'rove', model: 'fixture' })
    await ctx.agent.run('Preserve this conversation across provider replacement.')
    const entry = ctx.loader.resolve(`include:${target}`)
    for (let cycle = 0; cycle < 2; cycle++) {
      await entry.update({ disabled: true }); await ctx.loader.await()
      await entry.update({ disabled: false }); await ctx.loader.await()
      assert.equal(ctx.session.selectedId, id, 'Query provider replacement retains native selection')
      await ctx.agent.select(id)
      assert.equal(ctx.agent.native().id, id)
      assert.equal(ctx.agent.hasRunningTasks(), false)
      assert.equal((await ctx.agent.run(`Continue after ${target} cycle ${cycle}.`)).text, 'Host provider completed.')
      assert.match(JSON.stringify(requests.at(-1)!.body.messages), /Preserve this conversation/)
      assert.equal(requests.at(-1)!.authorization, 'Bearer host-replacement-fixture-key')
    }
    assert.equal(requests.length, 3, 'Provider activation never replays a model request')
    assert.doesNotMatch(await readFile(join(root, 'settings.json'), 'utf8'), /host-replacement-fixture-key/)
  })
}

for (const target of ['session-controller', 'agents', 'llm']) {
  test(`withdrawing Host ${target} cancels its active request and permits an explicit continuation without replay`, { timeout: 30000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'rove-host-active-'))
    let count = 0, entered!: () => void, closed!: () => void
    const pending = new Promise<void>(resolve => { entered = resolve })
    const disconnected = new Promise<void>(resolve => { closed = resolve })
    const server = createServer(async (request, response) => {
      for await (const _chunk of request) { /* Consume the actual provider request. */ }
      if (++count === 2) { response.once('close', closed); entered(); return }
      respondCompletion(response, { choices: [{ message: { content: 'Explicit continuation completed.' } }] })
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const address = server.address(); assert.ok(address && typeof address !== 'string')
    const runtime = await createDesktopRuntime({ rootDir: root, profile: null, deferSessionStart: true, composition: { settingsPath: join(root, 'settings.json') } })
    t.after(async () => {
      try { await runtime.dispose() }
      finally { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); await rm(root, { recursive: true, force: true }) }
    })
    const { ctx } = runtime
    await ctx.model.configure({ provider: 'fixture', model: 'fixture', endpoint: `http://127.0.0.1:${address.port}/v1`, apiKey: '' })
    await runtime.startSession()
    const id = ctx.agent.native().id
    await ctx.sessionController.selectModel({ sessionId: id, provider: 'rove', model: 'fixture' })
    await ctx.agent.run('Establish a durable conversation before withdrawal.')
    const running = ctx.agent.run('Wait for an answer while the provider is withdrawn.').then(result => ({ result }), error => ({ error }))
    await pending
    const entry = ctx.loader.resolve(`include:${target}`)
    await entry.update({ disabled: true }); await ctx.loader.await()
    const outcome = await running
    assert.ok('error' in outcome, 'A withdrawn owner cannot report a successful model response')
    await disconnected
    await entry.update({ disabled: false }); await ctx.loader.await()
    assert.equal(ctx.session.selectedId, id)
    await ctx.agent.select(id)
    assert.equal(ctx.agent.hasRunningTasks(), false)
    assert.equal(count, 2, 'Restoring a provider does not retry the interrupted request')
    assert.equal((await ctx.agent.run('Continue explicitly after restoring the provider.')).text, 'Explicit continuation completed.')
    assert.equal(count, 3)
  })
}
