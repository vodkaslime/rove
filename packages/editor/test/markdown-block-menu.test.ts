import test from 'node:test'
import assert from 'node:assert/strict'
import { CompletionContext } from '@codemirror/autocomplete'
import { EditorSelection, EditorState, Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { history, redo, undo } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { languageSupport } from '../src/client/languages.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { markdownBlockCompletion, markdownBlockRequest, markdownBlockTransaction } from '../src/client/markdown-block-menu.js'
import { frontmatterRegion } from '../src/shared/markdown-metadata.js'
import { en } from '../../runtime/src/i18n/en.js'
import { zh } from '../../runtime/src/i18n/zh.js'

function create(source: string, at = normalizedSource(source).length) {
  return EditorState.create({ doc: Text.of(normalizedSource(source).split('\n')), selection: { anchor: at },
    extensions: [languageSupport('note.md', 'auto'), sourceText(source), history()] })
}
function insert(current: EditorState, id: string) {
  const request = markdownBlockRequest(current); assert.ok(request)
  const transaction = markdownBlockTransaction(current, id, request.slash, request.query); assert.ok(transaction)
  return current.update(transaction).state
}

for (const [id, source, node] of [
  ['h1', '# ', 'ATXHeading1'], ['h2', '## ', 'ATXHeading2'], ['h3', '### ', 'ATXHeading3'],
  ['h4', '#### ', 'ATXHeading4'], ['h5', '##### ', 'ATXHeading5'], ['h6', '###### ', 'ATXHeading6'],
  ['bullet', '- ', 'BulletList'], ['number', '1. ', 'OrderedList'], ['check', '- [ ] ', 'BulletList'],
  ['quote', '> ', 'Blockquote'], ['divider', '***', 'HorizontalRule'], ['code', '```\n\n```', 'FencedCode'],
  ['table', '|   |   |\n| --- | --- |\n|   |   |', 'Table'], ['math', '$$\n\n$$', 'Paragraph'],
  ['mermaid', '```mermaid\nflowchart LR\n  A --> B\n```', 'FencedCode'],
]) test(`${id} inserts portable source in one reversible history step`, () => {
  const original = '\ufeff# Before\r\n\n/anything\r\n\nAfter.\n', at = normalizedSource(original).indexOf('/anything') + 9
  let state = insert(create(original, at), id!)
  assert.equal(fileText(state), original.replace('/anything', () => source!.replaceAll('\n', '\r\n')))
  const tree = ensureSyntaxTree(state, state.doc.length, 2000)!; assert.ok(tree.toString().includes(node!))
  const after = fileText(state)
  assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } }))
  assert.equal(fileText(state), original); assert.equal(state.selection.main.head, at)
  assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } }))
  assert.equal(fileText(state), after)
})

test('separates adjacent paragraphs, keeps the BOM and never creates YAML accidentally', () => {
  assert.equal(fileText(insert(create('Before\n/quote\nAfter', 13), 'quote')), 'Before\n\n> \n\nAfter')
  const state = insert(create('\ufeff/divider'), 'divider')
  assert.equal(fileText(state), '\ufeff***\n\n'); assert.equal(frontmatterRegion(fileText(state)).present, false)
  assert.equal(fileText(insert(create('   /h1   ', 6), 'h1')), '# ')
})

test('closed blocks always leave an editable paragraph and reuse existing separators', () => {
  for (const id of ['table', 'code', 'math', 'mermaid', 'divider']) {
    const source = fileText(insert(create('/block'), id))
    assert.ok(source.endsWith('\n\n'), id)
    assert.equal(fileText(insert(create('/block\n\nAfter', 6), id)), source + 'After')
    assert.equal(fileText(insert(create('/block\nAfter', 6), id)), source + 'After')
  }
})

for (const source of [
  'a/b', 'https://site/code', '/home/name', '//comment', '\\/', 'text /code', '# /code',
  '    /code', '\t/code', '`/code`', '```js\n/code\n```', '~~~\n/code\n~~~',
  '<script>\n/code\n</script>', '<div>\n/code\n</div>', '<!--\n/code\n-->',
  '---\n/code\n---\n', '\ufeff---\n/code', '> text\n/code', '- text\n/code',
  '| Column |\n| --- |\n| /code |', '/code trailing content', '[link](/code)', '/code\n---',
  '$$\n/code\n$$', '$$asciimath\n\n/code', '$$$\nx\n$$\n/code\n$$$', '$ x\n/code\ny $',
]) test(`literal or ambiguous slash remains text: ${JSON.stringify(source)}`, () => {
  const at = source.indexOf('/code') >= 0 ? source.indexOf('/code') + 5 : source.length
  assert.equal(markdownBlockRequest(create(source, at)), null)
})

test('closed math, literal dollar fences and ordinary prices do not disable later requests', () => {
  for (const source of ['$$\nx\n$$\n\n/code', '$$x$$\n/code', '```\n$$\n```\n\n/code', 'Cost $5\n/code', '<!--\n$$\n-->\n\n/code'])
    assert.ok(markdownBlockRequest(create(source)), source)
})

test('guards selection, multiple carets, read-only, stale position and stale query', () => {
  const state = create('/code'), request = markdownBlockRequest(state)!; assert.ok(request)
  assert.equal(markdownBlockRequest(state.update({ selection: { anchor: 0, head: 5 } }).state), null)
  const multiple = EditorState.create({ doc: '/code', selection: EditorSelection.create([EditorSelection.cursor(1), EditorSelection.cursor(5)]),
    extensions: [languageSupport('note.md', 'auto'), EditorState.allowMultipleSelections.of(true)] })
  assert.equal(markdownBlockRequest(multiple), null)
  for (const extension of [EditorState.readOnly.of(true), EditorView.editable.of(false)]) {
    const locked = EditorState.create({ doc: '/code', selection: { anchor: 5 }, extensions: [extension, languageSupport('note.md', 'auto')] })
    assert.equal(markdownBlockTransaction(locked, 'code', 0, 'code'), null)
  }
  assert.equal(markdownBlockTransaction(state, 'code', 1, 'code'), null)
  assert.equal(markdownBlockTransaction(state, 'code', 0, 'table'), null)
  assert.equal(markdownBlockTransaction(state, 'unknown', 0, 'code'), null)
})

test('localized search, English aliases, empty results and composing use the same completion source', async () => {
  const results = async (query: string, chinese = false) => {
    const state = create('/' + query)
    return await markdownBlockCompletion(key => (chinese ? zh : en)[key as keyof typeof en])(new CompletionContext(state, state.doc.length, false))
  }
  assert.equal((await results(''))!.options.length, 15)
  assert.deepEqual((await results('latex'))!.options.map(option => option.label), ['Math formula'])
  assert.deepEqual((await results('heading 2'))!.options.map(option => option.label), ['Heading 2'])
  assert.deepEqual((await results('表格', true))!.options.map(option => option.label), [zh['Insert table']])
  assert.deepEqual((await results('table', true))!.options.map(option => option.label), [zh['Insert table']])
  assert.deepEqual((await results('unmatched'))!.options, [])
  const state = create('/code')
  assert.equal(await markdownBlockCompletion(key => key)(new CompletionContext(state, 5, false, { composing: true } as EditorView)), null)
})

test('content actions require their owner, preserve the request until success, and recheck stale acceptance', async () => {
  let state = create('\ufeff  /image  ', 9), allowed = true
  const calls: unknown[] = [], view = { get state() { return state }, composing: false } as EditorView
  const source = markdownBlockCompletion(key => key, { available: () => allowed, run: (...args) => { calls.push([args[0], args[2]]) } })
  const result = await source(new CompletionContext(state, state.selection.main.head, false, view)); assert.ok(result)
  const option = result.options.find(option => option.label === 'Insert attachments')!; assert.ok(option)
  assert.equal(typeof option.apply, 'function')
  if (typeof option.apply !== 'function') return
  option.apply(view, option, result.from, state.selection.main.head)
  assert.deepEqual(calls, [['attachments', { from: 1, to: 11, text: '  /image  ' }]])
  assert.equal(fileText(state), '\ufeff  /image  ')
  allowed = false; option.apply(view, option, result.from, 9); assert.equal(calls.length, 1)
  allowed = true; state = create('/web'); option.apply(view, option, 0, 4); assert.equal(calls.length, 1)
  for (const [query, label] of [['audio', 'Insert attachments'], ['wiki', 'Insert link'], ['bookmark', 'Link card'], ['reuse', 'Insert fragment'], ['transclude', 'Embed document']]) {
    state = create('/' + query); const result = await source(new CompletionContext(state, state.doc.length, false, view))
    assert.deepEqual(result!.options.map(option => option.label), [label])
  }
  allowed = false; state = create('/'); assert.equal((await source(new CompletionContext(state, 1, false, view)))!.options.length, 15)
})
