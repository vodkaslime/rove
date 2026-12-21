import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { EditorExtensions, validateExtensionResult, type EditorExtension, type EditorExtensionContext } from '../src/client/editor-extensions.js'
import { EditorExtensionRun, type ExtensionTarget } from '../src/client/editor-extension-run.js'
import { markdownExtensionTarget, nativeExtensionTarget } from '../src/client/editor-extension-target.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { EditorService } from '../src/client/service.js'
import { normalizedSource } from '../src/client/source-text.js'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { MAX_DOCUMENT_BYTES, type NoteDocument } from '../src/shared/document.js'

const context: EditorExtensionContext = { workspaceId: 'workspace', editorId: 'editor', documentId: 'document', root: '/workspace', path: 'a.md', title: 'A', language: 'en', theme: 'dark', surface: 'markdown', parts: [{ id: 'one', text: 'Selected' }] }
const provider = (overrides: Partial<EditorExtension> = {}): EditorExtension => ({ workspaceId: 'workspace', id: 'test.action', kind: 'action', label: 'A writing action', surfaces: ['document', 'markdown'], run: () => ({ kind: 'replace', summary: 'Rewrite', parts: [{ id: 'one', text: 'Changed' }] }), ...overrides })
const deferred = <T = void>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done }); return { promise, resolve } }

test('extension discovery is scoped, immutable and never invokes provider code', () => {
  const registry = new EditorExtensions(); let calls = 0, updates = 0
  const detach = registry.subscribe(() => updates++), original = provider({ run: () => { calls++; return { kind: 'message', text: 'Hello' } } })
  const stop = registry.register(original); original.label = 'Mutated'
  registry.register(provider({ workspaceId: 'elsewhere' })); assert.equal(registry.list('workspace').length, 1)
  assert.equal(registry.list('workspace')[0]!.label, 'A writing action'); assert.equal(calls, 0)
  assert.throws(() => (registry.getSnapshot() as unknown[]).pop(), TypeError)
  assert.throws(() => registry.register(provider()), /already/)
  assert.throws(() => registry.register(provider({ id: 'unscoped' })), /Invalid/)
  stop(); stop(); assert.equal(registry.list('workspace').length, 0); assert.equal(updates, 3)
  detach(); registry.dispose(); assert.throws(() => registry.register(provider()), /stopped/)
})

test('registration limits count per workspace and never execute factories', () => {
  const registry = new EditorExtensions()
  for (let i = 0; i < 128; i++) registry.register(provider({ id: `test.action-${i}` }))
  assert.throws(() => registry.register(provider()), /Too many/)
  registry.register(provider({ workspaceId: 'other' })); registry.dispose()
})

test('invocation clones both input and output and validates exact captured passage IDs', async () => {
  const registry = new EditorExtensions(), result = { kind: 'replace' as const, summary: 'Rewrite', parts: [{ id: 'one', text: 'Changed' }] }
  registry.register(provider({ run: captured => { captured.parts[0]!.text = 'Provider mutation'; return result } }))
  const output = await registry.invoke(registry.get('workspace', 'test.action')!, context, new AbortController().signal)
  result.parts[0]!.text = 'Later mutation'
  assert.equal(context.parts[0]!.text, 'Selected'); assert.deepEqual(output, { kind: 'replace', summary: 'Rewrite', parts: [{ id: 'one', text: 'Changed' }] })
  for (const parts of [[null], [{ id: 'other', text: '' }], [{ id: 'one', text: 4 }], [{ id: 'one', text: '', extra: true }], []]) {
    assert.throws(() => validateExtensionResult('action', context, { kind: 'replace', summary: 'Bad', parts }), /passages/)
  }
  assert.throws(() => validateExtensionResult('action', context, { kind: 'operations', summary: 'Bad', operations: [{ kind: 'title', title: 'Changed' }] }), /Invalid/)
  assert.throws(() => validateExtensionResult('transform', { ...context, surface: 'document' }, result), /passages/)
  registry.dispose()
})

test('withdrawal, same-ID re-registration and cancellation cannot revive delayed invocations', async () => {
  const registry = new EditorExtensions(), gate = deferred(), signals: AbortSignal[] = []
  const stop = registry.register(provider({ async run(_, signal) { signals.push(signal); await gate.promise; return { kind: 'message', text: 'Late' } } }))
  const entry = registry.get('workspace', 'test.action')!, pending = registry.invoke(entry, context, new AbortController().signal)
  await Promise.resolve(); stop(); registry.register(provider())
  await assert.rejects(pending, /no longer available/); assert.equal(signals[0]!.aborted, true); gate.resolve()
  await assert.rejects(registry.invoke(entry, context, new AbortController().signal), /no longer available/)
  const controller = new AbortController(); controller.abort()
  await assert.rejects(registry.invoke(registry.get('workspace', 'test.action')!, context, controller.signal), /cancelled/)
  registry.dispose()
})

test('cancelling a provider that ignores its signal releases invocation capacity', async () => {
  const registry = new EditorExtensions(), gate = deferred(), controller = new AbortController()
  registry.register(provider({ async run() { await gate.promise; return { kind: 'message', text: 'Done' } } }))
  const entry = registry.get('workspace', 'test.action')!
  const calls = Array.from({ length: 8 }, () => registry.invoke(entry, context, controller.signal))
  await assert.rejects(registry.invoke(entry, context, controller.signal), /Finish or cancel/)
  controller.abort(); for (const call of calls) await assert.rejects(call, /cancelled/)
  const next = registry.invoke(entry, context, new AbortController().signal); gate.resolve(); assert.equal((await next).kind, 'message'); registry.dispose()
})

test('exports validate names and size, own binary bytes and cannot masquerade as mutations', () => {
  const data = new Uint8Array([1, 2, 3]), file = { kind: 'file', name: 'report.bin', mediaType: 'application/octet-stream', data }
  const output = validateExtensionResult('exporter', context, file)
  data[0] = 9; assert.equal(output.kind, 'file'); if (output.kind === 'file') assert.deepEqual(output.data, new Uint8Array([1, 2, 3]))
  for (const name of ['../x', '/root', 'a\\b', 'NUL.txt', '.hidden', 'trailing.']) assert.throws(() => validateExtensionResult('exporter', context, { ...file, name }), /Invalid/)
  assert.throws(() => validateExtensionResult('exporter', context, { ...file, data: new Uint8Array(64 * 1024 * 1024 + 1) }), /64 MiB/)
  assert.throws(() => validateExtensionResult('exporter', context, { kind: 'message', text: 'No file' }), /Invalid/)
})

test('review cancellation during preparation prevents invoking code or applying late results', async () => {
  const registry = new EditorExtensions(), gate = deferred(); let calls = 0
  registry.register(provider({ run: () => { calls++; return { kind: 'message', text: 'Result' } } }))
  const target: ExtensionTarget = { context, check() {}, async prepare() { await gate.promise }, propose() { throw new Error('Unexpected mutation') } }
  const run = new EditorExtensionRun(registry, target), work = run.start(registry.get('workspace', 'test.action')!)
  run.cancel(); gate.resolve(); await work; assert.equal(calls, 0); assert.equal(run.getSnapshot().phase, 'idle'); run.dispose(); registry.dispose()
})

test('native context metadata does not shrink the original document size limit', async () => {
  const document: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: 'large', title: 'Large', createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', blocks: [], tags: [], properties: { opaque: '' } }
  document.properties.opaque = 'x'.repeat(MAX_DOCUMENT_BYTES - Buffer.byteLength(JSON.stringify(document)) - 10)
  const registry = new EditorExtensions(); registry.register(provider({ kind: 'exporter', run: captured => ({ kind: 'file', name: 'size.txt', mediaType: 'text/plain', data: String((captured.document!.properties.opaque as string).length) }) }))
  const result = await registry.invoke(registry.get('workspace', 'test.action')!, { ...context, surface: 'document', parts: [], document }, new AbortController().signal)
  assert.equal(result.kind, 'file'); registry.dispose()
})

async function sourceFixture(t: test.TestContext, autoSave = true) {
  const original = '\ufeff---\r\nkeep: [1, true]\n---\r\n# Writing\n\nBefore **selected prose** after.\r\n\n![untouched](media/picture.svg)\n', path = 'writing.md'
  let disk = { text: original, version: 'one' }, version = 1, writes = 0
  const request = (async (method, args) => {
    if (method === 'open') return { path, ...disk }
    if (method === 'files.observe') return []
    if (method === 'save') { assert.equal(args!.version, disk.version); disk = { text: args!.text as string, version: String(++version) }; writes++; return { version: disk.version } }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { fileSync: true, name: 'extensions', workspaceId: 'workspace', root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave } } }
  const text = normalizedSource(original), from = text.indexOf('selected prose')
  const editor = new EditorController(info, request, () => {}, { path, text: original, base: original, version: disk.version, anchor: from, head: from + 14, eol: '\r\n' })
  const registry = new EditorExtensions(), runs: EditorExtensionRun[] = []
  const start = async (kind: EditorExtension['kind'], run: EditorExtension['run']) => {
    const stop = registry.register(provider({ kind, run })), session = new EditorExtensionRun(registry, markdownExtensionTarget(editor, kind, 'en', 'dark'))
    runs.push(session); await session.start(registry.get('workspace', 'test.action')!); return { session, stop }
  }
  t.after(() => { runs.forEach(run => run.dispose()); registry.dispose(); editor.dispose() })
  return { original, editor, start, disk: () => disk.text, writes: () => writes, outside(text: string) { disk = { text, version: String(++version) } } }
}

test('selection review preserves unselected Markdown and exact byte undo through original autosave', async t => {
  const f = await sourceFixture(t), { session } = await f.start('action', captured => {
    assert.equal(captured.source, undefined); assert.deepEqual(captured.parts, [{ id: 'part-1', text: 'selected prose' }])
    return { kind: 'replace', summary: 'Edit passage', parts: [{ id: 'part-1', text: 'clear prose' }] }
  })
  assert.equal(session.getSnapshot().phase, 'ready'); assert.equal(f.disk(), f.original)
  await session.accept(); await f.editor.flushAll(); assert.equal(f.disk(), f.original.replace('selected prose', 'clear prose'))
  await session.undo(); await f.editor.flushAll(); assert.equal(f.disk(), f.original)
})

test('whole Markdown transforms retain BOM/mixed endings and unchanged attachment source with complete undo', async t => {
  const f = await sourceFixture(t), { session } = await f.start('transform', captured => {
    assert.equal(captured.source, f.original); assert.equal(captured.parts[0]!.text, f.original)
    return { kind: 'replace', summary: 'Edit heading', parts: [{ id: 'part-1', text: captured.source!.replace('# Writing', '# Edited') }] }
  })
  await session.accept(); await f.editor.flushAll(); assert.equal(f.disk(), f.original.replace('# Writing', '# Edited'))
  await session.undo(); await f.editor.flushAll(); assert.equal(f.disk(), f.original)
})

test('newline-only transforms remain undoable and manual-save preference stays authoritative', async t => {
  const f = await sourceFixture(t, false), next = f.original.replaceAll('\r\n', '\n'), { session } = await f.start('transform', () => ({ kind: 'replace', summary: 'Normalize newlines', parts: [{ id: 'part-1', text: next }] }))
  await session.accept(); await new Promise(resolve => setTimeout(resolve, 450)); assert.equal(f.disk(), f.original); assert.equal(f.writes(), 0)
  await f.editor.save(); assert.equal(f.disk(), next)
  await session.undo(); await f.editor.save(); assert.equal(f.disk(), f.original)
})

test('typing, outside writes and provider withdrawal invalidate source previews without writes', async t => {
  const f = await sourceFixture(t), { session, stop } = await f.start('transform', () => ({ kind: 'replace', summary: 'Edit', parts: [{ id: 'part-1', text: '# Changed' }] }))
  f.outside('Outside'); await assert.rejects(session.accept(), /changed/); assert.equal(f.disk(), 'Outside'); assert.equal(f.writes(), 0)
  stop(); assert.equal(session.getSnapshot().phase, 'error'); await assert.rejects(session.accept(), /no longer available/)
})

test('accepted edits and undo survive provider withdrawal; exporters never write and recheck disk', async t => {
  const f = await sourceFixture(t), { session, stop } = await f.start('transform', () => ({ kind: 'replace', summary: 'Edit', parts: [{ id: 'part-1', text: '# Changed' }] }))
  await session.accept(); await f.editor.flushAll(); stop(); assert.equal(session.getSnapshot().phase, 'accepted')
  await session.undo(); await f.editor.flushAll(); assert.equal(f.disk(), f.original)
  const exported = await f.start('exporter', captured => ({ kind: 'file', name: 'literal.md', mediaType: 'text/markdown', data: captured.source! }))
  const writes = f.writes(), file = await exported.session.file(); assert.equal(new TextDecoder().decode(file.data as Uint8Array), f.original.slice(1)); assert.equal(f.writes(), writes)
  assert.deepEqual(Buffer.from(file.data as Uint8Array), Buffer.from(f.original))
  exported.session.checkFile(file)
  f.outside('External'); await assert.rejects(exported.session.file(), /changed/); assert.equal(f.writes(), writes)
  exported.stop(); assert.throws(() => exported.session.checkFile(file), /no longer available/)
})

async function nativeFixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-extension-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  let gate: Promise<void> | undefined, skip = 0, entered = deferred()
  const request = (async (method, args) => {
    if (method === 'notes.create') return repo.create(String(args!.title))
    if (method === 'notes.list') return repo.list()
    if (method === 'notes.open') { if (skip > 0) skip--; else if (gate) { entered.resolve(); await gate }; return repo.open(String(args!.path)) }
    if (method === 'notes.save') return repo.save(String(args!.path), args!.document as Parameters<typeof repo.save>[1], String(args!.version))
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { name: 'native-extensions', workspaceId: 'workspace', root, maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
  const service = new EditorService(), notes = service.create(info, request).documents
  await notes.create('Original'); const original = notes.readDocument(), path = join(root, original.path)
  const stop = service.registerEditorExtension(provider({ kind: 'transform', run: () => ({ kind: 'operations', summary: 'Title and tags', operations: [{ kind: 'title', title: 'Changed' }, { kind: 'tags', tags: ['reviewed'] }] }) }))
  const run = new EditorExtensionRun(service.extensions, nativeExtensionTarget(notes, 'transform', 'en', 'dark'))
  await run.start(service.extensions.get('workspace', 'test.action')!)
  t.after(async () => { run.dispose(); await service.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  return { notes, run, stop, path, original, gate(value?: Promise<void>, skipReads = 0) { gate = value; skip = skipReads; entered = deferred(); return entered.promise } }
}

test('native extensions use original proposals, actual local files, guarded acceptance and complete undo', async t => {
  const f = await nativeFixture(t)
  assert.equal(f.run.getSnapshot().phase, 'ready'); assert.equal(JSON.parse(await readFile(f.path, 'utf8')).title, 'Original')
  await f.run.accept(); await f.notes.flush(); assert.equal(JSON.parse(await readFile(f.path, 'utf8')).title, 'Changed')
  f.stop(); await f.run.undo(); await f.notes.flush()
  const saved = JSON.parse(await readFile(f.path, 'utf8')); assert.deepEqual({ ...saved, updatedAt: f.original.document.updatedAt }, f.original.document)
})

test('native withdrawal during the final disk read cancels original proposal before commit', async t => {
  const f = await nativeFixture(t), gate = deferred(), entered = f.gate(gate.promise, 1)
  const work = f.run.accept(); await entered; f.stop(); gate.resolve()
  await assert.rejects(work); assert.equal(JSON.parse(await readFile(f.path, 'utf8')).title, 'Original'); assert.equal(f.notes.proposals.list().length, 0)
})

test('native reading mode forbids transforms and still permits exporters', async t => {
  const f = await nativeFixture(t); f.notes.setReading(true)
  assert.throws(() => nativeExtensionTarget(f.notes, 'transform', 'en', 'dark'), /changed/)
  assert.doesNotThrow(() => nativeExtensionTarget(f.notes, 'exporter', 'en', 'dark'))
  await assert.rejects(f.run.accept(), /changed/); assert.equal(JSON.parse(await readFile(f.path, 'utf8')).title, 'Original')
})

test('read mode entered during native acceptance refuses the final write', async t => {
  const f = await nativeFixture(t), gate = deferred(), entered = f.gate(gate.promise, 1)
  const work = f.run.accept(); await entered; f.notes.setReading(true); gate.resolve()
  await assert.rejects(work, /changed/); assert.equal(JSON.parse(await readFile(f.path, 'utf8')).title, 'Original')
})

test('accepted native undo survives unrelated registry updates after its provider stops', async t => {
  const f = await nativeFixture(t); await f.run.accept(); await f.notes.flush(); f.stop()
  const gate = deferred(), entered = f.gate(gate.promise), work = f.run.undo()
  await entered
  const stop = f.notes.extensions.register(provider({ id: 'other.action' })); stop(); gate.resolve()
  await work; await f.notes.flush(); assert.equal(f.run.getSnapshot().phase, 'undone'); assert.equal(JSON.parse(await readFile(f.path, 'utf8')).title, 'Original')
})
