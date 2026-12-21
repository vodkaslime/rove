import test from 'node:test'
import assert from 'node:assert/strict'
import { markdownPassage, markdownReferences, markdownTree, resolveLibraryReference, type MarkdownNode } from '../src/shared/markdown-links.js'
import { resolveMarkdownTransclusion, type MarkdownTransclusionReader } from '../src/shared/markdown-transclusion.js'
import { libraryFileId, markdownSummary } from '../src/shared/markdown-library.js'
import { documentText, type DocumentBlock, type NoteRecord } from '../src/shared/document.js'
import { documentLink } from '../src/shared/document-links.js'
import { resourceUrl } from '../src/shared/markdown-resources.js'

// Exercise resolution separately from the browser parser, which the desktop
// journey checks with real formatting, decoded media and unchanged file bytes.
function fixture(entries: Record<string, string>) {
  const reads: string[] = [], files = new Map(Object.entries(entries))
  const inline = (node: MarkdownNode): any => node.type === 'link' ? { type: 'link', href: node.url, content: node.children?.map(inline) }
    : { type: 'text', text: node.value ?? node.children?.map(child => inline(child).text).join('') ?? '', styles: {} }
  const parser = (source: string): DocumentBlock[] => (markdownTree(source).children ?? []).filter(node => node.type !== 'definition').map(node => {
    const image = node.children?.length === 1 && node.children[0]!.type === 'image' ? node.children[0]! : undefined
    return { id: crypto.randomUUID(), type: image ? 'image' : node.type === 'heading' ? 'heading' : 'paragraph',
      ...(image ? { props: { url: image.url, alt: image.alt } } : { content: node.children?.map(inline) ?? [inline(node)] }) } as DocumentBlock
  })
  const reader: MarkdownTransclusionReader = {
    resolve: async input => resolveLibraryReference(input, [...files].map(([path, source]) => markdownSummary(path, source))),
    markdown: async path => { reads.push(path); const text = files.get(path); if (text === undefined) throw new Error('Missing file'); return { text, version: text } },
    native: async () => { throw new Error('No native note') }, parse: parser,
  }
  const read = (href: string) => resolveMarkdownTransclusion({ from: 'owner.md', href }, reader)
  return { files, reads, reader, read }
}

test('document embed syntax is distinct from media and retains exact source offsets', () => {
  const source = '\ufeff# Source\r\n\r\n![[Target#Section|Label]]\n![Section](target.md#details)\n![By reference][ref]\n\n[ref]: target.md\n\n![[image.png]] ![image](photo.jpg) `![[code]]` \\![[escaped]]\n'
  const links = markdownReferences(source)
  assert.deepEqual(links.map(link => [link.href, link.wiki, link.embed]), [['Target#Section', true, true], ['target.md#details', false, true], ['target.md', false, true]])
  for (const link of links) assert.equal(source.slice(link.from, link.to), link.sourceText)
})

test('sections and explicit paragraphs preserve exact bytes and reject removed anchors', () => {
  const source = '\ufeff# Title\r\n\r\n## Selected\r\nText **kept**.\r\n\r\n### Child\nChild body.\n\n## Other\nOther body.\n\nOne paragraph. ^stable\r\n'
  const section = markdownPassage(source, 'selected')
  assert.equal(section.text, source.slice(section.from, section.to))
  assert.match(section.text, /Child body/); assert.doesNotMatch(section.text, /Other body/)
  assert.equal(markdownPassage(source, '^stable').text, 'One paragraph. ^stable')
  assert.throws(() => markdownPassage(source, 'gone'), /no longer exists/)
})

test('embedded sections retain out-of-section media definitions, relative origins and wiki dimensions', async () => {
  const source = '[shot]: ../media/picture.svg "Original caption"\n\n# Target\n\n## Details\n![Original][shot]\n\n![[../media/picture.svg|120x60]]\n\n## Other\nExcluded body.\n'
  const { read, files } = fixture({ 'docs/target.md': source })
  const result = await read('docs/target.md#details'), images = result.blocks.filter(block => block.type === 'image')
  assert.equal(images.length, 2)
  assert.deepEqual(images.map(block => block.props?.url), [resourceUrl('media/picture.svg'), resourceUrl('media/picture.svg')])
  assert.equal(images[0]!.props!.alt, 'Original'); assert.equal(images[0]!.props!.caption, 'Original caption')
  assert.equal(images[1]!.props!.previewWidth, 120)
  assert.doesNotMatch(documentText(result.blocks), /Excluded body/)
  assert.equal(files.get('docs/target.md'), source)
})

test('image descriptions, captions and widths survive reading and copy conversion independently for the same file', async () => {
  const source = '![First|210](media/picture.png "First caption")\n\n![Second|96x48](media/picture.png "Second caption")\n\n![Unchanged][shared]\n\n[shared]: media/picture.png "Shared caption"\n'
  const { reader, read, files } = fixture({ 'target.md': source })
  const reading = await read('target.md')
  const copied = await resolveMarkdownTransclusion({ from: 'owner.md', href: 'target.md' }, reader, { copyResources: true })
  for (const result of [reading, copied]) {
    const images = result.blocks.filter(block => block.type === 'image')
    assert.deepEqual(images.map(block => [block.props?.alt, block.props?.caption, block.props?.previewWidth]), [
      ['First', 'First caption', 210], ['Second', 'Second caption', 96], ['Unchanged', 'Shared caption', undefined],
    ])
    assert.deepEqual(images.map(block => block.props?.url), Array(3).fill(resourceUrl('media/picture.png')))
  }
  assert.equal(files.get('target.md'), source)
})

test('reference-style links keep formatted labels and attachment targets without displaying their definitions', async () => {
  const { reader, read } = fixture({ 'target.md': '[next]: next.md\n[file]: media/data.txt\n\n## Section\n[**Next**][next] and [download][file].\n\n## Other\n', 'next.md': '# Next\n' })
  const parse = reader.parse, inputs: string[] = []
  reader.parse = source => { inputs.push(source); return parse(source) }
  const result = await read('target.md#section')
  assert.doesNotMatch(inputs[0]!, /\[next\]:|\[file\]:/)
  assert.match(inputs[0]!, /\[\*\*Next\*\*\]\(<next\.md>\)/)
  assert.ok(JSON.stringify(result.blocks).includes(documentLink({ documentId: libraryFileId('media/data.txt') })))
})

test('nested embeds use their own file origins, reuse reads and report cycles without losing neighboring text', async () => {
  const { read, reads, files } = fixture({
    'docs/outer.md': '# Outer\n\n![[nested/inner]]\n\n![[nested/inner]]\n\nTail.\n',
    'docs/nested/inner.md': 'Nested body.\n\n![Picture](../../media/picture.png)\n\n![[../outer]]\n',
  })
  const original = JSON.stringify([...files]), result = await read('docs/outer.md')
  assert.equal(reads.filter(path => path === 'docs/nested/inner.md').length, 1)
  assert.equal(result.issues.filter(issue => issue.kind === 'cycle').length, 1)
  assert.match(documentText(result.blocks), /Nested body/); assert.match(documentText(result.blocks), /Tail/)
  assert.equal(result.blocks.filter(block => block.type === 'image')[0]!.props!.url, resourceUrl('media/picture.png'))
  assert.equal(JSON.stringify([...files]), original)
})

test('missing nested sources retain authored syntax; root source loss rejects instead of fabricating a saved copy', async () => {
  const { read, files } = fixture({ 'target.md': 'Before.\n\n![[missing]]\n\nAfter.\n' })
  const result = await read('target.md')
  assert.match(documentText(result.blocks), /!\[\[missing\]\]/); assert.match(documentText(result.blocks), /After/)
  assert.equal(result.issues[0]!.kind, 'missing')
  files.delete('target.md'); await assert.rejects(read('target.md'), /unavailable/)
})

test('a shared expansion limit bounds repeated nested content and stops unnecessary reads', async () => {
  const { read, reads } = fixture({ 'outer.md': Array.from({ length: 1200 }, () => '![[inner]]').join('\n\n'), 'inner.md': 'One paragraph.' })
  const result = await read('outer.md')
  assert.equal(result.blocks.length, 1000); assert.ok(result.issues.some(issue => issue.kind === 'limit'))
  assert.deepEqual(reads, ['outer.md', 'inner.md'])
})

test('native section embeds retain rich content and source data without a persisted copy in Markdown', async () => {
  const { reader } = fixture({})
  const record: NoteRecord = { path: 'Notes/native.rove.json', version: 'one', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native', createdAt: '2026-12-11', updatedAt: '2026-12-11', tags: [], properties: {}, blocks: [
    { id: 'section', type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'Section', styles: {} }] },
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Rich text', styles: { bold: true } }] },
    { id: 'outside', type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'Excluded', styles: {} }] },
  ] } }
  reader.native = async () => record
  reader.resolve = async () => ({ documentId: record.document.id, blockId: 'section', summary: { id: record.document.id, path: record.path, title: 'Native', updatedAt: '', tags: [], excerpt: 'Native section' } })
  const before = JSON.stringify(record), result = await resolveMarkdownTransclusion({ from: 'owner.md', href: documentLink({ documentId: record.document.id, blockId: 'section' }) }, reader)
  assert.deepEqual(result.blocks.map(block => block.id), ['section', 'body'])
  assert.deepEqual(result.blocks[1]!.content, record.document.blocks[1]!.content)
  assert.equal(JSON.stringify(record), before)
})

test('copy conversion keeps local attachment URLs and remote media links without changing ordinary previews', async () => {
  const source = '[Download](media/file.pdf)\n\n![Remote](https://example.com/image.png)\n'
  const { reader, read, files } = fixture({ 'target.md': source })
  const normal = await read('target.md')
  assert.ok(JSON.stringify(normal.blocks).includes(documentLink({ documentId: libraryFileId('media/file.pdf') })))
  const converted = await resolveMarkdownTransclusion({ from: 'owner.md', href: 'target.md' }, reader, { copyResources: true })
  assert.ok(JSON.stringify(converted.blocks).includes(resourceUrl('media/file.pdf')))
  assert.ok(JSON.stringify(converted.blocks).includes('https://example.com/image.png'))
  assert.equal(converted.blocks.filter(block => block.type === 'image').length, 0)
  assert.equal(files.get('target.md'), source)
})

test('parser contexts and root identities survive embedded passages and remote media conversion', async () => {
  const source = 'Before.\n\n![[inner]]\n\n![Remote](https://example.invalid/image.png)\n\nAfter.\n'
  const { reader } = fixture({ 'outer.md': source, 'inner.md': '# Embedded\n\nNested body.\n' })
  const parse = reader.parse, contexts: Parameters<typeof parse>[1][] = []
  reader.parse = (value, context) => {
    contexts.push(context)
    const blocks = parse(value)
    if (context?.root) blocks.forEach((block, index) => { block.id = 'root-' + index })
    return blocks
  }
  const result = await resolveMarkdownTransclusion({ from: 'owner.md', href: 'outer.md' }, reader, { copyResources: true })
  assert.deepEqual(contexts[0], { path: 'outer.md', from: 0, to: source.length, root: true })
  assert.equal(contexts[1]?.path, 'inner.md'); assert.equal(contexts[1]?.root, false)
  assert.equal(documentText([result.blocks.find(block => block.id === 'root-1')!]), 'Embedded')
  assert.ok(JSON.stringify(result.blocks.find(block => block.id === 'root-2')).includes('https://example.invalid/image.png'))
  assert.equal(documentText([result.blocks.find(block => block.id === 'root-3')!]), 'After.')
  assert.equal(new Set(result.blocks.map(block => block.id)).size, result.blocks.length)
})
