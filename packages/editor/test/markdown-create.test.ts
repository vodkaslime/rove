import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-create-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository()
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  return { root, runtime, repo, repository, read: (path: string) => readFile(join(root, path), 'utf8') }
}

test('new Markdown notes allocate readable local names, preserve occupied paths and use the configured library', async t => {
  const f = await fixture(t)
  await mkdir(join(f.root, 'Writing/个人'), { recursive: true }); await mkdir(join(f.root, 'Writing/个人/Untitled 2.md'))
  await writeFile(join(f.root, 'Writing/个人/Untitled.md'), 'Existing content\r\n')
  await symlink('Untitled.md', join(f.root, 'Writing/个人/Untitled 3.md'))
  f.repo.setLibraryFolders(['Writing/个人', 'Notes'])
  const [first, second] = await Promise.all([f.repo.createMarkdown('Untitled'), f.repo.createMarkdown('Untitled')])
  assert.equal(first.path, 'Writing/个人/Untitled 4.md'); assert.equal(second.path, 'Writing/个人/Untitled 5.md')
  assert.equal(first.text, ''); assert.ok(first.version); assert.equal(await f.read(first.path), '')
  assert.equal(await f.read('Writing/个人/Untitled.md'), 'Existing content\r\n')
  assert.equal(await f.read('Writing/个人/Untitled 3.md'), 'Existing content\r\n')
  const translated = await f.repo.createMarkdown('未命名', 'Notes/Nested')
  assert.equal(translated.path, 'Notes/Nested/未命名.md'); assert.equal(await f.read(translated.path), '')
  assert.equal((await f.repo.searchLibrary({ folder: 'Writing/个人' })).notes.filter(note => note.path === first.path).length, 1)
  assert.throws(() => f.repo.createMarkdown('Untitled', '../escape'), /valid location/)
  assert.throws(() => f.repo.createMarkdown('Untitled', 'Notes/assets'), /valid location/)
  await assert.rejects(f.repo.createMarkdown('bad\nname'), /document title/)
})

test('ordinary Markdown creation follows workspace directories and root without changing native library roots', async t => {
  const f = await fixture(t)
  await writeFile(join(f.root, 'Untitled.md'), '# Existing root content\r\n')
  const nested = await f.repo.createMarkdown('未命名', 'Guides/深入')
  const parent = await f.repo.createMarkdown('Untitled', 'Guides')
  const root = await f.repo.createMarkdown('Untitled', '.')
  assert.equal(nested.path, 'Guides/深入/未命名.md'); assert.equal(parent.path, 'Guides/Untitled.md'); assert.equal(root.path, 'Untitled 2.md')
  for (const note of [nested, parent, root]) assert.equal(await f.read(note.path), '')
  assert.equal(await f.read('Untitled.md'), '# Existing root content\r\n')
  const catalog = await f.repo.list(true)
  assert.deepEqual(catalog.libraryFolders, ['Notes'])
  for (const note of [nested, parent, root]) assert.ok(catalog.markdown?.some(item => item.path === note.path))
  await assert.rejects(f.repo.create('Native note', undefined, 'Guides'), /configured document library/)
  for (const folder of ['../outside', '', './Guides', '/tmp', '.rove', '.hidden', 'node_modules', 'Guides/dist', 'Notes/assets', 'assets/' + 'a'.repeat(64)]) {
    assert.throws(() => f.repo.createMarkdown('Untitled', folder), /location/)
  }
  // Explicitly configured libraries retain their established discovery policy.
  f.repo.setLibraryFolders(['.writing', 'Notes'])
  const configured = await f.repo.createMarkdown('Untitled', '.writing')
  assert.equal(configured.path, '.writing/Untitled.md')
  assert.ok((await f.repo.list(true)).markdown?.some(item => item.path === configured.path))
  assert.throws(() => f.repo.createMarkdown('Untitled', '.writing/assets'), /location/)
})

test('a publication race keeps the outside file and retries through exclusive original filesystem writes', async t => {
  const f = await fixture(t); let raced = false
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) {
    if (property === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
      assert.equal(args[2]?.kind, 'createIfAbsent')
      if (!raced) { raced = true; await writeFile(join(f.root, 'Notes/Untitled.md'), 'Outside writer') }
      return target.writeText(...args)
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } }) as FileSystem
  const created = await f.repository(fs).createMarkdown('Untitled')
  assert.equal(created.path, 'Notes/Untitled 2.md'); assert.equal(await f.read('Notes/Untitled.md'), 'Outside writer')
  assert.equal(await f.read(created.path), '')
})

test('new-note creation respects policy, parent symlinks and module withdrawal before publication', async t => {
  const f = await fixture(t)
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) {
    if (property === 'sandboxMode') return 'read-only'
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } }) as FileSystem
  const denied = new DocumentRepository(fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(denied.createMarkdown('Untitled'), /policy/)
  await assert.rejects(denied.createMarkdown('Untitled', '.'), /policy/)
  await assert.rejects(denied.createMarkdown('Untitled', 'Guides'), /policy/)
  await mkdir(join(f.root, 'Actual')); await symlink('Actual', join(f.root, 'Notes'))
  await assert.rejects(f.repo.createMarkdown('Untitled'), /symbolic links/)
  await symlink('Actual', join(f.root, 'Linked'))
  await assert.rejects(f.repo.createMarkdown('Untitled', 'Linked'), /symbolic links/)
  assert.deepEqual(await readdir(join(f.root, 'Actual')), [])
  f.repo.setLibraryFolders(['Writing'])
  let checks = 0
  await assert.rejects(f.repo.createMarkdown('Untitled', 'Writing', () => { if (++checks === 3) throw new Error('The editor stopped.') }), /stopped/)
  assert.deepEqual(await readdir(join(f.root, 'Writing')), [])
})

async function client(t: test.TestContext, autoSave = true) {
  const f = await fixture(t), storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const info: EditorInfo = { fileSync: true, name: 'creation', workspaceId: f.root, root: f.root, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2, autoSave, libraryFolders: ['Writing/个人', 'Notes'] } } }
  f.repo.setLibraryFolders(info.settings.value.libraryFolders)
  let before: (() => Promise<void>) | undefined, created = 0
  const request = (async (method, args) => {
    assert.deepEqual(JSON.parse(JSON.stringify(args)), args)
    if (method === 'files.createMarkdown') { await before?.(); const result = await f.repo.createMarkdown(String(args!.title), String(args!.folder)); created++; return result }
    if (method === 'open') { const path = String(args!.path); return { path, text: await f.read(path), version: (await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root })))!.version } }
    if (method === 'save') return f.repo.saveSourceFile(String(args!.path), String(args!.text), args!.version as string | null)
    if (method === 'files.observe') return args!.documents
    throw new Error(method)
  }) as Request
  const editors: EditorController[] = []
  const make = () => { const editor = new EditorController(info, request, () => {}); editors.push(editor); return editor }
  const editor = make()
  t.after(() => { for (const editor of editors) editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  return { ...f, editor, make, count: () => created, gate: (value: typeof before) => { before = value } }
}

test('a new Markdown note writes a local file immediately, autosaves typing and restores through the original draft owner', async t => {
  const f = await client(t)
  await f.editor.newMarkdown('Untitled')
  const state = f.editor.getSnapshot()
  assert.equal(state.path, 'Writing/个人/Untitled.md'); assert.equal(state.language, 'markdown'); assert.equal(state.markdownMode, 'live')
  assert.equal(state.dirty, false); assert.equal(await f.read(state.path), '')
  f.editor.applyEdit({ ...state, from: 0, to: 0, text: '# Local writing\n\n自动保存。\n' })
  for (let attempt = 0; attempt < 100 && f.editor.getSnapshot().dirty; attempt++) await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(await f.read(state.path), '# Local writing\n\n自动保存。\n'); assert.equal(f.editor.getSnapshot().dirty, false)
  f.editor.undo(); await f.editor.flushAll(); assert.equal(await f.read(state.path), '')
  f.editor.redo(); await f.editor.prepareStop(); f.editor.dispose()
  const restored = f.make()
  assert.equal(restored.getSnapshot().path, state.path); assert.equal(restored.getSnapshot().text, '# Local writing\n\n自动保存。\n')
  assert.equal(restored.getSnapshot().dirty, false)
})

test('creation retains earlier draft undo and honors manual saving without losing the new destination', async t => {
  const f = await client(t, false), original = f.editor.getSnapshot()
  f.editor.applyEdit({ ...original, from: 0, to: 0, text: 'Unsaved code draft' })
  await f.editor.newMarkdown('Untitled', 'Notes')
  const note = f.editor.getSnapshot()
  f.editor.applyEdit({ ...note, from: 0, to: 0, text: 'Manual preference' })
  await f.editor.flushAll(); assert.equal(await f.read(note.path), '')
  assert.equal(f.editor.getSnapshot().dirty, true); assert.equal(f.editor.getSnapshot().durable, true)
  f.editor.switchDocument(original.documentId); assert.equal(f.editor.getSnapshot().text, 'Unsaved code draft')
  f.editor.undo(); assert.equal(f.editor.getSnapshot().text, ''); f.editor.redo()
  f.editor.switchDocument(note.documentId); await f.editor.save(); assert.equal(await f.read(note.path), 'Manual preference')
  f.editor.newDocument(); assert.equal(f.editor.getSnapshot().path, ''); assert.equal(f.editor.getSnapshot().language, 'text')
})

test('capacity and creation failures preserve the current file, while retry creates exactly one note', async t => {
  const f = await client(t, false), original = f.editor.getSnapshot()
  f.editor.applyEdit({ ...original, from: 0, to: 0, text: 'Retained' })
  f.gate(async () => { throw new Error('EACCES: permission denied') })
  await assert.rejects(f.editor.newMarkdown('Untitled'), /EACCES/)
  assert.equal(f.editor.getSnapshot().text, 'Retained'); assert.equal(f.editor.getSnapshot().busy, false); assert.equal(f.count(), 0)
  assert.equal(f.editor.getSnapshot().error, '', 'creation errors must not masquerade as a failure saving the previous file')
  f.gate(undefined); await f.editor.newMarkdown('Untitled'); assert.equal(f.count(), 1)
  while (f.editor.getSnapshot().documents.length < 12) f.editor.newDocument()
  const full = f.editor.getSnapshot()
  await assert.rejects(f.editor.newMarkdown('Untitled'), /Up to 12/)
  assert.equal(f.count(), 1); assert.equal(f.editor.getSnapshot().documentId, full.documentId)
})

test('delayed creation never replaces later typing and concurrent creation is refused before publication', async t => {
  const f = await client(t, false); let release!: () => void
  f.gate(() => new Promise<void>(resolve => { release = resolve }))
  const pending = f.editor.newMarkdown('Untitled')
  await assert.rejects(f.editor.newMarkdown('Untitled'), /operation to finish/)
  const original = f.editor.getSnapshot()
  ;(f.editor as unknown as { dispatch(value: { changes: { from: number; insert: string } }): void }).dispatch({ changes: { from: 0, insert: 'Typing during creation' } })
  release(); await assert.rejects(pending, /new file was saved/)
  assert.equal(f.editor.getSnapshot().documentId, original.documentId); assert.equal(f.editor.getSnapshot().text, 'Typing during creation')
  assert.equal(await f.read('Writing/个人/Untitled.md'), ''); assert.equal(f.count(), 1)
  await f.editor.open('Writing/个人/Untitled.md'); assert.equal(f.editor.getSnapshot().language, 'markdown')
  f.editor.switchDocument(original.documentId); assert.equal(f.editor.getSnapshot().text, 'Typing during creation')
})

test('shutdown waits for creation and a late result does not select a note in a stopping editor', async t => {
  const f = await client(t, false); let release!: () => void, stopped = false
  f.gate(() => new Promise<void>(resolve => { release = resolve }))
  const original = f.editor.getSnapshot(), pending = assert.rejects(f.editor.newMarkdown('Untitled'), /new file was saved/)
  const stopping = f.editor.prepareStop().then(() => { stopped = true })
  await new Promise(resolve => setTimeout(resolve, 10)); assert.equal(stopped, false)
  release(); await pending; await stopping
  assert.equal(f.editor.getSnapshot().documentId, original.documentId); assert.equal(await f.read('Writing/个人/Untitled.md'), '')
  f.editor.dispose(); assert.equal(f.editor.getSnapshot().active, false)
})
