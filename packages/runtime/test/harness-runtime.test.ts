import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { Context, Service } from '@deepseek-ai/cordis'
import { createRoveRuntime } from '../dist/index.js'
import { createSandbox, evaluateHostCode, precheckCode } from '@deepseek-ai/dsh-cordis-host-runner/sandbox'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-harness-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null, modules: { vmTimeoutMs: 50 } })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const install = async (name: string, source: string) => {
    const draft = await runtime.ctx.modules.proposeSource({ name, description: 'Harness runtime', summary: 'Exercise the upstream runtime', source, capabilities: [], baseDigest: null })
    const review = await runtime.ctx.modules.inspectDraft(draft.id)
    return runtime.ctx.modules.applyDraft(draft.id, review.digest)
  }
  return { ...runtime, rootDir, install }
}
async function until(predicate: () => boolean) {
  const deadline = Date.now() + 2000
  while (!predicate()) { if (Date.now() > deadline) throw new Error('Condition timed out'); await delay(10) }
}

test('Harness compiles an async Host body without executing it and reports synchronous evaluation timeout', async () => {
  assert.doesNotThrow(() => precheckCode('throw new Error("must not execute")', 'code.host'))
  assert.throws(() => precheckCode('return {', 'code.host'), /failed to parse/)
  assert.throws(() => precheckCode('export default {}', 'code.host'), /failed to parse/)
  await assert.rejects(evaluateHostCode(createSandbox('timeout'), 'while (true) {}', 'timeout', 25), /timed out/)
  const sandbox = createSandbox('globals')
  assert.equal(await evaluateHostCode(sandbox, 'return typeof process', 'globals', 50), 'undefined')
  assert.equal(await evaluateHostCode(sandbox, 'return typeof Buffer', 'globals', 50), 'undefined')
  await assert.rejects(evaluateHostCode(sandbox, 'fetch("https://example.com")', 'globals', 50), /cordis web service/)
  await assert.rejects(evaluateHostCode(sandbox, 'setTimeout(() => {}, 1)', 'globals', 50), /cordis timer service/)
  assert.equal(await evaluateHostCode(sandbox, 'return atob(btoa("hello"))', 'globals', 50), 'hello')
})

test('Host execution shares the application process and uses services without manifest permission grants', async t => {
  const f = await fixture(t)
  class Observation extends Service {
    constructor(ctx: Context) { super(ctx, 'observation') }
    pid() { return process.pid }
    data() { return { array: [], date: new Date(), error: new Error('host') } }
  }
  await f.ctx.plugin(Observation)
  const module = await f.install('direct-host', `return { inject: ['moduleViews', 'observation'], apply(ctx) {
    const data = ctx.observation.data();
    ctx.moduleViews.publish({ module: 'direct-host', title: 'Direct Host', text: String(ctx.observation.pid()), values: {
      Array: String(data.array instanceof Array), Date: String(data.date instanceof Date), Error: String(data.error instanceof Error),
    } });
  } }`)
  assert.equal(module.execution, 'host')
  assert.equal('pid' in module, false)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, String(process.pid))
  assert.deepEqual(f.ctx.moduleViews.list()[0]?.values, { Array: 'true', Date: 'true', Error: 'true' })
  await f.ctx.modules.stop('direct-host')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
})

test('facade preserves optional get, declared property access, framework guards, and Context return guards', async t => {
  const f = await fixture(t)
  class ContextProvider extends Service {
    constructor(ctx: Context) { super(ctx, 'contextProvider') }
    context() { return this.ctx }
    async contextAsync() { return this.ctx }
  }
  await f.ctx.plugin(ContextProvider)
  await f.install('facade-check', `return { inject: ['moduleViews'], async apply(ctx) {
    const failures = [];
    for (const read of [() => ctx.system, () => ctx.root, () => ctx.get('contextProvider').context(), () => ctx.get('contextProvider').contextAsync()]) {
      try { await read(); } catch (error) { failures.push(error.message); }
    }
    ctx.moduleViews.publish({ module: 'facade-check', title: 'Facade', text: String(ctx.get('system').metrics().totalMemory), values: { Failures: String(failures.length), Missing: String(ctx.get('missing')) } });
  } }`)
  const view = f.ctx.moduleViews.list()[0]!
  assert.ok(Number(view.text) > 0)
  assert.equal(view.values.Failures, '4')
  assert.equal(view.values.Missing, 'undefined')
})

test('missing dependencies wait and Cordis activates and disposes the plugin as providers appear and disappear', async t => {
  const f = await fixture(t)
  const waiting = await f.install('waiting-view', `return { inject: ['moduleViews', 'future'], apply(ctx) {
    ctx.moduleViews.publish({ module: 'waiting-view', title: 'Ready', text: ctx.future.value, values: {} });
  } }`)
  assert.equal(waiting.status, 'waiting')
  assert.deepEqual(waiting.waitingFor, ['future'])
  const provider = f.ctx.plugin(ctx => { ctx.provide('future', { value: 'Dependency arrived' }) })
  await provider
  await until(() => f.ctx.moduleViews.list()[0]?.text === 'Dependency arrived')
  assert.equal(f.ctx.modules.list().find(module => module.name === 'waiting-view')?.status, 'active')
  await provider.dispose()
  await until(() => f.ctx.modules.list().find(module => module.name === 'waiting-view')?.status === 'waiting')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
})

test('timer and tool registrations are Fiber effects and tool metadata never exposes executors', async t => {
  const f = await fixture(t)
  let ticks = 0
  class Counter extends Service {
    constructor(ctx: Context) { super(ctx, 'counter') }
    tick() { ticks++ }
  }
  await f.ctx.plugin(Counter)
  await f.install('effects-test', `return { inject: ['timer', 'counter', 'tools'], apply(ctx) {
    ctx.interval(() => ctx.counter.tick(), 10);
    const tool = harness.defineTool({ name: 'dynamic_echo', description: 'Echo', parameters: { text: { type: 'string', required: true } }, output: { schema: { type: 'object', properties: { text: { type: 'string', required: true } }, additionalProperties: false }, render: (_args, value) => [{ type: 'text', text: value.text }] }, async execute(args) { return { text: args.text }; } });
    harness.registerTool(ctx, tool);
    if (ctx.tools.get('dynamic_echo').execute !== undefined) throw new Error('Executor leaked');
  } }`)
  await until(() => ticks >= 2)
  assert.deepEqual(await f.ctx.appTools.execute('dynamic_echo', { text: 'through registry' }), { text: 'through registry' })
  await f.ctx.modules.stop('effects-test')
  const stopped = ticks
  await delay(40)
  assert.equal(ticks, stopped)
  await assert.rejects(f.ctx.appTools.execute('dynamic_echo', {}), /[Uu]nknown tool/)
})

test('Host handlers belong to one run, materialize JSON, and are retracted before replacement', async t => {
  const f = await fixture(t)
  const code = `harness.handle('echo', args => ({ text: args.text })); harness.handle('bad', () => new Date()); return () => {}`
  const first = await f.install('handler-test', code)
  assert.deepEqual(await f.ctx.modules.invoke('handler-test', first.runId!, 'echo', { text: 'first' }), { text: 'first' })
  await assert.rejects(f.ctx.modules.invoke('handler-test', first.runId!, 'bad'), /lossless JSON/)
  await writeFile(join(f.rootDir, '.rove/modules/handler-test/index.js'), 'throw new Error("Replacement failed")')
  await assert.rejects(f.ctx.modules.mountManifest('handler-test'), /Replacement failed/)
  await assert.rejects(f.ctx.modules.invoke('handler-test', first.runId!, 'echo'), /no longer active/)
})

test('Host-only execution needs no separate runtime approval and cleanup completion is awaited', async t => {
  const f = await fixture(t)
  const first = await f.install('host-run', 'return () => {}')
  await f.ctx.modules.stop('host-run')
  const second = await f.ctx.appTools.execute('module_run', { name: 'host-run' }) as { runId: string }
  assert.notEqual(first.runId, second.runId)
  let release!: () => void, entered!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const disposing = new Promise<void>(resolve => { entered = resolve })
  class Cleanup extends Service {
    constructor(ctx: Context) { super(ctx, 'cleanup') }
    async stop() { entered(); await wait }
  }
  await f.ctx.plugin(Cleanup)
  await f.install('await-cleanup', `return { inject: ['cleanup'], apply(ctx) { ctx.effect(() => () => ctx.cleanup.stop()) } }`)
  let stopped = false
  const stopping = f.ctx.modules.stop('await-cleanup').then(() => { stopped = true })
  try { await disposing; assert.equal(stopped, false) }
  finally { release(); await stopping }
})
