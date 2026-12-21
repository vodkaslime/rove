import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import LocalSubprocess from '@deepseek-ai/dsh-subprocess-local'
import { openSshSession } from '../electron/ssh-tunnel.js'
import { provisionSshProject, type RemoteHostPreparation } from '../electron/ssh-provision.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { invokeHost } from '../electron/native-host-request.js'
import { sshServerFixture } from '../../../tests/ssh-server-fixture.js'

test('SSH rejects a damaged transfer, cancels a partial transfer, then installs the offline Host and reuses its live shell', { timeout: 300000 }, async () => {
  const bundle = process.env.ROVE_REMOTE_HOST_PACKAGE
  assert.ok(bundle, 'Set ROVE_REMOTE_HOST_PACKAGE to a matching prepare-remote-host output directory')
  const server = await sshServerFixture({ isolatedHome: true }), ctx = new Context()
  await ctx.plugin(LocalSubprocess)
  await server.trust()
  const workspace = join(server.remoteHome!, "project ' 雪 $() `literal`")
  await mkdir(workspace)
  const home = join(server.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  let ssh: Awaited<ReturnType<typeof openSshSession>> | undefined, client: RemoteHostClient | undefined
  const open = () => openSshSession(ctx.subprocess, { destination: server.destination, configFile: server.configFile }, AbortSignal.timeout(15000), async () => server.passphrase)
  const until = async (condition: () => Promise<boolean>) => {
    const deadline = Date.now() + 10000
    while (!await condition()) { assert.ok(Date.now() < deadline, 'Expected installed Host work to settle'); await delay(20) }
  }
  try {
    ssh = await open()
    const actualHome = (await ssh.execute(['sh', '-c', 'printf "%s" "$HOME"'], undefined, AbortSignal.timeout(10000))).stdout
    assert.equal(actualHome, server.remoteHome, 'Never provision into the test user’s real home')
    await assert.rejects(provisionSshProject(ssh, join(workspace, 'missing'), bundle, AbortSignal.timeout(15000), () => undefined), /cd|directory/i)
    // Damage the outgoing bytes after local verification; the actual SSH receiver
    // must reject them before extraction or installation and leave retry available.
    const session = ssh
    let damaged = false
    const corrupted = { ...session, async execute(argv: readonly string[], input: string | Readable | undefined, signal: AbortSignal) {
      if (!(input instanceof Readable)) return session.execute(argv, input, signal)
      const stream = Readable.from((async function* () {
        for await (const chunk of input) {
          const bytes = Buffer.from(chunk)
          if (!damaged && bytes.length) { bytes[0] = bytes[0]! ^ 255; damaged = true }
          yield bytes
        }
      })())
      try { return await session.execute(argv, stream, signal) }
      finally { stream.destroy() }
    } }
    await assert.rejects(provisionSshProject(corrupted, workspace, bundle, AbortSignal.timeout(90000), () => undefined), /Remote Host transfer checksum failed/)
    assert.equal(damaged, true)
    const runtimes = join(server.remoteHome!, '.local/share/rove/remote/runtimes')
    await until(() => readdir(runtimes).then(entries => entries.length === 0))
    await assert.rejects(readFile(join(home, 'host.json')), { code: 'ENOENT' })
    const cancelled = new AbortController()
    await assert.rejects(provisionSshProject(ssh, workspace, bundle, cancelled.signal, value => {
      if (value.phase === 'transferring' && (value.transferred ?? 0) >= 1048576) cancelled.abort()
    }), error => error instanceof Error && error.name === 'AbortError')
    await until(() => readdir(runtimes).then(entries => entries.length === 0))
    assert.equal((await ssh.execute(['printf', 'still connected'], undefined, AbortSignal.timeout(10000))).stdout, 'still connected')
    const progress: RemoteHostPreparation[] = []
    const first = await provisionSshProject(ssh, workspace, bundle, AbortSignal.timeout(240000), value => {
      if (progress.at(-1)?.phase !== value.phase || value.transferred === value.bytes) progress.push(value)
    })
    assert.deepEqual(progress.map(value => value.phase).filter((value, index, all) => index === 0 || all[index - 1] !== value), ['checking', 'transferring', 'installing', 'starting'])
    assert.equal(first.project.home, home)
    const record = JSON.parse(await readFile(join(home, 'host.json'), 'utf8')) as { profileDir: string; loginUrl: string }
    assert.equal(record.profileDir, join(home, 'profiles/desktop'))
    const installed = JSON.parse(await readFile(join(record.profileDir, 'node_modules/@rove/desktop/package.json'), 'utf8')) as { version: string }
    assert.equal(installed.version, first.info.applicationVersion)
    assert.deepEqual((await readdir(join(server.remoteHome!, '.local/share/rove/remote/runtimes'))).filter(name => name.startsWith('.upload.')), [])
    client = await RemoteHostClient.connect(first.loginUrl)
    await invokeHost(client, undefined, 'rove:host:activate')
    const page = { windowId: 'provisioned-project', pageId: 'first' }
    const invoke = (channel: string, ...args: unknown[]) => invokeHost(client!, page, channel, ...args)
    await invoke('rove:client:boot')
    await invoke('rove:module:create', { name: 'provisioned-note', description: 'Installed through SSH', template: 'note' })
    await invoke('rove:terminal:create', 'provisioned-shell', 'Remote shell', { tabId: 'provisioned-shell', workspace, restore: false })
    await invoke('rove:terminal:connect', 'provisioned-shell', 'provisioned-shell', workspace)
    await invoke('rove:terminal:write', { id: 'provisioned-shell', value: 'export ROVE_PROVISIONED=retained; printf "%s %s" "$$" "$ROVE_PROVISIONED" > shell-proof\n' })
    const proof = join(workspace, 'shell-proof')
    await until(() => readFile(proof, 'utf8').then(text => text.endsWith('retained'), () => false))
    const expected = await readFile(proof, 'utf8')
    client.disconnect()
    await ssh.close()
    ssh = await open()
    progress.length = 0
    const next = await provisionSshProject(ssh, workspace, bundle, AbortSignal.timeout(120000), value => progress.push(value))
    assert.equal(next.info.instanceId, first.info.instanceId)
    assert.ok(!progress.some(value => value.phase === 'transferring'))
    client = await RemoteHostClient.connect(next.loginUrl)
    await invoke('rove:terminal:write', { id: 'provisioned-shell', value: 'printf "%s %s" "$$" "$ROVE_PROVISIONED" > resumed-proof\n' })
    await until(() => readFile(join(workspace, 'resumed-proof'), 'utf8').then(text => text === expected, () => false))
    assert.match((await invoke('rove:module:inspect', 'provisioned-note') as { source: string }).source, /Installed through SSH/)
    await client.stop()
    await until(() => readFile(join(home, 'host.json')).then(() => false, error => error.code === 'ENOENT'))
  } finally {
    client?.disconnect()
    try {
      let record: { loginUrl: string } | undefined
      try { record = JSON.parse(await readFile(join(home, 'host.json'), 'utf8')) } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
      if (record) {
        const cleanup = await RemoteHostClient.connect(record.loginUrl)
        try { await cleanup.stop() } finally { cleanup.disconnect() }
        await until(() => readFile(join(home, 'host.json')).then(() => false, error => error.code === 'ENOENT'))
      }
    } finally { await ssh?.close(); await ctx.fiber.dispose(); await server.close() }
  }
})
