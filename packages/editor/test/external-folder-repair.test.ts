import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../../runtime/test/editor-host-fixture.js'
import { DocumentRepository } from '../src/host/documents.js'
import { documentLink } from '../src/shared/document-links.js'
import { libraryFileId } from '../src/shared/markdown-library.js'
import { resourceUrl } from '../src/shared/markdown-resources.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-external-folder-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, bytes: string | Uint8Array) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), bytes) }
  return { root, runtime, repository, repo: repository(), put, read: (path: string) => readFile(join(root, path), 'utf8') }
}

test('a moved mixed tree repairs both ends together, preserves exact source/binaries and retains native and historical media', async t => {
  const f = await fixture(t), native = await f.repo.create('Native'), incoming = await f.repo.create('Incoming')
  const oldUrl = resourceUrl('docs/image.svg'), nextUrl = resourceUrl('Notes/Moved/image.svg')
  native.document.blocks = [{ id: 'image', type: 'image', props: { url: oldUrl } }, { id: 'p', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId('docs/nested/b.md') }), content: [{ type: 'text', text: 'B', styles: {} }] }] }]
  const saved = await f.repo.save(native.path, native.document, native.version)
  incoming.document.blocks = [{ id: 'p', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId('docs/a.md') }), content: [{ type: 'text', text: 'A', styles: {} }] }] }]
  await f.repo.save(incoming.path, incoming.document, incoming.version)
  const source = '\ufeff---\r\npath: docs/a.md\r\n---\r\n# A\n\n[[B|Peer]] ![Image](image.svg) [Outside](../outside.md)\n`[Code](../outside.md)`\n'
  const binary = Buffer.from([0, 255, 7, 0]), picture = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"/>'
  await f.put('docs/a.md', source); await f.put('docs/nested/b.md', '# B\n[A](../a.md)\n'); await f.put('docs/.hidden.md', '[Outside](../outside.md)\n')
  await f.put('docs/image.svg', picture); await f.put('docs/data.bin', binary); await f.put('outside.md', '[A](docs/a.md) [B](docs/nested/b.md) ![Image](docs/image.svg)\n')
  await mkdir(join(f.root, 'docs/empty')); await rename(join(f.root, native.path), join(f.root, 'docs/native.rove.json'))
  await rename(join(f.root, 'docs'), join(f.root, 'Notes/Moved'))
  const plan = await f.repo.previewExternalFolder('docs', 'Notes/Moved')
  assert.ok(plan.external?.folder?.entries.some(row => row.from === 'docs/data.bin' && row.to === 'Notes/Moved/data.bin'))
  assert.ok(plan.files.every(row => row.path === row.destination)); assert.deepEqual(plan.locations, [])
  assert.ok(plan.files.find(row => row.path === 'Notes/Moved/native.rove.json')?.assets?.some(row => row.before === oldUrl && row.after === nextUrl))
  const result = await f.repo.applyLibraryMove(plan.key)
  assert.equal(result.complete, true, result.error); assert.deepEqual(result.moved, [])
  assert.equal(await f.read('Notes/Moved/a.md'), source.replace('[[B|Peer]]', '[[nested/b.md|Peer]]').replace('(../outside.md)', '(../../outside.md)'))
  assert.equal(await f.read('Notes/Moved/nested/b.md'), '# B\n[A](../a.md)\n')
  assert.equal(await f.read('Notes/Moved/.hidden.md'), '[Outside](../../outside.md)\n')
  assert.equal(await f.read('outside.md'), '[A](Notes/Moved/a.md) [B](Notes/Moved/nested/b.md) ![Image](Notes/Moved/image.svg)\n')
  assert.deepEqual(await readFile(join(f.root, 'Notes/Moved/data.bin')), binary); assert.equal(await f.read('Notes/Moved/image.svg'), picture)
  const repaired = await f.repo.open('Notes/Moved/native.rove.json')
  assert.equal(repaired.document.id, native.document.id); assert.equal(repaired.document.blocks[0]?.props?.url, nextUrl)
  assert.ok(JSON.stringify((await f.repo.open(incoming.path)).document).includes(documentLink({ documentId: libraryFileId('Notes/Moved/a.md') })))
  const restarted = f.repository(), recovery = (await restarted.libraryMoveRecoveries()).entries[0]!
  assert.equal(recovery.state, 'complete'); assert.deepEqual(recovery.external, plan.external)
  assert.equal((await restarted.libraryMoveOriginal(plan.key, plan.files.findIndex(row => row.path === 'Notes/Moved/a.md'))).text, source)
  assert.deepEqual(JSON.parse((await restarted.libraryMoveOriginal(plan.key, plan.files.findIndex(row => row.path === 'Notes/Moved/native.rove.json'))).text), saved.document)
  const inventory = await restarted.attachmentLibrary(), image = inventory.entries.find(row => row.path === 'Notes/Moved/image.svg')
  assert.equal(image?.status, 'present'); assert.ok(image?.uses.some(use => use.source === 'history'))
  assert.ok(inventory.relocated?.some(row => row.from === 'docs/image.svg' && row.to === 'Notes/Moved/image.svg'))
  const history = await restarted.history('Notes/Moved/native.rove.json')
  const revision = await restarted.historyRevision('Notes/Moved/native.rove.json', history.entries.find(entry => entry.title === 'Native' && entry.excerpt.includes('B'))!.key)
  assert.equal(revision.document.blocks[0]?.props?.url, nextUrl)
  await assert.rejects(f.read('docs/a.md'), { code: 'ENOENT' })
})

test('fresh previews refuse changed folder membership, resource bytes, catalog and reused paths without applying links', async t => {
  const f = await fixture(t)
  await f.put('new/a.md', '[Outside](../outside.md)\n'); await f.put('new/image.svg', '<svg/>'); await f.put('index.md', '[A](old/a.md)\n')
  const plan = await f.repo.previewExternalFolder('old', 'new')
  await f.put('new/added.bin', 'new file')
  await assert.rejects(f.repo.applyLibraryMove(plan.key), /folder changed/)
  await rm(join(f.root, 'new/added.bin'))
  const next = await f.repo.previewExternalFolder('old', 'new')
  await f.put('new/image.svg', '<svg>outside</svg>')
  await assert.rejects(f.repo.applyLibraryMove(next.key), /folder changed/)
  const catalog = await f.repo.previewExternalFolder('old', 'new')
  await f.put('later.md', '[A](old/a.md)\n')
  await assert.rejects(f.repo.applyLibraryMove(catalog.key), /Refresh/)
  const occupied = await f.repo.previewExternalFolder('old', 'new')
  await f.put('old/keep.md', 'Unrelated file')
  await assert.rejects(f.repo.applyLibraryMove(occupied.key), /occupied/)
  assert.equal(await f.read('old/keep.md'), 'Unrelated file'); assert.equal(await f.read('index.md'), '[A](old/a.md)\n')
  assert.equal(await f.read('new/a.md'), '[Outside](../outside.md)\n')
})

test('overlapping folders, symlinks, internal paths and read-only policy refuse before snapshots or writes', async t => {
  const f = await fixture(t)
  await f.put('new/a.md', '# A\n'); await f.put('index.md', '[A](old/a.md)\n')
  for (const from of ['new', 'new/old', '../outside', '.rove/old']) await assert.rejects(f.repo.previewExternalFolder(from, 'new'))
  await symlink(join(f.root, 'index.md'), join(f.root, 'new/link.md'))
  await assert.rejects(f.repo.previewExternalFolder('old', 'new'), /symbolic links/)
  await rm(join(f.root, 'new/link.md'))
  const readOnly = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(readOnly.previewExternalFolder('old', 'new'), /policy/)
  assert.equal(await f.read('index.md'), '[A](old/a.md)\n')
  assert.deepEqual((await f.repo.libraryMoveRecoveries()).entries, [])
})

test('interrupted repairs retain originals, refuse changed resources and resume exact reviewed content after restart', async t => {
  const f = await fixture(t), original = '[A](old/a.md)\n'
  await f.put('new/a.md', '[Outside](../outside.md)\n'); await f.put('new/picture.svg', '<svg/>'); await f.put('z-index.md', original)
  let fail = true
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, key) {
    if (key === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
      if (fail && target.processPath(args[0]) === join(f.root, 'z-index.md')) { fail = false; throw new Error('Interrupted folder link repair') }
      return target.writeText(...args)
    }
    const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = f.repository(fs), plan = await repo.previewExternalFolder('old', 'new'), result = await repo.applyLibraryMove(plan.key)
  assert.equal(result.complete, false); assert.match(result.error!, /Interrupted folder link repair/)
  const restarted = f.repository()
  await f.put('new/picture.svg', '<svg>outside</svg>')
  assert.match((await restarted.resumeLibraryMove(plan.key)).error!, /folder changed/)
  assert.equal(await f.read('z-index.md'), original)
  await f.put('new/picture.svg', '<svg/>')
  const resumed = await restarted.resumeLibraryMove(plan.key)
  assert.equal(resumed.complete, true, resumed.error); assert.deepEqual(resumed.moved, [])
  assert.equal(await f.read('z-index.md'), '[A](new/a.md)\n')
  assert.equal((await restarted.libraryMoveOriginal(plan.key, plan.files.findIndex(row => row.path === 'z-index.md'))).text, original)
})

test('the actual Host and peer Client owners retain drafts and clear every followed folder hint after repair', async t => {
  const f = await fixture(t), host = await editorHostFixture(f.runtime.ctx, 'external-folder')
  await f.put('Notes/Old/a.md', '# A\n'); await f.put('Notes/Old/b.md', '# B\n'); await f.put('index.md', '[A](Notes/Old/a.md) [B](Notes/Old/b.md)\n')
  const info = await host<EditorInfo>('info'); info.settings.value.autoSave = false
  const service = new EditorService(); t.after(() => service.dispose())
  const editor = service.create(info, host as Request), peer = service.create({ ...info, identity: 'peer' }, host as Request)
  await editor.open('Notes/Old/a.md'); await editor.open('Notes/Old/b.md'); await peer.open('index.md')
  await rename(join(f.root, 'Notes/Old'), join(f.root, 'Notes/Moved')); await editor.observe()
  assert.equal(editor.getSnapshot().previousPath, 'Notes/Old/b.md')
  peer.applyEdit({ ...peer.getSnapshot(), from: 0, to: 0, text: 'Private draft\n' })
  const plan = await editor.documents.previewExternalFolder('Notes/Old', 'Notes/Moved')
  await assert.rejects(editor.documents.applyLibraryMove(plan), /Save or resolve/)
  assert.ok(peer.getSnapshot().text.startsWith('Private draft'))
  peer.undo()
  assert.equal((await editor.documents.applyLibraryMove(plan)).complete, true)
  assert.equal(editor.getSnapshot().previousPath, undefined)
  await editor.open('Notes/Moved/a.md'); assert.equal(editor.getSnapshot().previousPath, undefined)
  assert.equal(peer.getSnapshot().text, '[A](Notes/Moved/a.md) [B](Notes/Moved/b.md)\n')
})

test('an actually killed repair Host leaves a resumable original journal and exact untouched media', async t => {
  const f = await fixture(t), child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/external-folder-repair-crash.ts', import.meta.url)), f.root], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''; child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited })
  let key: string | undefined
  for (let attempt = 0; attempt < 300; attempt++) {
    try { key = JSON.parse(await f.read('.repair-ready.json')).key; break } catch { /* Wait for the actual in-place write boundary. */ }
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(diagnostics)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.ok(key, diagnostics); child.kill('SIGKILL'); await exited
  const restarted = f.repository(), row = (await restarted.libraryMoveRecoveries()).entries[0]!
  assert.equal(row.state, 'pending'); assert.equal(row.key, key)
  const result = await restarted.resumeLibraryMove(key)
  assert.equal(result.complete, true, result.error)
  assert.equal(await f.read('z-index.md'), '[A](Notes/Moved/a.md)\n')
  assert.equal(await f.read('Notes/Moved/image.svg'), '<svg/>')
  assert.equal((await restarted.libraryMoveOriginal(key, row.files.findIndex(row => row.path === 'z-index.md'))).text, '[A](docs/a.md)\n')
})
