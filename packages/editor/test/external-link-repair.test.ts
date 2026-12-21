import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../../runtime/test/editor-host-fixture.js'
import { DocumentRepository } from '../src/host/documents.js'
import { documentLink } from '../src/shared/document-links.js'
import { libraryFileId } from '../src/shared/markdown-library.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { LibraryMovePreview, LibraryMoveResult } from '../src/shared/library-moves.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-external-links-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, text: string) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), text) }
  const version = async (path: string) => (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(path, { cwd: root })))!.version
  const move = async (from: string, to: string) => { await mkdir(join(root, to, '..'), { recursive: true }); await rename(join(root, from), join(root, to)) }
  return { root, runtime, repository, repo: repository(), put, move, version, read: (path: string) => readFile(join(root, path), 'utf8') }
}

test('outside moves repair native and Markdown backlinks and outgoing media with exact source and recoverable originals', async t => {
  const f = await fixture(t), original = 'docs/a.md', current = 'Notes/Moved/a.md'
  const href = documentLink({ documentId: libraryFileId(original), blockId: 'part' })
  const native = await f.repo.create('Native')
  native.document.blocks = [{ id: 'p', type: 'paragraph', content: [{ type: 'link', href, content: [{ type: 'text', text: 'A', styles: {} }] }] },
    { id: 'opaque', type: 'example.block', props: { href }, content: [] }]
  const saved = await f.repo.save(native.path, native.document, native.version)
  const source = '\ufeff---\r\npath: docs/a.md\r\n---\r\n# A\n\n[Peer](b.md#part) ![Image](image.svg) [self](a.md#part)\n`[code](b.md)`\n\n```md\n[code](b.md)\n```\n'
  await f.put(original, source); await f.put('docs/b.md', '# B\n'); await f.put('docs/image.svg', '<svg/>')
  const backlink = '# Index\r\n[A](docs/a.md#part) [[A|Read A]]\n'
  await f.put('index.md', backlink); await f.move(original, current)
  const plan = await f.repo.previewExternalMove(original, current, await f.version(current), true)
  assert.deepEqual(plan.external, { from: original, to: current, rebase: true })
  assert.deepEqual(plan.locations, []); assert.ok(plan.files.every(row => row.path === row.destination))
  assert.equal(plan.files.find(row => row.path === native.path)?.references?.[0]?.before, href)
  const result = await f.repo.applyLibraryMove(plan.key)
  assert.equal(result.complete, true, result.error); assert.deepEqual(result.moved, [])
  assert.equal(await f.read(current), source.replace('(b.md#part)', '(../../docs/b.md#part)').replace('(image.svg)', '(../../docs/image.svg)'))
  assert.equal(await f.read('index.md'), backlink.replace('docs/a.md', current).replace('[[A|', '[[Notes/Moved/a.md|'))
  const document = (await f.repo.open(native.path)).document
  assert.match(JSON.stringify(document.blocks[0]), new RegExp(libraryFileId(current)))
  assert.deepEqual(document.blocks[1], native.document.blocks[1]); assert.equal(await f.read('docs/image.svg'), '<svg/>')
  await assert.rejects(f.read(original), { code: 'ENOENT' })
  const restarted = f.repository(), entries = (await restarted.libraryMoveRecoveries()).entries
  assert.equal(entries[0]?.state, 'complete'); assert.deepEqual(entries[0]?.external, plan.external)
  assert.equal((await restarted.libraryMoveOriginal(plan.key, plan.files.findIndex(row => row.path === current))).text, source)
  assert.deepEqual(JSON.parse((await restarted.libraryMoveOriginal(plan.key, plan.files.findIndex(row => row.path === native.path))).text), saved.document)
  assert.ok((await restarted.sourceFileHistory(current)).entries.length)
  const asset = (await restarted.attachmentLibrary()).entries.find(row => row.path === 'docs/image.svg')
  assert.ok(asset?.uses.some(use => use.path.includes('library-moves/') && use.path.endsWith('-before.txt')))
  assert.ok(asset?.uses.some(use => use.path.includes('library-moves/') && use.path.endsWith('-after.txt')))
})

test('folder moves can retain relative targets while repairing canonical self links and incoming references', async t => {
  const f = await fixture(t), old = 'docs/a.md', path = 'Notes/Relocated/a.md'
  const self = documentLink({ documentId: libraryFileId(old) })
  const source = '# A\n![Picture](image.svg) [B](b.md) [self](' + self + ')\n'
  await f.put(old, source); await f.put('docs/b.md', '# B\n'); await f.put('docs/image.svg', '<svg/>'); await f.put('index.md', '[A](docs/a.md)\n')
  await mkdir(join(f.root, 'Notes'), { recursive: true }); await rename(join(f.root, 'docs'), join(f.root, 'Notes/Relocated'))
  const plan = await f.repo.previewExternalMove(old, path, await f.version(path), false)
  assert.equal((await f.repo.applyLibraryMove(plan.key)).complete, true)
  assert.equal(await f.read(path), source.replace(self, documentLink({ documentId: libraryFileId(path) })))
  assert.equal(await f.read('index.md'), '[A](Notes/Relocated/a.md)\n')
  assert.equal(await f.read('Notes/Relocated/image.svg'), '<svg/>')
})

test('occupied former locations, stale versions, catalog edits, symlinks and policy refuse without changing files', async t => {
  const f = await fixture(t)
  await f.put('new/a.md', '# A\n'); await f.put('index.md', '[A](old/a.md)\n')
  const version = await f.version('new/a.md')
  await assert.rejects(f.repo.previewExternalMove('old/a.md', 'new/a.md', 'stale', true), /Refresh/)
  await f.put('old/a.md', '# Reused\n')
  await assert.rejects(f.repo.previewExternalMove('old/a.md', 'new/a.md', version, true), /occupied/)
  await rm(join(f.root, 'old/a.md'))
  let plan = await f.repo.previewExternalMove('old/a.md', 'new/a.md', version, true)
  await f.put('late.md', '[A](old/a.md)\n')
  await assert.rejects(f.repo.applyLibraryMove(plan.key), /Refresh/)
  plan = await f.repo.previewExternalMove('old/a.md', 'new/a.md', version, true)
  await f.put('old/a.md', '# Reused after preview\n')
  await assert.rejects(f.repo.applyLibraryMove(plan.key), /occupied/)
  assert.equal(await f.read('old/a.md'), '# Reused after preview\n'); await rm(join(f.root, 'old/a.md'))
  await symlink(join(f.root, 'new'), join(f.root, 'alias'), 'dir')
  await assert.rejects(f.repo.previewExternalMove('alias/old.md', 'new/a.md', version, true), /symbolic links/)
  const readOnly = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(readOnly.previewExternalMove('old/a.md', 'new/a.md', version, true), /policy/)
  assert.equal(await f.read('index.md'), '[A](old/a.md)\n'); assert.equal(await f.read('new/a.md'), '# A\n')
})

test('an interrupted in-place repair survives restart, retains originals and refuses outside edits or reused old paths', async t => {
  const f = await fixture(t), source = '# A\n![Image](image.svg)\n', backlink = '[A](old/a.md)\n'
  await f.put('new/a.md', source); await f.put('index.md', backlink)
  let fail = true
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, key) {
    if (key === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
      if (fail && target.processPath(args[0]) === join(f.root, 'new/a.md')) { fail = false; throw new Error('Interrupted link repair') }
      return target.writeText(...args)
    }
    const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = f.repository(fs), plan = await repo.previewExternalMove('old/a.md', 'new/a.md', await f.version('new/a.md'), true)
  const result = await repo.applyLibraryMove(plan.key)
  assert.equal(result.complete, false); assert.match(result.error!, /Interrupted link repair/)
  const restarted = f.repository()
  assert.equal((await restarted.libraryMoveRecoveries()).entries[0]?.state, 'pending')
  for (const [index, row] of plan.files.entries()) assert.equal((await restarted.libraryMoveOriginal(plan.key, index)).text, row.path === 'new/a.md' ? source : backlink)
  await f.put('old/a.md', '# Occupied\n')
  assert.match((await restarted.resumeLibraryMove(plan.key)).error!, /occupied/)
  await rm(join(f.root, 'old/a.md')); await f.put('new/a.md', '# Outside edit\n')
  assert.match((await restarted.resumeLibraryMove(plan.key)).error!, /linked file changed/)
  assert.equal(await f.read('new/a.md'), '# Outside edit\n')
  await f.put('new/a.md', source)
  const resumed = await restarted.resumeLibraryMove(plan.key)
  assert.equal(resumed.complete, true, resumed.error); assert.deepEqual(resumed.moved, [])
  assert.equal(await f.read('index.md'), '[A](new/a.md)\n')
  assert.equal(await f.read('new/a.md'), source.replace('(image.svg)', '(../old/image.svg)'))
  await assert.rejects(f.read('old/a.md'), { code: 'ENOENT' })
})

test('actual Host transports repair previews, originals and recovery through the original Client with hidden-draft guards', async t => {
  const f = await fixture(t), host = await editorHostFixture(f.runtime.ctx, 'external-links')
  await f.put('old/a.md', '# A\n![Image](image.svg)\n'); await f.put('index.md', '[A](old/a.md)\n')
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) } })
  const info = await host<EditorInfo>('info'); info.settings.value.autoSave = false
  const service = new EditorService(); t.after(async () => { await service.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  let editor = service.create(info, host as Request)
  await editor.open('old/a.md'); await f.move('old/a.md', 'new/a.md'); await editor.observe()
  assert.equal(editor.getSnapshot().path, 'new/a.md'); assert.equal(editor.getSnapshot().previousPath, 'old/a.md')
  await editor.prepareStop(); await editor.documents.dispose(); editor.dispose()
  editor = service.create(info, host as Request)
  assert.equal(editor.getSnapshot().previousPath, 'old/a.md')
  await editor.open('index.md')
  const index = editor.getSnapshot()
  editor.applyEdit({ ...index, from: index.text.length, to: index.text.length, text: 'Unsaved backlink draft\n' })
  await editor.open('new/a.md')
  const plan = await editor.previewExternalLinks('old/a.md', true)
  await assert.rejects(editor.documents.applyLibraryMove(plan), /Save or resolve/)
  assert.equal(await f.read('index.md'), '[A](old/a.md)\n')
  editor.closeDocument(index.documentId, true)
  const fresh = await editor.previewExternalLinks('old/a.md', true)
  const peer = service.create({ ...info, name: 'repair-peer', identity: 'repair-peer' }, host as Request)
  await peer.open('index.md')
  peer.applyEdit({ ...peer.getSnapshot(), from: 0, to: 0, text: 'Private peer draft\n' })
  await assert.rejects(editor.documents.applyLibraryMove(fresh), /Save or resolve/)
  assert.equal(peer.getSnapshot().text, 'Private peer draft\n[A](old/a.md)\n')
  peer.undo()
  assert.equal((await editor.documents.applyLibraryMove(fresh)).complete, true)
  assert.equal(peer.getSnapshot().text, '[A](new/a.md)\n')
  assert.equal(editor.getSnapshot().previousPath, undefined); assert.equal(editor.getSnapshot().conflict, false)
  assert.equal(editor.getSnapshot().text, '# A\n![Image](../old/image.svg)\n')
  assert.equal(await f.read('index.md'), '[A](new/a.md)\n')
  assert.equal((await host<LibraryMoveResult>('library.resumeMove', { key: fresh.key })).complete, true)
  const recovery = await host<{ entries: LibraryMovePreview[] }>('library.moveRecoveries')
  assert.deepEqual(recovery.entries[0]?.external, fresh.external)
  await editor.prepareStop(); await editor.documents.dispose(); editor.dispose()
  editor = service.create(info, host as Request); assert.equal(editor.getSnapshot().previousPath, undefined)
})
