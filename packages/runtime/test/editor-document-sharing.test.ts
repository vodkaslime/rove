import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from './desktop-runtime.js'
import { editorHostFixture } from './editor-host-fixture.js'
import type { DocumentSharingConfiguration, DocumentSharingStatus } from '../../editor/src/shared/document-collaboration.js'
import type { DocumentAccessInvitation } from '../../editor/src/shared/document-access.js'
import type { NoteRecord } from '../../editor/src/shared/document.js'
import { DocumentCollaborationTransport } from '../../editor/src/client/document-collaboration-transport.js'

test('shipped Host starts only on explicit settings, retains the port, serves the original recipient and closes guest sessions on stop', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-sharing-host-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const call = await editorHostFixture(runtime.ctx, 'sharing-owner')
  let config = await call<DocumentSharingConfiguration>('sharing.configuration')
  assert.deepEqual(config.value, { enabled: false, host: '127.0.0.1', port: 0 })
  assert.deepEqual(await call('sharing.status'), { running: false, origins: [] })
  assert.equal(await call('sharing.document', { path: 'Notes/missing.rove.json' }), false)
  const note = await call<NoteRecord>('notes.create', { title: 'Shared from Host' }), original = await readFile(join(root, note.path))
  const invitation = await call<DocumentAccessInvitation>('access.create', { input: { path: note.path, fileVersion: note.version, name: 'Writer', role: 'write', hours: 1 } })
  config = await call('sharing.configure', { value: { ...config.value, enabled: true }, revision: config.revision })
  const status = await call<DocumentSharingStatus>('sharing.status')
  assert.equal(status.running, true, status.error); assert.ok(status.port)
  assert.equal(config.value.port, status.port)
  assert.equal(await call('sharing.document', { path: note.path, documentId: note.document.id }), true)
  assert.equal(await call('sharing.document', { path: note.path, documentId: 'another-document' }), false)
  assert.equal(await call('sharing.document', { path: 'Notes/other.rove.json', documentId: note.document.id }), false)
  const origin = status.origins[0]!, response = await fetch(origin + '/share/')
  assert.equal(response.status, 200); assert.match(await response.text(), /app.js/)
  for (const path of ['/api', '/rpc', '/files', '/private.txt', '/share/source-inputs.json', '/share/build-inputs.json']) assert.equal((await fetch(origin + path)).status, 404)
  assert.ok(!JSON.stringify(config).includes(invitation.token)); assert.ok(!JSON.stringify(await call('access.list')).includes(invitation.token))
  const client = await DocumentCollaborationTransport.connect(origin, invitation.token)
  assert.equal(client.opened.kind, 'native')
  const joined = await client.joinBlocks(note.version, 'write'); assert.equal(joined.role, 'write')
  await assert.rejects(call('sharing.configure', { value: { enabled: false }, revision: config.revision - 1 }))
  config = await call('sharing.configure', { value: { ...config.value, enabled: false }, revision: config.revision })
  assert.equal((await call<DocumentSharingStatus>('sharing.status')).running, false)
  assert.equal(await call('sharing.document', { path: note.path, documentId: note.document.id }), false)
  await assert.rejects(fetch(origin + '/share/'))
  await assert.rejects(client.refresh())
  await client.dispose()
  config = await call('sharing.configure', { value: { ...config.value, enabled: true }, revision: config.revision })
  assert.equal((await call<DocumentSharingStatus>('sharing.status')).port, status.port)
  const reopened = await DocumentCollaborationTransport.connect(origin, invitation.token); await reopened.dispose()
  await call('access.revoke', { id: invitation.grant.id, version: invitation.grant.version })
  assert.equal(await call('sharing.document', { path: note.path, documentId: note.document.id }), false)
  assert.deepEqual(await readFile(join(root, note.path)), original)
  assert.equal(runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})
