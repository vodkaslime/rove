import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from './desktop-runtime.js'
import { editorHostFixture } from './editor-host-fixture.js'
import { EditorController, type EditorInfo, type Request } from '../../editor/src/client/controller.js'
import type { LiveTextJoined, LiveTextResponse } from '../../editor/src/shared/live-text.js'
import type { SourceHistoryList, SourceHistoryRevision } from '../../editor/src/shared/source-history.js'

async function fixture(t: test.TestContext, text = '\ufeff# Shared\r\n\nWriting\r\n') {
  const root = await mkdtemp(join(tmpdir(), 'rove-live-text-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const controllers: EditorController[] = []
  t.after(async () => { for (const editor of controllers) editor.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  await writeFile(join(root, 'note.md'), text)
  const connect = async (name: string, role: 'read' | 'write' = 'write', live = true) => {
    const call = await editorHostFixture(runtime.ctx, name), info = await call<EditorInfo>('info')
    info.settings.value.autoSave = false
    const initial = await call<{ path: string; text: string; version: string }>('open', { path: 'note.md' })
    let fail = false, lose = false, wholeSaves = 0
    const request = (async (method, args) => {
      if (method === 'save') wholeSaves++
      if (method === 'liveText.exchange' && fail) throw new Error('Disconnected fixture')
      const result = await call(method, args)
      if (method === 'liveText.exchange' && lose) { lose = false; throw new Error('Lost acknowledgment fixture') }
      return result
    }) as Request
    const editor = new EditorController(info, request, () => {}, { ...initial, base: initial.text, anchor: 0, head: 0, eol: '\r\n' })
    controllers.push(editor); if (live) await editor.joinLiveText(role)
    const edit = (from: number, to: number, text: string) => editor.applyEdit({ ...editor.getSnapshot(), from, to, text })
    return { editor, call, edit, fail: (value = true) => { fail = value }, lose: () => { lose = true }, get wholeSaves() { return wholeSaves },
      flush: () => editor.flushDocument(editor.getSnapshot().documentId, true) }
  }
  return { root, runtime, connect, text, read: () => readFile(join(root, 'note.md'), 'utf8'),
    async restore(draft: ReturnType<EditorController['recoveryDraft']>) {
      const call = await editorHostFixture(runtime.ctx, 'restored'), info = await call<EditorInfo>('info')
      info.settings.value.autoSave = false
      const editor = new EditorController(info, call, () => {}, JSON.parse(JSON.stringify(draft)))
      controllers.push(editor); await editor.observe(); return editor
    } }
}

test('independent original Host modules converge, autosave, undo and retain exact file history', async t => {
  const f = await fixture(t), a = await f.connect('left'), b = await f.connect('right')
  a.edit(2, 2, 'A'); b.edit(4, 4, 'B'); await a.flush(); await b.flush(); await a.flush()
  const text = f.text.slice(0, 2) + 'A' + f.text.slice(2, 4) + 'B' + f.text.slice(4)
  assert.equal(await f.read(), text); assert.equal(a.editor.recoveryDraft().text, text); assert.equal(b.editor.recoveryDraft().text, text)
  assert.equal(a.editor.getSnapshot().dirty, false); assert.equal(b.editor.getSnapshot().dirty, false)
  assert.equal(a.wholeSaves + b.wholeSaves, 0); assert.equal(a.editor.getSnapshot().autoSave, true)
  a.editor.undo(); await a.flush(); await b.flush()
  assert.equal(await f.read(), f.text.slice(0, 4) + 'B' + f.text.slice(4))
  a.editor.redo(); await a.flush(); await b.flush(); assert.equal(await f.read(), text)
  const history = await a.call<SourceHistoryList>('files.history', { path: 'note.md' })
  const revisions = await Promise.all(history.entries.map(row => a.call<SourceHistoryRevision>('files.historyRevision', { path: 'note.md', key: row.key })))
  assert.ok(revisions.some(row => row.text === f.text)); assert.ok(revisions.some(row => row.text === text))
  await a.editor.leaveLiveText(); assert.equal(a.editor.getSnapshot().liveEditing, undefined); assert.equal(a.editor.getSnapshot().autoSave, false)
  assert.equal(f.runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})

test('original Client recovery retains disconnected edits and retry does not duplicate an acknowledged save', async t => {
  const f = await fixture(t, 'abc\r\n'), a = await f.connect('left'), b = await f.connect('right')
  a.fail(); a.edit(1, 1, 'A'); await a.flush()
  assert.match(a.editor.getSnapshot().liveEditing!.error, /Disconnected/); assert.equal(a.editor.recoveryDraft().text, 'aAbc\r\n')
  b.edit(2, 2, 'B'); await b.flush(); await a.editor.observe(); assert.equal(a.editor.getSnapshot().conflict, false)
  a.fail(false); a.lose(); await a.flush(); assert.match(a.editor.getSnapshot().liveEditing!.error, /Lost acknowledgment/)
  assert.equal(await f.read(), 'aAbBc\r\n'); a.edit(2, 2, 'Z'); await a.flush(); await b.flush()
  assert.equal(await f.read(), 'aAZbBc\r\n'); assert.equal(a.editor.getSnapshot().dirty, false); assert.equal(a.wholeSaves, 0)
})

test('joining Markdown refreshes a clean pane before its periodic observation catches a peer save', async t => {
  const f = await fixture(t), a = await f.connect('joining', 'write', false), b = await f.connect('peer')
  await a.editor.observe()
  b.edit(2, 2, 'Fresh'); await b.flush()
  assert.notEqual(a.editor.recoveryDraft().text, await f.read())
  await a.editor.joinLiveText()
  assert.equal(a.editor.recoveryDraft().text, await f.read())
  assert.equal(a.editor.getSnapshot().dirty, false); assert.equal(a.editor.getSnapshot().liveEditing!.error, '')
  assert.equal(a.wholeSaves, 0)
})

for (const acknowledged of [false, true]) test(`exact Markdown recovery merges a ${acknowledged ? 'lost-acknowledgment' : 'disconnected'} draft without resending old room edits`, async t => {
  const f = await fixture(t, '\ufeffFirst\r\n\nLast\r\n'), a = await f.connect('left'), b = await f.connect('right')
  if (acknowledged) a.lose(); else a.fail()
  a.edit(2, 2, 'Recovered once'); await a.flush()
  const pending = a.editor.recoveryDraft()
  a.fail(); a.editor.dispose()
  await b.flush(); const length = b.editor.getSnapshot().text.length
  b.edit(length, length, 'Peer'); await b.flush()
  const diskBeforeRecovery = await f.read(), restored = await f.restore(pending), snapshot = restored.getSnapshot()
  assert.equal(snapshot.conflict, true); assert.equal(await f.read(), diskBeforeRecovery)
  assert.equal(restored.recoveryDraft().text, pending.text)
  await restored.resolveExternal('merge', { documentId: snapshot.documentId, revision: snapshot.revision, version: snapshot.external!.version })
  await restored.flushDocument(snapshot.documentId, true)
  assert.equal(await f.read(), f.text.slice(0, 2) + 'Recovered once' + f.text.slice(2) + 'Peer')
  assert.equal(restored.getSnapshot().dirty, false); assert.equal(restored.getSnapshot().liveEditing, undefined)
  await b.flush()
  if (acknowledged) assert.equal(b.editor.getSnapshot().liveEditing!.error, '')
  else assert.match(b.editor.getSnapshot().liveEditing!.error, /outside/)
})

test('read-only followers use original read-only editor state and cannot submit writer updates', async t => {
  const f = await fixture(t, 'abc'), writer = await f.connect('writer'), reader = await f.connect('reader', 'read')
  reader.editor.setReading(false); assert.equal(reader.editor.getSnapshot().reading, true)
  assert.throws(() => reader.edit(0, 0, 'X'), /Switch to editing/)
  writer.edit(1, 1, 'W'); await writer.flush(); await reader.flush(); assert.equal(reader.editor.getSnapshot().text, 'aWbc')
  await reader.editor.leaveLiveText(); assert.equal(reader.editor.getSnapshot().reading, false)
})

test('outside edits pause collaboration and leave routes the retained draft through original comparison', async t => {
  const f = await fixture(t, 'abc'), a = await f.connect('left')
  a.fail(); a.edit(1, 1, 'local'); await a.flush(); await writeFile(join(f.root, 'note.md'), 'outside')
  a.fail(false); await a.flush(); assert.match(a.editor.getSnapshot().liveEditing!.error, /outside/)
  await a.editor.leaveLiveText()
  const snapshot = a.editor.getSnapshot(); assert.equal(snapshot.conflict, true); assert.equal(snapshot.external?.text, 'outside')
  assert.equal(a.editor.recoveryDraft().text, 'alocalbc'); assert.equal(await f.read(), 'outside'); assert.equal(a.wholeSaves, 0)
})

test('module scopes bind participant handles and explicit leave retires old room credentials', async t => {
  const f = await fixture(t, 'abc'), a = await f.connect('left'), b = await f.connect('right')
  const file = await a.call<{ version: string }>('open', { path: 'note.md' })
  const joined = await a.call<LiveTextJoined>('liveText.join', { path: 'note.md', fileVersion: file.version, role: 'write' })
  await assert.rejects(b.call('liveText.exchange', { ...joined, updates: [] }), /ended/)
  const reply = await a.call<LiveTextResponse>('liveText.exchange', { ...joined, updates: [] }); assert.equal(reply.version, 0)
  await a.call('liveText.leave', { ...joined }); await assert.rejects(a.call('liveText.exchange', { ...joined, updates: [] }), /ended/)
  assert.throws(() => a.editor.closeDocument(a.editor.getSnapshot().documentId), /Leave live/)
  await assert.rejects(a.editor.save('other.md'), /Leave live/)
})
