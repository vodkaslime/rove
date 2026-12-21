import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { previewCollectionImport } from '../src/client/markdown-collection-import.js'
import { encodeMarkdownPackage } from '../src/shared/markdown-export.js'
import { decodeDocumentBundle } from '../src/shared/document-bundle.js'
import { readDocumentArchive } from '../src/shared/document-portability.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'

const encode = (value: string) => new TextEncoder().encode(value)
const source = '\ufeff---\r\naliases: [Other name]\nopaque: {keep: true}\r\n---\n# Single note\r\n\n![Diagram](picture.svg)\n\n[Data](data.txt)\r\n\n```md\n[[Unconverted syntax]]\n```\r\n'
const files = { 'note.md': encode(source), 'picture.svg': encode('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"/>'), 'data.txt': encode('exact attachment\n') }
const selected = () => Object.entries(files).map(([path, bytes]) => new File([new Uint8Array(bytes)], path))
const keep = { keepSingle: true }

test('one ordinary Markdown file retains exact source and media through the original portable bundle format', async () => {
  assert.equal(await previewCollectionImport(selected()), undefined, 'existing conversion callers retain their explicit route')
  const preview = await previewCollectionImport(selected(), false, keep)
  assert.ok(preview?.singleMarkdown)
  assert.equal(preview.bundle.notes.length, 1); assert.equal(preview.bundle.notes[0]?.source, source)
  assert.deepEqual(preview.bundle.assets.get('picture.svg'), files['picture.svg'])
  assert.deepEqual(preview.issues, [])
  assert.deepEqual(await decodeDocumentBundle(readDocumentArchive(new Uint8Array(await preview.file.arrayBuffer()))), preview.bundle)
  const missing = await previewCollectionImport([selected()[0]!], false, keep)
  assert.deepEqual(missing?.issues.map(issue => issue.target).sort(), ['data.txt', 'picture.svg'])
})

test('single-page ZIP exports retain their internal media folders and make only collection-scoped Wiki adjustments', async () => {
  const text = '# Exported page\r\n\n![Picture](Page%20123/picture.svg)\n\n[[Page 123#Heading|Back]]\n'
  const archive = zipSync({ 'Export/Page 123.md': encode(text), 'Export/Page 123/picture.svg': files['picture.svg'], '__MACOSX/._Page.md': encode('metadata') })
  const preview = await previewCollectionImport([new File([new Uint8Array(archive)], 'export.zip')], false, keep)
  assert.ok(preview)
  assert.equal(preview.bundle.root, 'Page 123.md'); assert.equal(preview.bundle.notes[0]?.source, text)
  assert.deepEqual([...preview.bundle.assets.keys()], ['Page 123/picture.svg'])
  assert.deepEqual(preview.issues, [{ path: '__MACOSX/._Page.md', kind: 'excluded' }])
})

for (const representation of ['markdown', 'html'] as const) test('original ' + representation + ' packages import their declared Markdown, not the reading representation', async () => {
  const original = source.replaceAll('picture.svg', '../Media/picture.svg').replaceAll('data.txt', '../Media/data.txt')
  const archive = encodeMarkdownPackage('Writing/note.md', original, { 'Media/picture.svg': files['picture.svg'], 'Media/data.txt': files['data.txt'] }, ['Conversion details'], representation === 'html' ? '<h1>Reading copy only</h1>' : undefined)
  const entries = readDocumentArchive(archive); entries['unexpected.txt'] = encode('not a declared attachment')
  const preview = await previewCollectionImport([new File([new Uint8Array(zipSync(entries))], 'original.zip')], false, keep)
  assert.ok(preview?.singleMarkdown)
  assert.deepEqual(preview.bundle.notes, [{ kind: 'markdown', path: 'Writing/note.md', source: original }])
  assert.deepEqual([...preview.bundle.assets.keys()].sort(), ['Media/data.txt', 'Media/picture.svg'])
  assert.deepEqual(preview.issues, [])
  entries['files/Media/data.txt'] = encode('changed size')
  await assert.rejects(previewCollectionImport([new File([new Uint8Array(zipSync(entries))], 'changed.zip')], false, keep), /Invalid Markdown document package/)
})

test('source import retains existing UTF-8 and size bounds instead of silently converting invalid content', async () => {
  await assert.rejects(previewCollectionImport([new File([Uint8Array.from([255, 0])], 'invalid.md')], false, keep), /UTF-8/)
  await assert.rejects(previewCollectionImport([new File(['x'.repeat(1048577)], 'large.md')], false, keep), /1 MiB/)
  assert.equal(await previewCollectionImport([new File(['<p>HTML</p>'], 'page.html')], false, keep), undefined)
  assert.equal((await previewCollectionImport([new File(['# First'], 'first.md'), new File(['# Second'], 'second.md')], false, keep))?.singleMarkdown, false)
})

test('original Host imports a single note with durable originals, unique destinations and working local media', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-single-markdown-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const preview = (await previewCollectionImport(selected(), false, keep))!
  const upload = await runtime.ctx.attachments.saveFile({ data: new Uint8Array(await preview.file.arrayBuffer()), name: 'single.zip' })
  const first = await repo.importBundle(upload, 'Notes'), second = await repo.importBundle(upload, 'Notes')
  assert.equal(first.complete, true); assert.equal(second.complete, true); assert.notEqual(first.folder, second.folder)
  for (const result of [first, second]) {
    assert.equal(await readFile(join(root, result.root), 'utf8'), source)
    assert.deepEqual(await readFile(join(root, result.folder, 'picture.svg')), Buffer.from(files['picture.svg']))
    assert.equal((await repo.resolveLibraryLink({ from: result.root, href: 'note.md' })).summary.path, result.root)
    const original = readDocumentArchive(new Uint8Array(await readFile(join(root, '.rove/documents/bundle-imports', result.key, 'source.zip'))))
    assert.equal((await decodeDocumentBundle(original))?.notes[0]?.source, source)
  }
  assert.equal((await repo.list(true)).markdown?.length, 2)
  assert.equal(runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})
