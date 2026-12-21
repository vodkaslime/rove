import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'
import { httpMcpFixture } from '../../../tests/mcp-fixture.js'

interface ModelRequest { messages: Array<{ role: string; content: unknown }>; tools: Array<{ function: { name: string } }> }
interface ProcessEvent { event: string; pid: number; name?: string; cwd?: string; ambientSecret?: string | null; explicit?: string | null }
async function until(predicate: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 8000
  while (!await predicate()) {
    if (Date.now() > deadline) throw new Error('MCP integration did not settle')
    await delay(20)
  }
}

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-mcp-'))
  const log = join(rootDir, 'mcp.jsonl')
  await writeFile(log, '')
  let next: { name: string; arguments: string } | undefined
  const requests: ModelRequest[] = []
  const model = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    const call = next; next = undefined
    respondCompletion(response, { choices: [{ message: call
      ? { tool_calls: [{ id: `mcp-call-${requests.length}`, type: 'function', function: call }] }
      : { content: 'External tool task finished.' } }] })
  })
  await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
  const profile = { provider: 'fixture', model: 'mcp', imageInput: true, endpoint: `http://127.0.0.1:${(model.address() as { port: number }).port}` }
  let runtime = await createDesktopRuntime({ rootDir, profile })
  const events = async (): Promise<ProcessEvent[]> => (await readFile(log, 'utf8')).trim().split('\n').filter(Boolean).map(row => JSON.parse(row))
  const dispose = async () => {
    await runtime.dispose()
    for (const row of (await events()).filter(row => row.event === 'started')) {
      await until(() => { try { process.kill(row.pid, 0); return false } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error } })
    }
  }
  t.after(async () => { try { await dispose() } finally { model.closeAllConnections(); await new Promise<void>(done => model.close(() => done())); await rm(rootDir, { recursive: true, force: true }) } })
  return { rootDir, requests, events, dispose, get ctx() { return runtime.ctx },
    plan(name: string, args: object = {}) { next = { name, arguments: JSON.stringify(args) } },
    stdio(label = 'stdio', overrides: object = {}) { return { transport: 'stdio', serverName: 'external', command: process.execPath,
      args: [fileURLToPath(new URL('../../../tests/fixtures/mcp-server.mjs', import.meta.url))], cwd: rootDir,
      env: { ROVE_MCP_LOG: log, ROVE_MCP_LABEL: label, FIXTURE_TOKEN: 'explicit-fixture-value' },
      failOnStartupError: true, reconnect: { enabled: true, initialDelayMs: 20, maxDelayMs: 100, maxAttempts: 3 }, ...overrides } },
    async preset(id: string, config: object) {
      await runtime.ctx.agentPresets.copy('shell', id)
      const preset = await runtime.ctx.agentPresets.resolve(id)
      await writeFile(preset.path, (await readFile(preset.path, 'utf8')) + `\n- ${JSON.stringify({ id: 'mcp-external', name: '@deepseek-ai/dsh-mcp-client', config })}\n`)
      return preset.path
    },
    async select(id: string) { await runtime.ctx.agent.select(); await runtime.ctx.agentPresets.select(runtime.ctx.agent.native(), id); return runtime.ctx.agent.native().id },
    async restart(id: string, desktop = true) { await dispose(); runtime = await (desktop ? createDesktopRuntime : createRoveRuntime)({ rootDir, profile, resumeSessionId: id }) },
  }
}

test('preset MCP servers expose real model tools, preserve results on resume and own their child processes', async t => {
  const f = await fixture(t)
  await f.preset('connected', f.stdio())
  const oldSecret = process.env.ROVE_MCP_TEST_SECRET
  process.env.ROVE_MCP_TEST_SECRET = 'ambient-fixture-value'
  let id: string
  try { id = await f.select('connected') } finally {
    if (oldSecret === undefined) delete process.env.ROVE_MCP_TEST_SECRET; else process.env.ROVE_MCP_TEST_SECRET = oldSecret
  }
  const first = f.ctx.agent.native()
  const start = (await f.events()).find(row => row.event === 'started')!
  assert.equal(start.cwd, f.rootDir)
  assert.equal(start.ambientSecret, null)
  assert.equal(start.explicit, 'explicit-fixture-value')
  f.plan('mcp__external__echo', { text: 'MCP_CANONICAL_RESULT' })
  await f.ctx.agent.run('Use the external echo tool.')
  assert.ok(f.requests[0]!.tools.some(tool => tool.function.name === 'mcp__external__echo'))
  assert.match(JSON.stringify(f.requests.at(-1)!.messages.filter(row => row.role === 'tool')), /MCP_CANONICAL_RESULT/)
  assert.match(JSON.stringify(first.session.snapshotEvents()), /MCP_CANONICAL_RESULT/)
  const dotted = f.ctx.appTools.list().find(tool => tool.name.startsWith('mcp__external__admin_reset_'))!
  assert.ok(dotted)
  assert.match(JSON.stringify(await f.ctx.appTools.execute(dotted.name, {})), /Raw dotted tool name reached/)
  await f.select('shell')
  assert.equal(f.ctx.appTools.list().some(tool => tool.name.startsWith('mcp__')), false)
  await assert.rejects(f.ctx.appTools.execute('mcp__external__echo', { text: 'invisible' }), /unknown tool/i)
  assert.ok(f.ctx.tools.schemas(first).some(tool => tool.name === 'mcp__external__echo'))
  await f.preset('second', f.stdio('second'))
  await f.select('second')
  assert.deepEqual(await f.ctx.appTools.execute('mcp__external__echo', { text: 'scoped' }), {
    content: [{ type: 'text', text: JSON.stringify({ text: 'scoped', label: 'second' }) }], structuredContent: { text: 'scoped', label: 'second' },
  })
  await f.restart(id, false)
  f.plan('mcp__external__echo', { text: 'AFTER_RESTART' })
  await f.ctx.agent.run('Continue the external tool task.')
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /MCP_CANONICAL_RESULT/)
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /AFTER_RESTART/)
})

test('MCP tool failures, cancellation, notifications and server restart use the original bridge', async t => {
  const f = await fixture(t)
  await f.preset('connected', f.stdio())
  await f.select('connected')
  f.plan('mcp__external__fail')
  await f.ctx.agent.run('Call the failing external tool.')
  assert.match(JSON.stringify(f.requests.at(-1)!.messages.filter(row => row.role === 'tool')), /Fixture upstream failure/)
  await f.ctx.appTools.execute('mcp__external__catalog', {})
  await until(() => f.ctx.appTools.list().some(tool => tool.name === 'mcp__external__extra'))
  assert.match(JSON.stringify(await f.ctx.appTools.execute('mcp__external__extra', {})), /Discovered after notification/)
  f.plan('mcp__external__wait')
  const run = f.ctx.agent.run('Wait at the external service.').catch(error => error)
  await until(async () => (await f.events()).some(row => row.event === 'call' && row.name === 'wait'))
  await f.ctx.agent.cancel()
  await run
  await until(async () => (await f.events()).some(row => row.event === 'cancelled'))
  assert.equal(f.ctx.agent.status().phase, 'cancelled')
  await f.ctx.appTools.execute('mcp__external__crash', {})
  await until(async () => (await f.events()).filter(row => row.event === 'started').length === 2)
  await until(() => !f.ctx.appTools.list().some(tool => tool.name === 'mcp__external__extra'))
  assert.match(JSON.stringify(await f.ctx.appTools.execute('mcp__external__echo', { text: 'reconnected' })), /reconnected/)
  assert.equal(f.ctx.appTools.list().filter(tool => tool.name === 'mcp__external__echo').length, 1)
})

test('MCP timeout reaches the server and failed activation retains the previous preset', async t => {
  const f = await fixture(t)
  await f.preset('timeout', f.stdio('timeout', { toolCallTimeoutMs: 150 }))
  await f.select('timeout')
  await assert.rejects(f.ctx.appTools.execute('mcp__external__wait', {}), /timeout|timed out/i)
  await until(async () => (await f.events()).some(row => row.event === 'cancelled'))
  await f.preset('broken', f.stdio('broken', { command: join(f.rootDir, 'missing-mcp-server'), reconnect: { enabled: false } }))
  await f.select('shell')
  await assert.rejects(f.ctx.agentPresets.select(f.ctx.agent.native(), 'broken'), /initial connection or tool synchronization failed/)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'shell')
  assert.equal(f.ctx.appTools.list().some(tool => tool.name.startsWith('mcp__')), false)
})

test('Streamable HTTP MCP forwards explicit authentication and actual model calls', async t => {
  const http = await httpMcpFixture()
  t.after(() => http.close())
  const f = await fixture(t)
  await f.preset('http', { transport: 'streamable-http', serverName: 'remote', url: http.url, headers: { Authorization: 'Bearer fixture-only' }, failOnStartupError: true })
  await f.select('http')
  f.plan('mcp__remote__echo', { text: 'HTTP_MCP_RESULT' })
  await f.ctx.agent.run('Use the HTTP service.')
  assert.match(JSON.stringify(f.requests.at(-1)!.messages.filter(row => row.role === 'tool')), /HTTP_MCP_RESULT/)
  assert.ok(http.events.some(row => row.event === 'call' && row.name === 'echo'))
  assert.ok(http.authorization.length >= 3)
  assert.ok(http.authorization.every(value => value === 'Bearer fixture-only'))
  assert.doesNotMatch(JSON.stringify(f.requests), /Bearer fixture-only/)
  const abort = new AbortController()
  const pending = f.ctx.appTools.execute('mcp__remote__wait', {}, { signal: abort.signal })
  const cancelled = assert.rejects(pending, /abort/i)
  await until(() => http.events.some(row => row.event === 'call' && row.name === 'wait'))
  abort.abort()
  await cancelled
  await until(() => http.events.some(row => row.event === 'cancelled'))
})

test('MCP images use original durable attachment admission and survive model-context recovery', async t => {
  const f = await fixture(t)
  await f.preset('images', f.stdio())
  const id = await f.select('images')
  f.plan('mcp__external__image')
  await f.ctx.agent.run('Inspect the external image.')
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /data:image\/png;base64/)
  await f.restart(id)
  await f.ctx.agent.run('Recall the external image.')
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /data:image\/png;base64/)
})

test('messages arriving during MCP preset activation wait for the original Agent maintenance lane', async t => {
  const f = await fixture(t)
  const gate = join(f.rootDir, 'release-discovery')
  const config = f.stdio()
  await f.preset('slow', { ...config, env: { ...config.env, ROVE_MCP_READY_GATE: gate } })
  await f.select('shell')
  const selected = f.ctx.agentPresets.select(f.ctx.agent.native(), 'slow')
  try {
    await until(async () => (await f.events()).some(row => row.event === 'discovering'))
    f.plan('mcp__external__echo', { text: 'FIRST_TURN_USES_SELECTED_TOOLS' })
    await f.ctx.agent.submit('Use the external tool after activation.', 'queue', 'during-mcp-activation')
    assert.equal(f.requests.length, 0, 'admitted input waits instead of running against the old scope')
  } finally { await writeFile(gate, 'ready') }
  await selected
  await f.ctx.agent.native().whenIdle()
  assert.ok(f.requests[0]!.tools.some(tool => tool.function.name === 'mcp__external__echo'))
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /FIRST_TURN_USES_SELECTED_TOOLS/)
  const events = f.ctx.agent.native().session.snapshotEvents()
  const selectedAt = events.findIndex(event => event.type === 'agent-preset/selected' && event.data.agentPreset === 'slow')
  const startedAt = events.findIndex(event => event.type === 'turn/start')
  assert.ok(selectedAt >= 0 && selectedAt < startedAt)
})
