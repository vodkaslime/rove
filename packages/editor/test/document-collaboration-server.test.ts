import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import WebServer from '@deepseek-ai/dsh-host-webserver'
import { ChangeSet } from '@codemirror/state'
import { EditorState } from 'prosemirror-state'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentCollaborationServer, mountDocumentCollaboration } from '../src/host/document-collaboration-server.js'
import { NativeDocumentCodec } from '../src/host/native-document.js'
import { DocumentAccess } from '../src/host/document-access.js'
import type { LiveTextJoined, LiveTextResponse } from '../src/shared/live-text.js'
import type { LiveBlockJoined, LiveBlockResponse } from '../src/shared/live-blocks.js'
import { documentText } from '../src/shared/document.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

type Access = ReturnType<DocumentRepository['accessScope']>
type Opened = Awaited<ReturnType<ReturnType<Access['guest']>['open']>> & { session: string }
async function wire<T = unknown>(origin: string, path: string, token = '', value: unknown = {}, options: { method?: string; headers?: Record<string, string>; raw?: string } = {}) {
  return new Promise<{ status: number; headers: import('node:http').IncomingHttpHeaders; body: string; value: T }>((resolve, reject) => {
    const req = request(origin + path, { method: options.method ?? 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...options.headers } }, res => {
      const chunks: Buffer[] = []
      res.on('data', bytes => chunks.push(bytes)); res.on('end', () => {
        const body = Buffer.concat(chunks).toString()
        resolve({ status: res.statusCode!, headers: res.headers, body, value: body ? JSON.parse(body).value as T : undefined as T })
      })
    }); req.on('error', reject); req.end(options.raw ?? JSON.stringify(value))
  })
}
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-network-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const original = runtime.ctx.fs
  let heldWrite: { path: string; entered(): void; wait: Promise<void>; release(): void } | undefined
  const fs = new Proxy(original, { get(target, key) {
    if (key === 'writeText') return async (...args: Parameters<typeof original.writeText>) => {
      const held = heldWrite
      if (held && original.processPath(args[0]) === join(root, held.path)) {
        held.entered(); await held.wait; heldWrite = undefined
      }
      return original.writeText(...args)
    }
    const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const access = repo.accessScope(runtime.ctx.credentials), parent = new Context()
  await parent.plugin(WebServer, { host: '127.0.0.1', port: 0 })
  parent.webServer.register({ kind: 'prefix', path: '/api', handler(_req, res) { res.end('Private workspace API') } })
  const privatePort = parent.webServer.port
  let now = Date.now(), activeGuests = 0
  const bounded = { guest(token: string) {
    const guest = access.guest(token); activeGuests++; let closed = false
    return { ...guest, async dispose() { if (!closed) { closed = true; activeGuests-- } await guest.dispose() } }
  } }
  let server!: Awaited<ReturnType<typeof mountDocumentCollaboration>>
  await parent.plugin({ name: 'editor-network-fixture', async apply(ctx: Context) {
    server = await mountDocumentCollaboration(ctx, bounded, { host: '127.0.0.1', port: 0 }, () => now)
  } })
  t.after(async () => { heldWrite?.release(); await server.dispose(); await access.dispose(); await parent.fiber.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const text = '# Shared\nOriginal writing.\n', savedMarkdown = await repo.saveSourceFile('Notes/shared.md', text, null)
  const markdown = { ...savedMarkdown, path: 'Notes/shared.md', text }
  await repo.saveSourceFile('Notes/private.md', '# Unshared secret\n', null)
  let native = await repo.create('Native network')
  native = await repo.save(native.path, { ...native.document, blocks: [
    { id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Original native', styles: { bold: true } }] },
    { id: 'opaque', type: 'future-block', props: { exact: [1, true, 'keep'] }, content: [] },
  ] }, native.version)
  const origin = 'http://127.0.0.1:' + server.port
  const invite = (role: 'read' | 'write' = 'write', path = markdown.path, fileVersion: string = markdown.version) => access.create({ path, fileVersion, role, name: 'Invited Ada', hours: 24 })
  const open = (token: string) => wire<Opened>(origin, '/collaborate/open', token)
  const call = <T>(session: string, method: string, token: string, input: unknown = {}) => wire<T>(origin, '/collaborate/' + session + '/' + method, token, input)
  return { root, repo, access, parent, server, privatePort, origin, markdown, native, invite, open, call,
    credentials: new DocumentAccess(runtime.ctx.credentials, root),
    holdWrite(path: string) {
      let entered!: () => void, release!: () => void
      const started = new Promise<void>(resolve => { entered = resolve }), wait = new Promise<void>(resolve => { release = resolve })
      heldWrite = { path, entered, wait, release }; return { started, release }
    },
    guests: () => activeGuests, advance: () => { now += 120001 }, read: (path: string) => readFile(join(root, path), 'utf8') }
}

test('independent HTTP Markdown sessions edit through the original authority and immediately enforce role changes and revocation', async t => {
  const f = await fixture(t), invitation = await f.invite(), a = await f.open(invitation.token), b = await f.open(invitation.token)
  assert.equal(a.status, 200); assert.equal(b.status, 200); assert.notEqual(a.value.session, b.value.session)
  assert.equal(a.value.kind, 'markdown'); assert.ok(!a.body.includes(invitation.token)); assert.ok(!a.body.includes(f.root))
  const writer = (await f.call<LiveTextJoined>(a.value.session, 'text/join', invitation.token, { fileVersion: f.markdown.version, role: 'write' })).value
  const reader = (await f.call<LiveTextJoined>(b.value.session, 'text/join', invitation.token, { fileVersion: f.markdown.version, role: 'read' })).value
  const updates = [{ sequence: 1, changes: ChangeSet.of({ from: writer.text.length, insert: 'Network writing.\n' }, writer.text.length).toJSON() }]
  const saved = await f.call<LiveTextResponse>(a.value.session, 'text/exchange', invitation.token, { ...writer, updates, presence: { name: 'Forged Owner', selection: null } })
  assert.equal(saved.status, 200); assert.equal(await f.read(f.markdown.path), writer.text + 'Network writing.\n')
  assert.equal(saved.value.peers?.find(row => row.clientID === writer.clientID)?.name, 'Invited Ada')
  const received = await f.call<LiveTextResponse>(b.value.session, 'text/exchange', invitation.token, { ...reader, updates: [] })
  assert.deepEqual(received.value.updates, saved.value.updates)
  assert.equal((await f.call(b.value.session, 'text/exchange', invitation.token, { ...reader, updates })).status, 409)
  const downgraded = await f.access.update(invitation.grant.id, invitation.grant.version, { name: 'Reader', role: 'read', hours: 24 })
  assert.equal((await f.call(a.value.session, 'text/exchange', invitation.token, { ...writer, version: saved.value.version, updates: [] })).status, 403)
  assert.equal(f.guests(), 1)
  await f.access.revoke(downgraded.id, downgraded.version)
  assert.equal((await f.call(b.value.session, 'open', invitation.token)).status, 403)
  assert.equal((await f.open(invitation.token)).status, 403); assert.equal(f.guests(), 0)
  assert.equal(await f.read('Notes/private.md'), '# Unshared secret\n')
})

test('HTTP native steps preserve rich data and history and cannot use another session membership', async t => {
  const f = await fixture(t), invitation = await f.invite('write', f.native.path, f.native.version)
  const a = (await f.open(invitation.token)).value, b = (await f.open(invitation.token)).value
  const joined = (await f.call<LiveBlockJoined>(a.session, 'blocks/join', invitation.token, { fileVersion: f.native.version, role: 'write' })).value
  const codec = new NativeDocumentCodec(joined.record.document), state = EditorState.create({ doc: codec.schema.nodeFromJSON(joined.node) })
  const steps = state.tr.insertText('Network ', 3).steps.map(step => step.toJSON())
  assert.equal((await f.call(b.session, 'blocks/exchange', invitation.token, { ...joined, steps })).status, 409)
  const saved = await f.call<LiveBlockResponse>(a.session, 'blocks/exchange', invitation.token, { ...joined, steps })
  assert.equal(saved.status, 200)
  const record = await f.repo.open(f.native.path)
  assert.match(documentText(record.document.blocks), /Network Original native/)
  assert.deepEqual(record.document.blocks[1], f.native.document.blocks[1]); assert.ok((await f.repo.history(f.native.path)).entries.length >= 2)
  assert.equal((await f.call(a.session, 'text/join', invitation.token, { fileVersion: record.version, role: 'write' })).status, 400)
  await f.call(a.session, 'blocks/leave', invitation.token, joined)
  assert.equal((await f.call(a.session, 'blocks/exchange', invitation.token, { ...joined, version: saved.value.version, steps: [] })).status, 409)
})

test('original WebServer isolation excludes workspace APIs, paths, attachments and cross-origin credential use', async t => {
  const f = await fixture(t), invitation = await f.invite(), opened = (await f.open(invitation.token)).value
  assert.equal(f.parent.webServer.port, f.privatePort); assert.notEqual(f.server.port, f.privatePort)
  const privateBody = await new Promise<string>((resolve, reject) => { const req = request('http://127.0.0.1:' + f.privatePort + '/api', res => { let body = ''; res.on('data', chunk => { body += chunk }); res.on('end', () => resolve(body)) }); req.on('error', reject); req.end() })
  assert.equal(privateBody, 'Private workspace API')
  for (const path of ['/api', '/api/rove/invoke', '/rpc', '/files/Notes/private.md', '/.rove', '/collaborate/open?file=Notes/private.md', '/collaborate/%6fpen', '/collaborate/' + opened.session + '/assets/Notes/private.md']) {
    assert.equal((await wire(f.origin, path, invitation.token)).status, 404, path)
  }
  assert.equal((await f.call(opened.session, 'text/join', invitation.token, { path: 'Notes/private.md', fileVersion: f.markdown.version, role: 'write' })).status, 400)
  assert.equal((await wire(f.origin, '/collaborate/open', invitation.token, {}, { headers: { origin: 'https://outside.example' } })).status, 403)
  assert.equal((await wire(f.origin, '/collaborate/open', invitation.token, {}, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403)
  assert.equal((await wire(f.origin, '/collaborate/open', '', {}, { headers: { cookie: 'token=' + invitation.token } })).status, 401)
  for (const method of ['GET', 'HEAD', 'OPTIONS', 'PUT']) assert.equal((await wire(f.origin, '/collaborate/open', invitation.token, {}, { method })).status, 405)
  const allowed = await wire(f.origin, '/collaborate/open', invitation.token, {}, { headers: { origin: f.origin } })
  assert.equal(allowed.status, 200); assert.equal(allowed.headers['cache-control'], 'no-store'); assert.equal(allowed.headers['access-control-allow-origin'], undefined)
  assert.equal(allowed.headers['referrer-policy'], 'no-referrer'); assert.match(String(allowed.headers['content-security-policy']), /default-src 'none'/)
})

test('bounded sessions expire, close, reject foreign tokens and release failed admission without evicting another reader', async t => {
  const f = await fixture(t), invitation = await f.invite(), other = await f.invite('read')
  for (let i = 0; i < 8; i++) assert.equal((await f.open(invitation.grant.id + '.' + 'x'.repeat(43))).status, 403)
  assert.equal(f.guests(), 0)
  const opened = (await f.open(invitation.token)).value
  assert.equal((await f.call(opened.session, 'open', other.token)).status, 401)
  assert.equal((await f.call(opened.session, 'open', invitation.token)).status, 200)
  for (let i = 0; i < 3; i++) assert.equal((await f.open(invitation.token)).status, 200)
  assert.equal((await f.open(invitation.token)).status, 429); assert.equal(f.guests(), 4)
  assert.equal((await f.call(opened.session, 'close', invitation.token)).status, 200)
  assert.equal((await f.call(opened.session, 'open', invitation.token)).status, 401); assert.equal(f.guests(), 3)
  f.advance()
  const fresh = await f.open(invitation.token); assert.equal(fresh.status, 200); assert.equal(f.guests(), 1)
  await f.server.dispose(); assert.equal(f.guests(), 0); await assert.rejects(f.open(invitation.token))
})

test('malformed, oversized and unsupported HTTP bodies never enter an editor or expose internal diagnostics', async t => {
  const f = await fixture(t), invitation = await f.invite()
  for (const raw of ['[]', 'null', '{', '"text"']) assert.equal((await wire(f.origin, '/collaborate/open', invitation.token, {}, { raw })).status, 400)
  assert.equal((await wire(f.origin, '/collaborate/open', invitation.token, {}, { headers: { 'content-type': 'text/plain' } })).status, 415)
  assert.equal((await wire(f.origin, '/collaborate/open', invitation.token, {}, { headers: { 'content-encoding': 'gzip' } })).status, 415)
  assert.equal((await wire(f.origin, '/collaborate/open', invitation.token, {}, { headers: { 'content-length': '3000000' } })).status, 413)
  assert.equal((await wire(f.origin, '/collaborate/open', invitation.token, {}, { raw: JSON.stringify({ content: 'x'.repeat(2200000) }) })).status, 413)
  assert.equal(f.guests(), 0)
  const opened = (await f.open(invitation.token)).value
  const rejected = await f.call(opened.session, 'text/exchange', invitation.token, { bad: 'payload' })
  assert.equal(rejected.status, 409); assert.ok(!rejected.body.includes(f.root)); assert.ok(!rejected.body.includes('stack'))
  assert.equal(await f.read(f.markdown.path), f.markdown.text)
})

test('aborted HTTP intake releases its request and leaves the original server usable', { timeout: 15000 }, async t => {
  const f = await fixture(t), invitation = await f.invite(), ctx = new Context(), carrier = new DocumentCollaborationServer(f.access)
  await ctx.plugin(WebServer, { host: '127.0.0.1', port: 0 })
  let entered!: () => void, completed!: () => void
  const started = new Promise<void>(resolve => { entered = resolve }), finished = new Promise<void>(resolve => { completed = resolve })
  ctx.webServer.register({ kind: 'prefix', path: '/collaborate', async handler(req, res) {
    entered(); await carrier.handle(req, res); completed()
  } })
  t.after(async () => { await carrier.dispose(); await ctx.fiber.dispose() })
  const origin = 'http://127.0.0.1:' + ctx.webServer.port
  const req = request(origin + '/collaborate/open', { method: 'POST', headers: { authorization: 'Bearer ' + invitation.token, 'content-type': 'application/json', 'content-length': '1000' } })
  req.on('error', () => {}); req.write('{'); await started; req.destroy(); await finished
  assert.equal((await wire(origin, '/collaborate/open', invitation.token)).status, 200)
  await carrier.dispose()
  assert.equal((await wire(origin, '/collaborate/open', invitation.token)).status, 503)
})

for (const kind of ['markdown', 'native'] as const) for (const stop of ['revoke', 'dispose'] as const) {
  test(`${kind} HTTP ${stop} drains an admitted filesystem write but cannot acknowledge or accept another request`, { timeout: 30000 }, async t => {
    const f = await fixture(t), record = kind === 'markdown' ? f.markdown : f.native
    const invitation = await f.invite('write', record.path, record.version), opened = (await f.open(invitation.token)).value
    const route = kind === 'markdown' ? 'text' : 'blocks'
    const joined = await f.call<LiveTextJoined | LiveBlockJoined>(opened.session, route + '/join', invitation.token, { fileVersion: record.version, role: 'write' })
    let input: unknown
    if ('text' in joined.value) {
      const writer = joined.value
      input = { ...writer, updates: [{ sequence: 1, changes: ChangeSet.of({ from: writer.text.length, insert: 'Admitted writing.\n' }, writer.text.length).toJSON() }] }
    } else {
      const writer = joined.value, codec = new NativeDocumentCodec(writer.record.document)
      const state = EditorState.create({ doc: codec.schema.nodeFromJSON(writer.node) })
      input = { ...writer, steps: state.tr.insertText('Admitted writing. ', 3).steps.map(step => step.toJSON()) }
    }
    const gate = f.holdWrite(record.path), pending = f.call(opened.session, route + '/exchange', invitation.token, input)
    await gate.started
    // Cross-process credential withdrawal is independent of this repository's
    // in-flight queue. A committed file must survive a lost authorization reply.
    let stopping: Promise<void> | undefined
    if (stop === 'revoke') await f.credentials.revoke(invitation.grant.id, invitation.grant.version)
    else stopping = f.server.dispose()
    gate.release()
    assert.equal((await pending).status, stop === 'revoke' ? 403 : 503)
    await stopping
    const saved = await f.read(record.path)
    assert.equal(saved.split('Admitted writing.').length - 1, 1)
    if (kind === 'native') assert.deepEqual(JSON.parse(saved).blocks[1], f.native.document.blocks[1])
    if (stop === 'revoke') {
      assert.equal((await f.call(opened.session, route + '/exchange', invitation.token, input)).status, 401)
      assert.equal((await f.open(invitation.token)).status, 403)
    } else await assert.rejects(f.open(invitation.token))
    assert.equal(await f.read(record.path), saved); assert.equal(f.guests(), 0)
  })
}
