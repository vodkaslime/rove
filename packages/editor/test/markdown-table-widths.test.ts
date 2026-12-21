import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'
import { history, isolateHistory, undo, redo } from '@codemirror/commands'
import { languageSupport } from '../src/client/languages.js'
import { markdownTables } from '../src/client/markdown-tables.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { markdownSourceTables } from '../src/shared/markdown-table-layout.js'
import { tableColumnWeights, setTableColumnWeights, resizeTableColumn, tableWidthWeights, tableColumn, tableRow, pasteTableCells, type TableEdit } from '../src/shared/markdown-tables.js'

function fixture(raw: string) {
  let state = EditorState.create({ doc: Text.of(normalizedSource(raw).split('\n')), extensions: [languageSupport('test.md', 'markdown'), sourceText(raw), history()] })
  const dispatch = (transaction: Parameters<Parameters<typeof undo>[0]['dispatch']>[0]) => { state = transaction.state }
  return { table: () => markdownTables(state)[0]!, text: () => fileText(state),
    edit: (changes: TableEdit[]) => { state = state.update({ changes: changes.map(change => ({ ...change, insert: Text.of(change.insert.split('\n')) })), annotations: isolateHistory.of('full') }).state },
    undo: () => undo({ state, dispatch }), redo: () => redo({ state, dispatch }) }
}
test('column widths change only delimiter dashes and retain exact original source through undo and redo', () => {
  const raw = '\ufeff# Before\r\n\n| Name | Value |\r\n| :---  | ---: |\n| **First** | ![Picture](one.svg) |\r\n\nAfter.\n', f = fixture(raw)
  f.edit(resizeTableColumn(f.table(), 0, 70))
  const expected = raw.replace(':---  | ---:', ':' + '-'.repeat(70) + '  | ' + '-'.repeat(30) + ':')
  assert.equal(f.text(), expected); assert.deepEqual(tableColumnWeights(f.table()), [70, 30])
  f.undo(); assert.equal(f.text(), raw); f.redo(); assert.equal(f.text(), expected)
  f.edit(setTableColumnWeights(f.table(), [3, 3])); assert.equal(f.text(), raw)
})
test('moving, adding, deleting and pasting columns carries widths without rewriting other rows', () => {
  const f = fixture('| A | B |\n| :------- | ---: |\n| x | y |\n')
  f.edit(tableColumn(f.table(), 0, 'right')); assert.deepEqual(tableColumnWeights(f.table()), [3, 7])
  assert.equal(f.table().rows[0]!.cells[1]!.text, 'A')
  f.edit(tableColumn(f.table(), 0, 'before')); assert.deepEqual(tableColumnWeights(f.table()), [3, 3, 7])
  f.edit(tableColumn(f.table(), 0, 'delete')); assert.deepEqual(tableColumnWeights(f.table()), [3, 7])
  f.edit(pasteTableCells(f.table(), 2, 1, [['first', 'new']])); assert.deepEqual(tableColumnWeights(f.table()), [3, 7, 3])
  f.edit(tableRow(f.table(), 2, 'after')); assert.deepEqual(tableColumnWeights(f.table()), [3, 7, 3])
})
test('source and live parsers agree across quotes, lists, BOM and mixed endings, excluding HTML/code/metadata', () => {
  const raw = '\ufeff---\r\ntext: |\n  | A | B |\n  | --- | ------- |\n---\n\n```md\n| A | B |\n|---|-------|\n```\n\n> | A | B |\r\n> | :--- | -------: |\n> | x | y |\r\n\n- Item\n\n  | C | D |\n  | ------- | --- |\n  | c | d |\n\n<table>\n| X | Y |\n|---|-------|\n</table>\n'
  const tables = markdownSourceTables(raw)
  assert.equal(tables.length, 2); assert.deepEqual(tables.map(tableColumnWeights), [[3, 7], [7, 3]])
  const f = fixture(raw); f.edit(resizeTableColumn(f.table(), 1, 60))
  assert.equal(f.text(), raw.replace('> | :--- | -------: |', '> | :' + '-'.repeat(40) + ' | ' + '-'.repeat(60) + ': |'))
  f.undo(); assert.equal(f.text(), raw)
})
test('ragged tables gain the missing header before a resized overflow column is persisted', () => {
  const raw = '| A | B |\n|---|---|\n|x|y|retained|\n', f = fixture(raw)
  f.edit(setTableColumnWeights(f.table(), [50, 25, 25]))
  assert.equal(f.table().rows[0]!.cells.length, 3); assert.deepEqual(tableColumnWeights(f.table()), [50, 25, 25])
  assert.equal(f.table().rows[2]!.raw, '|x|y|retained|'); f.undo(); assert.equal(f.text(), raw)
})
test('width commands reject invalid or unbounded inputs and retain positive weights for narrow columns', () => {
  const f = fixture('| A | B |\n|---|---|\n|x|y|\n')
  for (const value of [NaN, Infinity, 0, -1, 100, 101]) assert.deepEqual(resizeTableColumn(f.table(), 0, value), [])
  for (const widths of [[1, 3], [NaN, 3], [3.5, 3], [10001, 3], [3]]) assert.deepEqual(setTableColumnWeights(f.table(), widths), [])
  assert.deepEqual(tableWidthWeights([70, 30]), [70, 30]); assert.deepEqual(tableWidthWeights([NaN, 3]), [])
  assert.ok(tableWidthWeights([1, 10000]).every(width => width >= 3))
})
