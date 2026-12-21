import test from 'node:test'
import assert from 'node:assert/strict'
import { Compartment, EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { ensureSyntaxTree } from '@codemirror/language'
import { history, undo, redo } from '@codemirror/commands'
import { languageSupport } from '../src/client/languages.js'
import { markdownBlockMarkers, markdownMarkerPresentation } from '../src/client/markdown-markers.js'
import { markdownAnchors } from '../src/shared/markdown-links.js'
import { sourceText, fileText, normalizedSource } from '../src/client/source-text.js'

const create = (raw: string) => EditorState.create({ doc: normalizedSource(raw), extensions: [languageSupport('writing.md', 'auto'), sourceText(raw), history(), markdownMarkerPresentation()] })
const hidden = (state: EditorState) => {
  const entries: { from: number; to: number; block: boolean }[] = []
  for (const set of state.facet(EditorView.decorations)) if (typeof set !== 'function') set.between(0, state.doc.length, (from, to, value) => { entries.push({ from, to, block: value.spec.block === true }) })
  return entries
}

test('presentation recognizes the same paragraph, task, nested and standalone identities as navigation', () => {
  const source = '# Heading ^heading\n\n- [x] Parent ^parent\n  - Nested ^child\n\n> Quoted ^quote\n\n![Image](picture.svg)\n\n^picture\n\nTail.\n'
  const state = create(source), actual = markdownBlockMarkers(state)
  assert.deepEqual(actual.map(row => [row.markerFrom, row.markerTo]), markdownAnchors(source).filter(row => row.markerFrom !== undefined).map(row => [row.markerFrom, row.markerTo]))
  assert.equal(actual.filter(row => row.standalone).length, 1)
  assert.equal(state.doc.toString(), source)
})

test('escaped identities, code, links, YAML, HTML and tables remain literal content', () => {
  const source = '\ufeff---\nvalue: ^yaml\n---\n\nLiteral \\^escaped\n\nLiteral `^inline`\n\n[Label ^link](target)\n\n```md\n^code\n```\n\n    ^indented\n\n<div>\n^html\n</div>\n\n| Cell ^table |\n| --- |\n\nValid ^valid\n'
  assert.deepEqual(markdownBlockMarkers(create(source)).map(row => source.slice(row.markerFrom, row.markerTo)), ['^valid'])
})

test('standalone identities consume only their own line and following separator; navigation positions stay outside the replacement', () => {
  const source = 'Before.\n\n^before\n\nAfter.\n\n^after\n# Next\n'
  const state = create(source), ranges = hidden(state).filter(row => row.block)
  assert.deepEqual(ranges.map(row => source.slice(row.from, row.to)), ['^before\n\n', '^after\n'])
  assert.equal(ranges[0]!.to, source.indexOf('After.')); assert.equal(ranges[1]!.to, source.indexOf('# Next'))
  assert.equal(fileText(state), source)
})

test('caret and multiple selections expose original markers and separators; reading remains compact', () => {
  const source = 'First.\n\n^first\n\n- [x] Parent ^parent\n\nTail.', reading = new Compartment()
  let state = EditorState.create({ doc: source, extensions: [languageSupport('writing.md', 'auto'), markdownMarkerPresentation(), reading.of(EditorState.readOnly.of(false)), EditorState.allowMultipleSelections.of(true)] })
  assert.equal(hidden(state).length, 2)
  state = state.update({ selection: { anchor: source.indexOf('- [x]') - 1 } }).state
  assert.equal(hidden(state).length, 1)
  state = state.update({ selection: EditorSelection.create([EditorSelection.cursor(source.indexOf('^first')), EditorSelection.cursor(source.indexOf('Parent'))]) }).state
  assert.equal(hidden(state).length, 0)
  state = state.update({ effects: reading.reconfigure(EditorState.readOnly.of(true)) }).state
  assert.equal(hidden(state).length, 2)
})

test('a marker on the final line of a paragraph retains preceding prose and the following paragraph separator', () => {
  const source = 'Visible paragraph.\nMore visible prose.\n^identity\n\nTail.'
  const state = create(source), ranges = hidden(state)
  assert.equal(markdownBlockMarkers(state)[0]!.from, 0)
  assert.deepEqual(ranges, [{ from: source.indexOf('^identity'), to: source.indexOf('Tail.') - 1, block: true }])
  assert.equal(source.slice(ranges[0]!.to), '\nTail.')
  assert.equal(fileText(state), source)
})

test('marker authoring and removal preserve BOM, mixed endings and original undo/redo', () => {
  const raw = '\ufeff# Heading\r\n\r\n![Image](picture.svg)\r\n\r\n^picture\r\n\r\nTail.\n'
  let state = create(raw)
  const from = state.doc.toString().indexOf('^picture')
  state = state.update({ changes: { from, to: from + 8, insert: '^changed' }, selection: { anchor: from } }).state
  assert.equal(fileText(state), raw.replace('^picture', '^changed')); assert.equal(hidden(state).length, 0)
  assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw)
  assert.ok(redo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw.replace('^picture', '^changed'))
  state = state.update({ changes: { from, to: from + 1, insert: 'ordinary ' } }).state
  assert.equal(markdownBlockMarkers(state).length, 0)
})

test('container-only markers preserve their list and quote structure', () => {
  const source = 'Start\n\n> ^quote\n\n- ^item\n\n- [ ] ^task\n\nEnd.'
  const state = create(source)
  assert.equal(markdownBlockMarkers(state).length, 3)
  assert.ok(hidden(state).every(row => !row.block))
})

test('late incremental grammar finds distant identities without reparsing on caret-only updates', () => {
  const source = 'Paragraph.\n\n'.repeat(3000) + '- [x] Last ^last\n\nTail.'
  let state = create(source)
  assert.ok(ensureSyntaxTree(state, source.length, 1000))
  state = state.update({}).state
  const entries = markdownBlockMarkers(state)
  assert.equal(entries.length, 1)
  state = state.update({ selection: { anchor: source.length } }).state
  assert.equal(markdownBlockMarkers(state), entries)
})
