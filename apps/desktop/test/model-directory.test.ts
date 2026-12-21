import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { modelRoute, type ModelCatalog } from '@rove/runtime/model-profile'
import { createAppHost } from '../electron/app-host.js'
import { planningFixture, planningReply } from '../../../tests/planning-fixture.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-native-model-directory-'))
  const model = await planningFixture()
  const keys = ['ROVE_WORKSPACE', 'ROVE_SETTINGS_PATH', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_PROFILE'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  for (const key of keys) delete process.env[key]
  Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: join(root, 'settings.json') })
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  t.after(async () => {
    try { await host?.dispose() } finally {
      for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key] }
      await model.close(); await rm(root, { recursive: true, force: true })
    }
  })
  const id = 'model-10000000-0000-4000-8000-000000000001'
  const profile = { provider: 'fixture', model: 'directory', endpoint: model.endpoint }
  const catalog: ModelCatalog = { profiles: [{ id, name: 'Saved endpoint', profile, credentialRequired: false }] }
  const invoke = async <T = any>(channel: string, ...args: unknown[]): Promise<T> => {
    const response = await host!.fetch(new Request('http://rove/invoke', { method: 'POST', body: JSON.stringify({ channel, args }) }))
    const body = await response.json() as { result: T; error?: string }
    if (!response.ok) throw new Error(body.error)
    return body.result
  }
  return { model, profile, catalog, id, invoke,
    async close() { await host?.dispose(); host = undefined },
    async open(sessionId?: string) {
      if (sessionId) process.env.ROVE_SESSION_ID = sessionId
      else delete process.env.ROVE_SESSION_ID
      host = await createAppHost()
    },
    async choose(sessionId: string) {
      const method = 'session/selectModel', rpcId = crypto.randomUUID()
      const result = await invoke('rove:remote:request', rpcId, `/api/${method}`, { type: 'client-request', rpcId, method,
        payload: { args: { request: { sessionId, provider: modelRoute(id), model: profile.model } } } })
      assert.equal(result.result.ok, true, JSON.stringify(result))
    },
  }
}

test('native input uses the original session route without a native default and never creates a preview response', { timeout: 20000 }, async t => {
  const f = await fixture(t)
  await f.open()
  await f.invoke('rove:model:configure', null)
  const initialModules = (await f.invoke('rove:state')).modules
  await assert.rejects(f.invoke('rove:agent', 'create a module named fabricated-note for my notes'), /no adapter registered/)
  assert.deepEqual((await f.invoke('rove:state')).modules, initialModules)
  assert.equal(f.model.requests.length, 0)
  await f.invoke('rove:model:configure', null, f.catalog, false)
  const first = (await f.invoke('rove:state')).sessionId
  await f.choose(first)
  const result = await f.invoke('rove:agent', 'Use the saved endpoint selected through the original Session controller.')
  assert.equal(result.mode, 'model')
  assert.equal(result.provider, modelRoute(f.id))
  await f.invoke('rove:model:configure', null, f.catalog, true)
  const count = f.model.requests.length
  assert.equal((await f.invoke('rove:agent', 'Keep the current conversation model after clearing the default.')).mode, 'model')
  assert.equal(f.model.requests.length, count + 1)
  const fresh = await f.invoke('rove:sessions:select')
  await assert.rejects(f.invoke('rove:agent', 'A new conversation needs an explicit model.'), /no adapter registered/)
  assert.equal(f.model.requests.length, count + 1)
  await f.choose(fresh)
  assert.equal((await f.invoke('rove:agent', 'The original selector repairs the new conversation.')).mode, 'model')
})

test('clearing the native default preserves a saved conversation reminder through a cold restart', { timeout: 20000 }, async t => {
  const f = await fixture(t)
  await f.open()
  await f.invoke('rove:model:configure', f.profile, { ...f.catalog, selectedId: f.id })
  const session = (await f.invoke('rove:state')).sessionId
  f.model.call('schedule_create', { prompt: 'Use this conversation endpoint after restart', after_seconds: 3 })
  await f.invoke('rove:agent', 'Create the reminder.')
  const reminder = JSON.parse(String(f.model.requests.at(-1)!.messages.findLast(message => message.role === 'tool')!.content))
  assert.ok(reminder.scheduledAt)
  await f.invoke('rove:model:configure', null, f.catalog, true)
  await f.close()
  const before = f.model.requests.length
  await delay(Math.max(0, Date.parse(reminder.scheduledAt) - Date.now()) + 50)
  f.model.respond((_body, response) => planningReply(response, 'The reminder kept its conversation model.'))
  await f.open(session)
  await f.invoke('rove:model:configure', null, f.catalog, false)
  const deadline = Date.now() + 5000
  while (f.model.requests.length === before || (await f.invoke('rove:state')).agentBusy) {
    assert.ok(Date.now() < deadline, 'the original reminder should run through its retained saved route')
    await delay(10)
  }
  assert.equal(f.model.requests.length, before + 1)
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /\[SCHEDULE REMINDER\]/)
  assert.equal((await f.invoke('rove:state')).agent.phase, 'completed')
  await f.invoke('rove:sessions:select')
  await assert.rejects(f.invoke('rove:agent', 'The default remains cleared after restart.'), /no adapter registered/)
  assert.equal(f.model.requests.length, before + 1)
})
