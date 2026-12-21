import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRoveRuntime, validateModelProfile } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

interface Request { model: string; messages: Array<{ role: string; content?: unknown; tool_calls?: Array<{ id: string }>; tool_call_id?: string }> }
const summary = '## Current Work\nKeep the durable project requirement CHECKPOINT_REQUIREMENT.\n## Next Step\nContinue the requested implementation.'
const historical = 'RAW_HISTORY_ONLY ' + 'Implementation discussion and discarded alternatives. '.repeat(500)
const isCompaction = (body: Request) => JSON.stringify(body.messages.at(-1)).includes('acting as a compaction engine')
function reply(response: ServerResponse, content: string, prompt = 1000) {
  respondCompletion(response, { choices: [{ message: { content } }], usage: { prompt_tokens: prompt, completion_tokens: 30, total_tokens: prompt + 30 } })
}
async function until(check: () => boolean) {
  const deadline = Date.now() + 8000
  while (!check()) { assert.ok(Date.now() < deadline, 'expected compaction state'); await new Promise(resolve => setTimeout(resolve, 10)) }
}
async function fixture(t: test.TestContext, respond: (body: Request, response: ServerResponse) => void, contextWindow = 262144) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-compaction-'))
  const requests: Request[] = []
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text) as Request
    requests.push(body); respond(body, response)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address(); assert.ok(address && typeof address === 'object')
  const profile = { provider: 'fixture', model: 'compaction-model', endpoint: `http://127.0.0.1:${address.port}`, contextWindow }
  let runtime = await createRoveRuntime({ rootDir, profile })
  t.after(async () => { server.closeAllConnections(); await runtime.dispose(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(rootDir, { recursive: true, force: true }) })
  return { rootDir, requests, profile, get ctx() { return runtime.ctx }, async restart() {
    const id = runtime.ctx.agent.native().id
    await runtime.dispose()
    await rm(join(rootDir, '.rove', 'sessions', `${id}.jsonl`), { force: true })
    runtime = await createRoveRuntime({ rootDir, profile, resumeSessionId: id })
  } }
}

test('manual compaction after cold resume preserves canonical history, checkpoints and continued model context', async t => {
  const f = await fixture(t, (body, response) => reply(response, isCompaction(body) ? summary : 'Retain this recent answer.'))
  assert.match((await f.ctx.agent.run('/compact')).text, /No compactable history/)
  await f.ctx.agent.run(historical)
  await f.restart()
  const eventsBefore = f.ctx.agent.native().session.snapshotEvents().length
  assert.match((await f.ctx.agent.run('/compact')).text, /Compacted/)
  assert.equal(f.ctx.agent.hasRunningTasks(), false)
  const events = f.ctx.agent.native().session.snapshotEvents()
  assert.ok(events.some(event => event.type === 'compaction/summary' && event.data.model === 'compaction-model'))
  assert.equal(events.slice(eventsBefore).some(event => event.type === 'turn/start'), false)
  assert.ok(events.some(event => event.type === 'user/message' && JSON.stringify(event).includes('RAW_HISTORY_ONLY')))
  await f.restart()
  await f.ctx.agent.run('Continue after the checkpoint')
  const request = JSON.stringify(f.requests.at(-1))
  assert.match(request, /CHECKPOINT_REQUIREMENT/)
  assert.match(request, /Retain this recent answer/)
  assert.doesNotMatch(request, /RAW_HISTORY_ONLY/)
  assert.ok(f.ctx.session.events.some(event => event.type === 'harness/event' && (event.data.event as { type: string }).type === 'compaction/summary'))
})

test('automatic pressure uses the configured capacity and the original summarizer between turns', async t => {
  let normal = 0
  const f = await fixture(t, (body, response) => {
    if (isCompaction(body)) reply(response, summary)
    else {
      normal++
      reply(response, normal === 2 ? 'Keep this recent technical result. '.repeat(800) : 'The current result.', normal === 2 ? 30000 : 1000)
    }
  }, 32768)
  assert.equal((await f.ctx.llm.resolveModelInfo('rove', 'compaction-model')).context?.contextWindow, 32768)
  await f.ctx.agent.run(historical)
  await f.ctx.agent.run('Produce a detailed recent result')
  await f.ctx.agent.run('Continue the next task')
  assert.ok(f.requests.some(isCompaction))
  assert.match(JSON.stringify(f.requests.at(-1)), /CHECKPOINT_REQUIREMENT/)
  assert.doesNotMatch(JSON.stringify(f.requests.at(-1)), /RAW_HISTORY_ONLY/)
  assert.equal(f.ctx.agent.status().phase, 'completed')
})

test('manual cancellation and invalid summaries leave the original surface usable, and commands refuse busy agents', async t => {
  let hold = false, invalid = false, held: ServerResponse | undefined
  const f = await fixture(t, (body, response) => {
    if (isCompaction(body) && hold) { held = response; return }
    reply(response, isCompaction(body) ? invalid ? historical.repeat(2) : summary : 'Recent answer.')
  })
  await f.ctx.agent.run(historical)
  const before = [...f.ctx.agent.native().session.surface.nodes]
  hold = true
  const operation = f.ctx.agent.run('/compact')
  const cancelled = assert.rejects(operation, /cancelled/i)
  await until(() => !!held)
  assert.equal(f.ctx.agent.native().status, 'idle')
  assert.equal(f.ctx.agent.status().activity, 'compaction')
  assert.equal(f.ctx.agent.hasRunningTasks(), true)
  await assert.rejects(f.ctx.agent.run('/compact'), /active compaction|not idle/)
  assert.equal(f.ctx.agent.hasRunningTasks(), true)
  assert.equal(await f.ctx.agent.cancel(true), true)
  await cancelled
  assert.deepEqual(f.ctx.agent.native().session.surface.nodes, before)
  assert.equal(f.ctx.agent.status().phase, 'cancelled')
  hold = false; invalid = true
  await assert.rejects(f.ctx.agent.run('/compact'), /useful summary/)
  assert.deepEqual(f.ctx.agent.native().session.surface.nodes, before)
  invalid = false
  await f.ctx.agent.run('Continue after cancellation and refusal')
  assert.equal(f.ctx.agent.status().phase, 'completed')
})

test('provider context overflow triggers original compaction and retries the replaced conversation', async t => {
  let normal = 0
  const f = await fixture(t, (body, response) => {
    if (isCompaction(body)) { reply(response, summary); return }
    if (++normal === 2) {
      response.writeHead(400, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: { message: 'Maximum context length exceeded', code: 'context_length_exceeded', type: 'invalid_request_error' } }))
      return
    }
    reply(response, 'The task completed.')
  })
  await f.ctx.agent.run(historical)
  await f.ctx.agent.run('Recover from context overflow')
  assert.equal(normal, 3)
  assert.ok(f.requests.some(isCompaction))
  assert.match(JSON.stringify(f.requests.at(-1)), /CHECKPOINT_REQUIREMENT/)
  assert.doesNotMatch(JSON.stringify(f.requests.at(-1)), /RAW_HISTORY_ONLY/)
  assert.equal(f.ctx.agent.status().phase, 'completed')
})

test('model capacity validation rejects invalid wire metadata', () => {
  const profile = { provider: 'local', model: 'local', endpoint: 'http://localhost:1234' }
  for (const value of [0, -1, 1.5, '4096', NaN, Infinity]) assert.throws(() => validateModelProfile({ ...profile, contextWindow: value }), /positive whole number/)
  assert.deepEqual(validateModelProfile({ ...profile, contextWindow: 8192, maxTokens: 1024 }), { ...profile, contextWindow: 8192, maxTokens: 1024 })
})

test('overflow pruning supplies a balanced file exchange to summarization and retains its resulting context', async t => {
  let normal = 0
  let summarized: Request | undefined
  const fileSummary = summary + '\n## File read\nlong.txt contains 60 rows, from row 0 through row 59.'
  const f = await fixture(t, (body, response) => {
    if (isCompaction(body)) { summarized = body; reply(response, fileSummary); return }
    if (++normal === 1) {
      respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: 'long-read', type: 'function', function: { name: 'read', arguments: '{"file_path":"long.txt"}' } }] } }] })
    } else if (normal === 2) {
      response.writeHead(400, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: { message: 'Maximum context length exceeded', code: 'context_length_exceeded', type: 'invalid_request_error' } }))
    } else reply(response, 'Recovered with the bounded file result.')
  })
  await writeFile(join(f.rootDir, 'long.txt'), Array.from({ length: 60 }, (_, i) => `row ${i}: ${'file data '.repeat(30)}`).join('\n'))
  await f.ctx.agent.run('Read long.txt and inspect its content.')
  const events = f.ctx.agent.native().session.snapshotEvents()
  assert.ok(events.some(event => event.type === 'compaction/prune'))
  assert.equal(f.ctx.agent.status().phase, 'completed')
  const before = JSON.stringify(f.requests[1]), after = JSON.stringify(f.requests.at(-1))
  assert.ok(after.length < before.length)
  // The following durable clock snapshot gives the original compactor a
  // balanced cutoff after the tool exchange. Check the exchange received by
  // the summarizer and its retained facts, rather than requiring raw tool
  // messages to survive a successful summary replacement.
  assert.ok(summarized)
  assert.match(JSON.stringify(summarized), /long-read/)
  assert.match(JSON.stringify(summarized), /row 0/)
  assert.match(JSON.stringify(summarized), /row 59/)
  assert.ok(JSON.stringify(summarized).length < before.length)
  const calls = summarized.messages.flatMap(message => message.tool_calls?.map(call => call.id) ?? [])
  const results = summarized.messages.filter(message => message.role === 'tool').map(message => message.tool_call_id)
  assert.deepEqual(calls, results)
  assert.match(after, /long.txt contains 60 rows/)
  assert.match(JSON.stringify(events.filter(event => event.type === 'tool/result')), /row 59/)
})

test('a message admitted during manual maintenance wakes afterward without losing task status', async t => {
  let held: ServerResponse | undefined, next: ServerResponse | undefined, normal = 0
  const f = await fixture(t, (body, response) => {
    if (isCompaction(body)) { held = response; return }
    if (++normal === 2) { next = response; return }
    reply(response, 'Recent answer.')
  })
  await f.ctx.agent.run(historical)
  const compact = f.ctx.agent.run('/compact')
  await until(() => !!held)
  await f.ctx.agent.submit('Continue after maintenance', 'queue', 'after-compact')
  assert.equal(normal, 1)
  reply(held!, summary)
  await compact
  await until(() => !!next)
  assert.equal(f.ctx.agent.status().phase, 'running')
  assert.equal(f.ctx.agent.hasRunningTasks(), true)
  reply(next!, 'Queued task finished.')
  await f.ctx.agent.native().whenIdle()
  assert.equal(f.ctx.agent.status().phase, 'completed')
})

test('switching model IDs preserves the original last-routed compaction policy and recovers after the next turn', async t => {
  const f = await fixture(t, (body, response) => reply(response, isCompaction(body) ? summary : 'Recent answer.'))
  await f.ctx.agent.run(historical)
  const before = [...f.ctx.agent.native().session.surface.nodes]
  await f.ctx.model.configure({ ...f.profile, model: 'replacement-model' })
  // The original compactor does not silently rewrite the durable model route.
  // The application currently registers only its selected profile's model.
  await assert.rejects(f.ctx.agent.run('/compact'), /useful summary/)
  assert.deepEqual(f.ctx.agent.native().session.surface.nodes, before)
  await f.ctx.agent.run('Continue with the selected replacement model')
  assert.equal(f.requests.at(-1)!.model, 'replacement-model')
  await f.ctx.agent.run('/compact')
  assert.equal(f.requests.at(-1)!.model, 'replacement-model')
  assert.ok(isCompaction(f.requests.at(-1)!))
})
