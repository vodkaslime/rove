import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { ChangeSet } from '@codemirror/state'
import { EditorState } from 'prosemirror-state'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentAccess } from '../src/host/document-access.js'
import { LiveTextAuthority } from '../src/host/live-text.js'
import { NativeDocumentCodec } from '../src/host/native-document.js'
import { documentText } from '../src/shared/document.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-access-')), dataHome = join(root, '.rove')
  const runtime = await createDesktopRuntime({ rootDir: root, dataHome, profile: null })
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), access = repo.accessScope(runtime.ctx.credentials), store = new DocumentAccess(runtime.ctx.credentials, root)
  const markdown = await repo.saveSourceFile('Notes/shared.md', '\ufeff# Shared\r\nOriginal writing.\r\n', null)
  let native = await repo.create('Shared native')
  native = await repo.save(native.path, { ...native.document, blocks: [
    { id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Original native', styles: { bold: true } }] },
    { id: 'opaque', type: 'future-provider', props: { exact: { values: [1, 'two', true] } }, content: [] },
  ] }, native.version)
  await writeFile(join(root, 'Notes/private.md'), '# Unshared private content\n')
  t.after(async () => { await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  return { root, dataHome, runtime, repo, repository, access, store, markdown, native,
    read: (path: string) => readFile(join(root, path), 'utf8'),
    invite: (role: 'read' | 'write' = 'read', path = 'Notes/shared.md', fileVersion: string = markdown.version) =>
      access.create({ path, fileVersion, name: 'Invited Ada', role, hours: 24 }) }
}

test('original credential storage retains only hashes, isolates workspaces and guards competing management', async t => {
  const f = await fixture(t), invitation = await f.invite(), before = await f.store.list()
  assert.equal(before.length, 1); assert.equal(before[0]?.name, 'Invited Ada')
  const record = await f.runtime.ctx.credentials.readRecord(f.store.key)
  assert.ok(record && record.kind === 'grant')
  assert.ok(!JSON.stringify(record).includes(invitation.token.split('.')[1]!))
  assert.ok(!JSON.stringify(before).includes('secretHash'))
  assert.equal((await new DocumentAccess(f.runtime.ctx.credentials, f.root).authenticate(invitation.token)).id, invitation.grant.id)
  await assert.rejects(new DocumentAccess(f.runtime.ctx.credentials, f.root + '/different').authenticate(invitation.token), /invitation is unavailable/)
  const changes = await Promise.allSettled(['Ada A', 'Ada B'].map(name => f.access.update(invitation.grant.id, invitation.grant.version, { name, role: 'write', hours: 24 })))
  assert.equal(changes.filter(row => row.status === 'fulfilled').length, 1)
  assert.equal(changes.filter(row => row.status === 'rejected').length, 1)
  const current = (await f.access.list())[0]!
  await assert.rejects(f.access.revoke(current.id, invitation.grant.version), /access changed/)
  await assert.rejects(f.access.remove(current.id, current.version), /access changed/)
  const revoked = await f.access.revoke(current.id, current.version)
  await assert.rejects(f.store.authenticate(invitation.token), /invitation is unavailable/)
  await f.access.remove(revoked.id, revoked.version)
  assert.deepEqual(await f.access.list(), [])
})

test('Markdown guests cannot escalate role, choose another path, forge names or submit after downgrade/revocation', async t => {
  const f = await fixture(t), invitation = await f.invite(), guest = f.access.guest(invitation.token), opened = await guest.open()
  assert.equal(opened.kind, 'markdown')
  if (opened.kind !== 'markdown') return
  assert.equal(opened.record.text, await f.read('Notes/shared.md'))
  await assert.rejects(guest.text.join('Notes/private.md', opened.record.version, 'read'), /invitation is unavailable/)
  await assert.rejects(guest.text.join(opened.record.path, opened.record.version, 'write'), /invitation is unavailable/)
  const reader = await guest.text.join(opened.record.path, opened.record.version, 'read')
  const changes = ChangeSet.of({ from: reader.text.length, insert: 'Denied' }, reader.text.length).toJSON()
  await assert.rejects(guest.text.exchange({ ...reader, updates: [{ sequence: 1, changes }] }), /read-only access/)
  assert.equal(await f.read(opened.record.path), reader.text)
  const following = await guest.text.exchange({ ...reader, updates: [], presence: { name: 'Forged Owner', selection: null } })
  assert.equal(following.peers?.find(row => row.clientID === reader.clientID)?.name, 'Invited Ada')
  const writable = await f.access.update(invitation.grant.id, invitation.grant.version, { name: 'Invited Writer', role: 'write', hours: 24 })
  const writer = await guest.text.join(opened.record.path, opened.record.version, 'write')
  const accepted = await guest.text.exchange({ ...writer, updates: [{ sequence: 1, changes }] })
  assert.equal(await f.read(opened.record.path), reader.text + 'Denied')
  assert.equal(accepted.peers?.find(row => row.clientID === writer.clientID)?.name, 'Invited Writer')
  const downgraded = await f.access.update(writable.id, writable.version, { name: 'Invited Reader', role: 'read', hours: 24 })
  await assert.rejects(guest.text.exchange({ ...writer, version: accepted.version, updates: [] }), /invitation is unavailable/)
  const latest = await guest.open()
  assert.equal(latest.grant.role, 'read')
  const newReader = await guest.text.join(opened.record.path, accepted.fileVersion, 'read')
  await f.access.revoke(downgraded.id, downgraded.version)
  await assert.rejects(guest.open(), /invitation is unavailable/)
  await assert.rejects(guest.text.exchange({ ...newReader, updates: [] }), /invitation is unavailable/)
  assert.equal(await f.read(opened.record.path), reader.text + 'Denied')
})

test('native grants bind document identity and enforce original rich steps, metadata roles and saved history', async t => {
  const f = await fixture(t), invitation = await f.invite('read', f.native.path, f.native.version), guest = f.access.guest(invitation.token)
  const access = await guest.blocks(), read = await access.join(f.native.path, f.native.version, 'read')
  const codec = new NativeDocumentCodec(read.record.document), state = EditorState.create({ doc: codec.schema.nodeFromJSON(read.node) })
  const steps = state.tr.insertText('Guest ', 3).steps.map(step => step.toJSON())
  await assert.rejects(access.exchange({ ...read, steps }), /read-only access/)
  await assert.rejects(access.join(f.native.path, f.native.version, 'write'), /invitation is unavailable/)
  const writable = await f.access.update(invitation.grant.id, invitation.grant.version, { name: 'Native Writer', role: 'write', hours: 24 })
  const writer = await access.join(f.native.path, f.native.version, 'write')
  const saved = await access.exchange({ ...writer, steps, presence: { name: 'Impersonated name', selection: null } })
  const record = await f.repo.open(f.native.path)
  assert.ok(documentText(record.document.blocks).includes('Guest Original native'))
  assert.deepEqual(record.document.blocks[1], f.native.document.blocks[1])
  assert.ok((await f.repo.history(f.native.path)).entries.length >= 2)
  assert.equal(saved.peers?.find(row => row.clientID === writer.clientID)?.name, 'Native Writer')
  await f.access.revoke(writable.id, writable.version)
  await assert.rejects(access.exchange({ ...writer, version: saved.version, steps: [] }), /invitation is unavailable/)
  const replacementGrant = await f.invite('read', f.native.path, record.version)
  await writeFile(join(f.root, f.native.path), JSON.stringify({ ...record.document, id: randomUUID() }))
  const replacement = f.access.guest(replacementGrant.token)
  await assert.rejects(replacement.open(), /invitation is unavailable/)
  const other = await f.repo.open(f.native.path)
  await assert.rejects((await replacement.blocks()).join(other.path, other.version, 'read'), /invitation is unavailable/)
})

test('expiry, corrupt credentials and unknown fields fail closed without replacing records', async t => {
  const f = await fixture(t)
  let now = Date.now()
  const store = new DocumentAccess(f.runtime.ctx.credentials, f.root, () => now)
  const invitation = await store.create({ path: 'Notes/shared.md', name: 'Timed', role: 'read', hours: 1 })
  now += 3600000
  await assert.rejects(store.authenticate(invitation.token), /invitation is unavailable/)
  await assert.rejects(store.update(invitation.grant.id, invitation.grant.version, { name: 'No renewal', role: 'write', hours: 24 }), /access changed/)
  const original = await f.runtime.ctx.credentials.readRecord(store.key)
  assert.ok(original?.kind === 'grant')
  const damaged = { kind: 'grant' as const, payload: { ...(original.payload as object), unexpectedSecret: 'must not be published' } }
  await f.runtime.ctx.credentials.modifyRecord(store.key, async () => damaged)
  await assert.rejects(store.list(), /access records are unavailable/)
  await assert.rejects(store.authenticate(invitation.token), /invitation is unavailable/)
  await assert.rejects(store.create({ path: 'Notes/shared.md', name: 'Denied', role: 'read', hours: 24 }), /access records are unavailable/)
  assert.deepEqual(await f.runtime.ctx.credentials.readRecord(store.key), damaged)
})

test('native roots, explicit Markdown access, stale files, policy and scope withdrawal retain their separate authorities', async t => {
  const f = await fixture(t)
  await assert.rejects(f.invite('write', 'Notes/shared.md', 'stale'), /access changed/)
  for (const path of ['../outside.md', '.rove/private.md', 'Notes/assets/private.md', 'Notes/private.txt'])
    await assert.rejects(f.invite('read', path))
  const invitation = await f.invite(), guest = f.access.guest(invitation.token), joined = await guest.text.join('Notes/shared.md', f.markdown.version, 'read')
  const nativeInvitation = await f.invite('read', f.native.path, f.native.version), nativeGuest = f.access.guest(nativeInvitation.token)
  f.repo.setLibraryFolders(['Writing'])
  assert.equal((await guest.open()).record.path, 'Notes/shared.md')
  await guest.text.exchange({ ...joined, updates: [] })
  await assert.rejects(nativeGuest.open(), /valid location/)
  f.repo.setLibraryFolders(['Notes'])
  const denied = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  const deniedAccess = denied.accessScope(f.runtime.ctx.credentials)
  t.after(() => deniedAccess.dispose())
  await assert.rejects(deniedAccess.create({ path: 'Notes/shared.md', fileVersion: f.markdown.version, role: 'write', name: 'No writes', hours: 24 }), /policy/)
  await guest.dispose()
  await assert.rejects(guest.open(), /invitation is unavailable/)
  await f.access.dispose()
  assert.throws(() => f.access.guest(invitation.token), /Live editing ended/)
  await assert.rejects(f.access.list(), /Live editing ended/)
})

test('invitation limits and explicit revocation/removal bound persistent records', async t => {
  const f = await fixture(t)
  await f.invite()
  const record = await f.runtime.ctx.credentials.readRecord(f.store.key)
  assert.ok(record?.kind === 'grant')
  const value = record.payload as { grants: Record<string, unknown>[] }
  await f.runtime.ctx.credentials.modifyRecord(f.store.key, async () => ({
    kind: 'grant', payload: { ...value, grants: Array.from({ length: 64 }, () => ({ ...value.grants[0], id: randomUUID() })) },
  }))
  const full = await f.access.list()
  assert.equal(full.length, 64)
  await assert.rejects(f.invite(), /already has 64/)
  assert.equal((await f.access.list()).length, 64)
  const revoked = await f.access.revoke(full[0]!.id, full[0]!.version)
  await f.access.remove(revoked.id, revoked.version)
  await f.invite()
  assert.equal((await f.access.list()).length, 64)
})

test('a shared Markdown path replaced by a symbolic link cannot disclose another file', async t => {
  const f = await fixture(t), invitation = await f.invite(), guest = f.access.guest(invitation.token)
  const before = await f.read('Notes/private.md')
  await rm(join(f.root, 'Notes/shared.md'))
  await symlink(join(f.root, 'Notes/private.md'), join(f.root, 'Notes/shared.md'))
  await assert.rejects(guest.open(), /symbolic/)
  await assert.rejects(guest.text.join('Notes/shared.md', f.markdown.version, 'read'), /symbolic/)
  assert.equal(await f.read('Notes/private.md'), before)
})

test('admission is rechecked after a pending read and before a pending write reaches disk', async () => {
  let version = 'v1', content = 'abc', allowed = true, reads = 0, saves = 0
  let readGate = Promise.resolve(), writeGate = Promise.resolve(), enteredRead = () => {}, enteredWrite = () => {}
  let tail: Promise<unknown> = Promise.resolve()
  const authority = new LiveTextAuthority({
    run: work => { const next = tail.then(work); tail = next.catch(() => {}); return next },
    read: async path => { reads++; enteredRead(); await readGate; return { path, text: content, version } },
    version: async () => version,
    writable: async () => { enteredWrite(); await writeGate },
    save: async (_path, text) => { saves++; content = text; version = 'v' + (saves + 1); return { version } },
  })
  const access = authority.scope(async path => {
    if (!allowed || path !== 'shared.md') throw new Error('Access withdrawn')
    return { id: 'grant', name: 'Bound name' }
  })
  await assert.rejects(access.join('secret.md', version, 'read'), /withdrawn/)
  assert.equal(reads, 0)
  let releaseRead!: () => void
  readGate = new Promise(resolve => { releaseRead = resolve })
  const reading = new Promise<void>(resolve => { enteredRead = resolve })
  const pending = access.join('shared.md', version, 'read')
  await reading; allowed = false; releaseRead()
  await assert.rejects(pending, /withdrawn/)
  allowed = true
  const joined = await access.join('shared.md', version, 'write')
  let releaseWrite!: () => void
  writeGate = new Promise(resolve => { releaseWrite = resolve })
  const writing = new Promise<void>(resolve => { enteredWrite = resolve })
  const submission = access.exchange({ ...joined, updates: [{ sequence: 1, changes: ChangeSet.of({ from: 3, insert: 'new' }, 3).toJSON() }] })
  await writing; allowed = false; releaseWrite()
  await assert.rejects(submission, /withdrawn/)
  assert.equal(saves, 0); assert.equal(content, 'abc')
  await access.dispose()
})

test('grants survive original provider restart and remain revoked after another restart', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-access-restart-')), dataHome = join(root, '.rove')
  let runtime = await createDesktopRuntime({ rootDir: root, dataHome, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  let store = new DocumentAccess(runtime.ctx.credentials, root)
  const invitation = await store.create({ path: 'Notes/shared.md', name: 'Persistent grant', role: 'write', hours: 24 })
  await runtime.dispose(); runtime = await createDesktopRuntime({ rootDir: root, dataHome, profile: null })
  store = new DocumentAccess(runtime.ctx.credentials, root)
  assert.equal((await store.authenticate(invitation.token)).role, 'write')
  await store.revoke(invitation.grant.id, invitation.grant.version)
  await runtime.dispose(); runtime = await createDesktopRuntime({ rootDir: root, dataHome, profile: null })
  await assert.rejects(new DocumentAccess(runtime.ctx.credentials, root).authenticate(invitation.token), /invitation is unavailable/)
})
