import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createConnection } from 'node:net'
import { sharingCertificate, sharingHttpsRequest } from './fixtures/sharing-certificate.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentSharingServer, documentSharingListener } from '../src/host/document-sharing-server.js'
import { documentSharingHttpsFailed, documentSharingHttpsRequired, validateDocumentSharingSettings } from '../src/shared/document-collaboration.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

test('HTTPS settings reject ambiguous addresses and never start a plain LAN listener', async () => {
  const value = { enabled: true, host: '0.0.0.0' as const, port: 0, https: { hostname: 'rove.test', certificateFile: '/cert.pem', privateKeyFile: '/key.pem' } }
  for (const hostname of ['https://rove.test', 'rove.test:443', 'rove.test/path', 'rove.test?query', 'rove.test#fragment', 'user@rove.test', 'rove.test ', 'rove.test\\other', '[::1]']) assert.throws(() => validateDocumentSharingSettings({ ...value, https: { ...value.https, hostname } }))
  for (const hostname of ['rove.test', '192.168.1.2']) validateDocumentSharingSettings({ ...value, https: { ...value.https, hostname } })
  assert.throws(() => validateDocumentSharingSettings({ ...value, https: { ...value.https, privateKeyFile: '' } }))
  let mounts = 0
  const server = new DocumentSharingServer({} as never, async () => { mounts++; throw new Error('Unexpected mount') })
  assert.equal((await server.configure({ ...value, https: null })).error, documentSharingHttpsRequired)
  assert.equal(mounts, 0); await server.dispose()
})

test('original HTTPS listener verifies certificates, enforces actual-socket origin and retains access/lifecycle', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-sharing-tls-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const tls = await sharingCertificate(join(root, 'certificates'))
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const server = new DocumentSharingServer(access, documentSharingListener(runtime.ctx, resolve('packages/editor/lib/recipient')))
  t.after(async () => { await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const https = { hostname: tls.hostname, certificateFile: tls.certificateFile, privateKeyFile: tls.privateKeyFile }
  const settings = { enabled: true, host: '0.0.0.0' as const, port: 0, https }
  const status = await server.configure(settings)
  assert.equal(status.running, true, status.error); assert.ok(status.port)
  const port = status.port!, origin = 'https://' + tls.hostname + ':' + port
  assert.deepEqual(status.origins, [origin])
  const wire = (path = '/share/', headers = {}, body?: string) => sharingHttpsRequest(port, tls.ca, tls.hostname, path, headers, body)
  const page = await wire(); assert.equal(page.status, 200); assert.equal(page.authorized, true); assert.match(page.protocol!, /^TLSv1\.[23]$/); assert.match(page.body.toString(), /app.js/)
  await assert.rejects(sharingHttpsRequest(port, undefined, tls.hostname), { code: 'SELF_SIGNED_CERT_IN_CHAIN' })
  await assert.rejects(sharingHttpsRequest(port, tls.ca, 'other.test'), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' })
  for (const path of ['/api', '/rpc', '/files', '/share/source-inputs.json', '/server.key']) assert.equal((await wire(path)).status, 404)
  const note = await repo.create('Encrypted writing'), invitation = await access.create({ path: note.path, fileVersion: note.version, name: 'Writer', role: 'write', hours: 1 })
  const headers = { authorization: 'Bearer ' + invitation.token, 'content-type': 'application/json', origin }
  assert.equal((await wire('/collaborate/open', { ...headers, origin: origin.replace('https:', 'http:'), 'x-forwarded-proto': 'https' }, '{}')).status, 403)
  assert.equal((await wire('/collaborate/open', { ...headers, origin: 'https://other.test' }, '{}')).status, 403)
  const opened = await wire('/collaborate/open', headers, '{}'); assert.equal(opened.status, 200)
  const session = JSON.parse(opened.body.toString()).value.session
  assert.equal((await wire('/collaborate/' + session + '/open', headers, '{}')).status, 200)
  assert.deepEqual((await server.configure({ ...settings, port })).origins, [origin])
  // A TCP client that never sends a TLS handshake must not hold module teardown.
  const unfinished = createConnection(port, '127.0.0.1')
  await new Promise<void>((resolve, reject) => { unfinished.once('connect', resolve); unfinished.once('error', reject) })
  const stopping = server.configure({ ...settings, port, enabled: false })
  let timedOut = false
  const deadline = setTimeout(() => { timedOut = true; unfinished.destroy() }, 2000)
  try { await stopping; assert.equal(timedOut, false, 'Unfinished TLS handshake blocked listener disposal') }
  finally { clearTimeout(deadline); unfinished.destroy() }
  await assert.rejects(wire())
  assert.equal((await server.configure({ ...settings, port })).running, true)
  assert.equal((await wire('/collaborate/' + session + '/open', headers, '{}')).status, 401)
  assert.equal((await wire('/collaborate/open', headers, '{}')).status, 200)
  await access.revoke(invitation.grant.id, invitation.grant.version)
  assert.equal((await wire('/collaborate/open', headers, '{}')).status, 403)
  assert.equal((await server.configure({ ...settings, port, https: null })).error, documentSharingHttpsRequired)
  await assert.rejects(wire())
})

test('bad certificates and keys stop sharing, remain retryable and never expose key bytes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-sharing-tls-failure-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const tls = await sharingCertificate(join(root, 'certificates')), key = await readFile(tls.privateKeyFile)
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const server = new DocumentSharingServer(access, documentSharingListener(runtime.ctx, resolve('packages/editor/lib/recipient')))
  t.after(async () => { await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const settings = { enabled: true, host: '0.0.0.0' as const, port: 0, https: { hostname: tls.hostname, certificateFile: tls.certificateFile, privateKeyFile: tls.privateKeyFile } }
  for (const https of [{ ...settings.https, hostname: 'wrong.test' }, { ...settings.https, certificateFile: '/missing/rove-cert.pem' }, { ...settings.https, privateKeyFile: 'relative.pem' }]) {
    assert.equal((await server.configure({ ...settings, https })).error, documentSharingHttpsFailed)
  }
  await writeFile(tls.privateKeyFile, 'Not a PEM key')
  assert.equal((await server.configure(settings)).error, documentSharingHttpsFailed)
  assert.ok(!JSON.stringify(server.status()).includes(key.toString()))
  await writeFile(tls.privateKeyFile, key)
  const expired = await sharingCertificate(join(root, 'expired'), tls.hostname, 0)
  assert.equal((await server.configure({ ...settings, https: { ...settings.https, certificateFile: expired.certificateFile, privateKeyFile: expired.privateKeyFile } })).error, documentSharingHttpsFailed)
  assert.equal((await server.configure({ ...settings, https: { ...settings.https, privateKeyFile: expired.privateKeyFile } })).error, documentSharingHttpsFailed)
  const active = await server.configure(settings); assert.equal(active.running, true, active.error)
  await rm(tls.privateKeyFile)
  assert.equal((await server.configure({ ...settings, enabled: false })).running, false)
  await assert.rejects(sharingHttpsRequest(active.port!, tls.ca, tls.hostname))
  assert.equal((await server.configure(settings)).error, documentSharingHttpsFailed)
})
