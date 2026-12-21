import test from 'node:test'
import assert from 'node:assert/strict'
import { Step, Transform } from 'prosemirror-transform'
import { EditorState } from 'prosemirror-state'
import { history, undo, redo } from 'prosemirror-history'
import { CellSelection, mergeCells, TableMap } from 'prosemirror-tables'
import { NativeDocumentCodec } from '../src/host/native-document.js'
import { tableMarkdownLoss } from '../src/shared/document-tables.js'
import type { DocumentBlock, Json } from '../src/shared/document.js'
import { note, paragraph } from '../../../tests/native-document-fixture.js'
import { inlineImage } from '../src/shared/document-inline-images.js'
import { documentReferences } from '../src/shared/document-links.js'
import { rewriteNativeReferences } from '../src/shared/document-link-rewrite.js'
import { documentAssetUrls } from '../src/shared/document-portability.js'

const cell = (text: string, props: Record<string, Json> = {}) => ({ type: 'tableCell', props, content: [{ type: 'text', text, styles: {} }] })
const table = (rows: Json[][]): DocumentBlock => ({ id: 'table', type: 'table', content: { type: 'tableContent', columnWidths: [250, 150, 200], rows: rows.map(cells => ({ cells })) } })

for (const end of ['Ddd', 'Eee', 'Fff']) {
  test(`cross-row table moves retain text positions, inverse maps and wire replay through ${end}`, () => {
    const original = note([paragraph('before', 'Before'), table([[cell('Aaa'), cell('Bbb'), cell('Ccc')], [cell('Ddd'), cell('Eee'), cell('Fff')]]), paragraph('after', 'After')])
    const codec = new NativeDocumentCodec(original)
    const positions = new Map<string, number>()
    codec.node.descendants((node, pos) => { if (node.isText) positions.set(node.text!, pos) })
    let state = EditorState.create({ doc: codec.node })
    state = state.apply(state.tr.setSelection(CellSelection.create(state.doc, positions.get('Aaa')! - 2, positions.get(end)! - 2)))
    assert.equal(mergeCells(state, transaction => {
      let mergedTable = transaction.doc
      transaction.doc.descendants(node => { if (node.type.spec.tableRole === 'table') mergedTable = node })
      assert.equal(TableMap.get(mergedTable).width, 3)
      assert.equal(TableMap.get(mergedTable).height, 2)
      const persisted = codec.document(transaction.doc, original)
      assert.deepEqual((persisted.blocks[1]!.content as { columnWidths: number[] }).columnWidths, [250, 150, 200])
      const reopened = new NativeDocumentCodec(persisted)
      assert.deepEqual(reopened.document(reopened.node, persisted).blocks, persisted.blocks)
      assert.equal(reopened.node.eq(transaction.doc), true)
      const inverse = transaction.mapping.invert()
      for (const [text, position] of positions) for (let i = 0; i < text.length; i++) {
        const mapped = transaction.mapping.mapResult(position + i)
        assert.equal(mapped.deleted, false)
        assert.equal(transaction.doc.textBetween(mapped.pos, mapped.pos + 1), text[i])
        assert.equal(inverse.map(mapped.pos), position + i)
      }
      let replayed = codec.node
      for (const step of transaction.steps) {
        const wire = Step.fromJSON(codec.schema, JSON.parse(JSON.stringify(step.toJSON())))
        const result = wire.apply(replayed)
        assert.equal(result.failed, null)
        assert.equal(wire.invert(replayed).apply(result.doc!).doc!.eq(replayed), true)
        replayed = result.doc!
      }
      assert.equal(replayed.eq(transaction.doc), true)
    }), true)
  })
}

for (const values of [['A', 'B', 'C'], ['', 'B', 'C'], ['A', '', 'C'], ['A', 'B', ''], ['', '', ''], ['', '', 'C']]) {
  test(`original horizontal table merge and history retain text and empty cells: ${JSON.stringify(values)}`, () => {
    const source = note([table([values.map(value => cell(value)), [cell('Lower A'), cell('Lower B'), cell('Lower C')]])])
    const codec = new NativeDocumentCodec(source)
    let state = EditorState.create({ doc: codec.node, plugins: [history()] })
    const positions: number[] = []
    state.doc.descendants((node, pos) => { if (node.type.spec.tableRole === 'cell') positions.push(pos) })
    state = state.apply(state.tr.setSelection(CellSelection.create(state.doc, positions[0]!, positions[2]!)))
    assert.equal(mergeCells(state, transaction => { state = state.apply(transaction) }), true)
    state.doc.check()
    const merged = state.doc.nodeAt(positions[0]!)!
    assert.equal(merged.attrs.colspan, 3)
    assert.equal(merged.childCount, 1)
    assert.equal(merged.textBetween(0, merged.content.size, '\n', '\n'), values.filter(Boolean).join('\n'))
    const after = state.doc
    assert.equal(undo(state, transaction => { state = state.apply(transaction) }), true)
    assert.equal(state.doc.eq(codec.node), true)
    assert.equal(redo(state, transaction => { state = state.apply(transaction) }), true)
    assert.equal(state.doc.eq(after), true)
  })
}

test('native schema and original archive retain merged cells, alignment, widths and unrelated fields through reversible edits', () => {
  const block = table([[cell('Across', { colspan: 2, textAlignment: 'center' }), cell('Side', { rowspan: 2, textAlignment: 'right' })], [cell('Lower A'), cell('Lower B')]])
  const original = note([paragraph('before', 'Before'), block, paragraph('after', 'After')]), codec = new NativeDocumentCodec(original)
  assert.deepEqual(codec.document(codec.node, original), original)
  let at = -1
  codec.node.descendants((node, pos) => { if (node.isText && node.text === 'Across') at = pos })
  assert.ok(at >= 0)
  const changed = new Transform(codec.node).insert(at, codec.schema.text('Kept '))
  const saved = codec.document(changed.doc, original)
  assert.equal(JSON.stringify(saved.blocks[1]).includes('Kept Across'), true)
  const restored = changed.steps[0]!.invert(codec.node).apply(changed.doc)
  assert.equal(restored.failed, null); assert.deepEqual(codec.document(restored.doc!, saved), original)
})

test('conversion warnings distinguish ordinary uniform columns from merged and per-cell layouts', () => {
  assert.equal(tableMarkdownLoss(table([[cell('A'), cell('B', { textAlignment: 'right' })], [cell('C'), cell('D', { textAlignment: 'right' })]])), false)
  assert.equal(tableMarkdownLoss(table([[cell('A', { colspan: 2 })], [cell('C'), cell('D')]])), true)
  assert.equal(tableMarkdownLoss(table([[cell('A', { rowspan: 2 }), cell('B')], [cell('D')]])), true)
  assert.equal(tableMarkdownLoss(table([[cell('A', { textAlignment: 'center' })], [cell('B')]])), true)
  assert.equal(tableMarkdownLoss(table([[cell('A', { textAlignment: 'justify' })]])), true)
  assert.equal(tableMarkdownLoss(paragraph('prose', 'Ordinary writing')), false)
})

test('table images retain attachment identity and metadata through native edits, wire replay, undo and reopening', () => {
  const url = 'rove-asset:' + encodeURIComponent('Notes/assets/' + 'a'.repeat(64) + '/picture.png') + '#image%2Fpng'
  const image = inlineImage({ url, alt: 'Cell picture', caption: 'Saved caption', width: 160, height: 80, href: 'https://example.com/details' })
  const source = note([table([[{ type: 'tableCell', props: {}, content: [{ type: 'text', text: 'Before ', styles: {} }, image, { type: 'text', text: ' after', styles: {} }] }, cell('Keep'), cell('Neighbor')]])])
  const codec = new NativeDocumentCodec(source)
  assert.deepEqual(codec.document(codec.node, source), source)
  assert.deepEqual(documentAssetUrls(source), [url])
  let at = -1
  codec.node.descendants((node, position) => { if (node.isText && node.text === 'Before ') at = position })
  assert.ok(at >= 0)
  let state = EditorState.create({ doc: codec.node, plugins: [history()] })
  const transaction = state.tr.insertText('Edited ', at)
  state = state.apply(transaction)
  const saved = codec.document(state.doc, source), reopened = new NativeDocumentCodec(saved)
  assert.deepEqual(reopened.document(reopened.node, saved), saved)
  assert.deepEqual(documentAssetUrls(saved), [url])
  assert.ok(JSON.stringify(saved).includes(JSON.stringify(image)))
  let replayed = codec.node
  for (const step of transaction.steps) replayed = Step.fromJSON(codec.schema, JSON.parse(JSON.stringify(step.toJSON()))).apply(replayed).doc!
  assert.equal(replayed.eq(state.doc), true)
  assert.equal(undo(state, transaction => { state = state.apply(transaction) }), true)
  assert.deepEqual(codec.document(state.doc, saved), source)
})


test('linked table images participate in original backlinks and reviewed reference rewrites', () => {
  const href = 'rove-file:docs%2Ftarget.md#details'
  const source = note([table([[{ type: 'tableCell', props: {}, content: [inlineImage({ url: 'rove-file:picture.png', alt: 'Linked cell', href })] }, cell('Keep'), cell('Other')]])])
  assert.deepEqual(documentReferences(source.blocks).map(link => [link.documentId, link.blockId, link.excerpt]), [['file:docs%2Ftarget.md', 'details', 'Linked cell\tKeep\tOther']])
  const changed = rewriteNativeReferences(source, link => link === href ? 'rove-file:archive%2Ftarget.md#details' : undefined)
  assert.equal(changed.changes.length, 1)
  assert.equal(documentReferences(changed.document.blocks)[0]!.documentId, 'file:archive%2Ftarget.md')
  assert.ok(JSON.stringify(changed.document).includes('rove-file:picture.png'))
  assert.ok(JSON.stringify(source).includes(href))
})
