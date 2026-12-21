import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attachmentReferences, withAttachmentDrafts } from '../src/shared/attachment-library.js'
import { AttachmentLibraryReader } from '../src/host/attachment-library.js'
import { DocumentRepository } from '../src/host/documents.js'
import type { NoteDocument } from '../src/shared/document.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { LibraryAttachment } from '../src/shared/attachment-library.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { markdownAttachmentReferences, markdownResources, workspaceAsset } from '../src/shared/markdown-resources.js'

const note = (): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Attachments', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [] })
const url = (path: string) => 'rove-asset:' + encodeURIComponent(path) + '#text%2Fplain'

test('Markdown attachment discovery excludes directory links and paths the resource reader cannot resolve', () => {
  const source = '[Docs](docs/)\n[Examples](examples/ "Examples")\n[Parent](../)\n[[docs/]]\n![[examples/]]\n'
    + '[Empty segment](assets//image.png)\n[Encoded separator](assets%2F%2Fimage.png)\n'
    + '[Encoded parent](assets/%252E%252E/image.png)\n'
    + '![Diagram](assets/diagram.svg)\n[Report](assets/report%20one.pdf)\n[License](LICENSE)'
  const references = markdownAttachmentReferences('README.md', source)
  assert.deepEqual(references.map(reference => reference.path), [
    'assets/%2E%2E/image.png', 'assets/diagram.svg', 'assets/report one.pdf', 'LICENSE',
  ], 'literal percent signs and extensionless files remain valid attachments')
  for (const reference of references) assert.ok(workspaceAsset('rove-file:' + encodeURIComponent(reference.path)))
  assert.deepEqual(markdownResources('README.md', source).map(resource => resource.path), references.map(reference => reference.path))
})

test('opening the attachment library in a workspace with Markdown directory links preserves valid and missing files', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-directory-links-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  await mkdir(join(root, 'docs')); await mkdir(join(root, 'examples'))
  await writeFile(join(root, 'README.md'), '[Docs](docs/)\n[Examples](examples/)\n[File](report.txt)\n[Missing](missing.pdf)')
  await writeFile(join(root, 'report.txt'), 'Attachment contents')
  const result = await repo.attachmentLibrary()
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.entries.map(({ name, path, status }) => ({ name, path, status })), [
    { name: 'missing.pdf', path: 'missing.pdf', status: 'missing' },
    { name: 'report.txt', path: 'report.txt', status: 'present' },
  ])
  for (const entry of result.entries) assert.equal(entry.uses[0]?.path, 'README.md')

  // A malformed observation from another owner must not publish a nameless
  // entry or prevent valid files from being inspected.
  const reader = new AttachmentLibraryReader(runtime.ctx.fs, root, path => runtime.ctx.fs.resolve(path, { cwd: root }), path => repo.open(path))
  const partial = await reader.scan([{
    reference: { path: 'docs/', name: '', mediaType: 'application/octet-stream', url: 'rove-file:docs%2F', blockIds: [] },
    use: { path: 'README.md', title: 'Readme', documentId: 'readme', source: 'document', blockIds: [] },
  }], ['report.txt'])
  assert.deepEqual(partial.entries.map(entry => entry.name), ['report.txt'])
  assert.deepEqual(partial.errors, [{ path: 'docs/', message: 'Invalid workspace attachment read.' }])
})

test('attachment discovery retains nested provider and metadata references and distinguishes local drafts', () => {
  const path = 'Notes/assets/' + 'a'.repeat(64) + '/shared.txt', document = note()
  document.properties.source = url(path)
  document.blocks = [{ id: 'parent', type: 'paragraph', children: [{ id: 'nested', type: 'unknown-provider', props: { opaque: { sources: [url(path)] } } }] }, { id: 'file', type: 'file', props: { url: url(path) } }]
  const before = structuredClone(document), refs = attachmentReferences(document)
  assert.equal(refs.length, 1); assert.deepEqual(refs[0]!.blockIds, ['nested', 'file'])
  assert.deepEqual(document, before)
  const result = withAttachmentDrafts({ entries: [], errors: [] }, [{ path: 'Notes/draft.rove.json', document }])
  assert.equal(result.entries[0]?.status, 'unavailable', 'an unobserved draft asset is not asserted to exist or be missing')
  assert.equal(result.entries[0]?.uses[0]?.source, 'draft')
  assert.deepEqual(result.entries[0]?.uses[0]?.blockIds, ['nested', 'file'])
})

test('attachment inventory includes saved, historical and trashed references, missing files and unreferenced stored bytes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-library-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const bytes = new TextEncoder().encode('Exact shared resource'), ref = await runtime.ctx.attachments.saveFile({ data: bytes, name: 'shared.txt' })
  const asset = await repo.importAsset(ref, 'text/plain'), orphan = await repo.importAsset(await runtime.ctx.attachments.saveFile({ data: new TextEncoder().encode('Unused'), name: 'unused.txt' }), 'text/plain')
  const document = note(); document.blocks = [{ id: 'file', type: 'file', props: { url: url(asset.path) } }]
  const active = await repo.create('Active', document), archived = await repo.create('Historical', document), trashed = await repo.create('Trashed', document)
  await repo.save(archived.path, { ...archived.document, blocks: [] }, archived.version)
  await repo.trashDocument(trashed.path, trashed.version)
  const target = async (path: string) => { const base = await runtime.ctx.fs.resolve(root), file = await runtime.ctx.fs.resolve(path, { cwd: root }); if (!runtime.ctx.fs.contains(base, file)) throw new Error('Outside workspace'); return file }
  const reader = new AttachmentLibraryReader(runtime.ctx.fs, root, target, path => repo.open(path))
  let result = await reader.scan()
  assert.deepEqual(result.errors, [])
  const shared = result.entries.find(entry => entry.path === asset.path)!
  assert.equal(shared.status, 'present'); assert.equal(shared.bytes, bytes.length)
  assert.ok(shared.uses.some(use => use.documentId === active.document.id && use.source === 'document'))
  assert.ok(shared.uses.some(use => use.documentId === archived.document.id && use.source === 'history'))
  assert.ok(shared.uses.some(use => use.documentId === trashed.document.id && use.source === 'trash'))
  assert.equal(result.entries.find(entry => entry.path === orphan.path)?.uses.length, 0)
  await rm(join(root, asset.path))
  result = await reader.scan()
  assert.equal(result.entries.find(entry => entry.path === asset.path)?.status, 'missing')
  const beforeRepair = await readFile(join(root, active.path), 'utf8')
  const wrong = await runtime.ctx.attachments.saveFile({ data: new TextEncoder().encode('Different contents'), name: 'shared.txt' })
  await assert.rejects(repo.restoreAsset(asset.path, wrong, 'text/plain'), /must match/)
  await assert.rejects(readFile(join(root, asset.path)), { code: 'ENOENT' })
  const readOnly = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => ({ mode: 'read-only', workspaceRoot: root }))
  await assert.rejects(readOnly.restoreAsset(asset.path, ref, 'text/plain'), /does not allow/)
  await repo.restoreAsset(asset.path, ref, 'text/plain')
  assert.deepEqual(new Uint8Array(await readFile(join(root, asset.path))), bytes)
  assert.equal(await readFile(join(root, active.path), 'utf8'), beforeRepair, 'repair restores the original resource without changing document/history references')
  await writeFile(join(root, asset.path), 'Competing file')
  await assert.rejects(repo.restoreAsset(asset.path, ref, 'text/plain'), /attachment has changed/)
  assert.equal(await readFile(join(root, asset.path), 'utf8'), 'Competing file')
  assert.deepEqual(new Uint8Array(await readFile(join(root, orphan.path))), new TextEncoder().encode('Unused'))
  await mkdir(join(root, 'Notes/bad'), { recursive: true }); await writeFile(join(root, 'Notes/bad/broken.rove.json'), '{broken')
  await symlink(tmpdir(), join(root, 'Notes/outside'))
  result = await reader.scan()
  assert.ok(result.errors.some(error => error.path === 'Notes/bad/broken.rove.json'))
  assert.ok(result.errors.some(error => error.path === 'Notes/outside'))
  assert.ok(result.entries.some(entry => entry.path === asset.path), 'scan failures do not hide previously discoverable missing references')
  await rm(join(root, asset.path)); await symlink(join(root, orphan.path), join(root, asset.path))
  result = await reader.scan()
  assert.equal(result.entries.find(entry => entry.path === asset.path)?.status, 'unavailable', 'even an internal symbolic link does not become a present immutable attachment')
  assert.deepEqual(new Uint8Array(await readFile(join(root, orphan.path))), new TextEncoder().encode('Unused'))
})

test('original-file repair keeps the provider filename and drains through the existing module lifetime', async () => {
  const info: EditorInfo = { name: 'attachments', workspaceId: 'attachments-test', root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
  const path = 'Notes/assets/' + 'a'.repeat(64) + '/original.txt'
  const entry: LibraryAttachment = { path, url: url(path), name: 'original.txt', mediaType: 'text/plain', blockIds: [], uses: [], status: 'missing' }
  let finish!: (ref: FileAttachmentRef) => void, suppliedName = '', restored: unknown, disposed = false, refreshed = 0
  const request = (async (method: string, args: unknown) => { assert.equal(method, 'notes.restoreAsset'); restored = args }) as Request
  const notes = new DocumentSession(info, request, file => { suppliedName = file.name; return new Promise(resolve => { finish = resolve }) })
  notes.onFileChange(url(path), () => { assert.ok(restored); refreshed++ })
  notes.onDispose(() => { disposed = true })
  const repair = notes.restoreAttachment(entry, new File(['source'], 'renamed.txt', { type: 'text/plain' }))
  await Promise.resolve(); assert.equal(suppliedName, 'original.txt'); assert.equal(refreshed, 0)
  const stopping = notes.dispose(); await Promise.resolve(); assert.equal(disposed, false)
  const ref = { attachmentId: 'sha256:' + 'a'.repeat(64), name: 'original.txt', bytes: 6 } as FileAttachmentRef
  finish(ref); await repair; await stopping
  assert.deepEqual(restored, { path, ref, mediaType: 'text/plain' }); assert.equal(disposed, true); assert.equal(refreshed, 1)
  await assert.rejects(notes.restoreAttachment(entry, new File(['source'], 'renamed.txt')), /stopped/)
})
