import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { languageSupport } from '../src/client/languages.js'
import { MarkdownMediaIndex } from '../src/client/markdown-media-index.js'
import { markdownTables } from '../src/client/markdown-tables.js'
import { markdownReferenceAt } from '../src/client/markdown-link-tools.js'
import { EditorController, type EditorInfo, type Request, type MissingMarkdownLink } from '../src/client/controller.js'

const state = (doc: string) => EditorState.create({ doc, extensions: languageSupport('Notes/writing.md', 'markdown') })
const links = (source: EditorState, index = new MarkdownMediaIndex('Notes/writing.md')) => markdownTables(source).flatMap(table => index.tableLinks(source, table.from, table.to))
test('visual table links retain rich labels, global definitions, aliases and linked media source ranges', () => {
  const source = '# Before\n\n> | Links | Other |\n> | --- | --- |\n> | [**Rich** words][ref] [[target\\|*Note alias*]] [![Thumbnail](image.png)](target.md) | `[[literal]]` <a href="bad.md">HTML</a> |\n\n[ref]: target.md#heading\n'
  const current = state(source), index = new MarkdownMediaIndex('Notes/writing.md'), result = links(current, index)
  assert.deepEqual(result.map(link => link.href), ['target.md#heading', 'target', 'target.md'])
  assert.deepEqual(result.map(link => source.slice(link.labelFrom, link.labelTo)), ['**Rich** words', '*Note alias*', '![Thumbnail](image.png)'])
  for (const link of result) {
    assert.equal(source.slice(link.from, link.to), link.sourceText)
    assert.equal(markdownReferenceAt(source, link.from)?.href, link.href)
  }
  const table = markdownTables(current)[0]!, media = index.table(current, table.from, table.to)
  assert.equal(media.length, 1); assert.equal(media[0]!.path, 'Notes/image.png')
  assert.ok(media[0]!.from >= result[2]!.labelFrom && media[0]!.to <= result[2]!.labelTo)
  const at = source.lastIndexOf('target.md#heading'), updated = current.update({ changes: { from: at, to: at + 17, insert: 'other.md' } }).state
  assert.equal(links(updated, index)[0]!.href, 'other.md')
  const moved = updated.update({ changes: { from: 0, insert: 'Another paragraph.\n\n' } }).state
  for (const link of links(moved, index)) assert.equal(moved.doc.sliceString(link.from, link.to), link.sourceText)
})

test('private links share original routing without writing the body and reject stale navigation or note creation', async t => {
  const storage = new Map<string, string>(), original = '# Original\n\nA paragraph.\n', files = new Map([['writing.md', original], ['notes.txt', 'Linked file.']])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  let resolve: (() => void) | undefined, missing = false, writes = 0
  const requests: string[] = [], failures: string[] = [], web: string[] = [], destinations: string[] = []
  let captured: MissingMarkdownLink | undefined
  const request = (async (method, args) => {
    requests.push(method)
    if (method === 'files.observe') return []
    if (method === 'open') return { path: args!.path, text: files.get(String(args!.path)), version: '1' }
    if (method === 'save') { writes++; return { version: '2' } }
    if (method === 'library.previewLink') {
      await new Promise<void>(done => { resolve = done })
      return missing ? { kind: 'missing', path: 'new.md' } : { kind: 'existing', target: { documentId: 'target', summary: { id: 'target', path: 'target.md', title: 'Target' } } }
    }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { name: 'table-links', workspaceId: 'table-links', root: '/workspace', maxBytes: 1048576, fileSync: true,
    settings: { revision: 0, writable: true, value: { autoSave: false, fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  const editor = new EditorController(info, request, () => {})
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  editor.navigateLinks(async target => { destinations.push(target.summary.path) }, (error, value) => { failures.push(error); captured = value }, href => web.push(href))
  await editor.open('writing.md')
  ;(editor as unknown as { dispatch(spec: unknown): void }).dispatch({ selection: { anchor: original.indexOf('A paragraph.'), head: original.indexOf('A paragraph.') + 12 } })
  const initial = editor.beginMarkdownComment(editor.getSnapshot().documentId, 0, { body: [{ id: crypto.randomUUID(), type: 'paragraph', content: [] }] })
  let draft = editor.keepMarkdownCommentDraft({ ...initial, replacement: '[Web](https://example.org/) [Note](target.md)' }, initial)
  await editor.followMarkdownSuggestionLink(draft, 2)
  assert.deepEqual(web, ['https://example.org/']); assert.equal(editor.getSnapshot().text, original); assert.equal(writes, 0)
  let work = editor.followMarkdownSuggestionLink(draft, draft.replacement!.indexOf('[Note]'))
  assert.ok(resolve); resolve(); await work; assert.deepEqual(destinations, ['target.md'])
  work = editor.followMarkdownSuggestionLink(draft, draft.replacement!.indexOf('[Note]'))
  const stale = draft; draft = editor.keepMarkdownCommentDraft({ ...draft, replacement: '[Changed](new.md)' }, draft)
  resolve!(); await work; assert.deepEqual(destinations, ['target.md']); assert.match(failures.at(-1)!, /document changed/)
  await editor.followMarkdownSuggestionLink(stale, 2); assert.deepEqual(web, ['https://example.org/'])
  missing = true; work = editor.followMarkdownSuggestionLink(draft, 2); resolve!(); await work; assert.ok(captured?.suggestion)
  const previous = captured!
  draft = editor.keepMarkdownCommentDraft({ ...draft, replacement: '[File](notes.txt)' }, draft)
  await assert.rejects(editor.createMissingMarkdown(previous), /document changed/)
  await editor.followMarkdownSuggestionLink(draft, 2)
  assert.equal(editor.getSnapshot().path, 'notes.txt'); assert.equal(editor.getSnapshot().text, 'Linked file.')
  assert.equal(editor.markdownCommentDraft(draft.documentId, 0), draft); assert.equal(writes, 0)
  assert.ok(!requests.includes('library.createLinkedMarkdown'))
})
