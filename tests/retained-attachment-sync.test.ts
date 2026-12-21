import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import type { DocumentSync } from '../packages/editor/src/host/document-sync.js'
import { startWebDav } from './webdav-server.js'

async function fixture(t: test.TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'rove-retained-sync-')), remote = join(directory, 'remote')
  await mkdir(remote)
  const server = await startWebDav(remote, randomUUID())
  const disposals: (() => Promise<unknown>)[] = []
  t.after(async () => { for (const dispose of disposals.reverse()) await dispose(); await server.stop(); await rm(directory, { recursive: true, force: true }) })
  const device = async (name: string) => {
    const root = join(directory, name); await mkdir(join(root, 'Notes'), { recursive: true })
    const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
    disposals.push(() => runtime.dispose())
    const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
    const sync = repo.syncScope({ ...server.settings, enabled: false })
    disposals.push(() => sync.dispose())
    return { root, runtime, repo, sync }
  }
  const synced = async (sync: DocumentSync) => {
    await sync.configure({ ...server.settings, intervalSeconds: 3600 })
    const status = await sync.run(); assert.equal(status.phase, 'ready', JSON.stringify(status)); return status
  }
  return { directory, remote, server, device, synced }
}

test('retained references synchronize to an independent device without recreating the renamed source file', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b')
  const bytes = Buffer.from([0, 255, 8, 9]), ref = await a.runtime.ctx.attachments.saveFile({ data: bytes, name: 'old.png' })
  const asset = await a.repo.importAsset(ref, 'image/png')
  let native = await a.repo.create('Retained references')
  native = await a.repo.save(native.path, { ...native.document, blocks: [{ id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset.path) + '#image%2Fpng' } }] }, native.version)
  const originalNative = structuredClone(native.document), path = 'Notes/reference.md'
  const original = '\ufeff# Exact source\r\n![Retained](' + asset.path.slice('Notes/'.length) + ')\n\n`old.png`\r\n'
  await writeFile(join(a.root, path), original)
  const entry = (await a.repo.attachmentLibrary()).entries.find(row => row.path === asset.path)!
  const plan = await a.repo.previewAttachmentRename(asset.path, entry.version!, 'renamed.png')
  assert.equal((await a.repo.applyLibraryMove(plan.key)).complete, true)
  const version = (await a.runtime.ctx.fs.stat(await a.runtime.ctx.fs.resolve(path, { cwd: a.root })))!.version
  await a.repo.saveSourceFile(path, original, version)
  assert.deepEqual(Buffer.from((await a.repo.sourceResource(asset.path, 0, 100)).data, 'base64'), bytes)
  await f.synced(a.sync); await f.synced(b.sync)
  assert.equal(await readFile(join(b.root, path), 'utf8'), original)
  assert.deepEqual(await readFile(join(b.root, asset.path)), bytes)
  assert.deepEqual(await readFile(join(b.root, plan.attachment!.to)), bytes)
  await assert.rejects(stat(join(a.root, asset.path)), { code: 'ENOENT' })
  assert.equal(await readFile(join(a.root, path), 'utf8'), original)
  native = await a.repo.open(native.path)
  await a.repo.save(native.path, originalNative, native.version)
  await f.synced(a.sync); await f.synced(b.sync)
  assert.equal(String((await b.repo.open(native.path)).document.blocks[0]!.props!.url), String(originalNative.blocks[0]!.props!.url))
  await writeFile(join(b.root, path), original + 'Written on the other device.\n')
  await f.synced(b.sync); await f.synced(a.sync)
  assert.equal(await readFile(join(a.root, path), 'utf8'), original + 'Written on the other device.\n')
  await assert.rejects(stat(join(a.root, asset.path)), { code: 'ENOENT' })
  const manifest = JSON.parse(await readFile(join(f.remote, 'rove-notes-sync-v1/index.json'), 'utf8'))
  assert.ok(manifest.files[asset.path]); assert.ok(manifest.files[plan.attachment!.to])
})

test('a remote replacement of an ordinary retained resource preserves its original and the renamed file', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b')
  const path = 'Notes/ordinary.bin', source = '[Attachment](ordinary.bin)\n', original = Buffer.from([0, 255, 1]), replacement = Buffer.from([0, 10, 20, 30])
  await writeFile(join(a.root, path), original); await writeFile(join(a.root, 'Notes/note.md'), source)
  const entry = (await a.repo.attachmentLibrary()).entries.find(row => row.path === path)!
  const plan = await a.repo.previewAttachmentRename(path, entry.version!, 'renamed.bin')
  assert.equal((await a.repo.applyLibraryMove(plan.key)).complete, true)
  await writeFile(join(a.root, 'Notes/note.md'), source)
  await f.synced(a.sync); await f.synced(b.sync)
  await writeFile(join(b.root, path), replacement)
  await f.synced(b.sync); await f.synced(a.sync)
  assert.deepEqual(await readFile(join(a.root, path)), replacement)
  assert.deepEqual(await readFile(join(a.root, plan.attachment!.to)), original)
  assert.equal(await readFile(join(a.root, 'Notes/note.md'), 'utf8'), source)
  const preserved = (await a.sync.originals()).find(row => row.path === path)!
  assert.ok(preserved?.preserved)
  assert.deepEqual(Buffer.from((await a.sync.originalFile(preserved.key, preserved.preserved.version, 0, 100)).data, 'base64'), original)
})
