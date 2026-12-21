import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'
import { history, undo, redo } from '@codemirror/commands'
import { languageSupport } from '../src/client/languages.js'
import { markdownTables } from '../src/client/markdown-tables.js'
import { tableCellChange, tableCellInput, tableInputOffsets, tableInputPosition } from '../src/client/markdown-table-selection.js'
import { markdownFormatTransaction } from '../src/client/markdown-format.js'
import { markdownLinkTarget, markdownLinkTransaction } from '../src/client/markdown-link-edit.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { tableCellSource } from '../src/shared/markdown-tables.js'

function fixture(raw: string) {
  let state = EditorState.create({ doc: Text.of(normalizedSource(raw).split('\n')), extensions: [languageSupport('note.md', 'markdown'), sourceText(raw), history()] })
  return { get state() { return state }, set state(next: EditorState) { state = next }, text: () => fileText(state), cell: () => markdownTables(state)[0]!.rows[2]!.cells[0]!,
    select(from: number, to: number) {
      const cell = this.cell(), input = tableCellInput(cell.text)
      state = state.update({ selection: { anchor: cell.contentFrom + input.offsets[from]!, head: cell.contentFrom + input.offsets[to]! } }).state
    },
    format(kind: Parameters<typeof markdownFormatTransaction>[1]) { const transaction = markdownFormatTransaction(state, kind); assert.ok(transaction); state = state.update(transaction).state },
    undo() { assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } })) },
    redo() { assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } })) },
  }
}

test('cell projections retain UTF-16 boundaries across escaped pipes, literal code and rendered breaks', () => {
  const source = 'a\\|b<br>中文😀<BR />last `literal<br>` \\<br>'
  const projected = tableCellInput(source)
  assert.equal(projected.value, 'a|b\n中文😀\nlast `literal<br>` \\<br>')
  assert.equal(projected.offsets.length, projected.value.length + 1)
  assert.equal(projected.offsets.at(-1), source.length)
  for (let index = 0; index < projected.offsets.length; index++) assert.equal(tableInputPosition(projected.offsets, projected.offsets[index]!), index)
  assert.equal(source.slice(projected.offsets[projected.value.indexOf('last')]!), 'last `literal<br>` \\<br>')
})

test('typed offsets follow the existing source encoder, including slashes, newlines and emoji', () => {
  for (const value of ['a|b\n中文😀', '\\|', '\\\\|', 'x\n\ny', ' **draft** ', '']) {
    const offsets = tableInputOffsets(value)
    assert.equal(offsets.length, value.length + 1)
    for (let at = 0; at <= value.length; at++) assert.equal(offsets[at], tableCellSource(value.slice(0, at)).length)
    assert.equal(tableCellSource(tableCellInput(tableCellSource(value)).value), tableCellSource(value))
  }
})

test('formatting projected cell prose preserves original BOM, mixed endings, other cells and exact undo', () => {
  const raw = '\ufeff# Before\r\n\n| Name | Value |\r\n|---|---|\n| x\\|y<br>second **part** | untouched |\r\n\nAfter.\n'
  const f = fixture(raw), value = tableCellInput(f.cell().text).value, from = value.indexOf('second')
  f.select(from, from + 6); f.format('bold'); assert.equal(f.text(), raw.replace('second', '**second**'))
  f.undo(); assert.equal(f.text(), raw); f.redo(); assert.equal(f.text(), raw.replace('second', '**second**'))
  f.select(from + 2, from + 8); f.format('bold'); assert.equal(f.text(), raw)
})

test('link insertion from a projected cell keeps rich labels and percent-encodes destination pipes', () => {
  const raw = '| Name | Value |\n|---|---|\n| x\\|y<br>**linked** | kept |\n', f = fixture(raw)
  const value = tableCellInput(f.cell().text).value, from = value.indexOf('**linked**')
  f.select(from, from + 10)
  const target = markdownLinkTarget(f.state)
  f.state = f.state.update(markdownLinkTransaction(f.state, target, { label: target.label, href: 'https://example.org/a|b' })).state
  assert.equal(f.text(), raw.replace('**linked**', '[**linked**](<https://example.org/a%7Cb>)'))
  assert.equal(markdownTables(f.state)[0]!.columns, 2)
  f.undo(); assert.equal(f.text(), raw)
})

test('nested tables preserve prefix, literals and other rows through italic, strike and code', () => {
  const raw = '> | Name | Value |\r\n> |---|---|\n> | alpha beta | kept |\r\n'
  for (const [kind, formatted] of [['italic', '*alpha*'], ['strike', '~~alpha~~'], ['code', '`alpha`']] as const) {
    const f = fixture(raw); f.select(0, 5); f.format(kind); assert.equal(f.text(), raw.replace('alpha', formatted)); f.undo(); assert.equal(f.text(), raw)
  }
})

test('read-only states refuse the same original formatting/link commands', () => {
  const f = fixture('| A | B |\n|---|---|\n| alpha | beta |\n'); f.select(0, 5)
  const readonly = EditorState.create({ doc: f.state.doc, selection: f.state.selection, extensions: [languageSupport('note.md', 'markdown'), EditorState.readOnly.of(true)] })
  assert.equal(markdownFormatTransaction(readonly, 'bold'), undefined)
  assert.throws(() => markdownLinkTarget(readonly), /Switch to editing/)
})

test('ordinary cell typing preserves authored break tags and source offset maps', () => {
  let source = 'a\\|b<BR />second', projection = tableCellInput(source)
  for (const value of ['a|b\nsecond word', 'a|b\nsecond word!', 'a|b\nsecond word!\nthird']) {
    const next = tableCellChange(source, projection, value)
    assert.equal(next.source, value.replace('|', '\\|').replace('\n', '<BR />').replace('\n', '<br>'))
    assert.equal(next.offsets.length, value.length + 1)
    assert.equal(next.offsets.at(-1), next.source.length)
    source = next.source; projection = { value, offsets: next.offsets }
  }
  const next = tableCellChange(source, projection, projection.value.replace('word', '**word**'))
  assert.match(next.source, /<BR \/>/); assert.match(next.source, /\*\*word\*\*/)
})
