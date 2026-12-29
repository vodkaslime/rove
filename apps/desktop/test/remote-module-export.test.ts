import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAppHost } from '../electron/app-host.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { invokeHost } from '../electron/native-host-request.js'
import { downloadModulePackage } from '../electron/download-module-package.js'

test('authenticated global module export uses the selected remote workspace and refuses stale review and released pages', { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-export-host-'))
  const keys = ['ROVE_WORKSPACE', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  for (const key of keys) delete process.env[key]
  Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_DATA_HOME: join(root, 'data'), ROVE_SETTINGS_PATH: join(root, 'data/settings.json') })
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  let client: RemoteHostClient | undefined
  try {
    const other = join(root, 'other'), directory = join(root, 'data/modules/counter'), local = join(root, 'download')
    await mkdir(directory, { recursive: true }); await mkdir(other); await mkdir(local)
    await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 1, name: 'counter', version: '0.1.0', description: 'Remote module', entry: 'index.js', source: 'generated', scope: 'global', capabilities: [] }))
    await writeFile(join(directory, 'index.js'), 'return () => {}')
    host = await createAppHost({ remote: { port: 0 } })
    const { origin, loginUrl } = host.remote!
    assert.equal((await fetch(`${origin}/api/rove/module-export`, { method: 'POST', body: '{}' })).status, 401)
    client = await RemoteHostClient.connect(loginUrl)
    await invokeHost(client, undefined, 'rove:host:activate')
    const id = await invokeHost(client, undefined, 'rove:workspace:select', other) as string
    const address = { windowId: 'export-window', pageId: 'export-page', selection: { workspace: other, sessionId: id } }
    await invokeHost(client, address, 'rove:client:boot')
    const inspected = await invokeHost(client, address, 'rove:module:inspect', 'counter') as { digest: string; manifestPath: string; manifest: { scope: string } }
    assert.equal(inspected.manifestPath, join(directory, 'module.json'))
    assert.equal(inspected.manifest.scope, 'global')
    const options = { name: '@rove-example/remote-counter', version: '1.0.0' }, destination = join(local, 'module.tgz')
    const download = () => downloadModulePackage(client!, address, 'counter', inspected.digest, options, destination, new AbortController().signal)
    await download()
    const bytes = await readFile(destination)
    assert.equal(bytes.subarray(0, 2).toString('hex'), '1f8b')
    assert.deepEqual(await readdir(local), ['module.tgz'])
    await writeFile(join(directory, 'index.js'), 'return () => { /* changed */ }')
    const changed = await invokeHost(client, address, 'rove:module:inspect', 'counter') as { digest: string }
    assert.notEqual(changed.digest, inspected.digest)
    await assert.rejects(download(), /Module changed after inspection/)
    assert.deepEqual(await readFile(destination), bytes)
    await invokeHost(client, address, 'rove:release-page')
    await assert.rejects(download(), /Client page is closed/)
    assert.deepEqual(await readFile(destination), bytes)
    assert.deepEqual(await readdir(local), ['module.tgz'])
  } finally {
    client?.disconnect()
    await host?.dispose()
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key] }
    await rm(root, { recursive: true, force: true })
  }
})
