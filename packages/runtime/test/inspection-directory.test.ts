import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { SERVICE_API } from '@deepseek-ai/dsh-tool-cordis/catalog'
import type {} from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import { createDesktopRuntime } from './desktop-runtime.js'
import { ROVE_SERVICE_API } from '../src/runtime-api.js'
import { planningFixture, planningReply, planningTool, planningCompaction } from '../../../tests/planning-fixture.js'
import z from '@deepseek-ai/schemastery'
import * as TerminalPreferences from '../../../apps/desktop/electron/terminal-preferences.js'

test('settings discovery uses live registrations, redacts secrets and retains the terminal schema through original pruning', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-inspection-settings-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const ctx = runtime.ctx
  await ctx.plugin(TerminalPreferences)
  const query = async (input?: object) => {
    const result = await ctx.tools.execute({ name: 'cordis_inspect_query', arguments: {
      platform: 'host', provider: 'RoveRuntime', method: 'settings', ...(input ? { input } : {}),
    }, agent: ctx.agent.native(), callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
    if (result.isError) throw new Error(result.error.message)
    assert.equal(ctx.toolResultPruner.pruneContent(result.content), null, 'the native settings query must remain complete for the model')
    const text = result.content.filter(block => block.type === 'text').map(block => block.text).join('')
    assert.doesNotMatch(text, /fixture-(base|user)-secret/)
    return JSON.parse(text).data
  }
  const owner = ctx.plugin({ inject: ['settings'], apply(ctx) {
    ctx.settings.register('inspection-settings', z.object({
      label: z.string().default('Example'), credential: z.string().role('secret'),
    }), { base: { label: 'Example', credential: 'fixture-base-secret' } })
  } })
  await owner
  await ctx.settings.update('inspection-settings', { credential: 'fixture-user-secret' })
  const directory = await query()
  assert.equal(directory.writable, ctx.settings.writable)
  assert.deepEqual(directory.namespaces.map((row: { ns: string }) => row.ns), ctx.settings.describe().map(row => row.ns))
  assert.ok(directory.namespaces.every((row: object) => !('value' in row) && !('schema' in row)))
  const selected = await query({ ns: 'inspection-settings' })
  const { schemaJson, ...values } = selected.namespace
  assert.deepEqual({ ...values, schema: JSON.parse(schemaJson) }, ctx.settings.describe({ redactSecrets: true }).find(row => row.ns === 'inspection-settings'))
  assert.ok(selected.namespace.secrets.length > 0)
  const terminal = (await query({ ns: 'rove-terminal' })).namespace
  assert.equal(terminal.value.fontSize, 13)
  assert.deepEqual(JSON.parse(terminal.schemaJson), ctx.settings.describe().find(row => row.ns === 'rove-terminal')!.schema)
  assert.ok(terminal.schemaJson.includes('selectionBackground'))
  await ctx.settings.mutate('rove-terminal', [{ op: 'set', path: ['fontSize'], value: 17 }], terminal.revision)
  const changed = (await query({ ns: 'rove-terminal' })).namespace
  assert.equal(changed.value.fontSize, 17)
  assert.ok(changed.revision > terminal.revision)
  await assert.rejects(ctx.settings.mutate('rove-terminal', [{ op: 'set', path: ['fontSize'], value: 18 }], terminal.revision), /changed since it was read/)
  await owner.dispose()
  assert.ok(!(await query()).namespaces.some((row: { ns: string }) => row.ns === 'inspection-settings'))
  await assert.rejects(query({ ns: 'inspection-settings' }), /not registered/)
  await assert.rejects(query({ ns: 'rove-terminal', ops: [] }), /input|additional|invalid|Unexpected/i)
})

test('the desktop service directory retains every live key through the original result pruner', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-inspection-directory-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const ctx = runtime.ctx
  const result = await ctx.tools.execute({ name: 'cordis_inspect_query', arguments: {
    platform: 'host', provider: 'RoveRuntime', method: 'services',
  }, agent: ctx.agent.native(), callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
  assert.ok(!result.isError)
  const rendered = result.content
  const retained = ctx.toolResultPruner.pruneContent(rendered) ?? rendered
  const text = retained.filter(block => block.type === 'text').map(block => block.text).join('')
  assert.doesNotMatch(text, /tool result middle pruned/, 'default discovery must fit the original result budget')
  const directory = JSON.parse(text).data.services as Array<{ key: string }>
  const keys = [...new Set(Object.getOwnPropertySymbols(ctx.reflect.store)
    .map(symbol => ctx.reflect.store[symbol]?.name).filter((name): name is string => Boolean(name)))].sort()
  assert.deepEqual(directory.map(row => row.key), keys)
  assert.ok(keys.includes('fs'))
  t.diagnostic(`All ${keys.length} live service keys retained in ${text.length} characters.`)
})

test('filesystem member discovery and readText documentation survive the original result pruner', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-inspection-members-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const ctx = runtime.ctx
  const query = async (member?: string, type?: string) => {
    const result = await ctx.tools.execute({ name: 'cordis_inspect_query', arguments: {
      platform: 'host', provider: 'RoveRuntime', method: 'services', input: { service: 'fs', ...(member ? { member } : {}), ...(type ? { type } : {}) },
    }, agent: ctx.agent.native(), callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
    assert.equal(result.isError, false)
    const retained = ctx.toolResultPruner.pruneContent(result.content) ?? result.content
    const text = retained.filter(block => block.type === 'text').map(block => block.text).join('')
    assert.doesNotMatch(text, /tool result middle pruned/)
    t.diagnostic(`${member ?? 'fs directory'}: ${text.length} characters`)
    return JSON.parse(text).data
  }
  const directory = await query()
  const source = SERVICE_API.find(service => service.key === 'fs')!
  assert.deepEqual(directory.service.methods.map((method: { signature: string }) => method.signature), source.methods.map(method => method.signature))
  const read = source.methods.find(method => method.signature.includes('readText('))!
  const member = await query(read.signature)
  assert.deepEqual(member.typeNames, ['Branded', 'FsTarget', 'FsTargetKey'])
  const exact = await query(read.signature, 'FsTarget')
  assert.deepEqual(exact.service.methods, [read])
  assert.match(JSON.stringify(exact.referencedTypes), /interface FsTarget/)
  assert.match(JSON.stringify(exact.referencedTypes), /FsTargetKey/)
  assert.doesNotMatch(JSON.stringify(exact.referencedTypes), /FsEditRequest/)
  assert.deepEqual(exact.service.access.hardDependency.inject, ['fs'])
})

test('an Agent retains the selected filesystem contract in a later model request after original pruning', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-inspection-model-'))
  const model = await planningFixture()
  let runtime: Awaited<ReturnType<typeof createDesktopRuntime>> | undefined
  t.after(async () => { try { await runtime?.dispose() } finally { await model.close(); await rm(rootDir, { recursive: true, force: true }) } })
  runtime = await createDesktopRuntime({ rootDir, profile: {
    provider: 'fixture', model: 'inspection-32k', endpoint: model.endpoint, contextWindow: 32768, maxTokens: 8192,
  } })
  let phase = 0, directoryKeys: string[] = [], exact = '', failure: unknown, callId = '', memberCall = ''
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    const query = (input?: object) => {
      callId = planningTool(response, 'cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'services', ...(input ? { input } : {}) })
    }
    try {
      if (phase++ === 0) { query(); return }
      const result = body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === callId)
      assert.ok(result, 'the model must receive this call, not an older inspection result')
      const text = String(result.content)
      if (phase === 2) {
        directoryKeys = JSON.parse(text).data.services.map((row: { key: string }) => row.key)
        assert.ok(directoryKeys.includes('fs'))
        query({ service: 'fs' })
      } else if (phase === 3) {
        const methods = JSON.parse(text).data.service.methods as Array<{ signature: string }>
        const member = methods.find(method => method.signature.includes('readText('))?.signature
        assert.ok(member)
        query({ service: 'fs', member })
        memberCall = callId
      } else if (phase === 4) {
        assert.ok(JSON.parse(text).data.typeNames.includes('FsTarget'))
        query({ service: 'fs', member: JSON.parse(text).data.service.methods[0].signature, type: 'FsTarget' })
        memberCall = callId
      } else {
        exact = text
        planningReply(response, 'The live filesystem read contract is available.')
      }
    } catch (error) { failure = error; planningReply(response, 'Discovery failed; preserve the received result.') }
  })
  await runtime.ctx.agent.run('Find the live filesystem service and inspect its text reading member.')
  if (failure) throw failure
  assert.equal(phase, 5)
  assert.match(exact, /readText\(target: FsTarget/)
  assert.match(exact, /interface FsTarget/)
  runtime.ctx.toolResultPruner.pruneSession(runtime.ctx.agent.native().session)
  let retained = ''
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    retained = String(body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === memberCall)?.content ?? '')
    planningReply(response, 'The earlier member documentation remains available.')
  })
  await runtime.ctx.agent.run('Continue using the filesystem read contract from the previous turn.')
  assert.equal(retained, exact, 'a later actual model request must retain the complete selected member')
  assert.doesNotMatch(retained, /tool result middle pruned/)
  assert.equal(runtime.ctx.dynamicModules.list().length, 0)
})

test('Rove member lookup includes its transitive types and rejects missing selectors', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-inspection-local-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const query = (input: object) => runtime.ctx.appTools.execute('cordis_inspect_query', {
    platform: 'host', provider: 'RoveRuntime', method: 'services', input,
  }) as Promise<{ data: { methods: Array<{ signature: string }>; types?: Array<{ name: string; declaration: string }>; typeNames?: string[] } }>
  const directory = (await query({ service: 'moduleViews' })).data
  assert.equal(directory.types, undefined)
  const member = directory.methods.find(method => method.signature.startsWith('publish('))!.signature
  const exact = (await query({ service: 'moduleViews', member, type: 'ModuleView' })).data
  assert.deepEqual(exact.methods.map(method => method.signature), [member])
  assert.ok(exact.types?.some(type => type.name === 'ModuleView'))
  assert.ok(!exact.types?.some(type => type.name === 'ModelProfile'))
  const terminal = (await query({ service: 'terminal', member: 'sessionInfo(id: string): TerminalInfo' })).data
  assert.ok(terminal.typeNames?.includes('TerminalInfo'))
  assert.ok(terminal.typeNames?.includes('TerminalDirectory'))
  assert.ok(terminal.typeNames?.includes('IntegratedShell'))
  await assert.rejects(query({ member }), /requires service/)
  await assert.rejects(query({ service: 'moduleViews', member: 'missing()' }), /available signatures/)
  await assert.rejects(query({ service: 'absent-service', member }), /not mounted/)
  await assert.rejects(query({ service: 'moduleViews', type: 'ModuleView' }), /requires service and member/)
  await assert.rejects(query({ service: 'moduleViews', member, type: 'ModelProfile' }), /No referenced type/)
  await assert.rejects(query({ service: 'moduleViews', member, offset: 0 }), /offset requires/)
  await assert.rejects(query({ service: 'moduleViews', offset: -1 }), /nonnegative safe integer/)
})

test('all currently mounted service member pages and individual type contracts fit the original result budget', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-inspection-all-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const ctx = runtime.ctx
  let queries = 0, largest = 0
  const query = async (input?: object) => {
    const result = await ctx.tools.execute({ name: 'cordis_inspect_query', arguments: {
      platform: 'host', provider: 'RoveRuntime', method: 'services', ...(input ? { input } : {}),
    }, agent: ctx.agent.native(), callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
    assert.equal(result.isError, false, JSON.stringify(input))
    const text = result.content.filter(block => block.type === 'text').map(block => block.text).join('')
    assert.equal(ctx.toolResultPruner.pruneContent(result.content), null, JSON.stringify(input))
    queries++; largest = Math.max(largest, text.length)
    return JSON.parse(text).data as {
      services: Array<{ key: string }>; typeNames?: string[]; methods?: Array<{ signature: string }>;
      service?: { methods: Array<{ signature: string }> }; nextOffset?: number;
      types?: Array<{ name: string; declaration?: string }>;
      referencedTypes?: Array<{ name: string; declaration?: string }>;
    }
  }
  for (const { key: service } of (await query()).services) {
    let offset = 0
    const signatures: string[] = []
    do {
      const page = await query({ service, offset })
      for (const { signature: member } of page.methods ?? page.service?.methods ?? []) {
        signatures.push(member)
        const detail = await query({ service, member })
        assert.deepEqual((detail.methods ?? detail.service?.methods)?.map(row => row.signature), [member])
        for (const type of detail.typeNames ?? []) {
          const declaration = await query({ service, member, type })
          const types = declaration.types ?? declaration.referencedTypes!
          assert.ok(types.length > 0)
          assert.ok(types.every(row => row.name === type && row.declaration))
          if (types.length > 1) t.diagnostic(`${service}: ${type} retains ${types.length} published declarations.`)
        }
      }
      if (page.nextOffset === undefined) break
      assert.ok(page.nextOffset > offset, 'a member page must advance')
      offset = page.nextOffset
    } while (true)
    if (service === 'modules') assert.deepEqual(signatures, ROVE_SERVICE_API.find(row => row.key === service)!.methods.map(method => method.signature))
  }
  t.diagnostic(`${queries} live API queries; largest original rendered result ${largest} characters.`)
})
