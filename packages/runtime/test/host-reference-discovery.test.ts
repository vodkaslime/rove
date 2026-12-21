import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import type {} from '@deepseek-ai/dsh-fs'
import { SERVICE_API, EVENT_API, queryServiceApi, queryEventApi } from '@deepseek-ai/dsh-tool-cordis/catalog'
import { createDesktopRuntime } from './desktop-runtime.js'
import { planningFixture, planningReply, planningTool, planningCompaction } from '../../../tests/planning-fixture.js'

interface ReferenceResult {
  mode: string
  services?: Array<{ key: string }>
  service?: { key: string; description: string; access: object; methods: Array<{ signature: string }> }
  events?: Array<{ name: string; mode: string }>
  event?: object
  total?: number
  offset?: number
  nextOffset?: number
  typeNames?: string[]
  referencedTypes?: Array<{ name: string; declaration: string }>
}

async function fixture(t: TestContext, profile: NonNullable<Parameters<typeof createDesktopRuntime>[0]>['profile'] = null) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-host-reference-'))
  const runtime = await createDesktopRuntime({ rootDir, profile })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  let queries = 0, largest = 0
  const query = async (provider: 'Service' | 'Event', input?: object) => {
    const result = await runtime.ctx.tools.execute({ name: 'cordis_inspect_query', arguments: {
      platform: 'host', provider, method: provider === 'Service' ? 'listService' : 'listEvents', ...(input ? { input } : {}),
    }, agent: runtime.ctx.agent.native(), callId: ToolCallId(crypto.randomUUID()), signal: AbortSignal.timeout(2000) })
    assert.equal(result.isError, false, JSON.stringify(result))
    const text = result.content.filter(block => block.type === 'text').map(block => block.text).join('')
    assert.equal(runtime.ctx.toolResultPruner.pruneContent(result.content), null,
      `Host ${provider} ${JSON.stringify(input)} must retain its complete output (${text.length} characters)`)
    queries++; largest = Math.max(largest, text.length)
    return { data: JSON.parse(text).data as ReferenceResult, text }
  }
  t.after(() => t.diagnostic(`${queries} original Host reference queries; largest result ${largest} characters.`))
  return { ...runtime, rootDir, query }
}

test('Host reference directories retain all service and event names through the original pruner', async t => {
  const f = await fixture(t)
  for (const provider of ['Service', 'Event'] as const) {
    const expected = provider === 'Service' ? SERVICE_API.map(row => row.key) : EVENT_API.filter(row => !row.name.startsWith('cordis/')).map(row => row.name)
    const names: string[] = []
    let offset: number | undefined
    do {
      const { data } = await f.query(provider, offset === undefined ? undefined : { offset })
      assert.equal(data.total, expected.length)
      const rows = provider === 'Service' ? data.services!.map(row => row.key) : data.events!.map(row => row.name)
      assert.ok(rows.length <= 20)
      names.push(...rows)
      if (data.nextOffset !== undefined) assert.ok(data.nextOffset > (offset ?? 0))
      offset = data.nextOffset
    } while (offset !== undefined)
    assert.deepEqual(names, expected)
    if (provider === 'Service') assert.ok(names.includes('fs'))
    const past = await f.query(provider, { offset: expected.length })
    assert.deepEqual(provider === 'Service' ? past.data.services : past.data.events, [])
    assert.equal(past.data.nextOffset, undefined)
  }
})

test('all original Host members, events and referenced declarations remain complete within the original budget', async t => {
  const f = await fixture(t)
  for (const entry of SERVICE_API) {
    const service = entry.key, signatures: string[] = []
    let offset: number | undefined
    do {
      const { data } = await f.query('Service', { service, ...(offset === undefined ? {} : { offset }) })
      assert.equal(data.total, entry.methods.length)
      assert.ok(data.service!.methods.length <= 20)
      signatures.push(...data.service!.methods.map(row => row.signature))
      offset = data.nextOffset
    } while (offset !== undefined)
    assert.deepEqual(signatures, entry.methods.map(row => row.signature))
    for (const member of new Set(signatures)) {
      const original = queryServiceApi(service, [{ ...entry, methods: entry.methods.filter(row => row.signature === member) }]) as ReferenceResult
      const { data } = await f.query('Service', { service, member })
      assert.deepEqual(data.service, original.service)
      assert.deepEqual(data.typeNames, [...new Set(original.referencedTypes!.map(row => row.name))])
      assert.equal(data.referencedTypes, undefined)
      for (const type of data.typeNames!) {
        const exact = await f.query('Service', { service, member, type })
        assert.deepEqual(exact.data.referencedTypes, original.referencedTypes!.filter(row => row.name === type))
      }
    }
  }
  for (const entry of EVENT_API.filter(row => !row.name.startsWith('cordis/'))) {
    const original = queryEventApi(entry.name) as ReferenceResult
    const { data } = await f.query('Event', { event: entry.name })
    assert.deepEqual(data.event, original.event)
    assert.deepEqual(data.typeNames, [...new Set(original.referencedTypes!.map(row => row.name))])
    assert.equal(data.referencedTypes, undefined)
    for (const type of data.typeNames!) {
      const exact = await f.query('Event', { event: entry.name, type })
      assert.deepEqual(exact.data.referencedTypes, original.referencedTypes!.filter(row => row.name === type))
    }
  }
})

test('Host reference selectors reject ambiguous inputs and preserve later valid queries', async t => {
  const f = await fixture(t)
  const read = SERVICE_API.find(row => row.key === 'fs')!.methods.find(row => row.signature.includes('readText('))!.signature
  for (const provider of ['Service', 'Event']) {
    const inputs = provider === 'Service'
      ? [{ member: read }, { type: 'FsTarget' }, { service: 'fs', type: 'FsTarget' }, { service: 'missing' },
        { service: 'fs', member: 'missing' }, { service: 'fs', member: read, offset: 0 }, { service: 'fs', member: read, type: 'missing' }]
      : [{ type: 'Session' }, { event: 'missing' }, { event: 'session/created', offset: 0 }, { event: 'session/created', type: 'missing' }]
    for (const input of [...inputs, { offset: -1 }, { offset: 0.5 }, { offset: '1' }, { unknown: true }]) {
      await assert.rejects(f.ctx.appTools.execute('cordis_inspect_query', {
        platform: 'host', provider, method: provider === 'Service' ? 'listService' : 'listEvents', input,
      }))
    }
  }
  assert.equal((await f.query('Service', { service: 'fs', member: read })).data.service?.key, 'fs')
})

test('an Agent discovers Host readText and receives the complete contract in subsequent requests', async t => {
  const model = await planningFixture()
  t.after(() => model.close())
  const f = await fixture(t, { provider: 'fixture', model: 'host-reference-32k', endpoint: model.endpoint, contextWindow: 32768, maxTokens: 8192 })
  const proof = crypto.randomUUID()
  await writeFile(join(f.rootDir, 'proof.txt'), proof)
  let phase = 0, callId = '', member = '', exactCall = '', exactText = '', failure: unknown
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    const ask = (input: object) => { callId = planningTool(response, 'cordis_inspect_query', { platform: 'host', provider: 'Service', method: 'listService', input }) }
    try {
      if (phase++ === 0) { ask({ service: 'fs' }); return }
      const result = body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === callId)
      assert.ok(result)
      const text = String(result.content)
      assert.doesNotMatch(text, /tool result middle pruned/)
      const data = JSON.parse(text).data as ReferenceResult
      if (phase === 2) {
        member = data.service!.methods.find(row => row.signature.includes('readText('))!.signature
        ask({ service: 'fs', member }); exactCall = callId
      } else if (phase === 3) {
        exactText = text
        assert.ok(data.typeNames!.includes('FsTarget'))
        ask({ service: 'fs', member, type: 'FsTarget' })
      } else {
        assert.ok(data.referencedTypes!.some(row => row.name === 'FsTarget'))
        planningReply(response, 'The exact filesystem member and target declaration are available.')
      }
    } catch (error) { failure = error; planningReply(response, 'Preserve the failed Host inspection.') }
  })
  await f.ctx.agent.run('Discover the Host filesystem read contract.')
  if (failure) throw failure
  assert.equal(phase, 4)
  assert.equal(await f.ctx.fs.readText(await f.ctx.fs.resolve('proof.txt')), proof)
  f.ctx.toolResultPruner.pruneSession(f.ctx.agent.native().session)
  let retained = ''
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    retained = String(body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === exactCall)?.content ?? '')
    planningReply(response, 'The exact read contract is still available.')
  })
  await f.ctx.agent.run('Continue using the inspected readText contract.')
  assert.equal(retained, exactText)
})
