import test from 'node:test'
import assert from 'node:assert/strict'
import { Compartment, EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { ensureSyntaxTree } from '@codemirror/language'
import { history, redo, undo } from '@codemirror/commands'
import { markdownCodeBlocks, markdownCodePresentation } from '../src/client/markdown-code.js'
import { fileText, sourceText } from '../src/client/source-text.js'
import { languageSupport } from '../src/client/languages.js'
import { syntaxTree } from '@codemirror/language'

const parsed = (source: string) => {
  const state = EditorState.create({ doc: source, extensions: [markdown({ base: markdownLanguage })] })
  assert.ok(ensureSyntaxTree(state, state.doc.length, 2000)); return state.update({}).state
}
const replacements = (state: EditorState) => {
  const result: { from: number; to: number; widget: boolean }[] = []
  for (const set of state.facet(EditorView.decorations)) if (typeof set !== 'function') set.between(0, state.doc.length, (from, to, value) => {
    if (from !== to) result.push({ from, to, widget: !!value.spec.widget })
  })
  return result
}
test('fenced code keeps literal syntax and original quote/list container stripping including blank lines', () => {
  const source = '# Note\n\n```ts title="sample.ts"\nconst x = 1\n\n// [link](literal)\n```\n\n> ```js\n> const y = 2\n>\n>   next()\n> ```\n\n- Parent\n\n  ```unknown\n  first\n\n    second\n  ```\n'
  const blocks = markdownCodeBlocks(parsed(source))
  assert.deepEqual(blocks.map(block => [block.language, block.code]), [
    ['ts', 'const x = 1\n\n// [link](literal)'], ['js', 'const y = 2\n\n  next()'], ['unknown', 'first\n\n  second'],
  ])
  for (const block of blocks) assert.equal(block.raw, source.slice(block.from, block.to))
})
test('empty and unclosed fences remain distinct while metadata, inline/indented code and HTML are excluded', () => {
  const source = '\ufeff---\ncode: |\n  ```js\n  literal\n  ```\n---\n\n    ```indented\n\n`inline`\n\n<div>\n```html\n</div>\n\n```\n```\n\n```\n\n```\n\n~~~odd\nretained\n\n'
  const blocks = markdownCodeBlocks(parsed(source))
  assert.equal(blocks.length, 3)
  assert.deepEqual(blocks.map(block => block.code), ['', '\n', 'retained\n\n'])
  assert.ok(blocks[0]!.closeFrom !== undefined); assert.equal(blocks[2]!.closeFrom, undefined)
})
test('live fences reveal at either delimiter, retain the editable body, and reading keeps the following heading boundary', () => {
  const source = '# Note\n\n```js\nconst x = 1\n```\n# After\n', reading = new Compartment()
  const presentation = markdownCodePresentation({ text: key => key, covered: () => false })
  let state = EditorState.create({ doc: source, extensions: [markdown(), presentation, reading.of(EditorState.readOnly.of(false)), EditorState.allowMultipleSelections.of(true)] })
  const block = markdownCodeBlocks(state)[0]!
  assert.equal(replacements(state).length, 2)
  state = state.update({ selection: { anchor: source.indexOf('const') } }).state
  assert.equal(replacements(state).length, 2)
  state = state.update({ selection: EditorSelection.create([EditorSelection.cursor(0), EditorSelection.cursor(block.closeFrom!)]) }).state
  assert.equal(replacements(state).length, 0)
  state = state.update({ effects: reading.reconfigure(EditorState.readOnly.of(true)) }).state
  assert.equal(replacements(state).length, 2)
  assert.equal(replacements(state)[1]!.to, source.indexOf('# After'))
  assert.equal(state.doc.toString(), source)
})
test('technical ownership and ordinary exact-file editing/undo survive code presentation', () => {
  const original = '\ufeff# Note\r\n\r\n```js\r\nconst x = 1\r\n```\r\n\r\n```mermaid\nflowchart LR\n```\n'
  const presentation = markdownCodePresentation({ text: key => key, covered: (state, from, to) => state.doc.sliceString(from, to).startsWith('```mermaid') })
  let state = EditorState.create({ doc: original, extensions: [markdown(), history(), sourceText(original), presentation] })
  assert.equal(replacements(state).filter(value => value.widget).length, 1)
  const blocks = markdownCodeBlocks(state)
  state = state.update({ selection: { anchor: state.doc.toString().indexOf('const') } }).state
  assert.equal(markdownCodeBlocks(state), blocks)
  const at = state.doc.toString().indexOf('1')
  state = state.update({ changes: { from: at, to: at + 1, insert: '2' } }).state
  assert.equal(fileText(state), original.replace('1', '2'))
  assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), original)
  assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), original.replace('1', '2'))
})

test('installed syntax parsers highlight known fences without changing literal code extraction or unknown languages', () => {
  const source = '```ts title="example.ts"\nconst value: number = 1\n```\n\n> ```python\n> def sample():\n>     return 1\n> ```\n\n```unknown\n[still](literal)\n```\n'
  let state = EditorState.create({ doc: source, extensions: [languageSupport('note.md', 'auto')] })
  assert.ok(ensureSyntaxTree(state, state.doc.length, 2000)); state = state.update({}).state
  assert.deepEqual(markdownCodeBlocks(state).map(block => block.code), ['const value: number = 1', 'def sample():\n    return 1', '[still](literal)'])
  assert.equal(syntaxTree(state).resolveInner(source.indexOf('value'), 1).name, 'VariableDefinition')
  assert.notEqual(syntaxTree(state).resolveInner(source.indexOf('return'), 1).name, 'CodeText')
  assert.equal(syntaxTree(state).resolveInner(source.indexOf('still'), 1).name, 'CodeText')
})

test('technical fences keep their original source while the separate preview parser is pending or unavailable', () => {
  const source = '# Note\n\n```mermaid\nflowchart LR\n A --> B\n```\n\n```math\nx^2\n```\n'
  const presentation = markdownCodePresentation({ text: key => key, covered: () => false })
  const state = EditorState.create({ doc: source, extensions: [markdown(), presentation] })
  assert.equal(replacements(state).length, 0)
  assert.equal(state.doc.toString(), source)
})
