import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { captureMarkdownTransfer } from '../src/client/content-transfer-target.js'

function fixture() {
  const storage = new Map<string, string>(), files = new Map([
    ['a.md', { path: 'a.md', text: '\ufeff# First\r\n\r\nOriginal prose.\n', version: '1' }],
    ['b.md', { path: 'b.md', text: '# Second\n\nIndependent prose.\n', version: '1' }],
  ])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const writes: string[] = []
  const info: EditorInfo = { fileSync: true, name: 'source-panes', workspaceId: 'source-panes', root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  const request = (async (method, args) => {
    if (method === 'files.observe') return (args!.documents as { path: string; version: string }[]).map(row => ({ ...row, ...(files.get(row.path)?.version === row.version ? {} : { file: files.get(row.path) }) }))
    const path = args?.path as string
    if (method === 'open') return files.get(path)
    if (method === 'save') {
      const current = files.get(path)!
      assert.equal(args!.version, current.version, 'only the original file owner writes its current version')
      const next = { path, text: args!.text as string, version: String(Number(current.version) + 1) }
      files.set(path, next); writes.push(path); return { version: next.version }
    }
    throw new Error('Unexpected request: ' + method)
  }) as Request
  return { info, request, files, writes, cleanup: () => Reflect.deleteProperty(globalThis, 'localStorage') }
}

test('same-file pane drops preserve the exact selected raw text, manual drafts and complete undo in both peers', async t => {
  const original = '\ufeff# First\r\n\r\nBefore alpha\nbeta\r\nafter.\n\nDestination.\r\n'
  const selected = 'alpha\nbeta\r\n'
  for (const copy of [false, true]) for (const before of [false, true]) await t.test(`${copy ? 'copy' : 'move'} ${before ? 'before' : 'after'}`, async () => {
    const f = fixture(); f.files.set('a.md', { path: 'a.md', text: original, version: '1' })
    const editor = new EditorController(f.info, f.request, () => {})
    try {
      await editor.open('a.md'); editor.prepareSourcePane(0); editor.prepareSourcePane(1)
      const text = editor.getSnapshot().text, from = text.indexOf('alpha'), to = text.indexOf('after.')
      editor['dispatch']({ selection: { anchor: from, head: to } })
      const source = editor.getPaneSnapshot(0), target = editor.getPaneSnapshot(1), at = before ? text.indexOf('Before') : text.indexOf('Destination') + 4
      const rawAt = before ? original.indexOf('Before') : original.indexOf('Destination') + 4
      const insertion = original.slice(0, rawAt) + selected + original.slice(rawAt)
      const expected = copy ? insertion : before ? insertion.slice(0, rawAt + selected.length) + insertion.slice(rawAt + selected.length).replace(selected, '') : original.replace(selected, '').replace('Dest', 'Dest' + selected)
      editor.dropSourceSelection(source, 0, target, 1, at, copy)
      assert.equal(editor.recoveryDraft().text, expected)
      assert.equal(editor.getPaneSnapshot(0).text, expected.replaceAll('\r\n', '\n'))
      assert.equal(editor.getSnapshot().text.slice(editor.getSnapshot().from, editor.getSnapshot().to), selected.replaceAll('\r\n', '\n'))
      assert.equal(f.files.get('a.md')!.text, original, 'manual saving never flushes to admit the drop')
      editor.undo(); assert.equal(editor.recoveryDraft().text, original)
      editor.activateSourcePane(0); assert.equal(editor.recoveryDraft().text, original, 'peer raw endings follow the original undo result')
      editor.activateSourcePane(1); editor.redo(); assert.equal(editor.recoveryDraft().text, expected)
      editor.activateSourcePane(0); assert.equal(editor.recoveryDraft().text, expected, 'peer raw endings follow redo')
      await editor.save(); assert.equal(f.files.get('a.md')!.text, expected); assert.deepEqual(f.writes, ['a.md'])
    } finally { editor.dispose(); f.cleanup() }
  })
})

test('same-file pane drops keep each earlier typing history and do not create history for overlapping moves', async t => {
  const f = fixture(), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); f.cleanup() })
  await editor.open('a.md'); editor.prepareSourcePane(0); editor.prepareSourcePane(1)
  const original = f.files.get('a.md')!.text
  editor.applyEdit({ ...editor.getSnapshot(), from: 1, to: 1, text: 'Left. ' })
  editor.activateSourcePane(1)
  editor.applyEdit({ ...editor.getSnapshot(), from: editor.getSnapshot().text.length, to: editor.getSnapshot().text.length, text: 'Right.' })
  editor.activateSourcePane(0)
  const at = editor.getSnapshot().text.indexOf('Original')
  editor['dispatch']({ selection: { anchor: at, head: at + 8 } })
  const source = editor.getPaneSnapshot(0), target = editor.getPaneSnapshot(1), before = editor.recoveryDraft().text
  for (const position of [at, at + 2, at + 8]) {
    editor.dropSourceSelection(source, 0, editor.getPaneSnapshot(1), 1, position, false)
    assert.equal(editor.recoveryDraft().text, before)
  }
  editor.dropSourceSelection(source, 0, editor.getPaneSnapshot(1), 1, target.text.length, false)
  assert.equal(editor.recoveryDraft().text, before.replace('Original', '') + 'Original')
  editor.undo(); assert.equal(editor.recoveryDraft().text, before)
  editor.activateSourcePane(0); editor.undo()
  assert.equal(editor.recoveryDraft().text, original + 'Right.')
  editor.activateSourcePane(1); editor.undo(); assert.equal(editor.recoveryDraft().text, original)
})

test('same-file pane drops refuse changed selections, replaced identities, reading panes and stale content without writes', async t => {
  const f = fixture(), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); f.cleanup() })
  await editor.open('a.md'); editor.prepareSourcePane(0); editor.prepareSourcePane(1)
  editor['dispatch']({ selection: { anchor: 2, head: 7 } })
  const source = editor.getPaneSnapshot(0), target = editor.getPaneSnapshot(1), drop = () => editor.dropSourceSelection(source, 0, target, 1, target.text.length, false)
  assert.throws(() => editor.dropSourceSelection({ ...source, instanceId: 'old' }, 0, target, 1, 1, false), /document changed/)
  editor['dispatch']({ selection: { anchor: 3, head: 7 } }); assert.throws(drop, /document changed/)
  editor['dispatch']({ selection: { anchor: 2, head: 7 } })
  editor.activateSourcePane(1); editor.setReading(true); assert.throws(drop, /document changed/)
  editor.setReading(false); editor.applyEdit({ ...editor.getSnapshot(), from: target.text.length, to: target.text.length, text: 'New writing.' })
  const changed = editor.recoveryDraft().text; assert.throws(drop, /document changed/)
  assert.equal(editor.recoveryDraft().text, changed); assert.deepEqual(f.writes, [])
})

test('captured Markdown transfer retains its pane, raw ranges and selection while another source pane is active', async t => {
  const f = fixture(), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); f.cleanup() })
  await editor.open('a.md'); editor.prepareSourcePane(0)
  const first = editor.getSnapshot().documentId
  editor.prepareSourcePane(1, first); editor.activateSourcePane(1); await editor.open('b.md')
  editor.activateSourcePane(0)
  const state = editor.getSnapshot()
  editor['dispatch']({ selection: { anchor: state.text.indexOf('Original'), head: state.text.indexOf('Original') + 8 } })
  const captured = captureMarkdownTransfer(editor, 0)
  editor.activateSourcePane(1)
  const active = editor.getSnapshot().documentId, transfer = await captured.prepare()
  assert.throws(() => editor.transferFile({ ...editor.getPaneSnapshot(0), instanceId: 'retired-instance' }, 0), /document changed/)
  assert.equal(editor.getSnapshot().documentId, active, 'preparation never activates the source or destination pane')
  assert.equal(transfer.text, f.files.get('a.md')!.text)
  assert.equal(transfer.text.slice(transfer.range.from, transfer.range.to), 'Original prose.')
  assert.equal(transfer.expanded, true, 'partial selections require review before moving their complete block')
  transfer.check()
  const other = editor.getSnapshot()
  editor.applyEdit({ ...other, from: other.text.length, to: other.text.length, text: 'Manual draft.' })
  await assert.rejects(editor.prepareTransferFile(editor.getPaneSnapshot(1), 1), /Save or resolve/)
  transfer.check()
  editor.activateSourcePane(0); editor['dispatch']({ selection: { anchor: 1 } })
  assert.throws(transfer.check, /document changed/)
  assert.deepEqual(f.writes, [])
})

test('transfer checkpoint restores independent source undo only after exact raw files return through the original writer', async t => {
  const f = fixture(), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); f.cleanup() })
  await editor.open('a.md'); editor.prepareSourcePane(0); editor.prepareSourcePane(1)
  const original = f.files.get('a.md')!.text, initial = editor.getSnapshot()
  editor.applyEdit({ ...initial, from: initial.text.length, to: initial.text.length, text: 'Before transfer.' }); await editor.save()
  const checkpoint = editor.transferCheckpoint(new Set(['a.md']))
  const before = f.files.get('a.md')!
  await editor.guardFileEdits(['a.md'], async () => { f.files.set('a.md', { ...before, text: '# Replaced externally\n', version: '3' }) })
  assert.equal(editor.matchesTransferCheckpoint(checkpoint[0]!), false)
  editor.restoreTransferCheckpoint(checkpoint)
  assert.equal(editor.getSnapshot().text, '# Replaced externally\n', 'a checkpoint cannot write or replace file content')
  await editor.guardFileEdits(['a.md'], async () => { f.files.set('a.md', { ...before, version: '4' }) })
  editor.restoreTransferCheckpoint(checkpoint)
  assert.equal(editor.matchesTransferCheckpoint(checkpoint[0]!), true)
  editor.undo(); await editor.save()
  assert.equal(f.files.get('a.md')!.text, original)
  assert.equal(editor.getPaneSnapshot(1).text, original.replaceAll('\r\n', '\n'))
})

test('retained transfer checkpoints protect source history attachments after their source buffer closes', async t => {
  const f = fixture(), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); f.cleanup() })
  f.files.set('a.md', { path: 'a.md', text: '![Retained](Notes/assets/' + 'a'.repeat(64) + '/image.png)\n', version: '1' })
  await editor.open('a.md'); editor.prepareSourcePane(0)
  const state = editor.getSnapshot()
  editor.applyEdit({ ...state, from: 0, to: state.text.length, text: 'Image removed, undo remains.' }); await editor.save()
  const checkpoints = editor.transferCheckpoint(new Set(['a.md']))
  await editor.open('b.md'); assert.equal(editor.closeDocument(state.documentId), true)
  assert.equal(editor.editingAttachments().references.length, 0)
  const held = editor.editingAttachments(checkpoints)
  assert.deepEqual(held.errors, [])
  assert.ok(held.references.some(row => JSON.stringify(row).includes('image.png')), 'the retained original undo state owns its attachment')
})

test('same-file source panes share exact bytes and one writer while mapping independent undo and reading modes', async t => {
  const f = fixture(), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); f.cleanup() })
  await editor.open('a.md'); editor.prepareSourcePane(0)
  const original = f.files.get('a.md')!.text, id = editor.getSnapshot().documentId
  editor.prepareSourcePane(1, id)
  let state = editor.getSnapshot()
  editor.applyEdit({ ...state, from: state.text.length, to: state.text.length, text: 'Left addition.' })
  assert.match(editor.getPaneSnapshot(1).text, /Left addition\.$/)
  editor.activateSourcePane(1); state = editor.getSnapshot()
  editor.applyEdit({ ...state, from: 1, to: 1, text: 'Right prefix. ' })
  editor.activateSourcePane(0); editor.undo()
  assert.equal(editor.recoveryDraft().text, original.slice(0, 1) + 'Right prefix. ' + original.slice(1))
  editor.activateSourcePane(1); editor.undo()
  assert.equal(editor.recoveryDraft().text, original)
  editor.redo(); editor.activateSourcePane(0); editor.redo()
  assert.equal(editor.recoveryDraft().text, original.slice(0, 1) + 'Right prefix. ' + original.slice(1) + 'Left addition.')
  editor.setReading(true)
  assert.equal(editor.getPaneSnapshot(0).reading, true)
  assert.equal(editor.getPaneSnapshot(1).reading, false)
  editor.activateSourcePane(1); await editor.save()
  assert.deepEqual(f.writes, ['a.md'])
  assert.equal(f.files.get('a.md')!.text, editor.recoveryDraft().text)
  assert.equal(editor.getPaneSnapshot(0).dirty, false)
  assert.equal(editor.getPaneSnapshot(1).dirty, false)
})

test('different source panes retain manual drafts, identities and local view modes through restart and outside edits', async t => {
  const f = fixture(); let editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); f.cleanup() })
  await editor.open('a.md'); editor.prepareSourcePane(0)
  const first = editor.getSnapshot().documentId
  editor.prepareSourcePane(1, first); editor.activateSourcePane(1); await editor.open('b.md')
  const second = editor.getSnapshot().documentId, state = editor.getSnapshot()
  editor.applyEdit({ ...state, from: state.text.length, to: state.text.length, text: 'Unsaved writing.' })
  editor.setReading(true)
  assert.equal(editor.getPaneSnapshot(0).path, 'a.md')
  await editor.prepareStop(); editor.dispose(); editor = new EditorController(f.info, f.request, () => {})
  assert.equal(editor.getPaneSnapshot(0).documentId, first)
  assert.equal(editor.getPaneSnapshot(1).documentId, second)
  assert.equal(editor.getPaneSnapshot(1).reading, true)
  assert.match(editor.getPaneSnapshot(1).text, /Unsaved writing\.$/)
  assert.equal(f.writes.length, 0)
  const outside = '\ufeff# First\r\n\r\nOutside replacement.\n'
  f.files.set('a.md', { path: 'a.md', text: outside, version: '2' }); await editor.observe()
  editor.activateSourcePane(0)
  assert.equal(editor.recoveryDraft().text, outside)
  assert.match(editor.getPaneSnapshot(1).text, /Unsaved writing\.$/)
  assert.equal(f.files.get('b.md')!.text, '# Second\n\nIndependent prose.\n')
})

test('retained source tabs keep each pane presentation and map peer edits through hidden histories', async t => {
  const f = fixture(), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); f.cleanup() })
  await editor.open('a.md'); editor.prepareSourcePane(0)
  const first = editor.getSnapshot().documentId
  editor.prepareSourcePane(1, first)
  editor.setMarkdownMode('source')
  let state = editor.getSnapshot()
  editor.applyEdit({ ...state, from: state.text.length, to: state.text.length, text: 'Left edit.' })
  editor.setReading(true)
  await editor.open('b.md')
  editor.activateSourcePane(1)
  state = editor.getSnapshot()
  editor.applyEdit({ ...state, from: state.text.length, to: state.text.length, text: 'Right edit.' })
  editor.activateSourcePane(0); editor.prepareSourcePane(0, first)
  assert.equal(editor.getSnapshot().reading, true)
  assert.equal(editor.getSnapshot().markdownMode, 'source')
  assert.equal(editor.getPaneSnapshot(1).reading, false)
  assert.equal(editor.getPaneSnapshot(1).markdownMode, 'live')
  editor.setReading(false); editor.undo()
  assert.equal(editor.recoveryDraft().text, f.files.get('a.md')!.text + 'Right edit.')
  editor.activateSourcePane(1); editor.undo()
  assert.equal(editor.recoveryDraft().text, f.files.get('a.md')!.text)
  assert.equal(f.writes.length, 0)
})

test('discarding shared source content replaces both views without retaining stale file histories', async t => {
  const f = fixture(), editor = new EditorController(f.info, f.request, () => {})
  t.after(() => { editor.dispose(); f.cleanup() })
  await editor.open('a.md'); editor.prepareSourcePane(0); editor.prepareSourcePane(1)
  const old = editor.getSnapshot().documentId, state = editor.getSnapshot()
  editor.applyEdit({ ...state, from: state.text.length, to: state.text.length, text: 'Discard me.' })
  await editor.open('a.md', false, true)
  const replacement = editor.getSnapshot().documentId
  assert.notEqual(replacement, old)
  for (const slot of [0, 1]) {
    editor.activateSourcePane(slot)
    assert.equal(editor.getSnapshot().documentId, replacement)
    assert.equal(editor.recoveryDraft().text, f.files.get('a.md')!.text)
    assert.equal(editor.getSnapshot().canUndo, false)
  }
  editor.discardDraft()
  for (const slot of [0, 1]) {
    editor.activateSourcePane(slot)
    assert.equal(editor.getSnapshot().path, '')
    assert.equal(editor.getSnapshot().text, '')
    assert.equal(editor.getSnapshot().canUndo, false)
  }
  assert.equal(f.writes.length, 0)
})
