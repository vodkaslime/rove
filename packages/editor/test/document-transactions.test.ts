import test from 'node:test'
import assert from 'node:assert/strict'
import { Schema } from 'prosemirror-model'
import { EditorState, Plugin, TextSelection, type Transaction } from 'prosemirror-state'
import { history, undo, redo } from 'prosemirror-history'
import { DocumentTransactions, replayDocumentTransactions, replaceDocumentTransaction } from '../src/client/document-transactions.js'

function peer(text: string, normalize = false) {
  const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} }, marks: { strong: {} } })
  const journal = new DocumentTransactions()
  const plugins = [history(), journal.plugin]
  if (normalize) plugins.push(new Plugin({ appendTransaction: (_transactions, _old, next) => next.doc.textContent.startsWith('fix') ? next.tr.insertText('FIX', 1, 4) : null }))
  return { journal, state: EditorState.create({ schema, doc: schema.node('doc', null, [schema.node('paragraph', null, [schema.text(text)])]), plugins }) }
}

test('synchronous document steps map independent selections and undo histories across distinct schemas', () => {
  const a = peer('alpha beta'), b = peer('alpha beta')
  b.state = b.state.apply(b.state.tr.setSelection(TextSelection.create(b.state.doc, 7)))
  const apply = (source: typeof a, destination: typeof b, transaction: Transaction) => {
    source.state = source.state.applyTransaction(transaction).state
    const changes = source.journal.take(source.state)
    const forwarded = replayDocumentTransactions(destination.state, changes)
    if (forwarded) destination.state = destination.state.applyTransaction(forwarded).state
    destination.journal.take(destination.state)
    assert.deepEqual(source.state.doc.toJSON(), destination.state.doc.toJSON())
  }
  apply(a, b, a.state.tr.insertText('A ', 1))
  assert.equal(b.state.selection.from, 9)
  apply(b, a, b.state.tr.insertText('B ', b.state.selection.from))
  assert.equal(a.state.doc.textContent, 'A alpha B beta')
  assert.equal(undo(a.state, tr => apply(a, b, tr)), true)
  assert.equal(a.state.doc.textContent, 'alpha B beta', 'undo in one pane retains the other pane edit')
  assert.equal(redo(a.state, tr => apply(a, b, tr)), true)
  assert.equal(a.state.doc.textContent, 'A alpha B beta')
  assert.equal(undo(b.state, tr => apply(b, a, tr)), true)
  assert.equal(b.state.doc.textContent, 'A alpha beta')
  const last = a.state.doc.content.size - 1
  apply(a, b, a.state.tr.addMark(1, last, a.state.schema.marks.strong!.create()))
  assert.ok(b.state.doc.firstChild!.firstChild!.marks.some(mark => mark.type.name === 'strong'))
  assert.deepEqual(a.journal.take(a.state), [])
})

test('appended normalizations transfer together, and diverged documents are refused before dispatch', () => {
  const source = peer('alpha', true), destination = peer('alpha')
  source.state = source.state.applyTransaction(source.state.tr.insertText('fix ', 1)).state
  const changes = source.journal.take(source.state)
  assert.equal(changes.length, 2)
  destination.state = destination.state.applyTransaction(replayDocumentTransactions(destination.state, changes)!).state
  assert.equal(destination.state.doc.textContent, 'FIX alpha')
  assert.throws(() => replayDocumentTransactions(peer('unrelated').state, changes), /diverged/)
})

test('external replacements retain untouched undo history and selections between independent changed paragraphs', () => {
  const p = peer('first'), schema = p.state.schema
  const doc = (rows: string[]) => schema.node('doc', null, rows.map(text => schema.node('paragraph', null, [schema.text(text)])))
  p.state = EditorState.create({ schema, doc: doc(['first', 'middle', 'last']), plugins: [history()] })
  const local = p.state.tr.insertText('LOCAL ', 8)
  p.state = p.state.apply(local.setSelection(TextSelection.create(local.doc, 14)))
  const next = doc(['FIRST', 'LOCAL middle', 'LAST']), transaction = replaceDocumentTransaction(p.state, next, false)!
  p.state = p.state.apply(transaction)
  assert.deepEqual(p.state.doc.toJSON(), next.toJSON()); assert.equal(p.state.selection.from, 14)
  assert.equal(undo(p.state, tr => { p.state = p.state.apply(tr) }), true)
  assert.deepEqual(p.state.doc.toJSON(), doc(['FIRST', 'middle', 'LAST']).toJSON())
  const accepted = doc(['FIRST', 'merged middle', 'LAST'])
  p.state = p.state.apply(replaceDocumentTransaction(p.state, accepted, true)!)
  assert.equal(undo(p.state, tr => { p.state = p.state.apply(tr) }), true)
  assert.deepEqual(p.state.doc.toJSON(), doc(['FIRST', 'middle', 'LAST']).toJSON())
})
