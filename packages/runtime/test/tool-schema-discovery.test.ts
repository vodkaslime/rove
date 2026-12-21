import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ToolCallId, type ToolSchema } from '@deepseek-ai/dsh-llm'
import { createScope } from '@deepseek-ai/dsh-scope'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import { createDesktopRuntime } from './desktop-runtime.js'
import { planningFixture, planningTool, planningReply, planningCompaction } from '../../../tests/planning-fixture.js'

interface Discovery {
  mode: 'catalog' | 'tool'
  tools: Array<{ name: string } | ToolSchema>
  total?: number
  offset?: number
  nextOffset?: number
}

async function fixture(t: test.TestContext, profile: NonNullable<Parameters<typeof createDesktopRuntime>[0]>['profile'] = null) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-tool-discovery-'))
  const runtime = await createDesktopRuntime({ rootDir, profile })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const agent = runtime.ctx.agent.native()
  const execute = (input?: object, owner = agent) => runtime.ctx.tools.execute({ name: 'cordis_inspect_query', arguments: {
    platform: 'host', provider: 'Tool', method: 'listTools', ...(input ? { input } : {}),
  }, agent: owner, callId: ToolCallId(crypto.randomUUID()), signal: AbortSignal.timeout(3000) })
  const query = async (input?: object, owner = agent) => {
    const result = await execute(input, owner)
    assert.equal(result.isError, false, JSON.stringify(result))
    const text = result.content.filter(block => block.type === 'text').map(block => block.text).join('')
    assert.equal(runtime.ctx.toolResultPruner.pruneContent(result.content), null,
      `Tool discovery must retain complete JSON (${text.length} characters): ${JSON.stringify(input)}`)
    return { data: JSON.parse(text).data as Discovery, text }
  }
  return { ...runtime, rootDir, agent, execute, query }
}

test('tool names and every selected original schema survive the composed runtime result budget', async t => {
  const f = await fixture(t)
  const expected = f.ctx.tools.schemas(f.agent)
  const names: string[] = []
  let offset: number | undefined, largest = 0, queries = 0
  do {
    const { data, text } = await f.query(offset === undefined ? undefined : { offset })
    assert.equal(data.mode, 'catalog')
    assert.equal(data.total, expected.length)
    assert.ok(data.tools.length <= 20)
    assert.deepEqual(data.tools, data.tools.map(({ name }) => ({ name })))
    names.push(...data.tools.map(row => row.name))
    if (data.nextOffset !== undefined) assert.ok(data.nextOffset > (offset ?? 0))
    offset = data.nextOffset
    largest = Math.max(largest, text.length); queries++
  } while (offset !== undefined)
  assert.deepEqual(names, expected.map(row => row.name))
  for (const schema of expected) {
    const { data, text } = await f.query({ name: schema.name })
    assert.equal(data.mode, 'tool')
    assert.deepEqual(data.tools, [schema], 'selected descriptions and parameters remain the exact original schema')
    largest = Math.max(largest, text.length); queries++
  }
  const end = await f.query({ offset: expected.length })
  assert.deepEqual(end.data.tools, [])
  assert.equal(end.data.nextOffset, undefined)
  t.diagnostic(`${expected.length} tools, ${queries} directory/exact queries; largest result ${largest} characters.`)
})

test('tool discovery follows original Agent scope, shadowing and disposal', async t => {
  const f = await fixture(t)
  const output = { schema: { type: 'string' as const }, render: (_: unknown, value: string) => [{ type: 'text' as const, text: value }] }
  f.ctx.tools.register(defineTool({ name: 'inspection_probe', description: 'Global probe', parameters: {}, output, async execute() { return 'global' } }))
  let scope!: ReturnType<typeof createScope>
  const owner = f.ctx.plugin({ inject: ['tools'], apply(ctx) {
    scope = createScope(ctx, f.agent)
    scope.ctx.tools.register(defineTool({ name: 'inspection_probe', description: 'Private probe', parameters: {}, output, async execute() { return 'private' } }))
    scope.ctx.tools.register(defineTool({ name: 'inspection_private', description: 'Owner-only tool', parameters: {}, output, async execute() { return 'private' } }))
  } })
  await owner
  assert.equal((await f.query({ name: 'inspection_probe' })).data.tools[0]?.name, 'inspection_probe')
  assert.deepEqual((await f.query({ name: 'inspection_probe' })).data.tools,
    f.ctx.tools.schemas(f.agent).filter(row => row.name === 'inspection_probe'))
  await f.ctx.agent.select()
  const other = f.ctx.agent.native()
  const foreign = await f.query({ name: 'inspection_probe' }, other)
  assert.equal((foreign.data.tools[0] as ToolSchema).description, 'Global probe')
  assert.equal((await f.execute({ name: 'inspection_private' }, other)).isError, true)
  await scope.dispose()
  assert.equal(((await f.query({ name: 'inspection_probe' })).data.tools[0] as ToolSchema).description, 'Global probe')
  assert.equal((await f.execute({ name: 'inspection_private' })).isError, true)
  await owner.dispose()
})

test('invalid tool selectors fail explicitly and leave later schema queries usable', async t => {
  const f = await fixture(t)
  for (const input of [{ name: 'missing-tool' }, { name: 'read', offset: 0 }, { offset: -1 },
    { offset: 0.5 }, { offset: '1' }, { unexpected: true }]) {
    assert.equal((await f.execute(input)).isError, true, JSON.stringify(input))
  }
  assert.equal((await f.query({ name: 'read' })).data.tools[0]?.name, 'read')
})

test('an Agent reads an exact discovered tool schema, uses it and retains it after original pruning', async t => {
  const model = await planningFixture()
  t.after(() => model.close())
  const f = await fixture(t, { provider: 'fixture', model: 'tool-discovery-32k', endpoint: model.endpoint, contextWindow: 32768, maxTokens: 8192 })
  const proof = crypto.randomUUID()
  await writeFile(join(f.rootDir, 'proof.txt'), proof)
  let phase = 0, schemaCall = '', readCall = '', exact = '', failure: unknown
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    try {
      if (phase++ === 0) {
        schemaCall = planningTool(response, 'cordis_inspect_query', { platform: 'host', provider: 'Tool', method: 'listTools', input: { name: 'read' } })
        return
      }
      if (phase === 2) {
        exact = String(body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === schemaCall)?.content)
        const tool = JSON.parse(exact).data.tools[0]
        assert.equal(tool.name, 'read')
        assert.equal(tool.parameters.properties.file_path.type, 'string')
        readCall = planningTool(response, tool.name, { file_path: 'proof.txt' })
      } else {
        const result = body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === readCall)
        assert.ok(String(result?.content).includes(proof))
        planningReply(response, 'The file tool returned the independent proof.')
      }
    } catch (error) { failure = error; planningReply(response, 'Retain the failed tool-discovery evidence.') }
  })
  await f.ctx.agent.run('Inspect the read tool and use its reported parameters to read proof.txt.')
  if (failure) throw failure
  assert.equal(phase, 3)
  f.ctx.toolResultPruner.pruneSession(f.agent.session)
  let retained = ''
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    retained = String(body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === schemaCall)?.content ?? '')
    planningReply(response, 'The exact tool definition remains available.')
  })
  await f.ctx.agent.run('Continue using the tool definition you inspected.')
  assert.equal(retained, exact)
  assert.doesNotMatch(retained, /tool result middle pruned/)
})
