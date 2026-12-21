import test from 'node:test'
import assert from 'node:assert/strict'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, type DecorationSet, type WidgetType } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { history, undo, redo } from '@codemirror/commands'
import { createLiveMarkdown, type MarkdownPresentation } from '../src/client/markdown-live.js'
import { markdownMediaIndexes } from '../src/client/markdown-media-index.js'
import { languageSupport } from '../src/client/languages.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'

const presentation = createLiveMarkdown(), compartment = new Compartment()
const options = (path: string, language = 'en'): MarkdownPresentation => ({ path, fontFamily: 'system-ui', fontSize: 16, lineHeight: 1.6,
  text: key => language + ':' + key, resource: () => { throw new Error('State inspection must not acquire a media lease.') } })
const source = '\ufeff---\r\nkeep: original\n---\r\n\n# Writing\r\n\n| Media | Text |\n| --- | --- |\n| ![Image][local] | Original words |\r\n\n[local]: media/image.svg\r\n\n```text\nliteral code\n```\n\nTail.\r\n'
const create = (value: MarkdownPresentation) => EditorState.create({ doc: normalizedSource(source), selection: { anchor: 0 }, extensions: [
  sourceText(source), history(), languageSupport(value.path, 'auto'), compartment.of(presentation(value)),
] }).update({ selection: { anchor: normalizedSource(source).lastIndexOf('Tail.') } }).state
const widgets = (state: EditorState) => state.facet(EditorView.decorations).flatMap(value => {
  if (typeof value === 'function') return []
  const found: WidgetType[] = []
  for (const cursor = (value as DecorationSet).iter(); cursor.value; cursor.next()) if (cursor.value.spec.widget) found.push(cursor.value.spec.widget)
  return found
})
const table = (state: EditorState) => widgets(state).find(widget => widget.constructor.name === 'TableWidget') as WidgetType & {
  resources: { path: string }[]; options: MarkdownPresentation
}

test('one retained extension keeps each state configuration and local media path independent', () => {
  const firstOptions = options('one/note.md'), secondOptions = options('two/note.md', 'zh')
  const first = create(firstOptions), second = create(secondOptions)
  assert.equal(table(first).resources[0]?.path, 'one/media/image.svg')
  assert.equal(table(second).resources[0]?.path, 'two/media/image.svg')
  assert.equal(table(first).options.text('Markdown table'), 'en:Markdown table')
  const next = first.update({ effects: compartment.reconfigure(presentation({ ...firstOptions, fontSize: 21, width: 610 })) }).state
  assert.equal(table(next).resources[0]?.path, 'one/media/image.svg')
  assert.equal(table(second).options.text('Markdown table'), 'zh:Markdown table')
  assert.equal(fileText(first), source); assert.equal(fileText(next), source); assert.equal(fileText(second), source)
  assert.ok(first.selection.eq(next.selection)); assert.equal(syntaxTree(first), syntaxTree(next))
})

test('configuration updates retain exact source history and language parser', () => {
  const initial = options('notes/writing.md'), before = create(initial)
  const at = before.doc.toString().indexOf('Tail.')
  let state = before.update({ changes: { from: at, insert: 'Edited ' }, userEvent: 'input' }).state
  const edited = fileText(state), tree = syntaxTree(state)
  state = state.update({ effects: compartment.reconfigure(presentation({ ...options(initial.path, 'zh'), fontFamily: 'serif', fontSize: 20 })) }).state
  assert.equal(syntaxTree(state), tree); assert.equal(fileText(state), edited)
  assert.equal(table(state).options.text('Markdown table'), 'zh:Markdown table')
  assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), source)
  assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), edited)
  assert.equal(languageSupport('notes/writing.md', 'auto'), languageSupport('another.md', 'markdown'))
  assert.notEqual(languageSupport('writing.md', 'auto'), languageSupport('code.ts', 'auto'))
})

test('the media index never shares definitions between independent document snapshots or paths', () => {
  const indexes = markdownMediaIndexes(), first = create(options('one/note.md')), second = create(options('two/note.md'))
  assert.equal(indexes(first, 'one/note.md'), indexes(first.update({ selection: { anchor: 1 } }).state, 'one/note.md'))
  assert.notEqual(indexes(first, 'one/note.md'), indexes(first, 'two/note.md'))
  assert.notEqual(indexes(first, 'one/note.md'), indexes(second, 'one/note.md'))
  const from = first.doc.toString().indexOf('![Image]'), to = from + '![Image][local]'.length
  indexes(first, 'one/note.md').update(first, 0)
  assert.equal(indexes(first, 'one/note.md').image(first, from, to)?.path, 'one/media/image.svg')
  const changed = first.update({ changes: { from: first.doc.toString().indexOf('media/image.svg'), to: first.doc.toString().indexOf('media/image.svg') + 'media/image.svg'.length, insert: 'different.svg' } }).state
  indexes(changed, 'one/note.md').update(changed, 0)
  assert.equal(indexes(changed, 'one/note.md').image(changed, from, to)?.path, 'one/different.svg')
  assert.equal(indexes(first, 'one/note.md').image(first, from, to)?.path, 'one/media/image.svg')
})


test('installing, removing and restoring live presentation respects absent previous configuration', () => {
  const settings = options('notes/restored.md')
  let state = create(settings)
  for (let cycle = 0; cycle < 3; cycle++) {
    state = state.update({ effects: compartment.reconfigure([]) }).state
    assert.equal(table(state), undefined)
    state = state.update({ effects: compartment.reconfigure(presentation(settings)) }).state
    assert.equal(table(state).resources[0]?.path, 'notes/media/image.svg')
    assert.equal(fileText(state), source)
  }
})
