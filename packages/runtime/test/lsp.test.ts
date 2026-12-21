import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { LspQueryResult } from '@deepseek-ai/dsh-lsp'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'
import { controlledServer, lspQueries, typescriptServer, typescriptSource } from '../../../tests/lsp-fixture.js'

interface Request { messages: Array<{ role: string; content: unknown }>; tools: Array<{ function: { name: string } }> }
interface ProcessEvent { event: string; pid: number; text?: string; uri?: string; error?: string; params?: { position?: { line: number; character: number }; context?: { includeDeclaration: boolean } } }
async function until(predicate: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 10000
  while (!await predicate()) { if (Date.now() > deadline) throw new Error('Language server did not settle'); await delay(20) }
}

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-lsp-'))
  const patch = join(rootDir, 'lsp.patch.yml')
  const controlled = controlledServer(rootDir)
  await writeFile(controlled.env.ROVE_LSP_LOG, '')
  await writeFile(patch, JSON.stringify([{ insert: [{ id: 'language-servers', name: '@deepseek-ai/dsh-lsp-stdio', config: {
    servers: { typescript: typescriptServer(), controlled },
  } }] }]))
  await writeFile(join(rootDir, 'shapes.ts'), typescriptSource)
  await writeFile(join(rootDir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, module: 'nodenext' } }))
  await writeFile(join(rootDir, 'fixture.rove-lsp'), 'const first = 1\nfirst\n')
  let planned: object | undefined
  const requests: Request[] = []
  const model = createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk
    requests.push(JSON.parse(text))
    const args = planned; planned = undefined
    respondCompletion(response, { choices: [{ message: args
      ? { tool_calls: [{ id: `lsp-${requests.length}`, type: 'function', function: { name: 'lsp', arguments: JSON.stringify(args) } }] }
      : { content: 'Code navigation finished.' } }] })
  })
  await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
  const profile = { provider: 'fixture', model: 'lsp', endpoint: `http://127.0.0.1:${(model.address() as { port: number }).port}` }
  let runtime = await createDesktopRuntime({ rootDir, profile, composition: { patches: [patch] } })
  const events = async (): Promise<ProcessEvent[]> => (await readFile(controlled.env.ROVE_LSP_LOG, 'utf8')).trim().split('\n').filter(Boolean).map(row => JSON.parse(row))
  const dispose = async () => {
    await runtime.dispose()
    for (const row of (await events()).filter(row => row.event === 'started')) {
      await until(() => { try { process.kill(row.pid, 0); return false } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error } })
    }
  }
  t.after(async () => { try { await dispose() } finally { model.closeAllConnections(); await new Promise<void>(done => model.close(() => done())); await rm(rootDir, { recursive: true, force: true }) } })
  return { rootDir, patch, requests, events, dispose, get ctx() { return runtime.ctx },
    async preset(id = 'code', timeoutMs = 60000) {
      await runtime.ctx.agentPresets.copy('rove', id)
      const preset = await runtime.ctx.agentPresets.resolve(id)
      await writeFile(preset.path, (await readFile(preset.path, 'utf8')) + `\n- ${JSON.stringify({ id: 'lsp-tools', name: '@deepseek-ai/dsh-tool-lsp', config: { timeoutMs } })}\n`)
      return preset.path
    },
    async select(id: string) { await runtime.ctx.agent.select(); await runtime.ctx.agentPresets.select(runtime.ctx.agent.native(), id); return runtime.ctx.agent.native().id },
    async run(args: object) { planned = args; return runtime.ctx.agent.run('Navigate the source precisely.') },
    async query(args: object) {
      return runtime.ctx.tools.execute({ agent: runtime.ctx.agent.native(), name: 'lsp', arguments: args,
        callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
    },
    async source(text: string) { await writeFile(join(rootDir, 'fixture.rove-lsp'), text) },
    async restart(id: string, desktop = true) { await dispose(); runtime = await (desktop ? createDesktopRuntime : createRoveRuntime)({ rootDir, profile, resumeSessionId: id, composition: { patches: [patch] } }) },
  }
}

const controlledQuery = { operation: 'hover', file_path: 'fixture.rove-lsp', line: 1, character: 7 }

test('real TypeScript navigation uses the composed tool, scoped prompt, model requests and canonical restart', async t => {
  const f = await fixture(t)
  assert.equal(f.ctx.appTools.list().some(tool => tool.name === 'lsp'), false)
  assert.deepEqual(await f.events(), [], 'configuration does not start a server')
  await f.preset()
  const id = await f.select('code')
  const inspect = await f.ctx.appTools.execute('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'services', input: { service: 'lsp' } })
  assert.match(JSON.stringify(inspect), /query/)
  await f.run(lspQueries[0]!)
  assert.ok(f.requests[0]!.tools.some(tool => tool.function.name === 'lsp'))
  assert.match(JSON.stringify(f.requests[0]!.messages), /Positions are one-based line and character/)
  assert.match(JSON.stringify(f.requests.at(-1)!.messages.filter(row => row.role === 'tool')), /shapes.ts:10:/)
  const results: LspQueryResult[] = []
  for (const args of lspQueries) results.push(await f.ctx.appTools.execute('lsp', args) as LspQueryResult)
  assert.equal(results[0]!.kind, 'locations')
  assert.ok(results[0]!.kind === 'locations' && results[0]!.locations.some(row => row.range.start.line === 9))
  assert.ok(results[1]!.kind === 'locations' && results[1]!.locations.length >= 2)
  assert.ok(results[2]!.kind === 'locations' && results[2]!.locations.some(row => row.range.start.line === 4))
  assert.ok(results[3]!.kind === 'hover' && results[3]!.hover?.contents.includes('Circle'))
  await f.select('shell')
  await assert.rejects(f.ctx.appTools.execute('lsp', lspQueries[0]!), /unknown tool/i)
  await f.ctx.agent.run('Continue with Shell.')
  assert.doesNotMatch(JSON.stringify(f.requests.at(-1)!.messages), /Positions are one-based line and character/)
  await f.restart(id, false)
  await f.run(lspQueries[3]!)
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /shapes.ts:10:/)
  assert.match(JSON.stringify(f.requests.at(-1)!.messages.filter(row => row.role === 'tool')), /Circle/)
})

test('LSP transient documents contain current source, use UTF-16 positions, and refuse server edits', async t => {
  const f = await fixture(t)
  await f.preset(); await f.select('code')
  const result = await f.query(controlledQuery)
  assert.equal(result.isError, false)
  assert.match(JSON.stringify(result.content), /const first = 1/)
  await f.source('const revised = 2\nrevised\n')
  await f.query({ ...controlledQuery, operation: 'findReferences' })
  const events = await f.events()
  assert.equal(events.filter(row => row.event === 'started').length, 1)
  assert.equal(events.filter(row => row.event === 'open').length, 2)
  await until(async () => (await f.events()).filter(row => row.event === 'close').length === 2)
  assert.match(events.filter(row => row.event === 'open').at(-1)!.text!, /revised/)
  assert.deepEqual(events.find(row => row.event === 'query')!.params!.position, { line: 0, character: 6 })
  assert.equal(events.filter(row => row.event === 'query').at(-1)!.params!.context!.includeDeclaration, true)
  await f.source('LSP_APPLY_EDIT')
  const readOnly = await f.query(controlledQuery)
  assert.equal(readOnly.isError, false)
  assert.match((await f.events()).find(row => row.event === 'edit-rejected')!.error!, /workspace\/applyEdit is not permitted/)
  assert.equal(await readFile(join(f.rootDir, 'fixture.rove-lsp'), 'utf8'), 'LSP_APPLY_EDIT')
})

test('LSP cancellation, timeout and transport retry retain the original process ownership', async t => {
  const f = await fixture(t)
  await f.preset(); await f.select('code')
  await f.source('LSP_WAIT')
  const running = f.run(controlledQuery).catch(error => error)
  await until(async () => (await f.events()).some(row => row.event === 'query'))
  await f.ctx.agent.cancel(); await running
  await until(async () => (await f.events()).some(row => row.event === 'cancelled'))
  assert.equal(f.ctx.agent.status().phase, 'cancelled')
  await f.preset('short', 500); await f.select('short')
  await f.source('LSP_IGNORE_CANCEL')
  const timeout = await f.query(controlledQuery)
  assert.ok(timeout.isError)
  assert.equal(timeout.error.info.code, 'TOOL_TIMEOUT')
  // Retry has its normal budget; the short session above tests the deadline.
  await f.select('code')
  await f.source('LSP_CRASH_ONCE')
  const retried = await f.query(controlledQuery)
  assert.equal(retried.isError, false, JSON.stringify(retried))
  assert.match(JSON.stringify(retried.content), /LSP_CRASH_ONCE/)
  assert.ok((await f.events()).filter(row => row.event === 'started').length >= 3)
})

test('LSP invalid sources fail before spawn and server failures retain structured tool errors', async t => {
  const f = await fixture(t)
  await f.preset(); await f.select('code')
  const outside = await mkdtemp(join(tmpdir(), 'rove-lsp-outside-'))
  t.after(() => rm(outside, { recursive: true, force: true }))
  await writeFile(join(outside, 'secret.rove-lsp'), 'outside')
  await symlink(join(outside, 'secret.rove-lsp'), join(f.rootDir, 'link.rove-lsp'))
  for (const file_path of ['missing.rove-lsp', 'link.rove-lsp', join(outside, 'secret.rove-lsp')]) {
    const result = await f.query({ ...controlledQuery, file_path })
    assert.ok(result.isError)
  }
  assert.deepEqual(await f.events(), [])
  const unavailable = await f.query({ ...controlledQuery, file_path: 'file.unconfigured' })
  assert.ok(unavailable.isError)
  assert.equal(unavailable.error.info.code, 'LSP_UNAVAILABLE')
  await f.source('LSP_MALFORMED')
  const malformed = await f.query(controlledQuery)
  assert.ok(malformed.isError)
  assert.equal(malformed.error.info.code, 'LSP_MALFORMED_RESPONSE')
  await f.source('LSP_FAIL')
  await f.run(controlledQuery)
  assert.match(JSON.stringify(f.requests.at(-1)!.messages.filter(row => row.role === 'tool')), /Fixture language server refused/)
  await f.source('LSP_EMPTY')
  const empty = await f.query({ ...controlledQuery, operation: 'goToDefinition' })
  assert.equal(empty.isError, false)
  assert.match(JSON.stringify(empty.content), /No results/)
})

test('invalid language-server configuration reports the original Loader error', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-lsp-invalid-'))
  t.after(() => rm(rootDir, { recursive: true, force: true }))
  const patch = join(rootDir, 'bad.patch.yml')
  await writeFile(patch, JSON.stringify([{ insert: [{ id: 'language-servers', name: '@deepseek-ai/dsh-lsp-stdio', config: {
    servers: { broken: { command: join(rootDir, 'missing-language-server'), extensionToLanguage: { '.ts': 'typescript' } } },
  } }] }]))
  await assert.rejects(createRoveRuntime({ rootDir, profile: null, composition: { patches: [patch] } }), /missing-language-server|not found/)
})
