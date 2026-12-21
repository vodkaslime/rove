import test from 'node:test'
import assert from 'node:assert/strict'
import { docToBlocks } from '@blocknote/core'
import { EditorState } from 'prosemirror-state'
import { closeHistory, history, undo, redo } from 'prosemirror-history'
import { Step } from 'prosemirror-transform'
import { NativeDocumentCodec } from '../src/host/native-document.js'
import { inlineImage } from '../src/shared/document-inline-images.js'
import { inlineImageTarget, tableCellImageTarget, changedImage, changedImageCell } from '../src/client/document-image-target.js'
import { commitNativeImageResize, resizedNativeImage } from '../src/client/document-image-resize.js'
import { insertTableImages, resolveTableImage, tableImageRange } from '../src/client/document-table-image-intake.js'
import type { DocumentEditor } from '../src/client/document-blocks.js'
import type { DocumentBlock } from '../src/shared/document.js'
import { note, paragraph } from '../../../tests/native-document-fixture.js'

function fixture(original = note([paragraph('before', 'Before'), { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [
    [{ type: 'text', text: 'Lead ', styles: {} }, inlineImage({ url: 'rove-file:picture.png', alt: 'First', caption: 'Caption', width: 160, height: 80, href: 'https://example.com/details' }), { type: 'text', text: ' tail', styles: {} }],
    [inlineImage({ url: 'rove-file:picture.png', alt: 'Neighbor', width: 90 })],
  ] }] } }, paragraph('after', 'After')])) {
  const codec = new NativeDocumentCodec(original)
  let state = EditorState.create({ doc: codec.node, plugins: [history()] }), pos: number | undefined
  state.doc.descendants((node, position) => { if (node.type.name === 'roveInlineImage' && node.attrs.alt === 'First') pos = position })
  const transactions: Step[] = []
  const editor = {
    isEditable: true,
    get prosemirrorState() { return state },
    prosemirrorView: { dispatch(transaction: typeof state.tr) { transactions.push(...transaction.steps); state = state.apply(transaction) } },
    getBlock(id: string) { return (docToBlocks(state.doc) as unknown as DocumentBlock[]).find(block => block.id === id) },
  } as unknown as DocumentEditor
  return { original, codec, editor, transactions, get state() { return state }, get pos() { return pos! }, target: () => inlineImageTarget(editor, () => pos),
    dispatch(transaction: typeof state.tr) { if (pos !== undefined) pos = transaction.mapping.map(pos); editor.prosemirrorView.dispatch(transaction) }, removeView() { pos = undefined } }
}

test('separate native image resize gestures retain independent undo and exact native wire replay', () => {
  const f = fixture(), before = f.state.doc
  assert.equal(commitNativeImageResize(f.editor, f.target(), 200, 160), true)
  const first = f.state.doc
  assert.deepEqual({ ...first.nodeAt(f.pos)!.attrs }, { ...before.nodeAt(f.pos)!.attrs, width: 200, height: 100 })
  assert.equal(commitNativeImageResize(f.editor, f.target(), 201, 200), true)
  const second = f.state.doc
  assert.equal(second.nodeAt(f.pos)!.attrs.width, 201)
  let replay = before
  for (const step of f.transactions) replay = Step.fromJSON(f.codec.schema, JSON.parse(JSON.stringify(step.toJSON()))).apply(replay).doc!
  assert.equal(replay.eq(second), true)
  assert.equal(undo(f.state, tr => f.editor.prosemirrorView.dispatch(tr)), true); assert.equal(f.state.doc.eq(first), true)
  assert.equal(undo(f.state, tr => f.editor.prosemirrorView.dispatch(tr)), true); assert.equal(f.state.doc.eq(before), true)
  assert.equal(redo(f.state, tr => f.editor.prosemirrorView.dispatch(tr)), true); assert.equal(f.state.doc.eq(first), true)
  assert.equal(redo(f.state, tr => f.editor.prosemirrorView.dispatch(tr)), true); assert.equal(f.state.doc.eq(second), true)
  const saved = f.codec.document(second, f.original)
  assert.equal(new NativeDocumentCodec(saved).node.eq(second), true)
})

for (const kind of ['stale', 'removed', 'readonly', 'unchanged'] as const) test(`native resizing refuses ${kind} targets without adding history`, () => {
  const f = fixture(), target = f.target()
  if (kind === 'stale') f.dispatch(f.state.tr.setNodeMarkup(f.pos, undefined, { ...f.state.doc.nodeAt(f.pos)!.attrs, caption: 'Changed elsewhere' }))
  if (kind === 'removed') f.dispatch(f.state.tr.delete(f.pos, f.pos + 1))
  if (kind === 'readonly') Object.defineProperty(f.editor, 'isEditable', { value: false })
  const before = f.state, count = f.transactions.length
  assert.equal(commitNativeImageResize(f.editor, target, kind === 'unchanged' ? 160 : 200, 160), false)
  assert.equal(f.state, before); assert.equal(f.transactions.length, count)
})

test('native resize bounds dimensions and preserves automatic height and all non-size details', () => {
  const value = fixture().target().initial
  assert.deepEqual(resizedNativeImage(value, 240, 160), { ...value, width: 240, height: 120 })
  assert.deepEqual(resizedNativeImage({ ...value, height: undefined }, 240, 160), { ...value, width: 240, height: undefined })
  assert.equal(resizedNativeImage(value, -50, 160).width, 1)
  assert.equal(resizedNativeImage(value, 9000, 160).width, 8000)
  assert.equal(resizedNativeImage({ ...value, height: 8000 }, 8000, 1).height, 8000)
  for (const [width, initial] of [[NaN, 160], [Infinity, 160], [200, 0], [200, NaN]]) assert.throws(() => resizedNativeImage(value, width!, initial!))
})

test('a native cell image batch replaces its text range once and resolves out of order without extra history', () => {
  const f = fixture(), before = f.state.doc, start = f.pos - 5
  assert.equal(before.textBetween(start, f.pos), 'Lead ')
  const entries = insertTableImages(f.editor, ['First upload.png', 'Second upload.png'], start, f.pos)
  assert.equal(entries.length, 2); assert.notEqual(entries[0]!.inlineUrl, entries[1]!.inlineUrl)
  resolveTableImage(f.editor, 'table', entries[1]!.inlineUrl, 'rove-file:second.png')
  resolveTableImage(f.editor, 'table', entries[0]!.inlineUrl, 'rove-file:first.png')
  const after = f.state.doc, urls: string[] = []
  after.descendants(node => { if (node.type.name === 'roveInlineImage') urls.push(node.attrs.url) })
  assert.deepEqual(urls, ['rove-file:first.png', 'rove-file:second.png', 'rove-file:picture.png', 'rove-file:picture.png'])
  assert.equal(after.textContent, before.textContent.replace('Lead ', ''))
  let replay = before
  for (const step of f.transactions) replay = Step.fromJSON(f.codec.schema, JSON.parse(JSON.stringify(step.toJSON()))).apply(replay).doc!
  assert.equal(replay.eq(after), true)
  assert.equal(undo(f.state, tr => f.editor.prosemirrorView.dispatch(tr)), true); assert.equal(f.state.doc.eq(before), true)
  assert.equal(redo(f.state, tr => f.editor.prosemirrorView.dispatch(tr)), true); assert.equal(f.state.doc.eq(after), true)
  const saved = f.codec.document(after, f.original)
  assert.equal(new NativeDocumentCodec(saved).node.eq(after), true)
})

test('native table image intake refuses outside/cross-cell ranges and read-only writing', () => {
  const f = fixture(), before = f.state
  assert.equal(tableImageRange(f.state, 2), undefined)
  assert.equal(tableImageRange(f.state, f.pos, f.pos + 12), undefined)
  assert.equal(tableImageRange(f.state, -1), undefined)
  assert.equal(tableImageRange(f.state, 1e9), undefined)
  assert.deepEqual(insertTableImages(f.editor, ['outside.png'], 2), [])
  Object.defineProperty(f.editor, 'isEditable', { value: false })
  assert.deepEqual(insertTableImages(f.editor, ['readonly.png'], f.pos), [])
  assert.equal(f.state, before)
})

test('completed native inline uploads never overwrite removed or duplicate placeholders', () => {
  const f = fixture(), entry = insertTableImages(f.editor, ['private.png'], f.pos)[0]!
  const at = f.pos, node = f.state.doc.nodeAt(at)!
  f.editor.prosemirrorView.dispatch(f.state.tr.insert(at, node))
  const duplicated = f.state
  resolveTableImage(f.editor, 'table', entry.inlineUrl, 'rove-file:must-not-apply.png')
  assert.equal(f.state, duplicated)
  f.editor.prosemirrorView.dispatch(f.state.tr.delete(at, at + 2))
  const removed = f.state
  resolveTableImage(f.editor, 'table', entry.inlineUrl, 'rove-file:must-not-apply.png')
  assert.equal(f.state, removed)
})

test('inline details commit only the captured image and retain links, neighbors, native replay and one-step undo', () => {
  const f = fixture(), target = f.target(), before = f.state.doc
  f.editor.prosemirrorView.dispatch(closeHistory(f.state.tr))
  target.update({ ...target.initial, url: 'rove-file:replacement.png', alt: 'Changed', caption: 'New caption', width: 240, height: 110 })
  f.editor.prosemirrorView.dispatch(closeHistory(f.state.tr))
  const after = f.state.doc
  assert.deepEqual({ ...after.nodeAt(f.pos)!.attrs }, { ...before.nodeAt(f.pos)!.attrs, url: 'rove-file:replacement.png', alt: 'Changed', caption: 'New caption', width: 240, height: 110 })
  const images: string[] = []; after.descendants(node => { if (node.type.name === 'roveInlineImage') images.push(node.attrs.alt) })
  assert.deepEqual(images, ['Changed', 'Neighbor'])
  assert.equal(after.textContent, before.textContent)
  let wire = before
  for (const step of [...f.transactions]) wire = Step.fromJSON(f.codec.schema, JSON.parse(JSON.stringify(step.toJSON()))).apply(wire).doc!
  assert.equal(wire.eq(after), true)
  const saved = f.codec.document(after, f.original), reopened = new NativeDocumentCodec(saved)
  assert.deepEqual(reopened.document(reopened.node, saved), saved)
  assert.equal(undo(f.state, transaction => f.editor.prosemirrorView.dispatch(transaction)), true)
  assert.equal(f.state.doc.eq(before), true)
  assert.equal(redo(f.state, transaction => f.editor.prosemirrorView.dispatch(transaction)), true)
  assert.equal(f.state.doc.eq(after), true)
})

test('an unrelated earlier paragraph can move the live image position without invalidating its table', () => {
  const f = fixture(), target = f.target(), at = f.pos
  let text = 0; f.state.doc.descendants((node, pos) => { if (node.isText && node.text === 'Before') text = pos })
  f.dispatch(f.state.tr.insertText('Earlier ', text))
  assert.ok(f.pos > at); assert.equal(target.matches(), true)
  target.update({ ...target.initial, alt: 'Still the same image' })
  assert.equal(f.state.doc.nodeAt(f.pos)!.attrs.alt, 'Still the same image')
  assert.ok(f.state.doc.textContent.startsWith('Earlier Before'))
})

for (const change of ['image', 'neighbor', 'deleted-block', 'deleted-node'] as const) test(`stale ${change} cannot redirect a captured inline image edit`, () => {
  const f = fixture(), target = f.target()
  if (change === 'image') f.dispatch(f.state.tr.setNodeMarkup(f.pos, undefined, { ...f.state.doc.nodeAt(f.pos)!.attrs, alt: 'External image change' }))
  else if (change === 'neighbor') {
    let at = 0; f.state.doc.descendants((node, pos) => { if (node.isText && node.text === ' tail') at = pos })
    f.dispatch(f.state.tr.insertText('External ', at))
  } else if (change === 'deleted-block') {
    let at = 0, size = 0
    f.state.doc.descendants((node, pos) => { if (node.attrs.id === 'table') { at = pos; size = node.nodeSize; return false } })
    f.dispatch(f.state.tr.delete(at, at + size))
  }
  else f.dispatch(f.state.tr.delete(f.pos, f.pos + 1))
  const before = f.state.doc
  assert.equal(target.matches(), false)
  assert.throws(() => target.update({ ...target.initial, alt: 'Must not apply' }), { message: changedImage })
  assert.equal(f.state.doc.eq(before), true)
})

test('remounting an unchanged image view keeps the captured occurrence available for upload retry', () => {
  const f = fixture(), target = f.target()
  f.removeView()
  assert.equal(target.matches(), true)
  target.update({ ...target.initial, alt: 'Retried after upload lock' })
  const images: string[] = []
  f.state.doc.descendants(node => { if (node.type.name === 'roveInlineImage') images.push(node.attrs.alt) })
  assert.deepEqual(images, ['Retried after upload lock', 'Neighbor'])
})

test('resetting dimensions keeps the URL, alternative text, caption and authored link', () => {
  const f = fixture(), target = f.target()
  target.update({ ...target.initial, width: undefined, height: undefined })
  assert.deepEqual({ ...f.state.doc.nodeAt(f.pos)!.attrs }, { ...f.codec.node.nodeAt(f.pos)!.attrs, width: 0, height: 0 })
})

test('cell insertion appends one native image and retains existing content through wire replay, undo and reopen', () => {
  const f = fixture(), target = tableCellImageTarget(f.editor, 'table', 0, 0), before = f.state.doc
  assert.equal(target.inserting, true)
  f.editor.prosemirrorView.dispatch(closeHistory(f.state.tr))
  target.update({ url: 'rove-file:added.png', alt: 'Added', caption: 'Caption', name: 'added.png', width: 210, height: 105 })
  f.editor.prosemirrorView.dispatch(closeHistory(f.state.tr))
  const after = f.state.doc, images: string[] = []
  after.descendants(node => { if (node.type.name === 'roveInlineImage') images.push(node.attrs.alt) })
  assert.deepEqual(images, ['First', 'Added', 'Neighbor'])
  assert.equal(after.textContent, before.textContent)
  assert.equal(after.nodeAt(f.pos)!.eq(before.nodeAt(f.pos)!), true)
  let wire = before
  for (const step of [...f.transactions]) wire = Step.fromJSON(f.codec.schema, JSON.parse(JSON.stringify(step.toJSON()))).apply(wire).doc!
  assert.equal(wire.eq(after), true)
  const saved = f.codec.document(after, f.original), reopened = new NativeDocumentCodec(saved)
  assert.deepEqual(reopened.document(reopened.node, saved), saved)
  assert.equal(undo(f.state, transaction => f.editor.prosemirrorView.dispatch(transaction)), true)
  assert.equal(f.state.doc.eq(before), true)
  assert.equal(redo(f.state, transaction => f.editor.prosemirrorView.dispatch(transaction)), true)
  assert.equal(f.state.doc.eq(after), true)
  assert.equal(target.matches(), false)
  assert.throws(() => target.update(target.initial), { message: changedImageCell })
})

for (const [row, col, label] of [[0, 0, 'header'], [0, 1, 'empty header'], [1, 0, 'merged'], [1, 1, 'after merged']] as const) test(`image insertion preserves ${label} cell layout and its actual physical index`, () => {
  const f = fixture(note([{ id: 'table', type: 'table', content: { type: 'tableContent', headerRows: 1, columnWidths: [100, 120, 140], rows: [
    { cells: [[{ type: 'text', text: 'Header', styles: { bold: true } }], [], []] },
    { cells: [{ type: 'tableCell', props: { colspan: 2, textAlignment: 'right', backgroundColor: 'blue' }, content: [{ type: 'text', text: 'Merged\ntext', styles: { italic: true } }] }, [{ type: 'link', href: 'https://example.com', content: [{ type: 'text', text: 'Keep link', styles: {} }] }]] },
  ] } }]))
  const before = f.state.doc, target = tableCellImageTarget(f.editor, 'table', row, col)
  target.update({ ...target.initial, url: 'rove-file:new.png', alt: label })
  const after = f.state.doc
  let tableBefore: typeof before | undefined, tableAfter: typeof before | undefined
  before.descendants(node => { if (node.type.name === 'table') tableBefore = node })
  after.descendants(node => { if (node.type.name === 'table') tableAfter = node })
  tableBefore!.forEach((beforeRow, _offset, r) => beforeRow.forEach((beforeCell, _offset, c) => {
    const afterCell = tableAfter!.child(r).child(c)
    assert.deepEqual(afterCell.attrs, beforeCell.attrs)
    if (r === row && c === col) {
      assert.equal(afterCell.textContent, beforeCell.textContent)
      assert.equal(afterCell.lastChild!.lastChild!.type.name, 'roveInlineImage')
      assert.equal(afterCell.lastChild!.lastChild!.attrs.alt, label)
    } else assert.equal(afterCell.eq(beforeCell), true)
  }))
})

test('cell insertion tolerates view remount and unrelated preceding edits but refuses changed or removed tables', () => {
  const f = fixture(), target = tableCellImageTarget(f.editor, 'table', 0, 0)
  f.removeView()
  let at = 0; f.state.doc.descendants((node, pos) => { if (node.isText && node.text === 'Before') at = pos })
  f.dispatch(f.state.tr.insertText('Earlier ', at))
  assert.equal(target.matches(), true)
  f.state.doc.descendants((node, pos) => { if (node.isText && node.text === ' tail') at = pos })
  f.dispatch(f.state.tr.insertText('Changed ', at))
  const changed = f.state.doc
  assert.equal(target.matches(), false)
  assert.throws(() => target.update({ ...target.initial, url: 'rove-file:new.png' }), { message: changedImageCell })
  assert.equal(f.state.doc.eq(changed), true)
  const next = tableCellImageTarget(f.editor, 'table', 0, 1)
  let size = 0; f.state.doc.descendants((node, pos) => { if (node.attrs.id === 'table') { at = pos; size = node.nodeSize; return false } })
  f.dispatch(f.state.tr.delete(at, at + size))
  assert.equal(next.matches(), false)
})

test('missing cells, non-table targets and an empty candidate cannot create an image', () => {
  const f = fixture(), before = f.state.doc
  for (const [id, row, col] of [['before', 0, 0], ['missing', 0, 0], ['table', -1, 0], ['table', 0, 12], ['table', 2, 0], ['table', 0.5, 0]] as const)
    assert.throws(() => tableCellImageTarget(f.editor, id, row, col), { message: changedImageCell })
  const target = tableCellImageTarget(f.editor, 'table', 0, 0)
  assert.throws(() => target.update(target.initial), { message: 'Choose an image file.' })
  assert.equal(f.state.doc.eq(before), true)
})
