import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import { ClientCordisInspectRegistry } from '../../../vendor/harness-cordis-client-runner/lib/types/client/inspect-registry.js'
import { clientInspectProviders } from '../../../vendor/harness-cordis-client-runner/lib/types/client/providers.js'
import { SERVICE_API, EVENT_API, queryServiceApi, queryEventApi } from '../../../vendor/harness-cordis-client-runner/lib/types/client/api-catalog.js'
import type { CordisInspectRegistryService } from '../../../vendor/harness-cordis-host-runner/lib/types/inspect-registry.js'
import { createDesktopRuntime } from './desktop-runtime.js'
import { planningFixture, planningReply, planningTool, planningCompaction } from '../../../tests/planning-fixture.js'

interface ServiceResult {
  mode: string
  service?: { key: string; methods: Array<{ signature: string }>; access: object }
  services?: Array<{ key: string }>
  typeNames?: string[]
  referencedTypes?: Array<{ name: string; declaration: string }>
  note?: string
}

async function fixture(t: test.TestContext, profile: NonNullable<Parameters<typeof createDesktopRuntime>[0]>['profile'] = null) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-client-service-'))
  const client = new Context()
  let runtime: Awaited<ReturnType<typeof createDesktopRuntime>> | undefined
  let registry: ClientCordisInspectRegistry | undefined
  t.after(async () => { try { await registry?.dispose(); await client.fiber.dispose() } finally { try { await runtime?.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } } })
  runtime = await createDesktopRuntime({ rootDir, profile })
  // Both original registries share this in-process test carrier. Native tests
  // separately exercise the page and Gateway transport.
  const host = runtime.ctx.cordisInspect as unknown as CordisInspectRegistryService
  const agent = runtime.ctx.agent.native()
  let ready!: () => void
  const synchronized = new Promise<void>(resolve => { ready = resolve })
  registry = new ClientCordisInspectRegistry({
    async sync(providers) { host.syncClientManifest(providers); if (providers.length) ready() },
    async resolve(sessionId, requestId, resolution) {
      assert.equal(sessionId, agent.id)
      assert.equal(host.resolveClientQuery(agent, requestId, resolution).accepted, true)
    },
  })
  const active = registry
  runtime.ctx.on('cordis/inspect-query', request => active.query(request))
  runtime.ctx.on('cordis/inspect-query-resolved', ({ requestId }) => active.close(requestId))
  for (const provider of clientInspectProviders(client).filter(row => ['Service', 'Event'].includes(row.manifest.id))) registry.register(provider)
  await synchronized
  const query = async (input?: object, provider = 'Service') => {
    const result = await runtime!.ctx.tools.execute({ name: 'cordis_inspect_query', arguments: {
      platform: 'client', provider, method: provider === 'Service' ? 'listService' : 'listEvents', ...(input ? { input } : {}),
    }, agent, callId: ToolCallId(crypto.randomUUID()), signal: AbortSignal.timeout(2000) })
    assert.equal(result.isError, false, JSON.stringify({ input, result }))
    const text = result.content.filter(block => block.type === 'text').map(block => block.text).join('')
    assert.equal(runtime!.ctx.toolResultPruner.pruneContent(result.content), null, JSON.stringify(input))
    return { data: JSON.parse(text).data as ServiceResult, text }
  }
  return { ...runtime, query }
}

test('the slots member directory and selected registration type survive original Client routing and pruning', async t => {
  const f = await fixture(t)
  const { data: directory, text } = await f.query({ service: 'slots' })
  const source = SERVICE_API.find(row => row.key === 'slots')!
  assert.deepEqual(directory.service!.methods, source.methods.map(({ signature }) => ({ signature })))
  const member = source.methods.find(row => row.signature.includes('register:'))!.signature
  const detail = await f.query({ service: 'slots', member })
  assert.ok(detail.data.typeNames?.includes('SlotCore'))
  assert.equal(detail.data.referencedTypes, undefined)
  const exact = await f.query({ service: 'slots', member, type: 'SlotCore' })
  const original = queryServiceApi('slots', [{ ...source, methods: source.methods.filter(row => row.signature === member) }]) as ServiceResult
  assert.deepEqual(exact.data.service, original.service)
  assert.deepEqual(exact.data.referencedTypes, original.referencedTypes!.filter(row => row.name === 'SlotCore'))
  assert.match(exact.text, /register/)
  t.diagnostic(`Slots directory ${text.length}; registration member ${detail.text.length}; SlotCore declaration ${exact.text.length} characters.`)
})

test('every original Client service, member and type fits the original tool budget without dropping coding contracts', async t => {
  const f = await fixture(t)
  let queries = 0, largest = 0
  const query = async (input?: object) => {
    const result = await f.query(input)
    queries++; largest = Math.max(largest, result.text.length)
    return result.data
  }
  assert.deepEqual(await query(), queryServiceApi())
  for (const source of SERVICE_API) {
    const service = source.key
    const directory = await query({ service })
    assert.deepEqual(directory.service!.methods, source.methods.map(({ signature }) => ({ signature })))
    for (const method of source.methods) {
      const member = method.signature
      const detail = await query({ service, member })
      const original = queryServiceApi(service, [{ ...source, methods: source.methods.filter(row => row.signature === member) }]) as ServiceResult
      assert.deepEqual(detail.service, original.service, 'full access, parameter, return, failure and member documentation must remain original')
      assert.deepEqual(detail.typeNames, [...new Set(original.referencedTypes!.map(row => row.name))])
      for (const type of detail.typeNames!) {
        const exact = await query({ service, member, type })
        assert.deepEqual(exact.service, original.service)
        assert.deepEqual(exact.referencedTypes, original.referencedTypes!.filter(row => row.name === type))
      }
    }
  }
  for (const event of [undefined, ...EVENT_API.map(row => row.name)]) {
    assert.deepEqual((await f.query(event ? { event } : undefined, 'Event')).data, queryEventApi(event))
  }
  t.diagnostic(`${queries} Client service/member/type queries; largest rendered result ${largest} characters. Original Event queries unchanged.`)
})

test('missing Client catalog selectors settle with navigation instead of leaving the original query pending', async t => {
  const f = await fixture(t)
  for (const input of [{ service: 'absent' }, { service: 'slots', member: 'missing' },
    { service: 'slots', member: "declare readonly register: SlotCore['register']", type: 'absent' }]) {
    const { data } = await f.query(input)
    assert.equal(data.mode, 'missing')
    assert.ok(data.note)
  }
  for (const input of [{ member: 'missing' }, { type: 'SlotCore' }, { service: 'slots', type: 'SlotCore' }]) {
    const { data } = await f.query(input)
    assert.equal(data.mode, 'invalid')
    assert.ok(data.note)
  }
  assert.equal((await f.query({ service: 'slots' })).data.service?.key, 'slots', 'a failed selector must not block later queries')
})

test('a later Agent request retains the complete Client registration declaration after original session pruning', async t => {
  const model = await planningFixture()
  t.after(() => model.close())
  const f = await fixture(t, { provider: 'fixture', model: 'client-inspection-32k', endpoint: model.endpoint, contextWindow: 32768, maxTokens: 8192 })
  let phase = 0, callId = '', signature = '', exact = '', failure: unknown
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    const ask = (input: object) => { callId = planningTool(response, 'cordis_inspect_query', { platform: 'client', provider: 'Service', method: 'listService', input }) }
    try {
      if (phase++ === 0) { ask({ service: 'slots' }); return }
      const result = body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === callId)
      assert.ok(result)
      const text = String(result.content)
      const data = JSON.parse(text).data as ServiceResult
      if (phase === 2) {
        signature = data.service!.methods.find(row => row.signature.includes('register:'))!.signature
        ask({ service: 'slots', member: signature })
      } else if (phase === 3) {
        assert.ok(data.typeNames!.includes('SlotCore'))
        ask({ service: 'slots', member: signature, type: 'SlotCore' })
      } else { exact = text; planningReply(response, 'The registration declaration is available.') }
    } catch (error) { failure = error; planningReply(response, 'Preserve the failed Client lookup for inspection.') }
  })
  await f.ctx.agent.run('Discover Client registration and inspect the exact declaration before writing a view.')
  if (failure) throw failure
  assert.equal(phase, 4)
  assert.match(exact, /SlotCore/)
  f.ctx.toolResultPruner.pruneSession(f.ctx.agent.native().session)
  let retained = ''
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    retained = String(body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === callId)?.content ?? '')
    planningReply(response, 'The earlier declaration is retained.')
  })
  await f.ctx.agent.run('Continue using that exact Client registration declaration.')
  assert.equal(retained, exact)
  assert.doesNotMatch(retained, /tool result middle pruned/)
})
