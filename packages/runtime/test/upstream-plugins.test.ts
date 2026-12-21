import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { createClientTransport } from '../dist/index.js'
import { createDesktopRuntime } from './desktop-runtime.js'
import { upstreamPackageFixture } from '../../../tests/upstream-package-fixture.js'

test('published Harness packages mount their unchanged Host, Client graph and generated Remote contracts', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-upstream-plugins-'))
  const fixture = await upstreamPackageFixture(rootDir)
  const runtime = await createDesktopRuntime({ rootDir, profile: null, composition: { pluginConfig: fixture.config, patches: [fixture.patch] } })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const transport = await createClientTransport(runtime.ctx)
  const endpoint = 'sessionReferenceResolver/candidates'
  const definition = runtime.ctx.typert.local.get(endpoint)
  assert.equal(definition?.service, 'sessionReferenceResolver')
  const request = (query: unknown) => {
    const rpcId = crypto.randomUUID()
    return transport.request(rpcId, `/api/${endpoint}`, {
      type: 'client-request', rpcId, method: endpoint,
      payload: { args: { agentId: runtime.ctx.agent.native().id, query } },
    })
  }
  assert.deepEqual((await request('')).result, { ok: true, value: [] })
  const invalid = (await request(42)).result
  assert.equal(invalid.ok, false)
  if (!invalid.ok) assert.equal(invalid.error.code, 'gateway/input-invalid')
  await runtime.ctx.loader.resolve('include:extensions').subtree!.remove('upstream-reference')
  await runtime.ctx.loader.await()
  assert.equal(runtime.ctx.typert.local.get(endpoint), undefined)
  const removed = (await request('')).result
  assert.equal(removed.ok, false)
  if (!removed.ok) assert.equal(removed.error.code, 'gateway/definition-unavailable')
})

test('an unchanged published editor uses Rove file observations, detects external edits and withdraws its tool', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-upstream-editor-'))
  const fixture = await upstreamPackageFixture(rootDir)
  const runtime = await createDesktopRuntime({ rootDir, profile: null, composition: { pluginConfig: fixture.config, patches: [fixture.patch] } })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const agent = runtime.ctx.agent.native()
  const path = join(rootDir, 'settings.txt')
  await writeFile(path, 'interval=10\n')
  const call = (arguments_: unknown) => runtime.ctx.tools.execute({
    name: 'str_replace_editor', arguments: arguments_, agent,
    callId: ToolCallId(`published-editor-${crypto.randomUUID()}`), signal: new AbortController().signal,
  })
  const edit = { command: 'str_replace', path, old_str: 'interval=10', new_str: 'interval=20' }
  const unobserved = await call(edit)
  assert.equal(unobserved.isError, true)
  assert.equal(await readFile(path, 'utf8'), 'interval=10\n')
  assert.equal((await call({ command: 'view', path })).isError, false)
  await writeFile(path, 'interval=15\n')
  const stale = await call({ ...edit, old_str: 'interval=15' })
  assert.equal(stale.isError, true)
  assert.equal(await readFile(path, 'utf8'), 'interval=15\n')
  assert.equal((await call({ command: 'view', path })).isError, false)
  assert.equal((await call({ ...edit, old_str: 'interval=15' })).isError, false)
  assert.equal(await readFile(path, 'utf8'), 'interval=20\n')
  await runtime.ctx.loader.resolve('include:extensions').subtree!.remove('upstream-editor')
  await runtime.ctx.loader.await()
  assert.equal((await call({ command: 'view', path })).isError, true)
  assert.equal(await readFile(path, 'utf8'), 'interval=20\n')
})

test('an unchanged published Skill serves packaged text and assets and leaves the catalog on unload', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-upstream-skill-'))
  const fixture = await upstreamPackageFixture(rootDir)
  const runtime = await createDesktopRuntime({ rootDir, profile: null, composition: { pluginConfig: fixture.config, patches: [fixture.patch] } })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const lookup = { cwd: rootDir, scope: runtime.ctx.agent.native() }
  assert.ok((await runtime.ctx.skills.list(lookup)).some(skill => skill.name === 'dsh-badge'))
  const skill = await runtime.ctx.skills.get('dsh-badge', lookup)
  assert.ok(skill)
  const assets = join(rootDir, 'node_modules/@deepseek-ai/dsh-skill-badge/assets')
  assert.equal(skill.content, await readFile(join(assets, 'dsh-badge.md'), 'utf8'))
  assert.equal(skill.resourceBase?.kind, 'directory')
  if (skill.resourceBase?.kind !== 'directory') throw new Error('Published Skill did not expose its asset directory')
  assert.equal(resolve(skill.resourceBase.path), resolve(assets))
  const image = await readFile(join(assets, 'dsh-badge.png'))
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  await runtime.ctx.loader.resolve('include:extensions').subtree!.remove('upstream-badge')
  await runtime.ctx.loader.await()
  assert.ok(!(await runtime.ctx.skills.list(lookup)).some(skill => skill.name === 'dsh-badge'))
  assert.equal(await runtime.ctx.skills.get('dsh-badge', lookup), undefined)
})
