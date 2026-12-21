import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorSelection, EditorState, Text } from '@codemirror/state'
import { history, undo } from '@codemirror/commands'
import { normalizedSource, sourceText } from '../src/client/source-text.js'
import { sourceClipboardText } from '../src/client/source-clipboard.js'

test('explicit copied ranges keep BOM, mixed endings, reversed selection and multiple selection order', () => {
  const raw = '\ufeffFirst\r\nSecond\nThird\r\nLast', normalized = normalizedSource(raw)
  let state = EditorState.create({ doc: Text.of(normalized.split('\n')), extensions: [sourceText(raw), EditorState.allowMultipleSelections.of(true)] })
  state = state.update({ selection: { anchor: state.doc.length, head: 0 } }).state
  assert.equal(sourceClipboardText(state.sliceDoc(), state), raw)
  state = state.update({ selection: { anchor: 2, head: normalized.indexOf('Third') + 2 } }).state
  assert.equal(sourceClipboardText(state.sliceDoc(2, state.selection.main.to), state), raw.slice(2, raw.indexOf('Third') + 2))
  state = state.update({ selection: EditorSelection.create([EditorSelection.range(0, 10), EditorSelection.cursor(11), EditorSelection.range(12, normalized.length)]) }).state
  const selected = state.selection.ranges.filter(range => !range.empty).map(range => state.sliceDoc(range.from, range.to)).join(state.lineBreak)
  assert.equal(sourceClipboardText(selected, state), '\ufeffFirst\r\nSec\r\nd\nThird\r\nLast')
})
test('clipboard preserves default line copy and unrelated drag/filter payloads, and uses the current raw undo state', () => {
  const raw = 'One\r\nTwo\nThree'
  let state = EditorState.create({ doc: Text.of(normalizedSource(raw).split('\n')), extensions: [sourceText(raw), history()] })
  assert.equal(sourceClipboardText('One', state), 'One')
  state = state.update({ changes: { from: 0, to: 3, insert: 'First' }, selection: { anchor: 0, head: 15 } }).state
  assert.equal(sourceClipboardText('Unrelated\r\npayload', state), 'Unrelated\r\npayload')
  assert.equal(sourceClipboardText(state.sliceDoc(), state), 'First\r\nTwo\nThree')
  assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } }))
  state = state.update({ selection: { anchor: 0, head: state.doc.length } }).state
  assert.equal(sourceClipboardText(state.sliceDoc(), state), raw)
})
