import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Transaction } from '@codemirror/state'
import { history, undo, undoDepth } from '@codemirror/commands'
import { keepSourceViewport, readingPosition, restoredViewport, sourceViewport } from '../src/client/source-viewport.js'
import { EditorController, type Draft, type EditorInfo, type Request } from '../src/client/controller.js'

test('reading metadata tolerates old and damaged records without losing recoverable source', () => {
  for (const value of [undefined, null, {}, 'invalid', { position: -1, yMargin: 0, xMargin: 0 },
    { position: 1, yMargin: Infinity, xMargin: 0 }, { position: 1.5, yMargin: 0, xMargin: 0 }]) assert.equal(readingPosition(value, 20), undefined)
  assert.deepEqual(readingPosition({ position: 50, yMargin: -2.5, xMargin: 4, unknown: true }, 20), { position: 20, yMargin: -2.5, xMargin: 4 })
})

test('reading anchors follow original source changes and undo without joining content history', () => {
  let state = EditorState.create({ doc: 'before\nreading\nafter', extensions: [sourceViewport, history()] })
  state = state.update({ effects: keepSourceViewport.of(restoredViewport({ position: 7, yMargin: -2, xMargin: 4 })), annotations: Transaction.addToHistory.of(false) }).state
  assert.equal(undoDepth(state), 0)
  state = state.update({ changes: { from: 0, insert: 'new\n' } }).state
  assert.equal(state.field(sourceViewport)?.saved?.position, 11)
  assert.equal(state.selection.main.head, 0, 'reading is independent of the caret')
  assert.equal(undo({ state, dispatch: transaction => { state = transaction.state } }), true)
  assert.equal(state.doc.toString(), 'before\nreading\nafter')
  assert.deepEqual(state.field(sourceViewport)?.saved, { position: 7, yMargin: -2, xMargin: 4 })
  state = state.update({ changes: { from: 0, to: state.doc.length, insert: 'short' } }).state
  assert.ok(state.field(sourceViewport)!.saved!.position <= 5)
})

test('original draft storage retains independent mapped source positions across restart and manual-save mode', async t => {
  const storage = new Map<string, string>(), files = new Map([['a.md', { text: 'before\nreading\nafter', version: '1' }], ['b.txt', { text: 'second\nreading\nafter', version: '1' }]])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const info: EditorInfo = { fileSync: true, name: 'reading', workspaceId: 'reading', root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  const request = (async (method, args) => {
    if (method === 'files.observe') return (args!.documents as { path: string; version: string }[]).map(row => ({ ...row, ...(row.version === files.get(row.path)!.version ? {} : { file: files.get(row.path) }) }))
    if (method === 'open') return files.get(args!.path as string)
    throw new Error('Unexpected write or request: ' + method)
  }) as Request
  const draft = (path: string): Draft => ({ path, text: files.get(path)!.text, base: files.get(path)!.text, version: '1', anchor: 0, head: 0, eol: '\n', readingPosition: { position: 7, yMargin: -3, xMargin: 0 } })
  const retained = { ...draft('a.md'), others: [draft('b.txt')] }
  let editor = new EditorController(info, request, () => {}, retained)
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  files.set('b.txt', { text: 'outside\nsecond\nreading\nafter', version: '2' }); await editor.observe()
  assert.equal(editor.recoveryDraft().others![0]!.readingPosition!.position, 15, 'hidden external changes map the saved text anchor')
  editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: 'local\n' })
  assert.equal(editor.recoveryDraft().readingPosition!.position, 13)
  await editor.prepareStop(); editor.dispose()
  editor = new EditorController(info, request, () => {})
  assert.equal(editor.recoveryDraft().readingPosition!.position, 13)
  assert.equal(editor.getSnapshot().dirty, true)
  assert.equal(files.get('a.md')!.text, retained.base, 'view persistence does not save a manual draft')
  await editor.open('b.txt')
  assert.equal(editor.recoveryDraft().readingPosition!.position, 15)
  assert.equal(editor.getSnapshot().dirty, false)
})
