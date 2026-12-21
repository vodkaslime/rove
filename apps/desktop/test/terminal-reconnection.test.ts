import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createAppHost } from '../electron/app-host.js'
import type { NativeTerminalConnection, NativeTerminalInfo } from '../electron/terminal-connection.js'
import { terminalAllocationFixture } from '../../../tests/terminal-allocation-fixture.js'

test('pending terminal allocation, page replacement and tab identity retain one original process owner', { timeout: 30000, skip: process.platform === 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-reconnection-'))
  const gate = await terminalAllocationFixture(root)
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
    const invoke = async <T = unknown>(channel: string, ...args: unknown[]): Promise<T> => {
      const response = await host!.fetch(new Request('http://rove/invoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args }) }))
      const body = await response.json() as { result: T; error?: string }
      if (body.error) throw new Error(body.error)
      assert.equal(response.status, 200)
      return body.result
    }
    const create = (id: string, workspace = root) => invoke('rove:terminal:create', id, id, { tabId: 'shared-tab', restore: false, workspace })
    await writeFile(gate.allocation, 'hold')
    const opening = create('pending')
    await until(gate.allocation + '.entered')
    assert.equal((await invoke<NativeTerminalInfo[]>('rove:terminal:list', root))[0]?.phase, 'starting')
    await assert.rejects(create('duplicate'), /tab already has a terminal/)
    const connection = invoke<NativeTerminalConnection>('rove:terminal:connect', 'pending', 'shared-tab', root)
    const stale = assert.rejects(connection, /page changed while reconnecting/)
    await invoke('rove:release-page')
    await rm(gate.allocation)
    await opening; await stale
    assert.equal((await invoke<NativeTerminalConnection>('rove:terminal:connect', 'pending', 'shared-tab', root)).info.phase, 'ready')

    // Copying a layout to another project must not join the first project's process.
    const other = join(root, 'other'); await mkdir(other)
    await create('other-project', other)
    await assert.rejects(invoke('rove:terminal:connect', 'pending', 'shared-tab', other), /does not belong/)
    await assert.rejects(invoke('rove:terminal:connect', 'pending', 'wrong-tab', root), /does not belong/)
    assert.equal((await invoke<NativeTerminalConnection>('rove:terminal:connect', 'other-project', 'shared-tab', other)).info.workspaceRoot, other)

    await writeFile(gate.snapshot, 'hold')
    const late = assert.rejects(invoke('rove:terminal:connect', 'pending', 'shared-tab', root), /page changed while reconnecting/)
    await until(gate.snapshot + '.entered')
    await invoke('rove:release-page')
    await rm(gate.snapshot)
    await late
    await invoke('rove:terminal:close', 'pending')

    await rm(gate.allocation + '.entered')
    await writeFile(gate.allocation, 'hold')
    const cancelled = assert.rejects(create('cancelled'), /closed during startup/)
    await until(gate.allocation + '.entered')
    await invoke('rove:terminal:close', 'cancelled')
    await cancelled
    assert.deepEqual(await invoke('rove:terminal:list', root), [])
    await rm(gate.allocation)
    await create('replacement')
    assert.equal((await invoke<NativeTerminalConnection>('rove:terminal:connect', 'replacement', 'shared-tab', root)).info.phase, 'ready')
    await invoke('rove:terminal:write', { id: 'replacement', value: 'printf "%s" "$$" > replacement.pid\n' })
    const proof = join(root, 'replacement.pid'); await until(proof)
    const pid = Number(await readFile(proof, 'utf8'))
    await invoke('rove:terminal:close-all')
    assert.deepEqual(await invoke('rove:terminal:list', root), [])
    assert.deepEqual(await invoke('rove:terminal:list', other), [])
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  } finally {
    try { await host?.dispose() }
    finally {
      for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value }
      await rm(root, { recursive: true, force: true })
    }
  }
})
