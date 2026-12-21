import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, cp } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { bundleSummary, bundleCatalog, encodeDocumentBundle, decodeDocumentBundle, relocateDocumentBundle, type DocumentBundle } from '../src/shared/document-bundle.js'
import { readDocumentArchive } from '../src/shared/document-portability.js'
import { markdownReferences, libraryReference, markdownGfmTree } from '../src/shared/markdown-links.js'
import { markdownResources } from '../src/shared/markdown-resources.js'
import { MARKDOWN_LIBRARY_BYTES } from '../src/shared/markdown-library.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const original = '\ufeff---\r\nexample: \'[[Target]]\'\r\n---\r\n# Index\n\n'
  + 'Read [[Target]] and [[Target#Details]]. See [[Target#^point|**Rich** alias]].\r\n\n'
  + '| Note | Media |\n| --- | --- |\n| [[Target]]<br>[[Target#Details\\|**Section**]] | ![[media/image.svg\\|120]] |\r\n\n'
  + '![[Target#Details]]\n\n[Ordinary](target.md#details)\r\n\n```md\n[[Target]]\n```\n'
const target = '# Target\n\n## Details\n\nA retained passage. ^point\n'
const picture = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#72a4bc"/></svg>')
const fixture = (): DocumentBundle => ({ root: 'Notes/index.md', notes: [
  { path: 'Notes/index.md', kind: 'markdown', source: original },
  { path: 'Notes/target.md', kind: 'markdown', source: target },
], assets: new Map([['Notes/media/image.svg', picture]]) })
const expected = original.replace('Read [[Target]]', 'Read [[./target.md|Target]]').replace('[[Target#Details]].', '[[./target.md#Details|Target#Details]].')
  .replace('[[Target#^point|', '[[./target.md#^point|').replace('| [[Target]]<br>', '| [[./target.md\\|Target]]<br>')
  .replace('[[Target#Details\\|', '[[./target.md#Details\\|').replace('![[Target#Details]]', '![[./target.md#Details]]')

test('bundle relocation retains visible Wiki names and rich labels with explicit relative destinations', async () => {
  const bundle = fixture(), relocated = relocateDocumentBundle(bundle, 'Notes/Imported-one', new Map())
  assert.equal(relocated.notes[0]!.source, expected)
  assert.equal(bundle.notes[0]!.source, original)
  assert.equal(markdownGfmTree(expected).children?.find(node => node.type === 'table')?.children?.[1]?.children?.length, 2)
  const refs = markdownReferences(relocated.notes[0]!.source)
  assert.equal(refs.filter(ref => ref.wiki).length, 6)
  assert.ok(refs.filter(ref => ref.wiki).every(ref => ref.href.startsWith('./target.md')))
  assert.deepEqual(markdownResources(relocated.notes[0]!.path, expected).map(resource => resource.path), ['Notes/Imported-one/Notes/media/image.svg'])
  assert.deepEqual(await decodeDocumentBundle(readDocumentArchive(await encodeDocumentBundle(bundle))), bundle)
  assert.deepEqual(await decodeDocumentBundle(readDocumentArchive(await encodeDocumentBundle(relocated))), relocated)
})

test('copied bundle folders keep relative references isolated from original and same-title notes', () => {
  const first = relocateDocumentBundle(fixture(), 'Notes/Imported-one', new Map())
  const copied: DocumentBundle = { root: first.root.replace('Notes/Imported-one', 'Shared/Copy'),
    notes: first.notes.map(note => ({ ...note, path: note.path.replace('Notes/Imported-one', 'Shared/Copy') })),
    assets: new Map([...first.assets].map(([path, bytes]) => [path.replace('Notes/Imported-one', 'Shared/Copy'), bytes])),
  }
  const summaries = [...fixture().notes, ...first.notes, ...copied.notes, { path: 'target.md', kind: 'markdown' as const, source: target }].map(bundleSummary)
  bundleCatalog(copied)
  for (const reference of markdownReferences(copied.notes[0]!.source)) {
    const resolved = libraryReference({ from: copied.root, href: reference.href, wiki: reference.wiki }, summaries)
    assert.equal(summaries.find(note => note.id === resolved?.documentId)?.path, 'Shared/Copy/Notes/target.md')
  }
  const repeated = relocateDocumentBundle(copied, 'Other', new Map())
  assert.equal(repeated.notes[0]!.source, expected, 'Repeated reuse must not keep appending labels or folder names')
})

test('relative Wiki relocation retains nested paths, Unicode and existing document embed labels', () => {
  const bundle: DocumentBundle = { root: 'Notes/Nested/index.md', notes: [
    { path: 'Notes/Nested/index.md', kind: 'markdown', source: '[[目标]] [[目标#Details|**名称**]] ![[目标#Details|Section]]\n' },
    { path: 'Notes/目标.md', kind: 'markdown', source: '# 目标\n\n## Details\n' },
  ], assets: new Map() }
  const imported = relocateDocumentBundle(bundle, 'Notes/Imported', new Map())
  assert.equal(imported.notes[0]!.source, '[[../目标.md|目标]] [[../目标.md#Details|**名称**]] ![[../目标.md#Details|Section]]\n')
  bundleCatalog(imported)
})

test('preserved display labels cannot expand an imported Markdown file beyond its original size limit', () => {
  const bundle = fixture(), prefix = '[[Target]]\n\n'
  bundle.notes[0]!.source = prefix + 'x'.repeat(MARKDOWN_LIBRARY_BYTES - prefix.length - 1) + '\n'
  assert.throws(() => relocateDocumentBundle(bundle, 'Notes/Imported', new Map()), /limited to 1 MiB/)
})

test('original Host import and ordinary folder copies retain exact media and local link resolution', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-bundle-labels-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), upload = await runtime.ctx.attachments.saveFile({ name: 'notes.zip', data: await encodeDocumentBundle(fixture()) })
  const imported = await repo.importBundle(upload, 'Notes'); assert.equal(imported.complete, true, imported.error)
  assert.equal(await readFile(join(root, imported.root), 'utf8'), expected)
  await cp(join(root, imported.folder), join(root, 'Shared/Copy'), { recursive: true })
  const restarted = repository(), copiedPath = 'Shared/Copy/Notes/index.md'
  assert.deepEqual(new Uint8Array(await readFile(join(root, 'Shared/Copy/Notes/media/image.svg'))), picture)
  assert.equal(await readFile(join(root, copiedPath), 'utf8'), expected)
  for (const ref of markdownReferences(expected)) assert.equal((await restarted.resolveLibraryLink({ from: copiedPath, href: ref.href, wiki: ref.wiki })).summary.path, 'Shared/Copy/Notes/target.md')
  assert.equal((await restarted.backlinks((await restarted.resolveLibraryLink({ from: copiedPath, href: './target.md', wiki: true })).documentId)).total, 7)
})
