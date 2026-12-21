import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAppHost } from '../electron/app-host.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { invokeHost } from '../electron/native-host-request.js'
import { downloadWorkspaceFile, remoteFileReader } from '../electron/download-workspace-file.js'

test('remote file downloads retain original file policy and page cancellation, and preserve previous destinations on failure', { timeout: 45000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-file-'))
  const keys = ['ROVE_WORKSPACE', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  for (const key of keys) delete process.env[key]
  const workspace = join(root, 'remote'), local = join(root, 'local'), sourcePath = join(workspace, 'large.bin'), destination = join(local, 'download.bin')
  await mkdir(workspace); await mkdir(local)
  Object.assign(process.env, { ROVE_WORKSPACE: workspace, ROVE_DATA_HOME: join(root, 'data'), ROVE_SETTINGS_PATH: join(root, 'data/settings.json') })
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  let client: RemoteHostClient | undefined
  try {
    const bytes = randomBytes(5 * 1024 * 1024 + 17)
    await writeFile(sourcePath, bytes)
    host = await createAppHost({ remote: { port: 0 } })
    client = await RemoteHostClient.connect(host.remote!.loginUrl)
    await invokeHost(client, undefined, 'rove:host:activate')
    const sessionId = await invokeHost(client, undefined, 'rove:sessions:current') as string
    const address = { windowId: 'file-window', pageId: 'file-page', selection: { workspace, sessionId } }
    await invokeHost(client, address, 'rove:client:boot')
    const make = (controller = new AbortController()) => ({ reader: remoteFileReader(client!, address, sessionId, controller.signal), signal: controller.signal })
    const preserve = async () => { assert.equal(await readFile(destination, 'utf8'), 'previous file'); assert.deepEqual(await readdir(local), ['download.bin']) }
    await t.test('binary bytes exceed one original provider window and empty files replace correctly', async () => {
      const { reader, signal } = make(), progress: number[] = []
      await downloadWorkspaceFile(reader, await reader.stat(sourcePath), destination, signal, count => progress.push(count))
      assert.deepEqual(await readFile(destination), bytes)
      assert.ok(progress.length >= 3)
      assert.equal(progress.at(-1), bytes.length)
      await writeFile(join(workspace, 'empty'), '')
      await downloadWorkspaceFile(reader, await reader.stat('empty'), destination, signal, () => {})
      assert.equal((await readFile(destination)).length, 0)
      assert.deepEqual(await readdir(local), ['download.bin'])
    })
    await t.test('changed provider version after the last chunk preserves the old destination', async () => {
      await writeFile(destination, 'previous file')
      const { reader, signal } = make(), source = await reader.stat(sourcePath)
      await assert.rejects(downloadWorkspaceFile(reader, source, destination, signal, count => {
        if (count === bytes.length) reader.stat = async () => ({ ...source, version: `${source.version}-changed` })
      }), /remote file changed/)
      await preserve()
    })
    await t.test('cancellation between file windows removes staging and keeps the previous file', async () => {
      const controller = new AbortController(), { reader, signal } = make(controller)
      await assert.rejects(downloadWorkspaceFile(reader, await reader.stat(sourcePath), destination, signal, () => controller.abort()), /abort/i)
      await preserve()
    })
    await t.test('truncated or non-progressing provider responses do not replace the destination', async () => {
      const { reader, signal } = make(), source = await reader.stat(sourcePath)
      for (const eof of [true, false]) {
        const incomplete = { ...reader, read: async () => ({ ...source, offset: 0, data: '', eof }) }
        await assert.rejects(downloadWorkspaceFile(incomplete, source, destination, signal, () => {}), /incomplete/)
        await preserve()
      }
    })
    await t.test('the original provider refuses directories and final symlinks', async () => {
      const { reader } = make()
      await symlink(sourcePath, join(workspace, 'link'))
      await assert.rejects(reader.stat(workspace))
      await assert.rejects(reader.stat('link'))
    })
    await t.test('a released page cannot continue a file transfer', async () => {
      const { reader, signal } = make(), source = await reader.stat(sourcePath)
      await invokeHost(client!, address, 'rove:release-page')
      await assert.rejects(downloadWorkspaceFile(reader, source, destination, signal, () => {}), /page is closed/)
      await preserve()
    })
  } finally {
    client?.disconnect(); await host?.dispose()
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key] }
    await rm(root, { recursive: true, force: true })
  }
})
