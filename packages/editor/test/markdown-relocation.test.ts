import test from 'node:test'
import assert from 'node:assert/strict'
import { rewriteMarkdownLinks, rewriteNativeFileLinks, markdownLocation } from '../src/shared/markdown-relocation.js'
import { markdownSummary, libraryFileId } from '../src/shared/markdown-library.js'
import { markdownResources } from '../src/shared/markdown-resources.js'
import { markdownReferences, libraryReference } from '../src/shared/markdown-links.js'
import { documentLink } from '../src/shared/document-links.js'
import { validateDocument } from '../src/shared/document.js'

const from = 'docs/source.md', to = 'writing/nested/renamed note.md'
const summaries = [markdownSummary(from, '# Source'), markdownSummary('docs/neighbor.md', '# Neighbor'), markdownSummary('other.md', '# Other')]

test('moving Markdown patches only destination tokens, retaining BOM, mixed endings, labels, titles and metadata', () => {
  const original = '\ufeff---\r\ncover: "![not body](photo.png)"\r\n---\r\n# Source\n\n![A \\[label\\]](<../media/photo one.png>  "A title")\r\n[Neighbor](neighbor.md#Section) and [self](source.md#here).\n\n[External](https://example.com/neighbor.md)\n'
  const result = rewriteMarkdownLinks(from, original, from, to, summaries)
  assert.equal(result.text, original.replace('../media/photo one.png', '../../media/photo%20one.png').replace('(neighbor.md#Section)', '(../../docs/neighbor.md#Section)').replace('(source.md#here)', '(renamed%20note.md#here)'))
  assert.equal(result.edits.length, 3); assert.deepEqual(result.unresolved, [])
  assert.equal(markdownResources(to, result.text)[0]?.path, 'media/photo one.png')
})

test('incoming inline, reference and linked-thumbnail targets retain authored text and unrelated URLs', () => {
  const original = '[Source](docs/source.md#part)\n\n![Image][ref]\n\n[ref]: docs/source.md "Source title"\n\n[![thumb](photo.png)](docs/source.md)\n\n[Other](other.md)\n'
  const result = rewriteMarkdownLinks('index.md', original, from, to, summaries)
  assert.equal(result.text, original.replaceAll('docs/source.md', 'writing/nested/renamed%20note.md'))
  assert.equal(result.edits.length, 3)
})

test('destination tokens inside nested labels, escaped paths and quoted reference definitions remain exact', () => {
  const original = '[**Bold** and `]` label](file\\(one\\).png "Title ]( text")\n\n> [ref]: <../media/a b.png>\n>   "Nested title"\n\n![Reference][ref]\n'
  const result = rewriteMarkdownLinks(from, original, from, to, summaries)
  assert.equal(result.text, original.replace('file\\(one\\).png', '../../docs/file%28one%29.png').replace('../media/a b.png', '../../media/a%20b.png'))
  assert.equal(result.edits.length, 2)
})

test('Wiki aliases, heading/block fragments, dimensions and local media keep their targets after a move', () => {
  const original = '[[Neighbor#Section|Read this]]\n\n[[other.md]]\n\n![[../media/photo.png|320x200]]\n\n![[../media/recording.wav#t=1,2|Recording]]\n\n[[Missing note]]\n'
  const result = rewriteMarkdownLinks(from, original, from, to, summaries)
  assert.equal(result.text, '[[../../docs/neighbor.md#Section|Read this]]\n\n[[../../other.md]]\n\n![[../../media/photo.png|320x200]]\n\n![[../../media/recording.wav#t=1,2|Recording]]\n\n[[Missing note]]\n')
  assert.deepEqual(result.unresolved, ['Missing note'])
  const reference = markdownReferences(result.text)[0]!
  assert.equal(libraryReference({ from: to, href: reference.href, wiki: true }, summaries)?.documentId, libraryFileId('docs/neighbor.md'))
  assert.deepEqual(markdownResources(to, result.text).map(resource => resource.path), ['media/photo.png', 'media/recording.wav'])
})

test('Wiki incoming aliases are resolved against the old catalog and ambiguous aliases are never guessed', () => {
  const input = '[[Source|Old title]] [[docs/source#part]]'
  assert.equal(rewriteMarkdownLinks('index.md', input, from, to, summaries).text, '[[writing/nested/renamed note.md|Old title]] [[writing/nested/renamed note.md#part]]')
  const ambiguous = [...summaries, markdownSummary('another/source.md', '# Source')]
  assert.equal(rewriteMarkdownLinks('index.md', '[[Source]]', from, to, ambiguous).text, '[[Source]]')
  assert.deepEqual(rewriteMarkdownLinks('index.md', '[[Source]]', from, to, ambiguous).unresolved, ['Source'])
})

test('canonical file links update from either format without changing block fragments or native-note identities', () => {
  const href = documentLink({ documentId: libraryFileId(from), blockId: 'A block' }), expected = documentLink({ documentId: libraryFileId(to), blockId: 'A block' })
  assert.equal(rewriteMarkdownLinks('index.md', '[Source](' + href + ')', from, to, summaries).text, '[Source](' + expected + ')')
  const document = validateDocument({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Linked', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', tags: [], properties: { literal: href }, blocks: [
    { id: 'paragraph', type: 'paragraph', content: [{ type: 'link', href, content: [{ type: 'text', text: 'Source', styles: { bold: true } }] }] },
    { id: 'code', type: 'codeBlock', content: [{ type: 'text', text: href, styles: {} }] },
    { id: 'opaque', type: 'provider', props: { literal: href } },
  ] })
  const result = rewriteNativeFileLinks(document, from, to)
  assert.equal(result.changes.length, 1); assert.equal(result.changes[0]?.after, expected)
  assert.equal(result.document.properties.literal, href)
  assert.equal(JSON.stringify(result.document.blocks.slice(1)), JSON.stringify(document.blocks.slice(1)))
  assert.equal(JSON.stringify(document.blocks[0]).includes(expected), false)
})

test('code, HTML, escaped Wiki syntax and self-only fragments are not rewritten', () => {
  const original = '`[link](docs/source.md)`\n\n```md\n[link](docs/source.md)\n```\n\n<div>\n[link](docs/source.md)\n</div>\n\n\\[[Source]] [self](#section)\n'
  assert.equal(rewriteMarkdownLinks('index.md', original, from, to, summaries).text, original)
})

test('queries, URL entities, Unicode and URI punctuation retain decoded targets', () => {
  const original = '![Photo](../media/%E5%9B%BE%20%23%25.png?x=1&amp;y=2#part)\n'
  const result = rewriteMarkdownLinks(from, original, from, to, summaries)
  assert.equal(result.text, original.replace('../media/', '../../media/'))
  assert.equal(markdownResources(to, result.text)[0]?.path, 'media/图 #%.png')
})

test('move destinations stay inside discoverable document folders and reject protected or ambiguous paths', () => {
  for (const path of ['docs/note.md', '写作/内容.markdown']) assert.equal(markdownLocation(path), path)
  for (const path of ['../escape.md', '/absolute.md', '.rove/note.md', 'node_modules/note.md', 'Notes/assets/note.md', 'docs/note.txt', 'docs//note.md', 'docs/CON.md', 'docs/note.md ']) assert.throws(() => markdownLocation(path))
  const folders = ['Notes', 'Writing', 'Writing/.personal', '.private/notes', 'build/notes']
  for (const path of ['Writing/.personal/entry.md', '.private/notes/entry.md', 'build/notes/entry.md']) assert.equal(markdownLocation(path, folders), path)
  for (const path of ['Writing/assets/readme.md', 'Writing/.other/entry.md', '.private/other.md', 'build/other.md', '.rove/entry.md', '.private/notes/assets/image.md']) assert.throws(() => markdownLocation(path, folders))
})
