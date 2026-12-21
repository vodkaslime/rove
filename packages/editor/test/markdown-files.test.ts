import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { mergeSource, workspaceReference } from '../src/shared/source-files.js'
import { EditorState, Text } from '@codemirror/state'
import { history, undo, redo } from '@codemirror/commands'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'

const info: EditorInfo = { fileSync: true, name: 'markdown', workspaceId: 'markdown-files', root: '/workspace', maxBytes: 1048576,
  settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
function fixture(t: test.TestContext, autoSave = true) {
  const storage = new Map<string, string>(), files = new Map<string, { text: string; version: string }>(), writes: { path: string; text: string }[] = []
  let counter = 1, hold: ((path: string) => Promise<void>) | undefined
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const put = (path: string, text: string) => files.set(path, { text, version: String(++counter) })
  const request = (async (method, args) => {
    if (method === 'open') { const file = files.get(args!.path as string); if (!file) throw new Error('missing'); return { ...file, path: args!.path } }
    if (method === 'files.observe') return (args!.documents as { path: string; version: string }[]).map(row => ({ ...row, ...(!files.has(row.path) ? { error: 'The file is missing. Your editor content is retained.' } : files.get(row.path)!.version !== row.version ? { file: { ...files.get(row.path)! } } : {}) }))
    if (method === 'save') {
      const path = args!.path as string; await hold?.(path)
      const previous = files.get(path)
      if (previous ? previous.version !== args!.version : args!.version !== null) throw new Error('FS_STALE_VERSION')
      const text = args!.text as string; put(path, text); writes.push({ path, text }); return { version: files.get(path)!.version }
    }
    throw new Error(method)
  }) as Request
  const editor = new EditorController({ ...info, settings: { ...info.settings, value: { ...info.settings.value, autoSave } } }, request, () => {})
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const edit = (from: number, to: number, text: string) => editor.applyEdit({ ...editor.getSnapshot(), from, to, text })
  return { editor, files, writes, put, edit, storage, hold: (fn: typeof hold) => { hold = fn } }
}

test('Markdown source retains BOM, mixed line endings, frontmatter and unknown syntax through view changes and undo', async t => {
  const f = fixture(t, false), original = '\ufeff---\r\ncustom: [one, two]\n---\r\n# Heading\n\n[[unrecognized-reference]]\r\n<widget data-custom="kept" />\n'
  f.put('notes.md', original); await f.editor.open('notes.md')
  assert.equal(f.editor.getSnapshot().dirty, false)
  f.editor.setMarkdownMode('source'); f.editor.setMarkdownMode('live'); await f.editor.save()
  assert.equal(f.writes.length, 0); assert.equal(f.files.get('notes.md')!.text, original)
  const start = f.editor.getSnapshot().text.indexOf('Heading')
  f.edit(start, start + 7, 'Revised'); await f.editor.save()
  assert.equal(f.files.get('notes.md')!.text, original.replace('Heading', 'Revised'))
  f.editor.undo(); await f.editor.save(); assert.equal(f.files.get('notes.md')!.text, original)
  const all = f.editor.getSnapshot().text
  f.edit(0, all.length, 'Replacement\n'); await f.editor.save()
  f.editor.undo(); await f.editor.save(); assert.equal(f.files.get('notes.md')!.text, original)
})

test('new live notes start in the body while returning to an edited header preserves its caret and original bytes', async t => {
  const f = fixture(t, false), original = '\ufeff--- \r\ntitle: Kept\n... \r\n# Body\n'
  f.put('note.md', original); f.put('other.txt', 'Other')
  await f.editor.open('note.md')
  const opened = f.editor.getSnapshot()
  assert.equal(opened.from, normalizedSource(original).indexOf('# Body'))
  assert.equal(opened.to, opened.from)
  f.edit(opened.from, opened.to, 'Introduction\n\n'); await f.editor.save()
  assert.equal(f.files.get('note.md')!.text, original.replace('# Body', 'Introduction\r\n\r\n# Body'))
  f.editor.undo(); await f.editor.save(); assert.equal(f.files.get('note.md')!.text, original)
  f.editor.showMetadataSource()
  const header = f.editor.getSnapshot(); assert.ok(header.from < opened.from)
  await f.editor.open('other.txt'); await f.editor.open('note.md')
  assert.equal(f.editor.getSnapshot().from, header.from); assert.equal(f.editor.getSnapshot().markdownMode, 'source')
  assert.equal(f.files.get('note.md')!.text, original)
})

test('automatic source saves remain owned by each buffer while typing and switching during a write', async t => {
  const f = fixture(t), gate: { release?: () => void } = {}; let entered = false
  f.put('one.md', 'one\n'); f.put('two.txt', 'two\n')
  const pending = new Promise<void>(resolve => { gate.release = resolve })
  f.hold(async path => { if (path === 'one.md' && !entered) { entered = true; await pending } })
  await f.editor.open('one.md'); const first = f.editor.getSnapshot().documentId
  f.edit(0, 0, 'first ')
  for (let i = 0; i < 100 && !entered; i++) await pause(10)
  assert.equal(entered, true); assert.equal(f.editor.getSnapshot().saving, true)
  f.edit(0, 0, 'later ')
  await f.editor.open('two.txt'); f.edit(0, 0, 'second '); await f.editor.flushDocument(f.editor.getSnapshot().documentId)
  gate.release!(); await f.editor.flushDocument(first)
  assert.equal(f.files.get('one.md')!.text, 'later first one\n'); assert.equal(f.files.get('two.txt')!.text, 'second two\n')
  assert.equal(f.editor.getSnapshot().path, 'two.txt'); assert.equal(f.editor.getSnapshot().anyDirty, false)
  f.edit(0, 0, 'shutdown '); await f.editor.prepareStop()
  assert.equal(f.files.get('two.txt')!.text, 'shutdown second two\n')
})

test('clean outside updates preserve source undo and dirty updates require version-checked merging', async t => {
  const f = fixture(t, false), base = 'Alpha\nMiddle\nOmega\n'
  f.put('notes.md', base); await f.editor.open('notes.md'); f.edit(0, 5, 'Local'); await f.editor.save()
  f.put('notes.md', 'Local\nMiddle\nOutside\n'); await f.editor.observe()
  assert.equal(f.editor.getSnapshot().text, 'Local\nMiddle\nOutside\n')
  f.editor.undo(); assert.equal(f.editor.getSnapshot().text, 'Alpha\nMiddle\nOutside\n')
  // A body change mapped through the external replacement never restores old outside text.
  await f.editor.save(); f.edit(0, 5, 'Local again')
  f.put('notes.md', 'Alpha\nMiddle\nLast outside\n'); await f.editor.observe()
  assert.equal(f.editor.getSnapshot().conflict, true); await f.editor.save()
  assert.equal(f.files.get('notes.md')!.text, 'Alpha\nMiddle\nLast outside\n')
  const state = f.editor.getSnapshot()
  await f.editor.resolveExternal('merge', { documentId: state.documentId, revision: state.revision, version: state.external!.version })
  assert.equal(f.editor.getSnapshot().text, 'Local again\nMiddle\nLast outside\n')
  f.editor.undo(); assert.equal(f.editor.getSnapshot().text, 'Local again\nMiddle\nOutside\n')
  f.editor.redo(); await f.editor.save()
  assert.equal(f.files.get('notes.md')!.text, 'Local again\nMiddle\nLast outside\n')
})

test('overlapping source changes and stale comparisons preserve both versions without overwriting disk', async t => {
  const f = fixture(t, false)
  f.put('notes.md', 'base\n'); await f.editor.open('notes.md'); f.edit(0, 4, 'mine')
  f.put('notes.md', 'theirs\n'); await f.editor.observe()
  const state = f.editor.getSnapshot(), expected = { documentId: state.documentId, revision: state.revision, version: state.external!.version }
  await assert.rejects(f.editor.resolveExternal('merge', expected), /overlap/)
  f.put('notes.md', 'newer\n'); await assert.rejects(f.editor.resolveExternal('local', expected), /stale/)
  assert.equal(f.files.get('notes.md')!.text, 'newer\n'); assert.equal(f.editor.getSnapshot().text, 'mine\n')
  await f.editor.observe(); const next = f.editor.getSnapshot()
  await f.editor.resolveExternal('local', { documentId: next.documentId, revision: next.revision, version: next.external!.version }); await f.editor.save()
  assert.equal(f.files.get('notes.md')!.text, 'mine\n')
})

test('source undo preserves an outside newline-only rewrite', async t => {
  const f = fixture(t, false)
  f.put('notes.md', 'Alpha\r\nMiddle\n'); await f.editor.open('notes.md')
  f.edit(0, 5, 'Local'); await f.editor.save()
  f.put('notes.md', 'Local\nMiddle\n'); await f.editor.observe()
  f.editor.undo(); await f.editor.save()
  assert.equal(f.files.get('notes.md')!.text, 'Alpha\nMiddle\n')
  f.editor.redo(); await f.editor.save()
  assert.equal(f.files.get('notes.md')!.text, 'Local\nMiddle\n')
})

test('grouped keyboard deletion restores the exact original mixed line endings', () => {
  const original = 'A\r\nB\nC\r\nD\n'
  let state = EditorState.create({ doc: Text.of(normalizedSource(original).split('\n')), extensions: [sourceText(original), history()] })
  state = state.update({ changes: { from: 0, to: 2 }, userEvent: 'delete.backward' }).state
  state = state.update({ changes: { from: 0, to: 2 }, userEvent: 'delete.backward' }).state
  assert.equal(fileText(state), 'C\r\nD\n')
  assert.equal(undo({ state, dispatch: transaction => { state = transaction.state } }), true)
  assert.equal(fileText(state), original)
  assert.equal(redo({ state, dispatch: transaction => { state = transaction.state } }), true)
  assert.equal(fileText(state), 'C\r\nD\n')
})

test('failed automatic writes retain subsequent typing until explicit retry', async t => {
  const f = fixture(t)
  f.put('notes.md', 'Original\n'); await f.editor.open('notes.md')
  f.hold(async () => { throw new Error('No space left on device.') })
  f.edit(0, 0, 'First '); await f.editor.flushDocument(f.editor.getSnapshot().documentId)
  assert.equal(f.files.get('notes.md')!.text, 'Original\n')
  assert.equal(f.editor.getSnapshot().dirty, true); assert.equal(f.editor.getSnapshot().durable, true)
  assert.match(f.editor.getSnapshot().error, /No space/)
  f.edit(0, 0, 'Later '); f.hold(undefined)
  await f.editor.flushDocument(f.editor.getSnapshot().documentId)
  assert.equal(f.files.get('notes.md')!.text, 'Original\n')
  await f.editor.save()
  assert.equal(f.files.get('notes.md')!.text, 'Later First Original\n')
  assert.equal(f.editor.getSnapshot().error, ''); assert.equal(f.editor.getSnapshot().dirty, false)
})

test('source merge preserves terminators and local references stay workspace-relative', () => {
  assert.equal(mergeSource('a\r\nb\nc\r\n', 'A\r\nb\nc\r\n', 'a\r\nb\nC\r\n'), 'A\r\nb\nC\r\n')
  assert.equal(workspaceReference('docs/hello world.md', '../images/a%20b.svg#example'), 'images/a b.svg')
  for (const href of ['https://outside.invalid/pic.png', 'file:///tmp/private.png', '/etc/passwd', '//outside.invalid/pic.png', 'javascript:alert(1)']) assert.equal(workspaceReference('readme.md', href), undefined)
})

test('metadata uses file autosave, grouped undo, exact raw bytes and stale document guards', async t => {
  const f = fixture(t), original = '\ufeff---\r\ntitle: "Old" # retained\r\ntags: [one, two]\n---\r\n# Body\nUntouched\r\n'
  f.put('notes.md', original); f.put('other.md', '# Other\n'); await f.editor.open('notes.md')
  const before = f.editor.getSnapshot()
  f.editor.editMetadata(before, { type: 'set', key: 'title', value: 'New' }, 'title')
  f.editor.editMetadata(f.editor.getSnapshot(), { type: 'set', key: 'title', value: 'New title' }, 'title')
  assert.throws(() => f.editor.editMetadata(before, { type: 'remove', key: 'tags' }), /document changed/)
  await pause(550)
  assert.equal(f.files.get('notes.md')!.text, original.replace('"Old"', '"New title"'))
  f.editor.undo(); await f.editor.save(); assert.equal(f.files.get('notes.md')!.text, original)
  f.editor.redo(); await f.editor.save(); assert.equal(f.editor.metadata().properties.title, 'New title')
  f.editor.editMetadata(f.editor.getSnapshot(), { type: 'list-remove', key: 'tags', index: 0 })
  const pending = f.editor.getSnapshot(); await f.editor.open('other.md')
  assert.throws(() => f.editor.editMetadata(pending, { type: 'remove', key: 'title' }), /document changed/)
  await f.editor.flushDocument(pending.documentId)
  assert.equal(f.files.get('other.md')!.text, '# Other\n')
  await f.editor.open('notes.md'); assert.deepEqual(f.editor.metadata().tags, ['two'])
  f.editor.undo(); await f.editor.save(); assert.deepEqual(f.editor.metadata().tags, ['one', 'two'])
})

test('external frontmatter changes update controls and conflicts keep both exact versions', async t => {
  const f = fixture(t, false), original = '---\nstatus: draft\n---\n# Body\n'
  f.put('notes.md', original); await f.editor.open('notes.md')
  const first = f.editor.metadata(); assert.equal(first.properties.status, 'draft')
  f.put('notes.md', original.replace('draft', 'outside')); await f.editor.observe()
  assert.equal(f.editor.metadata().properties.status, 'outside')
  f.editor.editMetadata(f.editor.getSnapshot(), { type: 'set', key: 'status', value: 'local' })
  f.put('notes.md', original.replace('draft', 'new outside')); await f.editor.observe()
  assert.equal(f.editor.getSnapshot().conflict, true); assert.equal(f.editor.metadata().properties.status, 'local')
  await f.editor.save(); assert.equal(f.files.get('notes.md')!.text, original.replace('draft', 'new outside'))
  const state = f.editor.getSnapshot()
  await f.editor.resolveExternal('disk', { documentId: state.documentId, revision: state.revision, version: state.external!.version })
  assert.equal(f.editor.metadata().properties.status, 'new outside')
  f.editor.undo(); assert.equal(f.editor.metadata().properties.status, 'local')
  assert.equal(f.editor.recoveryDraft().text, original.replace('draft', '"local"'))
})
