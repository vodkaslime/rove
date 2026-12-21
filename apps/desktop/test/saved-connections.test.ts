import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import Settings from '@deepseek-ai/dsh-settings-file'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { DesktopCredentials, type SecretEncryption } from '../electron/credentials.js'
import { SavedConnections } from '../electron/saved-connections.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { desktopApplicationVersion } from '../electron/remote-host-info.js'

function encryption(): SecretEncryption & { locked: boolean } {
  const key = randomBytes(32)
  return {
    locked: false,
    isEncryptionAvailable() { return !this.locked }, getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString(value) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv)
      const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), body])
    },
    decryptString(value) {
      const decipher = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12))
      decipher.setAuthTag(value.subarray(12, 28))
      return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString('utf8')
    },
  }
}

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-saved-connections-')), codec = encryption()
  const contexts: Context[] = [], clients: RemoteHostClient[] = []
  const settings = join(root, 'settings.json'), credentials = join(root, 'credentials.json')
  const open = async () => {
    const ctx = new Context(); contexts.push(ctx)
    await ctx.plugin(Settings, { path: settings })
    await ctx.plugin(DesktopCredentials, { path: credentials, encryption: codec, environment: {} })
    return { ctx, saved: new SavedConnections(ctx, () => undefined) }
  }
  const origins: Array<{ url: string; requests: number; close(): Promise<void> }> = []
  const host = async (workspace = '/remote/project') => {
    let expired = false
    const server = createServer((request, response) => {
      result.requests++
      if (request.url === '/?token=private-login') return response.writeHead(303, { location: '/', 'set-cookie': 'dsh-auth-fixture=private-cookie; Path=/; HttpOnly' }).end()
      request.resume()
      if (expired || request.headers.cookie !== 'dsh-auth-fixture=private-cookie') return response.writeHead(401).end()
      assert.equal(request.headers.origin, result.url)
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ result: { instanceId: 'same-process', applicationVersion: desktopApplicationVersion, hostname: 'fixture-host', platform: 'linux', workspace } }))
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const result = { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, requests: 0,
      expire() { expired = true }, async close() { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())) } }
    origins.push(result)
    return result
  }
  t.after(async () => {
    for (const client of clients) client.disconnect()
    for (const ctx of contexts) await ctx.fiber.dispose()
    for (const origin of origins) await origin.close()
    await rm(root, { recursive: true, force: true })
  })
  return { codec, open, host, settings, credentials, keep(client: RemoteHostClient) { clients.push(client); return client } }
}
const location = { workspace: '/remote/selected-project', sessionId: 'saved-session', partition: 'persist:rove-remote-' + 'a'.repeat(64) }
const signal = () => AbortSignal.timeout(10000)

test('remote presentation identity is stable across restart and independent of saved sign-in', async t => {
  const f = await fixture(t)
  let native = await f.open()
  const [first, concurrent] = await Promise.all([native.saved.clientId(), native.saved.clientId()])
  assert.equal(first, concurrent)
  assert.deepEqual((await native.saved.snapshot()).connections, [])
  assert.equal(JSON.parse(await readFile(f.settings, 'utf8'))['rove-connections'].clientId, first)
  await native.ctx.fiber.dispose()
  native = await f.open()
  assert.equal(await native.saved.clientId(), first)
  const other = await fixture(t)
  assert.notEqual(await (await other.open()).saved.clientId(), first)
})

test('saved connections reopen with encrypted sign-in after settings restart, retain selected projects and support credential removal', async t => {
  const f = await fixture(t), host = await f.host()
  let native = await f.open()
  const client = f.keep(await RemoteHostClient.connect(`${host.url}/?token=private-login`))
  const id = await native.saved.save(client, location, { name: 'Development', revision: (await native.saved.snapshot()).revision, rememberSignIn: true, openOnStartup: true })
  const snapshot = await native.saved.snapshot()
  assert.deepEqual(native.saved.startup(), [id])
  assert.equal(snapshot.connections[0]!.hasSignIn, true)
  for (const value of [JSON.stringify(snapshot), await readFile(f.settings, 'utf8'), await readFile(f.credentials, 'utf8')]) assert.doesNotMatch(value, /private-cookie|private-login|dsh-auth/)
  await native.ctx.fiber.dispose()
  native = await f.open()
  const reopened = await native.saved.connect(id, undefined, signal()); f.keep(reopened.client)
  assert.equal(reopened.saved.workspace, location.workspace)
  assert.equal(reopened.saved.sessionId, location.sessionId)
  const reopenedRevision = (await native.saved.snapshot()).revision
  await native.saved.setStartup(id, false, reopenedRevision)
  assert.deepEqual(native.saved.startup(), [])
  await assert.rejects(native.saved.setStartup(id, true, reopenedRevision), /changed/)
  await native.saved.remove(id, (await native.saved.snapshot()).revision)
  assert.deepEqual((await native.saved.snapshot()).connections, [])
  assert.deepEqual(JSON.parse(await readFile(f.credentials, 'utf8')).refs, [])
})

test('changed forwards require new authentication, preserve browser identity, and reject unrelated Hosts without changing preferences', async t => {
  const f = await fixture(t), first = await f.host(), second = await f.host(), unrelated = await f.host('/other/project')
  const native = await f.open(), client = f.keep(await RemoteHostClient.connect(`${first.url}/?token=private-login`))
  const id = await native.saved.save(client, location, { name: 'Forward', revision: (await native.saved.snapshot()).revision, rememberSignIn: true, openOnStartup: false })
  const key = credentialRef(`ROVE_${id.replaceAll('-', '_').toUpperCase()}_SESSION`)
  await assert.rejects(RemoteHostClient.restore(second.url, native.ctx.credentials, key), /does not match/)
  assert.equal(second.requests, 0)
  await assert.rejects(native.saved.connect(id, `${unrelated.url}/?token=private-login`, signal()), /different Host workspace/)
  assert.equal(native.saved.get(id).origin, first.url)
  const opened = await native.saved.connect(id, `${second.url}/?token=private-login`, signal()); f.keep(opened.client)
  await native.saved.remember(id, opened.client, location, true)
  assert.equal(native.saved.get(id).origin, second.url)
  assert.equal(native.saved.get(id).partition, location.partition)
  f.keep((await native.saved.connect(id, undefined, signal())).client)
  second.expire()
  await assert.rejects(native.saved.connect(id, undefined, signal()), { kind: 'authentication' })
  assert.equal(native.saved.get(id).workspace, location.workspace)
})

test('locked system storage preserves existing sign-in and still permits credential-free saved connections', async t => {
  const f = await fixture(t), host = await f.host(), native = await f.open()
  const client = f.keep(await RemoteHostClient.connect(`${host.url}/?token=private-login`))
  const id = await native.saved.save(client, location, { name: 'Locked', revision: (await native.saved.snapshot()).revision, rememberSignIn: true, openOnStartup: false })
  const bytes = await readFile(f.credentials)
  f.codec.locked = true
  await assert.rejects(native.saved.remove(id, (await native.saved.snapshot()).revision), /storage is unavailable/)
  assert.equal(native.saved.get(id).name, 'Locked')
  await assert.rejects(native.saved.connect(id, undefined, signal()), /storage is unavailable/)
  await assert.rejects(native.saved.save(client, location, { name: 'Blocked', revision: (await native.saved.snapshot()).revision, rememberSignIn: true, openOnStartup: true }, id), /Unlock system/)
  const metadata = await native.saved.save(client, { ...location, partition: 'persist:rove-remote-' + 'b'.repeat(64) }, { name: 'No sign-in', revision: (await native.saved.snapshot()).revision, rememberSignIn: false, openOnStartup: false })
  assert.equal((await native.saved.snapshot()).connections.find(row => row.id === metadata)!.hasSignIn, false)
  assert.deepEqual(await readFile(f.credentials), bytes)
  await assert.rejects(native.saved.connect(metadata, undefined, signal()), /Enter the current/)
  await native.saved.remove(metadata, (await native.saved.snapshot()).revision)
})

test('failed sign-in refresh preserves encrypted bytes and exposes repair without sending an old Cookie to a changed address', async t => {
  const f = await fixture(t), first = await f.host(), second = await f.host(), native = await f.open()
  const client = f.keep(await RemoteHostClient.connect(`${first.url}/?token=private-login`))
  const id = await native.saved.save(client, location, { name: 'Refresh', revision: (await native.saved.snapshot()).revision, rememberSignIn: true, openOnStartup: true })
  const bytes = await readFile(f.credentials)
  const opened = await native.saved.connect(id, `${second.url}/?token=private-login`, signal()); f.keep(opened.client)
  const encrypt = f.codec.encryptString
  f.codec.encryptString = () => { throw new Error('Encryption backend failed') }
  await native.saved.remember(id, opened.client, location, true)
  assert.match((await native.saved.snapshot()).connections[0]!.error!, /sign-in could not be saved/)
  await native.saved.remember(id, opened.client, { ...location, sessionId: 'selected-after-failure' })
  assert.match((await native.saved.snapshot()).connections[0]!.error!, /sign-in could not be saved/)
  assert.deepEqual(await readFile(f.credentials), bytes)
  const before = second.requests
  await assert.rejects(native.saved.connect(id, undefined, signal()), /does not match/)
  assert.equal(second.requests, before)
  f.codec.encryptString = encrypt
  await native.saved.save(opened.client, location, { name: 'Refresh', revision: (await native.saved.snapshot()).revision, rememberSignIn: true, openOnStartup: true }, id)
  assert.equal((await native.saved.snapshot()).connections[0]!.error, undefined)
  f.keep((await native.saved.connect(id, undefined, signal())).client)
})

test('managed SSH projects retain startup preferences without storing Host credentials and reject unrelated project metadata', async t => {
  const f = await fixture(t), host = await f.host(), native = await f.open()
  const client = f.keep(await RemoteHostClient.connect(`${host.url}/?token=private-login`))
  f.codec.locked = true
  const ssh = { destination: 'development', localPort: Number(new URL(host.url).port), remotePort: 40123, project: '/remote/project' }
  const id = await native.saved.save(client, { ...location, ssh }, { name: 'SSH project', revision: (await native.saved.snapshot()).revision, rememberSignIn: false, openOnStartup: true })
  assert.deepEqual(native.saved.startup(), [id])
  assert.equal((await native.saved.snapshot()).connections[0]!.hasSignIn, false)
  await assert.rejects(native.saved.save(client, { ...location, ssh: { ...ssh, project: '/other/project' } }, {
    name: 'Wrong project', revision: (await native.saved.snapshot()).revision, rememberSignIn: false, openOnStartup: true,
  }, id), /Invalid saved SSH/)
  assert.equal(native.saved.get(id).ssh?.project, '/remote/project')
  await native.saved.setStartup(id, false, (await native.saved.snapshot()).revision)
  await native.saved.setStartup(id, true, (await native.saved.snapshot()).revision)
  await native.ctx.fiber.dispose()
  const reopened = await f.open()
  assert.deepEqual(reopened.saved.startup(), [id])
  assert.deepEqual(reopened.saved.get(id).ssh, ssh)
  const authenticated = await reopened.saved.connect(id, `${host.url}/?token=private-login`, signal()); f.keep(authenticated.client)
  assert.doesNotMatch(await readFile(f.settings, 'utf8'), /private-cookie|private-login|dsh-auth/)
})
