import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { createDesktopRuntime } from '../../../packages/runtime/test/desktop-runtime.js'
import { readApplicationActivity, readApplicationState } from '../electron/application-state.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-application-state-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  return { root, ctx: runtime.ctx, id: runtime.ctx.agent.native().id }
}

for (const target of ['agents', 'session-controller']) test(`native state rejects ${target} withdrawal during draft loading and recovers`, { timeout: 30000 }, async t => {
  const { ctx, id } = await fixture(t)
  const started = Promise.withResolvers<void>(), released = Promise.withResolvers<void>()
  const modules = ctx.modules, listDrafts = modules.listDrafts.bind(modules)
  const held = t.mock.method(modules, 'listDrafts', async () => {
    const drafts = await listDrafts()
    started.resolve()
    await released.promise
    return drafts
  })
  const result = readApplicationState(ctx, id).then(value => ({ value }), error => ({ error }))
  await started.promise
  const entry = ctx.loader.resolve(`include:${target}`)
  const withdrawal = entry.update({ disabled: true })
  try {
    const deadline = Date.now() + 5000
    while (ctx.get(target === 'agents' ? 'agent' : 'sessionController')) {
      assert.ok(Date.now() < deadline, 'The original provider must leave the active graph')
      await delay(10)
    }
  } finally { released.resolve() }
  const outcome = await result
  assert.ok('error' in outcome)
  assert.match(outcome.error.message, /^Conversations are unavailable\..*Your terminals remain usable\.$/)
  await withdrawal
  await ctx.loader.await()
  assert.deepEqual(readApplicationActivity(ctx), { sessionId: id, conversationAvailable: target !== 'agents', agentBusy: false })
  await assert.rejects(readApplicationState(ctx, id), /Conversations are unavailable/)
  held.mock.restore()
  await entry.update({ disabled: false })
  await ctx.loader.await()
  const restored = await readApplicationState(ctx, id)
  assert.equal(restored.sessionId, id)
  assert.equal(restored.agentBusy, false)
})

test('native state rejects a provider replaced while selection is pending', { timeout: 30000 }, async t => {
  const { ctx, id } = await fixture(t)
  const started = Promise.withResolvers<void>(), released = Promise.withResolvers<void>()
  const agent = ctx.agent, select = agent.select.bind(agent)
  t.mock.method(agent, 'select', async (...args: Parameters<typeof select>) => {
    const selected = await select(...args)
    started.resolve()
    await released.promise
    return selected
  })
  const result = readApplicationState(ctx, id).then(value => ({ value }), error => ({ error }))
  await started.promise
  try {
    const entry = ctx.loader.resolve('include:agents')
    await entry.update({ disabled: true }); await ctx.loader.await()
    await entry.update({ disabled: false }); await ctx.loader.await()
    await ctx.agent.select(id)
  } finally { released.resolve() }
  const outcome = await result
  assert.ok('error' in outcome)
  assert.match(outcome.error.message, /Conversations are unavailable/)
  assert.equal((await readApplicationState(ctx, id)).sessionId, id)
})

test('native state retains the initiating project while another conversation is selected', { timeout: 30000 }, async t => {
  const { ctx, id, root } = await fixture(t)
  const other = join(root, 'other')
  await mkdir(other)
  const workspace = await ctx.workspaceRegistry.create(other)
  const otherId = SessionId('other-project')
  await ctx.sessionController.create({ sessionId: otherId, workspaceId: workspace.id })
  const started = Promise.withResolvers<void>(), released = Promise.withResolvers<void>()
  const modules = ctx.modules, listDrafts = modules.listDrafts.bind(modules)
  t.mock.method(modules, 'listDrafts', async () => {
    const drafts = await listDrafts()
    started.resolve()
    await released.promise
    return drafts
  })
  const result = readApplicationState(ctx, id)
  await started.promise
  try { await ctx.agent.select(otherId) } finally { released.resolve() }
  const state = await result
  assert.equal(state.sessionId, id)
  assert.equal(state.workspace.rootDir, root)
  assert.equal(ctx.session.selectedId, otherId)
})

test('native state preserves draft read failures', { timeout: 30000 }, async t => {
  const { ctx, id } = await fixture(t)
  const failure = new Error('Draft directory cannot be read')
  t.mock.method(ctx.modules, 'listDrafts', async () => { throw failure })
  await assert.rejects(readApplicationState(ctx, id), error => error === failure)
})

test('native restart checks observe an original Agent without the native conversation adapter', { timeout: 30000 }, async t => {
  const { ctx, id, root } = await fixture(t)
  const requested = Promise.withResolvers<void>()
  const server = createServer(async request => {
    for await (const _chunk of request) { /* Hold a real model request until cancellation. */ }
    requested.resolve()
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())) })
  const address = server.address(); assert.ok(address && typeof address !== 'string')
  await ctx.model.configure({ provider: 'fixture', model: 'fixture', endpoint: `http://127.0.0.1:${address.port}/v1`, apiKey: '' })
  const workspace = await ctx.workspaceRegistry.create(root)
  const other = SessionId('original-owner-activity')
  await ctx.sessionController.create({ sessionId: other, workspaceId: workspace.id })
  await ctx.sessionController.selectModel({ sessionId: other, provider: 'rove', model: 'fixture' })
  const resolved = await ctx.sessionController.resolveAgent(other)
  assert.ok(!('error' in resolved))
  const rpcId = 'native-activity-probe' as SessionRequestId
  await ctx.sessionController.promptFromApp({ sessionId: other, requestId: rpcId, mode: 'queue', content: [{ type: 'text', text: 'Keep this original Agent running.' }] }, { kind: 'user', rpcId })
  await requested.promise
  assert.equal(ctx.agent.statusFor(other), undefined, 'This Agent has no native projection')
  assert.deepEqual(readApplicationActivity(ctx), { sessionId: id, conversationAvailable: true, agentBusy: true })
  await ctx.loader.resolve('include:rove-agent').update({ disabled: true })
  await ctx.loader.await()
  assert.equal(ctx.get('agent'), undefined)
  assert.deepEqual(readApplicationActivity(ctx), { sessionId: id, conversationAvailable: false, agentBusy: true })
  resolved.agent.cancel({ kind: 'user' })
  await resolved.agent.whenIdle()
  assert.deepEqual(readApplicationActivity(ctx), { sessionId: id, conversationAvailable: false, agentBusy: false })
})
