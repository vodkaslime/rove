import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setImmediate } from 'node:timers/promises'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../../runtime/test/editor-host-fixture.js'
import { MarkdownIndex } from '../src/host/markdown-index.js'
import { DocumentService } from '../src/host/documents.js'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import { markdownExcluded, markdownExcludedPaths } from '../src/shared/markdown-discovery.js'
import { libraryFileId, markdownSummary } from '../src/shared/markdown-library.js'
import type { LibraryResult } from '../src/shared/library.js'

const deferred = () => {
  let resolve!: () => void
  return { promise: new Promise<void>(done => { resolve = done }), resolve: () => resolve() }
}
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-discovery-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const entered = deferred(), release = deferred(), operations: string[] = []
  let hold: string | undefined
  const fs = new Proxy(runtime.ctx.fs, { get(original, property) {
    const value = Reflect.get(original, property, original)
    if (['listDir', 'readBytes', 'lstat', 'stat'].includes(String(property))) return async (...args: unknown[]) => {
      const path = original.processPath(args[0] as Parameters<FileSystem['processPath']>[0])
      operations.push(String(property) + ':' + path)
      const result = await value.apply(original, args)
      if (property === 'listDir' && path === hold) { hold = undefined; entered.resolve(); await release.promise }
      return result
    }
    return typeof value === 'function' ? value.bind(original) : value
  } })
  t.after(async () => { release.resolve(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const service = new DocumentService(fs, runtime.ctx.attachments, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, bytes: string | Buffer) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), bytes) }
  return { root, runtime, fs, operations, service, repo: service.forWorkspace(root, 'primary'), put,
    hold: (path: string) => { hold = join(root, path) }, entered: entered.promise, release: release.resolve,
    version: async (path: string) => (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(path, { cwd: root })))!.version }
}

test('exclusions use bounded unique exact paths and directory boundaries, with no glob or traversal interpretation', () => {
  assert.deepEqual(markdownExcludedPaths(), [])
  const paths = ['Archive', 'archive', '文档/旧稿.md', 'notes [old].md']
  assert.deepEqual(markdownExcludedPaths(paths), paths)
  assert.notEqual(markdownExcludedPaths(paths), paths)
  assert.equal(markdownExcluded('Archive/sub/a.md', ['Archive']), true)
  assert.equal(markdownExcluded('Archive/a.md', ['Archive/a.md']), true)
  for (const path of ['Archives/a.md', 'archive/a.md', 'Archive/a.md.more']) assert.equal(markdownExcluded(path, ['Archive/a.md']), false)
  assert.equal(markdownExcluded('Archives/a.md', ['Archive']), false)
  assert.equal(markdownExcluded('archive/a.md', ['Archive']), false)
  assert.equal(markdownExcludedPaths(Array.from({ length: 64 }, (_, i) => 'folder' + i)).length, 64)
  for (const value of [null, {}, '', [''], ['.'], ['..'], ['/tmp'], ['C:/docs'], ['a/../b'], ['a/./b'], ['a//b'], ['a/'], ['a\\b'], [' a'], ['a '], ['a\n'], ['*.md'], ['a?'], ['a', 'a'], [null], ['a'.repeat(2001)], Array.from({ length: 65 }, (_, i) => 'p' + i)])
    assert.throws(() => markdownExcludedPaths(value), /64 unique workspace-relative/)
})

test('discovery prunes excluded files and directories before Markdown reads, including explicit roots and malformed files', async t => {
  const f = await fixture(t)
  for (const path of ['Archive/deep/a.md', 'Archives/kept.md', 'exact.md', 'visible.md', 'build/notes/hidden.md']) await f.put(path, '# Search token\n')
  await f.put('bad.md', Buffer.from([255, 0])); await f.put('large.md', 'x'.repeat(1048577))
  const index = new MarkdownIndex(f.fs, f.root, () => ['Archive/deep', 'build/notes'])
  f.operations.length = 0
  const result = await index.catalog(undefined, ['Archive', 'build', 'exact.md', 'bad.md', 'large.md'])
  assert.deepEqual(result.notes.map(note => note.summary.path).sort(), ['Archives/kept.md', 'visible.md'])
  assert.deepEqual(result.errors, [])
  assert.equal(f.operations.some(op => op.startsWith('listDir:') && op.includes('/Archive/')), false)
  assert.equal(f.operations.some(op => op === 'listDir:' + join(f.root, 'Archive')), false)
  assert.equal(f.operations.some(op => op.startsWith('readBytes:') && /\/(exact|bad|large)\.md$/.test(op)), false)
  assert.equal(f.operations.some(op => op.includes('/build/notes')), false)
  const full = await index.catalog()
  assert.equal(full.notes.length, 5); assert.deepEqual(full.errors.map(row => row.path).sort(), ['bad.md', 'large.md'])
})

test('concurrent complete and filtered requests cannot exchange their catalog results', async t => {
  const f = await fixture(t)
  await f.put('Archive/one.md', '# Hidden'); await f.put('visible.md', '# Visible')
  const index = new MarkdownIndex(f.fs, f.root)
  f.hold('.'); const filtered = index.catalog(undefined, ['Archive']); await f.entered
  const same = index.catalog(undefined, ['Archive']), full = index.catalog(), other = index.catalog(undefined, ['visible.md'])
  assert.equal(same, filtered)
  f.release()
  const [a, b, c] = await Promise.all([filtered, full, other])
  assert.deepEqual(a.notes.map(row => row.summary.path), ['visible.md'])
  assert.deepEqual(b.notes.map(row => row.summary.path).sort(), ['Archive/one.md', 'visible.md'])
  assert.deepEqual(c.notes.map(row => row.summary.path), ['Archive/one.md'])
})

test('a changed discovery setting supersedes pending list/search work without changing native documents or another editor', async t => {
  const f = await fixture(t), peer = f.service.forWorkspace(f.root, 'peer'), native = await f.repo.create('Search token')
  await f.put('Archive/one.md', '# Search token'); await f.put('visible.md', '# Search token')
  f.hold('.'); const pending = f.repo.list(true); await f.entered
  const search = f.repo.searchLibrary({ text: 'Search token' })
  f.repo.setMarkdownExcludedPaths(['Archive', 'Notes']); f.release()
  assert.deepEqual((await pending).markdown?.map(row => row.path), ['visible.md'])
  assert.deepEqual((await search).notes.map(row => row.path).sort(), [native.path, 'visible.md'].sort())
  assert.equal((await peer.list(true)).markdown?.length, 2)
  assert.equal((await f.repo.open(native.path)).document.id, native.document.id)
  assert.throws(() => f.repo.setMarkdownExcludedPaths(['../bad']), /64 unique/)
  assert.equal((await f.repo.list(true)).markdown?.length, 1)
  f.repo.setMarkdownExcludedPaths([])
  assert.equal((await f.repo.searchLibrary({ text: 'Search token' })).total, 3)
})

test('excluded references still resolve, protect attachments, and participate in reviewed Markdown moves', async t => {
  const f = await fixture(t)
  const ref = await f.runtime.ctx.attachments.saveFile({ data: new TextEncoder().encode('retained asset'), name: 'original.txt' })
  const asset = await f.repo.importAsset(ref, 'text/plain')
  await f.put('target.md', '# Target\n')
  await f.put('Archive/reference.md', '[Target](../target.md)\n[File](../' + asset.path + ')\n')
  f.repo.setMarkdownExcludedPaths(['Archive', 'target.md'])
  assert.equal((await f.repo.list(true)).markdown?.length, 0)
  assert.equal((await f.repo.resolveLibraryLink({ from: 'visible.md', href: 'target.md' })).documentId, libraryFileId('target.md'))
  assert.equal((await f.repo.backlinks(libraryFileId('target.md'))).references[0]?.source.path, 'Archive/reference.md')
  assert.ok((await f.repo.attachmentLibrary()).entries.find(row => row.path === asset.path)?.uses.some(use => use.path === 'Archive/reference.md'))
  const preview = await f.repo.previewMarkdownMove('target.md', await f.version('target.md'), 'renamed.md')
  assert.ok(preview.files.some(file => file.path === 'Archive/reference.md'))
  assert.equal((await f.repo.applyMarkdownMove(preview.key)).complete, true)
  assert.match(await readFile(join(f.root, 'Archive/reference.md'), 'utf8'), /\.\.\/renamed\.md/)
  assert.equal(await readFile(join(f.root, asset.path), 'utf8'), 'retained asset')
  assert.deepEqual((await f.repo.list(true)).markdown?.map(row => row.path), ['renamed.md'])
})

test('client initialization and configuration races retain exclusions, and direct visits never repopulate hidden results', async t => {
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const info: EditorInfo = { name: 'discovery', workspaceId: 'discovery', root: '/workspace', maxBytes: 1e6, settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, markdownExcludedPaths: ['Archive'] } } }
  const replies: ((value: unknown) => void)[] = []
  const request = (async (method: string) => { assert.equal(method, 'notes.list'); return new Promise<unknown>(resolve => replies.push(resolve)) }) as Request
  const session = new DocumentSession(info, request)
  t.after(async () => { await session.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  assert.deepEqual(session.getSnapshot().markdownExcludedPaths, ['Archive'])
  session.visitFile('Archive/one.md', '# Hidden')
  assert.equal(session.getSnapshot().markdown?.length ?? 0, 0)
  const older = session.refresh(true)
  session.adoptLibraryFolders(['Notes'], ['visible.md'])
  replies[1]!({ notes: [], markdown: [markdownSummary('Archive/one.md', '# Hidden')], errors: [] }); await setImmediate()
  replies[0]!({ notes: [], markdown: [markdownSummary('visible.md', '# Visible')], errors: [] }); await older
  assert.deepEqual(session.getSnapshot().markdown?.map(row => row.path), ['Archive/one.md'])
  session.visitFile('visible.md', '# Still directly open')
  assert.deepEqual(session.getSnapshot().markdown?.map(row => row.path), ['Archive/one.md'])
  session.adoptLibraryFolders(['Notes'], [])
  replies[2]!({ notes: [], markdown: [markdownSummary('visible.md', '# Visible'), markdownSummary('Archive/one.md', '# Hidden')], errors: [] }); await setImmediate()
  assert.equal(session.getSnapshot().markdown?.length, 2)
})

test('shipped Host exposes default, guarded configuration, external Settings validation and filtered external search', async t => {
  const f = await fixture(t)
  await f.put('Archive/one.md', '# Host search token'); await f.put('visible.md', '# Host search token')
  const call = await editorHostFixture(f.runtime.ctx, 'markdown-discovery')
  type Configuration = { revision: number; value: { markdownExcludedPaths: string[] } }
  const initial = await call<Configuration>('settings')
  assert.deepEqual(initial.value.markdownExcludedPaths, [])
  const configured = await call<Configuration>('configure', { revision: initial.revision, value: { markdownExcludedPaths: ['Archive'] } })
  assert.deepEqual(configured.value.markdownExcludedPaths, ['Archive'])
  assert.deepEqual((await call<LibraryResult>('library.search', { text: 'Host search token' })).notes.map(row => row.path), ['visible.md'])
  await assert.rejects(call('configure', { revision: initial.revision, value: { markdownExcludedPaths: [] } }), /revision|changed|Reload/i)
  await assert.rejects(call('configure', { revision: configured.revision, value: { markdownExcludedPaths: ['../bad'] } }), /64 unique/)
  const descriptor = f.runtime.ctx.settings.describe().find(item => (item.value as Configuration['value'])?.markdownExcludedPaths?.[0] === 'Archive')!
  assert.ok(descriptor)
  await assert.rejects(f.runtime.ctx.settings.update(descriptor.ns, { markdownExcludedPaths: ['bad*'] }, descriptor.revision), /64 unique/)
  await f.runtime.ctx.settings.update(descriptor.ns, { markdownExcludedPaths: [] }, descriptor.revision)
  assert.equal((await call<LibraryResult>('library.search', { text: 'Host search token' })).total, 2)
  assert.equal(f.runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})
