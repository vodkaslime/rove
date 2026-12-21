import test from 'node:test'
import assert from 'node:assert/strict'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { TransactionSpec } from '@codemirror/state'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { markdownOutline, markdownStatistics } from '../src/shared/markdown-reading.js'
import { markdownAnchor } from '../src/shared/markdown-links.js'
import { textStatistics } from '../src/shared/document-statistics.js'
import { normalizedSource, replaceRawSource } from '../src/client/source-text.js'
import { captureSourceSelection } from '../src/client/source-selection.js'
import { markdownExtensionTarget } from '../src/client/editor-extension-target.js'
import { captureMarkdownTransfer } from '../src/client/content-transfer-target.js'

test('outline uses navigation identities and exact BOM/CRLF offsets, excluding metadata and code', () => {
  const raw = '\ufeff---\r\ntitle: hidden\r\n---\r\n# One **title**\r\n\r\n## One title\r\n\r\nSetext\r\n======\r\n\r\n> ### Nested ^identity\r\n\r\n```md\r\n# Not a heading\r\n```\r\n'
  const rows = markdownOutline(raw)
  assert.deepEqual(rows.map(row => [row.title, row.level, row.anchor]), [['One title', 1, 'one-title'], ['One title', 2, 'one-title-1'], ['Setext', 1, 'setext'], ['Nested', 3, 'nested']])
  assert.equal(raw.slice(rows[0]!.from, rows[0]!.to), '# One **title**')
  assert.equal(raw.slice(rows[2]!.from, rows[2]!.to), 'Setext\r\n======')
  assert.deepEqual(markdownOutline('No headings.\n'), [])
  const styled = '\ufeff# **Visible**\r\n\r\n## `Code`\r\n'
  assert.equal(markdownAnchor(styled, 'visible', true), styled.indexOf('Visible'))
  assert.equal(markdownAnchor(styled, 'code', true), styled.indexOf('Code'))
})

test('statistics count GFM text and Unicode without markup, destinations, properties or formula source', () => {
  const source = '---\ntitle: excluded\n---\n# Heading\n\nHello **bold** and [link](https://not-counted.example).\n\n| First | Second |\n| --- | --- |\n| One | ~~Two~~ |\n\n![A picture][asset]\n\n[asset]: media/name.png\n\n```js\nconst x = 1\n```\n\n$secret formula$\n\n<div>excluded</div>\n'
  const result = markdownStatistics(source)
  const expected = textStatistics('Heading\nHello bold and link.\nFirst\nSecond\nOne\nTwo\nA picture\nconst x = 1\n')
  assert.equal(result.words, expected.words)
  assert.equal(result.characters, expected.characters)
  assert.equal(result.attachments, 1)
  assert.equal(result.blocks, 6)
  assert.equal(markdownStatistics('👨‍👩‍👧‍👦 e\u0301 🇨🇳').characters, 5)
  assert.equal(markdownStatistics('你好世界', 'zh').words, textStatistics('你好世界', 'zh').words)
  assert.equal(markdownStatistics('Body ^identity\n\n[[note|Visible label]]').words, 3)
  assert.equal(markdownStatistics('![[picture.png|A picture]]').attachments, 1)
  assert.equal(markdownStatistics('![[picture.png|A picture]]').words, 2)
  assert.equal(markdownStatistics('![[picture.png|320x200]]').words, 0)
  assert.equal(markdownStatistics('![Section](other.md)').attachments, 0)
  assert.equal(markdownStatistics('![Section](other.md)').words, 0)
  assert.equal(markdownStatistics('\\[[literal]]').characters, '[[literal]]'.length)
  assert.equal(markdownStatistics('\\[[literal]] and [[note|A &amp; B]]').characters, '[[literal]] and A & B'.length)
})

function fixture(t: test.TestContext, autoSave = true, upload?: () => Promise<FileAttachmentRef>) {
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) } })
  const original = '\ufeff# Reading\r\n\r\nBody **text**.\r\n'
  let disk = { text: original, version: '1' }, writes = 0
  const info: EditorInfo = { name: 'reading', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1048576, fileSync: true,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineNumbers: false, lineWrapping: true, tabSize: 2, autoSave } } }
  const request = (async (method, args) => {
    if (method === 'open') return { path: args!.path, ...disk }
    if (method === 'files.observe') return (args!.documents as { path: string; version: string }[]).map(row => ({ ...row, ...(row.version === disk.version ? {} : { file: { ...disk } }) }))
    if (method === 'save') { assert.equal(args!.version, disk.version); disk = { text: args!.text as string, version: String(Number(disk.version) + 1) }; writes++; return { version: disk.version } }
    if (method === 'notes.importAsset') return { path: 'Notes/.assets/picture.png', name: 'picture.png', mediaType: 'image/png' }
    throw new Error(method)
  }) as Request
  const editors: EditorController[] = []
  const create = () => { const editor = new EditorController(info, request, () => {}, undefined, upload); editors.push(editor); return editor }
  t.after(async () => { for (const editor of editors) editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  return { create, original, disk: () => disk.text, writes: () => writes, outside: (text: string) => { disk = { text, version: String(Number(disk.version) + 1) } } }
}

test('reading is retained per file, does not consume undo, and refuses user and module mutations', async t => {
  const f = fixture(t, false), editor = f.create(); await editor.open('read.md')
  editor.setMarkdownMode('source')
  const original = editor.getSnapshot()
  editor.applyEdit({ ...original, from: original.text.length, to: original.text.length, text: 'Added.' })
  const before = editor.getSnapshot(), raw = editor.recoveryDraft().text
  editor.setReading(true)
  assert.equal(editor.getSnapshot().revision, before.revision)
  assert.equal(editor.recoveryDraft().text, raw)
  assert.equal(editor.getSnapshot().markdownMode, 'source')
  assert.equal(editor.undo(), false); assert.equal(editor.redo(), false)
  assert.throws(() => editor.applyEdit({ ...editor.getSnapshot(), text: 'blocked' }), /Switch to editing/)
  assert.throws(() => editor.insertMarkdownTable(), /Switch to editing/)
  assert.throws(() => editor.editMetadata(editor.getSnapshot(), { type: 'set', key: 'title', value: 'Blocked' }), /Switch to editing/)
  assert.throws(() => captureSourceSelection(editor), /changed/)
  assert.throws(() => captureMarkdownTransfer(editor), /changed/)
  assert.throws(() => markdownExtensionTarget(editor, 'transform', 'en', 'dark'), /changed/)
  assert.doesNotThrow(() => markdownExtensionTarget(editor, 'exporter', 'en', 'dark'))
  const internal = editor as unknown as { dispatch(spec: TransactionSpec): void }
  internal.dispatch({ changes: { from: 0, insert: 'blocked widget' }, userEvent: 'input' })
  internal.dispatch({ effects: replaceRawSource.of('blocked raw transform') })
  assert.equal(editor.recoveryDraft().text, raw)
  editor.revealMarkdown('reading'); assert.equal(editor.getSnapshot().from, 1)
  editor.setReading(false); editor.undo(); assert.equal(editor.recoveryDraft().text, f.original)
  editor.redo(); assert.equal(editor.recoveryDraft().text, raw)
  editor.setReading(true); await editor.open('other.md'); assert.equal(editor.getSnapshot().reading, false)
  await editor.open('read.md'); assert.equal(editor.getSnapshot().reading, true)
  editor.dispose(); const restored = f.create()
  assert.equal(restored.getSnapshot().reading, true); assert.equal(restored.getSnapshot().markdownMode, 'source')
  assert.equal(restored.recoveryDraft().text, raw); assert.equal(f.writes(), 0)
})

test('pending autosave and external updates retain their owners while reading', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('read.md')
  const state = editor.getSnapshot(); editor.applyEdit({ ...state, from: state.text.length, to: state.text.length, text: 'Saved before reading.' })
  editor.setReading(true); await editor.flushAll()
  assert.equal(f.disk(), f.original + 'Saved before reading.')
  assert.equal(editor.getSnapshot().dirty, false)
  const outside = f.original + 'Outside change.'; f.outside(outside); await editor.observe()
  assert.equal(editor.getSnapshot().text, normalizedSource(outside)); assert.equal(editor.getSnapshot().reading, true)
  assert.equal(editor.getSnapshot().dirty, false)
  await editor.open('read.md', false, true)
  assert.equal(editor.getSnapshot().reading, true)
  assert.equal(editor.recoveryDraft().text, outside)
})

test('an admitted attachment finishes in reading mode while new imports are refused', async t => {
  let finish!: (value: FileAttachmentRef) => void
  const f = fixture(t, true, () => new Promise(resolve => { finish = resolve })), editor = f.create(); await editor.open('read.md')
  editor.attachFiles([new File(['png'], 'picture.png', { type: 'image/png' })])
  await new Promise(resolve => setTimeout(resolve, 0))
  editor.setReading(true)
  assert.throws(() => editor.attachFiles([new File(['x'], 'another.png')]), /Switch to editing/)
  finish({ attachmentId: 'sha256:' + 'a'.repeat(64), name: 'picture.png', bytes: 3 } as FileAttachmentRef)
  for (let attempt = 0; attempt < 100 && editor.hasAttachmentImports(); attempt++) await new Promise(resolve => setTimeout(resolve, 5))
  assert.equal(editor.hasAttachmentImports(), false)
  assert.match(editor.getSnapshot().text, /picture\.png/)
  await editor.flushAll(); assert.match(f.disk(), /picture\.png/)
  assert.equal(editor.getSnapshot().reading, true)
})
