import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import FileSettingsProvider from '@deepseek-ai/dsh-settings-file'
import { workspaceModules } from '../electron/workspace-modules.js'
import { createAppHost } from '../electron/app-host.js'
import type { NativeClientAddress } from '../electron/client-address.js'
import { terminalAllocationFixture } from '../../../tests/terminal-allocation-fixture.js'

test('Terminal choices survive restart and are isolated by project and desktop profile', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-module-preferences-'))
  const contexts: Context[] = []
  t.after(async () => { for (const ctx of contexts) await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  const open = async () => {
    const ctx = new Context(); contexts.push(ctx)
    await ctx.plugin(FileSettingsProvider, { path: join(root, 'settings.json'), watch: false })
    return { ctx, modules: await workspaceModules(ctx) }
  }
  let { ctx, modules } = await open()
  assert.equal(modules.read('/a', 'first').enabled, true)
  await Promise.all([modules.setTerminal('/a', false, 'first'), modules.setTerminal('/b', false, 'second')])
  assert.equal(modules.read('/a', 'first').enabled, false)
  assert.equal(modules.read('/b', 'first').enabled, true)
  assert.equal(modules.read('/a', 'second').enabled, true)
  assert.equal(modules.read('/b', 'second').enabled, false)
  await assert.rejects(modules.setTerminal('/a', 'false', 'first'), /whether Terminal is enabled/)
  await ctx.fiber.dispose()
  ;({ ctx, modules } = await open())
  assert.equal(modules.read('/a', 'first').enabled, false)
  await modules.setTerminal('/a', true, 'first')
  assert.equal(modules.read('/a', 'first').enabled, true)
  assert.equal(modules.read('/b', 'second').enabled, false)
})

test('disable closes ready and pending Terminal sessions, rejects new allocation and retains another project', { timeout: 30000, skip: process.platform === 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-disable-'))
  const gate = await terminalAllocationFixture(root)
  const other = join(root, 'other'); await mkdir(other)
  const environment = { ROVE_WORKSPACE: root, ROVE_PLUGIN_CONFIG: gate.config, ROVE_SETTINGS_PATH: join(root, 'settings.json'), SHELL: '/bin/bash' }
  const previous = Object.fromEntries(Object.keys(environment).map(key => [key, process.env[key]]))
  Object.assign(process.env, environment)
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  const until = async (path: string) => {
    const end = Date.now() + 5000
    while (await readFile(path, 'utf8').catch(() => '') === '') { assert.ok(Date.now() < end, `Expected ${path}`); await delay(10) }
  }
  try {
    host = await createAppHost()
    const invokeFor = async <T = unknown>(client: NativeClientAddress | undefined, channel: string, ...args: unknown[]): Promise<T> => {
      const response = await host!.fetch(new Request('http://rove/invoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client, channel, args }) }))
      const body = await response.json() as { result: T; error?: string }
      if (body.error) throw new Error(body.error)
      assert.equal(response.status, 200)
      return body.result
    }
    const invoke = <T = unknown>(channel: string, ...args: unknown[]) => invokeFor<T>(undefined, channel, ...args)
    const create = (id: string, workspace = root) => invoke('rove:terminal:create', id, id, { tabId: id, restore: false, workspace })
    await create('first'); await create('other', other)
    await invoke('rove:terminal:write', { id: 'first', value: 'printf "%s" "$$" > first.pid\n' })
    await until(join(root, 'first.pid'))
    const pid = Number(await readFile(join(root, 'first.pid'), 'utf8'))
    await writeFile(gate.allocation, 'hold')
    const pending = assert.rejects(create('pending'), /closed during startup/)
    await until(gate.allocation + '.entered')
    await invoke('rove:terminal:module-set', root, false)
    await pending
    assert.deepEqual(await invoke('rove:terminal:list', root), [])
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    assert.equal((await invoke<Array<{ id: string }>>('rove:terminal:list', other))[0]?.id, 'other')
    await assert.rejects(create('blocked'), /Terminal is disabled/)
    await rm(gate.allocation)
    await invoke('rove:terminal:module-set', root, true)
    await create('fresh')
    assert.equal((await invoke<Array<{ id: string }>>('rove:terminal:list', root))[0]?.id, 'fresh')
    const owners: NativeClientAddress[] = [
      { clientId: 'profile-a', windowId: 'a-one', pageId: 'a-one-page' },
      { clientId: 'profile-a', windowId: 'a-two', pageId: 'a-two-page' },
      { clientId: 'profile-b', windowId: 'b-one', pageId: 'b-one-page' },
    ]
    for (const owner of owners) {
      await invokeFor(owner, 'rove:client:boot')
      await invokeFor(owner, 'rove:terminal:create', owner.windowId, owner.windowId, { tabId: owner.windowId, restore: false, workspace: root })
    }
    const review = await invokeFor<{ sessions: { id: string }[] }>(owners[0], 'rove:terminal:module-read', root)
    assert.deepEqual(review.sessions.map(session => session.id).sort(), ['a-one', 'a-two'])
    await invokeFor(owners[0], 'rove:terminal:module-set', root, false)
    for (const owner of owners.slice(0, 2)) assert.deepEqual(await invokeFor(owner, 'rove:terminal:list', root), [])
    assert.equal((await invokeFor<Array<{ id: string }>>(owners[2], 'rove:terminal:list', root))[0]?.id, 'b-one')
    assert.equal((await invoke<Array<{ id: string }>>('rove:terminal:list', root))[0]?.id, 'fresh')

  } finally {
    try { await host?.dispose() } finally {
      for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value }
      await rm(root, { recursive: true, force: true })
    }
  }
})
