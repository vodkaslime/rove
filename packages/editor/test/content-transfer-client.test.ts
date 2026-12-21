import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { DocumentSession } from '../src/client/documents.js'
import { captureMarkdownTransfer, markdownTransferTarget } from '../src/client/content-transfer-target.js'
import { markdownAnchors, markdownPassage } from '../src/shared/markdown-links.js'
import { markdownSummary } from '../src/shared/markdown-library.js'

const info = (): EditorInfo => ({ name: crypto.randomUUID(), root: '/tmp/content-transfer', workspaceId: 'transfer', maxBytes: 1048576, fileSync: true,
  settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } })
function sourceEditor(t: test.TestContext, text: string) {
  const writes: string[] = []
  const request = (async (method, args = {}) => {
    if (method === 'open') return { path: args.path, text, version: 'saved-1' }
    if (method === 'files.observe') return []
    if (method === 'save') { writes.push(args.text as string); return { version: 'saved-2' } }
    throw new Error(method)
  }) as Request
  const editor = new EditorController(info(), request, () => {})
  t.after(() => editor.dispose())
  return { editor, writes }
}

test('Markdown transfer captures complete blocks from normalized selection while retaining BOM, CRLF and attached markers', async t => {
  const source = '\ufeff---\r\nkeep: true\r\n---\n\n# Heading\r\n\r\n```js\r\nconst exact = 1\n```\r\n\r\n^code\r\n\r\nUntouched\n'
  const { editor } = sourceEditor(t, source)
  await editor.open('source.md')
  const at = editor.getSnapshot().text.indexOf('const exact') + 3
  editor.dispatch({ selection: { anchor: at, head: at + 3 } })
  const captured = await markdownTransferTarget(editor, editor.getSnapshot())
  assert.equal(captured.text, source)
  assert.equal(source.slice(captured.range.from, captured.range.to), '```js\r\nconst exact = 1\n```\r\n\r\n^code')
  captured.check()
  editor.dispatch({ selection: { anchor: at - 1, head: at + 3 } })
  assert.throws(() => captured.check(), /changed/)
})

test('manual Markdown drafts are never implicitly saved by transfer selection; a changed document invalidates capture', async t => {
  const { editor, writes } = sourceEditor(t, '# Heading\n\nBody\n')
  await editor.open('source.md')
  editor.dispatch({ selection: { anchor: 2, head: 7 } })
  const captured = await markdownTransferTarget(editor, editor.getSnapshot())
  editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: 'Draft\n\n' })
  assert.throws(() => captured.check(), /changed/)
  await assert.rejects(markdownTransferTarget(editor, editor.getSnapshot()), /Save or resolve/)
  assert.deepEqual(writes, [])
  assert.equal(editor.getSnapshot().dirty, true)
})

test('mixed Markdown selections capture paragraphs, images, nested lists and code as one exact raw range', async t => {
  const source = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n# Heading\r\n\r\n'
    + 'Mixed **paragraph**. [Nested](#^child) ^text\r\n\r\n![Image](assets/image.svg)\r\n\r\n^image\r\n\r\n'
    + '- [x] Parent ^parent\r\n  - Nested ^child\r\n\r\n```js\r\nconst exact = 1\r\n```\r\n\r\n^code\r\n\r\nKeep ending.\n'
  const { editor, writes } = sourceEditor(t, source); await editor.open('source.md')
  const text = editor.getSnapshot().text, from = text.indexOf('Mixed'), to = text.indexOf('Keep ending.')
  editor.dispatch({ selection: { anchor: from, head: to } })
  const capture = await captureMarkdownTransfer(editor).prepare()
  assert.equal(capture.expanded, false)
  assert.equal(capture.text.slice(capture.range.from, capture.range.to), source.slice(source.indexOf('Mixed'), source.indexOf('^code') + 5))
  assert.deepEqual(markdownAnchors(capture.text.slice(capture.range.from, capture.range.to)).map(row => row.anchor), ['^text', '^image', '^parent', '^child', '^code'])
  capture.check(); assert.deepEqual(writes, [])
})

test('list-item capture maps actual source offsets, expands only that item and preserves manual drafts and stale guards', async t => {
  const source = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n- Parent\r\n  - Selected ^selected\r\n    - Child\n  - Retained\r\n- Tail\r\n'
  const { editor, writes } = sourceEditor(t, source)
  await editor.open('source.md')
  const from = editor.getSnapshot().text.indexOf('Selected')
  editor.dispatch({ selection: { anchor: from + 1, head: from + 5 } })
  const partial = await captureMarkdownTransfer(editor).prepare()
  assert.equal(partial.text.slice(partial.range.from, partial.range.to), '- Selected ^selected\r\n    - Child')
  assert.equal(partial.expanded, true); assert.deepEqual(writes, [])
  const text = editor.getSnapshot().text
  editor.dispatch({ selection: { anchor: from - 2, head: text.indexOf('Child') + 5 } })
  assert.throws(partial.check, /changed/)
  const whole = await captureMarkdownTransfer(editor).prepare()
  assert.deepEqual(whole.range, partial.range); assert.equal(whole.expanded, false)
  editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: 'Manual retained change\n' })
  assert.throws(whole.check, /changed/)
  const changed = editor.getSnapshot().text.indexOf('Selected')
  editor.dispatch({ selection: { anchor: changed, head: changed + 4 } })
  await assert.rejects(captureMarkdownTransfer(editor).prepare(), /Save or resolve/)
  assert.deepEqual(writes, [])
})

test('a drag capture prepares its original complete passage only on drop and refuses a changed selection or document', async t => {
  const { editor, writes } = sourceEditor(t, '# Heading\r\n\r\nOriginal paragraph\r\n\r\nLast paragraph\r\n')
  await editor.open('source.md')
  const from = editor.getSnapshot().text.indexOf('Original') + 2
  editor.dispatch({ selection: { anchor: from, head: from + 3 } })
  const drag = captureMarkdownTransfer(editor)
  assert.deepEqual(writes, [])
  const captured = await drag.prepare()
  assert.equal(captured.text.slice(captured.range.from, captured.range.to), 'Original paragraph')
  // Original apply guards make the editor busy themselves. Immutable capture
  // checks must still work inside those guards without admitting another drag.
  await editor.guardFileEdits(['source.md'], async () => {
    captured.check(); drag.check()
    assert.throws(() => captureMarkdownTransfer(editor), /Wait for/)
  })
  editor.dispatch({ selection: { anchor: from + 1, head: from + 4 } })
  assert.throws(drag.check, /changed/)
  await assert.rejects(drag.prepare(), /changed/)
  const other = captureMarkdownTransfer(editor)
  await editor.open('another.md')
  await assert.rejects(other.prepare(), /changed/)
  assert.deepEqual(writes, [])
})

test('dragging a manual draft never saves it; retirement and non-Markdown input cannot acquire a transfer', async t => {
  const { editor, writes } = sourceEditor(t, '# Heading\n\nBody\n')
  await editor.open('source.md')
  assert.throws(() => captureMarkdownTransfer(editor), /Select content/)
  editor.applyEdit({ ...editor.getSnapshot(), from: 11, to: 15, text: 'Manual draft' })
  editor.dispatch({ selection: { anchor: 11, head: 17 } })
  const drag = captureMarkdownTransfer(editor)
  await assert.rejects(drag.prepare(), /Save or resolve/)
  assert.deepEqual(writes, [])
  assert.equal(editor.getSnapshot().dirty, true)
  await editor.open('source.txt')
  editor.dispatch({ selection: { anchor: 2, head: 7 } })
  assert.throws(() => captureMarkdownTransfer(editor), /changed/)
  await editor.dispose()
  assert.throws(drag.check, /changed/)
})

test('heading aliases and explicit block markers preserve passage ranges without treating escaped markers as identities', () => {
  const source = '# Heading ^heading\n\nParagraph \\^literal\n\n```js\n^code-is-text\n```\n\n^code\n'
  const anchors = markdownAnchors(source)
  assert.deepEqual(anchors.map(row => row.anchor), ['heading', '^heading', '^code'])
  assert.equal(anchors[0]!.from, anchors[1]!.from)
  assert.match(markdownPassage(source, '^code').text, /^```js\n\^code-is-text/)
  assert.equal(markdownPassage(source, '^heading').text, '# Heading ^heading')
  const summary = markdownSummary('source.md', source)
  assert.equal(summary.title, 'Heading')
  assert.equal(summary.excerpt.includes('^heading'), false)
  assert.equal(summary.excerpt.includes('^literal'), true)
})

test('module stop releases a retained conversion before draining the original import owner', { timeout: 5000 }, async () => {
  const notes = new DocumentSession(info(), (async method => { throw new Error(method) }) as Request)
  let release!: () => void, ready!: () => void, stopped = false
  const hold = new Promise<void>(resolve => { release = resolve }), prepared = new Promise<void>(resolve => { ready = resolve })
  const unregister = notes.retainTransferPreparation(() => { stopped = true; release() })
  const now = new Date().toISOString()
  const importing = notes.withImportedDocument({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: '', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: [] }, new Map(), async () => { ready(); await hold })
  await prepared
  await notes.dispose(); await importing; unregister()
  assert.equal(stopped, true)
  assert.throws(() => notes.retainTransferPreparation(() => {}), /stopped/)
})
