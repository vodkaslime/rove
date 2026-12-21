import test from 'node:test'
import assert from 'node:assert/strict'
import { Compartment, EditorSelection, EditorState, Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { history, undo, redo } from '@codemirror/commands'
import { markdownPropertyPresentation } from '../src/client/markdown-properties.js'
import { markdownFrontmatterEnd } from '../src/client/markdown-media-index.js'
import { fileText, sourceText } from '../src/client/source-text.js'
import { frontmatterRegion } from '../src/shared/markdown-metadata.js'

function hidden(state: EditorState) {
  const ranges: { from: number; to: number; widget: boolean }[] = []
  for (const set of state.facet(EditorView.decorations)) if (typeof set !== 'function') set.between(0, state.doc.length, (from, to, value) => {
    if (from !== to) ranges.push({ from, to, widget: !!value.spec.widget })
  })
  return ranges
}
const presentation = () => markdownPropertyPresentation({ text: key => key })

test('complete metadata uses the same delimiters as property editing, including empty, BOM, whitespace and alternate closing markers', () => {
  for (const header of ['---\n---\n', '\ufeff--- \t\nkey: value\n... \t\n', '---\nkey: [invalid\n---\n', '---\n# Kept comment\n---\n']) {
    const source = header + '# Body\n', doc = Text.of(source.split('\n'))
    assert.equal(markdownFrontmatterEnd(doc), header.length)
    assert.equal(markdownFrontmatterEnd(doc), frontmatterRegion(source).end)
  }
  for (const source of ['---\nkey: value\n', '# Body\n---\nkey: value\n---\n', '--- ordinary prose\n---\n']) assert.equal(markdownFrontmatterEnd(Text.of(source.split('\n'))), 0)
})

test('body caret compacts metadata, selection and search reveal it, and reading excludes precisely the header', () => {
  const raw = '\ufeff---\r\nkey: value\n---\r\n# Body\n', source = raw.replaceAll('\r\n', '\n'), end = source.indexOf('# Body')
  const reading = new Compartment()
  let state = EditorState.create({ doc: source, selection: { anchor: end }, extensions: [presentation(), sourceText(raw), reading.of(EditorState.readOnly.of(false)), EditorState.allowMultipleSelections.of(true)] })
  assert.deepEqual(hidden(state), [{ from: 0, to: end - 1, widget: true }])
  state = state.update({ selection: { anchor: source.indexOf('value'), head: source.indexOf('value') + 5 } }).state
  assert.deepEqual(hidden(state), [])
  state = state.update({ selection: { anchor: state.doc.length } }).state
  assert.equal(hidden(state).length, 1)
  state = state.update({ selection: EditorSelection.create([EditorSelection.cursor(end), EditorSelection.cursor(1)]) }).state
  assert.deepEqual(hidden(state), [])
  state = state.update({ effects: reading.reconfigure(EditorState.readOnly.of(true)) }).state
  assert.deepEqual(hidden(state), [{ from: 0, to: end - 1, widget: false }])
  assert.equal(fileText(state), raw)
})

test('original byte preservation and undo survive metadata edits, delimiter removal and restoration', () => {
  const raw = '\ufeff---\r\nkey: value\n---\r\n# Body\r\n', source = raw.replaceAll('\r\n', '\n')
  let state = EditorState.create({ doc: source, selection: { anchor: source.indexOf('# Body') }, extensions: [presentation(), sourceText(raw), history()] })
  const at = source.indexOf('value')
  state = state.update({ changes: { from: at, to: at + 5, insert: 'updated' } }).state
  assert.equal(hidden(state).length, 1); assert.equal(fileText(state), raw.replace('value', 'updated'))
  assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw)
  assert.ok(redo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw.replace('value', 'updated'))
  state = state.update({ changes: { from: 1, to: 4, insert: 'ordinary' } }).state
  assert.deepEqual(hidden(state), [])
  assert.ok(undo({ state, dispatch: tr => { state = tr.state } }))
  assert.equal(markdownFrontmatterEnd(state.doc) > 0, true)
})

test('presentation reconfiguration changes the accessible label without changing source or other panes', () => {
  const source = '---\nkey: value\n---\nBody', config = new Compartment()
  let state = EditorState.create({ doc: source, selection: { anchor: source.indexOf('Body') }, extensions: [config.of(presentation())] })
  const peer = state.update({ selection: { anchor: 0 } }).state
  const widget = (state: EditorState) => {
    let found: { label: string } | undefined
    for (const set of state.facet(EditorView.decorations)) if (typeof set !== 'function') set.between(0, state.doc.length, (_from, _to, value) => { found = value.spec.widget })
    return found
  }
  assert.equal(widget(state)?.label, 'Document properties')
  state = state.update({ effects: config.reconfigure(markdownPropertyPresentation({ text: () => 'Localized properties' })) }).state
  assert.equal(widget(state)?.label, 'Localized properties'); assert.deepEqual(hidden(peer), [])
  assert.equal(state.doc.toString(), source)
})

test('a header-only file without a final newline leaves its closing delimiter visible before body typing', () => {
  const source = '---\nkey: value\n---'
  let state = EditorState.create({ doc: source, selection: { anchor: source.length }, extensions: [presentation()] })
  assert.deepEqual(hidden(state), [])
  state = state.update({ changes: { from: source.length, insert: '\n' }, selection: { anchor: source.length + 1 } }).state
  assert.equal(hidden(state).length, 1)
  state = state.update({ changes: { from: state.doc.length, insert: 'Body' } }).state
  assert.equal(state.doc.toString(), source + '\nBody')
})
