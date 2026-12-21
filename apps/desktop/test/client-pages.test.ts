import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createAppHost } from '../electron/app-host.js'
import type { NativeClientAddress } from '../electron/client-address.js'
import type { NativeTerminalConnection, NativeTerminalInfo } from '../electron/terminal-connection.js'
import type { TransportResult } from '@rove/runtime'
import { remotePackageFixture } from '../../../tests/remote-package-fixture.js'
import { terminalAllocationFixture } from '../../../tests/terminal-allocation-fixture.js'

test('native pages retain independent Remotes and window-owned shells across replacement and closure', { timeout: 30000, skip: process.platform === 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-client-pages-'))
  await remotePackageFixture(root)
  const gate = await terminalAllocationFixture(root)
  await writeFile(gate.config, JSON.stringify([
    { id: 'counter', name: '@rove-fixture/remote-counter' },
    ...JSON.parse(await readFile(gate.config, 'utf8')),
  ]))
  const environment = { ROVE_WORKSPACE: root, ROVE_PLUGIN_CONFIG: gate.config, ROVE_SETTINGS_PATH: join(root, 'settings.json'), SHELL: '/bin/bash' }
  const previous = Object.fromEntries(Object.keys(environment).map(key => [key, process.env[key]]))
  Object.assign(process.env, environment)
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  const until = async (predicate: () => Promise<boolean>) => {
    const deadline = Date.now() + 5000
    while (!await predicate()) { assert.ok(Date.now() < deadline, 'Expected native operation to settle'); await delay(10) }
  }
  const exists = (path: string) => readFile(path, 'utf8').then(Boolean, () => false)
  try {
    host = await createAppHost()
    const invoke = async <T = unknown>(client: unknown, channel: string, ...args: unknown[]): Promise<T> => {
      const response = await host!.fetch(new Request('http://rove/invoke', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args, client }),
      }))
      const body = await response.json() as { result: T; error?: string }
      if (body.error) throw new Error(body.error)
      assert.equal(response.status, 200)
      return body.result
    }
    const first: NativeClientAddress = { windowId: 'first', pageId: 'first-page' }
    const second: NativeClientAddress = { windowId: 'second', pageId: 'second-page' }
    const replacement: NativeClientAddress = { ...first, pageId: 'replacement-page' }
    const list = (client: NativeClientAddress) => invoke<NativeTerminalInfo[]>(client, 'rove:terminal:list', root)
    const call = (client: NativeClientAddress, method: string, args: object = {}) => invoke<{ result: TransportResult<unknown> }>(
      client, 'rove:remote:request', 'unary', `/api/remoteCounter/${method}`,
      { type: 'client-request', rpcId: 'unary', method: `remoteCounter/${method}`, payload: { args } },
    )
    const connect = (client: NativeClientAddress, id: string) => invoke<NativeTerminalConnection>(client, 'rove:terminal:connect', id, id, root)
    const create = (client: NativeClientAddress, id: string) => invoke(client, 'rove:terminal:create', id, id, { tabId: id, restore: false, workspace: root })
    await assert.rejects(invoke(null, 'rove:client:boot'), /Invalid native Client address/)
    await assert.rejects(invoke({ ...first, pageId: '../invalid' }, 'rove:client:boot'), /Invalid native Client address/)
    await assert.rejects(list(first), /page is closed/)
    for (const client of [first, second]) await invoke(client, 'rove:client:boot')
    await assert.rejects(invoke({ ...first, windowId: second.windowId }, 'rove:client:boot'), /page is closed/)

    for (const client of [first, second]) {
      assert.deepEqual(await invoke(client, 'rove:remote:open', 'shared', 'remoteCounter/watch', { args: {} }), { ok: true, value: null })
      assert.deepEqual(await invoke(client, 'rove:remote:next', 'shared'), { ok: true, value: { value: 0, done: false } })
    }
    const firstRead = invoke<TransportResult<unknown>>(first, 'rove:remote:next', 'shared')
    const secondRead = invoke(second, 'rove:remote:next', 'shared')
    await create(first, 'first-shell'); await create(second, 'second-shell')
    await connect(first, 'first-shell'); await connect(second, 'second-shell')
    assert.deepEqual((await list(first)).map(row => row.id), ['first-shell'])
    assert.deepEqual((await list(second)).map(row => row.id), ['second-shell'])
    await assert.rejects(connect(second, 'first-shell'), /belongs to another window/)
    await assert.rejects(invoke(second, 'rove:terminal:write', { id: 'first-shell', value: 'exit\n' }), /belongs to another window/)
    await assert.rejects(invoke(second, 'rove:terminal:close', 'first-shell'), /belongs to another window/)
    for (const [client, id] of [[first, 'first-shell'], [second, 'second-shell']] as const) {
      await invoke(client, 'rove:terminal:write', { id, value: `ROVE_PAGE_MARKER=${id}; printf '%s' "$$" > ${id}.pid\n` })
      await until(() => exists(join(root, `${id}.pid`)))
    }
    const firstPid = Number(await readFile(join(root, 'first-shell.pid'), 'utf8'))
    const secondPid = Number(await readFile(join(root, 'second-shell.pid'), 'utf8'))

    await invoke(first, 'rove:release-page')
    assert.equal((await firstRead).ok, false)
    await assert.rejects(call(first, 'read'), /page is closed/)
    await assert.rejects(list(first), /page is closed/)
    await invoke(first, 'rove:remote:close', 'shared')
    assert.deepEqual((await call(second, 'stats')).result, { ok: true, value: { watching: 1, completed: 1, waiting: 0 } })
    await call(second, 'increment', { amount: 9 })
    assert.deepEqual(await secondRead, { ok: true, value: { value: 9, done: false } })
    process.kill(firstPid, 0); process.kill(secondPid, 0)
    await invoke(replacement, 'rove:client:boot')
    await connect(replacement, 'first-shell')
    await invoke(replacement, 'rove:terminal:write', { id: 'first-shell', value: 'printf "%s" "$ROVE_PAGE_MARKER" > retained.txt\n' })
    await until(() => exists(join(root, 'retained.txt')))
    assert.equal(await readFile(join(root, 'retained.txt'), 'utf8'), 'first-shell')

    // One delayed connection must not be invalidated by the other page's departure.
    await writeFile(gate.snapshot, 'hold')
    const stale = assert.rejects(connect(replacement, 'first-shell'), /page changed while reconnecting/)
    const survivor = connect(second, 'second-shell')
    await until(() => exists(gate.snapshot + '.entered'))
    await invoke(replacement, 'rove:release-page')
    await rm(gate.snapshot)
    await stale
    assert.equal((await survivor).info.id, 'second-shell')

    const next: NativeClientAddress = { ...first, pageId: 'next-page' }
    await invoke(next, 'rove:client:boot')
    await connect(next, 'first-shell')
    await invoke(undefined, 'rove:release-page')
    assert.deepEqual((await call(second, 'read')).result, { ok: true, value: 9 })
    await invoke(next, 'rove:terminal:close-all')
    assert.deepEqual(await list(next), [])
    assert.equal((await list(second))[0]?.id, 'second-shell')
    assert.throws(() => process.kill(firstPid, 0), { code: 'ESRCH' })
    process.kill(secondPid, 0)

    // Window closure also cancels its in-flight allocation while keeping the other window usable.
    await writeFile(gate.allocation, 'hold')
    const closing = assert.rejects(create(next, 'pending-shell'), /closed during startup/)
    await until(() => exists(gate.allocation + '.entered'))
    await invoke(undefined, 'rove:close-window', first.windowId)
    await closing
    await rm(gate.allocation)
    await assert.rejects(list(next), /native window is closed/)
    assert.deepEqual((await call(second, 'read')).result, { ok: true, value: 9 })
    await invoke(second, 'rove:terminal:write', { id: 'second-shell', value: 'printf "%s" "$ROVE_PAGE_MARKER" > surviving.txt\n' })
    await until(() => exists(join(root, 'surviving.txt')))
    assert.equal(await readFile(join(root, 'surviving.txt'), 'utf8'), 'second-shell')
    const pending = invoke<TransportResult<unknown>>(second, 'rove:remote:next', 'shared')
    await invoke(undefined, 'rove:close-window', second.windowId)
    assert.equal((await pending).ok, false)
    assert.throws(() => process.kill(secondPid, 0), { code: 'ESRCH' })
    assert.deepEqual(await invoke(undefined, 'rove:terminal:list', root), [])
  } finally {
    try { await host?.dispose() }
    finally {
      for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value }
      await rm(root, { recursive: true, force: true })
    }
  }
})
