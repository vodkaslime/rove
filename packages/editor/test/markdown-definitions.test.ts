import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorSelection, EditorState, Compartment } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { markdown } from '@codemirror/lang-markdown'
import { ensureSyntaxTree } from '@codemirror/language'
import { history, undo, redo } from '@codemirror/commands'
import { markdownDefinitionGroups, markdownDefinitionPresentation } from '../src/client/markdown-definitions.js'
import { sourceText, fileText } from '../src/client/source-text.js'
import { markdownResources } from '../src/shared/markdown-resources.js'

function parsed(source: string) {
  const state = EditorState.create({ doc: source, extensions: [markdown()] })
  assert.ok(ensureSyntaxTree(state, state.doc.length, 2000))
  return state.update({}).state
}
const decorations = (state: EditorState) => {
  const result: { from: number; to: number; widget: boolean }[] = []
  for (const set of state.facet(EditorView.decorations)) if (typeof set !== 'function') set.between(0, state.doc.length, (from, to, value) => {
    if (from !== to) result.push({ from, to, widget: !!value.spec.widget })
  })
  return result
}

test('consecutive definitions group only within their original Markdown container and retain complete raw syntax', () => {
  const source = '# Note\n\n[one]: <image one.png> "Title"\n\n[two]:\n  image-two.png\n  "Wrapped title"\n\nParagraph\n\n> [quote]: quoted.png\n> [other]: other.png\n>\n> Body\n\n- Parent\n\n  [inside]: nested.png\n- [sibling]: sibling.png\n'
  const entries = markdownDefinitionGroups(parsed(source))
  assert.deepEqual(entries.map(entry => entry.count), [2, 2, 1, 1])
  assert.equal(entries[0]!.raw, '[one]: <image one.png> "Title"\n\n[two]:\n  image-two.png\n  "Wrapped title"')
  assert.equal(entries[1]!.raw, '[quote]: quoted.png\n> [other]: other.png')
  for (const entry of entries) assert.equal(source.slice(entry.from, entry.to), entry.raw)
  assert.notEqual(entries[2]!.context, entries[3]!.context)
})

test('metadata, code, HTML and malformed definitions stay authored text', () => {
  const source = '\ufeff---\n[header]: hidden.png\n---\n\n```md\n[fence]: hidden.png\n```\n\n    [code]: hidden.png\n\n`[inline]: hidden.png`\n\n<div>\n[html]: hidden.png\n</div>\n\n[broken]:\n\n[visible]: kept.png\n'
  const entries = markdownDefinitionGroups(parsed(source))
  assert.deepEqual(entries.map(entry => entry.raw), ['[visible]: kept.png'])
})

test('live presentation exposes selected definitions and reading hides them without touching adjacent prose or source', () => {
  const source = '# Before\n\n[r]: picture.png\n[second]: another.png\n# After\n\n> [quoted]: quoted.png\n> After quote\n'
  const reading = new Compartment(), presentation = markdownDefinitionPresentation({ text: key => key })
  let state = EditorState.create({ doc: source, extensions: [markdown(), presentation.extensions, reading.of(EditorState.readOnly.of(false)), EditorState.allowMultipleSelections.of(true)] })
  const entries = markdownDefinitionGroups(state)
  assert.equal(decorations(state).length, 2); assert.ok(decorations(state).every(row => row.widget))
  state = state.update({ selection: EditorSelection.create([EditorSelection.cursor(0), EditorSelection.cursor(entries[0]!.from + 2)]) }).state
  assert.equal(decorations(state).length, 1)
  assert.equal(decorations(state)[0]!.from, entries[1]!.from)
  state = state.update({ effects: reading.reconfigure(EditorState.readOnly.of(true)) }).state
  const hidden = decorations(state)
  assert.equal(hidden.length, 2); assert.ok(hidden.every(row => !row.widget))
  assert.equal(hidden[0]!.to, source.indexOf('# After'))
  assert.equal(hidden[1]!.from, source.indexOf('[quoted]'))
  assert.equal(state.doc.toString(), source)
})

test('reference edits use ordinary raw-file saving and undo while display keeps definition precedence and resources', () => {
  const original = '\ufeff# Note\r\n\r\n![Image][r]\r\n\r\n[r]: original.svg\r\n[r]: duplicate.svg\n'
  const presentation = markdownDefinitionPresentation({ text: key => key })
  let state = EditorState.create({ doc: original, extensions: [markdown(), history(), sourceText(original), presentation.extensions] })
  const old = markdownDefinitionGroups(state), at = state.doc.toString().indexOf('original.svg')
  assert.equal(fileText(state), original)
  const changed = state.update({ changes: { from: at, to: at + 12, insert: 'updated.svg' }, selection: { anchor: at } })
  state = changed.state
  assert.deepEqual(markdownResources('note.md', fileText(state)).map(row => row.path), ['updated.svg'])
  assert.equal(fileText(state), original.replace('original.svg', 'updated.svg'))
  assert.equal(decorations(state).length, 0)
  assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } }))
  assert.equal(fileText(state), original)
  assert.deepEqual(markdownDefinitionGroups(state).map(row => row.raw), old.map(row => row.raw))
  assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } }))
  assert.equal(fileText(state), original.replace('original.svg', 'updated.svg'))
})

test('selection reuses parsed ranges and changed or removed definitions cannot leave stale source positions', () => {
  let state = parsed('# Note\n\n[r]: a.png\n\nParagraph\n\n[q]: b.png\n')
  const entries = markdownDefinitionGroups(state)
  state = state.update({ selection: { anchor: state.doc.length } }).state
  assert.equal(markdownDefinitionGroups(state), entries)
  state = state.update({ changes: { from: 0, insert: 'Prefix\n\n' } }).state
  assert.equal(markdownDefinitionGroups(state)[0]!.from, entries[0]!.from + 8)
  const first = markdownDefinitionGroups(state)[0]!
  state = state.update({ changes: { from: first.from, to: first.to, insert: 'Ordinary prose.' } }).state
  assert.deepEqual(markdownDefinitionGroups(state).map(row => row.raw), ['[q]: b.png'])
})
