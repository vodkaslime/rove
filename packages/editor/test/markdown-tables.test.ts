import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'
import { history, isolateHistory, undo, redo } from '@codemirror/commands'
import { languageSupport } from '../src/client/languages.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { markdownTables } from '../src/client/markdown-tables.js'
import { alignTableColumn, editTableCell, pasteTableCells, tableColumn, tableRow, type TableEdit } from '../src/shared/markdown-tables.js'

function fixture(raw: string) {
  let state = EditorState.create({ doc: Text.of(normalizedSource(raw).split('\n')), extensions: [languageSupport('test.md', 'auto'), sourceText(raw), history(), EditorState.lineSeparator.of(raw.includes('\r\n') ? '\r\n' : '\n')] })
  const dispatch = (transaction: Parameters<Parameters<typeof undo>[0]['dispatch']>[0]) => { state = transaction.state }
  return { get state() { return state }, table: () => markdownTables(state)[0]!, text: () => fileText(state),
    edit: (changes: TableEdit[]) => { state = state.update({ changes: changes.map(change => ({ ...change, insert: Text.of(change.insert.split('\n')) })), annotations: isolateHistory.of('full') }).state },
    undo: () => undo({ state, dispatch }), redo: () => redo({ state, dispatch }) }
}
test('table cells preserve BOM, unrelated Markdown, mixed EOLs, padding and exact undo', () => {
  const original = '\ufeff---\r\ncustom: retained\n---\r\n\n# Note\n\n| Name  | Value |\r\n| :--- | ---: |\n| **Alpha** | `x` |\r\n| Beta | 20 |\n\n<unknown keep="yes" />\r\n'
  const f = fixture(original); assert.equal(f.table().columns, 2)
  f.edit(editTableCell(f.table(), 2, 0, '**Revised**'))
  assert.equal(f.text(), original.replace('**Alpha**', '**Revised**'))
  f.undo(); assert.equal(f.text(), original); f.redo(); assert.equal(f.text(), original.replace('**Alpha**', '**Revised**'))
})
test('GFM fences and frontmatter are excluded; quoted and list tables keep their container prefixes', () => {
  const f = fixture('---\n| A | B |\n| --- | --- |\n---\n\n```md\n| A | B |\n| --- | --- |\n```\n\n> | A | B |\n> | --- | --- |\n> | x | y |\n\n- List\n\n  | C | D |\n  | --- | --- |\n  | z | t |\n')
  assert.equal(markdownTables(f.state).length, 2)
  f.edit(tableRow(f.table(), 2, 'after')); assert.match(f.text(), /> \| x \| y \|\n> \| \| \|/)
  f.edit(editTableCell(markdownTables(f.state)[1]!, 2, 0, 'Nested')); assert.match(f.text(), /  \| Nested \| t \|/)
})
test('unescaped input pipes cannot create columns and existing escapes/code remain exact', () => {
  const f = fixture('| Name | Code |\n| --- | --- |\n| a\\|b | `x\\|y` |\n')
  assert.equal(f.table().columns, 2); f.edit(editTableCell(f.table(), 2, 0, 'a|b|c'))
  assert.match(f.text(), /a\\\|b\\\|c/); assert.equal(f.table().columns, 2); assert.equal(f.table().rows[2]!.cells[1]!.text, '`x\\|y`')
})
test('column insertion, deletion and movement retain rich cells, alignment and ragged overflow', () => {
  const original = '| A | B |\n| :--- | ---: |\n| **x** |\n| y | z | retained |\n', f = fixture(original)
  f.edit(tableColumn(f.table(), 0, 'after')); assert.equal(f.table().columns, 4); assert.match(f.text(), /retained/)
  f.undo(); assert.equal(f.text(), original)
  f.edit(tableColumn(f.table(), 0, 'right')); assert.equal(f.table().rows[0]!.cells[1]!.text, 'A'); assert.equal(f.table().rows[1]!.cells[1]!.text, ':---')
  f.undo(); f.edit(tableColumn(f.table(), 1, 'delete')); assert.equal(f.table().columns, 2); assert.match(f.text(), /retained/)
  f.undo(); assert.equal(f.text(), original)
})
test('alignment and cell changes never rewrite existing mixed table line endings', () => {
  const original = 'A | B\r\n--- | ---\nx | y\r\n', f = fixture(original)
  f.edit(alignTableColumn(f.table(), 1, 'center')); assert.equal(f.text(), original.replace('--- | ---', '--- | :---:'))
  f.edit(tableColumn(f.table(), 1, 'delete')); assert.equal(f.table().columns, 1); assert.match(f.text(), /A \|\r\n/)
  assert.deepEqual(tableColumn(f.table(), 0, 'delete'), [])
  f.undo(); f.undo(); assert.equal(f.text(), original)
})
test('row operations protect headers and keep exact outside text through undo', () => {
  const original = '# Before\r\n\n| A | B |\n|---|---|\r\n| first | 1 |\n| last | 2 |\r\n\nAfter\n', f = fixture(original)
  assert.deepEqual(tableRow(f.table(), 0, 'delete'), [])
  f.edit(tableRow(f.table(), 2, 'down')); assert.equal(f.table().rows[3]!.cells[0]!.text, 'first')
  f.edit(tableRow(f.table(), 3, 'delete')); assert.equal(f.table().rows.length, 3)
  f.undo(); f.undo(); assert.equal(f.text(), original)
  f.edit(tableRow(f.table(), 0, 'after')); assert.equal(f.table().rows.length, 5); assert.equal(f.table().rows[2]!.cells[0]!.text, '')
})
test('matrix paste grows rows and columns, skips the separator and undoes as one edit', () => {
  const original = '# Start\n\n| A | B |\n| --- | --- |\n| x | y |\n\nEnd\n', f = fixture(original)
  f.edit(pasteTableCells(f.table(), 2, 1, [['one', 'two'], ['three', 'four']]))
  assert.equal(f.table().columns, 3); assert.equal(f.table().rows.length, 4)
  assert.equal(f.table().rows[2]!.cells[0]!.text, 'x'); assert.equal(f.table().rows[3]!.cells[2]!.text, 'four')
  assert.ok(f.text().startsWith('# Start\n\n')); assert.ok(f.text().endsWith('\n\nEnd\n'))
  f.undo(); assert.equal(f.text(), original)
  f.edit(pasteTableCells(f.table(), 0, 0, [['Head', 'Other'], ['Body', 'Value']]))
  assert.equal(f.table().rows[0]!.cells[0]!.text, 'Head'); assert.equal(f.table().rows[1]!.cells[0]!.text, '---'); assert.equal(f.table().rows[2]!.cells[0]!.text, 'Body')
})
test('editing or aligning an overflow column supplies its header without losing GFM table identity', () => {
  const original = '| A | B |\n| --- | --- |\n| x | y | extra |\n', f = fixture(original)
  f.edit(editTableCell(f.table(), 0, 2, 'Extra'))
  assert.equal(f.table().rows[0]!.cells[2]!.text, 'Extra'); assert.equal(f.table().rows[1]!.cells.length, 3); assert.equal(f.table().rows[2]!.cells[2]!.text, 'extra')
  f.undo(); assert.equal(f.text(), original)
  f.edit(alignTableColumn(f.table(), 2, 'right')); assert.equal(f.table().rows[1]!.cells[2]!.text, '---:'); assert.equal(f.table().rows[0]!.cells.length, 3)
  f.undo(); assert.equal(f.text(), original)
})
