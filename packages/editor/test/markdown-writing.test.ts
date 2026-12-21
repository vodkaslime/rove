import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorSelection, EditorState } from '@codemirror/state'
import { history, undo } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { languageSupport } from '../src/client/languages.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { markdownWritingInsert, markdownWritingTransaction } from '../src/client/markdown-writing.js'
import { markdownFormattingState } from '../src/client/markdown-format.js'
import type { WritingStyle } from '../src/client/writing-toolbar.js'

function state(text: string, selected = '', reverse = false) {
  const doc = normalizedSource(text), from = doc.indexOf(selected)
  assert.notEqual(from, -1)
  return EditorState.create({ doc, selection: EditorSelection.range(reverse ? from + selected.length : from, reverse ? from : from + selected.length),
    extensions: [languageSupport('note.md', 'auto'), sourceText(text), history()] })
}
function style(text: string, selected: string, kind: WritingStyle) {
  const before = state(text, selected, true), transaction = markdownWritingTransaction(before, kind)
  assert.ok(transaction)
  return before.update(transaction).state
}
test('visible block styles preserve prose, selection direction, line endings and undo', () => {
  const original = '\ufeff# Existing\r\n\r\nAlpha\r\nBeta\r\n'
  let current = style(original, 'Alpha\nBeta', 'check')
  assert.equal(fileText(current), '\ufeff# Existing\r\n\r\n- [ ] Alpha\r\n- [ ] Beta\r\n')
  assert.ok(current.selection.main.anchor > current.selection.main.head)
  assert.ok(undo({ state: current, dispatch: transaction => { current = transaction.state } }))
  assert.equal(fileText(current), original)
  assert.equal(fileText(style('# Heading #\n', 'Heading', 'h2')), '## Heading\n')
  assert.equal(fileText(style('- [x] Kept\n', 'Kept', 'number')), '1. Kept\n')
  assert.equal(fileText(style('> Quoted\n', 'Quoted', 'paragraph')), 'Quoted\n')
})
test('empty-line formats put the caret after the marker for immediate writing', () => {
  for (const [kind, prefix] of [['h2', '## '], ['check', '- [ ] '], ['bullet', '- ']] as const) {
    const before = state(''), transaction = markdownWritingTransaction(before, kind)!
    const current = before.update(transaction).state
    assert.equal(fileText(current), prefix)
    assert.equal(current.selection.main.head, prefix.length)
  }
})
test('block commands leave metadata, literals, tables and complex containers untouched', () => {
  for (const [text, selected] of [['---\nname: kept\n---\n\nBody', 'kept'], ['```js\ncode\n```', 'code'], ['| A | B |\n| --- | --- |\n| C | D |', 'A'], ['- Parent\n  - Child', 'Parent'], ['Title\n=====', 'Title'], ['$$\nx+y\n$$', 'x+y']]) {
    assert.equal(markdownWritingTransaction(state(text!, selected!), 'check'), undefined, text)
  }
  assert.equal(markdownWritingTransaction(EditorState.create({ extensions: [EditorState.readOnly.of(true)] }), 'h1'), undefined)
})
test('insertions preserve selected text and insert after enclosing blocks as one undo step', () => {
  const original = 'First paragraph\n\nSecond paragraph\n'
  let current = state(original, 'First')
  const transaction = markdownWritingInsert(current, 'code')!
  current = current.update(transaction).state
  assert.equal(fileText(current), 'First paragraph\n\n```\n\n```\n\nSecond paragraph\n')
  assert.equal(current.doc.lineAt(current.selection.main.head).text, '')
  assert.ok(undo({ state: current, dispatch: transaction => { current = transaction.state } }))
  assert.equal(fileText(current), original)
  assert.equal(fileText(state('').update(markdownWritingInsert(state(''), 'table')!).state), '|   |   |\n| --- | --- |\n|   |   |\n\n')
  const code = state('```js\n\n```').update({ selection: { anchor: 6 } }).state
  assert.equal(fileText(code.update(markdownWritingInsert(code, 'table')!).state), '```js\n\n```\n\n|   |   |\n| --- | --- |\n|   |   |\n\n')
  assert.equal(markdownWritingInsert(state('$$\nx+y\n$$', 'x+y'), 'table'), undefined)
})
test('format indicators reflect a caret within marked text', () => {
  let current = state('**Bold** and *Italic*')
  current = current.update({ selection: { anchor: 4 } }).state
  ensureSyntaxTree(current, current.doc.length, 1000)
  assert.equal(markdownFormattingState(current).bold, true)
  assert.equal(markdownFormattingState(current).italic, false)
})
