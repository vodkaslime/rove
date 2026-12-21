import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentService } from '../src/host/documents.js'
import { documentAsset } from '../src/shared/media.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-scopes-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const service = (fs = runtime.ctx.fs) => new DocumentService(fs, runtime.ctx.attachments, () => runtime.ctx.sandboxPolicy.resolve())
  const documents = service(), first = documents.forWorkspace(root, 'first'), second = documents.forWorkspace(root, 'second')
  second.setLibraryFolders(['.writing/Research', 'Notes/Subfolder'])
  const bytes = Buffer.from([0, 255, 1, 7]), ref = await runtime.ctx.attachments.saveFile({ data: bytes, name: 'original.png' })
  const asset = await first.importAsset(ref, 'image/png'), url = 'rove-asset:' + encodeURIComponent(asset.path) + '#image%2Fpng'
  let note = await second.create('Other editor')
  note = await second.save(note.path, { ...note.document, blocks: [{ id: 'image', type: 'image', props: { url, name: asset.name } }] }, note.version)
  const path = '.writing/Research/reference.md', source = '\ufeff# Reference\r\n![Image](../../' + asset.path + ')\n\n`original.png`\r\n'
  await writeFile(join(root, path), source)
  const row = (await first.attachmentLibrary()).entries.find(row => row.path === asset.path)!
  return { root, runtime, service, documents, first, second, asset, bytes, note, path, source, version: row.version! }
}

test('attachment renaming updates every configured scope, including hidden Markdown roots, without merging their libraries', async t => {
  const f = await fixture(t)
  const plan = await f.first.previewAttachmentRename(f.asset.path, f.version, 'shared image.png')
  assert.deepEqual(plan.files.map(row => row.path).sort(), [f.note.path, f.path].sort())
  const result = await f.first.applyLibraryMove(plan.key)
  assert.equal(result.complete, true, result.error)
  await assert.rejects(stat(join(f.root, f.asset.path)), { code: 'ENOENT' })
  assert.deepEqual(await readFile(join(f.root, plan.attachment!.to)), f.bytes)
  assert.equal(await readFile(join(f.root, f.path), 'utf8'), f.source.replace('original.png)', 'shared%20image.png)'))
  assert.equal(documentAsset(String((await f.second.open(f.note.path)).document.blocks[0]!.props!.url))?.path, plan.attachment!.to)
  assert.deepEqual((await f.first.list()).notes, [], 'normal discovery stays local to each editor')
  const restarted = f.service(), peer = restarted.forWorkspace(f.root, 'second')
  peer.setLibraryFolders(['.writing/Research'])
  assert.equal((await peer.libraryMoveRecoveries()).errors.length, 0)
  assert.deepEqual(Buffer.from((await peer.asset(f.asset.path, 0, 100)).data, 'base64'), f.bytes)
  const history = await peer.history(f.note.path)
  const versions = await Promise.all(history.entries.map(row => peer.historyRevision(f.note.path, row.key)))
  assert.ok(versions.some(row => documentAsset(String(row.document.blocks[0]?.props?.url ?? ''))?.path === plan.attachment!.to))
})

test('attachment review rejects changed scope configuration and changed peer files before publishing', async t => {
  const f = await fixture(t)
  let plan = await f.first.previewAttachmentRename(f.asset.path, f.version, 'new.png')
  f.second.setLibraryFolders(['Another'])
  await assert.rejects(f.first.applyLibraryMove(plan.key), /changed/)
  assert.deepEqual(await readFile(join(f.root, f.asset.path)), f.bytes)
  await assert.rejects(stat(join(f.root, plan.attachment!.to)), { code: 'ENOENT' })
  f.second.setLibraryFolders(['.writing/Research'])
  plan = await f.first.previewAttachmentRename(f.asset.path, f.version, 'new.png')
  await writeFile(join(f.root, f.path), f.source + 'Newer writing')
  await assert.rejects(f.first.applyLibraryMove(plan.key), /changed/)
  assert.equal(await readFile(join(f.root, f.path), 'utf8'), f.source + 'Newer writing')
  await assert.rejects(stat(join(f.root, plan.attachment!.to)), { code: 'ENOENT' })
})

test('references created after review require a fresh preview', async t => {
  const f = await fixture(t)
  const plan = await f.first.previewAttachmentRename(f.asset.path, f.version, 'new.png')
  await writeFile(join(f.root, '.writing/Research/new.md'), f.source)
  await assert.rejects(f.first.applyLibraryMove(plan.key), /changed/)
  await assert.rejects(stat(join(f.root, plan.attachment!.to)), { code: 'ENOENT' })
  const refreshed = await f.first.previewAttachmentRename(f.asset.path, f.version, 'new.png')
  assert.equal(refreshed.files.length, 3)
  assert.equal((await f.first.applyLibraryMove(refreshed.key)).complete, true)
})

test('overlapping scopes deduplicate paths and the workspace union can exceed one editor root limit', async t => {
  const f = await fixture(t)
  f.first.setLibraryFolders(['Notes', '.writing/Research', ...Array.from({ length: 14 }, (_, i) => 'First/' + i)])
  f.second.setLibraryFolders(['.writing/Research', ...Array.from({ length: 15 }, (_, i) => 'Second/' + i)])
  const plan = await f.first.previewAttachmentRename(f.asset.path, f.version, 'new.png')
  assert.equal(plan.files.length, 2)
  assert.equal((await f.first.applyLibraryMove(plan.key)).complete, true)
  assert.equal((await f.first.libraryMoveRecoveries()).errors.length, 0)
})

test('interrupted cross-scope attachment updates resume from the captured journal after the peer is absent', async t => {
  const f = await fixture(t)
  let fail = true
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, key) {
    if (key === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
      if (fail && target.processPath(args[0]).endsWith('/' + f.path)) { fail = false; throw new Error('Injected peer write failure') }
      return target.writeText(...args)
    }
    const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const service = f.service(fs), first = service.forWorkspace(f.root, 'first')
  service.forWorkspace(f.root, 'second').setLibraryFolders(['.writing/Research'])
  const plan = await first.previewAttachmentRename(f.asset.path, f.version, 'new.png')
  const interrupted = await first.applyLibraryMove(plan.key)
  assert.equal(interrupted.complete, false); assert.match(interrupted.error!, /Injected peer/)
  assert.deepEqual(await readFile(join(f.root, f.asset.path)), f.bytes)
  const restarted = f.service().forWorkspace(f.root)
  const result = await restarted.resumeLibraryMove(plan.key)
  assert.equal(result.complete, true, result.error)
  assert.equal(await readFile(join(f.root, f.path), 'utf8'), f.source.replace('original.png)', 'new.png)'))
  assert.equal(documentAsset(String((await restarted.open(f.note.path)).document.blocks[0]!.props!.url))?.path, plan.attachment!.to)
})

test('another editor module retains manual drafts and adopts reviewed links through its original buffer', async t => {
  const f = await fixture(t), service = new EditorService()
  const create = (name: string, repo: typeof f.first) => {
    const info: EditorInfo = { name, workspaceId: 'shared', root: f.root, fileSync: true, maxBytes: 1048576,
      settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
    const request = (async (method, args = {}) => {
      if (method === 'settings') return info.settings
      if (method === 'notes.list') return repo.list(true)
      if (method === 'notes.observe') return repo.observe(args.documents as never)
      if (method === 'notes.open') return repo.open(args.path as string)
      if (method === 'files.observe') return []
      if (method === 'library.previewAttachmentRename') return repo.previewAttachmentRename(args.path as string, args.version as string, args.name as string)
      if (method === 'library.applyMove') return repo.applyLibraryMove(args.key as string)
      if (method === 'save') return repo.saveSourceFile(args.path as string, args.text as string, args.version as string)
      if (method === 'open') {
        const path = args.path as string
        return { path, text: await readFile(join(f.root, path), 'utf8'), version: (await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root })))!.version }
      }
      throw new Error(method)
    }) as Request
    return service.create(info, request)
  }
  const first = create('first', f.first), second = create('second', f.second)
  t.after(async () => { for (const editor of [first, second]) { await editor.prepareStop(); await editor.documents.dispose(); editor.dispose() } })
  await second.open(f.path); await second.documents.open(f.note.path)
  const initial = second.getSnapshot()
  second.applyEdit({ instanceId: initial.instanceId, documentId: initial.documentId, revision: initial.revision, from: initial.text.length, to: initial.text.length, text: 'Manual draft' })
  const preview = () => first.documents.previewAttachmentRename(f.asset.path, f.version, 'new.png', [])
  const plan = await preview()
  await assert.rejects(first.documents.applyLibraryMove(plan), /Save or resolve/)
  assert.ok(second.getSnapshot().text.endsWith('Manual draft'))
  assert.equal(await readFile(join(f.root, f.path), 'utf8'), f.source)
  await assert.rejects(stat(join(f.root, plan.attachment!.to)), { code: 'ENOENT' })
  await second.save()
  const refreshed = await preview(), result = await first.documents.applyLibraryMove(refreshed)
  assert.equal(result.complete, true, result.error)
  assert.equal(second.getSnapshot().documentId, initial.documentId)
  assert.equal(second.getSnapshot().text, initial.text.replace('original.png)', 'new.png)') + 'Manual draft')
  assert.equal(second.getSnapshot().conflict, false)
  const native = second.documents.getSnapshot().documents[f.note.document.id]!
  assert.equal(documentAsset(String(native.current.document.blocks[0]!.props!.url))?.path, refreshed.attachment!.to)
})
