import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createRoveRuntime, type RoveRuntime } from '../dist/index.js'

interface Probe { generation: number; value: number; disposed: boolean }
declare module '@deepseek-ai/cordis' {
  interface Context { developmentProbe: Probe }
  interface Events { 'development/bump'(): void }
}

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-host-hmr #100%-'))
  const source = join(root, 'probe.mjs')
  const pluginConfig = join(root, 'plugins.cordis.yml')
  await writeFile(pluginConfig, '- id: probe\n  name: ./probe.mjs\n')
  let runtime: RoveRuntime | undefined
  t.after(async () => { try { await runtime?.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  return {
    async save(generation: number, fail = false) {
      await writeFile(`${source}.next`, `export function apply(ctx) {
        const probe = { generation: ${generation}, value: 0, disposed: false };
        ctx.provide('developmentProbe', probe);
        ctx.on('development/bump', () => { probe.value += ${generation}; });
        ctx.effect(() => () => { probe.disposed = true; });
        ${fail ? 'throw new Error("Host reload activation failed");' : ''}
      }\n`)
      await rename(`${source}.next`, source)
    },
    async start(pluginDevelopment: boolean, managed = false) {
      runtime = await createRoveRuntime({ rootDir: root, profile: null, composition: { pluginConfig, pluginDevelopment, managed } })
      return runtime
    },
  }
}

async function until(predicate: () => boolean) {
  const deadline = Date.now() + 8000
  while (!predicate()) {
    assert.ok(Date.now() < deadline, 'Original Host HMR must settle the edited plugin')
    await delay(20)
  }
}

test('original Host HMR replaces plugin state, cleans effects and recovers after activation failure without replacing the app', { timeout: 25000 }, async t => {
  const f = await fixture(t)
  await f.save(1)
  const runtime = await f.start(true)
  const { ctx } = runtime
  const agent = ctx.agent.native()
  const terminal = ctx.terminal
  const terminalOwner = ctx.loader.resolve('include:terminal').fiber
  const first = ctx.developmentProbe
  ctx.emit('development/bump')
  assert.equal(first.value, 1)
  await f.save(2)
  await until(() => ctx.get('developmentProbe')?.generation === 2)
  const second = ctx.developmentProbe
  assert.equal(first.disposed, true)
  assert.equal(second.value, 0)
  ctx.emit('development/bump')
  assert.equal(second.value, 2)
  assert.equal(first.value, 1, 'the previous listener is removed')

  const entry = ctx.loader.resolve('include:extensions:probe')
  const previousFiber = entry.fiber
  await f.save(3, true)
  await until(() => entry.fiber !== previousFiber)
  await assert.rejects(entry.fiber!.await(), /Host reload activation failed/)
  assert.equal(ctx.get('developmentProbe'), undefined)
  assert.equal(second.disposed, true)
  ctx.emit('development/bump')
  assert.equal(second.value, 2)

  await f.save(4)
  await until(() => ctx.get('developmentProbe')?.generation === 4)
  const repaired = ctx.developmentProbe
  ctx.emit('development/bump')
  assert.equal(repaired.value, 4)
  assert.equal(ctx.agent.native(), agent)
  assert.ok(ctx.loader.resolve('include:terminal').fiber === terminalOwner, 'terminal ownership must not restart')
  assert.equal((await terminal.run('printf', ['still running'])).stdout, 'still running')
  await runtime.dispose()
  assert.equal(repaired.disposed, true)
})

test('ordinary plugin launches omit Host HMR and managed runtimes reject development', async t => {
  const f = await fixture(t)
  await f.save(1)
  const runtime = await f.start(false)
  assert.equal(runtime.ctx.get('hmr'), undefined)
  await runtime.dispose()
  await assert.rejects(f.start(true, true), /requires a source runtime/)
})
