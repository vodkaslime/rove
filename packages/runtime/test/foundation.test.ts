import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { JobId } from '@deepseek-ai/dsh-jobs'
import { SessionId } from '@deepseek-ai/dsh-session'
import { HttpFetchProvider } from '@deepseek-ai/dsh-web-fetch-http'
import { defineTool, type ToolResult } from '@deepseek-ai/dsh-tools'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-foundation-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const owner = runtime.ctx.agent.native()
  const run = (name: string, args: unknown = {}, signal = new AbortController().signal) => runtime.ctx.tools.execute({
    name, arguments: args, callId: ToolCallId(randomUUID()), agent: owner, signal,
  })
  return { ...runtime, rootDir, owner, run }
}
function text(result: ToolResult) { return result.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n') }
function success(result: ToolResult) { assert.equal(result.isError, false, text(result)); if (result.isError) throw new Error(result.error.message); return result.value }
async function until(predicate: () => boolean | Promise<boolean>) {
  const end = Date.now() + 6000
  while (!await predicate()) { if (Date.now() > end) throw new Error('Condition did not settle'); await delay(20) }
}
async function server(t: test.TestContext, handler: (req: IncomingMessage, res: ServerResponse) => void) {
  const server = createServer(handler)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); return new Promise<void>(resolve => server.close(() => resolve())) })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  return `http://127.0.0.1:${address.port}`
}

// These exercise Rove composition, using unchanged Harness tools through their public runtime.
test('native file tools enforce read-before-edit and reject stale mutations while retaining result views', async t => {
  const f = await fixture(t)
  const names = f.ctx.tools.schemas(f.owner).map(tool => tool.name)
  for (const name of ['read', 'write', 'edit', 'glob', 'grep', 'bash', 'job_list', 'job_output', 'job_kill', 'web_fetch']) assert.ok(names.includes(name), name)
  assert.ok(names.includes('web_search') && !names.includes('read_image'))
  await writeFile(join(f.rootDir, 'hello.ts'), 'const value = 1\n')
  assert.equal((await f.run('edit', { file_path: 'hello.ts', old_string: '1', new_string: '2' })).isError, true)
  assert.equal((await f.run('write', { file_path: 'hello.ts', content: 'overwrite' })).isError, true)
  success(await f.run('read', { file_path: 'hello.ts' }))
  success(await f.run('edit', { file_path: 'hello.ts', old_string: '1', new_string: '2' }))
  assert.equal(await readFile(join(f.rootDir, 'hello.ts'), 'utf8'), 'const value = 2\n')
  await writeFile(join(f.rootDir, 'hello.ts'), 'const value = 3\n')
  assert.equal((await f.run('edit', { file_path: 'hello.ts', old_string: '3', new_string: '4' })).isError, true)
  assert.equal(await readFile(join(f.rootDir, 'hello.ts'), 'utf8'), 'const value = 3\n')
  success(await f.run('read', { file_path: 'hello.ts' }))
  success(await f.run('write', { file_path: 'hello.ts', content: 'const value = 4\n' }))
  success(await f.run('write', { file_path: 'new.txt', content: 'New file' }))
  success(await f.run('edit', { file_path: 'new.txt', old_string: 'New', new_string: 'Saved' }))
  await f.ctx.session.flush()
  const actions = f.ctx.session.events.filter(event => event.type === 'agent/action')
  assert.ok(actions.some(event => event.data.tool === 'read' && (event.data.resultView as { card: string })?.card === 'read'))
  assert.ok(actions.some(event => event.data.tool === 'edit' && (event.data.resultView as { card: string })?.card === 'diff'))
  assert.ok(actions.some(event => event.data.phase === 'failed'))
})

test('packaged ripgrep searches the workspace and retained spills recover over-cap matches', async t => {
  const f = await fixture(t)
  await mkdir(join(f.rootDir, 'src'))
  await writeFile(join(f.rootDir, 'src/many.txt'), Array.from({ length: 280 }, (_, i) => `needle line ${i}`).join('\n'))
  const glob = await f.run('glob', { pattern: '**/*.txt' })
  success(glob)
  assert.match(text(glob), /src\/many.txt/)
  const grep = await f.run('grep', { pattern: 'needle', include: '*.txt', path: 'src' })
  success(grep)
  const view = f.ctx.tools.get('grep', f.owner)!.presentResult!({ pattern: 'needle' }, grep)
  assert.ok(view?.card === 'search')
  assert.equal(view.total, 280)
  assert.equal(view.truncated, true)
  const locator = text(grep).match(/Full grep result stored at: (.+?\.txt)\./)?.[1]
  assert.ok(locator, text(grep))
  assert.match(await readFile(locator, 'utf8'), /needle line 279/)
  success(await f.run('read', { file_path: locator }))
})

test('bash preserves exit outcomes, cancellation and process-tree cleanup', async t => {
  const f = await fixture(t)
  const failed = await f.run('bash', { command: 'printf failed-command; exit 7', description: 'Check a failed command' })
  success(failed)
  assert.match(text(failed), /failed-command/)
  assert.match(text(failed), /exit code: 7/)
  const controller = new AbortController()
  const pidPath = join(f.rootDir, 'child.pid')
  const command = f.run('bash', { command: 'sleep 60 & echo $! > child.pid; wait', description: 'Wait for a child process' }, controller.signal)
  await until(async () => { try { return (await readFile(pidPath, 'utf8')).trim().length > 0 } catch { return false } })
  const pid = Number(await readFile(pidPath, 'utf8'))
  controller.abort(new Error('Fixture cancellation'))
  const stopped = await command
  assert.equal(stopped.isError, true)
  await until(() => { try { process.kill(pid, 0); return false } catch { return true } })
  await f.ctx.session.flush()
  const action = f.ctx.session.events.find(event => event.type === 'agent/action' && event.data.tool === 'bash')!
  assert.equal((action.data.resultView as { exitCode: number }).exitCode, 7)
})

test('background jobs survive call cancellation, retain their output cursor, enforce ownership, and stop through app controls', async t => {
  const f = await fixture(t)
  const controller = new AbortController()
  const started = success(await f.run('bash', { command: 'printf background-output; sleep 60', description: 'Keep a job running', run_in_background: true }, controller.signal)) as { jobId: string }
  controller.abort()
  const changes: string[] = []
  f.ctx.jobs.onJobsChanged(owner => { if (owner === f.owner) { const job = f.ctx.jobs.list(owner).find(job => job.id === started.jobId); if (job) changes.push(job.status) } })
  assert.equal(f.ctx.agent.listJobs()[0]?.status, 'running')
  assert.equal(f.ctx.agent.listJobs()[0]?.status, 'running')
  success(await f.run('job_list'))
  await until(async () => text(await f.run('job_output', { job_id: started.jobId })).includes('background-output'))
  assert.doesNotMatch(text(await f.run('job_output', { job_id: started.jobId })), /background-output/)
  const other = await f.ctx.agents.create({ sessionId: SessionId('other-job-owner') })
  try { assert.throws(() => f.ctx.jobs.get(JobId(started.jobId), other.agent), /access|owner|session|not found/i) }
  finally { await other.dispose() }
  assert.equal(await f.ctx.agent.stopJob(started.jobId), 'requested')
  await f.ctx.jobs.wait(JobId(started.jobId), 5000, f.owner)
  assert.equal(f.ctx.agent.listJobs()[0]?.status, 'killed')
  assert.ok(changes.includes('stopping') && changes.includes('killed'))
  assert.equal(await f.ctx.agent.stopJob(started.jobId), 'already-finished')
  assert.ok(f.ctx.session.events.some(event => event.data.status === 'job-stop-requested'))
})

test('an idle job owner wakes through Harness and receives a logged completion notice', async t => {
  const f = await fixture(t)
  const requests: unknown[] = []
  const endpoint = await server(t, async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk
    requests.push(JSON.parse(body))
    respondCompletion(res, { choices: [{ message: { content: 'Background completion received.' } }] })
  })
  await f.ctx.model.configure({ provider: 'fixture', model: 'jobs', endpoint })
  const started = success(await f.run('bash', { command: 'printf finished', description: 'Finish a background job', run_in_background: true })) as { jobId: string }
  await until(() => requests.length === 1)
  await f.owner.whenIdle()
  await f.ctx.session.flush()
  assert.match(JSON.stringify(requests), /background job.*finished/)
  assert.ok(f.ctx.session.events.some(event => event.type === 'agent/context' && String(event.data.text).includes(started.jobId)))
  assert.match(text(await f.run('job_output', { job_id: started.jobId })), /finished/)
  assert.equal(f.ctx.jobs.get(JobId(started.jobId), f.owner).reported, true)
})

test('runtime shutdown awaits background descendants without issuing completion wake requests', async t => {
  const f = await fixture(t)
  const started = success(await f.run('bash', { command: 'sleep 60 & echo $! > background-child.pid; wait', description: 'Keep a descendant alive', run_in_background: true })) as { jobId: string }
  await until(async () => { try { return (await readFile(join(f.rootDir, 'background-child.pid'), 'utf8')).trim().length > 0 } catch { return false } })
  const pid = Number(await readFile(join(f.rootDir, 'background-child.pid'), 'utf8'))
  assert.equal(f.ctx.agent.listJobs()[0]?.id, started.jobId)
  const events = f.ctx.session.events
  await f.dispose()
  await until(() => { try { process.kill(pid, 0); return false } catch { return true } })
  assert.ok(!events.some(event => event.type === 'model/request'))
})

test('public web fetch refuses local addresses and converts HTTP text with original provider limits and cancellation', async t => {
  const f = await fixture(t)
  let requests = 0
  const endpoint = await server(t, (req, res) => {
    requests++
    if (req.url === '/slow') return
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end('<h1>Rove documentation</h1><p>' + 'Public content. '.repeat(100) + '</p>')
  })
  const blocked = await f.run('web_fetch', { url: endpoint })
  assert.equal(blocked.isError, true)
  assert.equal(requests, 0)
  // The test transport pins to its local HTTP fixture. Production keeps the public-network resolver.
  const transport = new HttpFetchProvider({ maxResponseBytes: 50000, maxBodyChars: 150, timeoutMs: 3000, maxRedirects: 1, userAgent: 'rove-fixture' }, async () => [{ address: '127.0.0.1', family: 4 }])
  const original = HttpFetchProvider.prototype.fetch
  t.mock.method(HttpFetchProvider.prototype, 'fetch', function (request, signal) { return original.call(transport, request, signal) })
  const fetched = await f.run('web_fetch', { url: endpoint })
  success(fetched)
  assert.match(text(fetched), /Rove documentation/)
  assert.match(text(fetched), /truncated/i)
  const controller = new AbortController()
  const pending = f.run('web_fetch', { url: `${endpoint}/slow` }, controller.signal)
  await until(() => requests === 2)
  controller.abort()
  assert.equal((await pending).isError, true)
})

test('a removed or broken tool presenter cannot erase its result or fail execution', async t => {
  const f = await fixture(t)
  const mounted = f.ctx.plugin({ inject: ['tools'], apply(ctx) {
    ctx.tools.register(defineTool({ name: 'display_test', description: 'Retain a tool view', parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async () => 'retained result', presentCall: () => ({ card: 'generic', title: 'Retained title' }),
      presentResult: () => ({ card: 'generic', content: [{ type: 'text', text: 'Retained view' }] }),
    }))
  } })
  await mounted
  success(await f.run('display_test'))
  await mounted.dispose()
  f.ctx.tools.register(defineTool({ name: 'broken_display', description: 'A broken presenter', parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: async () => 'still successful', presentCall: () => { throw new Error('Broken presenter') },
  }))
  success(await f.run('broken_display'))
  await f.ctx.session.flush()
  const log = await readFile(join(f.rootDir, '.rove/sessions', `${f.ctx.session.sessionId}.jsonl`), 'utf8')
  assert.match(log, /Retained view/)
  assert.match(log, /still successful/)
  assert.match(log, /Broken presenter/)
})
