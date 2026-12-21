import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { strToU8, zipSync } from 'fflate'
import { prepareMarkdownCollection, collectionReferences } from '../src/shared/markdown-collection.js'
import { bundleSummary, decodeDocumentBundle, encodeDocumentBundle, relocateDocumentBundle } from '../src/shared/document-bundle.js'
import { readDocumentArchive } from '../src/shared/document-portability.js'
import { markdownReferences, libraryReference } from '../src/shared/markdown-links.js'
import { markdownResourcePath, markdownResources } from '../src/shared/markdown-resources.js'
import { previewCollectionImport } from '../src/client/markdown-collection-import.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const bytes = (files: Record<string, string>) => Object.fromEntries(Object.entries(files).map(([path, source]) => [path, strToU8(source)]))
function fixture() {
  return bytes({
    'index.md': '\ufeff--- \t\r\nopaque: "[[Never touch]]"\n... \t\r\n# Notes\n\n[[Nested/Guide#A heading|**Read guide**]]\r\n![[picture.svg|80x50]]\n[[Future]] [[Duplicate]]\n[Missing](missing.md)\n[Outside](../../outside.md)\n`[[Code]]`\n',
    'Nested/Guide.md': '# Guide\n\n## A heading\n\n[[index|Back]]\n![[picture.svg|Caption]]\n[PDF](../Media/manual.pdf#page=2)\n',
    'First/Duplicate.md': '# One\n', 'Second/Duplicate.md': '# Two\n',
    'Media/picture.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="50"/>', 'Media/manual.pdf': '%PDF-1.4\n',
    'board.canvas': '{"nodes":[]}', 'manifest.json': 'unrelated JSON', '.obsidian/plugins/community/main.js': 'throw new Error("never run")', '.git/config': 'excluded',
  })
}
test('collection preview retains all ordinary files and reviews exclusions, missing, ambiguous and outside references', () => {
  const files = fixture(), { bundle, issues } = prepareMarkdownCollection(files)
  assert.equal(bundle.collection, true); assert.equal(bundle.notes.length, 4); assert.equal(bundle.assets.size, 4)
  assert.equal(bundle.root, 'index.md'); assert.equal(bundle.notes.find(note => note.path === 'index.md')!.source, new TextDecoder('utf-8', { ignoreBOM: true }).decode(files['index.md']))
  assert.deepEqual(issues.map(row => [row.kind, row.target ?? row.path]).sort(), [
    ['excluded', '.git/config'], ['excluded', '.obsidian/plugins/community/main.js'], ['missing', 'Future'], ['ambiguous', 'Duplicate'], ['missing', 'missing.md'], ['outside', '../../outside.md'],
  ].sort())
  assert.deepEqual(bundle.assets.get('board.canvas'), files['board.canvas'])
})
test('relocation keeps mixed endings, metadata, code, rich aliases, media sizes and anchors while making Wiki targets relative', () => {
  const { bundle } = prepareMarkdownCollection(fixture()), imported = relocateDocumentBundle(bundle, 'Notes/Imported-a', new Map())
  const original = bundle.notes.find(note => note.path === 'index.md')!.source
  const note = imported.notes.find(note => note.path.endsWith('/index.md'))!
  assert.equal(note.source, original.replace('Nested/Guide#', './Nested/Guide.md#').replace('picture.svg|', './Media/picture.svg|').replace('[[Future]]', '[[./Future|Future]]').replace('[[Duplicate]]', '[[./Duplicate|Duplicate]]'))
  const resources = markdownResources(note.path, note.source)
  assert.equal(resources[0]!.path, 'Notes/Imported-a/Media/picture.svg'); assert.equal(resources[0]!.width, 80); assert.equal(resources[0]!.height, 50)
  const guide = imported.notes.find(note => note.path.endsWith('/Guide.md'))!
  assert.match(guide.source, /\[\[\.\.\/index\.md\|Back\]\]/); assert.match(guide.source, /!\[\[\.\.\/Media\/picture.svg\|Caption\]\]/)
  const competing = ['Future', 'Duplicate', 'Guide'].map(name => bundleSummary({ kind: 'markdown', path: name + '.md', source: '# ' + name }))
  const summaries = [...imported.notes.map(bundleSummary), ...competing]
  const references = markdownReferences(note.source).filter(ref => ref.wiki)
  assert.equal(references.length, 3)
  assert.equal(libraryReference({ from: note.path, href: references[0]!.href, wiki: true }, summaries)?.documentId, bundleSummary(guide).id)
  for (const ref of references.slice(1)) assert.equal(libraryReference({ from: note.path, href: ref.href, wiki: true }, summaries), undefined)
  assert.equal(markdownReferences(note.source).some(ref => ref.href.includes('Never touch')), false)
})
test('explicit Wiki paths never fall back to root, titles or basenames', () => {
  const summaries = ['Guide.md', 'Other/Missing.md', 'Notes/Guide.md'].map(path => bundleSummary({ kind: 'markdown', path, source: '# Alias' }))
  assert.equal(libraryReference({ from: 'Notes/source.md', href: './Guide', wiki: true }, summaries)?.documentId, summaries[2]!.id)
  assert.equal(libraryReference({ from: 'Notes/source.md', href: './Missing', wiki: true }, summaries), undefined)
  assert.equal(libraryReference({ from: 'Notes/source.md', href: './Alias', wiki: true }, summaries), undefined)
  assert.equal(libraryReference({ from: 'Notes/Sub/source.md', href: '../Guide', wiki: true }, summaries)?.documentId, summaries[2]!.id)
})
test('collection packages retain exact originals and checksums, without weakening linked-bundle completeness', async () => {
  const { bundle } = prepareMarkdownCollection(fixture()), archive = await encodeDocumentBundle(bundle)
  assert.deepEqual(await decodeDocumentBundle(readDocumentArchive(archive)), bundle)
  await assert.rejects(encodeDocumentBundle({ ...bundle, collection: undefined }), /missing or ambiguous|missing packaged/)
  const files = readDocumentArchive(archive); files['files/index.md']![5] ^= 1
  await assert.rejects(decodeDocumentBundle(files), /Invalid linked/)
  await assert.rejects(encodeDocumentBundle({ ...bundle, assets: new Map([['.obsidian/plugins/unsafe.js', strToU8('unsafe')]]) }), /portable/)
})
test('directory and raw ZIP intake strip one wrapper, preserve packages, and reject duplicate selected files', async () => {
  const files = fixture(), selected = Object.entries(files).map(([path, content]) => {
    const file = new File([new Uint8Array(content)], path.split('/').at(-1)!)
    Object.defineProperty(file, 'webkitRelativePath', { value: 'My Vault/' + path }); return file
  })
  const folder = await previewCollectionImport(selected, true)
  assert.ok(folder); assert.deepEqual(folder.bundle, prepareMarkdownCollection(files).bundle)
  const archive = zipSync(Object.fromEntries(Object.entries(files).map(([path, value]) => ['My Vault/' + path, value])))
  assert.deepEqual((await previewCollectionImport([new File([new Uint8Array(archive)], 'vault.zip')]))!.bundle, folder.bundle)
  assert.equal(await previewCollectionImport([new File(['# Single'], 'single.md')]), undefined)
  assert.equal(await previewCollectionImport([new File([new Uint8Array(zipSync(bytes({ 'single.md': '# Single' })))], 'single.zip')]), undefined)
  const original = await encodeDocumentBundle({ root: 'note.md', notes: [{ path: 'note.md', kind: 'markdown', source: '# Note' }], assets: new Map() })
  assert.equal((await previewCollectionImport([new File([new Uint8Array(original)], 'bundle.zip')]))?.bundle.collection, undefined)
  for (const format of ['rove-document-package', 'rove-markdown-package']) {
    const data = zipSync(bytes({ 'manifest.json': JSON.stringify({ format }), 'one.md': '# One', 'two.md': '# Two' }))
    assert.equal(await previewCollectionImport([new File([new Uint8Array(data)], 'package.zip')]), undefined)
  }
  await assert.rejects(previewCollectionImport([new File(['one'], 'same.md'), new File(['two'], 'same.md')]), /portable/)
})
test('plain multi-file intake and single-note folders retain Markdown instead of converting block data', async () => {
  const selected = [new File(['# A'], 'a.md'), new File(['# B'], 'b.md'), new File(['retained'], 'notes.txt')]
  const result = await previewCollectionImport(selected)
  assert.equal(result?.bundle.notes.length, 2); assert.equal(result?.bundle.assets.size, 1)
  assert.equal((await previewCollectionImport([selected[0]!], true))?.bundle.notes[0]!.source, '# A')
})
test('portable paths, case collisions, ancestors, UTF-8, per-note size and collection bounds are enforced before writing', async () => {
  for (const files of [bytes({ 'a.md': 'A', 'A.md': 'B' }), bytes({ '../escape.md': 'A' }), bytes({ 'part.md': 'A', 'part.md/note.md': 'B' }), bytes({ 'bad:name.md': 'A' }), bytes({ 'con.md': 'A' })]) assert.throws(() => prepareMarkdownCollection(files))
  assert.throws(() => prepareMarkdownCollection({ 'bad.md': new Uint8Array([255]) }), /UTF-8/)
  assert.throws(() => prepareMarkdownCollection({ 'binary.md': new Uint8Array([0, 65]) }), /UTF-8/)
  await assert.rejects(encodeDocumentBundle({ root: 'binary.md', notes: [{ path: 'binary.md', kind: 'markdown', source: '# Binary\0' }], assets: new Map(), collection: true }), /UTF-8/)
  assert.throws(() => prepareMarkdownCollection({ 'big.md': new Uint8Array(1048577) }), /1 MiB/)
  assert.throws(() => prepareMarkdownCollection(bytes({ '.obsidian/note.md': 'hidden' })), /No importable/)
  const large = Object.fromEntries(Array.from({ length: 300 }, (_, i) => ['note-' + i + '.md', strToU8('# ' + i)]))
  const { bundle } = prepareMarkdownCollection(large)
  assert.equal((await decodeDocumentBundle(readDocumentArchive(await encodeDocumentBundle(bundle))))?.notes.length, 300)
  await assert.rejects(encodeDocumentBundle({ ...bundle, collection: undefined }), /Invalid linked/)
  assert.throws(() => prepareMarkdownCollection(Object.fromEntries(Array.from({ length: 2048 }, (_, i) => [i + '.md', strToU8('# Note')]))), /2,047/)
})
test('duplicate ZIP member names are refused before decompression replaces an earlier member', () => {
  const data = zipSync(bytes({ 'a.md': 'first', 'b.md': 'second' }), { level: 0 })
  for (let i = 0; i < data.length - 3; i++) if (data[i] === 98 && data[i + 1] === 46 && data[i + 2] === 109 && data[i + 3] === 100) data[i] = 97
  assert.throws(() => readDocumentArchive(data), /unsafe paths/)
})
test('empty and spaced metadata delimiters do not turn opaque metadata into collection references', () => {
  for (const source of ['---\n---\n[[Target]]', '\ufeff--- \t\r\nfield: "[[Opaque]]"\r\n... \t\n[[Target]]']) {
    const { bundle } = prepareMarkdownCollection(bytes({ 'note.md': source, 'Target.md': '# Target' }))
    assert.deepEqual(collectionReferences(bundle).issues, [])
    assert.equal(collectionReferences(bundle).notes.find(note => note.path === 'note.md')!.source, source.replace('[[Target]]', '[[./Target.md|Target]]'))
  }
})
test('Host collection publication resumes after partial media writes, preserves conflicts and isolates repeat imports', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-collection-host-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const makeRepo = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), repo = makeRepo()
  await mkdir(join(root, 'Notes')); await writeFile(join(root, 'Notes/Future.md'), '# Existing future')
  const { bundle } = prepareMarkdownCollection(fixture()), data = await encodeDocumentBundle(bundle)
  const upload = await runtime.ctx.attachments.saveFile({ data, name: 'collection.zip' })
  const interrupted = await repo.importBundle(upload, 'Notes', () => {
    if (readdirSync(join(root, 'Notes')).some(folder => folder.startsWith('Imported-') && existsSync(join(root, 'Notes', folder, 'Media/picture.svg')))) throw new Error('Simulated stop after media')
  })
  assert.equal(interrupted.complete, false); assert.match(interrupted.error!, /Simulated stop/)
  const asset = join(root, interrupted.folder, 'Media/picture.svg')
  await writeFile(asset, 'Outside edit')
  const conflict = await makeRepo().resumeBundleImport(interrupted.key)
  assert.equal(conflict.complete, false); assert.match(conflict.error!, /preserved/); assert.equal(await readFile(asset, 'utf8'), 'Outside edit')
  await writeFile(asset, fixture()['Media/picture.svg']!)
  const imported = await makeRepo().resumeBundleImport(interrupted.key)
  assert.equal(imported.complete, true); assert.equal(imported.files.length, 4)
  assert.equal((await repo.bundleImportRecoveries()).entries.length, 0)
  const source = await readFile(join(root, imported.root), 'utf8')
  assert.match(source, /\[\[\.\/Future\|Future\]\]/)
  await assert.rejects(repo.resolveLibraryLink({ from: imported.root, href: './Future', wiki: true }), /unavailable/)
  assert.equal((await repo.resolveLibraryLink({ from: imported.root, href: './Nested/Guide.md#A heading', wiki: true })).summary.path, imported.folder + '/Nested/Guide.md')
  assert.deepEqual(await readFile(join(root, imported.folder, 'board.canvas')), Buffer.from(fixture()['board.canvas']!))
  assert.equal((await readdir(join(root, imported.folder))).includes('.obsidian'), false)
  const repeated = await repo.importBundle(upload, 'Notes')
  assert.equal(repeated.complete, true); assert.notEqual(repeated.folder, imported.folder)
  assert.equal(await readFile(join(root, 'Notes/Future.md'), 'utf8'), '# Existing future')
  const savedArchive = await readFile(join(root, '.rove/documents/bundle-imports', imported.key, 'source.zip'))
  assert.equal((await decodeDocumentBundle(readDocumentArchive(new Uint8Array(savedArchive))))?.notes.find(note => note.path === 'index.md')!.source, bundle.notes.find(note => note.path === 'index.md')!.source)
})


test('Wiki file links share file previews and attachment inventory without becoming document links', async () => {
  const source = '[[Media/diagram.svg|**Diagram file**]] ![[Media/diagram.svg|90]] [[Target]]'
  const resources = markdownResources('index.md', source)
  assert.equal(resources.length, 2); assert.equal(resources[0]!.image, false); assert.equal(resources[1]!.image, true)
  assert.equal(markdownResourcePath('Nested/note.md', '../Media/report.pdf#page=2', true), 'Media/report.pdf')
  assert.equal(markdownResourcePath('Nested/note.md', '../Target.md', true), undefined)
  const { bundle } = prepareMarkdownCollection(bytes({ 'index.md': source, 'Target.md': '# Target', 'Media/diagram.svg': '<svg/>' }))
  const { collection: _collection, ...strict } = bundle
  assert.deepEqual(await decodeDocumentBundle(readDocumentArchive(await encodeDocumentBundle(strict))), strict)
  assert.ok(relocateDocumentBundle(strict, 'Notes/Imported', new Map()).notes.find(note => note.path.endsWith('/index.md'))!.source.includes('Media/diagram.svg'))
  assert.equal(markdownResourcePath('index.md', 'https://example.invalid/picture.svg', true), undefined)
  assert.equal(markdownResourcePath('index.md', '/outside/file.pdf', true), undefined)
})
test('generated folder wrappers cannot conceal excluded files', async () => {
  const archive = zipSync(bytes({ 'node_modules/a.md': '# A', 'node_modules/b.md': '# B' }))
  await assert.rejects(previewCollectionImport([new File([new Uint8Array(archive)], 'generated.zip')]), /No importable/)
})


test('ZIP metadata alongside a wrapped vault does not break root-relative media lookup', async () => {
  const files = bytes({ 'My Vault/index.md': '# Root', 'My Vault/Nested/guide.md': '![[Media/pic.svg]]', 'My Vault/Media/pic.svg': '<svg/>', '__MACOSX/._index.md': 'metadata' })
  const result = await previewCollectionImport([new File([new Uint8Array(zipSync(files))], 'vault.zip')])
  assert.ok(result); assert.deepEqual(result.issues, [{ path: '__MACOSX/._index.md', kind: 'excluded' }])
  assert.equal(collectionReferences(result.bundle).notes.find(note => note.path === 'Nested/guide.md')!.source, '![[../Media/pic.svg]]')
})


test('link expansion cannot publish a Markdown file larger than the editor can reopen', () => {
  const path = 'f'.repeat(180) + '/A.md', source = '[[A]]\n'.repeat(6000)
  assert.throws(() => prepareMarkdownCollection(bytes({ 'index.md': source, [path]: '# A' })), /1 MiB/)
  assert.throws(() => relocateDocumentBundle({ collection: true, root: 'index.md', notes: [
    { path: 'index.md', kind: 'markdown', source }, { path, kind: 'markdown', source: '# A' },
  ], assets: new Map() }, 'Notes/Imported', new Map()), /1 MiB/)
})
