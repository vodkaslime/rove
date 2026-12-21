import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { documentLink } from '../src/shared/document-links.js'
import { libraryFileId } from '../src/shared/markdown-library.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { DocumentSession } from '../src/client/documents.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-move-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, text: string | Buffer) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), text) }
  const version = async (path: string) => (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(path, { cwd: root })))!.version
  const read = (path: string) => readFile(join(root, path), 'utf8')
  return { root, runtime, repository, put, version, read, repo: repository() }
}
function intercept(fs: FileSystem, overrides: Partial<FileSystem>): FileSystem {
  return new Proxy(fs, { get(target, property) { const value = Reflect.get(overrides, property) ?? Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } })
}

test('Markdown moves preserve exact formatting, media targets, incoming links, native history and durable originals', async t => {
  const f = await fixture(t), source = '\ufeff# Guide\r\n\n![image](./picture.svg "Caption")\r\n[Sibling](other.md#heading)\n'
  await f.put('docs/guide.md', source); await f.put('docs/other.md', '# Other\n'); await f.put('docs/picture.svg', '<svg/>')
  await f.put('index.md', '[Guide](docs/guide.md#part)\n[[guide|Read]]\n`[kept](docs/guide.md)`\n')
  let note = await f.repo.create('Linked note')
  const href = documentLink({ documentId: libraryFileId('docs/guide.md') })
  note = await f.repo.save(note.path, { ...note.document, blocks: [{ id: 'reference', type: 'paragraph', content: [{ type: 'link', href, content: [{ type: 'text', text: 'Guide', styles: {} }] }] }] }, note.version)
  const preview = await f.repo.previewMarkdownMove('docs/guide.md', await f.version('docs/guide.md'), 'Writing/new guide.md')
  assert.equal(preview.files.length, 3); assert.equal(preview.files[0]!.path, 'docs/guide.md')
  const result = await f.repo.applyMarkdownMove(preview.key)
  assert.equal(result.complete, true, result.error)
  await assert.rejects(f.read('docs/guide.md'), /ENOENT/)
  assert.equal(await f.read('Writing/new guide.md'), source.replace('./picture.svg', '../docs/picture.svg').replace('other.md#', '../docs/other.md#'))
  assert.equal(await f.read('index.md'), '[Guide](Writing/new%20guide.md#part)\n[[Writing/new guide.md|Read]]\n`[kept](docs/guide.md)`\n')
  assert.ok(JSON.stringify((await f.repo.open(note.path)).document).includes(documentLink({ documentId: libraryFileId(preview.to) })))
  assert.ok((await f.repo.history(note.path)).entries.length >= 1)
  const original = await f.repo.markdownMoveOriginal(preview.key, 0)
  assert.equal(original.text, source); assert.equal(original.captured, true)
  const captured = await f.repo.markdownMoveCaptured(preview.key, 0, 512 * 1024)
  assert.equal(Buffer.from(captured.data, 'base64').toString(), source)
  assert.equal((await f.repository().resumeMarkdownMove(preview.key)).complete, true)
  assert.equal((await f.repo.list(true)).errors.length, 0)
  assert.equal((await f.repo.backlinks(libraryFileId(preview.to))).references.length, 3)
})

test('configured hidden library moves retain reviewed roots and recover after settings changes and restart', async t => {
  const f = await fixture(t), source = '\ufeff# Hidden\r\n![Picture](picture.svg)\n'
  await f.put('Writing/.personal/source.md', source)
  await f.put('Writing/.personal/picture.svg', '<svg/>')
  await f.put('Writing/.personal/index.md', '[Source](source.md)\n')
  const roots = ['Writing', 'Writing/.personal', 'build/notes']
  let fail = true
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (fail && f.runtime.ctx.fs.processPath(args[0]).endsWith('/Writing/.personal/index.md')) { fail = false; throw new Error('Interrupted hidden-library backlink write') }
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  repo.setLibraryFolders(roots)
  const preview = await repo.previewMarkdownMove('Writing/.personal/source.md', await f.version('Writing/.personal/source.md'), 'build/notes/moved.md')
  assert.deepEqual(preview.files.map(row => row.path), ['Writing/.personal/source.md', 'Writing/.personal/index.md'])
  repo.setLibraryFolders(['Notes'])
  const interrupted = await repo.applyMarkdownMove(preview.key)
  assert.equal(interrupted.complete, false); assert.match(interrupted.error!, /Interrupted hidden-library/)
  assert.deepEqual(JSON.parse(await f.read('.rove/documents/file-moves/' + preview.key + '/operation.json')).libraryFolders, roots)
  const restarted = f.repository(), recoveries = await restarted.markdownMoveRecoveries()
  assert.equal(recoveries.errors.length, 0); assert.equal(recoveries.entries.length, 1)
  assert.equal((await restarted.resumeMarkdownMove(preview.key)).complete, true)
  assert.equal(await f.read('build/notes/moved.md'), source.replace('picture.svg', '../../Writing/.personal/picture.svg'))
  assert.equal(await f.read('Writing/.personal/index.md'), '[Source](../../build/notes/moved.md)\n')
  assert.equal((await restarted.markdownMoveOriginal(preview.key, 0)).text, source)
  await assert.rejects(f.read('Writing/.personal/source.md'), /ENOENT/)
  const manifestPath = '.rove/documents/file-moves/' + preview.key + '/operation.json', manifest = JSON.parse(await f.read(manifestPath))
  await f.put(manifestPath, JSON.stringify({ ...manifest, libraryFolders: ['../escape'] }))
  await assert.rejects(restarted.resumeMarkdownMove(preview.key), /valid location/)
  assert.equal((await restarted.markdownMoveRecoveries()).errors.length, 1)
})

test('legacy move recovery without captured roots remains readable', async t => {
  const f = await fixture(t)
  await f.put('one.md', '# One\n')
  const preview = await f.repo.previewMarkdownMove('one.md', await f.version('one.md'), 'new.md')
  assert.equal((await f.repo.applyMarkdownMove(preview.key)).complete, true)
  const path = '.rove/documents/file-moves/' + preview.key + '/operation.json', manifest = JSON.parse(await f.read(path))
  delete manifest.libraryFolders; await f.put(path, JSON.stringify(manifest))
  assert.equal((await f.repository().resumeMarkdownMove(preview.key)).complete, true)
  assert.equal((await f.repository().markdownMoveOriginal(preview.key, 0)).text, '# One\n')
})

test('stale previews, occupied destinations, symbolic links and malformed recovery never overwrite files', async t => {
  const f = await fixture(t)
  await f.put('one.md', '# One\n'); await f.put('index.md', '[One](one.md)\n')
  let preview = await f.repo.previewMarkdownMove('one.md', await f.version('one.md'), 'new.md')
  await f.put('index.md', 'Outside\n')
  await assert.rejects(f.repo.applyMarkdownMove(preview.key), /Refresh the move preview/)
  assert.equal(await f.read('one.md'), '# One\n'); await assert.rejects(f.read('new.md'), /ENOENT/)
  preview = await f.repo.previewMarkdownMove('one.md', await f.version('one.md'), 'new.md')
  await f.put('new.md', 'Occupied')
  await assert.rejects(f.repo.applyMarkdownMove(preview.key), /already exists/)
  await symlink(join(f.root, 'one.md'), join(f.root, 'alias.md'))
  await assert.rejects(f.repo.previewMarkdownMove('alias.md', await f.version('alias.md'), 'other.md'), /symbolic links/)
  const key = crypto.randomUUID()
  await f.put('.rove/documents/file-moves/' + key + '/operation.json', JSON.stringify({ format: 'rove-markdown-move', schemaVersion: 1, key, state: 'pending', createdAt: new Date().toISOString(), content: [{}], unresolved: [], sourceIdentity: {} }))
  assert.equal((await f.repo.markdownMoveRecoveries()).errors.length, 1)
  await assert.rejects(f.repo.resumeMarkdownMove(key), /damaged/)
  assert.equal(await f.read('index.md'), 'Outside\n'); assert.equal(await f.read('new.md'), 'Occupied')
})

test('an interrupted backlink write resumes after restart and refuses intervening outside changes', async t => {
  const f = await fixture(t)
  await f.put('one.md', '# One\n'); await f.put('a.md', '[One](one.md)\n'); await f.put('b.md', '[[one]]\n')
  let fail = true
  const fs = intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (fail && f.runtime.ctx.fs.processPath(args[0]).endsWith('/b.md')) { fail = false; throw new Error('Injected disk write failure') }
    return f.runtime.ctx.fs.writeText(...args)
  } })
  const repo = f.repository(fs), preview = await repo.previewMarkdownMove('one.md', await f.version('one.md'), 'sub/new.md')
  const result = await repo.applyMarkdownMove(preview.key)
  assert.equal(result.complete, false); assert.match(result.error!, /Injected/)
  assert.equal(await f.read('a.md'), '[One](sub/new.md)\n'); assert.equal(await f.read('one.md'), '# One\n')
  await f.put('b.md', 'Outside changes\n')
  const restarted = f.repository()
  assert.match((await restarted.resumeMarkdownMove(preview.key)).error!, /linked file changed/)
  assert.equal(await f.read('b.md'), 'Outside changes\n')
  const original = await restarted.markdownMoveOriginal(preview.key, preview.files.findIndex(row => row.path === 'b.md'))
  await f.put(original.path, original.text)
  assert.equal((await restarted.resumeMarkdownMove(preview.key)).complete, true)
  assert.equal(await f.read('b.md'), '[[sub/new.md]]\n')
  await assert.rejects(f.read('one.md'), /ENOENT/)
})

test('a late outside backlink change keeps the source and a captured binary original remains downloadable', async t => {
  const f = await fixture(t)
  await f.put('one.md', '# One\n'); await f.put('a.md', '[One](one.md)\n'); await f.put('b.md', '[One](one.md)\n')
  let late = true
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    const result = await f.runtime.ctx.fs.writeText(...args)
    if (late && f.runtime.ctx.fs.processPath(args[0]).endsWith('/b.md')) { late = false; await f.put('a.md', 'Late edit\n') }
    return result
  } }))
  const preview = await repo.previewMarkdownMove('one.md', await f.version('one.md'), 'new.md')
  assert.equal((await repo.applyMarkdownMove(preview.key)).complete, false)
  assert.equal(await f.read('one.md'), '# One\n'); assert.equal(await f.read('a.md'), 'Late edit\n')
  await f.put('a.md', '[One](new.md)\n')
  const binary = Buffer.alloc(1048600, 37); binary[0] = 0
  let capture = true
  const racing = f.repository(intercept(f.runtime.ctx.fs, { readBytes: async (...args) => {
    const path = f.runtime.ctx.fs.processPath(args[0])
    if (capture && path.endsWith('/original.md')) { capture = false; await writeFile(path, binary) }
    return f.runtime.ctx.fs.readBytes(...args)
  } }))
  const result = await racing.resumeMarkdownMove(preview.key)
  assert.equal(result.complete, false)
  assert.equal((await racing.markdownMoveOriginal(preview.key, 0)).text, '# One\n')
  const chunks: Buffer[] = []
  for (let offset = 0; offset < binary.length; offset += 512 * 1024) chunks.push(Buffer.from((await racing.markdownMoveCaptured(preview.key, offset, 512 * 1024)).data, 'base64'))
  assert.deepEqual(Buffer.concat(chunks), binary)
  assert.equal(await f.read('new.md'), '# One\n')
})

test('read-only organization policy refuses a move before destination publication', async t => {
  const f = await fixture(t)
  await f.put('one.md', '# One\n')
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) { if (property === 'sandboxMode') return 'read-only'; const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } })
  const repo = new DocumentRepository(fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(repo.previewMarkdownMove('one.md', await f.version('one.md'), 'new.md'), /policy/)
  assert.equal(await f.read('one.md'), '# One\n'); await assert.rejects(f.read('new.md'), /ENOENT/)
})

async function client(t: test.TestContext) {
  const f = await fixture(t)
  const info: EditorInfo = { name: crypto.randomUUID(), workspaceId: 'moves', root: f.root, fileSync: true, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  let gate: (() => Promise<void>) | undefined, assetGate: (() => Promise<void>) | undefined
  const request = (async (method, args = {}) => {
    const path = args.path as string
    if (method === 'open') return { path, text: await f.read(path), version: await f.version(path) }
    if (method === 'save') return f.runtime.ctx.fs.writeText(await f.runtime.ctx.fs.resolve(path, { cwd: f.root }), args.text as string, { kind: 'replaceIfVersion', version: args.version as never })
    if (method === 'files.observe') return []
    if (method === 'files.previewMove') return f.repo.previewMarkdownMove(path, args.version as string, args.destination as string)
    if (method === 'files.applyMove') { await gate?.(); return f.repo.applyMarkdownMove(args.key as string) }
    if (method === 'notes.open') return f.repo.open(path)
    if (method === 'notes.list') return f.repo.list(true)
    if (method === 'notes.observe') return f.repo.observe(args.documents as Parameters<typeof f.repo.observe>[0])
    if (method === 'notes.save') return f.repo.save(path, args.document, args.version as string)
    if (method === 'notes.importAsset') { await assetGate?.(); return f.repo.importAsset(args.ref as never, args.mediaType as string) }
    throw new Error(method)
  }) as Request
  const editor = new EditorController(info, request, () => {}, undefined, async file => f.runtime.ctx.attachments.saveFile({ data: Buffer.from(await file.arrayBuffer()), name: file.name })), notes = new DocumentSession(info, request)
  editor.coordinateFileMoves({ guard: (paths, work) => notes.guardFileMove(paths, work), moved: (from, to) => notes.movedFile(from, to) })
  t.after(async () => { editor.dispose(); await notes.dispose() })
  return { ...f, editor, notes, hold: (next: typeof gate) => { gate = next }, holdAsset: (next: typeof assetGate) => { assetGate = next }, edit: (from: number, to: number, text: string) => editor.applyEdit({ ...editor.getSnapshot(), from, to, text }) }
}

test('moving an open Markdown buffer preserves its identity, undo and navigation and rejects dirty backlinks or stale previews', async t => {
  const f = await client(t)
  await f.put('one.md', '# One\n![image](picture.svg)\n'); await f.put('back.md', '[One](one.md)\n')
  await f.editor.open('one.md'); const id = f.editor.getSnapshot().documentId
  f.edit(2, 5, 'Edited')
  await assert.rejects(f.editor.previewMove('sub/new.md'), /Save or resolve/)
  await f.editor.save(); let plan = await f.editor.previewMove('sub/new.md')
  f.edit(2, 8, 'Second')
  assert.throws(() => f.editor.applyMove(plan), /Refresh the move preview/)
  await f.editor.save()
  await f.editor.open('back.md'); f.edit(0, 0, 'Unsaved ')
  f.editor.switchDocument(id); plan = await f.editor.previewMove('sub/new.md')
  assert.throws(() => f.editor.applyMove(plan), /Save or resolve/)
  assert.equal(await f.read('back.md'), '[One](one.md)\n')
  const back = f.editor.getSnapshot().documents.find(row => row.path === 'back.md')!
  f.editor.switchDocument(back.id); await f.editor.save(); f.editor.switchDocument(id)
  f.notes.visitFile('one.md', f.editor.getSnapshot().text); f.notes.toggleFavorite(libraryFileId('one.md'))
  plan = await f.editor.previewMove('sub/new.md')
  assert.equal((await f.editor.applyMove(plan)).complete, true)
  assert.equal(f.editor.getSnapshot().documentId, id); assert.equal(f.editor.getSnapshot().path, 'sub/new.md')
  assert.equal(f.editor.getSnapshot().dirty, false)
  assert.ok(f.notes.getSnapshot().navigation.favorites.includes(libraryFileId('sub/new.md')))
  assert.ok(!f.notes.getSnapshot().navigation.trail.includes(libraryFileId('one.md')))
  f.editor.undo(); await f.editor.save()
  assert.equal(await f.read('sub/new.md'), '# Edited\n![image](../picture.svg)\n')
  f.editor.switchDocument(back.id)
  assert.equal(f.editor.getSnapshot().text, 'Unsaved [One](sub/new.md)\n')
  assert.equal(f.editor.getSnapshot().dirty, false)
})

test('native drafts block link updates and module shutdown waits for the reviewed move before releasing its source buffer', async t => {
  const f = await client(t)
  await f.put('one.md', '# One\n')
  let note = await f.repo.create('Backlink')
  note = await f.repo.save(note.path, { ...note.document, blocks: [{ id: 'ref', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId('one.md') }), content: [{ type: 'text', text: 'One', styles: {} }] }] }] }, note.version)
  await f.notes.open(note.path); await f.editor.open('one.md')
  f.notes.update({ title: 'Unsaved native title' })
  let plan = await f.editor.previewMove('new.md')
  await assert.rejects(f.editor.applyMove(plan), /Save or resolve/)
  assert.equal(await f.read('one.md'), '# One\n'); await assert.rejects(f.read('new.md'), /ENOENT/)
  await f.notes.flushAll(); plan = await f.editor.previewMove('new.md')
  let release!: () => void, entered!: () => void
  const waiting = new Promise<void>(resolve => { entered = resolve })
  f.hold(() => { entered(); return new Promise<void>(resolve => { release = resolve }) })
  const work = f.editor.applyMove(plan); await waiting
  assert.equal(f.notes.getSnapshot().organizing, true)
  assert.throws(() => f.edit(0, 0, 'during move'), /busy|operation|preview/i)
  let stopped = false
  const stopping = f.editor.prepareStop().then(() => { stopped = true })
  await Promise.resolve(); assert.equal(stopped, false)
  release(); assert.equal((await work).complete, true); await stopping
  assert.equal(stopped, true); assert.equal(f.editor.recoveryDraft().path, 'new.md')
  assert.equal((await f.repo.open(note.path)).document.title, 'Unsaved native title')
  assert.ok(JSON.stringify((await f.repo.open(note.path)).document).includes(documentLink({ documentId: libraryFileId('new.md') })))
  assert.equal(f.notes.getSnapshot().organizing, false)
})

test('a killed Host resumes a Markdown move after original capture without losing either original or published bytes', async t => {
  const f = await fixture(t)
  const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/markdown-move-crash.ts', import.meta.url)), f.root], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited })
  let checkpoint: { key: string } | undefined
  for (let attempt = 0; attempt < 300; attempt++) {
    try { checkpoint = JSON.parse(await f.read('captured.json')); break } catch { /* Wait for the captured file boundary. */ }
    if (child.exitCode !== null) throw new Error(diagnostics)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.ok(checkpoint, diagnostics || 'The Host did not reach original capture.')
  child.kill('SIGKILL'); await exited
  const restarted = f.repository(), entries = await restarted.markdownMoveRecoveries()
  assert.equal(entries.entries[0]!.state, 'pending')
  assert.equal((await restarted.markdownMoveOriginal(checkpoint.key, 0)).text, '# Source\n')
  assert.equal((await restarted.resumeMarkdownMove(checkpoint.key)).complete, true)
  assert.equal(await f.read('archive/moved.md'), '# Source\n')
  assert.equal(await f.read('backlink.md'), '[Source](archive/moved.md)\n')
  await assert.rejects(f.read('source.md'), /ENOENT/)
})

test('an unrelated pending media import completes while a Markdown move temporarily locks user editing', async t => {
  const f = await client(t)
  await f.put('one.md', '# One\n'); await f.put('media.md', '# Media\n')
  let releaseAsset!: () => void, assetEntered!: () => void, releaseMove!: () => void, moveEntered!: () => void
  t.after(() => { releaseAsset?.(); releaseMove?.() })
  const importing = new Promise<void>(resolve => { assetEntered = resolve }), moving = new Promise<void>(resolve => { moveEntered = resolve })
  f.holdAsset(() => { assetEntered(); return new Promise<void>(resolve => { releaseAsset = resolve }) })
  f.hold(() => { moveEntered(); return new Promise<void>(resolve => { releaseMove = resolve }) })
  await f.editor.open('media.md'); const media = f.editor.getSnapshot().documentId
  f.editor.attachFiles([new File(['<svg/>'], 'picture.svg', { type: 'image/svg+xml' })]); await importing
  await f.editor.open('one.md'); const plan = await f.editor.previewMove('new.md'), move = f.editor.applyMove(plan); await moving
  releaseAsset()
  for (let attempt = 0; attempt < 100 && f.editor.attachmentImports(media).some(row => row.busy); attempt++) await new Promise(resolve => setTimeout(resolve, 10))
  const imports = f.editor.attachmentImports(media), content = f.editor.recoveryDraft().others!.find(draft => draft.path === 'media.md')!.text
  releaseMove(); assert.equal((await move).complete, true)
  assert.equal(imports.length, 0)
  assert.match(content, /!\[picture.svg\]\(Notes\/assets\//)
  f.editor.switchDocument(media); await f.editor.save()
  assert.match(await f.read('media.md'), /!\[picture.svg\]\(Notes\/assets\//)
})

test('moving multiple links preserves intervening typing, caret and undo instead of replacing the whole span', async t => {
  const f = await client(t), original = '# One\n![first](first.svg)\n\nMiddle paragraph\n\n![last](last.svg)\n'
  await f.put('one.md', original); await f.editor.open('one.md')
  const start = original.indexOf('Middle')
  f.edit(start, start + 6, 'Edited'); await f.editor.save()
  const caret = f.editor.getSnapshot().from
  const plan = await f.editor.previewMove('nested/new.md')
  assert.equal((await f.editor.applyMove(plan)).complete, true)
  assert.equal(f.editor.getSnapshot().from, caret + 3, 'only the preceding relative prefix moves the caret')
  f.editor.undo(); await f.editor.save()
  assert.equal(await f.read('nested/new.md'), original.replace('(first.svg)', '(../first.svg)').replace('(last.svg)', '(../last.svg)'))
})
