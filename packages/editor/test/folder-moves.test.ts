import test from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdtemp, mkdir, open, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentFiles } from '../src/host/document-files.js'
import { FolderMoveTree } from '../src/host/folder-move-tree.js'
import { documentAsset } from '../src/shared/media.js'
import { documentLink } from '../src/shared/document-links.js'
import { libraryFileId } from '../src/shared/markdown-library.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-folder-moves-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, bytes: string | Uint8Array) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), bytes) }
  return { root, runtime, repository, repo: repository(), put, read: (path: string) => readFile(join(root, path), 'utf8') }
}
function intercept(fs: FileSystem, overrides: Partial<FileSystem>): FileSystem {
  return new Proxy(fs, { get(target, property) { const value = Reflect.get(overrides, property) ?? Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } })
}

test('whole mixed trees keep binaries, empty folders, managed media, native identity, exact Markdown and historical references after restart', async t => {
  const f = await fixture(t), note = await f.repo.create('Native')
  const bytes = Uint8Array.from([0, 255, 4, 7, 0]), ref = await f.runtime.ctx.attachments.saveFile({ data: bytes, name: 'picture.png' }), asset = await f.repo.importAsset(ref, 'image/png')
  const assetUrl = 'rove-asset:' + encodeURIComponent(asset.path) + '#image%2Fpng'
  note.document.blocks = [{ id: 'image', type: 'image', props: { url: assetUrl } }, { id: 'peer', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId('Notes/nested/a.md') }), content: [{ type: 'text', text: 'A', styles: {} }] }] }]
  const saved = await f.repo.save(note.path, note.document, note.version)
  await f.repo.save(saved.path, { ...saved.document, title: 'Later native' }, saved.version)
  const source = '\ufeff# A\r\n\n[Peer](b.md) ![Picture](../' + asset.path.slice('Notes/'.length) + ') [Outside](../../outside.md)\n'
  await f.put('Notes/nested/a.md', source); await f.put('Notes/nested/b.md', '# B\n[A](a.md)\n')
  await f.repo.checkpointSourceFile('Notes/nested/a.md')
  await f.put('Notes/nested/a.md', source + 'More.\n')
  await f.put('outside.md', '[A](Notes/nested/a.md) [File](Notes/data.bin)\n')
  await f.put('Notes/data.bin', bytes); await f.put('Notes/run.sh', '#!/bin/sh\nexit 0\n'); await chmod(join(f.root, 'Notes/run.sh'), 0o751)
  await mkdir(join(f.root, 'Notes/empty/deeper'), { recursive: true })
  await chmod(join(f.root, 'Notes/empty'), 0o750)
  const plan = await f.repo.previewFolderMove('Notes', 'Archive')
  assert.equal(plan.folder?.from, 'Notes'); assert.deepEqual(plan.folder?.libraryFolders, ['Archive'])
  assert.ok(plan.folder?.entries.some(row => row.path === asset.path))
  const writer = await open(join(f.root, 'Notes/data.bin'), 'r+'); t.after(() => writer.close())
  let configured = false
  const result = await f.repo.applyLibraryMove(plan.key, async (before, after, commit) => { assert.deepEqual(before, ['Notes']); if (commit) { f.repo.setLibraryFolders([...after]); configured = true } })
  assert.equal(result.complete, true, result.error); assert.equal(configured, true)
  assert.equal((await f.repo.open(note.path.replace('Notes/', 'Archive/'))).document.id, note.document.id)
  assert.equal(await f.read('Archive/nested/a.md'), source + 'More.\n')
  assert.equal(await f.read('outside.md'), '[A](Archive/nested/a.md) [File](Archive/data.bin)\n')
  assert.deepEqual(new Uint8Array(await readFile(join(f.root, asset.path.replace('Notes/', 'Archive/')))), bytes)
  assert.equal((await stat(join(f.root, 'Archive/run.sh'))).mode & 0o777, 0o751)
  assert.ok((await stat(join(f.root, 'Archive/empty/deeper'))).isDirectory())
  assert.equal((await stat(join(f.root, 'Archive/empty'))).mode & 0o777, 0o750)
  await assert.rejects(stat(join(f.root, 'Notes')), { code: 'ENOENT' })
  const restarted = f.repository(); restarted.setLibraryFolders(['Archive'])
  const history = await restarted.sourceFileHistory('Archive/nested/a.md'), earlier = history.entries.find(entry => entry.path === 'Notes/nested/a.md' && entry.bytes === Buffer.byteLength(source))!
  assert.ok(earlier)
  const revision = await restarted.sourceFileRevision('Archive/nested/a.md', earlier.key)
  assert.equal(revision.originalText, source); assert.equal(revision.text, source)
  const nativeHistory = await restarted.history(note.path.replace('Notes/', 'Archive/'))
  const nativeRevision = await restarted.historyRevision(note.path.replace('Notes/', 'Archive/'), nativeHistory.entries.find(entry => entry.title === 'Native' && entry.excerpt.includes('A'))!.key)
  assert.equal(documentAsset(String(nativeRevision.document.blocks[0]?.props?.url))?.path, asset.path.replace('Notes/', 'Archive/'))
  const attachments = await restarted.attachmentLibrary()
  assert.equal(attachments.entries.some(entry => entry.status !== 'present'), false, JSON.stringify(attachments))
  assert.ok(attachments.entries.find(entry => entry.path === asset.path.replace('Notes/', 'Archive/'))?.uses.some(use => use.source === 'history'))
  await writer.write(Uint8Array.from([9, 9, 9]), 0, 3, 0); await writer.truncate(3)
  const index = plan.folder!.entries.findIndex(row => row.path === 'Notes/data.bin')
  assert.deepEqual(Buffer.from((await restarted.folderMoveOriginal(plan.key, index, false, 0, 100)).data, 'base64'), Buffer.from(bytes))
  assert.deepEqual(Buffer.from((await restarted.folderMoveOriginal(plan.key, index, true, 0, 100)).data, 'base64'), Buffer.from([9, 9, 9]))
  assert.deepEqual(await readFile(join(f.root, 'Archive/data.bin')), Buffer.from(bytes))
  assert.equal((await restarted.resumeLibraryMove(plan.key)).complete, true)
})

test('empty folders move and late source additions stay intact without recursive removal', async t => {
  const f = await fixture(t)
  await mkdir(join(f.root, 'Notes/Empty/deeper'), { recursive: true })
  const empty = await f.repo.previewFolderMove('Notes/Empty', 'Notes/Renamed')
  assert.equal(empty.locations.length, 0)
  const moved = await f.repo.applyLibraryMove(empty.key)
  assert.equal(moved.complete, true, moved.error); assert.ok((await stat(join(f.root, 'Notes/Renamed/deeper'))).isDirectory())
  await f.put('Notes/Data/original.bin', Uint8Array.from([1, 2]))
  let injected = false
  const fs = intercept(f.runtime.ctx.fs, { readByteRange: async (target, range) => {
    if (!injected && f.runtime.ctx.fs.processPath(target).endsWith('-captured')) { injected = true; await f.put('Notes/Data/late.bin', Uint8Array.from([8])) }
    return f.runtime.ctx.fs.readByteRange(target, range)
  } })
  const repo = f.repository(fs), plan = await repo.previewFolderMove('Notes/Data', 'Notes/MovedData'), result = await repo.applyLibraryMove(plan.key)
  assert.equal(result.complete, false); assert.equal(injected, true)
  assert.deepEqual(await readFile(join(f.root, 'Notes/Data/late.bin')), Buffer.from([8]))
  assert.deepEqual(await readFile(join(f.root, 'Notes/MovedData/original.bin')), Buffer.from([1, 2]))
  await rm(join(f.root, 'Notes/Data/late.bin'))
  assert.equal((await f.repository().resumeLibraryMove(plan.key)).complete, true)
})

test('reviews reject changed bytes, new children, occupied/overlapping destinations, symlinks and read-only policy before moving sources', async t => {
  const f = await fixture(t)
  await f.put('Notes/Folder/a.md', '# A\n'); await f.put('Notes/Folder/file.bin', Uint8Array.from([0, 1]))
  const plan = await f.repo.previewFolderMove('Notes/Folder', 'Notes/Next')
  await f.put('Notes/Folder/file.bin', Uint8Array.from([0, 2]))
  await assert.rejects(f.repo.applyLibraryMove(plan.key), /folder changed/)
  const changed = await f.repo.previewFolderMove('Notes/Folder', 'Notes/Next')
  await f.put('Notes/Folder/new.txt', 'Outside')
  await assert.rejects(f.repo.applyLibraryMove(changed.key), /folder changed/)
  await assert.rejects(f.repo.previewFolderMove('Notes/Folder', 'Notes/Folder/Child'), /outside the source/)
  await assert.rejects(f.repo.previewFolderMove('Notes/Folder', '.git/Documents'), /version-control/)
  await assert.rejects(f.repo.previewFolderMove('Notes/Folder', 'Notes/.rove/Documents'), /internals/)
  await mkdir(join(f.root, 'Notes/Next'))
  await assert.rejects(f.repo.previewFolderMove('Notes/Folder', 'Notes/Next'), /already exists/)
  await symlink(join(f.root, 'Notes/Folder/a.md'), join(f.root, 'Notes/Folder/link'))
  await assert.rejects(f.repo.previewFolderMove('Notes/Folder', 'Notes/Other'), /symbolic links/)
  await rm(join(f.root, 'Notes/Folder/link'))
  const readonly = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root, writableRoots: [] }))
  await assert.rejects(readonly.previewFolderMove('Notes/Folder', 'Notes/Other'), /policy/)
  assert.equal(await f.read('Notes/Folder/a.md'), '# A\n')
  const note = await f.repo.create('Original identity')
  await f.put('Unindexed/duplicate.rove.json', JSON.stringify(note.document))
  await assert.rejects(f.repo.previewFolderMove('Unindexed', 'UnindexedMoved'), /duplicate document identities/)
})

test('interrupted directory publication resumes from owned nodes and refuses an independently replaced destination', async t => {
  const f = await fixture(t)
  await f.put('Notes/Folder/a.md', '# A\n'); await f.put('Notes/Folder/data.bin', Uint8Array.from([0, 5]))
  let failed = false
  const fs = intercept(f.runtime.ctx.fs, { writeText: async (target, text, guard) => {
    if (!failed && f.runtime.ctx.fs.processPath(target).endsWith('operation.json') && text.includes('"published"')) { failed = true; throw new Error('Injected journal write failure') }
    return f.runtime.ctx.fs.writeText(target, text, guard)
  } })
  const repo = f.repository(fs), plan = await repo.previewFolderMove('Notes/Folder', 'Notes/Next'), result = await repo.applyLibraryMove(plan.key)
  assert.equal(result.complete, false); assert.match(result.error!, /Injected/)
  assert.equal(await f.read('Notes/Folder/a.md'), '# A\n')
  // The catch checkpoint retained the exact directory identity despite the
  // interrupted first write; it can be resumed by a fresh repository owner.
  const restarted = f.repository()
  assert.equal((await restarted.resumeLibraryMove(plan.key)).complete, true)
  await f.put('Notes/Another/file.bin', Uint8Array.from([7]))
  const files = new DocumentFiles(f.runtime.ctx.fs, f.root, path => f.repo.open(path), () => f.runtime.ctx.sandboxPolicy.resolve())
  const tree = new FolderMoveTree(f.runtime.ctx.fs, f.root, files), data = await tree.preview('Notes/Another', 'Notes/Other'), base = '.rove/tree-fixture'
  await tree.stage(data, base, new Set()); await tree.publish(data, base, new Set(), async () => {})
  await rm(join(f.root, 'Notes/Other/file.bin')); await f.put('Notes/Other/file.bin', Uint8Array.from([7]))
  await assert.rejects(tree.capture(data, base, new Set()), /moved file changed/)
  assert.deepEqual(await readFile(join(f.root, 'Notes/Another/file.bin')), Buffer.from([7]))
})

test('an actually killed Host resumes a partly captured mixed tree without replacing reviewed originals or losing empty directories', { timeout: 60000 }, async t => {
  const f = await fixture(t)
  const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/folder-move-crash.ts', import.meta.url)), f.root], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
  let output = ''; child.stdout!.on('data', data => { output += data }); child.stderr!.on('data', data => { output += data })
  const done = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => child.once('exit', (code, signal) => resolve({ code, signal })))
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await done })
  const captured = await Promise.race([
    once(child, 'message', { signal: t.signal }).then(([value]) => value as { key: string }),
    done.then(result => { throw new Error('The Host exited before capture: ' + JSON.stringify(result) + '\n' + output) }),
  ])
  assert.deepEqual(captured, JSON.parse(await readFile(join(f.root, '.folder-captured.json'), 'utf8')))
  child.kill('SIGKILL'); assert.equal((await done).signal, 'SIGKILL')
  const repo = f.repository(), entries = await repo.libraryMoveRecoveries()
  assert.equal(entries.entries.find(row => row.key === captured.key)?.state, 'pending')
  const resumed = await repo.resumeLibraryMove(captured.key)
  assert.equal(resumed.complete, true, resumed.error)
  assert.deepEqual(await readFile(join(f.root, 'Notes/Destination/media.bin')), Buffer.from([0, 255, 4]))
  assert.deepEqual(await readFile(join(f.root, 'Notes/Destination/other.bin')), Buffer.from([3, 0, 1]))
  assert.equal(await f.read('Notes/Destination/note.md'), '# Source\n![Media](media.bin)\n')
  assert.equal(await f.read('index.md'), '[Source](Notes/Destination/note.md)\n')
  assert.ok((await stat(join(f.root, 'Notes/Destination/empty'))).isDirectory())
  await assert.rejects(stat(join(f.root, 'Notes/Source')), { code: 'ENOENT' })
})

test('history restoration follows two folder moves for moved and incoming documents without changing immutable original snapshots', async t => {
  const f = await fixture(t), original = '# Source\n![Image](image.png)\n', incoming = '[Source](Notes/Source/note.md) ![Image](Notes/Source/image.png)\n'
  await f.put('Notes/Source/note.md', original); await f.put('Notes/Source/image.png', Uint8Array.from([2, 3])); await f.put('incoming.md', incoming)
  await f.repo.checkpointSourceFile('Notes/Source/note.md'); await f.repo.checkpointSourceFile('incoming.md')
  const old = (await f.repo.sourceFileHistory('Notes/Source/note.md')).entries[0]!, outside = (await f.repo.sourceFileHistory('incoming.md')).entries[0]!
  const first = await f.repo.previewFolderMove('Notes/Source', 'Notes/First')
  assert.equal((await f.repo.applyLibraryMove(first.key)).complete, true)
  const second = await f.repo.previewFolderMove('Notes/First', 'Notes/Second')
  const result = await f.repo.applyLibraryMove(second.key); assert.equal(result.complete, true, result.error)
  assert.equal((await f.repo.sourceFileRevision('Notes/Second/note.md', old.key)).text, original)
  const historical = await f.repo.sourceFileRevision('incoming.md', outside.key)
  assert.equal(historical.originalText, incoming); assert.equal(historical.text, incoming.replaceAll('Notes/Source/', 'Notes/Second/'))
  await f.put('Notes/Source/note.md', '# Unrelated reused location\n')
  const recent = (await f.repo.checkpointSourceFile('Notes/Source/note.md'), (await f.repo.sourceFileHistory('Notes/Source/note.md')).entries.find(row => row.excerpt.includes('Unrelated'))!)
  const third = await f.repo.previewFolderMove('Notes/Source', 'Notes/Third')
  assert.equal((await f.repo.applyLibraryMove(third.key)).complete, true)
  assert.equal((await f.repo.sourceFileRevision('Notes/Third/note.md', recent.key)).text, '# Unrelated reused location\n')
  assert.equal((await f.repo.sourceFileRevision('incoming.md', outside.key)).text, incoming.replaceAll('Notes/Source/', 'Notes/Second/'))
})

test('folder moves retain hidden manual source drafts and relocate ordinary text buffers before module shutdown drains them', async t => {
  const f = await fixture(t)
  await f.put('Notes/Folder/a.md', '# A\n'); await f.put('Notes/Folder/config.txt', 'original settings\n')
  let release: (() => void) | undefined, gate: Promise<void> | undefined
  const info: EditorInfo = { name: crypto.randomUUID(), workspaceId: 'folder', root: f.root, fileSync: true, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  const request = (async (method, args = {}) => {
    if (method === 'settings') return info.settings
    if (method === 'notes.list') return f.repo.list(true)
    if (method === 'notes.observe') return f.repo.observe(args.documents as never)
    if (method === 'files.observe') return []
    if (method === 'library.previewFolderMove') return f.repo.previewFolderMove(args.from as string, args.to as string)
    if (method === 'library.applyMove') { await gate; return f.repo.applyLibraryMove(args.key as string) }
    if (method === 'open') { const path = args.path as string; return { path, text: await f.read(path), version: (await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root })))!.version } }
    throw new Error(method)
  }) as Request
  const editor = new EditorService().create(info, request), notes = editor.documents
  t.after(async () => { release?.(); await editor.prepareStop(); await notes.dispose(); editor.dispose() })
  await editor.open('Notes/Folder/config.txt')
  const snapshot = editor.getSnapshot()
  editor.applyEdit({ instanceId: snapshot.instanceId, documentId: snapshot.documentId, revision: snapshot.revision, from: snapshot.text.length, to: snapshot.text.length, text: 'manual draft' })
  await editor.open('Notes/Folder/a.md')
  const sourcePaths = () => editor.getSnapshot().documents.map(row => row.path)
  await assert.rejects(notes.previewFolderMove('Notes/Folder', 'Notes/Moved', sourcePaths()), /Save or resolve/)
  assert.equal(await f.read('Notes/Folder/config.txt'), 'original settings\n')
  editor.closeDocument(editor.getSnapshot().documents.find(tab => tab.path.endsWith('config.txt'))!.id, true)
  await editor.open('Notes/Folder/config.txt'); await editor.open('Notes/Folder/a.md')
  const plan = await notes.previewFolderMove('Notes/Folder', 'Notes/Moved', sourcePaths())
  gate = new Promise(resolve => { release = resolve })
  const moving = notes.applyLibraryMove(plan)
  while (!editor.getSnapshot().busy) await new Promise(resolve => setTimeout(resolve, 5))
  let stopped = false
  const stopping = Promise.all([editor.prepareStop(), notes.dispose()]).then(() => { stopped = true })
  await new Promise(resolve => setTimeout(resolve, 15)); assert.equal(stopped, false)
  release!(); const result = await moving; await stopping
  assert.equal(result.complete, true, result.error)
  assert.equal(editor.recoveryDraft().path, 'Notes/Moved/a.md')
  assert.ok(editor.getSnapshot().documents.some(tab => tab.path === 'Notes/Moved/config.txt'))
  assert.equal(editor.getSnapshot().error, '')
  await assert.rejects(stat(join(f.root, 'Notes/Folder')), { code: 'ENOENT' })
  assert.equal(await f.read('Notes/Moved/config.txt'), 'original settings\n')
})
