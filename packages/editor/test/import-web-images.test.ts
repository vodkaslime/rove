import test from 'node:test'
import assert from 'node:assert/strict'
import { importImageUrls, localizeImportImages, downloadImportImages, type ImageImport } from '../src/client/import-web-images.js'
import { encodeDocumentBundle, decodeDocumentBundle, bundleResources } from '../src/shared/document-bundle.js'
import { readDocumentArchive } from '../src/shared/document-portability.js'
import { markdownMediaResources } from '../src/shared/markdown-resources.js'
import type { NoteDocument } from '../src/shared/document.js'

const url = 'https://images.example/picture.png?key=private', second = 'https://images.example/second.png'
const file = () => new File([new Uint8Array([1, 2, 3])], 'picture.png', { type: 'image/png' })
const note = (): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Imported', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tags: [], properties: { url }, blocks: [
  { id: 'image', type: 'image', props: { url, alt: 'Description', caption: 'Caption', previewWidth: 160 } },
  { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'roveInlineImage', props: { url, alt: 'Cell', caption: 'Cell caption', width: 80, height: 40, href: url } }]] }] } },
  { id: 'text', type: 'paragraph', content: [{ type: 'link', href: url, content: [{ type: 'text', text: url, styles: {} }] }] },
  { id: 'module', type: 'module:custom', props: { payload: { type: 'image', props: { url } } } },
] })
const native = (): ImageImport => ({ kind: 'document', preview: { document: note(), attachments: new Map(), warnings: [], missing: [], exact: true } })
const collection = (source: string): ImageImport => ({ kind: 'bundle', bundle: { root: 'Nested/note.md', collection: true, notes: [{ kind: 'markdown', path: 'Nested/note.md', source }], assets: new Map() } })

test('local native images retain metadata and do not rewrite matching text, links or opaque payloads', async () => {
  const input = native(), before = JSON.stringify(input)
  assert.deepEqual(importImageUrls(input), [url])
  const prepared = await localizeImportImages(input, new Map([[url, file()]]))
  assert.equal(JSON.stringify(input), before)
  assert.equal(prepared.kind, 'document'); if (prepared.kind !== 'document') return
  const document = prepared.preview.document
  assert.deepEqual(document.blocks.slice(2), (input as Extract<ImageImport, { kind: 'document' }>).preview.document.blocks.slice(2))
  assert.equal(document.properties.url, url)
  assert.equal(document.blocks[0]!.props!.alt, 'Description')
  assert.equal(document.blocks[0]!.props!.previewWidth, 160)
  const token = document.blocks[0]!.props!.url as string
  assert.ok(token.startsWith('rove-file:'))
  assert.equal(prepared.preview.attachments.size, 1)
  assert.ok(prepared.preview.attachments.has(token))
  assert.ok(JSON.stringify(document.blocks[1]).includes('"href":"' + url + '"'))
  assert.deepEqual(importImageUrls(prepared), [])
})

test('Markdown localization preserves shared links, code, frontmatter, captions, table dimensions and exact untouched bytes', async () => {
  const source = '\ufeff---\r\nopaque: ' + url + '\r\n---\n\n![Picture|160x80][shared]\r\n\n[Open original][shared]\n\n| Image | Text |\r\n| --- | --- |\r\n| ![Cell\\|80x40](' + url + ' "Cell caption") | Keep |\r\n\n[shared]: ' + url + ' "Caption"\r\n\n```md\n![Code](' + second + ')\n```\n'
  const input = collection(source), prepared = await localizeImportImages(input, new Map([[url, file()]]))
  assert.deepEqual(importImageUrls(input), [url]); assert.equal(prepared.kind, 'bundle'); if (prepared.kind !== 'bundle') return
  assert.equal((input as Extract<ImageImport, { kind: 'bundle' }>).bundle.notes[0]!.source, source)
  const output = prepared.bundle.notes[0]!.source, images = markdownMediaResources('Nested/note.md', output).filter(image => image.image)
  assert.equal(images.length, 2); assert.ok(images.every(image => !image.remote))
  assert.deepEqual(images.map(image => [image.alt, image.title, image.width, image.height]), [['Picture', 'Caption', 160, 80], ['Cell', 'Cell caption', 80, 40]])
  assert.ok(output.startsWith('\ufeff---\r\nopaque: ' + url + '\r\n---\n\n'))
  assert.ok(output.includes('[Open original][shared]\n\n'))
  assert.ok(output.endsWith('[shared]: ' + url + ' "Caption"\r\n\n```md\n![Code](' + second + ')\n```\n'))
  const decoded = await decodeDocumentBundle(readDocumentArchive(await encodeDocumentBundle(prepared.bundle)))
  assert.equal(decoded!.notes[0]!.source, output); assert.equal(decoded!.assets.size, 1)
})

test('linked native bundles keep attachment hashes and avoid existing collection folder names', async () => {
  const input: ImageImport = { kind: 'bundle', bundle: { root: 'note.rove.json', notes: [{ kind: 'document', path: 'note.rove.json', source: JSON.stringify(note()) }], assets: new Map([['Imported images/keep.txt', new Uint8Array([9])]]) } }
  const result = await localizeImportImages(input, new Map([[url, file()]]))
  assert.equal(result.kind, 'bundle'); if (result.kind !== 'bundle') return
  const resource = bundleResources(result.bundle.notes[0]!)[0]!
  assert.ok(resource.path.startsWith('Imported images 2/'))
  const decoded = await decodeDocumentBundle(readDocumentArchive(await encodeDocumentBundle(result.bundle)))
  assert.deepEqual(decoded!.assets.get(resource.path), new Uint8Array([1, 2, 3]))
})

test('failed downloads retain successful dialog files and retry only remaining URLs without exposing transport URLs', async () => {
  const input = collection('![One](' + url + ')\n![Repeated](' + url + ')\n![Two](' + second + ')'), cache = new Map<string, File>(), calls: string[] = []
  let failing = true
  const notes = { fetchWebImage: (href: string) => { calls.push(href); return { cancel() {}, result: failing && href === second ? Promise.reject(new Error(url)) : Promise.resolve(file()) } } }
  await assert.rejects(downloadImportImages(input, notes, cache, new AbortController().signal, () => {}), error => error instanceof Error && !error.message.includes('private') && error.message.includes('Retry'))
  assert.equal(cache.size, 1); assert.deepEqual(calls, [url, second]); failing = false
  const prepared = await downloadImportImages(input, notes, cache, new AbortController().signal, () => {})
  assert.deepEqual(calls, [url, second, second]); assert.deepEqual(importImageUrls(prepared), [])
})

test('cancellation reaches the original request and excludes late bytes from a dismissed preview', async () => {
  const controller = new AbortController(), cache = new Map<string, File>()
  let finish!: (file: File) => void, cancelled = 0
  const result = downloadImportImages(native(), { fetchWebImage: () => ({ cancel() { cancelled++ }, result: new Promise<File>(resolve => { finish = resolve }) }) }, cache, controller.signal, () => {})
  controller.abort(); finish(file())
  await assert.rejects(result, { name: 'AbortError' }); assert.equal(cancelled, 1); assert.equal(cache.size, 0)
})

test('original transfer byte limits include existing attachments and remote count is bounded before requests', async () => {
  let calls = 0
  const notes = { fetchWebImage: () => { calls++; return { cancel() {}, result: Promise.resolve(file()) } } }
  const input = native(); if (input.kind !== 'document') return
  input.preview.attachments.set('large', new File([new Uint8Array(64 * 1024 * 1024)], 'large.bin'))
  await assert.rejects(downloadImportImages(input, notes, new Map(), new AbortController().signal, () => {}), /64 MiB/)
  const many = collection(Array.from({ length: 257 }, (_, index) => '![Image](https://images.example/' + index + '.png)').join('\n'))
  await assert.rejects(downloadImportImages(many, notes, new Map(), new AbortController().signal, () => {}), /256/)
  assert.equal(calls, 0)
})
