import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { mkdtemp, readFile, writeFile, rm, readdir, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { strToU8 } from 'fflate'
import { bundleSummary, collectDocumentBundle, decodeDocumentBundle, encodeDocumentBundle, relocateDocumentBundle, type DocumentBundle } from '../src/shared/document-bundle.js'
import { documentLink, documentReferences } from '../src/shared/document-links.js'
import { libraryReference, markdownReferences, resolveLibraryReference } from '../src/shared/markdown-links.js'
import { libraryFileId } from '../src/shared/markdown-library.js'
import { readDocumentArchive } from '../src/shared/document-portability.js'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import type { NoteDocument } from '../src/shared/document.js'
import { DocumentBundleRun } from '../src/client/document-bundle-run.js'
import type { DocumentSession } from '../src/client/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { existsSync, readdirSync } from 'node:fs'

function fixture() {
  const bytes = strToU8('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="50"><rect width="80" height="50" fill="lime"/></svg>')
  const digest = createHash('sha256').update(bytes).digest('hex'), asset = 'Notes/assets/' + digest + '/picture.svg', id = randomUUID()
  const url = 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml'
  const document: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'Root', tags: ['portable'], properties: { preserve: documentLink({ documentId: id }) },
    createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', blocks: [
      { id: 'intro', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId('Notes/linked.md'), blockId: 'linked' }), content: [{ type: 'text', text: 'Read linked note', styles: { bold: true } }] }] },
      { id: 'picture', type: 'image', props: { url, alt: 'Local asset', previewWidth: 80 } },
      { id: 'custom', type: 'example.chart', props: { measurements: [3, 5], code: documentLink({ documentId: id }), saved: 'Useful fallback' } },
    ] }
  const source = '\ufeff---\r\ntags: [sample] # retain this comment\r\n---\r\n# Linked\r\n\r\n[Root](' + documentLink({ documentId: id, blockId: 'intro' }) + ')\r\n\r\n[[Third|Other note]]\r\n\r\n![Local](assets/' + digest + '/picture.svg "Keep title")\r\n\r\n`[[Do not collect]]`\r\n\r\n[Self](#linked)\r\n'
  const bundle: DocumentBundle = { root: 'Notes/root.rove.json', notes: [
    { path: 'Notes/root.rove.json', kind: 'document', source: JSON.stringify(document) },
    { path: 'Notes/linked.md', kind: 'markdown', source },
    { path: 'Notes/third.md', kind: 'markdown', source: '# Third\n\n[[Linked]]\n\n[Remote](https://example.invalid/remote.md)\n' },
  ], assets: new Map([[asset, bytes]]) }
  return { bundle, id, bytes, asset, url }
}

test('linked bundles collect cycles once, deduplicate resources and never request remote or code links', async () => {
  const { bundle, bytes } = fixture(), summaries = bundle.notes.map(bundleSummary), reads: string[] = [], assets: string[] = []
  const collected = await collectDocumentBundle(bundle.notes[0]!, {
    read: async path => { reads.push(path); return bundle.notes.find(note => note.path === path)! },
    resolve: async (from, reference) => resolveLibraryReference({ from, ...reference }, summaries).summary.path,
    asset: async url => { assets.push(url); return bytes },
  })
  assert.deepEqual(collected, bundle); assert.deepEqual(reads, ['Notes/linked.md', 'Notes/third.md']); assert.equal(assets.length, 1)
})

test('bundle archive round-trip preserves BOM, mixed source formatting and exact binary bytes', async () => {
  const { bundle } = fixture(), bytes = await encodeDocumentBundle(bundle)
  assert.deepEqual(await decodeDocumentBundle(readDocumentArchive(bytes)), bundle)
  const files = readDocumentArchive(bytes)
  files['files/Notes/linked.md']![20] ^= 1
  await assert.rejects(decodeDocumentBundle(files), /Invalid linked/)
  const extra = { ...readDocumentArchive(bytes), 'unexpected.txt': strToU8('unexpected') }
  await assert.rejects(decodeDocumentBundle(extra), /Invalid linked/)
})

test('relocation remaps authored native and Markdown links, retains anchors and leaves opaque provider data unchanged', async () => {
  const { bundle, id, asset } = fixture(), next = randomUUID(), prefix = 'Notes/Imported-one'
  const moved = relocateDocumentBundle(bundle, prefix, new Map([[id, next]])), native = JSON.parse(moved.notes[0]!.source) as NoteDocument
  assert.equal(native.id, next); assert.deepEqual(native.properties, JSON.parse(bundle.notes[0]!.source).properties)
  assert.deepEqual(native.blocks[2], JSON.parse(bundle.notes[0]!.source).blocks[2])
  assert.deepEqual(documentReferences(native.blocks).map(ref => [ref.documentId, ref.blockId]), [[libraryFileId(prefix + '/Notes/linked.md'), 'linked']])
  assert.equal(native.blocks[1]!.props!.url, 'rove-asset:' + encodeURIComponent(prefix + '/' + asset) + '#image%2Fsvg%2Bxml')
  const expected = bundle.notes[1]!.source.replace('rove-note:' + id, 'rove-note:' + next).replace('[[Third|', '[[./third.md|')
  assert.equal(moved.notes[1]!.source, expected)
  const summaries = [...bundle.notes.map(bundleSummary), ...moved.notes.map(bundleSummary)]
  for (const note of moved.notes.filter(note => note.kind === 'markdown')) for (const ref of markdownReferences(note.source)) {
    if (ref.href.startsWith('https:')) continue
    const target = libraryReference({ from: note.path, href: ref.href, wiki: ref.wiki }, summaries)
    assert.ok(target); assert.ok(moved.notes.map(bundleSummary).some(note => note.id === target.documentId))
  }
  assert.deepEqual(await decodeDocumentBundle(readDocumentArchive(await encodeDocumentBundle(moved))), moved)
})

test('bundle validation rejects missing linked notes, aliases, resources, path collisions and wrong managed hashes', async () => {
  const { bundle, asset } = fixture()
  await assert.rejects(encodeDocumentBundle({ ...bundle, notes: bundle.notes.slice(0, 2) }), /missing or ambiguous/)
  await assert.rejects(encodeDocumentBundle({ ...bundle, assets: new Map() }), /missing packaged attachment/)
  await assert.rejects(encodeDocumentBundle({ ...bundle, notes: [...bundle.notes, { ...bundle.notes[1]!, path: 'notes/LINKED.md' }] }), /Invalid linked/)
  await assert.rejects(encodeDocumentBundle({ ...bundle, assets: new Map([['../escape', new Uint8Array()]]) }), /Invalid linked/)
  const altered = { ...bundle, assets: new Map([[asset, new Uint8Array(bundle.assets.get(asset)!.length)]]) }
  await assert.rejects(decodeDocumentBundle(readDocumentArchive(await encodeDocumentBundle(altered))), /attachment has changed/)
})

test('Client export uses JSON-only link requests, releases leases and refuses changed dependencies, cancellation and disposal', async () => {
  const { bundle, bytes } = fixture(), root = bundle.notes[0]!, document = JSON.parse(root.source), summaries = bundle.notes.map(bundleSummary)
  const records = new Map(bundle.notes.map(note => [note.path, { ...note, version: 'v1' }]))
  let leases = 0, releases = 0, disposed: (() => void) | undefined
  const current = { document, path: root.path, version: 'v1' }
  const notes = {
    getSnapshot: () => ({ current, revision: 1, epoch: 1, pendingUploads: 0, sourceDrafts: {} }),
    document: () => ({ current, revision: 1, epoch: 1 }),
    onDispose: (callback: () => void) => { disposed = callback; return () => { disposed = undefined } },
    readSavedDocument: async (path: string) => {
      const note = records.get(path)!
      return { kind: note.kind, path, version: note.version, ...(note.kind === 'markdown' ? { source: note.source } : { document: JSON.parse(note.source) }) }
    },
    resolveLibraryLink: async (input: { from: string; href: string; wiki?: boolean }) => {
      assert.ok(Object.values(input).every(value => value !== undefined), 'Original Harness RPC admits JSON only')
      return resolveLibraryReference(input, summaries)
    },
    acquireFileBlob: () => { leases++; return { blob: Promise.resolve(new Blob([new Uint8Array(bytes)])), release: () => { releases++ } } },
  } as unknown as DocumentSession
  const run = new DocumentBundleRun(notes), signal = new AbortController().signal
  const preview = await run.prepare(signal)
  assert.equal(preview.notes.length, 3); assert.equal(leases, releases)
  assert.equal((await decodeDocumentBundle(readDocumentArchive(await run.package(signal))))!.notes.length, 3)
  await assert.rejects(run.package(signal, async captured => {
    assert.equal(captured, preview)
    records.get('Notes/third.md')!.version = 'changed-during-render'
    return new Uint8Array([1, 2, 3])
  }), /export sources changed/)
  records.get('Notes/third.md')!.version = 'v2'
  await assert.rejects(run.package(signal), /export sources changed/)
  assert.equal(leases, releases)
  const controller = new AbortController(); controller.abort()
  await assert.rejects(run.package(controller.signal), /cancelled/)
  disposed!(); await assert.rejects(run.package(signal), /Prepare the document|export sources changed/)
  run.dispose()
})

test('Host imports new identities and files into isolated folders, remains navigable and refuses overwrite on resume', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-bundle-host-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const { bundle, bytes, asset, id } = fixture(), archive = await encodeDocumentBundle(bundle)
  const upload = await runtime.ctx.attachments.saveFile({ data: archive, name: 'notes.zip' })
  const imported = await repo.importBundle(upload, 'Notes')
  assert.equal(imported.complete, true); assert.equal(imported.files.length, 3)
  assert.deepEqual(new Uint8Array(await readFile(join(root, imported.folder, asset))), bytes)
  const document = await repo.open(imported.root)
  assert.notEqual(document.document.id, id)
  const reference = documentReferences(document.document.blocks)[0]!
  assert.equal((await repo.resolveLibraryLink({ from: imported.root, href: documentLink(reference) })).summary.path, imported.folder + '/Notes/linked.md')
  const repeated = await repo.importBundle(upload, 'Notes')
  assert.equal(repeated.complete, true); assert.notEqual(repeated.folder, imported.folder)
  assert.notEqual((await repo.open(repeated.root)).document.id, document.document.id)
  assert.equal((await repo.bundleImportRecoveries()).entries.length, 0)
  const existingFolders = new Set(await readdir(join(root, 'Notes')))
  const interrupted = await repo.importBundle(upload, 'Notes', () => {
    if (readdirSync(join(root, 'Notes')).some(folder => !existingFolders.has(folder) && existsSync(join(root, 'Notes', folder, asset)))) throw new Error('Simulated module stop')
  })
  assert.equal(interrupted.complete, false); assert.match(interrupted.error!, /Simulated/)
  assert.ok((await repo.attachmentLibrary()).errors.some(error => /Resume the linked/.test(error.message)))
  const published = join(root, interrupted.folder, asset)
  await writeFile(published, 'External content must survive')
  const conflict = await repo.resumeBundleImport(interrupted.key)
  assert.equal(conflict.complete, false); assert.match(conflict.error!, /preserved/)
  assert.equal(await readFile(published, 'utf8'), 'External content must survive')
  await writeFile(published, bytes)
  const restoredRepository = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  assert.equal((await restoredRepository.resumeBundleImport(interrupted.key)).complete, true)
  assert.equal((await restoredRepository.bundleImportRecoveries()).entries.length, 0)
  assert.equal((await restoredRepository.open(interrupted.root)).document.title, 'Root')
})

test('Host validates archives before publication and preserves filesystem-policy and symlink boundaries', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-bundle-policy-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const invalid = await runtime.ctx.attachments.saveFile({ data: strToU8('not a zip'), name: 'bad.zip' })
  await assert.rejects(repo.importBundle(invalid, 'Notes'))
  assert.equal((await readdir(root)).includes('Notes'), false)
  const valid = await runtime.ctx.attachments.saveFile({ data: await encodeDocumentBundle(fixture().bundle), name: 'notes.zip' })
  assert.throws(() => repo.importBundle(valid, '../outside'))
  const readOnly = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => ({ mode: 'read-only', workspaceRoot: root }))
  await assert.rejects(readOnly.importBundle(valid, 'Notes'), /policy does not allow/)
  await symlink(tmpdir(), join(root, 'Notes'))
  await assert.rejects(repo.importBundle(valid, 'Notes'), /symbolic links|inside this workspace/)
  assert.equal((await repo.bundleImportRecoveries()).entries.length, 0)
})

test('a failed folder-reservation checkpoint resumes into a new directory without adopting an existing folder', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-bundle-reservation-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  let fail = true
  const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
    if (property === 'writeText') return async (...args: Parameters<typeof target.writeText>) => {
      if (fail && target.processPath(args[0]).endsWith('/entry.json') && args[1].includes('rove-bundle-import') && JSON.parse(args[1]).directory) {
        fail = false; throw new Error('Reservation checkpoint failed')
      }
      return target.writeText(...args)
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const upload = await runtime.ctx.attachments.saveFile({ data: await encodeDocumentBundle(fixture().bundle), name: 'collection.zip' })
  await assert.rejects(repo.importBundle(upload, 'Notes'), /checkpoint failed/)
  const pending = (await repo.bundleImportRecoveries()).entries[0]!
  await writeFile(join(root, pending.folder, 'preserve.txt'), 'Existing content')
  const result = await repo.resumeBundleImport(pending.key)
  assert.equal(result.complete, true); assert.notEqual(result.folder, pending.folder)
  assert.equal(await readFile(join(root, pending.folder, 'preserve.txt'), 'utf8'), 'Existing content')
  assert.equal((await repo.open(result.root)).document.title, 'Root')
})

test('a killed Host resumes the verified bundle after actual partial file publication', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-bundle-crash-')), { bundle, asset, bytes, id } = fixture()
  await writeFile(join(root, '.bundle-fixture.zip'), await encodeDocumentBundle(bundle))
  let runtime: Awaited<ReturnType<typeof createDesktopRuntime>> | undefined
  const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/document-bundle-crash.ts', import.meta.url)), root], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''; child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited; await runtime?.dispose(); await rm(root, { recursive: true, force: true }) })
  let checkpoint: { path: string } | undefined
  for (let attempt = 0; attempt < 300; attempt++) {
    try { checkpoint = JSON.parse(await readFile(join(root, '.bundle-checkpoint.json'), 'utf8')); break } catch {}
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(diagnostics)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.ok(checkpoint, diagnostics || 'The Host did not publish the first Markdown note.')
  const published = await readFile(checkpoint.path, 'utf8')
  child.kill('SIGKILL'); await exited; assert.equal(child.signalCode, 'SIGKILL')
  runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime!.ctx.sandboxPolicy.resolve())
  const recovery = await repo.bundleImportRecoveries(); assert.equal(recovery.entries.length, 1)
  assert.ok((await repo.attachmentLibrary()).errors.some(error => /Resume the linked/.test(error.message)))
  const restored = await repo.resumeBundleImport(recovery.entries[0]!.key)
  assert.equal(restored.complete, true); assert.equal(await readFile(checkpoint.path, 'utf8'), published)
  assert.deepEqual(new Uint8Array(await readFile(join(root, restored.folder, asset))), bytes)
  assert.notEqual((await repo.open(restored.root)).document.id, id)
  assert.equal((await repo.bundleImportRecoveries()).entries.length, 0)
})
