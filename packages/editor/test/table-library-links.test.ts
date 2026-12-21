import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { markdownReferences, markdownGfmTree, libraryReference } from '../src/shared/markdown-links.js'
import { rewriteMarkdownLinks } from '../src/shared/markdown-relocation.js'
import { markdownSummary, libraryFileId } from '../src/shared/markdown-library.js'
import { collectDocumentBundle, relocateDocumentBundle, bundleSummary, type BundleNote } from '../src/shared/document-bundle.js'
import { prepareMarkdownCollection, collectionReferences } from '../src/shared/markdown-collection.js'
import { markdownResources } from '../src/shared/markdown-resources.js'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const target = '# Target\n\n## Details\n\nA linked passage.\n'
const source = '\ufeff---\r\nexample: \'[[target\\|Metadata]]\'\r\n---\r\n# Library table\n\n'
  + '| Links | Media |\r\n| --- | --- |\n'
  + '| [[target\\|**Wiki alias**]]<br>[[target#Details\\|Section alias]]<br>[[target]]<br>[Reference][ref] | [![Image](media/image.svg)](target.md#details) ![[media/image.svg\\|120]] |\r\n'
  + '| `[[target\\|Literal]]` | \\[[target]] <span>Raw HTML</span> |\n\n'
  + '[ref]: target.md#details "Shared title"\r\n\n```md\n[[target|Code]]\n```\n'

test('default library references match rendered table identities and preserve literal source ranges', () => {
  const refs = markdownReferences(source)
  assert.deepEqual(refs, markdownReferences(source, markdownGfmTree(source)))
  assert.deepEqual(refs.map(ref => ref.href), ['target', 'target#Details', 'target', 'target.md#details', 'target.md#details'])
  assert.deepEqual(refs.map(ref => ref.excerpt), ['Wiki alias', 'Section alias', 'target', 'Reference', 'Image'])
  for (const ref of refs) assert.equal(source.slice(ref.from, ref.to), ref.sourceText)
  assert.ok(refs.every(ref => !ref.excerpt.includes('---') && !ref.excerpt.includes('Metadata')))
})

test('table backlinks expose individual readable labels without altering rich or literal source', () => {
  const text = '| Links |\n| --- |\n| [[folder/target\\|**Bold** &amp; _words_]]<br>[[folder/target#Details]] [*Reference*][ref] [![Diagram](media.svg)](target.md) `[[hidden\\|Code]]` |\n\n[ref]: target.md\n'
  const refs = markdownReferences(text)
  assert.deepEqual(refs.map(ref => ref.excerpt), ['Bold & words', 'target#Details', 'Reference', 'Diagram'])
  for (const ref of refs) assert.equal(text.slice(ref.from, ref.to), ref.sourceText)
  const ordinary = markdownReferences('A contextual [reference](target.md) inside prose.')[0]!
  assert.equal(ordinary.excerpt, 'A contextual reference inside prose.')
})

test('reviewed target and source moves preserve table aliases, dimensions, definitions and literal bytes', () => {
  const summaries = [markdownSummary('index.md', source), markdownSummary('target.md', target)]
  const result = rewriteMarkdownLinks('index.md', source, 'target.md', 'Writing/renamed.md', summaries)
  assert.deepEqual(result.unresolved, [])
  const expected = source.replace('[[target\\|**Wiki alias**]]', '[[Writing/renamed.md\\|**Wiki alias**]]').replace('[[target#Details\\|', '[[Writing/renamed.md#Details\\|').replace('[[target]]<br>', '[[Writing/renamed.md]]<br>')
    .replace('(target.md#details)', '(Writing/renamed.md#details)').replace('[ref]: target.md#details', '[ref]: Writing/renamed.md#details')
  assert.equal(result.text, expected); assert.equal(result.edits.length, 5)
  const moved = rewriteMarkdownLinks('index.md', source, 'index.md', 'Writing/index.md', summaries)
  assert.deepEqual(moved.unresolved, [])
  assert.ok(moved.text.includes('[[../target.md\\|**Wiki alias**]]'))
  assert.ok(moved.text.includes('[[../target.md#Details\\|Section alias]]'))
  assert.ok(moved.text.includes('![[../media/image.svg\\|120]]'))
  assert.deepEqual(markdownResources('Writing/index.md', moved.text).map(row => row.path), ['media/image.svg', 'media/image.svg'])
  assert.equal(markdownGfmTree(moved.text).children?.find(node => node.type === 'table')?.children?.length, 3)
})

test('linked bundles include table-only Wiki destinations and collection relocation keeps alias pipes inside cells', async () => {
  const notes: BundleNote[] = [{ path: 'index.md', kind: 'markdown', source: '| Note |\n| --- |\n| [[target\\|**Alias**]] |\n' }, { path: 'target.md', kind: 'markdown', source: target }]
  const summaries = notes.map(bundleSummary)
  const bundle = await collectDocumentBundle(notes[0]!, {
    read: async path => notes.find(note => note.path === path)!,
    resolve: async (from, reference) => {
      const id = libraryReference({ from, ...reference }, summaries)?.documentId
      const note = summaries.find(note => note.id === id); assert.ok(note, reference.href); return note.path
    }, asset: async () => { throw new Error('No media in this collection') },
  })
  assert.equal(bundle.notes.length, 2)
  const moved = relocateDocumentBundle(bundle, 'Notes/Imported', new Map())
  assert.equal(moved.notes[0]!.source, notes[0]!.source.replace('[[target\\|', '[[./target.md\\|'))
  const incoming = prepareMarkdownCollection({ 'index.md': new TextEncoder().encode('| Linked |\n| --- |\n| [[target]] |\n'), 'target.md': new TextEncoder().encode(target) })
  assert.deepEqual(incoming.issues, [])
  const collection = collectionReferences(incoming.bundle)
  assert.deepEqual(collection.issues, [])
  assert.equal(collection.notes[0]!.source, '| Linked |\n| --- |\n| [[./target.md\\|target]] |\n')
  assert.equal(markdownReferences(collection.notes[0]!.source)[0]!.href, './target.md')
  assert.equal(markdownGfmTree(collection.notes[0]!.source).children?.[0]?.children?.[1]?.children?.length, 1)
})

test('original Host backlinks and reviewed moves retain table-only references through repository restart', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-table-library-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  await mkdir(join(root, 'media')); await writeFile(join(root, 'index.md'), source); await writeFile(join(root, 'target.md'), target)
  await writeFile(join(root, 'media/image.svg'), '<svg/>')
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), before = await repo.backlinks(libraryFileId('target.md'))
  assert.equal(before.total, 5); assert.deepEqual(before.errors, [])
  assert.deepEqual(before.references.map(row => row.blockId), [undefined, 'Details', undefined, 'details', 'details'])
  for (const ref of before.references) assert.equal(source.slice(ref.sourceOffset!, ref.sourceOffset! + ref.sourceText!.length), ref.sourceText)
  const version = (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve('target.md', { cwd: root })))!.version
  const preview = await repo.previewMarkdownMove('target.md', version, 'Writing/renamed.md')
  assert.deepEqual(preview.unresolved, []); assert.equal(preview.files.find(row => row.path === 'index.md')!.links, 5)
  const moved = await repo.applyMarkdownMove(preview.key); assert.equal(moved.complete, true, moved.error)
  const restarted = repository(), after = await restarted.backlinks(libraryFileId('Writing/renamed.md'))
  assert.equal(after.total, 5); assert.deepEqual(after.errors, [])
  assert.equal(await readFile(join(root, 'Writing/renamed.md'), 'utf8'), target)
  const expected = rewriteMarkdownLinks('index.md', source, 'target.md', 'Writing/renamed.md', [markdownSummary('target.md', target)]).text
  assert.equal(await readFile(join(root, 'index.md'), 'utf8'), expected)
  assert.equal((await restarted.backlinks(libraryFileId('target.md'))).total, 0)
})
