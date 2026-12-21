import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createAppHost } from '../electron/app-host.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { invokeHost } from '../electron/native-host-request.js'
import { terminalHistoryKey } from '../electron/terminal-history.js'
import type { NativeClientAddress } from '../electron/client-address.js'
import type { WorkspaceLayoutSnapshot } from '../electron/workspace-layouts.js'
import type { NativeTerminalConnection } from '../electron/terminal-connection.js'
import { remotePackageFixture } from '../../../tests/remote-package-fixture.js'

test('independent remote clients share plugins and retain separate shells, drafts and saved history through closure and Host restart', { timeout: 60000, skip: process.platform !== 'linux' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-clients-'))
  const plugin = await remotePackageFixture(root)
  const keys = ['ROVE_WORKSPACE', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_DEV', 'SHELL'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  for (const key of keys) delete process.env[key]
  const data = join(root, 'data')
  Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_DATA_HOME: data, ROVE_SETTINGS_PATH: join(data, 'settings.json'), ROVE_PLUGIN_CONFIG: plugin.config, SHELL: '/bin/bash' })
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  const clients: RemoteHostClient[] = []
  const until = async (condition: () => Promise<boolean>) => {
    const deadline = Date.now() + 8000
    while (!await condition()) { assert.ok(Date.now() < deadline, 'Expected independent remote work to settle'); await delay(20) }
  }
  const connect = async () => { const client = await RemoteHostClient.connect(host!.remote!.loginUrl); clients.push(client); return client }
  const layout = (title: string) => JSON.stringify({ version: 1, hiddenViews: [], model: { version: 1,
    root: { type: 'tabset', id: 'main', tabs: [{ id: 'shared-tab', title, data: { kind: 'terminal' } }] },
  } })
  const empty = JSON.stringify({ version: 1, hiddenViews: [], model: { version: 1, root: { type: 'tabset', id: 'main', tabs: [] } } })
  const draftTitle = (snapshot: unknown) => JSON.parse((snapshot as WorkspaceLayoutSnapshot).draft!).model.root.tabs[0].title
  const address = (clientId: string, windowId = clientId + '-window'): NativeClientAddress => ({ clientId, windowId, pageId: windowId + '-page' })
  const first = address('first'), second = address('second')
  const call = (client: RemoteHostClient, owner: NativeClientAddress | undefined, channel: string, ...args: unknown[]) => invokeHost(client, owner, channel, ...args)
  const read = (path: string) => readFile(path, 'utf8').catch(() => '')
  try {
    host = await createAppHost({ remote: { port: 0 } })
    let a = await connect(), b = await connect()
    await call(a, undefined, 'rove:model:configure', null)
    const original = await call(a, undefined, 'rove:layout:read', root) as WorkspaceLayoutSnapshot
    await call(a, undefined, 'rove:layout:save', layout('Legacy shared tab'), original.revision, root)
    await Promise.all([call(a, first, 'rove:client:boot'), call(b, second, 'rove:client:boot')])
    for (const [client, owner] of [[a, first], [b, second]] as const) {
      const saved = await call(client, owner, 'rove:layout:read', root) as WorkspaceLayoutSnapshot
      assert.equal(saved.layout, layout('Legacy shared tab'))
      await call(client, owner, 'rove:layout:save', layout(owner.clientId!), saved.revision, root, { layout: saved.layout })
      await call(client, owner, 'rove:layout:remember', layout(owner.clientId! + '-draft'), root)
      await mkdir(join(root, owner.clientId!))
      await call(client, owner, 'rove:terminal:create', owner.clientId, owner.clientId, { tabId: 'shared-tab', workspace: root, restore: false })
      await call(client, owner, 'rove:terminal:connect', owner.clientId, 'shared-tab', root)
      await call(client, owner, 'rove:terminal:write', { id: owner.clientId, value: `cd '${join(root, owner.clientId!)}'; export ROVE_CLIENT=${owner.clientId}; printf '%s' "$$" > '${join(root, owner.clientId! + '.pid')}'; printf '\\143lient-output-${owner.clientId}\\n'\n` })
      await until(async () => Boolean(await read(join(root, owner.clientId! + '.pid'))))
    }
    const firstPid = Number(await read(join(root, 'first.pid'))), secondPid = Number(await read(join(root, 'second.pid')))
    assert.notEqual(firstPid, secondPid)
    assert.equal(draftTitle(await call(a, first, 'rove:layout:read', root)), 'first-draft')
    assert.equal(draftTitle(await call(b, second, 'rove:layout:read', root)), 'second-draft')
    await assert.rejects(call(a, first, 'rove:terminal:write', { id: 'second', value: 'exit\n' }), /another window/)
    await assert.rejects(call(a, { ...first, clientId: 'second' }, 'rove:terminal:list', root), /page is closed/)
    assert.deepEqual((await call(b, second, 'rove:terminal:list', root) as Array<{ id: string }>).map(row => row.id), ['second'])
    const historyPath = (client: string, kind: string) => join(data, 'storage', `rove_terminal_${kind}`, 'terminals', terminalHistoryKey(root, 'shared-tab', client) + '.json')
    await until(async () => {
      await call(a, first, 'rove:terminal:history-save', 'first')
      return (await Promise.all(['first', 'second'].map(async client =>
        (await read(historyPath(client, 'output'))).includes(`client-output-${client}`)
        && (await read(historyPath(client, 'directory'))).includes(join(root, client))))).every(Boolean)
    })
    for (const client of ['first', 'second']) {
      const record = JSON.parse(await read(historyPath(client, 'output'))).record
      assert.equal(record.clientId, client)
      assert.doesNotMatch(record.data, new RegExp(`client-output-${client === 'first' ? 'second' : 'first'}`))
    }
    await call(b, second, 'rove:remote:open', 'retained-stream', 'remoteCounter/watch', { args: {} })
    assert.deepEqual(await call(b, second, 'rove:remote:next', 'retained-stream'), { ok: true, value: { value: 0, done: false } })
    a.disconnect()
    process.kill(firstPid, 0); process.kill(secondPid, 0)
    a = await connect()
    await call(a, first, 'rove:release-page')
    const reloaded = { ...first, pageId: 'reloaded-first-page' }
    await call(a, reloaded, 'rove:client:boot')
    assert.equal((await call(a, reloaded, 'rove:terminal:connect', 'first', 'shared-tab', root) as NativeTerminalConnection).info.id, 'first')
    assert.equal(draftTitle(await call(a, reloaded, 'rove:layout:read', root)), 'first-draft')
    await call(a, undefined, 'rove:close-window', first.windowId)
    assert.throws(() => process.kill(firstPid, 0), { code: 'ESRCH' })
    process.kill(secondPid, 0)
    assert.equal(draftTitle(await call(b, second, 'rove:layout:read', root)), 'second-draft')
    const increment = { type: 'client-request', rpcId: 'increment', method: 'remoteCounter/increment', payload: { args: { amount: 7 } } }
    await call(b, second, 'rove:remote:request', 'increment', '/api/remoteCounter/increment', increment)
    assert.deepEqual(await call(b, second, 'rove:remote:next', 'retained-stream'), { ok: true, value: { value: 7, done: false } })
    await call(b, second, 'rove:terminal:write', { id: 'second', value: `printf '%s:%s' "$$" "$ROVE_CLIENT" > '${join(root, 'retained')}'\n` })
    await until(async () => await read(join(root, 'retained')) === `${secondPid}:second`)
    a.disconnect(); b.disconnect()
    await host.dispose()
    host = await createAppHost({ remote: { port: 0 } })
    a = await connect(); b = await connect()
    for (const [client, id] of [[a, 'first'], [b, 'second']] as const) {
      const owner = address(id, 'restarted-' + id)
      await call(client, owner, 'rove:client:boot')
      assert.equal((await call(client, owner, 'rove:layout:read', root) as WorkspaceLayoutSnapshot).layout, layout(id))
      await call(client, owner, 'rove:terminal:create', id, id, { tabId: 'shared-tab', workspace: root, restore: true })
      const connected = await call(client, owner, 'rove:terminal:connect', id, 'shared-tab', root) as NativeTerminalConnection
      assert.match(connected.output.data, new RegExp(`client-output-${id}`))
      await call(client, owner, 'rove:terminal:write', { id, value: `printf '%s:%s' "$$" "$PWD" > '${join(root, 'restart-' + id)}'\n` })
      await until(async () => (await read(join(root, 'restart-' + id))).endsWith(':' + join(root, id)))
      assert.notEqual(Number((await read(join(root, 'restart-' + id))).split(':')[0]), id === 'first' ? firstPid : secondPid)
    }
    const firstRestarted = address('first', 'restarted-first')
    const saved = await call(a, firstRestarted, 'rove:layout:read', root) as WorkspaceLayoutSnapshot
    await call(a, firstRestarted, 'rove:layout:save', empty, saved.revision, root, { layout: saved.layout })
    assert.equal(await read(historyPath('first', 'output')), '')
    assert.match(await read(historyPath('second', 'output')), /client-output-second/)
  } finally {
    for (const client of clients) client.disconnect()
    try { await host?.dispose() }
    finally {
      for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key] }
      await rm(root, { recursive: true, force: true })
    }
  }
})
