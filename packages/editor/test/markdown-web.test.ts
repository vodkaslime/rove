import test from 'node:test'
import assert from 'node:assert/strict'
import { markdownWebCards, markdownWebSource, markdownWebTarget, parseMarkdownWebCard, type MarkdownWebDetails } from '../src/shared/markdown-web.js'
import { markdownSummary } from '../src/shared/markdown-library.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
const details: MarkdownWebDetails = { href: 'https://example.test/page?a=1&b=2', title: 'A <useful> "page"', description: 'Offline details\nSecond line & more.', siteName: 'Example', display: 'bookmark' }

test('portable web cards round-trip inert metadata and readable content without remote resources', () => {
  const source = markdownWebSource(details)
  assert.deepEqual(parseMarkdownWebCard(source), details)
  assert.deepEqual(parseMarkdownWebCard(source.replace(/\n/g, '\r\n')), details)
  assert.doesNotMatch(source, /<script|<iframe|<img/)
  assert.match(source, /&lt;useful&gt;/)
  assert.deepEqual(markdownWebCards('# Links\n\n' + source + '\n\nText')[0]!.details, details)
  const summary = markdownSummary('links.md', '# Links\n\n' + source)
  assert.match(summary.excerpt, /A <useful> "page"/); assert.match(summary.excerpt, /Offline details/)
})
test('unknown, malformed and unsafe cards remain source, including examples in fences and nested HTML', () => {
  const source = markdownWebSource(details)
  for (const unsafe of [source.replace('<figure ', '<figure onclick="alert(1)" '), source.replace('<p><a', '<p><script>bad()</script><a'), source.replace('data-href=', 'data-future="yes" data-href='), source.replace('</figure>', ''), source.replace('data-title=', 'data-title="duplicate" data-title='), source.replace('A &lt;useful&gt;', 'Different displayed text'), source.replaceAll('https://example.test/page?a=1&amp;b=2', 'javascript:alert(1)'), '<div>' + source + '</div>']) assert.equal(parseMarkdownWebCard(unsafe), undefined)
  assert.deepEqual(markdownWebCards('```html\n' + source + '\n```'), [])
  assert.deepEqual(markdownWebCards('> ' + source.split('\n').join('\n> '))[0]!.details, details)
  assert.throws(() => markdownWebSource({ ...details, display: 'embed' }), /YouTube and Vimeo/)
  assert.equal(parseMarkdownWebCard(markdownWebSource({ ...details, href: 'https://vimeo.com/12345', display: 'embed' }))!.display, 'embed')
})
test('authoring targets only empty paragraphs, standalone web URLs/links and intact cards', () => {
  const source = '# Links\n\n[Read this](https://example.test/page)\n\n'
  const target = markdownWebTarget(source, 15, 15)
  assert.equal(target.details.href, 'https://example.test/page'); assert.equal(target.details.title, 'Read this')
  assert.equal(markdownWebTarget(source, source.length, source.length).details.href, '')
  assert.equal(markdownWebTarget('https://example.test/page', 3, 3).details.href, 'https://example.test/page')
  for (const [text, at] of [['Some prose [link](https://example.test)', 8], ['```\n\n```', 4], ['---\ntitle: page\n\n---\n', 16], ['# A heading', 3], ['<script>\n\n</script>', 9]] as const) assert.throws(() => markdownWebTarget(text, at, at))
  assert.equal(markdownWebTarget(markdownWebSource(details), 1, 1).existing, true)
})
function fixture(t: test.TestContext, source = '\ufeff# Links\r\n\nhttps://example.test/page\r\n\nUnchanged tail.\n') {
  const file = { text: source, version: '1' }, storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const info: EditorInfo = { fileSync: true, name: 'web-cards', workspaceId: 'web-cards', root: '/workspace', maxBytes: 1048576, settings: { revision: 0, writable: true, value: { autoSave: false, fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  let savingFails = false, writes = 0
  const request = (async (method, args) => {
    if (method === 'files.observe') return []
    if (method === 'open') return { ...file, path: 'links.md' }
    if (method === 'save') { if (savingFails) throw new Error('Write denied'); assert.equal(args?.version, file.version); file.text = String(args?.text); file.version = String(Number(file.version) + 1); writes++; return { version: file.version } }
    throw new Error(method)
  }) as Request
  const all: EditorController[] = [], create = () => { const editor = new EditorController(info, request, () => {}); all.push(editor); return editor }
  const capture = (editor: EditorController) => editor.captureMarkdownWeb(editor.getSnapshot().text.indexOf('https://'))
  t.after(() => { for (const editor of all) if (editor.getSnapshot().active) editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  return { file, create, capture, writes: () => writes, fail: (value = true) => { savingFails = value } }
}
test('converting and updating cards retain exact BOM and mixed file slices with original manual-save and complete undo', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('links.md'); const original = f.file.text
  const from = editor.getSnapshot().text.indexOf('https://'), to = from + 'https://example.test/page'.length
  ;(editor as unknown as { dispatch(spec: unknown): void }).dispatch({ selection: { anchor: from, head: to } })
  await editor.applyMarkdownWeb(f.capture(editor), details)
  const created = editor.recoveryDraft().text
  const createdCaret = editor.getSnapshot().from
  assert.equal(created, original.replace('https://example.test/page', markdownWebSource(details).replace(/\n/g, '\r\n')))
  assert.equal(f.writes(), 0); assert.equal(f.file.text, original)
  editor.undo(); assert.equal(editor.recoveryDraft().text, original)
  editor.redo(); assert.equal(editor.recoveryDraft().text, created)
  assert.equal(editor.getSnapshot().from, createdCaret); assert.equal(editor.getSnapshot().to, createdCaret)
  const card = markdownWebCards(editor.getSnapshot().text)[0]!
  await editor.applyMarkdownWeb(editor.captureMarkdownWeb(card.from), { ...details, title: 'Edited title' })
  const edited = editor.recoveryDraft().text
  const caret = editor.getSnapshot().from
  editor.undo(); assert.equal(editor.recoveryDraft().text, created)
  editor.undo(); assert.equal(editor.recoveryDraft().text, original)
  editor.redo(); editor.redo(); assert.equal(editor.recoveryDraft().text, edited)
  assert.equal(editor.getSnapshot().from, caret); assert.equal(editor.getSnapshot().to, caret)
  await editor.save(); assert.equal(f.file.text, edited)
})
test('insertion keeps block boundaries and original private recovery survives restart and a failed file save', async t => {
  const f = fixture(t, '# Links\n\n'), editor = f.create(); await editor.open('links.md')
  await editor.applyMarkdownWeb(editor.captureMarkdownWeb(editor.getSnapshot().text.length), details)
  const updated = editor.recoveryDraft().text; assert.equal(markdownWebCards(updated).length, 1)
  f.fail(); await editor.save(); assert.equal(f.file.text, '# Links\n\n'); assert.match(editor.getSnapshot().error, /Write denied/)
  editor.dispose(); const restored = f.create(); assert.equal(restored.recoveryDraft().text, updated)
  f.fail(false); await restored.save(); assert.equal(f.file.text, updated)
})
test('stale drafts, disk versions, read-only presentation and inactive panes refuse card updates', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('links.md'); let capture = f.capture(editor)
  f.file.version = 'outside'; await assert.rejects(editor.applyMarkdownWeb(capture, details), /document changed/); f.file.version = '1'
  editor.setReading(true); await assert.rejects(editor.applyMarkdownWeb(capture, details), /Switch to editing/); editor.setReading(false)
  capture = f.capture(editor); editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: 'Other writing\n' })
  await assert.rejects(editor.applyMarkdownWeb(capture, details), /document changed/)
  editor.prepareSourcePane(0); editor.activateSourcePane(0); capture = f.capture(editor)
  editor.prepareSourcePane(1, editor.getSnapshot().documentId); editor.activateSourcePane(1)
  await assert.rejects(editor.applyMarkdownWeb(capture, details), /card changed/)
  await editor.applyMarkdownWeb(f.capture(editor), details); assert.equal(markdownWebCards(editor.getSnapshot().text).length, 1)
})

test('slash web replacement targets its captured request through exact undo and redo', async t => {
  const original = '\ufeff# Content insertion\r\n\nOriginal paragraph.\r\n\n\r\n\r\n[External link](<https://example.com/>)\r\n\r\n/web'
  const f = fixture(t, original), editor = f.create(); await editor.open('links.md')
  const from = editor.getSnapshot().text.indexOf('/web'), replace = { from, to: from + 4, text: '/web' }
  const capture = editor.captureMarkdownWeb(undefined, replace)
  assert.deepEqual([capture.target.from, capture.target.to], [from, from + 4])
  await editor.applyMarkdownWeb(capture, details)
  const inserted = editor.recoveryDraft().text
  assert.equal(inserted, original.replace('/web', markdownWebSource(details).replaceAll('\n', '\r\n') + '\r\n\r\n'))
  editor.undo(); assert.equal(editor.recoveryDraft().text, original)
  editor.redo(); assert.equal(editor.recoveryDraft().text, inserted)
})
