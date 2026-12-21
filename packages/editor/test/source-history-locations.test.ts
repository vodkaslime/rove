import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { DocumentRepository } from '../src/host/documents.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const snapshotPath = (path: string, key: string) => '.rove/documents/file-history/' + hash(path) + '/' + key + '.json'
const contextPath = (path: string, key: string) => snapshotPath(path, key).replace('.json', '.location.json')
const original = '\ufeff# Earlier\r\n\n![Historical image](image.svg)\r\n\n[Peer](peer.md#section)\n'
const current = '# Current\n\nThe picture is only in history.\n'
const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"/>'
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(resolve('../../.artifacts/history-location-domain-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(() => runtime.dispose())
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), read = (path: string) => readFile(join(root, path), 'utf8')
  const put = async (path: string, text: string) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), text) }
  const file = async (path: string) => {
    const target = await runtime.ctx.fs.resolve(path, { cwd: root }), before = await runtime.ctx.fs.stat(target)
    assert.ok(before); const text = await read(path)
    assert.equal((await runtime.ctx.fs.stat(target))?.version, before.version)
    const fileIdentity = await repo.fileIdentity(path, before.version)
    return { path, text, version: before.version, ...(fileIdentity ? { fileIdentity } : {}) }
  }
  const seed = async () => {
    await put('Notes/Source/image.svg', picture); await put('Notes/Source/peer.md', '# Peer\n')
    const initial = await repo.saveSourceFile('Notes/Source/note.md', original, null)
    assert.equal(initial.historyWarning, undefined)
    const saved = await repo.saveSourceFile('Notes/Source/note.md', current, initial.version)
    assert.equal(saved.historyWarning, undefined)
    const history = await repo.sourceFileHistory('Notes/Source/note.md')
    assert.ok(history.entries.length >= 2)
    return history.entries.find(entry => entry.excerpt.startsWith('# Earlier'))!
  }
  const follow = async (before: Awaited<ReturnType<typeof file>>, next: string, owner = repo) => {
    assert.ok(before.fileIdentity)
    const row = (await owner.observeSourceFiles([{ path: before.path, version: before.version, fileIdentity: before.fileIdentity!, follow: true }], file))[0]!
    assert.equal(row.file?.path, next); assert.equal(row.historyWarning, undefined)
    return row.file!
  }
  return { root, runtime, repository, repo, read, put, file, seed, follow }
}

test('outside folder moves retain old media, exact original snapshots, real restoration and native source undo after restart', async t => {
  const f = await fixture(t), old = await f.seed(), path = 'Notes/Source/note.md', next = 'Notes/Renamed/note.md'
  const immutable = await f.read(snapshotPath(path, old.key)), before = await f.file(path)
  await rename(join(f.root, 'Notes/Source'), join(f.root, 'Notes/Renamed'))
  const followed = await f.follow(before, next)
  const revision = await f.repo.sourceFileRevision(next, old.key)
  assert.equal(revision.text, original); assert.equal(revision.originalText, original)
  assert.equal(await f.read(snapshotPath(path, old.key)), immutable)
  assert.equal(await f.read(snapshotPath(next, old.key)), immutable)
  const inventory = await f.repo.attachmentLibrary(), image = inventory.entries.find(entry => entry.path === 'Notes/Renamed/image.svg')
  assert.ok(image?.uses.some(use => use.source === 'history')); assert.equal(image?.status, 'present')
  assert.ok(image?.uses.every(use => use.source !== 'document'))
  await rename(join(f.root, 'Notes/Renamed'), join(f.root, 'Notes/Final'))
  const restarted = f.repository(), final = 'Notes/Final/note.md'
  await f.follow(followed, final, restarted)
  const info: EditorInfo = { name: 'history-locations', root: f.root, workspaceId: f.root, maxBytes: 1048576, fileSync: true,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: true } } }
  const request = (async (method, args) => {
    if (method === 'open') return f.file(args!.path as string)
    if (method === 'files.observe') return []
    if (method === 'files.historyRevision') return restarted.sourceFileRevision(args!.path as string, args!.key as string)
    if (method === 'files.prepareHistoryRestore') return restarted.prepareSourceRestore(args as never)
    if (method === 'save') return restarted.saveSourceFile(args!.path as string, args!.text as string, args!.version as string)
    throw new Error(method)
  }) as Request
  const editor = new EditorController(info, request, () => {}); t.after(() => editor.dispose())
  await editor.open(final)
  const selected = await editor.historyRevision(old.key)
  await editor.restoreHistory(selected.revision, selected.expected)
  assert.equal(await f.read(final), original); assert.equal(await f.read('Notes/Final/image.svg'), picture)
  editor.undo(); await editor.flushDocument(editor.getSnapshot().documentId); assert.equal(await f.read(final), current)
  editor.redo(); await editor.flushDocument(editor.getSnapshot().documentId); assert.equal(await f.read(final), original)
  assert.equal((await f.repository().sourceFileRevision(final, old.key)).text, original)
  await assert.rejects(f.read(path), { code: 'ENOENT' }); await assert.rejects(f.read(next), { code: 'ENOENT' })
})

test('external context composes with reviewed folder moves and another external move without rewriting immutable originals', async t => {
  const f = await fixture(t), old = await f.seed(), before = await f.file('Notes/Source/note.md')
  await rename(join(f.root, 'Notes/Source'), join(f.root, 'Notes/Outside'))
  await f.follow(before, 'Notes/Outside/note.md')
  const plan = await f.repo.previewFolderMove('Notes/Outside', 'Notes/Reviewed')
  assert.equal((await f.repo.applyLibraryMove(plan.key)).complete, true)
  assert.equal((await f.repo.sourceFileRevision('Notes/Reviewed/note.md', old.key)).text, original)
  // Reviewed publication retains a recovery hard link. A subsequent ordinary
  // save gives the active file its own identity without discarding that original.
  await f.repo.saveSourceFile('Notes/Reviewed/note.md', current + 'Later edit.\n', (await f.file('Notes/Reviewed/note.md')).version)
  const reviewed = await f.file('Notes/Reviewed/note.md')
  await rename(join(f.root, 'Notes/Reviewed'), join(f.root, 'Notes/Final'))
  await f.follow(reviewed, 'Notes/Final/note.md', f.repository())
  assert.equal((await f.repository().sourceFileRevision('Notes/Final/note.md', old.key)).text, original)
  const inventory = await f.repo.attachmentLibrary()
  assert.ok(inventory.entries.find(entry => entry.path === 'Notes/Final/image.svg')?.uses.some(use => use.source === 'history'))
  assert.equal(await f.read('Notes/Final/image.svg'), picture)
})

test('a reviewed file move before an outside move keeps earlier resource translation and subsequent reviewed moves', async t => {
  const f = await fixture(t), old = await f.seed()
  const plan = await f.repo.previewMarkdownMove('Notes/Source/note.md', (await f.file('Notes/Source/note.md')).version, 'Notes/Reviewed/note.md')
  assert.equal((await f.repo.applyMarkdownMove(plan.key)).complete, true)
  await f.repo.saveSourceFile('Notes/Reviewed/note.md', current + 'Later edit.\n', (await f.file('Notes/Reviewed/note.md')).version)
  const before = await f.file('Notes/Reviewed/note.md')
  await rename(join(f.root, 'Notes/Reviewed'), join(f.root, 'Notes/Outside'))
  await f.follow(before, 'Notes/Outside/note.md')
  const expected = original.replace('(image.svg)', '(../Source/image.svg)').replace('(peer.md#section)', '(../Source/peer.md#section)')
  assert.equal((await f.repo.sourceFileRevision('Notes/Outside/note.md', old.key)).text, expected)
  const next = await f.repo.previewMarkdownMove('Notes/Outside/note.md', (await f.file('Notes/Outside/note.md')).version, 'Notes/Nested/Final/note.md')
  assert.equal((await f.repo.applyMarkdownMove(next.key)).complete, true)
  assert.equal((await f.repository().sourceFileRevision('Notes/Nested/Final/note.md', old.key)).text, expected.replaceAll('../Source/', '../../Source/'))
  assert.equal(await f.read('Notes/Source/image.svg'), picture)
})

test('legacy history follows outside moves with authored URLs and does not infer an attachment move from filenames', async t => {
  const f = await fixture(t), old = await f.seed(), before = await f.file('Notes/Source/note.md')
  // Existing schema-1 snapshots need no resource-identity migration.
  assert.equal('context' in JSON.parse(await f.read(snapshotPath(before.path, old.key))), false)
  await f.put('Notes/Destination/image.svg', '<svg>Different file</svg>')
  await rename(join(f.root, before.path), join(f.root, 'Notes/Destination/note.md'))
  await f.follow(before, 'Notes/Destination/note.md')
  assert.equal((await f.repo.sourceFileRevision('Notes/Destination/note.md', old.key)).text, original)
  assert.equal(await f.read('Notes/Source/image.svg'), picture)
  assert.equal(await f.read('Notes/Destination/image.svg'), '<svg>Different file</svg>')
  assert.equal(await f.read('Notes/Destination/note.md'), current)
  const moved = await f.file('Notes/Destination/note.md')
  await rename(join(f.root, moved.path), join(f.root, before.path))
  await f.follow(moved, before.path)
  assert.equal((await f.repo.sourceFileRevision(before.path, old.key)).text, original)
})

test('saving original bytes after returning to their earlier path replaces only the derived interpretation and invalidates old comparisons', async t => {
  const f = await fixture(t), old = await f.seed(), path = 'Notes/Source/note.md', moved = 'Notes/Reviewed/note.md'
  const immutable = await f.read(snapshotPath(path, old.key))
  const plan = await f.repo.previewMarkdownMove(path, (await f.file(path)).version, moved)
  assert.equal((await f.repo.applyMarkdownMove(plan.key)).complete, true)
  await f.repo.saveSourceFile(moved, current + 'Later edit.\n', (await f.file(moved)).version)
  const before = await f.file(moved)
  await rename(join(f.root, moved), join(f.root, path)); await f.follow(before, path)
  const earlier = await f.repo.sourceFileRevision(path, old.key)
  assert.match(earlier.text, /\.\.\/Source\/image\.svg/)
  const saved = await f.repo.saveSourceFile(path, original, (await f.file(path)).version)
  const revision = await f.repository().sourceFileRevision(path, old.key)
  assert.equal(revision.text, original); assert.equal(await f.read(path), original)
  assert.notEqual(revision.version, earlier.version)
  assert.equal(await f.read(snapshotPath(path, old.key)), immutable)
  await assert.rejects(f.repo.prepareSourceRestore({ path, key: old.key, historyVersion: earlier.version, version: saved.version, text: original, expectedText: earlier.text }), /comparison changed/)
})

test('interrupted history association retains original snapshots, blocks incomplete attachment cleanup and retries after restart', async t => {
  const f = await fixture(t), old = await f.seed(), before = await f.file('Notes/Source/note.md'), next = 'Notes/After/note.md'
  await rename(join(f.root, 'Notes/Source'), join(f.root, 'Notes/After'))
  let fail = true
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) {
    if (property === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
      if (fail && target.processPath(args[0]).endsWith('/' + hash(next) + '/' + old.key + '.json')) { fail = false; throw new Error('Interrupted history copy') }
      return target.writeText(...args)
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } }) as FileSystem
  const interrupted = f.repository(fs)
  const rows = await interrupted.observeSourceFiles([{ path: before.path, version: before.version, fileIdentity: before.fileIdentity!, follow: true }], f.file)
  assert.match(rows[0]!.historyWarning!, /previous history/)
  assert.equal(JSON.parse(await f.read(snapshotPath(before.path, old.key))).text, original)
  assert.ok((await interrupted.attachmentLibrary()).errors.some(error => error.message.includes('snapshot is unavailable')))
  const restarted = f.repository(); await f.follow(before, next, restarted)
  assert.equal((await restarted.sourceFileRevision(next, old.key)).text, original)
  assert.deepEqual((await restarted.attachmentLibrary()).errors, [])
})

test('history context versions reject stale restoration and damaged or symbolic-link context files', async t => {
  const f = await fixture(t), old = await f.seed(), before = await f.file('Notes/Source/note.md'), next = 'Notes/After/note.md'
  await rename(join(f.root, 'Notes/Source'), join(f.root, 'Notes/After')); await f.follow(before, next)
  const revision = await f.repo.sourceFileRevision(next, old.key), file = await f.file(next), path = contextPath(next, old.key), bytes = await f.read(path)
  const input = { path: next, key: old.key, historyVersion: revision.version, version: file.version, text: current, expectedText: revision.text }
  await f.put(path, bytes + ' ')
  await assert.rejects(f.repo.prepareSourceRestore(input), /comparison changed/)
  await f.put(path, bytes.replace('Notes/After/note.md', 'Notes/Other/note.md'))
  await assert.rejects(f.repo.sourceFileRevision(next, old.key), /damaged/)
  assert.ok((await f.repo.attachmentLibrary()).errors.length > 0)
  await rename(join(f.root, path), join(f.root, path + '.retained'))
  await symlink(join(f.root, path + '.retained'), join(f.root, path))
  await assert.rejects(f.repo.sourceFileRevision(next, old.key), /symbolic links/)
  assert.equal(await f.read(next), current)
})
