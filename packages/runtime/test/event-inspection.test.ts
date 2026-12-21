import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { TypertContribution } from '@deepseek-ai/dsh-typert-registry'
import type {} from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import { createDesktopRuntime } from './desktop-runtime.js'
import { ROVE_EVENT_API, ROVE_TYPES } from '../src/runtime-api.js'
import { planningFixture, planningReply, planningTool, planningCompaction } from '../../../tests/planning-fixture.js'

interface EventResult {
  events: Array<{ name: string; signature: string; package: string; mode?: string; description?: string;
    jsDoc?: string; typeNames?: string[]; types?: Array<{ name: string; declaration: string }> }>
}

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-event-inspection-'))
  let runtime: Awaited<ReturnType<typeof createDesktopRuntime>> | undefined
  t.after(async () => { try { await runtime?.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  runtime = await createDesktopRuntime({ rootDir, profile: null })
  return runtime
}

async function query(runtime: Awaited<ReturnType<typeof createDesktopRuntime>>, input?: object) {
  const ctx = runtime.ctx
  const result = await ctx.tools.execute({ name: 'cordis_inspect_query', arguments: {
    platform: 'host', provider: 'RoveRuntime', method: 'events', ...(input ? { input } : {}),
  }, agent: ctx.agent.native(), callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
  assert.equal(result.isError, false, JSON.stringify(input))
  const text = result.content.filter(block => block.type === 'text').map(block => block.text).join('')
  assert.equal(ctx.toolResultPruner.pruneContent(result.content), null, JSON.stringify(input))
  return { data: JSON.parse(text).data as EventResult, text }
}

test('module/views listener documentation and its exact payload type survive original pruning', async t => {
  const runtime = await fixture(t)
  const { data, text } = await query(runtime, { event: 'module/views' })
  const source = ROVE_EVENT_API.find(row => row.name === 'module/views')!
  assert.deepEqual(data.events, [{ ...source, package: '@rove/runtime', typeNames: ['ModuleView'] }])
  const exact = await query(runtime, { event: 'module/views', type: 'ModuleView' })
  assert.deepEqual(exact.data.events, [{ ...source, package: '@rove/runtime', types: ROVE_TYPES.filter(row => row.name === 'ModuleView') }])
  assert.doesNotMatch(exact.text, /ModelProfile/)
  const empty = await query(runtime, { event: 'module/registry' })
  assert.deepEqual(empty.data.events[0]!.typeNames, [])
  const invalid = (input: object) => runtime.ctx.appTools.execute('cordis_inspect_query', {
    platform: 'host', provider: 'RoveRuntime', method: 'events', input,
  })
  await assert.rejects(invalid({ type: 'ModuleView' }), /requires event/)
  await assert.rejects(invalid({ event: 'module/views', type: 'ModelProfile' }), /No referenced type/)
  await assert.rejects(invalid({ event: 'missing/event', type: 'ModuleView' }), /no declaration/)
  t.diagnostic(`Listener ${text.length} characters; exact payload ${exact.text.length} characters.`)
})

test('all loaded Host event contracts and individual referenced types fit the original result budget', async t => {
  const runtime = await fixture(t)
  let count = 0, largest = 0
  const inspect = async (input?: object) => {
    const result = await query(runtime, input)
    count++; largest = Math.max(largest, result.text.length)
    return result.data
  }
  const directory = await inspect()
  for (const event of new Set(directory.events.map(row => row.name))) {
    const detail = await inspect({ event })
    assert.deepEqual(detail.events.map(({ name, mode, signature, package: owner }) => ({ name, mode, signature, package: owner })),
      directory.events.filter(row => row.name === event).map(({ name, mode, signature, package: owner }) => ({ name, mode, signature, package: owner })))
    const names = new Set(detail.events.flatMap(row => row.typeNames!))
    for (const row of detail.events) assert.deepEqual(row.typeNames, [...new Set(row.typeNames)])
    for (const type of names) {
      const exact = await inspect({ event, type })
      assert.ok(exact.events.length > 0)
      for (const entry of exact.events) {
        assert.equal(entry.name, event)
        assert.ok(entry.types!.length > 0)
        assert.ok(entry.types!.every(row => row.name === type && row.declaration))
        assert.ok(detail.events.some(row => row.package === entry.package && row.signature === entry.signature && row.typeNames!.includes(type)))
      }
    }
  }
  t.diagnostic(`${count} live event/type queries; largest original rendered result ${largest} characters.`)
})

test('published event lookup retains full documentation, merged type dependencies, package ownership and withdrawal', async t => {
  const runtime = await fixture(t)
  const event = 'fixture/merged-event'
  const documentation = 'Observe the complete event.\n@param payload The snapshot after the transaction commits.\nDo not infer that a producer is mounted.'
  const contribute = (name: string, types: Array<{ name: string; declaration: string }>): TypertContribution => ({
    package: name, face: 'host', schemas: [], invocations: [], model: {
      services: [], events: [{ name: event, signature: `'${event}'(payload: EventPayload): void`, mode: 'emit',
        summary: 'Observe the complete event.', jsDoc: documentation, tags: [] }],
      objects: [{ name: 'FixtureTypes', exportName: 'FixtureTypes', members: [], types, tags: [] }],
    },
  })
  const first = contribute('@rove-fixture/event-a', [
    { name: 'EventPayload', declaration: 'interface EventPayload { first: Primary }' },
    { name: 'Primary', declaration: 'interface Primary { value: string }' },
    { name: 'EventPayload', declaration: 'interface EventPayload { second: Secondary }' },
    { name: 'Secondary', declaration: 'interface Secondary { parent?: EventPayload }' },
    { name: 'Unused', declaration: 'interface Unused { unrelated: string }' },
  ])
  const second = contribute('@rove-fixture/event-b', [
    { name: 'EventPayload', declaration: 'interface EventPayload { alternative: boolean }' },
  ])
  const removeFirst = runtime.ctx.typert.register(first)
  const removeSecond = runtime.ctx.typert.register(second)
  const detail = (await query(runtime, { event })).data
  assert.deepEqual(detail.events.map(row => row.package), [first.package, second.package])
  assert.ok(detail.events.every(row => row.jsDoc === documentation && row.mode === 'emit'))
  assert.deepEqual(detail.events[0]!.typeNames, ['EventPayload', 'Primary', 'Secondary'])
  assert.deepEqual(detail.events[1]!.typeNames, ['EventPayload'])
  const exact = (await query(runtime, { event, type: 'EventPayload' })).data
  assert.deepEqual(exact.events.map(row => row.types), [first.model.objects[0]!.types.filter(row => row.name === 'EventPayload'), second.model.objects[0]!.types])
  const nested = (await query(runtime, { event, type: 'Secondary' })).data
  assert.deepEqual(nested.events.map(row => row.package), [first.package])
  await removeFirst()
  assert.deepEqual((await query(runtime, { event })).data.events.map(row => row.package), [second.package])
  await assert.rejects(runtime.ctx.appTools.execute('cordis_inspect_query', {
    platform: 'host', provider: 'RoveRuntime', method: 'events', input: { event, type: 'Secondary' },
  }), /No referenced type/)
  await removeSecond()
  assert.ok(!(await query(runtime)).data.events.some(row => row.name === event))
  await assert.rejects(runtime.ctx.appTools.execute('cordis_inspect_query', {
    platform: 'host', provider: 'RoveRuntime', method: 'events', input: { event },
  }), /no declaration/)
})

test('a later Agent request retains the selected event payload after original session pruning', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-event-model-'))
  const model = await planningFixture()
  let runtime: Awaited<ReturnType<typeof createDesktopRuntime>> | undefined
  t.after(async () => { try { await runtime?.dispose() } finally { await model.close(); await rm(rootDir, { recursive: true, force: true }) } })
  runtime = await createDesktopRuntime({ rootDir, profile: {
    provider: 'fixture', model: 'event-inspection-32k', endpoint: model.endpoint, contextWindow: 32768, maxTokens: 8192,
  } })
  let phase = 0, callId = '', exact = '', failure: unknown
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    try {
      if (phase++ === 0) {
        callId = planningTool(response, 'cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'events', input: { event: 'module/views' } })
        return
      }
      const result = body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === callId)
      assert.ok(result)
      const text = String(result.content)
      if (phase === 2) {
        assert.deepEqual(JSON.parse(text).data.events[0].typeNames, ['ModuleView'])
        callId = planningTool(response, 'cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'events', input: { event: 'module/views', type: 'ModuleView' } })
      } else {
        exact = text
        planningReply(response, 'The exact event payload is available.')
      }
    } catch (error) { failure = error; planningReply(response, 'Preserve the failed event lookup for inspection.') }
  })
  await runtime.ctx.agent.run('Inspect the module view event and its payload type before writing a listener.')
  if (failure) throw failure
  assert.equal(phase, 3)
  assert.match(exact, /interface ModuleView/)
  runtime.ctx.toolResultPruner.pruneSession(runtime.ctx.agent.native().session)
  let retained = ''
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    retained = String(body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === callId)?.content ?? '')
    planningReply(response, 'The earlier payload remains available.')
  })
  await runtime.ctx.agent.run('Continue with the exact payload from the previous turn.')
  assert.equal(retained, exact)
  assert.doesNotMatch(retained, /tool result middle pruned/)
})
