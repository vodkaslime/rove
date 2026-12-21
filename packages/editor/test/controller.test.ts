import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorService } from '../src/client/service.js'
import { type EditorInfo, type Request } from '../src/client/controller.js'

const info: EditorInfo = { name: 'notes', workspaceId: 'workspace-one', root: '/work', maxBytes: 196608,
  settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
function fixture(t: test.TestContext) {
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) } })
  const service = new EditorService()
  t.after(async () => { await service.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  return { service, data }
}

test('composed edits are undoable, version-fenced and recover after module withdrawal', async t => {
  const { service } = fixture(t)
  const request = (async (method: string) => method === 'open' ? { path: 'notes.md', text: '# Notes\n', version: 'v1' } : info.settings) as Request
  let editor = service.create(info, request)
  await editor.open('notes.md')
  const target = editor.getSnapshot()
  service.applyEdit(editor.id, { ...target, from: target.text.length, to: target.text.length, text: 'command output' })
  assert.equal(editor.getSnapshot().text, '# Notes\ncommand output')
  assert.equal(editor.getSnapshot().durable, true)
  assert.throws(() => service.applyEdit(editor.id, { ...target, text: 'stale' }), /changed/)
  editor.undo(); assert.equal(editor.getSnapshot().text, '# Notes\n')
  editor.redo(); assert.equal(editor.getSnapshot().text, '# Notes\ncommand output')
  const beforeStop = editor.getSnapshot()
  editor.dispose(); assert.deepEqual(service.list(info.workspaceId), [])
  assert.throws(() => service.get(editor.id), /unavailable/)
  editor = service.create(info, request)
  assert.equal(editor.getSnapshot().text, '# Notes\ncommand output')
  assert.equal(editor.getSnapshot().dirty, true)
  assert.throws(() => service.applyEdit(editor.id, { ...beforeStop, text: 'old activation' }), /changed/)
  const second = service.create({ ...info, workspaceId: 'workspace-two' }, request)
  assert.equal(second.getSnapshot().text, '')
})

test('pending reads cannot replace newer edits and pending saves retain subsequent typing', async t => {
  const { service } = fixture(t)
  let finish: (value: unknown) => void = () => {}
  const request = (() => new Promise(resolve => { finish = resolve })) as Request
  const editor = service.create(info, request)
  const opening = editor.open('notes.md')
  // A CodeMirror transaction during an asynchronous read, as with actual typing.
  const internal = editor as unknown as { dispatch(spec: { changes: { from: number; insert: string } }): void }
  internal.dispatch({ changes: { from: 0, insert: 'keep new typing' } })
  finish({ path: 'notes.md', text: 'old read', version: 'v1' }); await opening
  assert.equal(editor.getSnapshot().text, 'keep new typing')
  assert.match(editor.getSnapshot().error, /changed while opening/)
  const saving = editor.save('new.md')
  internal.dispatch({ changes: { from: 0, insert: 'later ' } })
  finish({ version: 'v2' }); await saving
  assert.equal(editor.getSnapshot().text, 'later keep new typing')
  assert.equal(editor.getSnapshot().dirty, true)
})

test('save errors preserve text and original recovery reports unavailable storage', async t => {
  const { service } = fixture(t)
  const editor = service.create(info, (async () => { throw new Error('FS_STALE_VERSION') }) as Request)
  const current = editor.getSnapshot()
  service.applyEdit(editor.id, { ...current, text: 'retain me' })
  await editor.save('notes.md')
  assert.match(editor.getSnapshot().error, /STALE_VERSION/)
  assert.equal(editor.getSnapshot().text, 'retain me')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {} } })
  service.applyEdit(editor.id, { ...editor.getSnapshot(), from: 0, to: 0, text: 'still ' })
  assert.equal(editor.getSnapshot().durable, false)
  assert.equal(editor.getSnapshot().text, 'still retain me')
  editor.dispose()
  assert.equal(service.hasUnstoredDrafts(), true)
  const restored = service.create(info, (async () => info.settings) as Request)
  assert.equal(restored.getSnapshot().text, 'still retain me')
  restored.discardDraft()
  assert.equal(restored.getSnapshot().text, '')
  assert.equal(restored.getSnapshot().dirty, false)
})

test('UTF-8 BOM and CRLF survive a composed edit, settings reconfiguration and save', async t => {
  const { service } = fixture(t)
  let saved = ''
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'open') return { path: 'notes.md', text: '\ufeff# Notes\r\n', version: 'v1' }
    saved = String(args?.text); return { version: 'v2' }
  }) as Request
  const editor = service.create(info, request)
  await editor.open('notes.md')
  const target = editor.getSnapshot()
  service.applyEdit(editor.id, { ...target, from: target.text.length, to: target.text.length, text: 'one\ntwo\n' })
  editor.adoptSettings({ ...info.settings, revision: 1, value: { ...info.settings.value, fontSize: 19 } })
  editor.undo(); assert.equal(editor.getSnapshot().text, '\ufeff# Notes\n')
  editor.redo(); await editor.save()
  assert.equal(saved, '\ufeff# Notes\r\none\r\ntwo\r\n')
  assert.equal(editor.getSnapshot().dirty, false)
})

test('documents retain separate histories, reject stale insertions and recover all drafts', async t => {
  const { service } = fixture(t)
  const request = (async (method: string, args?: Record<string, unknown>) => method === 'open'
    ? { path: args?.path, text: String(args?.path), version: 'v1' } : { version: 'v2' }) as Request
  let editor = service.create(info, request)
  await editor.open('one.txt')
  const first = editor.getSnapshot()
  editor.applyEdit({ ...first, from: 0, to: 0, text: 'edited ' })
  await editor.open('two.json')
  assert.equal(editor.getSnapshot().language, 'json')
  assert.equal(editor.getSnapshot().documents.length, 2)
  const second = editor.getSnapshot()
  assert.throws(() => editor.applyEdit({ ...first, text: 'stale' }), /changed/)
  editor.applyEdit({ ...second, from: 0, to: 0, text: 'second ' })
  assert.equal(editor.closeDocument(first.documentId), false)
  editor.switchDocument(first.documentId)
  assert.equal(editor.getSnapshot().text, 'edited one.txt')
  editor.undo(); assert.equal(editor.getSnapshot().text, 'one.txt')
  editor.redo(); assert.equal(editor.getSnapshot().text, 'edited one.txt')
  await editor.save('two.json')
  assert.match(editor.getSnapshot().error, /already open/)
  editor.dispose(); editor = service.create(info, request)
  assert.equal(editor.getSnapshot().documents.length, 2)
  assert.equal(editor.getSnapshot().text, 'edited one.txt')
  const restoredSecond = editor.getSnapshot().documents.find(doc => doc.path === 'two.json')!
  editor.switchDocument(restoredSecond.id)
  assert.equal(editor.getSnapshot().text, 'second two.json')
  assert.equal(editor.getSnapshot().canUndo, false)
  assert.equal(editor.closeDocument(restoredSecond.id, true), true)
  assert.equal(editor.getSnapshot().text, 'edited one.txt')
  assert.equal(editor.getSnapshot().documents.length, 1)
})

test('built-in identity is separate from a same-named template and hidden drafts survive storage failure', async t => {
  const { service } = fixture(t)
  const request = (async () => info.settings) as Request
  const builtin = service.create({ ...info, identity: 'builtin:text-editor' }, request)
  let editor = service.create(info, request)
  const first = editor.getSnapshot()
  editor.applyEdit({ ...first, text: 'hidden unsaved draft' })
  editor.newDocument()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {} } })
  editor.localize({ Find: 'Find' })
  assert.equal(editor.getSnapshot().dirty, false)
  assert.equal(editor.getSnapshot().anyDirty, true)
  editor.dispose()
  assert.equal(service.hasUnstoredDrafts(), true)
  editor = service.create(info, request)
  const dirty = editor.getSnapshot().documents.find(doc => doc.dirty)!
  editor.switchDocument(dirty.id)
  assert.equal(editor.getSnapshot().text, 'hidden unsaved draft')
  assert.equal(builtin.getSnapshot().text, '')
})
