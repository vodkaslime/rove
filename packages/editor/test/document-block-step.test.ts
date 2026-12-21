import test from 'node:test'
import assert from 'node:assert/strict'
import { Schema } from 'prosemirror-model'
import { EditorState, type Transaction } from 'prosemirror-state'
import { history, closeHistory, undo, redo } from 'prosemirror-history'
import { Step } from 'prosemirror-transform'
import { DocumentBlockStep } from '../src/client/document-block-step.js'
import { DocumentTransactions, replayDocumentTransactions } from '../src/client/document-transactions.js'

function peer() {
  const schema = new Schema({ nodes: { doc: { content: 'block+' }, rovePreserved: { group: 'block', atom: true, attrs: { payload: { default: '' } } }, paragraph: { group: 'block', content: 'text*' }, text: {} } })
  const journal = new DocumentTransactions()
  return { journal, state: EditorState.create({ schema, doc: schema.node('doc', null, [schema.node('rovePreserved', { payload: '5' }), schema.node('paragraph', null, [schema.text('Outside')])]), plugins: [history(), journal.plugin] }) }
}
test('module payload undo/redo cannot overwrite newer peer state or undo an unrelated earlier event', () => {
  const a = peer(), b = peer()
  const apply = (source: typeof a, destination: typeof a, transaction: Transaction) => {
    source.state = source.state.applyTransaction(transaction).state
    const forwarded = replayDocumentTransactions(destination.state, source.journal.take(source.state))
    if (forwarded) destination.state = destination.state.applyTransaction(forwarded).state
    destination.journal.take(destination.state)
    assert.deepEqual(source.state.doc.toJSON(), destination.state.doc.toJSON())
  }
  apply(a, b, closeHistory(a.state.tr).insertText(' local', 9))
  apply(a, b, closeHistory(a.state.tr).step(new DocumentBlockStep(0, '5', '6')))
  apply(b, a, closeHistory(b.state.tr).step(new DocumentBlockStep(0, '6', '7')))
  assert.equal(undo(a.state, tr => apply(a, b, tr)), true)
  assert.equal(a.state.doc.firstChild!.attrs.payload, '7'); assert.equal(a.state.doc.textContent, 'Outside local')
  assert.equal(redo(a.state, tr => apply(a, b, tr)), true)
  assert.equal(a.state.doc.firstChild!.attrs.payload, '7')
  assert.equal(undo(b.state, tr => apply(b, a, tr)), true); assert.equal(a.state.doc.firstChild!.attrs.payload, '6')
  assert.equal(redo(b.state, tr => apply(b, a, tr)), true); assert.equal(a.state.doc.firstChild!.attrs.payload, '7')
})
test('module steps map through text edits, disappear after block deletion and round-trip without executing data', () => {
  const p = peer(), schema = p.state.schema, step = new DocumentBlockStep(0, '5', '6')
  const copy = Step.fromJSON(schema, step.toJSON())
  assert.deepEqual(copy.apply(p.state.doc).doc!.toJSON(), step.apply(p.state.doc).doc!.toJSON())
  const insertion = p.state.tr.insert(0, schema.node('paragraph', null, [schema.text('Before')]))
  const mapped = step.map(insertion.mapping)!
  assert.equal(mapped.pos, 8); assert.equal(mapped.apply(insertion.doc).doc!.nodeAt(8)!.attrs.payload, '6')
  assert.equal(step.map(p.state.tr.delete(0, 1).mapping), null)
  assert.throws(() => Step.fromJSON(schema, { ...step.toJSON(), pos: -1 }), /Invalid/)
  const stale = new DocumentBlockStep(0, 'different', '999')
  assert.equal(stale.apply(p.state.doc).doc, p.state.doc)
  assert.equal(stale.invert(p.state.doc).skip, true)
})
