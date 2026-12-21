import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'
import { history, isolateHistory, redo, undo } from '@codemirror/commands'
import { sourceAttachments, changeSourceAttachment, consumeSourceReplacement } from '../src/client/source-attachments.js'
import { sourcePeerTransactions } from '../src/client/source-panes.js'
import { fileText, sourceText, normalizedSource } from '../src/client/source-text.js'
import { validateSourceAttachments, type SourceAttachment } from '../src/shared/source-attachments.js'

const original = '\ufeffBefore\r\n\n/image\r\n\nAfter.\n'
function create(count = 2) {
  const text = normalizedSource(original), from = text.indexOf('/image'), to = from + 6
  const receipts: SourceAttachment[] = Array.from({ length: count }, () => ({ id: crypto.randomUUID(), name: 'image.svg', mediaType: 'image/svg+xml', at: to, replace: { from, to, text: '/image' } }))
  return EditorState.create({ doc: Text.of(text.split('\n')), extensions: [sourceText(original), history(), sourceAttachments.init(() => receipts)] })
}
test('outside edits map pending replacements; touching their input keeps receipts for explicit recovery', () => {
  const state = create(), shifted = state.update({ changes: { from: 1, insert: 'More ' } }).state
  const item = shifted.field(sourceAttachments)[0]!, before = state.field(sourceAttachments)[0]!
  assert.equal(item.replace!.from, before.replace!.from + 5); assert.equal(item.at, before.at! + 5)
  assert.ok(validateSourceAttachments(shifted.field(sourceAttachments), shifted.doc.length))
  for (const from of [item.replace!.from, item.replace!.from + 2, item.replace!.to]) {
    const changed = shifted.update({ changes: { from, insert: 'x' } }).state
    assert.ok(changed.field(sourceAttachments).every(item => item.at === null && item.replace === undefined))
    assert.equal(changed.field(sourceAttachments).length, 2)
    assert.ok(validateSourceAttachments(changed.field(sourceAttachments), changed.doc.length))
  }
})
test('one completed attachment consumes the request once and advances remaining receipts in both panes', () => {
  let state = create(), peer = state, item = state.field(sourceAttachments)[0]!, replace = item.replace!
  const transaction = state.update({ changes: { from: replace.from, to: replace.to, insert: '![](one.svg)\n' },
    effects: [changeSourceAttachment.of({ id: item.id }), consumeSourceReplacement.of(replace)], annotations: isolateHistory.of('full'), userEvent: 'input.attachment' })
  state = transaction.state; peer = sourcePeerTransactions(peer, [transaction]).at(-1)!.state
  assert.deepEqual(peer.field(sourceAttachments), state.field(sourceAttachments)); assert.equal(fileText(peer), fileText(state))
  const pending = state.field(sourceAttachments)[0]!
  assert.equal(pending.replace, undefined); assert.equal(pending.at, replace.from + '![](one.svg)\n'.length)
  assert.ok(validateSourceAttachments(state.field(sourceAttachments), state.doc.length))
  assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), original)
  assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), original.replace('/image', '![](one.svg)\r\n'))
  assert.equal(state.field(sourceAttachments).length, 1)
})
test('replacement receipts reject corrupt, out-of-bounds, multiline and mismatched anchors while retaining legacy receipts', () => {
  const state = create(1), item = state.field(sourceAttachments)[0]!, length = state.doc.length
  assert.ok(validateSourceAttachments([item], length))
  assert.ok(validateSourceAttachments([{ ...item, replace: undefined }], length))
  for (const value of [null, {}, { ...item.replace!, from: -1 }, { ...item.replace!, to: length + 1 }, { ...item.replace!, text: 'invalid' }, { ...item.replace!, text: '/imag\n' }])
    assert.equal(validateSourceAttachments([{ ...item, replace: value }], length), false)
  assert.equal(validateSourceAttachments([{ ...item, at: null }], length), false)
})
test('image receipts retain mapped multiline targets and presentation but reject malformed durable metadata', () => {
  const text = '> ![Multiple\n> lines](old.png)', from = 2, to = text.length
  const item: SourceAttachment = { id: crypto.randomUUID(), name: 'new.png', mediaType: 'image/png', at: to,
    replace: { from, to, text: text.slice(from), kind: 'image' }, image: { previous: { path: 'old.png', href: 'old.png' }, value: { alt: 'Multiple\nlines', width: 120, height: 60 } } }
  assert.ok(validateSourceAttachments([JSON.parse(JSON.stringify(item))], text.length))
  const state = EditorState.create({ doc: text, extensions: [sourceAttachments.init(() => [item])] })
  const moved = state.update({ changes: { from: 0, insert: 'Before\n' } }).state.field(sourceAttachments)[0]!
  assert.equal(moved.replace!.from, from + 7); assert.equal(moved.image!.value.alt, 'Multiple\nlines')
  const touched = state.update({ changes: { from: 5, insert: 'Changed' } }).state.field(sourceAttachments)[0]!
  assert.equal(touched.at, null); assert.equal(touched.replace, undefined); assert.deepEqual(touched.image, item.image)
  assert.ok(validateSourceAttachments([touched], text.length + 7))
  const second = { ...item, id: crypto.randomUUID() }
  const competing = state.update({ effects: changeSourceAttachment.of({ id: second.id, value: second }) }).state
  const completed = competing.update({ changes: { from, to, insert: '![New](new.png)' }, effects: [consumeSourceReplacement.of(item.replace!), changeSourceAttachment.of({ id: item.id })] }).state
  const pending = completed.field(sourceAttachments)[0]!
  assert.equal(pending.id, second.id); assert.equal(pending.at, null); assert.equal(pending.replace, undefined); assert.deepEqual(pending.image, item.image)
  for (const bad of [
    { ...item, image: undefined }, { ...item, replace: { ...item.replace!, kind: undefined } }, { ...item, batch: crypto.randomUUID() },
    { ...item, image: { ...item.image, value: { alt: 'Bad', height: 4 } } },
    { ...item, image: { ...item.image, previous: { path: '../outside.png', href: '../outside.png' } } },
  ]) assert.equal(validateSourceAttachments([bad], text.length), false)
})

test('replacement receipts accept existing managed images without admitting reserved or invalid asset paths', () => {
  const hash = 'a'.repeat(64), text = '![Imported](picture.png)'
  const item: SourceAttachment = { id: crypto.randomUUID(), name: 'replacement.png', mediaType: 'image/png', at: text.length,
    replace: { from: 0, to: text.length, text, kind: 'image' },
    image: { previous: { path: 'Notes/assets/' + hash + '/picture.png', href: 'picture.png' }, value: { alt: 'Imported' } } }
  for (const path of ['Notes/assets/' + hash + '/picture.png', 'Library/My notes/assets/' + hash + '/图.png', 'media/picture.png']) {
    const receipt = { ...item, image: { ...item.image!, previous: { path, href: 'picture.png' } } }
    assert.ok(validateSourceAttachments(JSON.parse(JSON.stringify([receipt])), text.length), path)
    assert.ok(validateSourceAttachments([{ ...receipt, at: null, replace: undefined }], text.length), path)
  }
  for (const path of ['Notes/assets/not-a-digest/picture.png', 'Notes/assets/' + hash + '/..', 'Notes/assets/' + hash + '/nested/picture.png',
    '.rove/assets/' + hash + '/picture.png', '../Notes/assets/' + hash + '/picture.png', '/Notes/assets/' + hash + '/picture.png',
    'Notes/assets/' + hash + '/bad\\name.png', 'Notes/assets/' + hash + '/bad\0name.png']) {
    assert.equal(validateSourceAttachments([{ ...item, image: { ...item.image!, previous: { path, href: 'picture.png' } } }], text.length), false, path)
  }
})
