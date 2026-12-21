import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { FsTargetKey, FsVersion, type FileSystem, type FsDirEntry } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { libraryListing, prepareLibraryEntries } from '../src/host/library-scan.js'
import { MarkdownIndex } from '../src/host/markdown-index.js'
import { DocumentService } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}
const target = (path: string) => ({ targetKey: FsTargetKey(path), displayPath: path })
const entry = (name: string, type: FsDirEntry['type'] = 'file'): FsDirEntry => ({ name, type, target: target(name) })

test('discovery overlaps at most eight files, retains provider order and drains before descending', async () => {
  const gate = deferred(), started: string[] = []
  let active = 0, maximum = 0
  const rows = [...Array.from({ length: 10 }, (_, i) => entry(String(i))), entry('nested', 'directory'), entry('last')]
  const iterator = prepareLibraryEntries(rows, async row => {
    started.push(row.name); maximum = Math.max(maximum, ++active)
    await gate.promise; active--
    if (row.name === '3') throw new Error('one unavailable file')
    return row.name
  })
  const first = iterator.next(); await setImmediate()
  assert.equal(active, 8); assert.deepEqual(started, rows.slice(0, 8).map(row => row.name))
  gate.resolve()
  const output = [(await first).value!]
  for await (const row of iterator) {
    if (row.entry.type === 'directory') {
      assert.equal(active, 0); assert.equal(started.includes('last'), false)
      await setImmediate(); assert.equal(started.includes('last'), false)
    }
    output.push(row)
  }
  assert.equal(maximum, 8); assert.equal(active, 0)
  assert.deepEqual(output.map(row => row.entry.name), rows.map(row => row.name))
  assert.deepEqual(output.filter(row => !row.ok).map(row => row.entry.name), ['3'])
  assert.equal(output.at(-1)?.ok, true)
})

test('directory sharing belongs to one discovery request, including provider errors', async () => {
  let calls = 0, fail = false
  const fs = { listDir: async () => { calls++; if (fail) throw new Error('unavailable'); return [entry(String(calls))] } } as unknown as FileSystem
  const listing = libraryListing(fs)
  const a = listing(target('opaque')), b = listing({ ...target('opaque'), displayPath: 'another spelling' })
  assert.equal(a, b); assert.equal((await a)[0]?.name, '1'); assert.equal(calls, 1)
  assert.equal((await libraryListing(fs)(target('opaque')))[0]?.name, '2')
  fail = true
  const failed = libraryListing(fs), pending = failed(target('opaque'))
  assert.equal(pending, failed(target('opaque'))); await assert.rejects(pending, /unavailable/)
  fail = false
  assert.equal((await libraryListing(fs)(target('opaque')))[0]?.name, '4')
})

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-library-scan-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const entered = deferred(), release = deferred()
  let heldPath: string | undefined, failedPath: string | undefined
  const listings = new Map<string, number>()
  const fs = new Proxy(runtime.ctx.fs, { get(original, property) {
    if (property === 'listDir') return async (...args: Parameters<FileSystem['listDir']>) => {
      const path = original.processPath(args[0]); listings.set(path, (listings.get(path) ?? 0) + 1)
      if (path === failedPath) throw new Error('directory unavailable')
      const result = await original.listDir(...args)
      if (path === heldPath) { heldPath = undefined; entered.resolve(); await release.promise }
      return result
    }
    const value = Reflect.get(original, property, original)
    return typeof value === 'function' ? value.bind(original) : value
  } })
  t.after(async () => { release.resolve(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const service = new DocumentService(fs, runtime.ctx.attachments, () => runtime.ctx.sandboxPolicy.resolve())
  return { root, fs, repo: service.forWorkspace(root, 'one'), peer: service.forWorkspace(root, 'two'), listings,
    fail: (path?: string) => { failedPath = path ? join(root, path) : undefined },
    hold: (path: string) => { heldPath = join(root, path) }, entered: entered.promise, release: release.resolve }
}

test('mixed requests share directory enumeration without hiding later outside edits, renames or deletion', async t => {
  const { root, repo, listings } = await fixture(t)
  const native = await repo.create('Native')
  await writeFile(join(root, 'Notes/one.md'), '# First\nneedle\n')
  listings.clear()
  assert.equal((await repo.list(true)).markdown?.length, 1)
  assert.equal(listings.get(join(root, 'Notes')), 1, 'three discovery consumers enumerate once')
  await writeFile(join(root, 'Notes/one.md'), '# Changed\noutside-token\n')
  assert.equal((await repo.searchLibrary({ text: 'outside-token' })).total, 1)
  await rename(join(root, 'Notes/one.md'), join(root, 'Notes/two.md'))
  assert.equal((await repo.searchLibrary({ text: 'outside-token' })).notes[0]?.path, 'Notes/two.md')
  await rm(join(root, 'Notes/two.md'))
  assert.equal((await repo.searchLibrary({ text: 'outside-token' })).total, 0)
  assert.equal((await repo.open(native.path)).document.title, 'Native')
})

test('a failed shared directory leaves siblings readable and is retried on the next request', async t => {
  const f = await fixture(t)
  await f.repo.create('Readable native'); await mkdir(join(f.root, 'Notes/Unavailable'))
  await writeFile(join(f.root, 'Notes/readable.md'), '# Readable Markdown')
  await writeFile(join(f.root, 'Notes/Unavailable/hidden.md'), '# Temporarily hidden')
  f.fail('Notes/Unavailable')
  const partial = await f.repo.list(true)
  assert.equal(partial.notes.length, 1); assert.equal(partial.markdown?.length, 1)
  assert.ok(partial.errors.some(error => /directory unavailable/.test(error.message)))
  assert.equal(f.listings.get(join(f.root, 'Notes/Unavailable')), 1)
  f.fail()
  const recovered = await f.repo.list(true)
  assert.equal(recovered.markdown?.length, 2); assert.deepEqual(recovered.errors, [])
})

test('all callers receive a fresh Markdown scan after a peer saves during discovery', { timeout: 20000 }, async t => {
  const f = await fixture(t)
  await mkdir(join(f.root, 'Notes/ZZZ'), { recursive: true })
  const initial = await f.repo.saveSourceFile('Notes/AAA.md', '# Old title\nold token\n', null)
  await f.repo.list(true)
  f.hold('Notes/ZZZ')
  const searches = [f.repo.searchLibrary({ text: 'new token' }), f.repo.searchLibrary({ text: 'new token' })]
  await f.entered
  await f.peer.saveSourceFile('Notes/AAA.md', '# New title\nnew token\n', initial.version)
  f.release()
  for (const result of await Promise.all(searches)) {
    assert.equal(result.total, 1); assert.equal(result.notes[0]?.title, 'New title'); assert.deepEqual(result.errors, [])
  }
})

test('a mixed search repeats its already completed native half when a peer writes during the Markdown half', { timeout: 20000 }, async t => {
  const f = await fixture(t), native = await f.repo.create('Old title')
  await mkdir(join(f.root, 'ZZZ'))
  // Native discovery covers Notes only. Markdown still has this outside folder
  // to visit, so the native half has settled before the guarded write completes.
  f.hold('ZZZ')
  const pending = f.repo.searchLibrary({ text: 'New title' })
  await f.entered
  assert.equal((await f.repo.search({})).notes[0]?.title, 'Old title', 'the native scan has settled before the write')
  await f.peer.save(native.path, { ...native.document, title: 'New title' }, native.version)
  f.release()
  assert.equal((await pending).total, 1)
})

test('changing explicit hidden roots during discovery refreshes both formats for shared callers', { timeout: 20000 }, async t => {
  const f = await fixture(t)
  f.repo.setLibraryFolders(['.old'])
  await f.repo.create('Old native'); await f.repo.saveSourceFile('.old/one.md', '# Old Markdown', null)
  f.peer.setLibraryFolders(['.new'])
  await f.peer.create('New native'); await f.peer.saveSourceFile('.new/two.md', '# New Markdown', null)
  await mkdir(join(f.root, 'ZZZ'))
  f.hold('ZZZ')
  const pending = f.repo.searchLibrary({}), shared = f.repo.searchLibrary({})
  await f.entered; f.repo.setLibraryFolders(['.new']); f.release()
  for (const result of await Promise.all([pending, shared])) assert.deepEqual(result.notes.map(note => note.title).sort(), ['New Markdown', 'New native'])
})

test('outside changes during a listing and duplicate identities are reported deterministically', async t => {
  const f = await fixture(t), native = await f.repo.create('Same identity')
  const bytes = await readFile(join(f.root, native.path))
  await writeFile(join(f.root, 'Notes/duplicate.rove.json'), bytes)
  await writeFile(join(f.root, 'Notes/one.md'), '# Before')
  f.hold('Notes')
  const pending = f.repo.list(true)
  await f.entered
  await writeFile(join(f.root, 'Notes/one.md'), '# After')
  f.release()
  const result = await pending
  assert.deepEqual(result.notes, []); assert.equal(result.markdown?.[0]?.title, 'After')
  assert.equal(result.errors.filter(error => /Duplicate document identity/.test(error.message)).length, 1)
  await rm(join(f.root, 'Notes/duplicate.rove.json'))
  assert.equal((await f.repo.list()).notes[0]?.id, native.document.id)
})

for (const kind of ['documents', 'bytes'] as const) test('Markdown ' + kind + ' limit never reads ahead into omitted content', { timeout: 30000 }, async () => {
  const count = kind === 'documents' ? 10001 : 33, maximum = kind === 'documents' ? 10000 : 32
  const content = new TextEncoder().encode(kind === 'documents' ? '# Small' : 'x'.repeat(1024 * 1024))
  let reads = 0
  const fs = {
    resolve: async (path: string) => target(path), contains: () => true,
    lstat: async (path: string) => path === 'Notes' ? undefined : ({ type: path === '.' ? 'directory' : 'file', version: FsVersion('v1') }),
    stat: async () => ({ type: 'file', version: FsVersion('v1'), size: content.length }),
    listDir: async () => Array.from({ length: count }, (_, i) => entry(String(i).padStart(5, '0') + '.md')),
    readBytes: async () => { reads++; return content },
  } as unknown as FileSystem
  const result = await new MarkdownIndex(fs, '.').catalog()
  assert.equal(result.notes.length, maximum); assert.equal(reads, maximum)
  assert.equal(result.errors.length, 1); assert.match(result.errors[0]!.message, /workspace limit/)
})
