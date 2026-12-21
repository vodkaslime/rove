import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, open, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { libraryFileId } from '../src/shared/markdown-library.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-mixed-trash-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, bytes: string | Uint8Array) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), bytes) }
  return { root, runtime, repository, repo: repository(), put, read: (path: string) => readFile(join(root, path), 'utf8') }
}
function intercept(fs: FileSystem, overrides: Partial<FileSystem>): FileSystem {
  return new Proxy(fs, { get(target, property) { const value = Reflect.get(overrides, property) ?? Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } })
}

test('mixed removal preserves actual native/Markdown bytes, media, frozen history and original restoration through restart', async t => {
  const f = await fixture(t), native = await f.repo.create('Native')
  const bytes = Uint8Array.from([1, 2, 3, 4]), ref = await f.runtime.ctx.attachments.saveFile({ data: bytes, name: 'image.png' }), asset = await f.repo.importAsset(ref, 'image/png')
  const source = '\ufeff# Guide\r\n\n![Picture](../' + asset.path + ')\n'
  await f.put('docs/guide.md', source); await f.put('index.md', '[Guide](docs/guide.md)\n')
  const plan = await f.repo.previewTrashSelection([native.path, 'docs/guide.md'])
  assert.deepEqual(plan.map(file => file.kind), ['document', 'markdown'])
  const result = await f.repo.trashSelection(plan)
  assert.equal(result.removed.length, 2); assert.deepEqual(result.errors, [])
  await assert.rejects(f.read(native.path), /ENOENT/); await assert.rejects(f.read('docs/guide.md'), /ENOENT/)
  assert.deepEqual(await readFile(join(f.root, asset.path)), Buffer.from(bytes))
  const inventory = await f.repo.attachmentLibrary(), storedAsset = inventory.entries.find(entry => entry.path === asset.path)!
  assert.ok(storedAsset.uses.some(use => use.source === 'trash' && use.documentId === libraryFileId('docs/guide.md')))
  const restarted = f.repository(), trash = await restarted.trash()
  assert.equal(trash.entries.length, 2); assert.deepEqual(trash.errors, [])
  const markdown = trash.entries.find(entry => entry.kind === 'markdown')!, document = trash.entries.find(entry => entry.kind !== 'markdown')!
  assert.equal((await restarted.restoreMarkdownTrash(markdown.key, markdown.version)).text, source)
  assert.equal(await f.read('docs/guide.md'), source)
  assert.equal((await restarted.restoreTrash(document.key, document.version)).document.id, native.document.id)
  assert.equal((await restarted.trash()).entries.length, 0)
  assert.equal(await f.read('index.md'), '[Guide](docs/guide.md)\n')
  assert.ok((await restarted.sourceFileHistory('docs/guide.md')).entries.length)
})

test('alternate Markdown restoration rewrites relative media and self links without importing a replacement file history', async t => {
  const f = await fixture(t), source = '\ufeff# Guide\r\n\n![Photo](picture.png)\n[Self](#section)\n[[Guide]]\n'
  await f.put('Writing/.notes/guide.md', source); await f.put('Writing/.notes/picture.png', Uint8Array.of(9, 8))
  f.repo.setLibraryFolders(['Notes', 'Writing/.notes'])
  await f.repo.trashSelection(await f.repo.previewTrashSelection(['Writing/.notes/guide.md']))
  const entry = (await f.repo.trash()).entries[0]!
  await f.put(entry.originalPath, '# Replacement\nUnrelated content.\n')
  await f.repo.checkpointSourceFile(entry.originalPath)
  await assert.rejects(f.repo.restoreMarkdownTrash(entry.key, entry.version), /already exists/)
  f.repo.setLibraryFolders(['Notes'])
  const restored = await f.repo.restoreMarkdownTrash(entry.key, entry.version, 'Archive/guide.md')
  assert.equal(restored.text, source.replace('picture.png', '../Writing/.notes/picture.png').replace('[[Guide]]', '[[guide.md]]'))
  assert.match(await f.read(entry.originalPath), /Replacement/)
  const history = await f.repo.sourceFileHistory('Archive/guide.md')
  for (const snapshot of history.entries) assert.doesNotMatch((await f.repo.sourceFileRevision('Archive/guide.md', snapshot.key)).text, /Replacement/)
  assert.equal((await f.repo.trash()).entries.length, 0)
})

test('a writer holding the original inode cannot mutate the reviewed Trash snapshot and its later bytes remain downloadable', async t => {
  const f = await fixture(t), original = '# Original\n'
  await f.put('one.md', original)
  const writer = await open(join(f.root, 'one.md'), 'r+')
  t.after(() => writer.close())
  await f.repo.trashSelection(await f.repo.previewTrashSelection(['one.md']))
  const late = Buffer.from('# Later outside write\n')
  await writer.write(late, 0, late.length, 0)
  const entry = (await f.repo.trash()).entries[0]!
  assert.equal(entry.capturedChanged, true)
  assert.deepEqual(Buffer.from((await f.repo.capturedMarkdownTrash(entry.key, 0, 512 * 1024)).data, 'base64'), late)
  assert.equal((await f.repo.restoreMarkdownTrash(entry.key, entry.version)).text, original)
  assert.deepEqual(Buffer.from((await f.repo.capturedMarkdownTrash(entry.key, 0, 512 * 1024)).data, 'base64'), late)
})

test('stale mixed selections and policy/path failures make no partial deletion', async t => {
  const f = await fixture(t), native = await f.repo.create('Keep')
  await f.put('one.md', '# One\n')
  const plan = await f.repo.previewTrashSelection([native.path, 'one.md'])
  await f.put('one.md', '# Changed outside\n')
  await assert.rejects(f.repo.trashSelection(plan), /Refresh the document selection/)
  assert.equal((await f.repo.open(native.path)).document.title, 'Keep')
  assert.equal(await f.read('one.md'), '# Changed outside\n')
  await symlink(join(f.root, 'one.md'), join(f.root, 'alias.md'))
  await assert.rejects(f.repo.previewTrashSelection(['alias.md']), /symbolic links/)
  for (const paths of [['../escape.md'], ['.rove/documents/one.md'], ['one.md', 'one.md'], []]) await assert.rejects(f.repo.previewTrashSelection(paths))
  const readOnly = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(readOnly.previewTrashSelection(['one.md']), /policy/)
  assert.equal((await f.repo.trash()).entries.length, 0)
})

test('a failed file in a mixed batch reports its result and preserves the successful removal in durable Trash', async t => {
  const f = await fixture(t), native = await f.repo.create('Native')
  await f.put('one.md', '# One\n')
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (String(args[1]).includes('"format":"rove-markdown-trash"')) throw new Error('Injected full disk')
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  const result = await repo.trashSelection(await repo.previewTrashSelection([native.path, 'one.md']))
  assert.deepEqual(result.removed.map(file => file.path), [native.path])
  assert.deepEqual(result.errors, [{ path: 'one.md', message: 'Injected full disk' }])
  assert.equal(await f.read('one.md'), '# One\n')
  const entries = (await f.repository().trash()).entries
  assert.equal(entries.length, 1); assert.equal(entries[0]!.documentId, native.document.id)
})

test('interrupted Markdown publication resumes after restart and refuses a replacement destination', async t => {
  const f = await fixture(t), source = '# Original\n'
  await f.put('one.md', source)
  await f.repo.trashSelection(await f.repo.previewTrashSelection(['one.md']))
  const entry = (await f.repo.trash()).entries[0]!
  let fail = true
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (fail && String(args[1]).includes('"state":"restored"')) { fail = false; throw new Error('Interrupted completion') }
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  await assert.rejects(repo.restoreMarkdownTrash(entry.key, entry.version, 'restored/one.md'), /Interrupted completion/)
  assert.equal(await f.read('restored/one.md'), source)
  const restarted = f.repository(), pending = (await restarted.trash()).entries[0]!
  assert.equal(pending.completedPath, 'restored/one.md'); assert.equal(pending.interrupted, true)
  await assert.rejects(restarted.restoreMarkdownTrash(entry.key, entry.version, 'other.md'), /recorded destination/)
  await rm(join(f.root, 'restored/one.md')); await f.put('restored/one.md', '# Outside replacement\n')
  await assert.rejects(restarted.restoreMarkdownTrash(entry.key, entry.version), /already exists/)
  assert.equal(await f.read('restored/one.md'), '# Outside replacement\n')
  await rm(join(f.root, 'restored/one.md'))
  assert.equal((await restarted.restoreMarkdownTrash(entry.key, entry.version)).text, source)
  assert.equal((await restarted.trash()).entries.length, 0)
})

test('mixed removal retains manual hidden source drafts and drains accepted source/native removals before module stop', async t => {
  const f = await fixture(t), native = await f.repo.create('Native')
  await f.put('one.md', '# One\n'); await f.put('two.md', '# Two\n')
  let release: (() => void) | undefined, gate: Promise<void> | undefined
  const request = (async (method, args = {}) => {
    if (method === 'notes.open') return f.repo.open(args.path as string)
    if (method === 'notes.list') return f.repo.list(true)
    if (method === 'notes.observe') return f.repo.observe(args.documents as never)
    if (method === 'files.observe') return []
    if (method === 'library.previewTrash') return f.repo.previewTrashSelection(args.paths as string[])
    if (method === 'library.trashSelection') { await gate; return f.repo.trashSelection(args.files as never) }
    if (method === 'open') { const path = args.path as string; return { path, text: await f.read(path), version: (await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root })))!.version } }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { name: crypto.randomUUID(), workspaceId: 'trash', root: f.root, fileSync: true, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  const editor = new EditorService().create(info, request), notes = editor.documents
  t.after(async () => { release?.(); await editor.prepareStop(); await notes.dispose(); editor.dispose() })
  await notes.open(native.path); await editor.open('one.md')
  const snapshot = editor.getSnapshot()
  editor.applyEdit({ instanceId: snapshot.instanceId, documentId: snapshot.documentId, revision: snapshot.revision, from: snapshot.text.length, to: snapshot.text.length, text: 'manual draft' })
  await editor.open('two.md')
  await assert.rejects(notes.previewTrashSelection([native.path, 'one.md']), /Save or resolve/)
  assert.equal(await f.read('one.md'), '# One\n')
  const draftId = editor.getSnapshot().documents.find(tab => tab.path === 'one.md')!.id
  editor.closeDocument(draftId, true)
  await editor.open('one.md')
  const plan = await notes.previewTrashSelection([native.path, 'one.md'])
  gate = new Promise(resolve => { release = resolve })
  const work = notes.trashSelection(plan)
  while (!editor.getSnapshot().busy) await new Promise(resolve => setTimeout(resolve, 5))
  let stopped = false
  const stopping = Promise.all([editor.prepareStop(), notes.dispose()]).then(() => { stopped = true })
  await new Promise(resolve => setTimeout(resolve, 15)); assert.equal(stopped, false)
  release!(); const result = await work; await stopping
  assert.equal(result.removed.length, 2)
  assert.equal(editor.recoveryDraft().others?.some(draft => draft.path === 'one.md') ?? false, false)
  assert.notEqual(editor.recoveryDraft().path, 'one.md')
  assert.equal((await f.repo.trash()).entries.length, 2)
})
