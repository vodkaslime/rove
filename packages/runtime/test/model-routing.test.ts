import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from './desktop-runtime.js'
import { modelRoute, type ModelCatalog, type ModelRouteProfile } from '../dist/model-profile.js'
import { respondCompletion } from '../../../tests/model-fixture.js'
import type {} from '../../../vendor/harness-agent-default-model/lib/types/index.js'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '../../../vendor/harness-settings/lib/types/index.js'
import type {} from '@deepseek-ai/dsh-compaction'

interface Request { model: string; messages: Array<{ role: string; content?: unknown }> }
const ids = ['model-11111111-1111-1111-1111-111111111111', 'model-22222222-2222-2222-2222-222222222222']
const reply = (response: ServerResponse, content: string) => respondCompletion(response, { choices: [{ message: { content } }] })
const call = (response: ServerResponse, name: string, args: object) => respondCompletion(response, {
  choices: [{ message: { content: null, tool_calls: [{ id: `call-${name}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }],
})

async function fixture(t: test.TestContext, handler?: (route: number, body: Request, response: ServerResponse) => void) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-model-routing-'))
  const requests: Array<{ route: number; body: Request; authorization: string | undefined }> = []
  const servers = [0, 1].map(route => createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk
    const body = JSON.parse(text) as Request
    requests.push({ route, body, authorization: request.headers.authorization })
    if (handler) handler(route, body, response)
    else reply(response, JSON.stringify(body.messages).includes('compaction engine') ? 'Preserve the route requirement.' : `Response from route ${route}.`)
  }))
  await Promise.all(servers.map(server => new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))))
  const profiles: ModelRouteProfile[] = servers.map((server, index) => {
    const address = server.address(); assert.ok(address && typeof address === 'object')
    return { id: ids[index]!, name: `Endpoint ${index}`, credentialRequired: true,
      profile: { provider: 'Same label', model: 'same-model-id', endpoint: `http://127.0.0.1:${address.port}`, apiKey: `route-secret-${index}`, contextWindow: 10000 } }
  })
  let runtime = await createDesktopRuntime({ rootDir, profile: null, deferSessionStart: true })
  const configure = async (selected: number, entries = profiles) => {
    const catalog: ModelCatalog = { profiles: entries, selectedId: profiles[selected]!.id }
    await runtime.ctx.model.configure(profiles[selected]!.profile, catalog)
    await runtime.ctx.agentDefaultModel.saveSelection(runtime.ctx.model.selection()!)
  }
  await configure(0)
  t.after(async () => {
    await runtime.dispose()
    await Promise.all(servers.map(server => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()) })))
    await rm(rootDir, { recursive: true, force: true })
  })
  return { rootDir, profiles, requests, configure, get diagnostics() { return runtime.diagnostics.read() }, get ctx() { return runtime.ctx },
    start: () => runtime.startSession(),
    async restart(id: string, selected = 1) {
      await runtime.dispose()
      runtime = await createDesktopRuntime({ rootDir, profile: null, deferSessionStart: true, resumeSessionId: id })
      await configure(selected)
      await runtime.startSession()
    },
  }
}

test('saved routes with identical model IDs retain their endpoints, keys and canonical selections across switching and restart', async t => {
  const f = await fixture(t); await f.start()
  const first = f.ctx.agent.native().id
  await f.ctx.agent.run('Remember the first endpoint.')
  await f.configure(1)
  const second = await f.ctx.agent.select()
  await f.ctx.agent.run('Use the second endpoint.')
  await f.ctx.agent.select(first)
  await f.ctx.agent.run('Keep the first endpoint despite the new default.')
  assert.deepEqual(f.requests.map(request => request.route), [0, 1, 0])
  assert.deepEqual(f.requests.map(request => request.authorization), ['Bearer route-secret-0', 'Bearer route-secret-1', 'Bearer route-secret-0'])
  assert.equal(f.ctx.agent.native().session.requestHeader()?.config.provider, modelRoute(ids[0]!))
  await f.restart(first)
  await f.ctx.agent.run('Continue after restart.')
  assert.equal(f.requests.at(-1)!.route, 0)
  await f.ctx.sessionController.selectModel({ sessionId: f.ctx.agent.native().id, provider: modelRoute(ids[1]!), model: 'same-model-id' })
  await f.restart(first)
  await f.ctx.agent.run('Use the pending selection saved before restart.')
  assert.equal(f.requests.at(-1)!.route, 1)
  assert.match(JSON.stringify(f.requests.at(-1)!.body.messages), /model changed/)
  await f.ctx.agent.select(second)
  assert.equal(f.ctx.agent.native().session.requestHeader()?.config.provider, modelRoute(ids[1]!))
  assert.doesNotMatch(JSON.stringify(f.ctx.settings.describe()), /route-secret/)
  assert.doesNotMatch(JSON.stringify(f.ctx.agent.native().session.snapshotEvents()), /route-secret/)
  assert.deepEqual((await f.ctx.sessionController.modelCatalog()).groups.map(group => group.id).sort(), profilesRoutes())
  f.ctx.logger.warn('Fixture multi-route redaction: %s %s', 'route-secret-0', 'route-secret-1')
  assert.match(JSON.stringify(f.diagnostics), /Fixture multi-route redaction/)
  assert.doesNotMatch(JSON.stringify(f.diagnostics), /route-secret/)
})

function profilesRoutes() { return ids.map(modelRoute).sort() }

test('manual compaction retains the history route after another model becomes the default', async t => {
  const f = await fixture(t); await f.start()
  await f.ctx.agent.run('Retain these requirements. '.repeat(700))
  const first = f.ctx.agent.native().id
  await f.configure(1)
  await f.restart(first)
  const result = await f.ctx.agent.run('/compact')
  assert.match(result.text, /Compacted/)
  assert.equal(f.requests.at(-1)!.route, 0)
  assert.match(JSON.stringify(f.requests.at(-1)!.body.messages), /compaction engine/)
  const summary = f.ctx.agent.native().session.snapshotEvents().find(event => event.type === 'compaction/summary')
  assert.ok(summary)
  await f.ctx.agent.run('Continue the compacted session.')
  assert.equal(f.requests.at(-1)!.route, 0)
})

test('removed routes and unavailable saved credentials fail without using another endpoint or an ambient key, and can be repaired', async t => {
  const f = await fixture(t); await f.start()
  await f.ctx.agent.run('Use the first endpoint.')
  await f.configure(1, [f.profiles[1]!])
  await assert.rejects(f.ctx.agent.run('The removed route must fail.'))
  assert.equal(f.requests.length, 1)
  await f.configure(1, [{ ...f.profiles[0]!, profile: { ...f.profiles[0]!.profile, apiKey: undefined } }, f.profiles[1]!])
  await assert.rejects(f.ctx.agent.run('The locked key must fail.'), /credential/)
  assert.equal(f.requests.length, 1)
  await f.configure(1)
  await f.ctx.agent.run('Use the repaired original endpoint.')
  assert.equal(f.requests.at(-1)!.route, 0)
  assert.equal(f.requests.at(-1)!.authorization, 'Bearer route-secret-0')
})

test('original Subagent settings authorize new-session routes while existing sessions retain their recorded policy', async t => {
  let delegated = false
  const f = await fixture(t, (route, body, response) => {
    if (route === 1) return reply(response, 'Child ran on the permitted endpoint.')
    if (!delegated && JSON.stringify(body.messages).includes('DELEGATE_ALLOWED')) {
      delegated = true
      call(response, 'subagent', { description: 'Check permitted endpoint', prompt: 'CHILD_ROUTE_TASK', run_in_background: false, provider: modelRoute(ids[1]!), model: 'same-model-id' })
    } else reply(response, 'Parent completed on its own endpoint.')
  })
  await f.start()
  const original = f.ctx.agent.native().id
  assert.equal(f.ctx.tools.get('list_subagent_models', f.ctx.agent.native()), undefined)
  await f.ctx.settings.replace('subagent-model-selection', { enabled: true, allowedModels: [{ provider: modelRoute(ids[1]!), model: 'same-model-id' }] })
  assert.equal(f.ctx.tools.get('list_subagent_models', f.ctx.agent.native()), undefined)
  const selected = await f.ctx.agent.select()
  assert.ok(f.ctx.tools.get('list_subagent_models', f.ctx.agent.native()))
  await f.ctx.agent.run('DELEGATE_ALLOWED')
  assert.deepEqual(f.requests.map(request => request.route), [0, 1, 0])
  const events = f.ctx.agent.native().session.snapshotEvents()
  assert.ok(events.some(event => event.type === 'tool/result' && JSON.stringify(event).includes('Child ran on the permitted endpoint.')))
  await f.ctx.settings.replace('subagent-model-selection', { enabled: false, allowedModels: [] })
  await f.restart(selected)
  assert.ok(f.ctx.tools.get('list_subagent_models', f.ctx.agent.native()))
  await f.ctx.agent.select(original)
  assert.equal(f.ctx.tools.get('list_subagent_models', f.ctx.agent.native()), undefined)
  await f.ctx.agent.select()
  assert.equal(f.ctx.tools.get('list_subagent_models', f.ctx.agent.native()), undefined)
})
