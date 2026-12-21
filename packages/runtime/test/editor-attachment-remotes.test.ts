import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createClientTransport } from '../src/client-transport.js'
import type { AttachmentPeerFrame, AttachmentPeerReview, AttachmentCleanupPreview, AttachmentCleanupResult, AttachmentTrashPreview, AttachmentTrashDeleted } from '../../editor/src/types.js'

test('original generated editor Remotes validate input, carry independent streams and withdraw with their owner', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-remotes-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const transport = await createClientTransport(runtime.ctx), page = transport.createPage()
  const controllers: AbortController[] = []
  const recoveryId = crypto.randomUUID()
  t.after(async () => { for (const controller of controllers) controller.abort(); await transport.closeAll(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const invoke = async (method: string, args: object) => {
    const id = crypto.randomUUID()
    return (await page.request(id, '/api/roveEditorAttachments/' + method, { type: 'client-request', rpcId: id, method: 'roveEditorAttachments/' + method, payload: { args } })).result
  }
  const workspaceId = runtime.ctx.workspaceRegistry.list().find(workspace => workspace.path === root)!.id
  const open = async () => {
    const controller = new AbortController(); controllers.push(controller)
    const iterable = await runtime.ctx.typertGateway.stream({ namespace: 'roveEditorAttachments', method: 'follow', args: { request: { workspaceId, pageId: crypto.randomUUID(), recoveryId, recoveryLock: true } }, signal: controller.signal })
    const stream = iterable[Symbol.asyncIterator](), first = (await stream.next()).value as AttachmentPeerFrame
    assert.equal(first.type, 'ready')
    return { controller, ticket: first.ticket, stream }
  }
  const first = await open(), second = await open()
  const pending = invoke('review', { workspaceId, ticket: first.ticket })
  for (const peer of [first, second]) {
    const frame = (await peer.stream.next()).value as AttachmentPeerFrame
    const reported = await invoke('report', { request: { workspaceId, ticket: peer.ticket, requestId: frame.requestId, references: { references: [], errors: [] } } })
    assert.equal(reported.ok, true); if (reported.ok) assert.equal(reported.value, true)
  }
  const result = await pending; assert.equal(result.ok, true)
  if (result.ok) { const review = result.value as AttachmentPeerReview; assert.equal(review.responding, 2); assert.deepEqual(review.errors, []) }
  const invalid = await invoke('report', { request: { workspaceId, ticket: first.ticket, requestId: 'invalid', references: { references: 'wrong', errors: [] } } })
  assert.equal(invalid.ok, false); if (!invalid.ok) assert.equal(invalid.error.code, 'gateway/input-invalid')
  assert.equal(runtime.ctx.typert.local.get('roveEditorAttachments/follow')?.mode, 'stream')
  assert.deepEqual(runtime.ctx.typert.local.get('roveEditorAttachments/follow')?.cancellation, { parameter: 'signal' })
  const repository = runtime.ctx.roveDocuments.forWorkspace(root)
  const asset = await repository.importAsset(await runtime.ctx.attachments.saveFile({ data: Buffer.from('Gateway cleanup'), name: 'gateway.txt' }), 'text/plain')
  const respond = async () => {
    for (const peer of [first, second]) {
      const frame = (await peer.stream.next()).value as AttachmentPeerFrame
      assert.equal(frame.type, 'hold')
      const result = await invoke('report', { request: { workspaceId, ticket: peer.ticket, requestId: frame.requestId, references: { references: [], errors: [] } } })
      assert.equal(result.ok, true)
    }
  }
  const released = async () => { for (const peer of [first, second]) assert.equal(((await peer.stream.next()).value as AttachmentPeerFrame).type, 'release') }
  const previewing = invoke('previewCleanup', { workspaceId, ticket: first.ticket }); await respond()
  const preview = await previewing; assert.equal(preview.ok, true); await released()
  if (!preview.ok) assert.fail('Guarded preview failed')
  const files = (preview.value as AttachmentCleanupPreview).files
  assert.deepEqual(files.map(file => file.path), [asset.path])
  const invalidFiles = await invoke('cleanup', { workspaceId, ticket: first.ticket, files: [{ path: asset.path, bytes: 'wrong' }] })
  assert.equal(invalidFiles.ok, false); if (!invalidFiles.ok) assert.equal(invalidFiles.error.code, 'gateway/input-invalid')
  const cleaning = invoke('cleanup', { workspaceId, ticket: first.ticket, files }); await respond()
  const cleaned = await cleaning; assert.equal(cleaned.ok, true); await released()
  if (cleaned.ok) assert.equal((cleaned.value as AttachmentCleanupResult).moved.length, 1)
  await assert.rejects(readFile(join(root, asset.path)), { code: 'ENOENT' })
  const trash = await repository.attachmentTrash(); assert.equal(trash.entries.length, 1)
  await repository.restoreAttachmentTrash(trash.entries[0]!.key, 'reviewed')
  assert.equal(await readFile(join(root, asset.path), 'utf8'), 'Gateway cleanup')
  const invalidDeletion = await invoke('deleteTrash', { workspaceId, ticket: first.ticket, entries: [{ key: trash.entries[0]!.key, copies: 'invalid' }] })
  assert.equal(invalidDeletion.ok, false); if (!invalidDeletion.ok) assert.equal(invalidDeletion.error.code, 'gateway/input-invalid')
  const reviewingTrash = invoke('previewTrashDeletion', { workspaceId, ticket: first.ticket, olderThanDays: 0 }); await respond()
  const retained = await reviewingTrash; assert.equal(retained.ok, true); await released()
  if (!retained.ok) assert.fail('Trash deletion preview failed')
  const entries = (retained.value as AttachmentTrashPreview).entries
  assert.equal(entries.length, 1); assert.equal(entries[0]!.copies.length, 3)
  const deleting = invoke('deleteTrash', { workspaceId, ticket: first.ticket, entries }); await respond()
  const deleted = await deleting; assert.equal(deleted.ok, true); await released()
  if (deleted.ok) assert.deepEqual((deleted.value as AttachmentTrashDeleted).deleted, [trash.entries[0]!.key])
  assert.deepEqual((await repository.attachmentTrash()).entries, [])
  assert.equal(await readFile(join(root, asset.path), 'utf8'), 'Gateway cleanup')
  second.controller.abort()
  const disconnected = invoke('review', { workspaceId, ticket: first.ticket })
  const frame = (await first.stream.next()).value as AttachmentPeerFrame
  await invoke('report', { request: { workspaceId, ticket: first.ticket, requestId: frame.requestId, references: { references: [], errors: [] } } })
  const held = await disconnected; assert.equal(held.ok, true)
  if (held.ok) { const review = held.value as AttachmentPeerReview; assert.equal(review.responding, 1); assert.ok(review.errors.some(error => error.message.includes('disconnected'))) }
  const candidates = await invoke('recoveryCandidates', { workspaceId, ticket: first.ticket })
  assert.equal(candidates.ok, true)
  if (!candidates.ok) assert.fail('Recovery discovery failed')
  assert.equal((candidates.value as unknown[]).length, 1)
  const invalidRecovery = await invoke('recover', { request: { workspaceId, ticket: first.ticket, owners: [{ pageId: 'invalid', generation: 12 }], references: { references: [], errors: [] } } })
  assert.equal(invalidRecovery.ok, false); if (!invalidRecovery.ok) assert.equal(invalidRecovery.error.code, 'gateway/input-invalid')
  const recovered = await invoke('recover', { request: { workspaceId, ticket: first.ticket, owners: candidates.value, references: { references: [], errors: [] } } })
  assert.equal(recovered.ok, true); if (recovered.ok) assert.equal(recovered.value, true)
  const reconciled = await invoke('recoveryCandidates', { workspaceId, ticket: first.ticket })
  assert.equal(reconciled.ok, true); if (reconciled.ok) assert.deepEqual(reconciled.value, [])
  first.controller.abort(); await first.stream.return?.(); await second.stream.return?.()
  await runtime.ctx.loader.resolve('include').subtree!.remove('editor-capabilities')
  await runtime.ctx.loader.await()
  assert.equal(runtime.ctx.get('roveEditorAttachments'), undefined)
  const withdrawn = await invoke('review', { workspaceId, ticket: first.ticket })
  assert.equal(withdrawn.ok, false)
})
