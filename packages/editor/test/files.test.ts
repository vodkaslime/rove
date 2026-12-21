import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, link, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { NoteRecord } from '../src/shared/document.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

test('local folders, rename, move and trash preserve identity, history and assets, and never overwrite an occupied name', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-files-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  await repo.createFolder('Notes/Writing/Empty')
  assert.ok((await repo.list()).folders.includes('Notes/Writing/Empty'))
  let note = await repo.create('Original', undefined, 'Notes/Writing')
  const ref = await runtime.ctx.attachments.saveFile({ data: Uint8Array.from([1, 2, 3, 4]), name: 'sample.png' })
  const asset = await repo.importAsset(ref, 'image/png')
  note = await repo.save(note.path, { ...note.document, blocks: [{ id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset.path), caption: 'Keep this picture' } }] }, note.version)
  const original = structuredClone(note.document), previousPath = note.path
  const moved = (await repo.relocate(note.path, note.version, 'Notes/Writing/Empty/renamed.rove.json'))!
  assert.deepEqual(moved.document, original)
  await assert.rejects(readFile(join(root, previousPath)), { code: 'ENOENT' })
  assert.equal((await repo.open(moved.path)).version, moved.version, 'returned version is observed after native link cleanup')
  assert.ok((await repo.history(moved.path)).entries.length >= 2)
  assert.deepEqual([...await readFile(join(root, asset.path))], [1, 2, 3, 4])
  await writeFile(join(root, 'Notes/occupied.rove.json'), 'external bytes')
  await assert.rejects(repo.relocate(moved.path, moved.version, 'Notes/occupied.rove.json'), /already exists/)
  assert.equal(await readFile(join(root, 'Notes/occupied.rove.json'), 'utf8'), 'external bytes')
  await repo.trashDocument(moved.path, moved.version)
  assert.equal((await repo.search({ text: 'Original' })).total, 0)
  const entry = (await repo.trash()).entries[0]!
  assert.equal(entry.originalPath, moved.path); assert.equal(entry.documentId, original.id)
  await writeFile(join(root, moved.path), 'someone else uses this name')
  await assert.rejects(repo.restoreTrash(entry.key, entry.version), /already exists/)
  assert.equal(await readFile(join(root, moved.path), 'utf8'), 'someone else uses this name')
  const restored = await repo.restoreTrash(entry.key, entry.version, 'Notes/restored.rove.json')
  assert.deepEqual(restored.document, original)
  assert.equal((await repo.trash()).entries.length, 0)
  assert.ok((await repo.history(restored.path)).entries.length >= 2)
  assert.deepEqual([...await readFile(join(root, asset.path))], [1, 2, 3, 4])
  await writeFile(join(root, restored.path), JSON.stringify({ ...restored.document, title: 'External edit' }))
  await assert.rejects(repo.trashDocument(restored.path, restored.version), /changed outside/)
  await assert.rejects(repo.relocate(restored.path, restored.version, 'Notes/other.rove.json'), /changed outside/)
  assert.equal((await repo.open(restored.path)).document.title, 'External edit')
  const current = await repo.open(restored.path)
  await repo.trashDocument(current.path, current.version)
  const stale = (await repo.trash()).entries[0]!
  const trashPath = join(root, '.rove/documents/trash', stale.key, 'document.rove.json')
  await writeFile(trashPath, JSON.stringify({ ...current.document, title: 'Changed trash entry' }))
  await assert.rejects(repo.restoreTrash(stale.key, stale.version), /trash entry changed/)
  for (const path of ['Notes/../outside', 'Notes/assets/private', 'Notes/bad\\name', 'Notes/con', 'Elsewhere/notes']) await assert.rejects(repo.createFolder(path), /valid location/)
  await symlink(tmpdir(), join(root, 'Notes/escape'))
  await assert.rejects(repo.createFolder('Notes/escape/unwanted'), /valid location|symbolic links/)
  assert.ok(!(await repo.folders()).folders.includes('Notes/escape'))
  const readOnly = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => ({ mode: 'read-only', workspaceRoot: root }))
  await assert.rejects(readOnly.createFolder('Notes/Forbidden'), /policy does not allow/)
  await assert.rejects(readFile(join(root, 'Notes/Forbidden')), { code: 'ENOENT' })
  assert.equal((await readOnly.trash()).entries.length, 1, 'read-only mode still permits inspection')
  const fresh = (await readOnly.trash()).entries[0]!
  await assert.rejects(readOnly.restoreTrash(fresh.key, fresh.version, 'Notes/forbidden.rove.json'), /policy does not allow/)
})

test('an interrupted capture is recoverable after repository restart and a captured outside edit is never lost', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-capture-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const note = await repo.create('Interrupted')
  const key = crypto.randomUUID(), directory = join(root, '.rove/documents/trash', key)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'entry.json'), JSON.stringify({ format: 'rove-document-trash', originalPath: note.path, deletedAt: new Date().toISOString(), operation: 'move', destination: 'Notes/new.rove.json' }))
  await rename(join(root, note.path), join(directory, 'document.rove.json'))
  const restarted = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const entry = (await restarted.trash()).entries[0]!
  assert.equal(entry.interrupted, true)
  const restored = await restarted.restoreTrash(entry.key, entry.version)
  assert.equal(restored.document.id, note.document.id)
  // Inject a real external edit at the first read after native capture. The
  // original name is also occupied again, so rollback must preserve both files.
  let inject = true
  const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
    if (property === 'readBytes') return async (...args: Parameters<FileSystem['readBytes']>) => {
      const path = target.processPath(args[0])
      if (inject && path.includes('/trash/') && path.endsWith('/document.rove.json')) {
        inject = false
        await writeFile(path, JSON.stringify({ ...note.document, title: 'Captured external edit' }))
        await writeFile(join(root, restored.path), JSON.stringify({ ...note.document, id: crypto.randomUUID(), title: 'New occupant' }))
      }
      return target.readBytes(...args)
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const raced = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  await assert.rejects(raced.relocate(restored.path, restored.version, 'Notes/final.rove.json'), /Open Trash/)
  assert.equal((await repo.open(restored.path)).document.title, 'New occupant')
  const recoverable = (await raced.trash()).entries[0]!
  assert.equal(recoverable.title, 'Captured external edit')
  const rescued = await raced.restoreTrash(recoverable.key, recoverable.version, 'Notes/rescued.rove.json')
  assert.equal(rescued.document.title, 'Captured external edit')
  assert.ok((await raced.history(rescued.path)).entries.some(entry => entry.title === 'Interrupted'))
  assert.equal((await readdir(join(root, '.rove/documents/trash'))).length, 0)
  // Crash after no-replace publication but before capture cleanup: reopening
  // finishes the existing destination instead of introducing a duplicate ID.
  const secondKey = crypto.randomUUID(), secondDirectory = join(root, '.rove/documents/trash', secondKey)
  await mkdir(secondDirectory, { recursive: true })
  await writeFile(join(secondDirectory, 'entry.json'), JSON.stringify({ format: 'rove-document-trash', originalPath: rescued.path, deletedAt: new Date().toISOString(), operation: 'move', destination: 'Notes/completed.rove.json' }))
  await rename(join(root, rescued.path), join(secondDirectory, 'document.rove.json'))
  await link(join(secondDirectory, 'document.rove.json'), join(root, 'Notes/completed.rove.json'))
  const completed = (await raced.trash()).entries[0]!
  assert.equal(completed.completedPath, 'Notes/completed.rove.json')
  const finished = await raced.restoreTrash(completed.key, completed.version)
  assert.equal(finished.path, 'Notes/completed.rove.json')
  assert.equal((await raced.trash()).entries.length, 0)
  assert.equal((await raced.list()).errors.length, 0)
})

test('typing during file operations stays attached to the moved document or recoverable after trash', async t => {
  const info: EditorInfo = { name: 'file-race', workspaceId: 'test', root: '/workspace', maxBytes: 1e6, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
  let disk: NoteRecord = { path: 'Notes/original.rove.json', version: 'first', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'First', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tags: [], properties: {}, blocks: [] } }
  let release: (() => void) | undefined, saves = 0
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.list') return { notes: [], errors: [] }
    if (method === 'notes.create') return structuredClone(disk)
    if (method === 'notes.relocate' || method === 'notes.trashDocument') {
      await new Promise<void>(resolve => { release = resolve })
      if (method === 'notes.trashDocument') return null
      disk = { ...disk, path: args!.destination as string, version: 'moved' }; return structuredClone(disk)
    }
    if (method === 'notes.save') { saves++; assert.equal(args!.path, disk.path); disk = { ...disk, version: 'saved', document: args!.document as NoteRecord['document'] }; return structuredClone(disk) }
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request)
  t.after(async () => { release?.(); await notes.dispose() })
  await notes.create('First')
  const moving = notes.relocate('Notes/moved.rove.json')
  await new Promise(resolve => setTimeout(resolve, 0))
  notes.update({ title: 'Typing while moving' }); await notes.flush(); assert.equal(saves, 0)
  release!(); await moving
  assert.equal(notes.getSnapshot().current?.path, 'Notes/moved.rove.json')
  assert.equal(notes.getSnapshot().current?.document.title, 'Typing while moving')
  await notes.flush(); assert.equal(saves, 1)
  const trashing = notes.relocate()
  await new Promise(resolve => setTimeout(resolve, 0))
  notes.update({ title: 'Typing while trashing' }); release!(); await trashing
  assert.equal(notes.getSnapshot().dirty, true); assert.equal(notes.getSnapshot().conflict, true)
  assert.equal(notes.getSnapshot().current?.document.title, 'Typing while trashing')
  await notes.flush(); assert.equal(saves, 1, 'a draft cannot recreate a trashed path implicitly')
})

test('a library scan that overlaps Trash cannot publish its stale pre-move entries', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-files-index-race-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  let release: (() => void) | undefined, reached: (() => void) | undefined, pause = false
  t.after(async () => { release?.(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
    if (property === 'listDir') return async (...args: Parameters<FileSystem['listDir']>) => {
      if (pause && target.processPath(args[0]).endsWith('/Notes/ZZZ')) {
        pause = false; reached!(); await new Promise<void>(resolve => { release = resolve })
      }
      return target.listDir(...args)
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const note = await repo.create('AAA Cached')
  await repo.createFolder('Notes/ZZZ')
  assert.equal((await repo.list()).notes.length, 1)
  pause = true
  const waiting = new Promise<void>(resolve => { reached = resolve })
  const scanning = repo.search({ text: 'Cached' })
  await waiting
  await repo.trashDocument(note.path, note.version)
  release!()
  assert.equal((await scanning).total, 0, 'a completed file operation invalidates in-flight search data')
  assert.equal((await repo.list()).notes.length, 0)
})
