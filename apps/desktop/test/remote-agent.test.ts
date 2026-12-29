import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ServerResponse } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import type { DynamicPlugin, ModuleView } from '@rove/runtime'
import { createAppHost } from '../electron/app-host.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { planningFixture, planningReply, planningTool } from '../../../tests/planning-fixture.js'

test('an Agent continues creating a Host plugin across desktop disconnection without resubmission', { timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-agent-'))
  const model = await planningFixture()
  const keys = ['ROVE_WORKSPACE', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  for (const key of keys) delete process.env[key]
  Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_DATA_HOME: join(root, 'data'), ROVE_SETTINGS_PATH: join(root, 'data/settings.json') })
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  let client: RemoteHostClient | undefined
  let held: ServerResponse | undefined
  const page = { windowId: 'remote-agent-window', pageId: 'remote-agent-page' }
  const invoke = async <T = unknown>(channel: string, ...args: unknown[]): Promise<T> => {
    const response = await client!.fetch(new Request('http://rove/invoke', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args, client: page }),
    }))
    const body = await response.json() as { result: T; error?: string }
    if (!response.ok) throw new Error(body.error)
    return body.result
  }
  const until = async (condition: () => Promise<boolean> | boolean) => {
    const deadline = Date.now() + 10000
    while (!await condition()) { assert.ok(Date.now() < deadline, 'Expected the remote Agent to settle'); await delay(10) }
  }
  try {
    host = await createAppHost({ remote: { port: 0 } })
    client = await RemoteHostClient.connect(host.remote!.loginUrl)
    const instanceId = client.info.instanceId
    assert.equal(model.allRequests.length, 0, 'Connecting only identifies the Host; it does not initialize or wake an Agent')
    await invoke('rove:client:boot')
    await invoke('rove:model:configure', { provider: 'fixture', model: 'remote-agent', endpoint: model.endpoint })
    const sessionId = await invoke<string>('rove:sessions:current')
    const initial = await invoke<{ plugins: DynamicPlugin[] }>('rove:state')
    const initialPluginIds = new Set(initial.plugins.map(plugin => plugin.pluginId))
    const createdPlugins = (plugins: DynamicPlugin[]) => plugins.filter(plugin => !initialPluginIds.has(plugin.pluginId))
    model.respond((_body, response) => {
      if (model.requests.length === 1) planningTool(response, 'cordis_define', {
        plugin: { kind: 'new', idPrefix: 'remote' }, name: 'remote-work', purpose: 'A capability created by a remote Agent', code: {
          host: `return { inject: ['moduleViews'], apply(ctx) {
            ctx.moduleViews.publish({ module: 'remote-work', title: 'Remote work', text: 'Created across a connection interruption', values: {} });
            ctx.effect(() => () => ctx.moduleViews.remove('remote-work'));
          } }`,
        },
      })
      else if (model.requests.length === 2) held = response
      else planningReply(response, 'The remote capability is running.')
    })
    const interrupted = assert.rejects(invoke('rove:agent', 'Create and run a workspace capability.', sessionId), { name: 'AbortError' })
    await until(() => held !== undefined)
    const state = await invoke<{ agentBusy: boolean; plugins: DynamicPlugin[] }>('rove:state')
    assert.equal(state.agentBusy, true)
    const created = createdPlugins(state.plugins)
    assert.equal(created.length, 1, 'The Agent creates exactly one new plugin alongside the installed modules')
    const plugin = created[0]!
    assert.equal(plugin.sessionId, sessionId)
    assert.equal(plugin.workspaceRoot, root)
    const definition = { pluginId: plugin.pluginId, packageId: plugin.packageId }
    const toolResult = model.requests[1]!.messages.filter(row => row.role === 'tool').at(-1)!
    assert.ok(String(toolResult.content).includes(`Defined ${definition.pluginId}/${definition.packageId}`))
    client.disconnect()
    await interrupted

    client = await RemoteHostClient.connect(host.remote!.loginUrl)
    assert.equal(client.info.instanceId, instanceId)
    assert.equal((await invoke<{ agentBusy: boolean }>('rove:state')).agentBusy, true)
    assert.equal(held!.destroyed, false, 'The remote model request belongs to its Agent, not the disconnected desktop')
    planningTool(held!, 'cordis_run', { ...definition, mode: 'run' }); held = undefined
    await until(async () => !(await invoke<{ agentBusy: boolean }>('rove:state')).agentBusy)
    const completed = await invoke<{ agent: { phase: string }; plugins: DynamicPlugin[]; views: ModuleView[]; events: Array<{ type: string; data: { text?: string } }> }>('rove:state')
    assert.equal(completed.agent.phase, 'completed')
    const resumed = createdPlugins(completed.plugins)
    assert.equal(resumed.length, 1, 'Reconnecting must not create another plugin')
    assert.equal(resumed[0]!.pluginId, plugin.pluginId)
    assert.equal(resumed[0]!.sessionId, sessionId)
    assert.equal(resumed[0]!.latestRun?.status, 'running')
    assert.ok(completed.views.some(view => view.text === 'Created across a connection interruption'))
    assert.equal(completed.events.filter(event => event.type === 'user/message' && event.data.text === 'Create and run a workspace capability.').length, 1)
    assert.equal(model.requests.length, 3)
    await invoke('rove:plugin:stop', plugin.pluginId)
    assert.ok(!(await invoke<{ views: ModuleView[] }>('rove:state')).views.some(view => view.module === 'remote-work'))
    await invoke('rove:release-page')
    await invoke('rove:close-window', page.windowId)
  } finally {
    held?.destroy()
    client?.disconnect()
    try { await host?.dispose() }
    finally {
      await model.close()
      for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key] }
      await rm(root, { recursive: true, force: true })
    }
  }
})
