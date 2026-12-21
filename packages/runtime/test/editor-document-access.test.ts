import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from './desktop-runtime.js'
import { editorHostFixture } from './editor-host-fixture.js'
import type { DocumentAccessGrant, DocumentAccessInvitation, DocumentAccessResource } from '../../editor/src/shared/document-access.js'
import type { NoteRecord, NoteAsset } from '../../editor/src/shared/document.js'
import { resourceUrl } from '../../editor/src/shared/markdown-resources.js'

test('original editor Host manages versioned invitations without exposing guest or workspace transport', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-access-host-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const call = await editorHostFixture(runtime.ctx, 'access-owner')
  const note = await call<NoteRecord>('notes.create', { title: 'Invited document' })
  const invitation = await call<DocumentAccessInvitation>('access.create', { input: { path: note.path, fileVersion: note.version, name: 'Ada', role: 'read', hours: 24 } })
  assert.equal(invitation.grant.documentId, note.document.id)
  assert.match(invitation.token, /^[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/)
  const grants = await call<DocumentAccessGrant[]>('access.list')
  assert.equal(grants.length, 1); assert.ok(!JSON.stringify(grants).includes(invitation.token)); assert.ok(!JSON.stringify(grants).includes('secretHash'))
  const updated = await call<DocumentAccessGrant>('access.update', { id: invitation.grant.id, version: invitation.grant.version, input: { name: 'Ada Writer', role: 'write', hours: 1 } })
  await assert.rejects(call('access.revoke', { id: invitation.grant.id, version: invitation.grant.version }), /access changed/)
  const revoked = await call<DocumentAccessGrant>('access.revoke', { id: updated.id, version: updated.version })
  assert.equal(revoked.revoked, true)
  await call('access.remove', { id: revoked.id, version: revoked.version })
  assert.deepEqual(await call('access.list'), [])
  assert.deepEqual((await call<NoteRecord>('notes.open', { path: note.path })).document, note.document)
  assert.equal(runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})

test('original Host previews exact document resources and replaces invitation attachment permissions without changing the source', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-resource-host-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const call = await editorHostFixture(runtime.ctx, 'resource-owner')
  let note = await call<NoteRecord>('notes.create', { title: 'Shared resources' })
  const ref = await runtime.ctx.attachments.saveFile({ name: 'manual.txt', data: Buffer.from('Reviewed attachment') })
  const asset = await call<NoteAsset>('notes.importAsset', { ref, mediaType: 'text/plain' })
  note = await call<NoteRecord>('notes.save', { path: note.path, version: note.version, document: { ...note.document, blocks: [{ id: 'file', type: 'file', props: { url: resourceUrl(asset.path), name: asset.name } }] } })
  const preview = await call<{ fileVersion: string; resources: DocumentAccessResource[]; errors: unknown[] }>('access.resources.preview', { path: note.path, fileVersion: note.version })
  assert.equal(preview.resources.length, 1); assert.deepEqual(preview.errors, []); assert.equal(preview.resources[0]!.path, asset.path)
  const invitation = await call<DocumentAccessInvitation>('access.create', { input: { path: note.path, fileVersion: note.version, name: 'Reader', role: 'read', hours: 24, resources: preview.resources } })
  assert.deepEqual(invitation.grant.resources, preview.resources)
  const removed = await call<DocumentAccessGrant>('access.resources.replace', { id: invitation.grant.id, version: invitation.grant.version, fileVersion: note.version, resources: [] })
  assert.deepEqual(removed.resources, [])
  await assert.rejects(call('access.resources.replace', { id: invitation.grant.id, version: invitation.grant.version, fileVersion: note.version, resources: preview.resources }), /access changed/)
  assert.deepEqual((await call<NoteRecord>('notes.open', { path: note.path })).document, note.document)
  assert.equal(runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})
