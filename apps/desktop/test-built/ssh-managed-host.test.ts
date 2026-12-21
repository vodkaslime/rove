import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import LocalSubprocess from '@deepseek-ai/dsh-subprocess-local'
import { openSshSession } from '../electron/ssh-tunnel.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { invokeHost } from '../electron/native-host-request.js'
import { sshServerFixture } from '../../../tests/ssh-server-fixture.js'

test('an authenticated SSH master launches a persistent Host, transfers exact bytes and forwards its discovered port', { timeout: 60000 }, async () => {
  const server = await sshServerFixture(), ctx = new Context()
  await ctx.plugin(LocalSubprocess)
  await server.trust()
  const options = { workspace: join(server.root, "project ' 雪 $() `quoted`"), home: join(server.root, 'managed home') }
  await mkdir(options.workspace)
  const entry = fileURLToPath(new URL('../dist/electron/remote-host-command.js', import.meta.url))
  const open = () => openSshSession(ctx.subprocess, { destination: server.destination, configFile: server.configFile }, AbortSignal.timeout(15000), async () => server.passphrase)
  let session: Awaited<ReturnType<typeof open>> | undefined, client: RemoteHostClient | undefined
  const run = async (action: string) => JSON.parse((await session!.execute([process.execPath, entry, action], JSON.stringify(options), AbortSignal.timeout(20000))).stdout) as {
    running: boolean; loginUrl?: string; info?: { instanceId: string }
  }
  try {
    session = await open()
    const binary = Buffer.from(Array.from({ length: 131117 }, (_, index) => index % 251))
    const target = join(options.workspace, "binary ' 雪 $() `quoted`.bin")
    const received = await session.execute([process.execPath, '-e', 'const fs = require("node:fs"), crypto = require("node:crypto"); const chunks = []; process.stdin.on("data", x => chunks.push(x)); process.stdin.on("end", () => { const data = Buffer.concat(chunks); fs.writeFileSync(process.argv[1], data); process.stdout.write(crypto.createHash("sha256").update(data).digest("hex")); });', target], Readable.from([binary.subarray(0, 611), binary.subarray(611)]), AbortSignal.timeout(10000))
    assert.equal(received.stdout, createHash('sha256').update(binary).digest('hex'))
    assert.deepEqual(await readFile(target), binary)
    const started = await run('start')
    assert.equal(started.running, true)
    const login = new URL(started.loginUrl!)
    const tunnel = await session.forward(Number(login.port), undefined, AbortSignal.timeout(10000))
    login.port = String(tunnel.options.localPort)
    client = await RemoteHostClient.connect(login.href)
    assert.equal(client.info.instanceId, started.info!.instanceId)
    await invokeHost(client, undefined, 'rove:host:activate')
    const page = { windowId: 'ssh-launched-host', pageId: 'first' }
    await invokeHost(client, page, 'rove:client:boot')
    await invokeHost(client, page, 'rove:module:create', { name: 'ssh-note', description: 'Created through a launched Host', template: 'note' })
    client.disconnect()
    await session.close()
    await assert.rejects(fetch(tunnel.origin))
    session = await open()
    assert.deepEqual(await run('status'), { running: true, info: started.info })
    const reused = await run('start')
    assert.equal(reused.info!.instanceId, started.info!.instanceId)
    assert.deepEqual(await run('stop'), { running: false })
    assert.deepEqual(await run('status'), { running: false })
    await assert.rejects(session.execute([process.execPath, '-e', 'setTimeout(() => {}, 30000)'], undefined, AbortSignal.timeout(100)), { name: 'TimeoutError' })
    assert.equal((await session.execute(['printf', '%s', 'session remains usable'], undefined, AbortSignal.timeout(10000))).stdout, 'session remains usable')
    await session.close()
    await assert.rejects(session.execute(['printf', 'no implicit reconnection'], undefined, AbortSignal.timeout(10000)), { name: 'AbortError' })
  } finally {
    client?.disconnect()
    try {
      await session?.close()
      session = await open()
      await run('stop')
    } finally { await session?.close(); await ctx.fiber.dispose(); await server.close(); await rm(options.home, { recursive: true, force: true }) }
  }
})
