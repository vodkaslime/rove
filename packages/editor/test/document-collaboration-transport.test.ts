import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { EditorState as TextState } from '@codemirror/state'
import { history as textHistory, undo as textUndo } from '@codemirror/commands'
import { EditorState, type Transaction } from 'prosemirror-state'
import { history, undo } from 'prosemirror-history'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { mountDocumentCollaboration } from '../src/host/document-collaboration-server.js'
import { NativeDocumentCodec } from '../src/host/native-document.js'
import { DocumentCollaborationTransport } from '../src/client/document-collaboration-transport.js'
import { DocumentResources } from '../src/client/document-resources.js'
import { DocumentBuffer } from '../src/client/document-buffer.js'
import { LiveBlockSession } from '../src/client/live-block-session.js'
import { LiveTextSession } from '../src/client/live-text-session.js'
import { fileText, sourceText } from '../src/client/source-text.js'
import { resourceUrl, workspaceAsset } from '../src/shared/markdown-resources.js'
import { documentAsset } from '../src/shared/media.js'
import { documentText } from '../src/shared/document.js'
import { documentAccessDenied, documentResourceDenied } from '../src/shared/document-access.js'
import { sharedConnectionClosed, sharedConnectionFailed, sharedResponseInvalid } from '../src/shared/document-collaboration.js'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYZkAAAAASUVORK5CYII=', 'base64')
async function fixture(t: test.TestContext, kind: 'native' | 'markdown' = 'native') {
  const root = await mkdtemp(join(tmpdir(), 'rove-guest-client-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const access = repo.accessScope(runtime.ctx.credentials), clients: DocumentCollaborationTransport[] = [], stops: (() => Promise<unknown>)[] = []
  const asset = await repo.importAsset(await runtime.ctx.attachments.saveFile({ name: 'picture.png', data: png }), 'image/png')
  let path: string, version: string
  if (kind === 'native') {
    const created = await repo.create('Shared writing')
    const saved = await repo.save(created.path, { ...created.document, blocks: [
      { id: 'text', type: 'paragraph', content: [{ type: 'text', text: 'Hello world', styles: {} }] },
      { id: 'image', type: 'image', props: { url: resourceUrl(asset.path), name: asset.name } },
    ] }, created.version)
    path = saved.path; version = saved.version
  } else {
    path = 'Notes/shared.md'; version = (await repo.saveSourceFile(path, '\ufeff# Hello\r\nBody\n![image](' + asset.path.slice(6) + ')\r\n', null)).version
  }
  await writeFile(join(root, 'Notes/private.txt'), 'Private file')
  const server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }), origin = 'http://127.0.0.1:' + server.port
  t.after(async () => {
    for (const stop of stops.reverse()) await stop()
    await Promise.all(clients.map(client => client.dispose())); await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true })
  })
  const invite = async (role: 'read' | 'write' = 'write') => {
    const current = (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(path, { cwd: root })))!
    return access.create({ path, fileVersion: current.version, name: role, role, hours: 24, resources: (await access.previewResources(path, current.version)).resources })
  }
  return { root, runtime, repo, access, path, version, asset, origin, stops, invite,
    async connect(role: 'read' | 'write' = 'write', customFetch?: typeof fetch) {
      const invitation = await invite(role), client = await DocumentCollaborationTransport.connect(origin, invitation.token, { fetch: customFetch })
      clients.push(client); return { client, invitation }
    },
    read: () => readFile(join(root, path), 'utf8'),
  }
}

test('native original buffers over HTTP preserve concurrent edits, undo, lost acknowledgments and private revoked drafts', async t => {
  const f = await fixture(t); let lose = false
  const a = await f.connect('write', async (url, init) => {
    const response = await fetch(url, init)
    if (lose && String(url).endsWith('/blocks/exchange')) { lose = false; await response.arrayBuffer(); throw new TypeError('Simulated lost reply') }
    return response
  }), b = await f.connect()
  const connect = async (client: DocumentCollaborationTransport) => {
    const opened = client.opened; assert.equal(opened.kind, 'native'); if (opened.kind !== 'native') throw new Error('Wrong fixture format')
    const joined = await client.joinBlocks(opened.record.version, 'write'), codec = new NativeDocumentCodec(joined.record.document)
    let wholeSaves = 0
    const buffer = new DocumentBuffer(joined.record, 1, async () => { wholeSaves++; throw new Error('Unexpected workspace save') }, () => {})
    let state = EditorState.create({ doc: codec.schema.nodeFromJSON(joined.node), plugins: [history()] })
    const session = new LiveBlockSession(joined, {
      state: () => state, document: () => buffer.getSnapshot().current.document,
      exchange: request => client.exchangeBlocks(request), leave: () => client.leaveBlocks(joined),
      apply: (transaction, document, saved) => { state = state.apply(transaction); buffer.acceptLive(document, saved) }, changed: () => buffer.liveChanged(),
    })
    buffer.attachLive(session); f.stops.push(() => buffer.dispose())
    const dispatch = (transaction: Transaction) => {
      session.local([transaction]); state = state.apply(transaction)
      buffer.update({ blocks: codec.document(state.doc, buffer.getSnapshot().current.document).blocks })
    }
    return { buffer, session, get state() { return state }, get wholeSaves() { return wholeSaves }, edit: (text: string) => dispatch(state.tr.insertText(text, 3)), undo: () => undo(state, dispatch), flush: () => session.flush(true) }
  }
  const left = await connect(a.client), right = await connect(b.client)
  left.edit('LEFT '); right.edit('RIGHT '); await left.flush(); await right.flush(); await left.flush()
  assert.equal(left.state.doc.textContent, right.state.doc.textContent)
  assert.match(documentText(JSON.parse(await f.read()).blocks), /LEFT/); assert.match(await f.read(), /RIGHT/)
  assert.ok(left.undo()); await left.flush(); await right.flush(); assert.doesNotMatch(await f.read(), /LEFT/)
  lose = true; left.edit('ONCE '); left.buffer.update({ title: 'Changed title' }); await left.flush()
  assert.equal(left.session.error, sharedConnectionFailed); assert.equal(left.buffer.getSnapshot().dirty, true)
  left.edit('LATER '); await left.flush(); await right.flush()
  const saved = await f.read(); assert.equal((saved.match(/ONCE/g) ?? []).length, 1); assert.equal((saved.match(/LATER/g) ?? []).length, 1)
  assert.equal(JSON.parse(saved).title, 'Changed title'); assert.equal(left.buffer.getSnapshot().dirty, false)
  await f.access.revoke(a.invitation.grant.id, a.invitation.grant.version)
  left.edit('PRIVATE '); await left.flush()
  assert.equal(left.session.error, documentAccessDenied); assert.match(left.state.doc.textContent, /PRIVATE/)
  assert.equal(left.buffer.getSnapshot().dirty, true); assert.doesNotMatch(await f.read(), /PRIVATE/)
  assert.equal(left.wholeSaves + right.wholeSaves, 0)
})

test('Markdown original sessions over HTTP preserve exact source, undo and retry without duplicate writes', async t => {
  const f = await fixture(t, 'markdown'); let lose = false
  const a = await f.connect('write', async (url, init) => {
    const response = await fetch(url, init)
    if (lose && String(url).endsWith('/text/exchange')) { lose = false; await response.arrayBuffer(); throw new TypeError('Lost reply') }
    return response
  }), b = await f.connect()
  const connect = async (client: DocumentCollaborationTransport) => {
    const joined = await client.joinText(client.opened.record.version, 'write')
    let state = TextState.create({ doc: joined.text, extensions: [sourceText(joined.text), textHistory()] }), saved = joined.text
    const session = new LiveTextSession(joined, {
      state: () => state, exchange: request => client.exchangeText(request), leave: () => client.leaveText(joined), changed: () => {},
      apply: (transaction, receipt) => { state = transaction.state; if (receipt) saved = receipt.text },
    })
    f.stops.push(() => session.stop())
    const dispatch = (transaction: import('@codemirror/state').Transaction) => { session.local([transaction]); state = transaction.state }
    return { session, get state() { return state }, get saved() { return saved }, edit: (text: string) => dispatch(state.update({ changes: { from: 4, insert: text } })),
      undo: () => textUndo({ state, dispatch }), flush: () => session.flush(true) }
  }
  const left = await connect(a.client), right = await connect(b.client)
  left.edit('LEFT '); right.edit('RIGHT '); await left.flush(); await right.flush(); await left.flush()
  assert.equal(fileText(left.state), fileText(right.state)); assert.ok(left.saved.startsWith('\ufeff# ')); assert.ok(left.saved.includes('\r\nBody\n'))
  assert.equal(await f.read(), left.saved); assert.ok(left.undo()); await left.flush(); await right.flush(); assert.doesNotMatch(await f.read(), /LEFT/)
  lose = true; left.edit('ONCE '); await left.flush(); assert.equal(left.session.error, sharedConnectionFailed)
  left.edit('LATER '); await left.flush(); await right.flush()
  assert.equal((left.saved.match(/ONCE/g) ?? []).length, 1); assert.equal((left.saved.match(/LATER/g) ?? []).length, 1)
  await f.access.revoke(a.invitation.grant.id, a.invitation.grant.version); left.edit('PRIVATE '); await left.flush()
  assert.equal(left.session.error, documentAccessDenied); assert.match(fileText(left.state), /PRIVATE/); assert.doesNotMatch(await f.read(), /PRIVATE/)
})

for (const kind of ['native', 'markdown'] as const) test(`${kind} original leases read authorized bytes and share verified uploads with peers`, async t => {
  const f = await fixture(t, kind), writer = await f.connect(), reader = await f.connect('read')
  const resources = new DocumentResources(reader.client.resourceRequest, url => documentAsset(url) ?? workspaceAsset(url), 'files.resource'); f.stops.push(async () => resources.dispose())
  const lease = resources.acquireBlob(resourceUrl(f.asset.path)); assert.deepEqual(Buffer.from(await (await lease.blob).arrayBuffer()), png); lease.release()
  const privateLease = resources.acquireBlob(resourceUrl('Notes/private.txt')); await assert.rejects(privateLease.blob, { message: documentResourceDenied }); privateLease.release()
  await assert.rejects(writer.client.resourceRequest('files.read', { path: 'Notes/private.txt' }), { message: documentResourceDenied })
  const bytes = Buffer.alloc(700000, 19), file = new File([bytes], '录音.wav', { type: 'audio/wav' })
  const uploaded = await writer.client.upload(file)
  assert.deepEqual(await readFile(join(f.root, uploaded.asset.path)), bytes)
  const incoming = resources.acquireBlob(resourceUrl(uploaded.asset.path))
  assert.deepEqual(Buffer.from(await (await incoming.blob).arrayBuffer()), bytes); incoming.release()
  await assert.rejects(reader.client.upload(file), { message: documentAccessDenied })
  const rows = await f.access.list(), grant = rows.find(row => row.id === reader.invitation.grant.id)!
  await f.access.replaceResources(grant.id, grant.version, reader.client.opened.record.version, [])
  const withdrawn = resources.acquireBlob(resourceUrl(uploaded.asset.path)); await assert.rejects(withdrawn.blob, { message: documentResourceDenied }); withdrawn.release()
  const copy = writer.client.opened; copy.grant.path = 'Notes/private.txt'; assert.notEqual(writer.client.opened.grant.path, copy.grant.path)
  assert.notEqual(writer.client.recoveryIdentity, reader.client.recoveryIdentity)
  assert.ok(!writer.client.recoveryIdentity.includes(writer.invitation.token)); assert.ok(!JSON.stringify(writer.client).includes(writer.invitation.token))
})

test('media requests reserve a connection for live editing and disposal rejects queued work', async t => {
  const f = await fixture(t, 'markdown'); let reads = 0, exchanges = 0
  const pending = new Set<() => void>()
  const { client } = await f.connect('write', async (url, init) => {
    if (String(url).endsWith('/resources/read')) {
      reads++
      await new Promise<void>((resolve, reject) => {
        const aborted = () => { pending.delete(release); reject(new DOMException('Aborted', 'AbortError')) }
        const release = () => { init?.signal?.removeEventListener('abort', aborted); pending.delete(release); resolve() }
        pending.add(release); init?.signal?.addEventListener('abort', aborted, { once: true })
      })
    }
    if (String(url).endsWith('/text/exchange')) exchanges++
    return fetch(url, init)
  })
  const joined = await client.joinText(client.opened.record.version, 'write')
  const work = Array.from({ length: 12 }, () => client.resourceRequest('files.resource', { path: f.asset.path, offset: 0, length: 512 }))
  const settled = Promise.allSettled(work)
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => { clearInterval(timer); reject(new Error('Media did not start')) }, 3000)
    const timer = setInterval(() => { if (reads === 3) { clearTimeout(timeout); clearInterval(timer); resolve() } }, 10)
  })
  await client.exchangeText({ ...joined, updates: [] }); assert.equal(exchanges, 1); assert.equal(reads, 3)
  await client.dispose()
  const results = await settled; assert.ok(results.every(row => row.status === 'rejected')); assert.equal(pending.size, 0)
  await assert.rejects(client.resourceRequest('files.resource', { path: f.asset.path, offset: 0, length: 512 }), { message: sharedConnectionClosed })
  assert.throws(() => client.opened, { message: sharedConnectionClosed })
})

test('credentials use only the selected origin header, with cookies, redirect and referrer disabled', async t => {
  const f = await fixture(t), invitation = await f.invite(); let calls = 0
  const client = await DocumentCollaborationTransport.connect(f.origin, invitation.token, { fetch: async (url, init) => {
    calls++; assert.equal(new URL(String(url)).origin, f.origin)
    assert.ok(!String(url).includes(invitation.token)); assert.equal(init?.credentials, 'omit'); assert.equal(init?.redirect, 'error')
    assert.equal(init?.referrerPolicy, 'no-referrer'); assert.equal(init?.cache, 'no-store')
    assert.ok(new Headers(init?.headers).get('Authorization') === 'Bearer ' + invitation.token)
    return fetch(url, init)
  } })
  await client.refresh(); await client.dispose(); assert.equal(calls, 3)
  for (const origin of [f.origin + '/elsewhere', f.origin + '#secret', 'file:///tmp/doc', 'https://user:password@example.test']) {
    await assert.rejects(DocumentCollaborationTransport.connect(origin, invitation.token, { fetch: async () => { throw new Error('Unexpected fetch') } }), { message: documentAccessDenied })
  }
})

test('redirects, stalled bodies and invalid responses fail without exposing remote messages', async t => {
  const f = await fixture(t), invitation = await f.invite(); let redirected = 0
  const target = createServer((_req, res) => { redirected++; res.end() })
  await new Promise<void>(resolve => target.listen(0, '127.0.0.1', resolve))
  const targetPort = (target.address() as import('node:net').AddressInfo).port
  const redirect = createServer((_req, res) => { res.writeHead(302, { Location: 'http://127.0.0.1:' + targetPort }); res.end() })
  await new Promise<void>(resolve => redirect.listen(0, '127.0.0.1', resolve))
  const stall = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.write('{') })
  await new Promise<void>(resolve => stall.listen(0, '127.0.0.1', resolve))
  t.after(async () => { for (const server of [redirect, target, stall]) { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())) } })
  await assert.rejects(DocumentCollaborationTransport.connect('http://127.0.0.1:' + (redirect.address() as import('node:net').AddressInfo).port, invitation.token), { message: sharedConnectionFailed })
  assert.equal(redirected, 0)
  await assert.rejects(DocumentCollaborationTransport.connect('http://127.0.0.1:' + (stall.address() as import('node:net').AddressInfo).port, invitation.token, { timeoutMs: 60 }), { message: sharedConnectionFailed })
  for (const response of [
    () => new Response(JSON.stringify({ ok: false, message: 'untrusted private error' }), { status: 409, headers: { 'Content-Type': 'application/json' } }),
    () => new Response('{}', { headers: { 'Content-Type': 'application/json', 'Content-Length': String(70 * 1024 * 1024) } }),
    () => new Response('{broken', { headers: { 'Content-Type': 'application/json' } }),
  ]) await assert.rejects(DocumentCollaborationTransport.connect(f.origin, invitation.token, { fetch: async () => response() }), { message: sharedResponseInvalid })
})

test('attachment responses are bounded while streaming even without Content-Length', async t => {
  const f = await fixture(t); let cancelled = false
  const { client } = await f.connect('read', async (url, init) => {
    if (!String(url).endsWith('/resources/read')) return fetch(url, init)
    return new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)) }, cancel() { cancelled = true } }), { headers: { 'Content-Type': 'application/json' } })
  })
  await assert.rejects(client.resourceRequest('notes.asset', { path: f.asset.path, offset: 0, length: 512 }), { message: sharedResponseInvalid })
  assert.equal(cancelled, true)
})
