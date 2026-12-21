import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { CordisInspectProviderManifest } from '@deepseek-ai/dsh-cordis-host-runner'
import type {} from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import { createDesktopRuntime } from './desktop-runtime.js'
import { planningFixture, planningReply, planningTool, planningCompaction } from '../../../tests/planning-fixture.js'

interface Catalog {
  mode: 'directory' | 'method'
  providers: Array<{ platform: string; id: string; methods: Array<{ name: string }> }>
  totalMethods?: number
  nextOffset?: number
}

function exampleManifest(): CordisInspectProviderManifest {
  return { id: 'ExampleCatalog', description: 'An independently registered inspection provider.',
    methods: Array.from({ length: 45 }, (_, index) => ({
      name: `inspect${index}`, description: `Read the selected resource using method ${index}. ` + 'Complete resource documentation. '.repeat(20),
      inputSchema: { type: 'object', properties: { root: { type: 'string', description: 'Exact resource name.' } }, required: ['root'], additionalProperties: false },
      outputSchema: { type: 'object', properties: { selected: { type: 'string' } }, required: ['selected'], additionalProperties: false },
    })),
  }
}

async function fixture(t: TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-inspect-catalog-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const ctx = runtime.ctx
  const manifest = exampleManifest()
  const plugin = await ctx.plugin({ name: 'inspection-catalog-fixture', inject: ['cordisInspect'], apply(owner) {
    owner.effect(() => owner.cordisInspect.register({ manifest,
      query: async (_method, input) => ({ selected: (input as { root: string }).root }),
    }))
  } })
  const list = async (args: Record<string, unknown> = {}) => {
    const result = await ctx.tools.execute({ name: 'cordis_inspect_list', arguments: args,
      agent: ctx.agent.native(), callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
    assert.ok(!result.isError, JSON.stringify(result))
    const retained = ctx.toolResultPruner.pruneContent(result.content) ?? result.content
    const text = retained.filter(block => block.type === 'text').map(block => block.text).join('')
    assert.doesNotMatch(text, /tool result middle pruned/, 'inspection metadata must remain readable after original pruning')
    return { value: JSON.parse(text) as Catalog, text }
  }
  return { runtime, ctx, manifest, plugin, list }
}

test('catalog pagination retains every registered method and exact schema through original pruning', async t => {
  const { ctx, manifest, list } = await fixture(t)
  ctx.cordisInspect.syncClientManifest([{ ...manifest, methods: [manifest.methods[0]!] }])
  const expected = ctx.cordisInspect.list().flatMap(provider => provider.methods.map(method => `${provider.platform}/${provider.id}/${method.name}`))
  const received: string[] = [], sizes: number[] = []
  let offset: number | undefined
  do {
    const page = await list(offset === undefined ? {} : { offset })
    sizes.push(page.text.length)
    assert.equal(page.value.mode, 'directory')
    assert.equal(page.value.totalMethods, expected.length)
    for (const provider of page.value.providers) for (const method of provider.methods) {
      assert.deepEqual(Object.keys(method), ['name'])
      received.push(`${provider.platform}/${provider.id}/${method.name}`)
    }
    if (page.value.nextOffset !== undefined) assert.ok(page.value.nextOffset > (offset ?? 0))
    offset = page.value.nextOffset
  } while (offset !== undefined)
  assert.deepEqual(received, expected)
  assert.equal(new Set(received).size, received.length)
  for (const platform of ['host', 'client']) {
    const exact = await list({ platform, provider: manifest.id, method: manifest.methods[0]!.name })
    assert.equal(exact.value.mode, 'method')
    assert.deepEqual(exact.value.providers, [{ platform, ...manifest, methods: [manifest.methods[0]] }])
  }
  t.diagnostic(`Retained ${received.length} methods across ${sizes.length} pages; largest directory ${Math.max(...sizes)} characters.`)
})

test('catalog selection follows provider disposal and rejects ambiguous or invalid selectors', async t => {
  const { ctx, plugin, list } = await fixture(t)
  const scoped = await list({ platform: 'host', provider: 'ExampleCatalog' })
  assert.equal(scoped.value.totalMethods, 45)
  assert.ok(scoped.value.providers.every(provider => provider.platform === 'host' && provider.id === 'ExampleCatalog'))
  for (const args of [{ method: 'inspect0' }, { provider: 'ExampleCatalog' }, { offset: -1 }, { offset: 0.5 },
    { platform: 'host', provider: 'ExampleCatalog', method: 'missing' },
    { platform: 'host', provider: 'ExampleCatalog', method: 'inspect0', offset: 0 }]) {
    await assert.rejects(ctx.appTools.execute('cordis_inspect_list', args))
  }
  await plugin.dispose()
  const after = await list()
  assert.ok(after.value.providers.every(provider => provider.id !== 'ExampleCatalog'))
  await assert.rejects(ctx.appTools.execute('cordis_inspect_list', { platform: 'host', provider: 'ExampleCatalog', method: 'inspect0' }), /not registered/)
})

test('an Agent reads exact inspection input and retains it in later model requests', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-inspect-catalog-model-'))
  const model = await planningFixture()
  const runtime = await createDesktopRuntime({ rootDir, profile: { provider: 'fixture', model: 'catalog-32k', endpoint: model.endpoint, contextWindow: 32768, maxTokens: 8192 } })
  t.after(async () => { try { await runtime.dispose() } finally { await model.close(); await rm(rootDir, { recursive: true, force: true }) } })
  const manifest = exampleManifest()
  runtime.ctx.effect(() => runtime.ctx.cordisInspect.register({ manifest,
    query: async (_method, input) => ({ selected: (input as { root: string }).root }),
  }))
  let phase = 0, callId = '', exactCall = '', exactText = '', failure: unknown
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    try {
      const call = (name: string, args: Record<string, unknown>) => { callId = planningTool(response, name, args) }
      if (phase++ === 0) { call('cordis_inspect_list', { platform: 'host', provider: manifest.id }); return }
      const result = body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === callId)
      assert.ok(result)
      const text = String(result.content)
      assert.doesNotMatch(text, /tool result middle pruned/)
      if (phase === 2) {
        const directory = JSON.parse(text) as Catalog
        assert.ok(directory.providers.some(provider => provider.methods.some(method => method.name === 'inspect0')))
        call('cordis_inspect_list', { platform: 'host', provider: manifest.id, method: 'inspect0' })
        exactCall = callId
      } else if (phase === 3) {
        exactText = text
        assert.deepEqual(JSON.parse(text).providers[0].methods[0], manifest.methods[0])
        call('cordis_inspect_query', { platform: 'host', provider: manifest.id, method: 'inspect0', input: { root: 'selected-resource' } })
      } else {
        assert.equal(JSON.parse(text).data.selected, 'selected-resource')
        planningReply(response, 'The exact inspection input is available and the query returned the resource.')
      }
    } catch (error) { failure = error; planningReply(response, 'Inspection failed; retain the received evidence.') }
  })
  await runtime.ctx.agent.run('Inspect the registered resource provider and query its selected resource.')
  if (failure) throw failure
  assert.equal(phase, 4)
  runtime.ctx.toolResultPruner.pruneSession(runtime.ctx.agent.native().session)
  let retained = ''
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    retained = String(body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === exactCall)?.content ?? '')
    planningReply(response, 'The complete earlier input contract remains available.')
  })
  await runtime.ctx.agent.run('Continue using that inspection input contract.')
  assert.equal(retained, exactText)
})
