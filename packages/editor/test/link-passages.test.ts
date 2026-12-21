import test from 'node:test'
import assert from 'node:assert/strict'
import { readLinkPassages, currentLinkPassage, type LinkPassageReader } from '../src/client/link-passages.js'
import { markdownAnchor, markdownLinkHref, markdownLinkText, markdownReferences, resolveLibraryReference } from '../src/shared/markdown-links.js'
import { markdownSummary } from '../src/shared/markdown-library.js'
import { documentLink } from '../src/shared/document-links.js'
import type { NoteRecord, NoteSummary } from '../src/shared/document.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'

const native: NoteRecord = { path: 'Notes/native.rove.json', version: 'v1', document: {
  format: 'rove-document', schemaVersion: 1, id: '11111111-1111-4111-8111-111111111111', title: 'Native source',
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', tags: [], properties: {},
  blocks: [{ id: 'parent', type: 'heading', content: [{ type: 'text', text: 'Overview', styles: { bold: true } }], children: [
    { id: 'nested-stable', type: 'paragraph', content: [{ type: 'text', text: 'Nested passage', styles: {} }] },
  ] }, { id: 'media', type: 'image', props: { caption: 'Diagram' } }],
} }
const nativeSummary: NoteSummary = { id: native.document.id, title: native.document.title, path: native.path, tags: [], updatedAt: native.document.updatedAt, excerpt: '' }
const noNative: LinkPassageReader['native'] = async () => { throw new Error('Unexpected native read') }

test('Markdown passage choices reuse exact heading and existing block identities without rewriting source', async () => {
  const text = '\ufeff---\r\ntitle: Source\r\n---\r\n\r\n# Intro\r\n\r\n## Repeated\n\nFirst **marked passage**. ^chosen\r\n\r\n## Repeated\n\nSecond context.\n\n> ### 中文标题\n\n```md\n# Hidden\n```\n'
  const note = markdownSummary('docs/中文 # %.md', text), reads: string[] = []
  const result = await readLinkPassages(note, { markdown: async path => { reads.push(path); return { text, version: 'v1' } }, native: noNative })
  assert.equal(result.source, text); assert.deepEqual(reads, [note.path])
  assert.deepEqual(result.passages.map(row => row.id), ['intro', 'repeated', '^chosen', 'repeated-1', '中文标题'])
  assert.equal(result.passages[2]!.label, 'First marked passage.')
  for (const row of result.passages) {
    const href = markdownLinkHref('drafts/from.md', note, row.id)
    const target = resolveLibraryReference({ from: 'drafts/from.md', href }, [note])
    assert.equal(target.documentId, note.id); assert.equal(target.blockId, row.id)
    assert.notEqual(markdownAnchor(text, target.blockId!), undefined)
    assert.equal(currentLinkPassage(result, result, row.id), row)
  }
  assert.equal(markdownLinkHref('drafts/from.md', note, '^chosen'), '../docs/%E4%B8%AD%E6%96%87%20%23%20%25.md#%5Echosen')
  assert.equal(markdownReferences(markdownLinkText('drafts/from.md', note))[0]!.href, markdownLinkHref('drafts/from.md', note))
})
test('unaddressable Markdown text is never given a generated target; collisions follow original navigation', async () => {
  const text = '# Same\n\n# Same\n\n# Same-1\n\nUnanchored paragraph.\n\n# ' + 'long'.repeat(60)
  const result = await readLinkPassages(markdownSummary('source.md', text), { markdown: async () => ({ text, version: '1' }), native: noNative })
  assert.deepEqual(result.passages.map(row => row.id), ['same', 'same-1'])
  assert.equal(result.passages[1]!.label, 'Same'); assert.equal(markdownAnchor(text, 'same-1'), text.indexOf('# Same', 1))
  assert.equal(result.source, text)
})
test('native passages retain nested IDs and canonical destinations, with no source mutation', async () => {
  const original = JSON.stringify(native), result = await readLinkPassages(nativeSummary, {
    markdown: async () => { throw new Error('Unexpected Markdown read') }, native: async id => { assert.equal(id, native.document.id); return native },
  })
  assert.deepEqual(result.passages.map(row => [row.id, row.kind]), [['parent', 'heading'], ['nested-stable', 'block'], ['media', 'block']])
  assert.equal(result.passages[1]!.label, 'Nested passage')
  assert.equal(markdownLinkHref('from.md', nativeSummary, 'nested-stable'), documentLink({ documentId: native.document.id, blockId: 'nested-stable' }))
  assert.equal(JSON.stringify(native), original)
  await assert.rejects(readLinkPassages(nativeSummary, { markdown: async () => { throw new Error('Unexpected') }, native: async () => ({ ...native, document: { ...native.document, id: crypto.randomUUID() } }) }), /source document changed/)
})
test('source and pending-buffer changes require a new passage selection, even if saved versions are equal', async () => {
  const text = '# Heading\n\nParagraph ^kept\n', note = markdownSummary('source.md', text)
  const before = await readLinkPassages(note, { markdown: async () => ({ text, version: '1' }), native: noNative })
  const after = await readLinkPassages(note, { markdown: async () => ({ text: '# Heading\n\n' + text, version: '1' }), native: noNative })
  assert.throws(() => currentLinkPassage(before, after, 'heading'), /source document changed/)
  assert.throws(() => currentLinkPassage(before, { ...before, version: '2' }, '^kept'), /source document changed/)
  assert.throws(() => currentLinkPassage(before, { ...before, note: { ...note, path: 'moved.md' } }, '^kept'), /source document changed/)
  assert.throws(() => currentLinkPassage(before, before, '^missing'), /no longer exists/)
})
test('controller passage reads preserve the active document and use existing pending Markdown buffers', async t => {
  const original = '# Saved\n', path = 'source.md', calls: string[] = []
  const info: EditorInfo = { name: 'links', root: '/workspace', workspaceId: crypto.randomUUID(), maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  const request = (async (method, args) => {
    calls.push(method)
    if (method === 'open') { assert.equal(args!.path, path); return { path, text: original, version: '1' } }
    throw new Error(method)
  }) as Request
  const editor = new EditorController(info, request, () => {}, { path, text: '# Unsaved heading\n', base: original, version: '1', anchor: 0, head: 0, eol: '\n' })
  t.after(() => editor.dispose())
  const before = editor.getSnapshot(), source = await editor.markdownLinkPassages(markdownSummary(path, original))
  assert.deepEqual(source.passages.map(row => row.id), ['unsaved-heading']); assert.equal(source.source, '# Unsaved heading\n')
  assert.deepEqual(calls, ['open']); assert.equal(editor.getSnapshot().path, before.path); assert.equal(editor.getSnapshot().text, before.text)
  assert.equal(editor.getSnapshot().canUndo, before.canUndo)
  editor.dispose(); await assert.rejects(editor.markdownLinkPassages(markdownSummary(path, original)), /no longer enabled/)
})
