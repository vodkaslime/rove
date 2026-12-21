import { createDesktopRuntime } from './desktop-runtime.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClientTransport } from '../dist/index.js'
import { remotePackageFixture } from '../../../tests/remote-package-fixture.js'
import { ToolCallId } from '@deepseek-ai/dsh-llm'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-plugin-remotes-'))
  const pkg = await remotePackageFixture(root)
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null, composition: { pluginConfig: pkg.config } })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const transport = await createClientTransport(runtime.ctx)
  const request = (method: string, args: object = {}, id = crypto.randomUUID()) => transport.request(id, `/api/remoteCounter/${method}`, {
    type: 'client-request', rpcId: id, method: `remoteCounter/${method}`, payload: { args },
  })
  return { ...runtime, ...pkg, transport, request }
}

test('an external Loader package contributes strict Remote methods and withdraws them with its entry', async t => {
  const f = await fixture(t)
  assert.equal(f.ctx.typert.local.get('remoteCounter/increment')?.service, 'remoteCounter')
  assert.deepEqual((await f.request('increment', { amount: 2 })).result, { ok: true, value: 2 })
  const invalid = (await f.request('increment', { amount: '2' })).result
  assert.equal(invalid.ok, false)
  if (!invalid.ok) assert.equal(invalid.error.code, 'gateway/input-invalid')
  assert.deepEqual((await f.request('read')).result, { ok: true, value: 2 })
  const mismatched = await f.transport.request('mismatch', '/api/remoteCounter/read', {
    type: 'client-request', rpcId: 'mismatch', method: 'remoteCounter/increment', payload: { args: { amount: 1 } },
  })
  assert.equal(mismatched.result.ok, false)
  if (!mismatched.result.ok) assert.equal(mismatched.result.error.code, 'gateway/bad-request')
  await assert.rejects(f.request('notExported'), /404/)
  await f.ctx.loader.resolve('include:extensions').subtree!.remove('counter')
  await f.ctx.loader.await()
  assert.equal(f.ctx.typert.local.get('remoteCounter/increment'), undefined)
  const withdrawn = (await f.request('increment', { amount: 1 })).result
  assert.equal(withdrawn.ok, false)
  if (!withdrawn.ok) assert.equal(withdrawn.error.code, 'gateway/definition-unavailable')
})

test('new Remote streams deliver values, cancel pending reads and release service listeners', { timeout: 10000 }, async t => {
  const f = await fixture(t)
  assert.deepEqual(await f.transport.open('counter-watch', 'remoteCounter/watch', { args: {} }), { ok: true, value: null })
  assert.deepEqual(await f.transport.next('counter-watch'), { ok: true, value: { value: 0, done: false } })
  const reading = f.transport.next('counter-watch')
  await f.request('increment', { amount: 3 })
  assert.deepEqual(await reading, { ok: true, value: { value: 3, done: false } })
  const pending = f.transport.next('counter-watch')
  await f.transport.close('counter-watch')
  const cancelled = await pending
  assert.equal(cancelled.ok, false)
  if (!cancelled.ok) assert.equal(cancelled.error.code, 'gateway/cancelled')
  assert.deepEqual((await f.request('stats')).result, { ok: true, value: { watching: 0, completed: 1, waiting: 0 } })
  const waiting = f.request('wait', {}, 'counter-wait')
  await new Promise(resolve => setImmediate(resolve))
  await f.transport.close('counter-wait')
  const aborted = (await waiting).result
  assert.equal(aborted.ok, false)
  if (!aborted.ok) assert.equal(aborted.error.code, 'gateway/cancelled')
  await f.transport.open('counter-dispose', 'remoteCounter/watch', { args: {} })
  await f.transport.next('counter-dispose')
  const disposing = f.transport.next('counter-dispose')
  await f.ctx.loader.resolve('include:extensions').subtree!.remove('counter')
  assert.deepEqual(await disposing, { ok: true, value: { value: undefined, done: true } })
})

test('a declared but malformed Typert artifact fails package startup with its identity', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-bad-plugin-remote-'))
  const pkg = await remotePackageFixture(root)
  await writeFile(join(pkg.packageDir, 'schema.js'), 'export const TYPERT = { package: "wrong-package" }\n')
  t.after(() => rm(root, { recursive: true, force: true }))
  await assert.rejects(createDesktopRuntime({ rootDir: root, profile: null, composition: { pluginConfig: pkg.config } }), /remote-counter[\s\S]*wrong-package/)

})

test('closing one Client page cancels only its calls while another page keeps the original shared service', { timeout: 10000 }, async t => {
  const f = await fixture(t)
  const first = f.transport.createPage(), second = f.transport.createPage()
  const request = (page: typeof first, id: string, method: string, args: object = {}) => page.request(id, `/api/remoteCounter/${method}`, {
    type: 'client-request', rpcId: id, method: `remoteCounter/${method}`, payload: { args },
  })
  for (const page of [first, second]) {
    assert.deepEqual(await page.open('shared-stream-id', 'remoteCounter/watch', { args: {} }), { ok: true, value: null })
    assert.deepEqual(await page.next('shared-stream-id'), { ok: true, value: { value: 0, done: false } })
  }
  const firstStream = first.next('shared-stream-id'), secondStream = second.next('shared-stream-id')
  const firstCall = request(first, 'shared-call-id', 'wait'), secondCall = request(second, 'shared-call-id', 'wait')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual((await request(second, 'stats', 'stats')).result, { ok: true, value: { watching: 2, completed: 0, waiting: 2 } })
  await first.dispose()
  assert.equal((await firstStream).ok, false)
  assert.equal((await firstCall).result.ok, false)
  await assert.rejects(request(first, 'closed-page', 'read'), /page is closed/)
  assert.deepEqual((await request(second, 'stats', 'stats')).result, { ok: true, value: { watching: 1, completed: 1, waiting: 1 } })
  assert.deepEqual((await request(second, 'increment', 'increment', { amount: 7 })).result, { ok: true, value: 7 })
  assert.deepEqual(await secondStream, { ok: true, value: { value: 7, done: false } })
  const pending = second.next('shared-stream-id')
  await f.transport.closeAll()
  assert.equal((await pending).ok, false)
  assert.equal((await secondCall).result.ok, false)
  assert.deepEqual((await f.request('stats')).result, { ok: true, value: { watching: 0, completed: 2, waiting: 0 } })
})

test('a cancelled Remote call cannot remove a later call that reuses its page-local request ID', { timeout: 10000 }, async t => {
  const f = await fixture(t)
  const page = f.transport.createPage()
  const waiting = () => page.request('reused-id', '/api/remoteCounter/wait', {
    type: 'client-request', rpcId: 'reused-id', method: 'remoteCounter/wait', payload: { args: {} },
  })
  const previous = waiting()
  await new Promise(resolve => setImmediate(resolve))
  const closing = page.close('reused-id')
  const replacement = waiting()
  await closing
  assert.equal((await previous).result.ok, false)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual((await f.request('stats')).result, { ok: true, value: { watching: 0, completed: 0, waiting: 1 } })
  await page.close('reused-id')
  assert.equal((await replacement).result.ok, false)
  assert.deepEqual((await f.request('stats')).result, { ok: true, value: { watching: 0, completed: 0, waiting: 0 } })
})

test('the agent discovers an installed service and event, uses them in a temporary plugin, and stops seeing removed metadata', async t => {
  const f = await fixture(t)
  const call = async (name: string, args: object) => {
    const result = await f.ctx.tools.execute({ name, arguments: args, agent: f.ctx.agent.native(),
      callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
    if (result.isError) throw new Error(result.error.message)
    return result.value
  }
  const inspect = (method: string, input: object = {}) => call('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method, input })
  assert.match(JSON.stringify(await inspect('services')), /remoteCounter/)
  const service = await inspect('services', { service: 'remoteCounter' })
  assert.match(JSON.stringify(service), /increment\(amount: number\)/)
  assert.match(JSON.stringify(service), /@rove-fixture\/remote-counter/)
  assert.doesNotMatch(JSON.stringify(service), /interface CounterStats/)
  const stats = await inspect('services', { service: 'remoteCounter', member: 'stats(): CounterStats', type: 'CounterStats' })
  assert.match(JSON.stringify(stats), /interface CounterStats/)
  const increment = await inspect('services', { service: 'remoteCounter', member: 'increment(amount: number): number' })
  assert.match(JSON.stringify(increment), /Add an integer from 1 through 10/)
  assert.doesNotMatch(JSON.stringify(increment), /CounterStats/)
  await assert.rejects(inspect('services', { service: 'remoteCounter', member: 'increment' }), /no member.*available signatures/)
  assert.match(JSON.stringify(await inspect('events', { event: 'fixture/counter' })), /count: number/)
  assert.match(JSON.stringify(await inspect('events', { event: 'module/views', type: 'ModuleView' })), /interface ModuleView/)
  assert.match(JSON.stringify(await inspect('events', { event: 'rove/session-event', type: 'SessionEvent' })), /interface SessionEvent/)
  const defined = await call('cordis_define', { plugin: { kind: 'new', idPrefix: 'count' },
    name: 'counter-observer', purpose: 'Observe the installed service through its published API', code: { host: `
      return { inject: ['remoteCounter', 'moduleViews'], apply(ctx) {
        ctx.on('fixture/counter', count => ctx.moduleViews.publish({ module: 'counter-observer', title: 'Counter', text: 'Observed event', values: { count: String(count) } }));
        ctx.remoteCounter.increment(2);
      } }` },
  }) as { pluginId: string; packageId: string }
  await call('cordis_run', { ...defined, mode: 'run' })
  assert.equal(f.ctx.moduleViews.list().find(view => view.module === 'counter-observer')?.values.count, '2')
  await call('cordis_stop', { pluginId: defined.pluginId })
  assert.equal(f.ctx.moduleViews.list().length, 0)
  await f.ctx.loader.resolve('include:extensions').subtree!.remove('counter')
  await f.ctx.loader.await()
  await assert.rejects(inspect('services', { service: 'remoteCounter' }), /not mounted/)
  await assert.rejects(inspect('services', { service: 'remoteCounter', member: 'stats(): CounterStats' }), /not mounted/)
  await assert.rejects(inspect('events', { event: 'fixture/counter' }), /no declaration/)
  assert.doesNotMatch(JSON.stringify(await inspect('services')), /remoteCounter/)
  assert.doesNotMatch(JSON.stringify(await inspect('events')), /fixture\/counter/)
})
