import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { documentAsset } from '../src/shared/media.js'
import { withAttachmentReferences } from '../src/shared/attachment-library.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-renames-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, value: string | Uint8Array) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), value) }
  return { root, runtime, repository, repo: repository(), put, read: (path: string) => readFile(join(root, path), 'utf8') }
}
async function attachment(f: Awaited<ReturnType<typeof fixture>>, name = 'original.png') {
  const bytes = Buffer.from([0, 255, 1, 7]), ref = await f.runtime.ctx.attachments.saveFile({ data: bytes, name })
  const asset = await f.repo.importAsset(ref, 'image/png')
  const row = (await f.repo.attachmentLibrary()).entries.find(row => row.path === asset.path)!
  return { ...asset, bytes, version: row.version!, url: 'rove-asset:' + encodeURIComponent(asset.path) + '#image%2Fpng' }
}

test('physical attachment rename updates exact Markdown and native references, preserving historical and retained draft reads after restart', async t => {
  const f = await fixture(t), asset = await attachment(f), note = await f.repo.create('Media')
  note.document.blocks = [{ id: 'image', type: 'image', props: { url: asset.url, name: 'Custom caption' } }]
  const saved = await f.repo.save(note.path, note.document, note.version)
  await f.repo.save(note.path, { ...saved.document, title: 'Later' }, saved.version)
  const source = '\ufeff# Note\r\n\n![Image](' + asset.path.slice('Notes/'.length) + ')\n\n`' + asset.path + '`\r\n'
  await f.put('Notes/note.md', source); await f.repo.checkpointSourceFile('Notes/note.md')
  const oldSource = (await f.repo.sourceFileHistory('Notes/note.md')).entries[0]!
  const plan = await f.repo.previewAttachmentRename(asset.path, asset.version, 'renamed image.png')
  const destination = asset.path.replace('original.png', 'renamed image.png')
  assert.deepEqual(plan.attachment, { from: asset.path, to: destination, bytes: asset.bytes.length })
  assert.equal(plan.folder, undefined); assert.equal(plan.locations.length, 0); assert.equal(plan.files.length, 2)
  const moved = await f.repo.applyLibraryMove(plan.key)
  assert.equal(moved.complete, true, moved.error)
  await assert.rejects(stat(join(f.root, asset.path)), { code: 'ENOENT' })
  assert.deepEqual(await readFile(join(f.root, destination)), asset.bytes)
  assert.equal(await f.read('Notes/note.md'), source.replace('original.png)', 'renamed%20image.png)'))
  const current = await f.repo.open(note.path)
  assert.equal(documentAsset(String(current.document.blocks[0]!.props!.url))?.path, destination)
  assert.equal(current.document.blocks[0]!.props!.name, 'Custom caption')
  const restarted = f.repository(), history = await restarted.history(note.path)
  const oldNative = history.entries.find(row => row.title === 'Media' && !row.excerpt)!
  const nativeRevisions = await Promise.all(history.entries.map(row => restarted.historyRevision(note.path, row.key)))
  assert.ok(nativeRevisions.some(row => documentAsset(String(row.document.blocks[0]?.props?.url ?? ''))?.path === destination))
  assert.ok(oldNative)
  const markdown = await restarted.sourceFileRevision('Notes/note.md', oldSource.key)
  assert.equal(markdown.originalText, source); assert.equal(markdown.text, source.replace('original.png)', 'renamed%20image.png)'))
  assert.deepEqual(Buffer.from((await restarted.asset(asset.path, 0, 100)).data, 'base64'), asset.bytes)
  assert.deepEqual(Buffer.from((await restarted.sourceResource(asset.path, 0, 100)).data, 'base64'), asset.bytes)
  const inventory = await restarted.attachmentLibrary(), row = inventory.entries.find(row => row.path === destination)!
  assert.equal(row.name, 'renamed image.png'); assert.equal(row.status, 'present'); assert.ok(row.url.startsWith('rove-asset:'))
  assert.ok(row.uses.some(use => use.source === 'history')); assert.equal(inventory.errors.length, 0)
  assert.equal(inventory.entries.some(row => row.status === 'missing'), false)
  const combined = withAttachmentReferences(inventory, { references: [{ reference: { path: asset.path, url: asset.url, name: asset.name, mediaType: asset.mediaType, blockIds: ['draft'] }, use: { documentId: 'closed', title: 'Retained draft', path: 'Notes/draft.md', source: 'draft', blockIds: ['draft'], windowClosed: true } }], errors: [] })
  assert.equal(combined.entries.length, inventory.entries.length)
  assert.ok(combined.entries.find(row => row.path === destination)?.uses.some(use => use.windowClosed))
  assert.equal((await restarted.libraryMoveRecoveries()).entries[0]!.attachment?.to, destination)
})

test('ordinary referenced resources rename without decoding binary bytes and chains retain old names', async t => {
  const f = await fixture(t), bytes = Buffer.from([0, 255, 9])
  await f.put('Notes/data.bin', bytes); await f.put('Notes/a.md', '[File](data.bin)\n')
  for (const [from, to] of [['data.bin', 'renamed.bin'], ['renamed.bin', 'final.bin']]) {
    const row = (await f.repo.attachmentLibrary()).entries.find(row => row.path === 'Notes/' + from)!
    const plan = await f.repo.previewAttachmentRename(row.path, row.version!, to!)
    const result = await f.repo.applyLibraryMove(plan.key); assert.equal(result.complete, true, result.error)
  }
  assert.equal(await f.read('Notes/a.md'), '[File](final.bin)\n')
  for (const name of ['data.bin', 'renamed.bin', 'final.bin']) assert.deepEqual(Buffer.from((await f.repository().sourceResource('Notes/' + name, 0, 100)).data, 'base64'), bytes)
  await f.put('Notes/data.bin', 'New independent content')
  assert.equal(Buffer.from((await f.repo.sourceResource('Notes/data.bin', 0, 100)).data, 'base64').toString(), 'New independent content')
})

test('the version captured by rename itself follows the new resource name when restored', async t => {
  const f = await fixture(t), asset = await attachment(f), note = await f.repo.create('First media version')
  note.document.blocks = [{ id: 'image', type: 'image', props: { url: asset.url, name: asset.name } }]
  await f.repo.save(note.path, note.document, note.version)
  const plan = await f.repo.previewAttachmentRename(asset.path, asset.version, 'new.png')
  assert.equal((await f.repo.applyLibraryMove(plan.key)).complete, true)
  const history = await f.repo.history(note.path)
  const versions = await Promise.all(history.entries.map(row => f.repo.historyRevision(note.path, row.key)))
  const imageVersion = versions.find(row => row.document.blocks[0]?.type === 'image')!
  assert.ok(imageVersion)
  assert.equal(documentAsset(String(imageVersion.document.blocks[0]!.props!.url))?.path, plan.attachment!.to)
})

test('case-only filenames and a reviewed rename back preserve the file and references on a case-sensitive filesystem', async t => {
  const f = await fixture(t), asset = await attachment(f)
  await f.put('Notes/reference.md', '![Image](' + asset.path.slice('Notes/'.length) + ')\n')
  let path = asset.path
  for (const name of ['Original.png', 'original.png']) {
    const row = (await f.repo.attachmentLibrary()).entries.find(row => row.path === path)!
    const plan = await f.repo.previewAttachmentRename(path, row.version!, name)
    const result = await f.repo.applyLibraryMove(plan.key); assert.equal(result.complete, true, result.error)
    await assert.rejects(stat(join(f.root, path)), { code: 'ENOENT' })
    path = plan.attachment!.to
    assert.deepEqual(await readFile(join(f.root, path)), asset.bytes)
    assert.equal(await f.read('Notes/reference.md'), '![Image](' + path.slice('Notes/'.length) + ')\n')
  }
  assert.equal(path, asset.path)
})

test('rename rejects collisions, stale bytes, unsafe names and corrupted managed payloads without changing current files', async t => {
  const f = await fixture(t), asset = await attachment(f)
  await f.put(asset.path.replace('original.png', 'occupied.png'), 'Independent')
  await assert.rejects(f.repo.previewAttachmentRename(asset.path, asset.version, 'occupied.png'), /already exists/)
  for (const name of ['../escape.png', 'a/b.png', 'a\\b.png', 'CON', '', '.rove']) await assert.rejects(f.repo.previewAttachmentRename(asset.path, asset.version, name))
  const plan = await f.repo.previewAttachmentRename(asset.path, asset.version, 'new.png')
  await f.put(asset.path, Buffer.from([3, 4]))
  await assert.rejects(f.repo.applyLibraryMove(plan.key), /folder changed/)
  await assert.rejects(f.repo.previewAttachmentRename(asset.path, asset.version, 'new.png'), /attachment changed/)
  const fresh = (await f.repo.attachmentLibrary()).entries.find(row => row.path === asset.path)!
  await assert.rejects(f.repo.previewAttachmentRename(asset.path, fresh.version!, 'new.png'), /Repair the attachment/)
  assert.deepEqual(await readFile(join(f.root, asset.path)), Buffer.from([3, 4]))
  await assert.rejects(stat(join(f.root, asset.path.replace('original.png', 'new.png'))), { code: 'ENOENT' })
})

test('interrupted link updates keep both files and resume through the original library journal', async t => {
  const f = await fixture(t), asset = await attachment(f)
  await f.put('Notes/note.md', '![Image](' + asset.path.slice('Notes/'.length) + ')\n')
  let failed = false
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, key) {
    if (key === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
      if (!failed && target.processPath(args[0]).endsWith('/Notes/note.md')) { failed = true; throw new Error('Injected linked-write interruption') }
      return target.writeText(...args)
    }
    const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = f.repository(fs), plan = await repo.previewAttachmentRename(asset.path, asset.version, 'new.png')
  const result = await repo.applyLibraryMove(plan.key)
  assert.equal(result.complete, false); assert.match(result.error!, /Injected/)
  assert.deepEqual(await readFile(join(f.root, asset.path)), asset.bytes)
  assert.deepEqual(await readFile(join(f.root, plan.attachment!.to)), asset.bytes)
  const restarted = f.repository(), resumed = await restarted.resumeLibraryMove(plan.key)
  assert.equal(resumed.complete, true, resumed.error)
  assert.match(await f.read('Notes/note.md'), /new\.png/)
  await assert.rejects(stat(join(f.root, asset.path)), { code: 'ENOENT' })
  for (const captured of [false, true]) assert.deepEqual(Buffer.from((await restarted.folderMoveOriginal(plan.key, 0, captured, 0, 100)).data, 'base64'), asset.bytes)
})

test('a rejected rename preview does not poison an untitled source buffer, while named manual drafts remain protected', async t => {
  const f = await fixture(t), asset = await attachment(f)
  await f.put(asset.path.replace('original.png', 'occupied.png'), 'Independent')
  await f.put('Notes/reference.md', '![Image](' + asset.path.slice('Notes/'.length) + ')\n')
  const info: EditorInfo = { name: crypto.randomUUID(), workspaceId: 'rename', root: f.root, fileSync: true, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  const requested: string[] = []
  const request = (async (method, args = {}) => {
    if (method === 'settings') return info.settings
    if (method === 'notes.list') return f.repo.list(true)
    if (method === 'notes.observe') return f.repo.observe(args.documents as never)
    if (method === 'files.observe') return []
    if (method === 'library.previewAttachmentRename') return f.repo.previewAttachmentRename(args.path as string, args.version as string, args.name as string)
    if (method === 'library.applyMove') return f.repo.applyLibraryMove(args.key as string)
    if (method === 'open') { const path = args.path as string; requested.push(path); return { path, text: await f.read(path), version: (await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root })))!.version } }
    throw new Error(method)
  }) as Request
  const editor = new EditorService().create(info, request), notes = editor.documents
  t.after(async () => { await editor.prepareStop(); await notes.dispose(); editor.dispose() })
  const paths = () => editor.getSnapshot().documents.map(row => row.path)
  assert.deepEqual(paths(), [''])
  await assert.rejects(notes.previewAttachmentRename(asset.path, asset.version, 'occupied.png', paths()), /already exists/)
  assert.equal(editor.getSnapshot().conflict, false); assert.equal(editor.getSnapshot().error, '')
  assert.equal(requested.includes(''), false)
  const plan = await notes.previewAttachmentRename(asset.path, asset.version, 'renamed.png', paths())
  assert.equal((await notes.applyLibraryMove(plan)).complete, true)
  await editor.open('Notes/reference.md')
  const snapshot = editor.getSnapshot()
  editor.applyEdit({ instanceId: snapshot.instanceId, documentId: snapshot.documentId, revision: snapshot.revision, from: snapshot.text.length, to: snapshot.text.length, text: 'Manual draft' })
  const destination = plan.attachment!.to, row = (await f.repo.attachmentLibrary()).entries.find(row => row.path === destination)!
  await assert.rejects(notes.previewAttachmentRename(destination, row.version!, 'again.png', paths()), /Save or resolve/)
  assert.equal(editor.getSnapshot().text.endsWith('Manual draft'), true)
  assert.equal((await f.read('Notes/reference.md')).includes('Manual draft'), false)
})
