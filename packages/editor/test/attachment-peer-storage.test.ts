import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rename, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openApplicationData } from '../../runtime/src/application-data-storage.js'
import { attachmentPeerDomain } from '../src/host/attachment-peer-storage.js'

test('original storage persists owner records before shutdown and rejects malformed authoritative data on reopen', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-peer-storage-'))
  let ctx = await openApplicationData(root)
  t.after(async () => { await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  const owner = { workspaceId: 'workspace', pageId: crypto.randomUUID(), closed: false, references: { references: [], errors: [] } }
  const domain = await ctx.storageDomain.open(attachmentPeerDomain)
  await domain.global.set({ peers: [owner] })
  const path = join(root, 'storage/rove_editor_attachment_owners.json')
  const saved = await readFile(path, 'utf8')
  assert.deepEqual(JSON.parse(saved).global.peers, [owner])
  await ctx.fiber.dispose(); ctx = await openApplicationData(root)
  const reopened = await ctx.storageDomain.open(attachmentPeerDomain)
  assert.deepEqual(reopened.global.get().peers, [owner])
  await reopened.close()
  const corrupt = JSON.stringify({ ...JSON.parse(saved), global: { peers: [{ ...owner, references: { references: 'broken', errors: [] } }] } })
  await writeFile(path, corrupt)
  await assert.rejects(ctx.storageDomain.open(attachmentPeerDomain), /invalid|schema/i)
  assert.equal(await readFile(path, 'utf8'), corrupt)
  await writeFile(path, saved)
  const restored = await ctx.storageDomain.open(attachmentPeerDomain)
  assert.deepEqual(restored.global.get().peers, [owner]); await restored.close()
})

test('original atomic storage failure keeps the previous memory and file snapshot and permits a later retry', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-peer-write-failure-')), ctx = await openApplicationData(root)
  t.after(async () => { await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  const domain = await ctx.storageDomain.open(attachmentPeerDomain)
  const owner = { workspaceId: 'workspace', pageId: crypto.randomUUID(), closed: false, references: { references: [], errors: [] } }
  await domain.global.set({ peers: [owner] })
  const path = join(root, 'storage/rove_editor_attachment_owners.json'), savedPath = join(root, 'original.json'), before = await readFile(path)
  await rename(path, savedPath); await mkdir(path)
  await assert.rejects(domain.global.set({ peers: [] }))
  assert.deepEqual(domain.global.get().peers, [owner]); assert.deepEqual(await readFile(savedPath), before)
  await rm(path, { recursive: true }); await rename(savedPath, path)
  await domain.global.set({ peers: [] })
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')).global.peers, [])
})
