import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, link, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentBuffer } from '../src/client/document-buffer.js'
import { EditorService } from '../src/client/service.js'
import { EditorController, type Request, type EditorInfo } from '../src/client/controller.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../../runtime/test/editor-host-fixture.js'
import { isJsonValue } from '../../../vendor/harness-util-values/src/index.js'

async function fixture(t: test.TestContext) {
  const directory = resolve('../../.artifacts')
  await mkdir(directory, { recursive: true })
  const root = await mkdtemp(join(directory, 'external-location-domain-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(() => runtime.dispose())
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  await mkdir(join(root, 'Notes')); await mkdir(join(root, 'Notes/moved'))
  const read = async (path: string) => {
    const target = await runtime.ctx.fs.resolve(path, { cwd: root }), before = await runtime.ctx.fs.stat(target)
    if (!before) throw new Error('missing')
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await runtime.ctx.fs.readBytes(target))
    assert.equal((await runtime.ctx.fs.stat(target))?.version, before.version)
    return { path, text, version: before.version, fileIdentity: await repo.fileIdentity(path, before.version) }
  }
  return { root, runtime, repo, read, put: (path: string, text: string) => writeFile(join(root, path), text) }
}

test('original Host and Client transport renamed files and identity-unavailable observations as lossless data', async t => {
  const f = await fixture(t), host = await editorHostFixture(f.runtime.ctx, 'location-wire')
  type File = { path: string; text: string; version: string; fileIdentity?: string }
  type Observation = { path: string; version: string; file?: File; fileIdentity?: string; historyWarning?: string }
  await f.put('Notes/original.md', '# Original\n')
  const opened = await host<File>('open', { path: 'Notes/original.md' })
  assert.ok(opened.fileIdentity)
  const saved = await host<{ version: string; fileIdentity?: string }>('save', { path: opened.path, text: '# Saved\n', version: opened.version })
  assert.ok(saved.fileIdentity)
  await rename(join(f.root, opened.path), join(f.root, 'Notes/moved/saved.md'))
  const rows = await host<Observation[]>('files.observe', { documents: [{ path: opened.path, version: saved.version, fileIdentity: saved.fileIdentity!, follow: true }] })
  assert.equal(rows[0]?.file?.path, 'Notes/moved/saved.md')
  assert.equal(rows[0]?.file?.text, '# Saved\n')
  assert.equal('historyWarning' in rows[0]!, false)
  await link(join(f.root, 'Notes/moved/saved.md'), join(f.root, 'Notes/hardlink.md'))
  const linked = await host<File>('open', { path: 'Notes/hardlink.md' })
  assert.equal('fileIdentity' in linked, false)
  const unchanged = await host<Observation[]>('files.observe', { documents: [{ path: linked.path, version: linked.version, follow: true }] })
  assert.equal('fileIdentity' in unchanged[0]!, false)
  assert.equal('file' in unchanged[0]!, false)
  const info = await host<EditorInfo>('info')
  const request: Request = async <T>(method: string, args?: Record<string, unknown>) => {
    assert.ok(isJsonValue(args ?? {}), 'Client arguments must pass the original lossless JSON contract')
    return host<T>(method, args)
  }
  const editor = new EditorController(info, request, () => {})
  t.after(() => editor.dispose())
  await editor.open(linked.path); await editor.observe()
  assert.equal(editor.getSnapshot().error, '')
  await f.put(linked.path, '# Changed outside\n'); await editor.observe()
  assert.equal(editor.getSnapshot().text, '# Changed outside\n')
  assert.equal(editor.getSnapshot().error, '')
})

test('native missing-path observations follow unique document identity, retain local edits and reject lookalikes', async t => {
  const f = await fixture(t), original = await f.repo.create('Original')
  const request = (async (method, args) => {
    if (method === 'notes.save') return f.repo.save(args!.path as string, args!.document, args!.version as string)
    throw new Error(method)
  }) as Request
  const buffer = new DocumentBuffer(original, 1, request, () => {})
  t.after(() => buffer.retire())
  buffer.update({ title: 'Unsaved title' })
  const path = 'Notes/moved/original.rove.json'
  await rename(join(f.root, original.path), join(f.root, path))
  const row = { path: original.path, version: original.version, documentId: original.document.id, createdAt: original.document.createdAt }
  const observed = (await f.repo.observe([row]))[0]!
  assert.equal(observed.record?.path, path)
  buffer.observe(observed)
  assert.equal(buffer.getSnapshot().current.document.title, 'Unsaved title')
  assert.equal(buffer.getSnapshot().current.path, path)
  assert.equal(buffer.getSnapshot().conflict, false)
  await buffer.flush()
  assert.equal((await f.repo.open(path)).document.title, 'Unsaved title')
  await assert.rejects(readFile(join(f.root, original.path)), { code: 'ENOENT' })
  await copyFile(join(f.root, path), join(f.root, 'Notes/duplicate.rove.json'))
  assert.match((await f.repo.observe([row]))[0]!.error!, /missing/)
  await rm(join(f.root, 'Notes/duplicate.rove.json'))
  assert.match((await f.repo.observe([{ ...row, createdAt: 'different identity' }]))[0]!.error!, /missing/)
  const replacement = await f.repo.create('Replacement')
  await rename(join(f.root, replacement.path), join(f.root, original.path))
  buffer.observe((await f.repo.observe([{ ...row, path, version: buffer.getSnapshot().current.version }]))[0]!)
  assert.equal((await f.repo.open(original.path)).document.id, replacement.document.id)
})

test('native relocation with simultaneous outside writing keeps both versions and the new recovery path', async t => {
  const f = await fixture(t), original = await f.repo.create('Conflict')
  const buffer = new DocumentBuffer(original, 1, (async () => { throw new Error('unexpected write') }) as Request, () => {})
  t.after(() => buffer.retire()); buffer.update({ title: 'Local draft' })
  const path = 'Notes/moved/conflict.rove.json'
  await rename(join(f.root, original.path), join(f.root, path))
  await f.put(path, JSON.stringify({ ...original.document, title: 'Outside draft' }))
  buffer.observe((await f.repo.observe([{ path: original.path, version: original.version, documentId: original.document.id, createdAt: original.document.createdAt }]))[0]!)
  assert.equal(buffer.getSnapshot().current.path, path)
  assert.equal(buffer.getSnapshot().current.document.title, 'Local draft')
  assert.equal(buffer.getSnapshot().external?.document.title, 'Outside draft')
  assert.equal(buffer.getSnapshot().conflict, true)
  await buffer.flush(); assert.equal((await f.repo.open(path)).document.title, 'Outside draft')
})

test('Markdown follows original native identity rather than copied bytes and carries existing history', async t => {
  const f = await fixture(t), source = 'Notes/writing.md', target = 'Notes/moved/writing.md'
  const original = '\ufeff# Writing\r\n\nRetain exact original bytes.\r\n'
  const saved = await f.repo.saveSourceFile(source, original, null)
  assert.match(saved.fileIdentity!, /^local-v1:/)
  assert.equal(saved.historyWarning, undefined)
  await f.repo.checkpointSourceFile(source)
  const history = await f.repo.sourceFileHistory(source)
  assert.ok(history.entries.length > 0)
  await copyFile(join(f.root, source), join(f.root, 'Notes/copy.md'))
  await rename(join(f.root, source), join(f.root, target))
  const row = { path: source, version: saved.version, fileIdentity: saved.fileIdentity, follow: true }
  const observed = (await f.repo.observeSourceFiles([row], f.read))[0]!
  assert.equal(observed.file?.path, target); assert.equal(observed.file?.text, original)
  assert.equal(observed.file?.fileIdentity, saved.fileIdentity)
  assert.deepEqual((await f.repo.sourceFileHistory(target)).entries.map(entry => entry.key).sort(), history.entries.map(entry => entry.key).sort())
  assert.equal(await readFile(join(f.root, target), 'utf8'), original)
  await rm(join(f.root, target))
  assert.match((await f.repo.observeSourceFiles([row], f.read))[0]!.error!, /missing/)
  await symlink(join(f.root, 'Notes/copy.md'), join(f.root, target))
  const copied = await f.read('Notes/copy.md')
  assert.equal(await f.repo.fileIdentity(target, copied.version), undefined)
  await link(join(f.root, 'Notes/copy.md'), join(f.root, 'Notes/hardlink.md'))
  const linked = await f.read('Notes/copy.md')
  assert.equal(linked.fileIdentity, undefined)
})

test('Markdown rename preserves manual drafts, original undo, restart identity and concurrent-write conflicts', async t => {
  const f = await fixture(t), data = new Map<string, string>(), info: EditorInfo = { name: 'notes', workspaceId: f.root, root: f.root, maxBytes: 1048576, fileSync: true,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) } })
  const service = new EditorService(); t.after(async () => { await service.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const request = (async (method, args) => {
    if (method === 'open') return f.read(args!.path as string)
    if (method === 'files.observe') return f.repo.observeSourceFiles(args!.documents as never, f.read)
    if (method === 'save') return f.repo.saveSourceFile(args!.path as string, args!.text as string, args!.version as string)
    return info.settings
  }) as Request
  await f.repo.saveSourceFile('Notes/a.md', '# Original\n', null)
  let editor = service.create(info, request)
  await editor.open('Notes/a.md')
  service.applyEdit(editor.id, { ...editor.getSnapshot(), from: 0, to: 0, text: 'Local addition.\n' })
  await rename(join(f.root, 'Notes/a.md'), join(f.root, 'Notes/b.md'))
  await editor.observe()
  assert.equal(editor.getSnapshot().path, 'Notes/b.md'); assert.equal(editor.getSnapshot().dirty, true)
  assert.equal(editor.getSnapshot().conflict, false)
  editor.undo(); assert.equal(editor.getSnapshot().text, '# Original\n')
  editor.redo(); assert.equal(editor.getSnapshot().text, 'Local addition.\n# Original\n')
  editor.dispose()
  await rename(join(f.root, 'Notes/b.md'), join(f.root, 'Notes/moved/c.md'))
  editor = service.create(info, request); await editor.observe()
  // The constructor also observes recovered drafts; wait for that admitted work.
  for (let tries = 0; tries < 100 && editor.getSnapshot().path !== 'Notes/moved/c.md'; tries++) await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(editor.getSnapshot().path, 'Notes/moved/c.md')
  assert.equal(editor.getSnapshot().text, 'Local addition.\n# Original\n')
  await rename(join(f.root, 'Notes/moved/c.md'), join(f.root, 'Notes/d.md'))
  await f.put('Notes/d.md', '# Outside\n')
  await editor.observe()
  assert.equal(editor.getSnapshot().path, 'Notes/d.md')
  assert.equal(editor.getSnapshot().conflict, true)
  assert.equal(editor.getSnapshot().external?.text, '# Outside\n')
  assert.equal(editor.getSnapshot().text, 'Local addition.\n# Original\n')
})
