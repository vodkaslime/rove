import test from 'node:test'
import assert from 'node:assert/strict'
import { StateEffect, Text } from '@codemirror/state'
import { EditorController, MAX_BYTES, type EditorInfo, type Request } from '../src/client/controller.js'
import { sourceByteLength, replaceRawSource } from '../src/client/source-text.js'
import { keepSourceViewport, restoredViewport } from '../src/client/source-viewport.js'
import { changeSourceAttachment } from '../src/client/source-attachments.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'

const encodedSize = (text: string) => new TextEncoder().encode(text).length
const refresh = StateEffect.define<null>()

test('incremental source sizes match UTF-8 across shared trees, Unicode boundaries and edits', () => {
  let doc = Text.of(Array.from({ length: 2000 }, (_, index) => index + ' 中文 😀 \ud800\n\udfff'.replace('\n', '')).concat(['\ud800', '\udc00', '']))
  assert.ok(doc.children, 'the corpus exercises branch boundaries as well as leaves')
  const original = doc
  for (let index = 0; index < 90; index++) {
    assert.equal(sourceByteLength(doc), encodedSize(doc.toString()))
    const from = (index * 787) % doc.length, to = Math.min(doc.length, from + index % 19)
    const insert = ['😀', '\ud800', '\udfff', '\n', '中文\r\n', '', 'e\u0301'][index % 7]!
    doc = doc.replace(from, to, Text.of(insert.split('\n')))
  }
  assert.equal(sourceByteLength(doc), encodedSize(doc.toString()))
  assert.equal(sourceByteLength(original), encodedSize(original.toString()), 'later edits cannot invalidate an older immutable snapshot')
  assert.equal(sourceByteLength(Text.empty), 0)
  const separated = Text.of(['\ud800', '\udc00'])
  assert.equal(sourceByteLength(separated), 7)
  assert.equal(sourceByteLength(separated.replace(1, 2, Text.empty)), 4, 'joining surrogate halves changes their UTF-8 size')
})

function fixture(t: test.TestContext) {
  const storage = new Map<string, string>(), writes: string[] = [], saved: string[] = []
  let readable = true, writable = true
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => { if (!readable) throw new Error('Read denied'); return storage.get(key) ?? null },
    setItem: (key: string, value: string) => { writes.push(key); if (writable) storage.set(key, value) },
  } })
  const info: EditorInfo = { name: 'writing', workspaceId: 'writing', root: '/workspace', maxBytes: MAX_BYTES,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  const files = new Map([
    ['first.md', '\ufeff# First\r\n\n中文 😀 "quoted" \\ text\r\n'],
    ['second.md', '# Second\n\nSeparate note.\n'],
  ])
  const request = (async (method, args) => {
    if (method === 'open') return { path: args!.path, text: files.get(args!.path as string)!, version: '1' }
    if (method === 'save') { saved.push(args!.text as string); return { version: '2' } }
    throw new Error('Unexpected request: ' + method)
  }) as Request
  const editors: EditorController[] = []
  const create = () => { const editor = new EditorController(info, request, () => {}); editors.push(editor); return editor }
  t.after(() => { readable = writable = true; for (const editor of editors) editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const key = 'rove.editor.draft.v1.writing:writing'
  const verify = (editor: EditorController) => {
    assert.equal(storage.get(key), JSON.stringify(editor.recoveryDraft()), 'original Store retains the complete plain draft immediately')
    assert.equal(editor.getSnapshot().durable, true)
    assert.equal(editor.getSnapshot().bytes, encodedSize(editor.recoveryDraft().text))
  }
  return { create, key, verify, files, storage, writes, saved, access: (read: boolean, write: boolean) => { readable = read; writable = write } }
}

test('presentation-only updates avoid whole-draft writes and still repair removed, corrupted or denied recovery', async t => {
  const f = fixture(t), editor = f.create()
  await editor.open('first.md'); editor.prepareSourcePane(0); editor.prepareSourcePane(1)
  editor.applyEdit({ ...editor.getSnapshot(), from: 1, to: 1, text: 'Immediate draft. ' }); f.verify(editor)
  const refreshDisplay = () => editor['dispatch']({ effects: refresh.of(null) })
  const written = f.writes.length
  refreshDisplay(); refreshDisplay()
  assert.equal(f.writes.length, written, 'a parser/widget refresh has no new recovery data')
  f.verify(editor)
  f.storage.delete(f.key); refreshDisplay(); f.verify(editor)
  assert.equal(f.writes.length, written + 1, 'removed recovery is repaired on the next unchanged transaction')
  f.storage.set(f.key, '{broken'); editor['publish']()
  assert.equal(editor.getSnapshot().durable, false, 'a status-only publication reads actual storage rather than a cached acknowledgement')
  assert.equal(f.writes.length, written + 1)
  f.access(true, false); refreshDisplay()
  assert.equal(editor.getSnapshot().durable, false)
  assert.equal(editor.getPaneSnapshot(0).durable, false)
  assert.equal(editor.getPaneSnapshot(1).durable, false)
  f.access(true, true); refreshDisplay(); f.verify(editor)
  f.access(false, true); refreshDisplay(); assert.equal(editor.getSnapshot().durable, false)
  f.access(true, true); refreshDisplay(); f.verify(editor)
  editor['dispatch']({ selection: { anchor: 2, head: 6 } }); f.verify(editor)
  assert.equal(JSON.parse(f.storage.get(f.key)!).anchor, 2)
  assert.equal(JSON.parse(f.storage.get(f.key)!).head, 6)
  const original = editor.recoveryDraft().text
  editor.dispose()
  const restored = f.create(); assert.equal(restored.recoveryDraft().text, original)
  assert.equal(restored.getSnapshot().from, 2); assert.equal(restored.getSnapshot().to, 6)
})

test('shared recovery retains independent files, panes, raw-only changes, viewport and late save typing', async t => {
  const f = fixture(t), editor = f.create()
  await editor.open('first.md'); editor.prepareSourcePane(0); editor.prepareSourcePane(1)
  const first = editor.getSnapshot().documentId
  editor.activateSourcePane(1); await editor.open('second.md')
  editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: 'Second draft. ' }); f.verify(editor)
  editor.activateSourcePane(0)
  const raw = editor.recoveryDraft().text.replaceAll('\r\n', '\n')
  editor['dispatch']({ effects: replaceRawSource.of(raw) }); f.verify(editor)
  assert.equal(editor.getSnapshot().bytes, encodedSize(raw))
  editor['dispatch']({ effects: keepSourceViewport.of(restoredViewport({ position: 2, yMargin: 0, xMargin: 0 })) })
  f.verify(editor)
  assert.deepEqual(editor.recoveryDraft().readingPosition, { position: 2, yMargin: 0, xMargin: 0 })
  editor.setReading(true); f.verify(editor)
  assert.equal(editor.getPaneSnapshot(0).reading, true); assert.equal(editor.getPaneSnapshot(1).reading, false)
  editor.setReading(false)
  const captured = editor.recoveryDraft().text, saving = editor.save()
  editor['dispatch']({ changes: { from: 0, insert: 'During save. ' } }); await saving; f.verify(editor)
  assert.equal(f.saved.at(-1), captured)
  assert.equal(editor.recoveryDraft().base, captured)
  assert.equal(editor.recoveryDraft().text, 'During save. ' + captured)
  assert.equal(editor.getSnapshot().dirty, true)
  const expected = editor.recoveryDraft()
  editor.dispose(); const restored = f.create()
  assert.equal(restored.getPaneSnapshot(0).documentId, first)
  assert.equal(restored.getPaneSnapshot(1).text, 'Second draft. ' + f.files.get('second.md'))
  assert.equal(restored.recoveryDraft().text, expected.text)
  assert.equal(restored.recoveryDraft().base, expected.base)
  assert.deepEqual(restored.recoveryDraft().readingPosition, expected.readingPosition)
})

test('attachment-only changes persist receipts, failures and cancellation without requiring text input', t => {
  const f = fixture(t), editor = f.create(), id = crypto.randomUUID()
  editor.prepareSourcePane(0); editor.prepareSourcePane(1)
  const attachment = { id, name: '中文 image.png', mediaType: 'image/png', at: 0 }
  editor['dispatch']({ effects: changeSourceAttachment.of({ id, value: attachment }) }); f.verify(editor)
  assert.equal(editor.getSnapshot().anyDirty, true)
  assert.deepEqual(editor.recoveryDraft().attachments, [attachment])
  const ref = { attachmentId: 'sha256:' + 'a'.repeat(64), name: attachment.name, bytes: 123 } as FileAttachmentRef
  const failed = { ...attachment, error: 'The file could not be imported.', ref }
  editor['dispatch']({ effects: changeSourceAttachment.of({ id, value: failed }) }); f.verify(editor)
  assert.deepEqual(editor.recoveryDraft().attachments, [failed])
  editor.dispose(); const restored = f.create()
  assert.deepEqual(restored.recoveryDraft().attachments, [failed])
  assert.equal(restored.getPaneSnapshot(0).anyDirty, true)
  const written = f.writes.length
  restored['dispatch']({ effects: refresh.of(null) })
  assert.equal(f.writes.length, written)
  restored['dispatch']({ effects: changeSourceAttachment.of({ id }) }); f.verify(restored)
  assert.deepEqual(restored.recoveryDraft().attachments, [])
  assert.equal(restored.getSnapshot().anyDirty, false)
})

test('the original source-size limit still handles multibyte insertions and undo exactly', async t => {
  const f = fixture(t), editor = f.create()
  editor['dispatch']({ changes: { from: 0, insert: 'a'.repeat(MAX_BYTES - 4) } })
  editor['dispatch']({ changes: { from: MAX_BYTES - 4, insert: '😀' } })
  assert.equal(editor.getSnapshot().bytes, MAX_BYTES)
  editor['dispatch']({ changes: { from: 0, insert: '中' } })
  await Promise.resolve()
  assert.equal(editor.getSnapshot().bytes, MAX_BYTES)
  assert.match(editor.getSnapshot().error, /limited to 1 MiB/)
  editor.undo(); assert.equal(editor.getSnapshot().text, '')
  editor.redo(); assert.equal(editor.getSnapshot().bytes, MAX_BYTES)
  f.verify(editor)
})
