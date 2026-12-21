import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Schema } from 'prosemirror-model'
import { EditorState, TextSelection } from 'prosemirror-state'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../../runtime/test/editor-host-fixture.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { DocumentSession } from '../src/client/documents.js'
import type { DocumentEditor } from '../src/client/document-blocks.js'
import type { EditorSelection } from '../src/shared/editor-selection.js'
import { readEditorSelection, selectionActionTarget } from '../src/client/selection-access.js'
import { EditorExtensionRun } from '../src/client/editor-extension-run.js'
import { normalizedSource } from '../src/client/source-text.js'
import type { EditorExtensionResult } from '../src/client/editor-extensions.js'

const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: '(text|formula)*' }, text: { group: 'inline' }, formula: { inline: true, group: 'inline', atom: true } } })
const deferred = <T = void>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done }); return { promise, resolve } }

async function fixture(t: test.TestContext, autoSave = false) {
  const root = await mkdtemp(join(tmpdir(), 'rove-selection-access-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  let releaseEditor = async () => {}
  t.after(async () => { await releaseEditor(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const host = await editorHostFixture(runtime.ctx, 'selection'), calls: string[] = []
  let readGate: (() => Promise<void>) | undefined
  const request: Request = async <T>(method: string, args?: Record<string, unknown>) => {
    calls.push(method); const result = await host<T>(method, args)
    if (method === 'open' && readGate) { const gate = readGate; readGate = undefined; await gate() }
    return result
  }
  const info = await request<EditorInfo>('info')
  info.settings = await request('configure', { revision: info.settings.revision, value: { autoSave } })
  const path = 'selection.md', original = '\uFEFF# Selection\r\n\r\nBefore **selected prose** after.\n![keep](media.svg)\r\n'
  await writeFile(join(root, path), original)
  const saved = await request<{ version: string }>('open', { path }), normalized = normalizedSource(original)
  const from = normalized.indexOf('selected prose'), to = from + 'selected prose'.length
  const source = new EditorController(info, request, () => {}, { path, text: original, base: original, version: saved.version, anchor: from, head: to, eol: '\r\n' })
  const notes = new DocumentSession(info, request), editor = Object.assign(source, { documents: notes })
  releaseEditor = async () => { notes.extensions.dispose(); await notes.dispose(); editor.dispose() }
  await notes.create('Selection native'); notes.selectSurface('source')
  const pm = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('Native before '), schema.node('formula'), schema.text(' after')]), schema.node('paragraph', null, schema.text('Next paragraph'))])
  let state = EditorState.create({ schema, doc: pm, selection: TextSelection.create(pm, 1, pm.content.size - 1) })
  // These domain cases exercise model selection and guards, not a mounted canvas.
  // The desktop case supplies the real BlockNote view and native transformations.
  const native = { get prosemirrorState() { return state }, isEditable: true } as DocumentEditor
  const view = () => native
  const provider = (run: (parts: { id: string; text: string }[], signal: AbortSignal) => EditorExtensionResult | Promise<EditorExtensionResult>) => notes.extensions.register({
    workspaceId: info.workspaceId, id: 'fixture.selection', kind: 'action', label: 'Selection action', surfaces: ['document', 'markdown'],
    run: (context, signal) => { assert.equal(context.document, undefined); assert.equal(context.source, undefined); return run(context.parts, signal) },
  })
  const action = (expected = readEditorSelection(editor, view)!) => selectionActionTarget(editor, view, expected, 'fixture.selection', 'en', 'dark')
  return { root, editor, notes, info, original, path, calls, view, provider, action,
    disk: () => readFile(join(root, path), 'utf8'),
    selection: () => readEditorSelection(editor, view),
    nativeSelection(from: number, to: number) { state = state.apply(state.tr.setSelection(TextSelection.create(pm, from, to))) },
    holdNextRead(gate: () => Promise<void>) { readGate = gate },
  }
}

test('public source selection reads only selected passages without requests, writes or navigation', async t => {
  const f = await fixture(t), before = f.editor.getSnapshot(), navigation = structuredClone(f.notes.getSnapshot().navigation), calls = f.calls.length
  const selected = f.selection()!
  assert.equal(selected.surface, 'markdown'); assert.deepEqual(selected.parts, [{ id: 'part-1', text: 'selected prose' }])
  assert.equal(selected.instanceId, before.instanceId); assert.equal(selected.from, before.from); assert.equal(selected.to, before.to)
  assert.equal('source' in selected, false); assert.equal('document' in selected, false); assert.equal('text' in selected, false)
  selected.parts[0]!.text = 'Caller mutation'; assert.equal(f.selection()!.parts[0]!.text, 'selected prose')
  assert.equal(f.calls.length, calls); assert.deepEqual(f.editor.getSnapshot(), before)
  assert.deepEqual(f.notes.getSnapshot().navigation, navigation); assert.equal(await f.disk(), f.original)
  f.editor.newDocument(); assert.equal(f.selection(), null)
})

test('native selection reads preserve atom boundaries and reject missing, changed and read-only pane targets', async t => {
  const f = await fixture(t); f.notes.selectSurface('document')
  const selection = f.selection()!
  assert.equal(selection.surface, 'document'); assert.deepEqual(selection.parts.map(part => part.text), ['Native before ', ' after', 'Next paragraph'])
  assert.equal(readEditorSelection(f.editor, () => undefined), null)
  f.provider(parts => ({ kind: 'replace', summary: 'Keep passages', parts }))
  const captured = f.action(selection)
  assert.deepEqual(captured.target.context.parts, selection.parts)
  f.nativeSelection(1, 4)
  assert.throws(() => f.action(selection), /document changed/)
  captured.target.check() // Caret movement after capture does not retarget a review.
  f.notes.setReading(true); assert.equal(f.selection(), null); assert.throws(() => captured.target.check(), /document changed/)
  f.notes.setReading(false)
  const current = f.selection()!
  assert.throws(() => f.action({ ...current, slot: 99 } as EditorSelection), /document changed/)
  f.notes.split(); assert.throws(() => captured.target.check(), /document changed/)
})

test('selection actions reuse original manual-save and undo owners and reject changed captures or providers', async t => {
  const f = await fixture(t), originalSelection = f.selection()!
  const stop = f.provider(parts => ({ kind: 'replace', summary: 'Clarify selected prose', parts: parts.map(part => ({ ...part, text: 'clear prose' })) }))
  for (const changed of [{ ...originalSelection, revision: originalSelection.revision + 1 }, { ...originalSelection, workspaceId: 'elsewhere' }, { ...originalSelection, from: 0 }, { ...originalSelection, parts: [{ id: 'part-1', text: 'different' }] }])
    assert.throws(() => f.action(changed), /document changed/)
  assert.throws(() => selectionActionTarget(f.editor, f.view, originalSelection, 'unknown.action', 'en', 'dark'), /no longer available/)
  let accessed = false
  assert.throws(() => f.action({ ...originalSelection, get parts() { accessed = true; return [] } }), /Invalid/); assert.equal(accessed, false)
  const prepared = f.action(), run = new EditorExtensionRun(f.notes.extensions, prepared.target)
  t.after(() => run.dispose())
  await run.start(prepared.provider); assert.equal(run.getSnapshot().phase, 'ready'); assert.equal(await f.disk(), f.original)
  await run.accept(); assert.match(f.editor.getSnapshot().text, /\*\*clear prose\*\*/); assert.equal(await f.disk(), f.original)
  stop(); await run.undo(); assert.equal(f.editor.getSnapshot().text, normalizedSource(f.original)); assert.equal(await f.disk(), f.original)
  assert.throws(() => f.action(), /no longer available/)
})

test('automatic selection edits save exact source and reject late surface changes at the final disk read', async t => {
  const f = await fixture(t, true)
  f.provider(parts => ({ kind: 'replace', summary: 'Replace the selection', parts: parts.map(part => ({ ...part, text: 'clear prose' })) }))
  const captured = f.action(), run = new EditorExtensionRun(f.notes.extensions, captured.target)
  t.after(() => run.dispose())
  await run.start(captured.provider); await run.accept(); await f.editor.flushAll()
  assert.equal(await f.disk(), f.original.replace('selected prose', 'clear prose'))
  await run.undo(); await f.editor.flushAll(); assert.equal(await f.disk(), f.original)
  // Undo restored the selected interval. Capture it again for a separate review.
  const next = f.action(), pending = new EditorExtensionRun(f.notes.extensions, next.target)
  t.after(() => pending.dispose()); await pending.start(next.provider)
  f.holdNextRead(async () => { f.notes.selectSurface('document') })
  await assert.rejects(pending.accept(), /document changed/)
  assert.equal(await f.disk(), f.original)
})

test('provider withdrawal and close cannot revive a late selection action or read a stopped editor', async t => {
  const f = await fixture(t), gate = deferred<EditorExtensionResult>(), entered = deferred(), signals: AbortSignal[] = []
  const stop = f.provider((_, signal) => { signals.push(signal); entered.resolve(); return gate.promise })
  const target = f.action(), run = new EditorExtensionRun(f.notes.extensions, target.target)
  t.after(() => run.dispose())
  const pending = run.start(target.provider); await entered.promise; stop()
  f.provider(parts => ({ kind: 'replace', summary: 'Fresh', parts }))
  gate.resolve({ kind: 'replace', summary: 'Late', parts: [{ id: 'part-1', text: 'Late bytes' }] }); await pending
  assert.equal(signals[0]!.aborted, true); assert.equal(run.getSnapshot().phase, 'error'); assert.equal(await f.disk(), f.original)
  run.dispose(); assert.throws(() => f.action({ ...f.selection()!, instanceId: 'old-instance' }), /document changed/)
  f.editor.dispose(); assert.throws(() => f.selection(), /stopped/)
})
