import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createAppHost } from '../electron/app-host.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { seedConversationEvents } from '../../../packages/runtime/test/conversation-events-fixture.js'
import type { ConversationEventSearchPage } from '@rove/conversation-events/types'

test('authenticated remote Hosts serve complete event pages and cancel their original pending history reads', { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-event-http-')), workspace = join(root, 'workspace')
  const keys = ['ROVE_WORKSPACE', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_DEV', 'ROVE_MODEL', 'ROVE_API_KEY', 'ROVE_BASE_URL', 'SHELL'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  let client: RemoteHostClient | undefined
  try {
    const seeded = await seedConversationEvents(workspace)
    const hold = join(root, 'hold'), started = join(root, 'started'), cancelled = join(root, 'cancelled')
    await writeFile(join(root, 'probe.mjs'), `import { existsSync, writeFileSync } from 'node:fs';
export const inject = ['sessionQuery'];
export function apply(ctx) {
  const original = ctx.sessionQuery.observeSession.bind(ctx.sessionQuery);
  ctx.sessionQuery.observeSession = async (id, options) => {
    if (id === ${JSON.stringify(seeded.id)} && options?.projectionMode === 'none' && existsSync(${JSON.stringify(hold)})) await new Promise((resolve, reject) => {
      writeFileSync(${JSON.stringify(started)}, 'started');
      options.signal.addEventListener('abort', () => { writeFileSync(${JSON.stringify(cancelled)}, 'cancelled'); reject(options.signal.reason); }, { once: true });
    });
    return original(id, options);
  };
  ctx.effect(() => () => { ctx.sessionQuery.observeSession = original; });
}
`)
    const config = join(root, 'plugins.cordis.yml')
    await writeFile(config, '- id: event-http-probe\n  name: ./probe.mjs\n')
    for (const key of keys) delete process.env[key]
    Object.assign(process.env, { ROVE_WORKSPACE: workspace, ROVE_DATA_HOME: join(workspace, '.rove'), ROVE_SETTINGS_PATH: join(root, 'settings.json'), ROVE_PLUGIN_CONFIG: config, ROVE_MODEL: '', SHELL: '/bin/bash' })
    host = await createAppHost({ remote: { port: 0 } })
    assert.ok(host.remote)
    assert.equal((await fetch(`${host.remote.origin}/api/roveConversationEvents/search`, { method: 'POST', body: '{}' })).status, 401)
    client = await RemoteHostClient.connect(host.remote.loginUrl)
    const rpc = async (method: string, args: object, signal?: AbortSignal) => {
      const response = await client!.fetch(new Request(`http://rove/api/roveConversationEvents/${method}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal,
        body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method: `roveConversationEvents/${method}`, payload: { args } }),
      }))
      assert.equal(response.status, 200)
      const body = await response.json() as { result: { ok: boolean; value: unknown; error?: { message: string } } }
      assert.equal(body.result.ok, true, body.result.error?.message)
      return body.result.value
    }
    const first = await rpc('search', { request: { query: 'orchid archive', limit: 30 } }) as ConversationEventSearchPage
    assert.equal(first.items.length, 30)
    assert.ok(first.next)
    const next = await rpc('search', { request: { query: 'orchid archive', limit: 30, cursor: first.next } }) as ConversationEventSearchPage
    assert.equal(next.items.length, 5)
    assert.equal(new Set([...first.items, ...next.items].map(item => item.seq)).size, 35)
    const exact = await rpc('read', { sessionId: seeded.id, seq: seeded.events[34]!.seq })
    assert.deepEqual(JSON.parse(exact as string), seeded.events[34])
    await writeFile(hold, 'hold the original history observation')
    const controller = new AbortController()
    const pending = assert.rejects(rpc('read', { sessionId: seeded.id, seq: seeded.events[34]!.seq }, controller.signal), { name: 'AbortError' })
    const waitFor = async (file: string, content: string) => {
      const deadline = Date.now() + 5000
      while (await readFile(file, 'utf8').catch(() => '') !== content) {
        assert.ok(Date.now() < deadline, `Expected ${content}`)
        await delay(10)
      }
    }
    await waitFor(started, 'started')
    controller.abort(); await pending
    await waitFor(cancelled, 'cancelled')
    await rm(hold)
    assert.deepEqual(JSON.parse(await rpc('read', { sessionId: seeded.id, seq: seeded.events[34]!.seq }) as string), seeded.events[34])
  } finally {
    await host?.dispose()
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key] }
    await rm(root, { recursive: true, force: true })
  }
})
