import test from 'node:test'
import assert from 'node:assert/strict'
import { captureMarkdownPassage, readMarkdownComments, resolveMarkdownPassage, validateMarkdownCommentDraft, writeMarkdownComments, withoutMarkdownComments, type MarkdownComments } from '../src/shared/markdown-comments.js'
import { captureMarkdownFragment, copyMarkdownContent } from '../src/shared/markdown-reuse.js'
import { markdownSummary } from '../src/shared/markdown-library.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import type { DocumentBlock } from '../src/shared/document.js'

const body = (text: string): DocumentBlock[] => [{ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text, styles: { bold: true } }] }]
const author = crypto.randomUUID(), time = '2026-12-15T12:00:00.000Z'
function threads(source: string, quote: string, text = 'A useful comment'): MarkdownComments {
  const id = crypto.randomUUID(), commentId = crypto.randomUUID(), from = source.replace(/\r\n/g, '\n').indexOf(quote)
  return { [id]: { id, createdAt: time, initialCommentId: commentId, quote, passage: captureMarkdownPassage(source, from, from + quote.length),
    comments: { [commentId]: { id: commentId, userId: author, createdAt: time, updatedAt: time, body: body(text) } } } }
}
test('ordinary Markdown carries validated escaped discussions without changing original BOM or mixed body bytes', () => {
  const source = '\ufeff---\r\ntags: [writing]\n---\r\n# A note\n\nA useful passage.\r\n'
  const original = threads(source, 'useful', '--> <script>alert(1)</script> & <!--'), posted = writeMarkdownComments(source, original)
  assert.equal(posted.slice(0, source.length), source)
  const parsed = readMarkdownComments(posted)
  assert.equal(parsed.warning, undefined); assert.deepEqual(parsed.threads, original)
  assert.equal((posted.match(/-->/g) ?? []).length, 1)
  const changed = structuredClone(parsed.threads), thread = Object.values(changed)[0]!
  thread.resolution = { resolved: true, at: time, by: author }
  const resolved = writeMarkdownComments(posted, changed)
  assert.equal(resolved.slice(0, parsed.region!.from), posted.slice(0, parsed.region!.from))
  assert.equal(resolved.endsWith(posted.slice(parsed.region!.to)), true)
  assert.doesNotMatch(markdownSummary('Notes/a.md', posted).excerpt, /useful comment|alert\(1\)/)
})
test('the maintained parser ignores fenced examples and rejects broken, duplicated and future records without mutation', () => {
  const posted = writeMarkdownComments('Body', threads('Body', 'Body'))
  assert.deepEqual(readMarkdownComments('```markdown\n' + posted + '\n```').threads, {})
  assert.deepEqual(readMarkdownComments('`<!-- rove:discussions:v1 -->`').threads, {})
  for (const broken of [posted.replace('discussions:v1', 'discussions:v2'), posted + '\n' + posted, posted.replace('"threads": {', '"threads": [')]) {
    assert.ok(readMarkdownComments(broken).warning)
    assert.throws(() => writeMarkdownComments(broken, {}), /invalid or unsupported/)
    assert.throws(() => withoutMarkdownComments(broken), /invalid or unsupported/)
  }
})
test('context anchors relocate after distant edits and refuse changed or ambiguous passages', () => {
  const source = 'Prefix\n' + 'a'.repeat(80) + '\nA useful passage.\n' + 'z'.repeat(80)
  const selected = captureMarkdownPassage(source, source.indexOf('useful'), source.indexOf('useful') + 6)
  assert.equal(resolveMarkdownPassage('New introduction\n' + source, selected)?.from, source.indexOf('useful') + 17)
  assert.equal(resolveMarkdownPassage(source.replace('useful', 'changed'), selected), undefined)
  assert.equal(resolveMarkdownPassage(source + '\n' + source, selected), undefined)
  const last = captureMarkdownPassage('Final text', 6, 10), annotated = writeMarkdownComments('Final text', threads('Final text', 'text'))
  assert.deepEqual(resolveMarkdownPassage(annotated, last), { from: 6, to: 10 })
  const region = readMarkdownComments(annotated).region!
  assert.throws(() => captureMarkdownPassage(annotated, region.from, region.to), /Select text/)
})
test('templates and fragments omit discussions and reject partial metadata selection', () => {
  const source = writeMarkdownComments('# Body\n\nUseful prose.\n', threads('# Body\n\nUseful prose.\n', 'prose'))
  assert.doesNotMatch(copyMarkdownContent(source, 'a.md', 'b.md', []), /rove:discussions/)
  assert.doesNotMatch(captureMarkdownFragment(source, 0, source.length), /rove:discussions/)
  const region = readMarkdownComments(source).region!
  assert.throws(() => captureMarkdownFragment(source, 0, region.from + 12), /complete discussion record/)
  assert.equal(readMarkdownComments(source).warning, undefined)
})
function fixture(t: test.TestContext, original = '\ufeff# Notes\r\n\nA useful passage.\r\n') {
  const storage = new Map<string, string>(), files = new Map([['a.md', { text: original, version: '1' }], ['b.md', { text: 'Other prose.', version: '1' }]])
  let denied = false, writes = 0
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, text: string) => { if (!denied) storage.set(key, text) } } })
  const info: EditorInfo = { fileSync: true, name: 'comments', workspaceId: 'comments', root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { autoSave: false, fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  const request = (async (method, args) => {
    if (method === 'files.observe') return []
    const path = String(args?.path), current = files.get(path)!
    if (method === 'open') return { ...current, path }
    if (method === 'save') {
      assert.equal(args?.version, current.version)
      current.text = String(args?.text); current.version = String(Number(current.version) + 1); writes++; return { version: current.version }
    }
    throw new Error(method)
  }) as Request
  const controllers: EditorController[] = []
  const create = () => { const value = new EditorController(info, request, () => {}); controllers.push(value); return value }
  t.after(() => { for (const value of controllers) if (value.getSnapshot().active) value.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const select = (editor: EditorController, quote = 'useful') => {
    const from = editor.getSnapshot().text.indexOf(quote)
    ;(editor as unknown as { dispatch(spec: unknown): void }).dispatch({ selection: { anchor: from, head: from + quote.length } })
  }
  return { create, select, files, storage, deny: () => { denied = true }, writes: () => writes }
}
test('private rich drafts recover in the original Store and posted comments use exact raw-source undo and manual saving', async t => {
  const f = fixture(t); let editor = f.create(); await editor.open('a.md'); f.select(editor)
  const original = f.files.get('a.md')!.text, id = editor.getSnapshot().documentId
  let draft = editor.beginMarkdownComment(id, 0, { body: body('Private writing') })
  assert.equal(editor.getSnapshot().dirty, false); assert.equal(editor.getSnapshot().anyDirty, true); assert.equal(editor.getSnapshot().durable, true)
  assert.equal(f.files.get('a.md')!.text, original); assert.equal(editor.closeDocument(id), false)
  editor.dispose(); editor = f.create(); draft = editor.markdownCommentDraft(id, 0)!
  assert.deepEqual(draft.body[0]!.content, body('Private writing')[0]!.content)
  await editor.postMarkdownComment(draft, author)
  assert.equal(editor.markdownCommentDraft(id, 0), undefined); assert.equal(f.writes(), 0)
  const posted = editor.recoveryDraft().text
  assert.equal(posted.slice(0, original.length), original); assert.equal(Object.keys(readMarkdownComments(posted).threads).length, 1)
  editor.undo(); assert.equal(editor.recoveryDraft().text, original)
  editor.redo(); assert.equal(editor.recoveryDraft().text, posted)
  await editor.save(); assert.equal(f.files.get('a.md')!.text, posted); assert.equal(editor.getSnapshot().dirty, false)
})
test('replies, guarded edits, resolution and deletion share the existing file history', async t => {
  const f = fixture(t); const editor = f.create(); await editor.open('a.md'); f.select(editor)
  const id = editor.getSnapshot().documentId
  await editor.postMarkdownComment(editor.beginMarkdownComment(id, 0, { body: body('First') }), author)
  let thread = Object.values(readMarkdownComments(editor.getSnapshot().text).threads)[0]!
  await editor.postMarkdownComment(editor.beginMarkdownComment(id, 0, { threadId: thread.id, body: body('Reply') }), author)
  const replied = editor.recoveryDraft().text
  thread = readMarkdownComments(replied).threads[thread.id]!
  assert.equal(Object.keys(thread.comments).length, 2)
  const comment = Object.values(thread.comments)[0]!
  await editor.postMarkdownComment(editor.beginMarkdownComment(id, 0, { threadId: thread.id, body: body('Edited'), edit: { id: comment.id, updatedAt: comment.updatedAt, body: comment.body! } }), author)
  editor.undo(); assert.equal(editor.recoveryDraft().text, replied)
  await editor.changeMarkdownDiscussion(id, 0, thread.id, 'resolve', author)
  assert.equal(readMarkdownComments(editor.getSnapshot().text).threads[thread.id]!.resolution?.resolved, true)
  editor.undo(); assert.equal(editor.recoveryDraft().text, replied)
  await editor.changeMarkdownDiscussion(id, 0, thread.id, 'delete', author, comment.id)
  assert.equal(readMarkdownComments(editor.getSnapshot().text).threads[thread.id]!.comments[comment.id]!.body, undefined)
  editor.undo(); assert.equal(editor.recoveryDraft().text, replied)
})
test('changed passages, outside file versions, reading and withdrawn panes retain private input without posting', async t => {
  const f = fixture(t); const editor = f.create(); await editor.open('a.md'); f.select(editor)
  const id = editor.getSnapshot().documentId, draft = editor.beginMarkdownComment(id, 0, { body: body('Keep me') })
  const target = editor.getSnapshot(); editor.applyEdit({ ...target, text: 'changed' })
  await assert.rejects(editor.postMarkdownComment(draft, author), /selected passage changed/)
  f.select(editor, 'changed'); const retargeted = editor.retargetMarkdownComment(draft)
  assert.equal(retargeted.passage!.text, 'changed')
  f.files.get('a.md')!.version = 'outside'
  await assert.rejects(editor.postMarkdownComment(retargeted, author), /document changed/)
  f.files.get('a.md')!.version = '1'; editor.setReading(true)
  await assert.rejects(editor.postMarkdownComment(retargeted, author), /Switch to editing/)
  editor.setReading(false); await editor.open('b.md')
  await assert.rejects(editor.postMarkdownComment(retargeted, author), /not available/)
  assert.equal(editor.markdownCommentDraft(id, 0), retargeted)
  editor.dispose(); await assert.rejects(editor.postMarkdownComment(retargeted, author), /no longer enabled/)
})
test('source panes retain independent private drafts and denied recovery storage makes pending input undurable', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md'); editor.prepareSourcePane(0); editor.activateSourcePane(0); f.select(editor)
  const id = editor.getSnapshot().documentId, left = editor.beginMarkdownComment(id, 0, { body: body('Left') })
  editor.prepareSourcePane(1, id); editor.activateSourcePane(1); f.select(editor, 'passage')
  const right = editor.beginMarkdownComment(id, 1, { body: body('Right') })
  assert.equal(editor.markdownCommentDraft(id, 0), left); assert.equal(editor.markdownCommentDraft(id, 1), right)
  assert.throws(() => editor.keepMarkdownCommentDraft({ ...left, body: body('Wrong pane') }, left), /not available/)
  f.deny(); const latest = editor.keepMarkdownCommentDraft({ ...right, body: body('Still retained') }, right)
  assert.equal(editor.getSnapshot().anyDirty, true); assert.equal(editor.getSnapshot().durable, false)
  assert.throws(() => editor.keepMarkdownCommentDraft({ ...right, body: body('Stale') }, right), /comment changed/)
  assert.equal(editor.markdownCommentDraft(id, 1), latest)
  const restored = editor.recoveryDraft(); editor.dispose()
  const fresh = f.create(); assert.equal(fresh.markdownCommentDraft(id, 0)!.passage!.text, 'useful')
  assert.equal((restored.commentDrafts!['1']!.body[0]!.content as { text: string }[])[0]!.text, 'Still retained')
  assert.throws(() => validateMarkdownCommentDraft({ ...left, slot: 2 }), /invalid/)
})

test('posting refuses unfinished fenced and HTML containers that would hide the record from ordinary Markdown parsing', () => {
  for (const source of ['Body\n\n```js\nunclosed()', 'Body\n\n<script>\nunclosed()']) {
    assert.throws(() => writeMarkdownComments(source, threads(source, 'Body')), /unfinished Markdown/)
  }
})

test('continuing a withdrawn pane draft moves its original ownership atomically and refuses a visible peer or occupied composer', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md'); editor.prepareSourcePane(0); editor.activateSourcePane(0)
  editor.prepareSourcePane(1); editor.activateSourcePane(1); f.select(editor)
  const id = editor.getSnapshot().documentId, draft = editor.beginMarkdownComment(id, 1, { body: body('Retained in the other pane') })
  editor.activateSourcePane(0)
  const pane = (editor as unknown as { sourcePanes: Map<number, { view?: unknown }> }).sourcePanes.get(1)!
  pane.view = {}
  assert.equal(editor.otherMarkdownCommentDraft(id, 0), undefined)
  assert.throws(() => editor.continueMarkdownCommentDraft(draft, 0), /Finish or discard/)
  pane.view = undefined
  assert.equal(editor.otherMarkdownCommentDraft(id, 0), draft)
  const resumed = editor.continueMarkdownCommentDraft(draft, 0)
  assert.equal(editor.markdownCommentDraft(id, 1), undefined); assert.equal(editor.markdownCommentDraft(id, 0), resumed)
  assert.deepEqual(resumed.body, draft.body); assert.deepEqual(resumed.passage, draft.passage); assert.equal(editor.getSnapshot().durable, true)
  assert.throws(() => editor.continueMarkdownCommentDraft(draft, 0), /Finish or discard/)
  assert.equal(f.files.get('a.md')!.text.includes('Retained in the other pane'), false)
})

test('an empty unnamed source buffer still retains its private discussion when opening a different file', async t => {
  const f = fixture(t), editor = f.create(), settings = editor.getSnapshot().settings
  editor.adoptSettings({ ...settings, revision: settings.revision + 1, value: { ...settings.value, language: 'markdown' } })
  editor.applyEdit({ ...editor.getSnapshot(), text: 'Selected prose' }); f.select(editor, 'Selected')
  const id = editor.getSnapshot().documentId, draft = editor.beginMarkdownComment(id, 0, { body: body('Keep the private draft after undo') })
  editor.undo(); assert.equal(editor.getSnapshot().dirty, false); assert.equal(editor.getSnapshot().text, '')
  await editor.open('a.md')
  assert.equal(editor.markdownCommentDraft(id, 0), draft); assert.equal(editor.getSnapshot().documents.length, 2)
})
