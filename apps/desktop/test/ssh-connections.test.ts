import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import LocalSubprocess from '@deepseek-ai/dsh-subprocess-local'
import { openSshTunnel } from '../electron/ssh-tunnel.js'
import { registerSshHost } from '../electron/ssh-host.js'
import { NativeSshConnections } from '../electron/native-ssh-connections.js'
import { sshServerFixture } from '../../../tests/ssh-server-fixture.js'

async function fixture(t: test.TestContext) {
  const server = await sshServerFixture(), ctx = new Context()
  await ctx.plugin(LocalSubprocess)
  const http = createServer((_request, response) => response.end('remote fixture bytes'))
  await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve))
  const port = (http.address() as { port: number }).port
  t.after(async () => {
    await ctx.fiber.dispose()
    http.closeAllConnections()
    await new Promise<void>(resolve => http.close(() => resolve()))
    await server.close()
  })
  return { ...server, ctx, options: { destination: server.destination, configFile: server.configFile, remotePort: port } }
}

test('system SSH verifies the actual host, unlocks an encrypted identity, forwards bytes and releases its port', { timeout: 30000 }, async t => {
  const f = await fixture(t), prompts: string[] = []
  const tunnel = await openSshTunnel(f.ctx.subprocess, f.options, AbortSignal.timeout(15000), async message => {
    prompts.push(message)
    if (message.includes('Are you sure')) return 'yes'
    if (message.includes('passphrase')) return f.passphrase
    throw new Error(`Unexpected SSH prompt: ${message}`)
  })
  try {
    assert.match(prompts.join('\n'), /SHA256:/)
    assert.match(prompts.join('\n'), /passphrase/)
    assert.match(await readFile(f.knownHosts, 'utf8'), /ssh-ed25519/)
    assert.equal(await (await fetch(tunnel.origin)).text(), 'remote fixture bytes')
  } finally { await tunnel.close() }
  await tunnel.done
  await assert.rejects(fetch(tunnel.origin))
  const reopened = await openSshTunnel(f.ctx.subprocess, tunnel.options, AbortSignal.timeout(15000), async () => f.passphrase)
  try { assert.equal(await (await fetch(reopened.origin)).text(), 'remote fixture bytes') } finally { await reopened.close() }
})

test('system SSH refuses a changed host key and an occupied forwarding port', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  await f.trust()
  await assert.rejects(openSshTunnel(f.ctx.subprocess, { ...f.options, localPort: f.options.remotePort }, AbortSignal.timeout(15000), async () => f.passphrase), /forward|bind|listen|Address already in use/i)
  await f.changeHostKey()
  await assert.rejects(openSshTunnel(f.ctx.subprocess, f.options, AbortSignal.timeout(15000), async () => { throw new Error('Changed trust must not be accepted by an authentication prompt') }), /HOST IDENTIFICATION HAS CHANGED|Host key verification failed/)
})

test('native SSH ownership cancels a pending question and supports a subsequent connection', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  const routes = new Map<string, (args: unknown[], signal: AbortSignal) => unknown>()
  const dispose = registerSshHost(routes, f.ctx.subprocess, () => undefined)
  const carrier = { async fetch(request: Request) {
    const message = await request.json() as { channel: string; args: unknown[] }
    try { return Response.json({ result: await routes.get(message.channel)!(message.args, request.signal) }) }
    catch (error) { return Response.json({ error: String(error) }, { status: 400 }) }
  } }
  const native = new NativeSshConnections(() => carrier, () => undefined)
  const controller = new AbortController()
  const cancelled = assert.rejects(native.open(1, f.options, controller.signal))
  const waitPrompt = async () => {
    const deadline = Date.now() + 10000
    while (Date.now() < deadline) {
      const prompt = (await native.status(1))?.prompt
      if (prompt) return prompt
      await delay(20)
    }
    throw new Error('Expected an actual OpenSSH prompt')
  }
  try {
    const prompt = await waitPrompt()
    assert.match(prompt.message, /SHA256:/)
    assert.equal(prompt.kind, 'confirm')
    await assert.rejects(native.respond(2, prompt.id, 'yes'), /no longer active/)
    controller.abort()
    await cancelled
    assert.equal(await native.status(1), null)
    const declined = assert.rejects(native.open(1, f.options, AbortSignal.timeout(15000)))
    const secondPrompt = await waitPrompt()
    await native.respond(1, secondPrompt.id, undefined)
    await declined
    assert.equal(await native.status(1), null)
    await f.trust()
    const opening = native.open(1, f.options, AbortSignal.timeout(15000))
    const secret = await waitPrompt()
    assert.match(secret.message, /passphrase/)
    await native.respond(1, secret.id, f.passphrase)
    const tunnel = await opening
    assert.ok(tunnel.startupError === undefined)
    assert.equal(await (await fetch(tunnel.origin)).text(), 'remote fixture bytes')
    await native.releaseHost(carrier)
    await assert.rejects(fetch(tunnel.origin))
    const next = native.open(1, tunnel.options, AbortSignal.timeout(15000))
    const resumed = await waitPrompt()
    await native.respond(1, resumed.id, f.passphrase)
    const resumedTunnel = await next
    assert.ok(resumedTunnel.startupError === undefined)
    assert.equal(await (await fetch(resumedTunnel.origin)).text(), 'remote fixture bytes')
    await native.dispose()
    await assert.rejects(fetch(resumedTunnel.origin))
    const recovered = native.open(1, tunnel.options, AbortSignal.timeout(15000))
    const recoveredPrompt = await waitPrompt()
    await native.respond(1, recoveredPrompt.id, f.passphrase)
    const recoveredTunnel = await recovered
    assert.ok(recoveredTunnel.startupError === undefined)
    assert.equal(await (await fetch(recoveredTunnel.origin)).text(), 'remote fixture bytes')
    await recoveredTunnel.close()
  } finally { controller.abort(); await native.dispose(); await dispose() }
})
