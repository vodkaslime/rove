import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { DocumentSession } from '../src/client/documents.js'
import { captureSourceSelection } from '../src/client/source-selection.js'
import type { DocumentAgentBridge } from '../src/client/document-agent-session.js'
import { DocumentAgentRequests } from '../src/host/document-agent.js'
import { documentAgentPrompt, validateAgentRequest, type DocumentAgentAction, type DocumentAgentRequest } from '../src/shared/document-agent.js'
import { normalizedSource } from '../src/client/source-text.js'

async function fixture(t: test.TestContext, autoSave = true) {
  const original = '\ufeff---\r\nkeep: [1, true]\n---\r\n# Writing\n\nBefore **selected prose** after.\r\n\n![untouched](media/picture.svg)\n', path = 'writing.md'
  let disk = { text: original, version: 'one' }, version = 1, writes = 0, admitted: DocumentAgentRequest | undefined
  let readGate: (() => Promise<void>) | undefined
  const mailbox = new DocumentAgentRequests(), owner = mailbox.scope('/workspace'), prompts: string[] = []
  const request = (async (method, args) => {
    if (method === 'open') { const snapshot = { path, ...disk }, gate = readGate; readGate = undefined; await gate?.(); return snapshot }
    if (method === 'files.observe') return []
    if (method === 'save') { assert.equal(args!.version, disk.version); disk = { text: args!.text as string, version: String(++version) }; writes++; return { version: disk.version } }
    if (method === 'notes.agentBegin') { admitted = args as unknown as DocumentAgentRequest; return owner.begin(admitted) }
    if (method === 'notes.agentPoll') return owner.poll(args!.id as string)
    if (method === 'notes.agentForget') return owner.forget(args!.id as string)
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { fileSync: true, name: 'selection', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave } } }
  const text = normalizedSource(original), from = text.indexOf('selected prose'), to = from + 'selected prose'.length
  const editor = new EditorController(info, request, () => {}, { path, text: original, base: original, version: disk.version, anchor: from, head: to, eol: '\r\n' })
  const notes = new DocumentSession(info, request), selection = captureSourceSelection(editor)
  const bridge: DocumentAgentBridge = { async prepare() { return { sessionId: 'source-session', send: async prompt => { prompts.push(prompt) }, finished: () => false, dispose() {} } } }
  t.after(async () => { await notes.dispose(); editor.dispose(); owner.dispose() })
  const start = (action: DocumentAgentAction = 'rewrite') => notes.agent.startSource(editor, selection, action, action === 'translate' ? 'Chinese' : '', 'English', bridge)
  const reply = (text = 'clear prose', explain = false) => mailbox.submit({ requestId: admitted!.id, summary: 'Clarify the selected prose', replacements: explain ? [] : [{ id: 'part-1', text }], explanation: explain ? 'A short explanation.' : '' }, 'source-session', '/workspace')
  const result = () => notes.agent.getSnapshot()[0]!
  const ready = async () => { for (let i = 0; i < 100; i++) { if (['ready', 'error'].includes(result()?.phase)) return; await new Promise(resolve => setTimeout(resolve, 20)) }; assert.fail('Source selection did not settle') }
  return { original, editor, notes, selection, start, reply, result, ready, prompts, disk: () => disk.text, writes: () => writes,
    delayNextRead(gate: () => Promise<void>) { readGate = gate },
    outside(text: string) { disk = { text, version: String(++version) } }, request: () => admitted! }
}

test('Markdown selection prompts retain literal source semantics and the original strict mailbox shape', async t => {
  const f = await fixture(t); await f.start()
  assert.equal(f.request().format, 'markdown'); assert.deepEqual(f.request().parts, [{ id: 'part-1', text: 'selected prose' }])
  assert.match(f.prompts[0]!, /literal Markdown source selections/); assert.doesNotMatch(f.prompts[0]!, /keep:|picture\.svg/)
  validateAgentRequest(f.request())
  assert.throws(() => validateAgentRequest({ ...f.request(), format: 'html' } as unknown as DocumentAgentRequest))
  const { format: _, ...native } = f.request(); assert.match(documentAgentPrompt(native), /Use plain text, not Markdown syntax/)
})

test('source proposals wait for acceptance, autosave only the selected range and undo exact BOM and mixed newlines', async t => {
  const f = await fixture(t); await f.start(); f.reply(); await f.ready()
  assert.equal(f.result().phase, 'ready'); assert.equal(f.disk(), f.original); assert.equal(f.writes(), 0)
  await f.notes.agent.acceptSource(f.result().id); await f.editor.flushDocument(f.selection.documentId)
  assert.equal(f.disk(), f.original.replace('selected prose', 'clear prose'))
  await f.notes.agent.undoSource(f.result().id); await f.editor.flushDocument(f.selection.documentId)
  assert.equal(f.disk(), f.original); assert.equal(f.result().source!.phase, 'undone')
})

test('manual save preference remains authoritative and keyboard undo shares the accepted edit history', async t => {
  const f = await fixture(t, false); await f.start(); f.reply('rewritten prose'); await f.ready()
  await f.notes.agent.acceptSource(f.result().id); await new Promise(resolve => setTimeout(resolve, 500))
  assert.equal(f.writes(), 0); assert.equal(f.disk(), f.original); assert.ok(f.editor.getSnapshot().dirty)
  f.editor.undo(); assert.equal(f.editor.getSnapshot().text, normalizedSource(f.original))
  f.editor.redo(); await f.editor.save(); assert.equal(f.disk(), f.original.replace('selected prose', 'rewritten prose'))
})

test('reading refuses pending Agent acceptance and accepted-change undo without changing proposal state', async t => {
  const f = await fixture(t); await f.start(); f.reply(); await f.ready()
  f.editor.setReading(true)
  await assert.rejects(f.notes.agent.acceptSource(f.result().id), /Switch to editing/)
  assert.equal(f.result().source?.phase, 'pending'); assert.equal(f.disk(), f.original)
  f.editor.setReading(false); await f.notes.agent.acceptSource(f.result().id)
  const accepted = f.editor.getSnapshot().text
  f.editor.setReading(true)
  await assert.rejects(f.notes.agent.undoSource(f.result().id), /changed/)
  assert.equal(f.result().source?.phase, 'accepted'); assert.equal(f.editor.getSnapshot().text, accepted)
  f.editor.setReading(false); await f.notes.agent.undoSource(f.result().id)
  assert.equal(f.result().source?.phase, 'undone'); assert.equal(f.editor.recoveryDraft().text, f.original)
})

test('rejection, explanation and dismissal never write source content', async t => {
  const f = await fixture(t); await f.start(); f.reply(); await f.ready(); f.notes.agent.rejectSource(f.result().id)
  assert.equal(f.result().source!.phase, 'rejected'); assert.equal(f.writes(), 0)
  await f.start('explain'); f.reply('', true); await f.ready(); assert.equal(f.result().explanation, 'A short explanation.')
  await f.start(); const id = f.result().id; await f.notes.agent.dismiss(id)
  assert.throws(() => f.reply(), /expired/); assert.equal(f.notes.agent.getSnapshot().length, 0); assert.equal(f.disk(), f.original)
})

test('typing, external edits, renamed paths and closed buffers invalidate captured source requests', async t => {
  const f = await fixture(t, false); await f.start()
  f.editor.applyEdit({ ...f.editor.getSnapshot(), from: 0, to: 0, text: 'New typing.\n' }); f.reply(); await f.ready()
  assert.equal(f.result().phase, 'error'); assert.equal(f.result().source, undefined); assert.equal(f.disk(), f.original)
  await assert.rejects(f.editor.prepareSelection({ ...f.selection, path: 'renamed.md' }), /changed/)
  f.editor.newDocument(); f.editor.closeDocument(f.selection.documentId, true)
  await assert.rejects(f.editor.prepareSelection(f.selection), /changed/)
})

test('a fresh disk check rejects an outside change after preview and retains the accepted undo boundary', async t => {
  const f = await fixture(t); await f.start(); f.reply(); await f.ready()
  f.outside(f.original + 'External addition.\n')
  await assert.rejects(f.notes.agent.acceptSource(f.result().id), /changed/)
  assert.equal(f.writes(), 0); assert.match(f.disk(), /External addition/)
})

test('a completed own save during the disk read does not invalidate an unchanged selection', async t => {
  const f = await fixture(t)
  f.editor.applyEdit({ ...f.editor.getSnapshot(), from: f.editor.getSnapshot().text.length, to: f.editor.getSnapshot().text.length, text: 'New ending.\n' })
  const selection = { ...f.selection, revision: f.editor.getSnapshot().revision }
  // The read captures the old disk version; its response arrives after the
  // ordinary save has completed and cleared its in-flight marker.
  f.delayNextRead(() => f.editor.flushDocument(selection.documentId))
  await f.editor.prepareSelection(selection)
  assert.equal(f.writes(), 1); assert.equal(f.disk(), f.original + 'New ending.\r\n')
  f.outside(f.disk() + 'Outside edit.\n')
  await assert.rejects(f.editor.prepareSelection(selection), /changed/)
})

test('returning to an unchanged source permits review, while module stop withdraws pending results', async t => {
  const f = await fixture(t); await f.start(); f.editor.newDocument(); f.reply(); await f.ready()
  assert.equal(f.result().phase, 'ready')
  await assert.rejects(f.notes.agent.acceptSource(f.result().id), /changed/)
  f.editor.switchDocument(f.selection.documentId); await f.notes.agent.acceptSource(f.result().id)
  await f.editor.flushDocument(f.selection.documentId); assert.equal(f.disk(), f.original.replace('selected prose', 'clear prose'))
  f.editor.dispose(); await assert.rejects(f.notes.agent.undoSource(f.result().id), /no longer enabled/)
})
