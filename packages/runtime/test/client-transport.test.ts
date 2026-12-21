import { createDesktopRuntime } from './desktop-runtime.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SessionId } from '@deepseek-ai/dsh-session'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { createClientTransport } from '../dist/index.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-transport-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  const transport = await createClientTransport(runtime.ctx)
  t.after(async () => {
    try { await transport.closeAll(); await runtime.dispose() }
    finally { await rm(rootDir, { recursive: true, force: true }) }
  })
  const request = async (method: string, args: Record<string, unknown> = {}) => {
    const rpcId = crypto.randomUUID()
    const response = await transport.request(rpcId, `/api/dynamicCordisRunner/${method}`, { type: 'client-request', rpcId, method: `dynamicCordisRunner/${method}`, payload: { args } })
    assert.equal(response.type, 'server-response')
    assert.equal(response.rpcId, rpcId)
    return response.result
  }
  const result = await runtime.ctx.tools.execute({
    name: 'cordis_define', callId: ToolCallId('define-transport-plugin'), agent: runtime.ctx.agent.native(), signal: new AbortController().signal,
    arguments: { plugin: { kind: 'new', idPrefix: 'wire' }, name: 'Transport fixture', purpose: 'Exercise the generated Remote',
      code: { host: 'harness.handle("echo", args => args); return () => {}', client: 'return () => {}' } },
  })
  assert.equal(result.isError, false)
  if (result.isError) throw new Error(result.error.message)
  const { pluginId, packageId } = result.value as { pluginId: string; packageId: string }
  const pkg = { pluginId, packageId }
  return { ...runtime, transport, request, pkg }
}

test('Electron unary envelopes use generated schemas, Agent lookup, ownership, and Host JSON handlers', async t => {
  const f = await fixture(t)
  const args = { agentId: f.ctx.session.sessionId, ...f.pkg, mode: 'run', requestId: null, approveFutureVersions: false }
  const invalid = await f.request('runHostHalf', { ...args, packageId: 123 })
  assert.equal(invalid.ok, false)
  if (!invalid.ok) assert.equal(invalid.error.code, 'gateway/input-invalid')
  assert.equal(f.ctx.dynamicModules.list()[0]!.activeRun, undefined)
  const missing = await f.request('runHostHalf', { ...args, agentId: 'missing-agent' })
  assert.equal(missing.ok, false)
  const other = await f.ctx.agents.create({ sessionId: SessionId('other-transport-agent'), meta: { cwd: f.ctx.workspace.describe().rootDir } })
  try {
    const refused = await f.request('runHostHalf', { ...args, agentId: other.agent.id })
    assert.equal(refused.ok, true)
    if (refused.ok) assert.equal((refused.value as { ok: boolean }).ok, false)
  }
  finally { await other.dispose() }
  const run = await f.request('runHostHalf', args)
  assert.equal(run.ok, true, JSON.stringify(run))
  const active = f.ctx.dynamicModules.list()[0]!.activeRun!
  const body = { count: 3, enabled: false, items: ['value', null] }
  assert.deepEqual(await f.request('invoke', { pluginId: f.pkg.pluginId, pluginRunId: active.pluginRunId, method: 'echo', args: body }), { ok: true, value: { ok: true, value: body } })
  const source = await f.request('getClientCode', { agentId: f.ctx.session.sessionId, pluginId: f.pkg.pluginId, pluginRunId: active.pluginRunId })
  assert.equal(source.ok, true)
  if (source.ok) assert.equal((source.value as { code: string }).code, 'return () => {}')
  await f.ctx.dynamicModules.stop(f.pkg.pluginId)
  const stale = await f.request('invoke', { pluginId: f.pkg.pluginId, pluginRunId: active.pluginRunId, method: 'echo', args: null })
  assert.equal(stale.ok, true)
  if (stale.ok) assert.equal((stale.value as { ok: boolean }).ok, false)
})

test('forwarded event streams deliver retracts, cancel pending reads, and can reopen after page cleanup', { timeout: 5000 }, async t => {
  const f = await fixture(t)
  const run = await f.request('runHostHalf', { agentId: f.ctx.session.sessionId, ...f.pkg, mode: 'run', requestId: null, approveFutureVersions: false })
  assert.equal(run.ok, true, JSON.stringify(run))
  const open = async (id: string) => {
    assert.deepEqual(await f.transport.open(id, '$events', { args: {} }), { ok: true, value: null })
    const ready = await f.transport.next(id)
    assert.equal(ready.ok, true)
    if (ready.ok) assert.equal((ready.value.value as { type: string }).type, 'ready')
  }
  await open('first-page')
  const delivery = f.transport.next('first-page')
  await f.ctx.dynamicModules.remove(f.pkg.pluginId)
  const frame = await delivery
  assert.equal(frame.ok, true)
  if (frame.ok) assert.match(JSON.stringify(frame.value.value), /cordis\/dynamic-retract/)
  const waiting = f.transport.next('first-page')
  await f.transport.closeAll()
  assert.deepEqual(await waiting, { ok: true, value: { value: undefined, done: true } })
  await assert.rejects(f.transport.next('first-page'), /closed/)
  await open('second-page')
  const next = f.transport.next('second-page')
  await f.transport.close('second-page')
  assert.deepEqual(await next, { ok: true, value: { value: undefined, done: true } })
})

test('stream opening can be cancelled before its first read and Gateway rejects invalid event payloads', { timeout: 5000 }, async t => {
  const f = await fixture(t)
  const opening = f.transport.open('cancel-opening', '$events', { args: {} })
  await f.transport.close('cancel-opening')
  assert.equal((await opening).ok, false)
  await assert.rejects(f.transport.next('cancel-opening'), /closed/)
  await f.transport.open('invalid-stream', '$events', { args: { unexpected: true } })
  const failed = await f.transport.next('invalid-stream')
  assert.equal(failed.ok, false)
  if (!failed.ok) assert.equal(failed.error.code, 'gateway/arguments-invalid')
  await assert.rejects(f.transport.next('invalid-stream'), /closed/)
})
