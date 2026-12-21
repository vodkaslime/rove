import test from 'node:test'
import assert from 'node:assert/strict'
import { DocumentBlockProviders, patchModuleBlock, type DocumentBlockProvider } from '../src/client/document-block-providers.js'
import { documentText, documentFallbackText, type NoteRecord } from '../src/shared/document.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

const provider = (workspaceId = 'workspace', type = 'example.counter'): DocumentBlockProvider => ({ workspaceId, type, label: 'Counter', description: 'Saved counter',
  create: () => ({ props: { count: 0, retained: { array: [1, true, null] } }, text: 'Count: 0' }), render: () => null })
const context = { workspaceId: 'workspace', documentId: 'note', editorId: 'editor', language: 'en', theme: 'dark' as const }

test('providers isolate workspaces, snapshot metadata, and require an exact live registration', () => {
  const registry = new DocumentBlockProviders(), input = provider(), events: number[] = []
  const unsubscribe = registry.subscribe(() => events.push(registry.getSnapshot().length))
  const dispose = registry.register(input), entry = registry.get('workspace', input.type)!
  const snapshot = registry.getSnapshot()
  input.label = 'Changed outside owner'; input.create = () => ({ text: 'Unexpected replacement' })
  assert.equal(registry.list('workspace')[0]!.label, 'Counter'); assert.deepEqual(registry.list('other'), [])
  assert.equal(registry.create(entry, context).props!.count, 0)
  assert.throws(() => registry.register(provider()), /already registered/)
  registry.register(provider('other'))
  assert.throws(() => registry.create(entry, { ...context, workspaceId: 'other' }), /no longer available/)
  assert.throws(() => { (snapshot[0] as { label: string }).label = 'Mutated snapshot' })
  registry.list('workspace')[0]!.label = 'Mutated copy'
  assert.equal(registry.list('workspace')[0]!.label, 'Counter')
  dispose(); registry.register(provider()); dispose()
  assert.equal(registry.list('workspace').length, 1)
  assert.throws(() => registry.create(entry, context), /no longer available/)
  registry.dispose(); assert.deepEqual(registry.getSnapshot(), [])
  assert.throws(() => registry.register(provider()), /stopped/)
  assert.deepEqual(events, [1, 2, 1, 2, 0]); unsubscribe()
})

test('registration rejects reserved types, invalid components, duplicate ownership and unbounded provider counts', () => {
  const registry = new DocumentBlockProviders()
  for (const patch of [{ type: 'paragraph' }, { type: 'rovePreserved' }, { type: 'Bad.type' }, { type: '../counter' }, { type: 'a/'.repeat(60) }, { workspaceId: '' }, { label: ' ' }, { render: {} }, { create: null }])
    assert.throws(() => registry.register({ ...provider(), ...patch } as DocumentBlockProvider), /Invalid/)
  for (let i = 0; i < 128; i++) registry.register(provider('workspace', 'example.counter-' + i))
  assert.throws(() => registry.register(provider()), /Too many/)
  registry.register(provider('another'))
})

test('factories require a readable summary and plain lossless JSON, and cannot complete after their registration stops', () => {
  const registry = new DocumentBlockProviders()
  const invalid = [null, undefined, { text: '' }, { text: ' ' }, { text: 'a'.repeat(65537) }, { text: 'Fallback', children: [] },
    { text: 'Fallback', props: [] }, { text: 'Fallback', props: { count: NaN } }, { text: 'Fallback', props: { value: undefined } }, Promise.resolve({ text: 'Async' })]
  for (const value of invalid) {
    const stop = registry.register({ ...provider(), create: () => value } as DocumentBlockProvider)
    assert.throws(() => registry.create(registry.get('workspace', 'example.counter')!, context)); stop()
  }
  let stopped = () => {}
  stopped = registry.register({ ...provider(), create: () => { stopped(); return { text: 'Too late' } } })
  assert.throws(() => registry.create(registry.get('workspace', 'example.counter')!, context), /no longer available/)
  registry.register(provider()); const entry = registry.get('workspace', 'example.counter')!
  const first = registry.create(entry, context), second = registry.create(entry, context)
  assert.notEqual(first.id, second.id)
  first.props!.count = 900
  assert.equal(second.props!.count, 0); assert.equal(documentText([second]), 'Count: 0')
})

test('module edits retain unknown state, children and IDs while replacing a readable fallback without retaining caller objects', () => {
  const original = { id: 'block', type: 'example.counter', extension: { opaque: [null, 7] }, props: { count: 0, keep: { nested: true }, remove: 1 }, children: [{ id: 'child', type: 'paragraph', content: 'Child' }], content: 'Count: 0' }
  const before = structuredClone(original), patch = { props: { count: 1, nested: { a: [3] } }, removeProps: ['remove'], text: 'Count: 1' }
  const result = patchModuleBlock(original, patch) as typeof original
  patch.props.nested.a.push(4)
  assert.deepEqual(original, before); assert.deepEqual(result.extension, original.extension); assert.deepEqual(result.children, original.children)
  assert.deepEqual(result.props, { count: 1, keep: { nested: true }, nested: { a: [3] } }); assert.equal(result.id, original.id)
  assert.equal(documentText([result]), 'Count: 1\nChild')
  assert.equal(documentFallbackText({ ...result, props: { title: 'Count: 1' } }), 'Count: 1')
  assert.equal(documentFallbackText({ id: 'legacy', type: 'legacy', props: { title: 'Legacy title' } }), 'Legacy title')
  for (const value of [{ props: { count: 2 } }, { text: 'Count: 2', id: 'replace' }, { text: 'Count: 2', removeProps: [1] }, { text: 'Count: 2', props: new Map() }])
    assert.throws(() => patchModuleBlock(original, value as never))
  const getter = Object.defineProperty({}, 'text', { enumerable: true, get() { throw new Error('Getter executed') } })
  assert.throws(() => patchModuleBlock(original, getter as never), /Invalid structured document edit/)
  assert.deepEqual(original, before)
})

test('editing permission follows the actual pane, read mode, source drafts, conflicts and service lifetime, while autosave stays writable', async () => {
  const service = new EditorService(), workspaceId = crypto.randomUUID()
  const info: EditorInfo = { name: 'writer', workspaceId, root: '/notes', maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
  let record: NoteRecord, release: (() => void) | undefined, gate: Promise<void> | undefined
  const request = (async (method: string, input: Record<string, unknown>) => {
    if (method === 'notes.create') { const date = new Date().toISOString(); return record = { path: 'Notes/new.rove.json', version: 'initial', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'New', createdAt: date, updatedAt: date, blocks: [], tags: [], properties: {} } } }
    if (method === 'notes.list') return { notes: [], errors: [] }
    if (method === 'notes.save') { await gate; return record = { ...record, version: crypto.randomUUID(), document: input.document as NoteRecord['document'] } }
    if (method === 'notes.open') return record
    throw new Error(method)
  }) as Request
  const editor = service.create(info, request), notes = editor.documents
  const stop = service.registerDocumentBlock(provider(workspaceId))
  assert.equal(notes.blockProviders, service.documentBlocks)
  await notes.create('New'); const { documentId, epoch } = notes.readDocument()
  assert.equal(notes.canEditModuleBlock(documentId, epoch, 0), true)
  assert.equal(notes.canEditModuleBlock(documentId, epoch + 1, 0), false); assert.equal(notes.canEditModuleBlock(documentId, epoch, 99), false)
  notes.setReading(true); assert.equal(notes.canEditModuleBlock(documentId, epoch, 0), false); notes.setReading(false)
  const source = notes.sourceDraft(documentId); notes.keepSourceDraft(documentId, { ...source, text: source.text + ' ' })
  assert.equal(notes.canEditModuleBlock(documentId, epoch, 0), false); notes.discardSourceDraft(documentId)
  gate = new Promise<void>(resolve => { release = resolve }); notes.update({ title: 'Saving' })
  const saving = notes.flush(); await Promise.resolve()
  assert.equal(notes.document(documentId)!.saving, true); assert.equal(notes.canEditModuleBlock(documentId, epoch, 0), true)
  release!(); await saving
  record = { ...structuredClone(record!), version: 'outside-change', document: { ...record!.document, title: 'Outside title' } }
  notes.update({ title: 'Local pending title' }); await notes.reviewExternal(documentId)
  assert.equal(notes.document(documentId)!.conflict, true); assert.equal(notes.canEditModuleBlock(documentId, epoch, 0), false)
  let reentrant: Promise<void> | undefined
  const unsubscribe = service.documentBlocks.subscribe(() => { reentrant = service.dispose() })
  const stopping = service.dispose(); assert.equal(notes.blockProviders.list(workspaceId).length, 0)
  assert.equal(reentrant, stopping); assert.equal(service.dispose(), stopping)
  assert.throws(() => service.create({ ...info, name: 'late-editor' }, request), /stopped/)
  await stopping; assert.equal(notes.canEditModuleBlock(documentId, epoch, 0), false); stop(); unsubscribe()
})
