import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createRoveRuntime } from '@rove/runtime'
import { createAppHost } from '../electron/app-host.js'

test('native history reopens protocol session identities using original filesystem encoding', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-protocol-history-'))
  const id = SessionId('../external:session')
  const previous = { ROVE_WORKSPACE: process.env.ROVE_WORKSPACE, ROVE_SETTINGS_PATH: process.env.ROVE_SETTINGS_PATH, ROVE_SESSION_ID: process.env.ROVE_SESSION_ID }
  let runtime: Awaited<ReturnType<typeof createRoveRuntime>> | undefined
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  try {
    runtime = await createRoveRuntime({ rootDir: root, profile: null, deferSessionStart: true })
    const handle = await runtime.ctx.agents.create({ sessionId: id, meta: { cwd: root, agentPreset: 'rove' },
      setup: async ctx => { await runtime!.ctx.agentPresets.mount(ctx, 'rove') },
    })
    await runtime.ctx.sessions.flush(handle.agent.session)
    await handle.dispose()
    await runtime.dispose(); runtime = undefined
    Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: join(root, 'settings.json') })
    delete process.env.ROVE_SESSION_ID
    host = await createAppHost()
    const invoke = async (channel: string, ...args: unknown[]) => {
      const response = await host!.fetch(new Request('http://rove/invoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args }) }))
      const body = await response.json() as { result: unknown; error?: string }
      assert.equal(response.ok, true, body.error)
      return body.result
    }
    await invoke('rove:model:configure', null)
    assert.equal(await invoke('rove:sessions:select', id), id)
    await invoke('rove:sessions:rename', id, 'External automation')
    assert.match(JSON.stringify(await invoke('rove:sessions:list')), /External automation/)
    const files = await readdir(join(root, '.rove/sessions'))
    assert.ok(files.includes('..~002Fexternal~003Asession.jsonl'))
    assert.ok(!files.some(name => name.includes(':')))
    await host.dispose(); host = undefined
    process.env.ROVE_SESSION_ID = id
    host = await createAppHost()
    await invoke('rove:model:configure', null)
    assert.match(JSON.stringify(await invoke('rove:sessions:list')), /External automation/)
  } finally {
    await host?.dispose(); await runtime?.dispose()
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await rm(root, { recursive: true, force: true })
  }
})
