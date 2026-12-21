import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, open, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { documentLink } from '../src/shared/document-links.js'
import { libraryFileId, markdownSummary } from '../src/shared/markdown-library.js'
import { rewriteLibraryMarkdown } from '../src/shared/markdown-relocation.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-library-moves-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, bytes: string | Uint8Array) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), bytes) }
  return { root, runtime, repository, repo: repository(), put, read: (path: string) => readFile(join(root, path), 'utf8') }
}
function intercept(fs: FileSystem, overrides: Partial<FileSystem>): FileSystem {
  return new Proxy(fs, { get(target, property) { const value = Reflect.get(overrides, property) ?? Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } })
}

test('a simultaneous reference map resolves original Wiki titles, self links and moved peers without rewriting code or metadata', () => {
  const source = '\ufeff---\r\nurl: docs/b.md\r\n---\r\n# A\n\n[[B|Peer]] [self](a.md#part) ![Image](image.png) `docs/b.md`\n'
  const summaries = [markdownSummary('docs/a.md', '# A'), markdownSummary('docs/b.md', '# B')]
  const locations = new Map([['docs/a.md', 'Notes/Archive/a.md'], ['docs/b.md', 'Notes/Archive/b.md']])
  const result = rewriteLibraryMarkdown('docs/a.md', source, locations, summaries)
  assert.equal(result.text, source.replace('[[B|Peer]]', '[[b.md|Peer]]').replace('(image.png)', '(../../docs/image.png)'))
  assert.deepEqual(result.unresolved, [])
  assert.equal(rewriteLibraryMarkdown('index.md', '[B](docs/b.md)', locations, summaries).text, '[B](Notes/Archive/b.md)')
})

test('mixed moves preserve real native identity, exact source, attachments, incoming and peer links, frozen history and restart', async t => {
  const f = await fixture(t), native = await f.repo.create('Native')
  const href = documentLink({ documentId: libraryFileId('docs/a.md') })
  native.document.blocks = [{ id: 'link', type: 'paragraph', content: [{ type: 'link', href, content: [{ type: 'text', text: 'A', styles: {} }] }] }]
  const saved = await f.repo.save(native.path, native.document, native.version)
  const source = '\ufeff# A\r\n\n[B](b.md) ![Image](image.png)\n', peer = '# B\n[Native](../' + native.path + ') [A](a.md)\n'
  await f.put('docs/a.md', '# Earlier\n'); await f.repo.checkpointSourceFile('docs/a.md'); await f.put('docs/a.md', source)
  await f.put('docs/b.md', peer); await f.put('docs/image.png', Uint8Array.from([2, 5, 8]))
  await f.put('index.md', '[A](docs/a.md) [Native](' + native.path + ')\n')
  const plan = await f.repo.previewLibraryMove([native.path, 'docs/a.md', 'docs/b.md'], 'Notes/Archive')
  assert.equal(plan.locations.length, 3); assert.equal(plan.files.length, 4)
  const result = await f.repo.applyLibraryMove(plan.key)
  assert.equal(result.complete, true, result.error); assert.equal(result.moved.length, 3)
  const nativeDestination = 'Notes/Archive/' + native.path.split('/').at(-1)
  assert.equal((await f.repo.open(nativeDestination)).document.id, native.document.id)
  assert.match(JSON.stringify((await f.repo.open(nativeDestination)).document), new RegExp(libraryFileId('Notes/Archive/a.md')))
  assert.equal(await f.read('Notes/Archive/a.md'), source.replace('(image.png)', '(../../docs/image.png)'))
  assert.equal(await f.read('Notes/Archive/b.md'), peer.replace('../' + native.path, native.path.split('/').at(-1)!))
  assert.equal(await f.read('index.md'), '[A](Notes/Archive/a.md) [Native](' + nativeDestination + ')\n')
  assert.deepEqual(await readFile(join(f.root, 'docs/image.png')), Buffer.from([2, 5, 8]))
  for (const path of [native.path, 'docs/a.md', 'docs/b.md']) await assert.rejects(f.read(path), { code: 'ENOENT' })
  const restarted = f.repository(), history = await restarted.sourceFileHistory('Notes/Archive/a.md')
  assert.ok(history.entries.some(entry => entry.path === 'docs/a.md'))
  assert.ok((await restarted.history(nativeDestination)).entries.length)
  const recovery = (await restarted.libraryMoveRecoveries()).entries[0]!
  assert.equal(recovery.state, 'complete')
  const index = plan.files.findIndex(row => row.path === 'docs/a.md')
  assert.equal((await restarted.libraryMoveOriginal(plan.key, index)).text, source)
  const nativeIndex = plan.files.findIndex(row => row.path === native.path)
  assert.deepEqual(JSON.parse((await restarted.libraryMoveOriginal(plan.key, nativeIndex)).text), saved.document)
})

test('stale reviewed content, collisions, duplicate basenames and invalid destinations are refused before relocation', async t => {
  const f = await fixture(t)
  await f.put('a.md', '# A\n'); await f.put('b.md', '# B\n'); await f.put('index.md', '[A](a.md)\n')
  const plan = await f.repo.previewLibraryMove(['a.md', 'b.md'], 'Notes/Archive')
  await f.put('index.md', 'Outside change\n')
  await assert.rejects(f.repo.applyLibraryMove(plan.key), /Refresh the move preview/)
  assert.equal(await f.read('a.md'), '# A\n'); await assert.rejects(f.read('Notes/Archive/a.md'), { code: 'ENOENT' })
  await f.put('Notes/Archive/a.md', '# Occupied\n')
  await assert.rejects(f.repo.previewLibraryMove(['a.md'], 'Notes/Archive'), /already exists/)
  await f.put('other/a.md', '# Other\n')
  await assert.rejects(f.repo.previewLibraryMove(['a.md', 'other/a.md'], 'Notes/New'), /same file name/)
  for (const folder of ['../outside', '.rove/private', 'Notes/assets', 'Notes/../outside']) await assert.rejects(f.repo.previewLibraryMove(['a.md'], folder))
  await symlink(join(f.root, 'Notes'), join(f.root, 'alias'), 'dir')
  await assert.rejects(f.repo.previewLibraryMove(['b.md'], 'alias/nested'), /symbolic links/)
  const readOnly = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(readOnly.previewLibraryMove(['b.md'], 'Notes/ReadOnly'), /policy/)
})

test('interrupted mixed publication retains all sources and resumes with the original review after a repository restart', async t => {
  const f = await fixture(t)
  await f.put('a.md', '# A\n'); await f.put('b.md', '# B\n[A](a.md)\n'); await f.put('index.md', '[A](a.md)\n')
  let fail = true
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (fail && f.runtime.ctx.fs.processPath(args[0]) === join(f.root, 'index.md')) { fail = false; throw new Error('Interrupted backlink write') }
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  const plan = await repo.previewLibraryMove(['a.md', 'b.md'], 'Notes/Archive'), result = await repo.applyLibraryMove(plan.key)
  assert.equal(result.complete, false); assert.equal(result.moved.length, 0); assert.match(result.error!, /Interrupted backlink/)
  assert.equal(await f.read('a.md'), '# A\n'); assert.equal(await f.read('Notes/Archive/a.md'), '# A\n')
  const restarted = f.repository(), recovery = (await restarted.libraryMoveRecoveries()).entries[0]!
  assert.equal(recovery.state, 'pending')
  await rm(join(f.root, 'Notes/Archive/b.md')); await f.put('Notes/Archive/b.md', '# Occupied\n')
  assert.equal((await restarted.resumeLibraryMove(plan.key)).complete, false)
  assert.equal(await f.read('Notes/Archive/b.md'), '# Occupied\n')
  await rm(join(f.root, 'Notes/Archive/b.md'))
  // Restoring the reviewed source text can change its inode/mtime. Explicit
  // recovery must accept those exact reviewed bytes without accepting other edits.
  await f.put('a.md', '# Outside edit\n')
  assert.equal((await restarted.resumeLibraryMove(plan.key)).complete, false)
  await f.put('a.md', '# A\n')
  const resumed = await restarted.resumeLibraryMove(plan.key)
  assert.equal(resumed.complete, true, resumed.error)
  assert.equal(await f.read('index.md'), '[A](Notes/Archive/a.md)\n')
  for (const path of ['a.md', 'b.md']) await assert.rejects(f.read(path), { code: 'ENOENT' })
})

test('late writes to a captured inode remain separately downloadable and retain attachment ownership without changing the reviewed original or destination', async t => {
  const f = await fixture(t), original = '# A\n![Old](old.png)\n'
  await f.put('a.md', original)
  await f.put('old.png', Uint8Array.from([1])); await f.put('later.png', Uint8Array.from([2]))
  const writer = await open(join(f.root, 'a.md'), 'r+')
  t.after(() => writer.close())
  const plan = await f.repo.previewLibraryMove(['a.md'], 'Notes/Archive')
  assert.equal((await f.repo.applyLibraryMove(plan.key)).complete, true)
  const late = '# Later outside write\n![Later](later.png)\n'
  await writer.write(late, 0, 'utf8'); await writer.truncate(Buffer.byteLength(late))
  assert.equal((await f.repo.libraryMoveOriginal(plan.key, 0)).text, original)
  assert.equal(await f.read('Notes/Archive/a.md'), original.replace('(old.png)', '(../../old.png)'))
  assert.equal(Buffer.from((await f.repo.libraryMoveCaptured(plan.key, 0, 0, 100)).data, 'base64').toString(), late)
  const library = await f.repo.attachmentLibrary()
  for (const path of ['old.png', 'later.png']) assert.ok(library.entries.find(entry => entry.path === path)?.uses.some(use => use.source === 'history' && use.path.includes('library-moves/')))
  await writer.write(Buffer.from([0xff, 0, 0xfe]), 0, 3, 0); await writer.truncate(3)
  assert.ok((await f.repo.attachmentLibrary()).entries.find(entry => entry.path === 'old.png')?.uses.some(use => use.path.includes('library-moves/')))
})

test('a killed Host resumes a mixed move after one source capture, retaining all reviewed originals and published files', async t => {
  const f = await fixture(t)
  const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/library-move-crash.ts', import.meta.url)), f.root], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited })
  let checkpoint: { key: string; nativePath: string } | undefined
  for (let attempt = 0; attempt < 300; attempt++) {
    try { checkpoint = JSON.parse(await f.read('.captured.json')); break } catch { /* Wait for actual capture. */ }
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(diagnostics)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.ok(checkpoint, diagnostics || 'The Host did not reach original capture.')
  child.kill('SIGKILL'); await exited
  const restarted = f.repository(), entry = (await restarted.libraryMoveRecoveries()).entries[0]!
  assert.equal(entry.state, 'pending')
  assert.equal((await restarted.libraryMoveOriginal(checkpoint.key, entry.files.findIndex(row => row.path === 'source.md'))).text, '# Source\n')
  const result = await restarted.resumeLibraryMove(checkpoint.key)
  assert.equal(result.complete, true, result.error)
  assert.equal(result.moved.length, 2)
  assert.equal(await f.read('Notes/Archive/source.md'), '# Source\n')
  assert.equal(await f.read('backlink.md'), '[Source](Notes/Archive/source.md)\n')
  await assert.rejects(f.read('source.md'), { code: 'ENOENT' }); await assert.rejects(f.read(checkpoint.nativePath), { code: 'ENOENT' })
})

test('mixed moves retain hidden manual drafts and update admitted source/native buffers before module shutdown', async t => {
  const f = await fixture(t), native = await f.repo.create('Native')
  await f.put('a.md', '# A\n'); await f.put('b.md', '# B\n')
  let release: (() => void) | undefined, gate: Promise<void> | undefined
  const request = (async (method, args = {}) => {
    if (method === 'notes.open') return f.repo.open(args.path as string)
    if (method === 'notes.list') return f.repo.list(true)
    if (method === 'notes.observe') return f.repo.observe(args.documents as never)
    if (method === 'files.observe') return []
    if (method === 'library.previewMove') return f.repo.previewLibraryMove(args.paths as string[], args.folder as string)
    if (method === 'library.applyMove') { await gate; return f.repo.applyLibraryMove(args.key as string) }
    if (method === 'open') { const path = args.path as string; return { path, text: await f.read(path), version: (await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root })))!.version } }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { name: crypto.randomUUID(), workspaceId: 'move', root: f.root, fileSync: true, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  const editor = new EditorService().create(info, request), notes = editor.documents
  t.after(async () => { release?.(); await editor.prepareStop(); await notes.dispose(); editor.dispose() })
  await notes.open(native.path); await editor.open('a.md')
  const snapshot = editor.getSnapshot()
  editor.applyEdit({ instanceId: snapshot.instanceId, documentId: snapshot.documentId, revision: snapshot.revision, from: snapshot.text.length, to: snapshot.text.length, text: 'manual draft' })
  await editor.open('b.md')
  await assert.rejects(notes.previewLibraryMove([native.path, 'a.md'], 'Notes/Archive'), /Save or resolve/)
  assert.equal(await f.read('a.md'), '# A\n')
  editor.closeDocument(editor.getSnapshot().documents.find(tab => tab.path === 'a.md')!.id, true)
  await editor.open('a.md')
  await editor.open('b.md')
  const plan = await notes.previewLibraryMove([native.path, 'a.md', 'b.md'], 'Notes/Archive')
  gate = new Promise(resolve => { release = resolve })
  const work = notes.applyLibraryMove(plan)
  while (!editor.getSnapshot().busy) await new Promise(resolve => setTimeout(resolve, 5))
  let stopped = false
  const stopping = Promise.all([editor.prepareStop(), notes.dispose()]).then(() => { stopped = true })
  await new Promise(resolve => setTimeout(resolve, 15)); assert.equal(stopped, false)
  release!(); const result = await work; await stopping
  assert.equal(result.complete, true, result.error)
  assert.equal(editor.recoveryDraft().path, 'Notes/Archive/b.md')
  assert.ok(editor.getSnapshot().documents.every(tab => !tab.path || tab.path.startsWith('Notes/Archive/')))
  assert.equal(editor.getSnapshot().error, '')
  assert.equal(notes.getSnapshot().current?.path, 'Notes/Archive/' + native.path.split('/').at(-1))
  assert.equal(notes.getSnapshot().conflict, false)
  await assert.rejects(f.read(native.path), { code: 'ENOENT' }); await assert.rejects(f.read('a.md'), { code: 'ENOENT' })
})
