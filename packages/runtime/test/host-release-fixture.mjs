import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.ts'

// A separate process keeps the GC observation independent of the test runner.
// Do not inspect presets after disposal: that read would itself prune the
// upstream registry and conceal the missing application teardown observation.
assert.equal(typeof globalThis.gc, 'function')
const mode = process.argv[2]
assert.ok(['first-host', 'normal', 'protocol', 'shutdown-failure', 'startup-failure'].includes(mode))
const open = options => createRoveRuntime({ ...options, composition: {
  installAnchor: fileURLToPath(new URL('../../../apps/desktop/package.json', import.meta.url)),
  bundles: ['@rove/runtime', '@rove/desktop'], ...options.composition,
} })
const root = await mkdtemp(join(tmpdir(), 'rove-host-release-'))
const survivorRoot = join(root, 'survivor'), retiredRoot = join(root, 'retired')
await mkdir(survivorRoot)
await mkdir(retiredRoot)
const server = createServer(async (request, response) => {
  for await (const _chunk of request) { /* Drain the real model request. */ }
  respondCompletion(response, { choices: [{ message: { content: 'The surviving Host still works.' } }] })
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const survivorOptions = { rootDir: survivorRoot, profile: {
  provider: 'fixture', model: 'host-release', endpoint: `http://127.0.0.1:${server.address().port}/v1`,
} }
let survivor = mode === 'first-host' ? undefined : await open(survivorOptions)
const survivorAgent = survivor?.ctx.agent.native()
const survivorTools = survivor?.ctx.appTools.list().map(tool => tool.name).sort()

function observe(ctx) {
  return {
    context: new WeakRef(ctx),
    persistence: new WeakRef(ctx.reflect._getImpl('sessionPersistence')),
  }
}

async function retire() {
  if (mode === 'startup-failure') {
    const plugin = join(retiredRoot, 'reject-after-preset.mjs')
    const config = join(retiredRoot, 'plugins.yml')
    await writeFile(plugin, `export const inject = ['agentPresets'];
export async function apply(ctx) {
  await ctx.agentPresets.standingKeyFor('rove');
  throw new Error('release-fixture: preset mounted before startup rejection');
}
`)
    await writeFile(config, JSON.stringify([{ name: plugin }]))
    let context
    await assert.rejects(open({ rootDir: retiredRoot, profile: null,
      composition: { pluginConfig: config }, prepare(ctx) { context = new WeakRef(ctx) },
    }), /release-fixture: preset mounted before startup rejection/)
    return { context }
  }
  const runtime = await open({ rootDir: retiredRoot, profile: null })
  const refs = observe(runtime.ctx)
  assert.ok(runtime.ctx.appTools.list().some(tool => tool.name === 'module_create'))
  if (mode === 'protocol') await runtime.ctx.fiber.dispose()
  if (mode === 'shutdown-failure') {
    runtime.ctx.modules.shutdown = async () => { throw new Error('release-fixture: shutdown failure') }
    await assert.rejects(runtime.dispose(), /release-fixture: shutdown failure/)
    await assert.rejects(runtime.dispose(), /release-fixture: shutdown failure/)
  } else {
    await Promise.all([runtime.dispose(), runtime.dispose()])
    await runtime.dispose()
  }
  return refs
}

try {
  const refs = await retire()
  // WeakRef dereferencing retains a target until the next job. Collect only
  // in later turns; never keep a dereferenced target across those turns.
  let retained
  for (let attempt = 0; attempt < 12; attempt++) {
    await setImmediate()
    globalThis.gc()
    retained = Object.fromEntries(Object.entries(refs).map(([name, ref]) => [name, ref.deref() !== undefined]))
    if (Object.values(retained).every(value => !value)) break
  }
  assert.ok(Object.values(retained).every(value => !value), `Disposed Host retained: ${JSON.stringify(retained)}`)
  if (survivor) {
    assert.equal(survivor.ctx.agent.native(), survivorAgent)
    assert.deepEqual(survivor.ctx.appTools.list().map(tool => tool.name).sort(), survivorTools)
  } else survivor = await open(survivorOptions)
  assert.equal((await survivor.ctx.terminal.run('printf', ['surviving-host'])).stdout, 'surviving-host')
  assert.equal((await survivor.ctx.agent.run('describe the current workspace')).text, 'The surviving Host still works.')
  process.stdout.write(JSON.stringify({ mode, retained, liveHostUsable: true }) + '\n')
} finally {
  await survivor?.dispose()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await rm(root, { recursive: true, force: true })
}
