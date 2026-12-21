import { respondCompletion } from '../../../tests/model-fixture.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createScope } from '@deepseek-ai/dsh-scope'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { createRoveRuntime } from '../dist/index.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-tools-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null }).catch(async error => {
    await rm(rootDir, { recursive: true, force: true }); throw error
  })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const run = (name: string, args: unknown = {}) => runtime.ctx.tools.execute({
    name, arguments: args, callId: ToolCallId('fixture'), signal: new AbortController().signal,
  })
  return { ...runtime, rootDir, run }
}

const output = { schema: { type: 'string' as const }, render: (_args: unknown, value: string) => [{ type: 'text' as const, text: value }] }

test('the upstream tool pipeline validates arguments and output and preserves rendered results and metadata', async t => {
  const f = await fixture(t)
  let executed = 0
  f.ctx.tools.register(defineTool({
    name: 'validated', description: 'Validate a number', parameters: { count: { type: 'integer', required: true } },
    output: { ...output, presentationMeta: (_args, value) => ({ label: value }) },
    async execute(args) { executed++; return `Count ${args.count}` },
  }))
  const invalid = await f.run('validated', { count: 'not a number' })
  assert.equal(invalid.isError, true)
  assert.equal(executed, 0)
  const result = await f.run('validated', { count: 3 })
  assert.deepEqual(result, { isError: false, value: 'Count 3', content: [{ type: 'text', text: 'Count 3' }], meta: { label: 'Count 3' } })
  assert.deepEqual(Object.keys(f.ctx.tools.schemas().find(tool => tool.name === 'validated')!).sort(), ['description', 'name', 'parameters'])
  f.ctx.tools.register({ ...f.ctx.tools.get('validated')!, name: 'invalid_output', async execute() { return 42 } })
  const badOutput = await f.run('invalid_output', { count: 1 })
  assert.equal(badOutput.isError, true)
  if (badOutput.isError) assert.equal(badOutput.error.info?.code, 'INVALID_TOOL_OUTPUT')
})

test('policy and guards deny dispatch, around hooks delegate, and observers receive the committed projection', async t => {
  const f = await fixture(t)
  const calls: string[] = []
  let observed: unknown
  f.ctx.tools.register(defineTool({ name: 'policy_test', description: 'Observe dispatch', parameters: {}, output,
    async execute() { calls.push('body'); return 'body result' },
  }))
  const deny = f.ctx.on('tools/pre-execute', async (exec, next) => exec.name === 'policy_test' ? { kind: 'deny', reason: 'Fixture policy' } : next())
  const policy = await f.run('policy_test')
  assert.equal(policy.isError, true)
  assert.match(JSON.stringify(policy.content), /Fixture policy/)
  assert.deepEqual(calls, [])
  deny()
  const unguard = f.ctx.tools.guard(exec => exec.name === 'policy_test' ? 'Fixture guard' : undefined)
  const guard = await f.run('policy_test')
  assert.match(JSON.stringify(guard.content), /Fixture guard/)
  assert.deepEqual(calls, [])
  unguard()
  f.ctx.on('tools/execute', async (_exec, next) => { calls.push('before'); const result = await next(); calls.push('after'); return result })
  f.ctx.on('tools/post-execute', async (_exec, _result, next) => { await next(); return { kind: 'accept', content: [{ type: 'text', text: 'Policy projection' }] } })
  f.ctx.on('tools/result', (_exec, result) => { observed = result })
  const result = await f.run('policy_test')
  assert.deepEqual(calls, ['before', 'body', 'after'])
  assert.deepEqual(result.content, [{ type: 'text', text: 'Policy projection' }])
  assert.deepEqual(observed, result)
  assert.ok(Object.isFrozen(observed))
})

test('a Harness tool deadline waits for cooperative cleanup before reporting TOOL_TIMEOUT', async t => {
  const f = await fixture(t)
  let cleaned = false
  f.ctx.tools.register(defineTool({ name: 'deadline_test', description: 'Wait cooperatively', parameters: {}, output, timeoutMs: 25,
    async execute(_args, exec) {
      try { await delay(5000, undefined, { signal: exec.signal }); return 'finished' }
      finally { await delay(20); cleaned = true }
    },
  }))
  const result = await f.run('deadline_test')
  assert.equal(cleaned, true)
  assert.equal(result.isError, true)
  if (result.isError) assert.equal(result.error.info?.code, 'TOOL_TIMEOUT')
  assert.equal('timeoutMs' in f.ctx.tools.schemas().find(tool => tool.name === 'deadline_test')!, false)
})

test('Harness scopes isolate and shadow tool and prompt contributions and dispose them together', async t => {
  const f = await fixture(t)
  const first = {}, second = {}
  let firstScope!: ReturnType<typeof createScope>, secondScope!: ReturnType<typeof createScope>
  await f.ctx.plugin({ inject: ['tools', 'systemPrompt'], apply(ctx) {
    firstScope = createScope(ctx, first)
    secondScope = createScope(ctx, second)
  } })
  f.ctx.tools.register(defineTool({ name: 'scoped_echo', description: 'Global echo', parameters: {}, output, async execute() { return 'global' } }))
  firstScope.ctx.tools.register(defineTool({ name: 'scoped_echo', description: 'Private echo', parameters: {}, output, async execute() { return 'private' } }))
  firstScope.ctx.systemPrompt.section({ name: 'private:guidance', order: 5, text: 'Private guidance' })
  assert.equal(f.ctx.tools.get('scoped_echo', first)?.description, 'Private echo')
  assert.equal(f.ctx.tools.get('scoped_echo', second)?.description, 'Global echo')
  assert.ok((await f.ctx.systemPrompt.assemble({ scope: first })).sections.some(section => section.name === 'private:guidance'))
  assert.ok(!(await f.ctx.systemPrompt.assemble({ scope: second })).sections.some(section => section.name === 'private:guidance'))
  await firstScope.dispose()
  assert.equal(f.ctx.tools.get('scoped_echo', first)?.description, 'Global echo')
  assert.ok(!(await f.ctx.systemPrompt.assemble({ scope: first })).sections.some(section => section.name === 'private:guidance'))
})

test('a dynamic module changes the next model request, renders tool output, and removes its contributions on stop', async t => {
  const f = await fixture(t)
  const draft = await f.ctx.modules.proposeSource({
    name: 'prompt-tools', description: 'Contribute tools and context', summary: 'Exercise the Harness contract', capabilities: [], baseDigest: null,
    source: `return { inject: ['tools', 'systemPrompt'], apply(ctx) {
      ctx.systemPrompt.variable('project_label', () => 'Fixture project');
      ctx.systemPrompt.section({ name: 'fixture:section', order: 10, text: 'Guidance for {{project_label}}' });
      ctx.systemPrompt.context({ name: 'fixture:context', order: 10, text: 'Fixture runtime context' });
      harness.registerTool(ctx, harness.defineTool({ name: 'dynamic_render', description: 'Return a rendered result', parameters: {},
        output: { schema: { type: 'object', properties: { value: { type: 'integer', required: true } }, additionalProperties: false },
          render: (_args, value) => [{ type: 'text', text: 'Rendered value: ' + value.value }],
          presentationMeta: () => ({ label: 'Fixture card' }) },
        async execute() {
          ctx.systemPrompt.section({ name: 'fixture:after', order: 11, text: 'The dynamic tool ran' });
          return { value: 42 };
        }
      }));
    } }`,
  })
  await f.ctx.modules.applyDraft(draft.id, (await f.ctx.modules.inspectDraft(draft.id)).digest)
  const requests: any[] = []
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    response.setHeader('content-type', 'application/json')
    respondCompletion(response, { choices: [{ message: requests.length === 1 ? {
      content: null, tool_calls: [{ id: 'dynamic-call', type: 'function', function: { name: 'dynamic_render', arguments: '{}' } }],
    } : { content: 'Done' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); return new Promise<void>(resolve => server.close(() => resolve())) })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  await f.ctx.model.configure({ provider: 'fixture', model: 'prompt-test', endpoint: `http://127.0.0.1:${address.port}`, apiKey: 'fixture-secret' })
  await f.ctx.agent.run('Use the dynamic tool')
  assert.equal(requests.length, 2)
  assert.match(requests[0].messages[0].content, /Guidance for Fixture project/)
  assert.ok(requests[0].messages.some((message: any) => message.content?.includes('Fixture runtime context')))
  assert.doesNotMatch(requests[0].messages[0].content, /The dynamic tool ran/)
  assert.match(requests[1].messages[0].content, /The dynamic tool ran/)
  assert.equal(requests[1].messages.find((message: any) => message.role === 'tool').content, 'Rendered value: 42')
  const result = f.ctx.session.events.find(event => event.type === 'agent/action' && event.data.phase === 'completed')!
  assert.deepEqual(result.data.result, { value: 42 })
  assert.deepEqual(result.data.meta, { label: 'Fixture card' })
  assert.deepEqual(result.data.content, [{ type: 'text', text: 'Rendered value: 42' }])
  const logged = f.ctx.session.events.filter(event => event.type === 'model/request')
  assert.equal(logged.length, requests.length)
  assert.deepEqual(logged.at(-1)!.data.messages, f.ctx.agent.native().session.deriveMessages().slice(0, -1))
  assert.deepEqual(logged.map(event => event.data.tools), requests.map(request => request.tools.map((tool: any) => {
    assert.equal(tool.function.strict, false)
    const { name, description, parameters } = tool.function
    return { name, description, parameters }
  })))
  await f.ctx.modules.stop('prompt-tools')
  await f.ctx.agent.run('Continue without the module')
  assert.doesNotMatch(requests[2].messages[0].content, /Guidance for|The dynamic tool ran/)
  assert.ok(!requests[2].tools.some((tool: any) => tool.function.name === 'dynamic_render'))
  const log = await readFile(join(f.rootDir, '.rove', 'sessions', `${f.ctx.session.sessionId}.jsonl`), 'utf8')
  assert.doesNotMatch(log, /fixture-secret/)
  assert.match(log, /Rendered value: 42/)
})
