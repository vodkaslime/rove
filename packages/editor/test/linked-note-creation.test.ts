import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { EditorController, type EditorInfo, type MissingMarkdownLink, type Request } from '../src/client/controller.js'
import { DocumentSession } from '../src/client/documents.js'
import { documentLink } from '../src/shared/document-links.js'
import { libraryFileId } from '../src/shared/markdown-library.js'
import type { LibraryLinkRequest } from '../src/shared/markdown-links.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-linked-note-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository()
  await mkdir(join(root, 'Notes/Imported'), { recursive: true })
  const source = '\ufeff--- \t\r\n... \n# Source\r\n\n[[./Future|Future alias]]\r\n'
  await writeFile(join(root, 'Notes/Imported/source.md'), source)
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const link = { from: 'Notes/Imported/source.md', href: './Future', wiki: true }
  return { root, runtime, repo, repository, source, link, read: (path: string) => readFile(join(root, path), 'utf8') }
}

test('missing links create one exact local file, retain aliases/source and resolve through the original library', async t => {
  const f = await fixture(t)
  await writeFile(join(f.root, 'Notes/Future.md'), '# Existing future')
  assert.deepEqual(await f.repo.previewLibraryLink(f.link), { kind: 'missing', path: 'Notes/Imported/Future.md' })
  const created = await f.repo.createLinkedMarkdown(f.link, 'Notes/Imported/Future.md')
  assert.equal(created.text, ''); assert.equal(await f.read(created.path), '')
  assert.equal((await f.repo.resolveLibraryLink(f.link)).summary.path, created.path)
  assert.equal((await f.repo.previewLibraryLink(f.link)).kind, 'existing')
  assert.equal(await f.read(f.link.from), f.source); assert.equal(await f.read('Notes/Future.md'), '# Existing future')
  await assert.rejects(f.repo.createLinkedMarkdown(f.link, created.path), /destination changed/)
  const nested = { ...f.link, href: 'nested/%E4%B8%AD%E6%96%87.markdown#section', wiki: false }
  const preview = await f.repo.previewLibraryLink(nested); assert.equal(preview.kind, 'missing')
  assert.equal((preview as { path: string }).path, 'Notes/Imported/nested/中文.markdown')
  await f.repo.createLinkedMarkdown(nested, 'Notes/Imported/nested/中文.markdown')
  assert.equal(await f.read('Notes/Imported/nested/中文.markdown'), '', 'creation must not invent a heading named by the link')
})

test('ambiguity, incomplete catalogs, canonical identities, Trash and non-note references are never creation offers', async t => {
  const f = await fixture(t)
  for (const href of ['../image.png', '../../../../../escape.md', '/outside.md', 'https://example.com/a.md', 'file:///a.md', documentLink({ documentId: crypto.randomUUID() }), documentLink({ documentId: libraryFileId('Notes/Missing.md') })]) await assert.rejects(f.repo.previewLibraryLink({ ...f.link, href }), /unavailable/)
  assert.equal((await f.repo.previewLibraryLink({ ...f.link, href: '#missing' })).kind, 'existing')
  await writeFile(join(f.root, 'Notes/Imported/Future.md'), '# First')
  await writeFile(join(f.root, 'Notes/Imported/Future.markdown'), '# Second')
  await assert.rejects(f.repo.previewLibraryLink(f.link), /ambiguous/)
  await rm(join(f.root, 'Notes/Imported/Future.markdown'))
  const record = await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve('Notes/Imported/Future.md', { cwd: f.root }))
  await f.repo.trashSelection([{ path: 'Notes/Imported/Future.md', version: record!.version, documentId: libraryFileId('Notes/Imported/Future.md'), title: 'First', kind: 'markdown' }])
  await assert.rejects(f.repo.previewLibraryLink(f.link), /in Trash/)
  await writeFile(join(f.root, 'Notes/broken.rove.json'), '{broken')
  await assert.rejects(f.repo.previewLibraryLink({ ...f.link, href: 'Other' }), /fully checked/)
})

test('creation rechecks exact destinations, refuses publication races and never allocates a suffixed substitute', async t => {
  const f = await fixture(t), destination = 'Notes/Imported/Future.md'
  await f.repo.previewLibraryLink(f.link)
  await assert.rejects(f.repo.createLinkedMarkdown(f.link, 'Notes/Elsewhere.md'), /destination changed/)
  let raced = false
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) {
    if (property === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
      assert.equal(args[2]?.kind, 'createIfAbsent')
      if (!raced) { raced = true; await writeFile(join(f.root, destination), 'Outside writer') }
      return target.writeText(...args)
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } }) as FileSystem
  await assert.rejects(f.repository(fs).createLinkedMarkdown(f.link, destination))
  assert.equal(await f.read(destination), 'Outside writer')
  assert.deepEqual((await readdir(join(f.root, 'Notes/Imported'))).sort(), ['Future.md', 'source.md'])
})

test('linked creation retains policy, symlink, occupied directory and module-stop boundaries', async t => {
  const f = await fixture(t)
  await mkdir(join(f.root, 'Notes/Imported/Future.md'))
  await assert.rejects(f.repo.previewLibraryLink(f.link), /already exists/)
  await rm(join(f.root, 'Notes/Imported/Future.md'), { recursive: true })
  await symlink('Imported', join(f.root, 'Notes/Linked'))
  await assert.rejects(f.repo.previewLibraryLink({ ...f.link, href: '../Linked/New' }), /symbolic links/)
  await rm(join(f.root, 'Notes/Linked'))
  for (const href of ['../assets/new', '../../.hidden/new', '../../node_modules/new', './CON']) await assert.rejects(f.repo.previewLibraryLink({ ...f.link, href }), /location/)
  const denied = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(denied.previewLibraryLink(f.link), /policy/)
  let checks = 0
  await assert.rejects(f.repo.createLinkedMarkdown(f.link, 'Notes/Imported/Future.md', () => { if (++checks === 3) throw new Error('The editor stopped.') }), /stopped/)
  assert.equal((await readdir(join(f.root, 'Notes/Imported'))).includes('Future.md'), false)
})

async function client(t: test.TestContext, autoSave = true) {
  const f = await fixture(t), storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const info: EditorInfo = { fileSync: true, name: 'linked-creation', workspaceId: f.root, root: f.root, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2, autoSave, libraryFolders: ['Notes'] } } }
  let before: (() => Promise<void>) | undefined
  const request = (async (method, args) => {
    if (method === 'library.previewLink') return f.repo.previewLibraryLink(args as unknown as LibraryLinkRequest)
    if (method === 'library.createLinkedMarkdown') { await before?.(); return f.repo.createLinkedMarkdown(args!.link as unknown as LibraryLinkRequest, String(args!.path)) }
    if (method === 'open') { const path = String(args!.path); return { path, text: await f.read(path), version: (await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root })))!.version } }
    if (method === 'save') return f.repo.saveSourceFile(String(args!.path), String(args!.text), args!.version as string | null)
    if (method === 'files.observe') return args!.documents
    if (method === 'notes.list') return f.repo.list(true)
    if (method === 'notes.create') { await before?.(); return f.repo.create(String(args!.title), undefined, String(args!.folder)) }
    if (method === 'notes.open') return f.repo.open(String(args!.path))
    throw new Error(method)
  }) as Request
  const editor = new EditorController(info, request, () => {})
  let pending: MissingMarkdownLink | undefined
  editor.navigateLinks(async () => {}, (_message, missing) => { pending = missing })
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await editor.open(f.link.from); await editor.followMarkdownLink(editor.getSnapshot().text.indexOf('[[./Future') + 3)
  assert.ok(pending)
  return { ...f, editor, info, request, pending: () => pending!, gate: (value: typeof before) => { before = value } }
}

test('keyboard creation preserves earlier drafts and undo, then uses original autosave and restart recovery', async t => {
  const f = await client(t), original = f.editor.getSnapshot()
  f.editor.applyEdit({ ...original, from: 0, to: 0, text: 'Earlier typing\n' })
  await assert.rejects(f.editor.createMissingMarkdown(f.pending()), /changed/)
  await f.editor.followMarkdownLink(f.editor.getSnapshot().text.indexOf('[[./Future') + 3)
  await f.editor.createMissingMarkdown(f.pending())
  const created = f.editor.getSnapshot(); assert.equal(created.path, 'Notes/Imported/Future.md')
  f.editor.applyEdit({ ...created, from: 0, to: 0, text: '# New writing\n' })
  await f.editor.flushAll(); assert.equal(await f.read(created.path), '# New writing\n')
  f.editor.switchDocument(original.documentId); assert.match(f.editor.getSnapshot().text, /^Earlier typing/)
  f.editor.undo(); await f.editor.flushAll(); assert.equal(await f.read(original.path), f.source)
  f.editor.switchDocument(created.documentId); await f.editor.prepareStop(); f.editor.dispose()
  const restored = new EditorController(f.info, f.request, () => {})
  assert.equal(restored.getSnapshot().path, created.path); assert.equal(restored.getSnapshot().text, '# New writing\n'); restored.dispose()
})

test('late linked creation retains subsequent typing and refuses competing requests', async t => {
  const f = await client(t, false), pending = f.pending(); let release!: () => void
  f.gate(() => new Promise<void>(resolve => { release = resolve }))
  const work = f.editor.createMissingMarkdown(pending)
  await assert.rejects(f.editor.createMissingMarkdown(pending), /operation to finish/)
  ;(f.editor as unknown as { dispatch(value: unknown): void }).dispatch({ changes: { from: 0, insert: 'Continue writing\n' } })
  release(); await assert.rejects(work, /new file was saved/)
  assert.equal(f.editor.getSnapshot().path, f.link.from); assert.match(f.editor.getSnapshot().text, /^Continue writing/)
  assert.equal(await f.read('Notes/Imported/Future.md'), '')
  assert.equal(await f.read(f.link.from), f.source)
})

test('native linked creation saves locally without selecting another document and participates in shutdown', async t => {
  const f = await client(t), first = await f.repo.create('Native source')
  const notes = new DocumentSession(f.info, f.request); t.after(() => notes.dispose())
  await notes.initialize(); await notes.open(first.path)
  const linked = await notes.createLinkedDocument('Linked native', 'Notes')
  assert.equal(notes.getSnapshot().current?.document.id, first.document.id)
  assert.equal(JSON.parse(await f.read(linked.path)).title, 'Linked native')
  let release!: () => void
  f.gate(() => new Promise<void>(resolve => { release = resolve }))
  const work = notes.createLinkedDocument('During stop', 'Notes')
  while (!release) await new Promise(resolve => setTimeout(resolve, 1))
  const stopped = notes.dispose()
  release(); await assert.rejects(work, /new file was saved/); await stopped
  assert.ok((await f.repo.list()).notes.some(note => note.title === 'During stop'))
})
