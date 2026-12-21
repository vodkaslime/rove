import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository, DocumentService } from '../src/host/documents.js'
import { libraryFolders, notePath } from '../src/shared/files.js'
import { documentAsset, managedAssetPath } from '../src/shared/media.js'
import { documentLink } from '../src/shared/document-links.js'
import { validateDocumentViews } from '../src/shared/document-views.js'
import { validateSourceDraft } from '../src/shared/document-source.js'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { NoteRecord } from '../src/shared/document.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-library-folders-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const policy = () => runtime.ctx.sandboxPolicy.resolve()
  const service = new DocumentService(runtime.ctx.fs, runtime.ctx.attachments, policy)
  return { root, runtime, service, repo: service.forWorkspace(root, 'builtin') }
}

test('portable library folders accept nested roots and retain legacy asset URLs without accepting escapes', () => {
  assert.deepEqual(libraryFolders(), ['Notes'])
  assert.deepEqual(libraryFolders(['Writing/个人', 'Notes']), ['Writing/个人', 'Notes'])
  assert.equal(notePath('Writing/个人/file.rove.json'), 'Writing/个人/file.rove.json')
  assert.equal(notePath('Notes/Research/assets/legacy.rove.json'), 'Notes/Research/assets/legacy.rove.json', 'ordinary nested legacy folders stay readable')
  for (const value of [[], ['Notes', 'notes'], Array.from({ length: 17 }, (_, i) => 'Folder' + i), ['.'], ['..'], ['/tmp'], ['C:/docs'], ['Docs/../Notes'], ['.rove/documents'], ['Docs/assets'], ['Docs/con'], ['Docs/foo.'], ['Docs//nested'], ['Docs\\nested'], [' Docs'], [null]])
    assert.throws(() => libraryFolders(value), /valid location|1–16/)
  for (const folder of ['Notes', 'Writing/个人']) {
    const path = folder + '/assets/' + 'a'.repeat(64) + '/photo.png'
    assert.equal(documentAsset('rove-asset:' + encodeURIComponent(path))?.path, path)
    assert.deepEqual(managedAssetPath(path), { folder, digest: 'a'.repeat(64), name: 'photo.png' })
  }
  for (const path of ['../assets/' + 'a'.repeat(64) + '/file', '.rove/assets/' + 'a'.repeat(64) + '/file', 'Docs/assets/hash/file', 'Docs/assets/' + 'a'.repeat(64) + '/../file'])
    assert.throws(() => managedAssetPath(path), /Invalid attachment path/)
})

test('multiple roots share discovery, links and original assets; changing defaults never moves old bytes', async t => {
  const { root, runtime, repo } = await fixture(t)
  const old = await repo.create('Old document'), oldBytes = await readFile(join(root, old.path))
  const bytes = Uint8Array.from([1, 2, 3, 4, 0, 255])
  const ref = await runtime.ctx.attachments.saveFile({ data: bytes, name: 'photo.png' })
  const oldAsset = await repo.importAsset(ref, 'image/png')
  repo.setLibraryFolders(['Writing/个人', 'Notes'])
  await repo.createFolder('Writing/个人/Subfolder')
  let fresh = await repo.create('New document')
  assert.ok(fresh.path.startsWith('Writing/个人/'))
  const asset = await repo.importAsset(ref, 'image/png'), url = 'rove-asset:' + encodeURIComponent(asset.path)
  assert.ok(asset.path.startsWith('Writing/个人/assets/'))
  fresh = await repo.save(fresh.path, { ...fresh.document, blocks: [
    { id: 'photo', type: 'image', props: { url } },
    { id: 'link', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: old.document.id }), content: [{ type: 'text', text: 'Old document', styles: {} }] }] },
  ] }, fresh.version)
  repo.setLibraryFolders(['Writing/个人/Subfolder', 'Writing/个人', 'Notes'])
  const found = await repo.list(true)
  assert.deepEqual(new Set(found.notes.map(note => note.id)), new Set([old.document.id, fresh.document.id]))
  assert.equal(found.notes.length, 2, 'overlapping roots do not duplicate document identities')
  assert.deepEqual(found.errors, [])
  assert.ok(found.folders.includes('Writing/个人/Subfolder'))
  assert.equal((await repo.resolveLink(old.document.id)).path, old.path)
  assert.equal((await repo.backlinks(old.document.id)).references[0]?.source.path, fresh.path)
  assert.equal((await repo.attachmentLibrary()).entries.find(item => item.path === asset.path)?.uses[0]?.path, fresh.path)
  assert.deepEqual(await readFile(join(root, old.path)), oldBytes)
  assert.deepEqual(new Uint8Array(await readFile(join(root, oldAsset.path))), bytes)

  repo.setLibraryFolders(['Notes'])
  assert.deepEqual((await repo.list()).notes.map(note => note.id), [old.document.id])
  assert.equal((await repo.open(fresh.path)).document.id, fresh.document.id)
  assert.deepEqual(Buffer.from((await repo.asset(asset.path, 0, 100)).data, 'base64'), Buffer.from(bytes))
  await rm(join(root, asset.path))
  assert.equal((await repo.restoreAsset(asset.path, ref, 'image/png')).path, asset.path, 'repair keeps the original custom root after switching defaults')
  await writeFile(join(root, asset.path), Uint8Array.from([9, 9, 9, 9, 9, 9]))
  const inspected = await repo.inspectAsset(asset.path)
  assert.equal(inspected.status, 'corrupt')
  assert.ok(inspected.version && inspected.digest)
  await repo.repairAsset(asset.path, inspected.version, inspected.digest, ref, 'image/png')
  assert.equal((await repo.inspectAsset(asset.path)).status, 'verified')
  assert.deepEqual(new Uint8Array(await readFile(join(root, asset.path))), bytes)
  await repo.trashDocument(fresh.path, fresh.version)
  const entry = (await repo.trash()).entries.find(entry => entry.documentId === fresh.document.id)!
  const restored = await repo.restoreTrash(entry.key, entry.version)
  assert.equal(restored.path, fresh.path)
  assert.ok((await repo.history(restored.path)).entries.length)
  repo.setLibraryFolders(['Writing/个人', 'Notes'])
  assert.equal((await repo.search({ text: 'New document' })).total, 1)
  await mkdir(join(root, 'Notes/Research/assets'), { recursive: true })
  const legacyPath = 'Notes/Research/assets/legacy.rove.json'
  await writeFile(join(root, legacyPath), JSON.stringify({ ...old.document, id: crypto.randomUUID(), title: 'Nested legacy folder' }))
  assert.ok((await repo.list()).notes.some(note => note.path === legacyPath))
})

test('editor scopes keep independent defaults and serialize competing writes to the same workspace file', async t => {
  const { root, repo, service } = await fixture(t), peer = service.forWorkspace(root, 'another-editor')
  repo.setLibraryFolders(['Writing/Primary']); peer.setLibraryFolders(['Writing/Secondary'])
  const [left, right] = await Promise.all([repo.create('Left'), peer.create('Right')])
  assert.ok(left.path.startsWith('Writing/Primary/')); assert.ok(right.path.startsWith('Writing/Secondary/'))
  assert.deepEqual((await repo.list()).notes.map(note => note.id), [left.document.id])
  assert.deepEqual((await peer.list()).notes.map(note => note.id), [right.document.id])
  const writes = await Promise.allSettled([
    repo.save(left.path, { ...left.document, title: 'First writer' }, left.version),
    peer.save(left.path, { ...left.document, title: 'Second writer' }, left.version),
  ])
  assert.equal(writes[0]!.status, 'fulfilled'); assert.equal(writes[1]!.status, 'rejected')
  assert.equal((await peer.open(left.path)).document.title, 'First writer')
  peer.setLibraryFolders(['Writing/Primary'])
  assert.equal((await peer.search({ text: 'First writer' })).total, 1)
  assert.deepEqual((await repo.history(left.path)).entries.map(entry => entry.title), ['Left'])
})

test('custom roots preserve original symlink and writable-root checks without silently resetting invalid settings', async t => {
  const { root, repo, runtime } = await fixture(t)
  await repo.validateLibraryFolders(['Docs/New'])
  repo.setLibraryFolders(['Docs/New'])
  assert.throws(() => repo.setLibraryFolders(['../outside']), /valid location/)
  assert.ok((await repo.create('Still configured')).path.startsWith('Docs/New/'))
  await symlink(join(root, 'Docs'), join(root, 'alias'))
  await assert.rejects(repo.validateLibraryFolders(['alias/New']), /symbolic links/)
  repo.setLibraryFolders(['alias/New'])
  assert.ok((await repo.list()).errors.some(error => /symbolic links/.test(error.message)))
  await assert.rejects(repo.create('No alias writes'), /symbolic links/)
  await writeFile(join(root, 'occupied'), 'Not a directory')
  await assert.rejects(repo.validateLibraryFolders(['occupied']), /document folder/)
  const readOnly = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => ({ mode: 'read-only', workspaceRoot: root }))
  readOnly.setLibraryFolders(['Docs/New'])
  assert.equal((await readOnly.list()).notes.length, 1)
  await assert.rejects(readOnly.create('Refused'), /policy does not allow/)
  const ref = await runtime.ctx.attachments.saveFile({ data: Uint8Array.from([1]), name: 'file.txt' })
  await assert.rejects(readOnly.importAsset(ref, 'text/plain'), /policy does not allow/)
})

test('Markdown templates follow the configured destination and managed Markdown assets stay outside discovery', async t => {
  const { root, runtime, repo } = await fixture(t)
  const path = 'source.md', text = '# Source\n\nKeep this text.\n'
  await writeFile(join(root, path), text)
  const version = (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(path, { cwd: root })))!.version
  repo.setLibraryFolders(['Writing/Docs'])
  const template = await repo.captureMarkdownReuse({ path, text, version, kind: 'template', title: 'Starter', from: 0, to: text.length })
  assert.ok(template.path.startsWith('Writing/Docs/Templates/'))
  assert.equal((await repo.searchMarkdownReuse({ reuse: 'template' })).total, 1)
  repo.setLibraryFolders(['Other', 'Writing/Docs'])
  const created = await repo.instantiateMarkdownTemplate(template.path, template.version, 'Instance')
  assert.ok(created.path.startsWith('Other/'))
  const ref = await runtime.ctx.attachments.saveFile({ data: new TextEncoder().encode('# Not an independent note\n'), name: 'attachment.md' })
  const asset = await repo.importAsset(ref, 'text/markdown')
  assert.ok(!(await repo.list(true)).markdown!.some(note => note.path === asset.path))
  assert.equal((await repo.attachmentLibrary()).entries.find(item => item.path === asset.path)?.status, 'present')
  repo.setLibraryFolders(['.writing/Nested'])
  const hiddenTemplate = await repo.captureMarkdownReuse({ path, text, version, kind: 'template', title: 'Explicit root', from: 0, to: text.length })
  assert.ok(hiddenTemplate.path.startsWith('.writing/Nested/'))
  assert.deepEqual((await repo.searchMarkdownReuse({ reuse: 'template' })).notes.map(note => note.path).sort(), [template.path, hiddenTemplate.path].sort())
})

const info: EditorInfo = { name: 'library-folders', workspaceId: 'test', root: '/workspace', maxBytes: 1e6,
  settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }

test('configuration refresh rejects stale lists, preserves custom-path tabs and source drafts, and captures upload destinations', async t => {
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const now = new Date().toISOString()
  const original: NoteRecord = { path: 'Writing/Docs/example.rove.json', version: 'one', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Retained', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: [] } }
  const responses: ((value: unknown) => void)[] = [], destinations: string[] = []
  let delay = true, release!: () => void
  const uploaded = new Promise<void>(resolve => { release = resolve })
  const request = (async (method, args) => {
    if (method === 'notes.list') return delay ? new Promise(resolve => responses.push(resolve)) : { notes: [], folders: ['New'], libraryFolders: ['New'], errors: [] }
    if (method === 'notes.open') return structuredClone(original)
    if (method === 'notes.importAsset') { destinations.push(args!.folder as string); return { path: args!.folder + '/assets/' + 'a'.repeat(64) + '/file.txt', name: 'file.txt', mediaType: 'text/plain', bytes: 3 } }
    throw new Error(method)
  }) as Request
  const customInfo = { ...info, settings: { ...info.settings, value: { ...info.settings.value, libraryFolders: ['Writing/Docs'] } } }
  const notes = new DocumentSession(customInfo, request, async () => { await uploaded; return { attachmentId: 'sha256:' + 'a'.repeat(64), name: 'file.txt', bytes: 3 } })
  let restarted: DocumentSession | undefined
  t.after(async () => { release(); await notes.dispose(); await restarted?.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await notes.open(original.path)
  const pending = notes.uploadFile(new File(['abc'], 'file.txt'))
  const oldRefresh = notes.refresh(true)
  notes.adoptLibraryFolders(['New'])
  responses[1]!({ notes: [], folders: ['New'], libraryFolders: ['New'], errors: [] })
  await Promise.resolve()
  responses[0]!({ notes: [], folders: ['Writing/Docs'], libraryFolders: ['Writing/Docs'], errors: [] })
  await oldRefresh
  assert.deepEqual(notes.getSnapshot().libraryFolders, ['New'])
  assert.equal(notes.getSnapshot().current?.path, original.path)
  assert.equal(notes.getSnapshot().notes.some(note => note.path === original.path), false, 'open buffers do not put removed folders back into discovery')
  release(); await pending
  assert.deepEqual(destinations, ['Writing/Docs'])
  assert.equal(validateDocumentViews({ tabs: [{ id: original.document.id, path: original.path, pinned: true }] })?.tabs[0]?.path, original.path)
  assert.equal(validateSourceDraft({ record: original, text: '{incomplete draft' }).record.path, original.path)
  await notes.dispose(); delay = false
  restarted = new DocumentSession({ ...customInfo, settings: { ...customInfo.settings, value: { ...customInfo.settings.value, libraryFolders: ['New'] } } }, request)
  await restarted.initialize()
  assert.equal(restarted.getSnapshot().current?.path, original.path, 'retained views reopen outside the newly selected discovery folders')
  assert.equal(restarted.getSnapshot().notes.some(note => note.path === original.path), false)
  restarted.adoptLibraryFolders(['../invalid'])
  assert.match(restarted.getSnapshot().listErrors.join(' '), /valid location/)
  restarted.adoptLibraryFolders(['New'])
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(restarted.getSnapshot().listErrors, [], 'restoring the previous valid configuration clears the error immediately')
})
