import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile, symlink, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { request } from 'node:http'
import { ChangeSet } from '@codemirror/state'
import { EditorState } from 'prosemirror-state'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentAccess, documentResourceId } from '../src/host/document-access.js'
import { NativeDocumentCodec } from '../src/host/native-document.js'
import { mountDocumentCollaboration } from '../src/host/document-collaboration-server.js'
import { markdownResourceHref, resourceUrl } from '../src/shared/markdown-resources.js'
import type { DocumentAccessResource, DocumentAccessRole } from '../src/shared/document-access.js'
import type { NoteAsset } from '../src/shared/document.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYZkAAAAASUVORK5CYII=', 'base64')
const chunks = async function* (bytes: Uint8Array) { for (let offset = 0; offset < bytes.length; offset += 32768) yield bytes.subarray(offset, offset + 32768) }
async function fixture(t: test.TestContext, kind: 'native' | 'markdown' = 'native', sourcePath = 'Notes/media.md') {
  const root = await mkdtemp(join(tmpdir(), 'rove-shared-media-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null }), original = runtime.ctx.fs
  let held: { path: string; enter(): void; wait: Promise<void>; release(): void } | undefined
  let intake: (() => void) | undefined
  const fs = new Proxy(original, { get(target, key) {
    if (key === 'readByteRange') return async (...args: Parameters<typeof original.readByteRange>) => {
      const gate = held
      if (gate && original.processPath(args[0]) === join(root, gate.path)) { gate.enter(); await gate.wait; held = undefined }
      return original.readByteRange(...args)
    }
    const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value
  } })
  const originalAttachments = runtime.ctx.attachments
  const attachments = new Proxy(originalAttachments, { get(target, key) {
    if (key === 'saveFileStream') return (...args: Parameters<typeof originalAttachments.saveFileStream>) => { intake?.(); intake = undefined; return originalAttachments.saveFileStream(...args) }
    const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = new DocumentRepository(fs, attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const scopes = [repo.accessScope(runtime.ctx.credentials)], access = scopes[0]!, store = new DocumentAccess(runtime.ctx.credentials, root)
  let server: Awaited<ReturnType<typeof mountDocumentCollaboration>> | undefined
  t.after(async () => { held?.release(); await server?.dispose(); await Promise.all(scopes.map(scope => scope.dispose())); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const asset = await repo.importAsset(await runtime.ctx.attachments.saveFile({ name: 'image.png', data: png }), 'image/png')
  await writeFile(join(root, 'Notes/manual.pdf'), Buffer.from('%PDF-1.7\nReviewed document\n%%EOF\n'))
  await writeFile(join(root, 'Notes/private.txt'), 'Unshared workspace secret')
  let path: string, version: string
  if (kind === 'native') {
    let note = await repo.create('Media note')
    note = await repo.save(note.path, { ...note.document, blocks: [{ id: 'image', type: 'image', props: { url: resourceUrl(asset.path), name: asset.name, alt: 'Shared' } }] }, note.version)
    path = note.path; version = note.version
  } else {
    path = sourcePath
    await mkdir(dirname(join(root, path)), { recursive: true })
    version = (await repo.saveSourceFile(path, '# Shared\n![Shared](' + markdownResourceHref(path, asset.path) + ')\n[PDF](' + markdownResourceHref(path, 'Notes/manual.pdf') + ')\n', null)).version
  }
  const preview = () => access.previewResources(path, version)
  const invite = async (role: DocumentAccessRole = 'write', include = true) => access.create({ path, fileVersion: version, role, hours: 24, name: role === 'write' ? 'Writer' : 'Reader', resources: include ? (await preview()).resources : [] })
  return { root, runtime, repo, access, store, path, version, asset, preview, invite,
    read: () => readFile(join(root, path), 'utf8'),
    restartScope: () => { const scope = repo.accessScope(runtime.ctx.credentials); scopes.push(scope); return scope },
    waitForUpload: () => new Promise<void>(resolve => { intake = resolve }),
    holdRead(target: string) { let enter!: () => void, release!: () => void; const started = new Promise<void>(resolve => { enter = resolve }), wait = new Promise<void>(resolve => { release = resolve }); held = { path: target, enter, wait, release }; return { started, release } },
    async network() { server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }); return { origin: 'http://127.0.0.1:' + server.port, dispose: server.dispose } },
  }
}

for (const [path, folder] of [['readme.md', 'Notes'], ['Outside library/资料/subfolder/note.markdown', 'Outside library/资料/subfolder']] as const) {
  test(`Markdown sharing outside discovery roots preserves scoped writing and attachment paths: ${path}`, async t => {
    const f = await fixture(t, 'markdown', path), invitation = await f.invite(), reader = await f.invite('read')
    const guest = f.access.guest(invitation.token), readOnly = f.access.guest(reader.token), before = await f.read()
    // Discovery settings are not the authority for an explicitly shared source.
    f.repo.setLibraryFolders(['Other notes'])
    const opened = await guest.open(); assert.equal(opened.record.path, path)
    const bytes = Buffer.from('Uploaded outside the discovery library.\n中文\n')
    const uploaded = await guest.upload({ name: 'shared file.txt', mediaType: 'text/plain', bytes: bytes.length }, chunks(bytes))
    assert.equal(uploaded.asset.path, folder + '/assets/' + createHash('sha256').update(bytes).digest('hex') + '/shared file.txt')
    assert.deepEqual(await readFile(join(f.root, uploaded.asset.path)), bytes)
    assert.equal(await f.read(), before)
    assert.deepEqual(Buffer.from((await readOnly.resource(uploaded.resource.id, 0, 512)).data, 'base64'), bytes)
    await assert.rejects(readOnly.upload({ name: 'denied.txt', mediaType: 'text/plain', bytes: bytes.length }, chunks(bytes)), /invitation is unavailable/)
    const joined = await guest.text.join(path, opened.record.version, 'write')
    const insert = '\n[Uploaded file](' + markdownResourceHref(path, uploaded.asset.path) + ')\n'
    await guest.text.exchange({ ...joined, updates: [{ sequence: 1, changes: ChangeSet.of({ from: joined.text.length, insert }, joined.text.length).toJSON() }] })
    assert.equal(await f.read(), before + insert)
    const reopened = f.restartScope().guest(invitation.token)
    assert.equal((await reopened.open()).record.path, path)
    assert.deepEqual(Buffer.from((await reopened.resource(uploaded.resource.id, 0, 512)).data, 'base64'), bytes)
    const restricted = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
    const scope = restricted.accessScope(f.runtime.ctx.credentials); t.after(() => scope.dispose())
    let consumed = false
    await assert.rejects(scope.guest(invitation.token).upload({ name: 'blocked.txt', mediaType: 'text/plain', bytes: bytes.length }, (async function* () { consumed = true; yield bytes })()), /policy/)
    assert.equal(consumed, false)
    const current = (await f.access.list()).find(row => row.id === invitation.grant.id)!
    await f.access.revoke(current.id, current.version)
    await assert.rejects(reopened.open(), /invitation is unavailable/)
  })
}

for (const kind of ['native', 'markdown'] as const) test(`${kind} guest-authored links cannot authorize an unrelated managed attachment`, async t => {
  const f = await fixture(t, kind), bytes = Buffer.from('Private attachment bytes')
  const privateAsset = await f.repo.importAsset(await f.runtime.ctx.attachments.saveFile({ name: 'private.txt', data: bytes }), 'text/plain')
  const target = await f.runtime.ctx.fs.resolve(privateAsset.path, { cwd: f.root }), info = await f.runtime.ctx.fs.stat(target)
  const invitation = await f.invite(), guest = f.access.guest(invitation.token), opened = await guest.open()
  if (opened.kind === 'markdown') {
    const joined = await guest.text.join(opened.record.path, opened.record.version, 'write')
    await guest.text.exchange({ ...joined, updates: [{ sequence: 1, changes: ChangeSet.of({ from: joined.text.length, insert: '\n[Stolen](' + privateAsset.path.slice(6) + ')\n' }, joined.text.length).toJSON() }] })
  } else {
    const access = await guest.blocks(), joined = await access.join(opened.record.path, opened.record.version, 'write'), codec = new NativeDocumentCodec(joined.record.document)
    const state = EditorState.create({ doc: codec.schema.nodeFromJSON(joined.node) })
    await access.exchange({ ...joined, steps: state.tr.setNodeMarkup(2, undefined, { ...state.doc.nodeAt(2)!.attrs, url: resourceUrl(privateAsset.path) }).steps.map(step => step.toJSON()) })
  }
  assert.ok(!(await guest.resources()).some(row => row.path === privateAsset.path))
  await assert.rejects(guest.resource(documentResourceId(privateAsset.path, info!.version), 0, 512), /shared attachment/)
  assert.deepEqual(await readFile(join(f.root, privateAsset.path)), bytes)
})

for (const kind of ['native', 'markdown'] as const) {
  test(`${kind} reviewed attachments retain exact range bytes, survive a new scope and require explicit permission`, async t => {
    const f = await fixture(t, kind), preview = await f.preview(), invitation = await f.invite('read'), guest = f.access.guest(invitation.token)
    assert.deepEqual(preview.errors, []); assert.equal(preview.resources.length, kind === 'native' ? 1 : 2)
    const resource = preview.resources.find(row => row.path === f.asset.path)!
    const first = await guest.resource(resource.id, 0, 17), rest = await guest.resource(resource.id, 17, 512 * 1024)
    assert.deepEqual(Buffer.concat([Buffer.from(first.data, 'base64'), Buffer.from(rest.data, 'base64')]), png)
    assert.equal((await guest.resource(resource.id, png.length, 512)).data, '')
    await assert.rejects(guest.resource('f'.repeat(64), 0, 512), /shared attachment/)
    const reopened = f.restartScope().guest(invitation.token)
    assert.deepEqual(await reopened.resources(), preview.resources)
    const documentOnly = await f.invite('read', false)
    await assert.rejects(f.access.guest(documentOnly.token).resource(resource.id, 0, 512), /shared attachment/)
    const stat = await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve('Notes/private.txt', { cwd: f.root }))
    const forged = { ...resource, id: documentResourceId('Notes/private.txt', stat!.version), path: 'Notes/private.txt', name: 'private.txt', version: stat!.version, bytes: stat!.size!, mediaType: 'text/plain' }
    await assert.rejects(f.access.replaceResources(invitation.grant.id, invitation.grant.version, f.version, [forged]), /attachments changed/)
    const revoked = await f.access.replaceResources(invitation.grant.id, invitation.grant.version, f.version, [])
    await assert.rejects(guest.resource(resource.id, 0, 512), /shared attachment/)
    await guest.open()
    await f.access.replaceResources(revoked.id, revoked.version, f.version, preview.resources)
    assert.deepEqual(Buffer.from((await guest.resource(resource.id, 0, 512)).data, 'base64'), png)
  })

  test(`${kind} changed and symlink-replaced attachments are denied even when their path remains in the document`, async t => {
    const f = await fixture(t, kind), invitation = await f.invite('read'), guest = f.access.guest(invitation.token), resource = invitation.grant.resources!.find(row => row.path === f.asset.path)!
    await rm(join(f.root, f.asset.path)); await writeFile(join(f.root, f.asset.path), 'Replacement secret')
    await assert.rejects(guest.resource(resource.id, 0, 512), /shared attachment/)
    await assert.rejects(f.access.create({ path: f.path, fileVersion: f.version, name: 'Stale', role: 'read', hours: 24, resources: [resource] }), /attachments changed/)
    await rm(join(f.root, f.asset.path)); await symlink(join(f.root, 'Notes/private.txt'), join(f.root, f.asset.path))
    await assert.rejects(guest.resource(resource.id, 0, 512), /shared attachment/)
    assert.ok((await f.preview()).errors.some(row => row.path === resource.path))
    assert.equal((await guest.open()).grant.id, invitation.grant.id)
  })

  test(`${kind} streamed writer uploads become available to document peers and enter original collaborative saving`, async t => {
    const f = await fixture(t, kind), writerGrant = await f.invite(), readerGrant = await f.invite('read')
    const writer = f.access.guest(writerGrant.token), reader = f.access.guest(readerGrant.token), before = await f.read()
    const bytes = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(100000, 23)])
    const uploaded = await writer.upload({ name: 'recording.wav', mediaType: 'audio/wav', bytes: bytes.length }, chunks(bytes))
    assert.equal(uploaded.asset.path, f.path.slice(0, f.path.lastIndexOf('/')) + '/assets/' + createHash('sha256').update(bytes).digest('hex') + '/recording.wav')
    assert.deepEqual(await readFile(join(f.root, uploaded.asset.path)), bytes); assert.equal(await f.read(), before)
    assert.deepEqual(Buffer.from((await reader.resource(uploaded.resource.id, 0, 512 * 1024)).data, 'base64'), bytes)
    const opened = await writer.open()
    if (opened.kind === 'markdown') {
      const joined = await writer.text.join(opened.record.path, opened.record.version, 'write'), insert = '\n[Recording](' + uploaded.asset.path.slice(6) + ')\n'
      await writer.text.exchange({ ...joined, updates: [{ sequence: 1, changes: ChangeSet.of({ from: joined.text.length, insert }, joined.text.length).toJSON() }] })
    } else {
      const blocks = await writer.blocks(), joined = await blocks.join(opened.record.path, opened.record.version, 'write')
      const codec = new NativeDocumentCodec(joined.record.document), state = EditorState.create({ doc: codec.schema.nodeFromJSON(joined.node) })
      const node = state.doc.nodeAt(2)!
      const tr = state.tr.setNodeMarkup(2, undefined, { ...node.attrs, url: resourceUrl(uploaded.asset.path) })
      await blocks.exchange({ ...joined, steps: tr.steps.map(step => step.toJSON()) })
    }
    assert.ok((await f.read()).includes(kind === 'native' ? encodeURIComponent(uploaded.asset.path) : uploaded.asset.path.slice(6)))
    const unrelated = await f.repo.saveSourceFile('Notes/other.md', '# Unrelated\n', null)
    const other = await f.access.create({ path: 'Notes/other.md', fileVersion: unrelated.version, name: 'Other', role: 'read', hours: 24 })
    await assert.rejects(f.access.guest(other.token).resource(uploaded.resource.id, 0, 512), /shared attachment/)
  })
}

test('readers cannot upload and malformed byte counts never publish workspace assets or resource grants', async t => {
  const f = await fixture(t), reader = f.access.guest((await f.invite('read')).token), writer = f.access.guest((await f.invite()).token)
  let consumed = false
  const data = async function* () { consumed = true; yield png }
  await assert.rejects(reader.upload({ name: 'denied.png', mediaType: 'image/png', bytes: png.length }, data()), /invitation is unavailable/)
  assert.equal(consumed, false)
  const before = await writer.resources()
  for (const bytes of [png.length - 1, png.length + 1]) await assert.rejects(writer.upload({ name: 'bad.png', mediaType: 'image/png', bytes }, chunks(png)))
  await assert.rejects(writer.upload({ name: '../escape.png', mediaType: 'image/png', bytes: png.length }, chunks(png)), /named attachment/)
  assert.deepEqual(await writer.resources(), before)
  assert.ok(!(await readdir(join(f.root, 'Notes/assets', createHash('sha256').update(png).digest('hex')))).includes('bad.png'))
})

test('resource withdrawal during a delayed read denies its bytes without disrupting ordinary document access', async t => {
  const f = await fixture(t), invitation = await f.invite('read'), guest = f.access.guest(invitation.token), resource = invitation.grant.resources![0]!
  const gate = f.holdRead(resource.path), pending = guest.resource(resource.id, 0, 512), denied = assert.rejects(pending, /shared attachment/)
  await gate.started
  await f.store.replaceResources(invitation.grant.id, invitation.grant.version, [])
  gate.release(); await denied; await guest.open()
})

test('authenticated close retires a session even while all four request slots are occupied', async t => {
  const f = await fixture(t), invitation = await f.invite('read'), network = await f.network()
  const headers = { Authorization: 'Bearer ' + invitation.token, 'Content-Type': 'application/json' }
  const opened = await (await fetch(network.origin + '/collaborate/open', { method: 'POST', headers, body: '{}' })).json() as { value: { session: string } }
  const route = network.origin + '/collaborate/' + opened.value.session
  const resource = invitation.grant.resources![0]!, gate = f.holdRead(resource.path)
  const pending = Array.from({ length: 4 }, () => fetch(route + '/resources/read', { method: 'POST', headers, body: JSON.stringify({ id: resource.id, offset: 0, length: 512 }) }))
  await gate.started
  try {
    // Wait until the carrier observes all four in-flight reads. A fifth read
    // is rejected; close must remain available to the same authenticated owner.
    let full = false
    for (let attempt = 0; attempt < 10 && !full; attempt++) {
      const probe = await fetch(route + '/resources/list', { method: 'POST', headers, body: '{}' })
      full = probe.status === 429; await probe.arrayBuffer()
    }
    assert.equal(full, true)
    const closing = fetch(route + '/close', { method: 'POST', headers, body: '{}', signal: AbortSignal.timeout(5000) })
    // The carrier removes admission immediately, while the original repository
    // deliberately drains accepted I/O before completing its scope disposal.
    let retired = false
    for (let attempt = 0; attempt < 10 && !retired; attempt++) {
      const probe = await fetch(route + '/resources/list', { method: 'POST', headers, body: '{}' })
      retired = probe.status === 401; await probe.arrayBuffer()
    }
    assert.equal(retired, true); gate.release()
    const closed = await closing; assert.equal(closed.status, 200); await closed.arrayBuffer()
  } finally { gate.release() }
  for (const response of await Promise.all(pending)) { assert.equal(response.status, 403); await response.arrayBuffer() }
})

test('filesystem policy still rejects guest asset publication before consuming submitted bytes', async t => {
  const f = await fixture(t), invitation = await f.invite()
  const repo = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  const access = repo.accessScope(f.runtime.ctx.credentials); t.after(() => access.dispose())
  let consumed = false
  await assert.rejects(access.guest(invitation.token).upload({ name: 'blocked.png', mediaType: 'image/png', bytes: png.length }, (async function* () { consumed = true; yield png })()), /policy/)
  assert.equal(consumed, false)
})

for (const action of ['revoke', 'dispose', 'downgrade'] as const) test(`upload ${action} during intake retains no workspace publication and does not block the document queue`, { timeout: 15000 }, async t => {
  const f = await fixture(t), invitation = await f.invite(), guest = f.access.guest(invitation.token)
  let entered!: () => void, release!: () => void
  const started = new Promise<void>(resolve => { entered = resolve }), wait = new Promise<void>(resolve => { release = resolve })
  t.after(() => release())
  const stream = async function* () { entered(); await wait; yield png }
  const pending = guest.upload({ name: 'interrupted.png', mediaType: 'image/png', bytes: png.length }, stream()), denied = assert.rejects(pending)
  await started
  // Owner operations remain available while network intake awaits another byte.
  assert.equal((await f.access.list()).length, 1)
  if (action === 'revoke') await f.access.revoke(invitation.grant.id, invitation.grant.version)
  if (action === 'downgrade') await f.access.update(invitation.grant.id, invitation.grant.version, { name: 'Reader', role: 'read', hours: 24 })
  if (action === 'dispose') { await guest.dispose(); release() } else release()
  await denied
  assert.ok(!(await readdir(join(f.root, 'Notes/assets', createHash('sha256').update(png).digest('hex')))).includes('interrupted.png'))
})

async function http<T>(origin: string, route: string, token: string, value: unknown = {}, upload?: { bytes: Buffer; name: string; mediaType: string }) {
  return new Promise<{ status: number; value: T; body: string }>((resolve, reject) => {
    const body = upload?.bytes ?? Buffer.from(JSON.stringify(value))
    const req = request(origin + '/collaborate/' + route, { method: 'POST', headers: { authorization: 'Bearer ' + token,
      'content-type': upload ? 'application/octet-stream' : 'application/json', 'content-length': String(body.length),
      ...(upload ? { 'x-rove-file-name': encodeURIComponent(upload.name), 'x-rove-media-type': upload.mediaType } : {}) } }, res => {
      const parts: Buffer[] = []; res.on('data', part => parts.push(part)); res.on('end', () => {
        const body = Buffer.concat(parts).toString(); resolve({ status: res.statusCode!, value: body ? JSON.parse(body).value as T : undefined as T, body })
      })
    }); req.on('error', reject); req.end(body)
  })
}
test('actual HTTP resources retain concurrent bounded reads, streamed uploads and revoked media refusal', async t => {
  const f = await fixture(t, 'markdown'), writer = await f.invite(), reader = await f.invite('read'), network = await f.network()
  const a = await http<{ session: string }>(network.origin, 'open', writer.token), b = await http<{ session: string }>(network.origin, 'open', reader.token)
  const list = await http<DocumentAccessResource[]>(network.origin, b.value.session + '/resources/list', reader.token)
  assert.equal(list.status, 200); assert.equal(list.value.length, 2)
  const resource = list.value.find(row => row.path === f.asset.path)!
  const reads = await Promise.all([0, 1, 2].map(offset => http<{ data: string }>(network.origin, b.value.session + '/resources/read', reader.token, { id: resource.id, offset, length: 10 })))
  for (const [index, row] of reads.entries()) { assert.equal(row.status, 200); assert.deepEqual(Buffer.from(row.value.data, 'base64'), png.subarray(index, index + 10)) }
  const bytes = Buffer.alloc(700000, 37), uploaded = await http<{ asset: NoteAsset; resource: DocumentAccessResource }>(network.origin, a.value.session + '/resources/upload', writer.token, {}, { bytes, name: '网络 audio.wav', mediaType: 'audio/wav' })
  assert.equal(uploaded.status, 200); assert.deepEqual(await readFile(join(f.root, uploaded.value.asset.path)), bytes)
  const first = await http<{ data: string }>(network.origin, b.value.session + '/resources/read', reader.token, { id: uploaded.value.resource.id, offset: 0, length: 512 * 1024 })
  const last = await http<{ data: string }>(network.origin, b.value.session + '/resources/read', reader.token, { id: uploaded.value.resource.id, offset: 512 * 1024, length: 512 * 1024 })
  assert.deepEqual(Buffer.concat([Buffer.from(first.value.data, 'base64'), Buffer.from(last.value.data, 'base64')]), bytes)
  assert.equal((await http(network.origin, b.value.session + '/resources/read', reader.token, { id: resource.id, path: 'Notes/private.txt', offset: 0, length: 512 })).status, 400)
  const current = (await f.access.list()).find(row => row.id === reader.grant.id)!
  await f.access.revoke(current.id, current.version)
  assert.equal((await http(network.origin, b.value.session + '/resources/read', reader.token, { id: uploaded.value.resource.id, offset: 0, length: 512 })).status, 403)
  assert.equal(await readFile(join(f.root, 'Notes/private.txt'), 'utf8'), 'Unshared workspace secret')
})

test('stopping the original HTTP listener cancels incomplete upload intake and drains its original storage', { timeout: 15000 }, async t => {
  const f = await fixture(t), invitation = await f.invite(), network = await f.network()
  const opened = await http<{ session: string }>(network.origin, 'open', invitation.token), started = f.waitForUpload()
  const req = request(network.origin + '/collaborate/' + opened.value.session + '/resources/upload', { method: 'POST', headers: {
    authorization: 'Bearer ' + invitation.token, 'content-type': 'application/octet-stream', 'content-length': '10000',
    'x-rove-file-name': 'unfinished.wav', 'x-rove-media-type': 'audio/wav',
  } })
  const closed = new Promise<void>(resolve => { req.once('error', () => resolve()); req.once('close', () => resolve()) })
  req.write('RIFF'); await started; await network.dispose(); await closed
  assert.ok(!(await f.access.list())[0]!.resources!.some(row => row.name === 'unfinished.wav'))
  const folders = await readdir(join(f.root, 'Notes/assets'))
  for (const folder of folders) assert.ok(!(await readdir(join(f.root, 'Notes/assets', folder))).includes('unfinished.wav'))
})

test('authorized attachment versions survive actual CredentialProvider restart and withdrawn resources remain withdrawn', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-resource-restart-'))
  let runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  let repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  t.after(async () => { await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const source = await repo.saveSourceFile('Notes/media.md', '![Photo](image.png)\n', null)
  await writeFile(join(root, 'Notes/image.png'), png)
  const preview = await access.previewResources('Notes/media.md', source.version)
  const invitation = await access.create({ path: 'Notes/media.md', fileVersion: source.version, name: 'Persistent reader', role: 'read', hours: 24, resources: preview.resources })
  const restart = async () => {
    await access.dispose(); await runtime.dispose(); runtime = await createDesktopRuntime({ rootDir: root, profile: null })
    repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()); access = repo.accessScope(runtime.ctx.credentials)
  }
  await restart()
  assert.deepEqual(Buffer.from((await access.guest(invitation.token).resource(preview.resources[0]!.id, 0, 512)).data, 'base64'), png)
  await access.replaceResources(invitation.grant.id, invitation.grant.version, source.version, [])
  await restart()
  await assert.rejects(access.guest(invitation.token).resource(preview.resources[0]!.id, 0, 512), /shared attachment/)
})
