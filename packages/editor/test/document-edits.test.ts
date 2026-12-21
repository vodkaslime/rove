import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { documentJson, editDocument, type DocumentOperation } from '../src/shared/document-edits.js'
import { documentText, type NoteDocument } from '../src/shared/document.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import { DocumentRepository } from '../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

const paragraph = (id: string, text: string) => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
const note = (): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Original', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: { retained: { values: [1, true] } }, blocks: [
  { ...paragraph('a', 'First'), props: { extension: { exact: true } }, children: [paragraph('nested', 'Nested')] }, paragraph('b', 'Second'), { id: 'opaque', type: 'future-chart', props: { series: [1, 2, 3] } },
] })
test('structured edits preserve opaque data and own every input/output value', () => {
  const original = { ...note(), extension: { keep: true } }, before = structuredClone(original)
  const operations: DocumentOperation[] = [{ kind: 'title', title: 'Reviewed' }, { kind: 'tags', tags: ['saved'] }, { kind: 'properties', values: { added: [1, 2] } },
    { kind: 'update', id: 'a', content: paragraph('a', 'Changed').content, props: { textColor: 'red' } }, { kind: 'insert', blocks: [paragraph('new', 'New')], after: 'a' }]
  const after = editDocument(original, operations)
  assert.equal(after.title, 'Reviewed'); assert.deepEqual(after.blocks.map(block => block.id), ['a', 'new', 'b', 'opaque'])
  assert.deepEqual(after.blocks[0]!.props, { extension: { exact: true }, textColor: 'red' }); assert.deepEqual(after.blocks.at(-1), original.blocks.at(-1))
  assert.deepEqual(after.properties.retained, original.properties.retained); assert.deepEqual((after as typeof original).extension, original.extension)
  const saved = structuredClone(after)
  ;(operations[1] as { tags: string[] }).tags.push('caller mutation'); original.blocks[0]!.children![0]!.content = 'mutated'
  assert.deepEqual(after, saved)
  assert.deepEqual(before.blocks[0]!.children![0]!.content, paragraph('nested', 'Nested').content)
})
test('nested moves use document order, reject cycles and fail without partial writes', () => {
  const original = note(), before = structuredClone(original)
  const after = editDocument(original, [{ kind: 'move', ids: ['b', 'nested'], parent: 'opaque', after: null }, { kind: 'remove', ids: ['a'] }])
  assert.deepEqual(after.blocks.map(block => block.id), ['opaque']); assert.deepEqual(after.blocks[0]!.children!.map(block => block.id), ['nested', 'b'])
  for (const operations of [
    [{ kind: 'move', ids: ['a'], parent: 'nested' }], [{ kind: 'move', ids: ['a'], after: 'nested' }], [{ kind: 'insert', blocks: [paragraph('a', 'Duplicate')] }],
    [{ kind: 'title', title: 'Partial' }, { kind: 'remove', ids: ['missing'] }], [{ kind: 'insert', blocks: [paragraph('new', 'New')], after: '' }],
  ]) assert.throws(() => editDocument(original, operations as DocumentOperation[]))
  assert.deepEqual(original, before)
  assert.deepEqual(editDocument(original, [{ kind: 'remove', ids: ['a', 'nested'] }]).blocks.map(block => block.id), ['b', 'opaque'])
})
test('lossless JSON rejects accessors, hidden/symbol fields, sparse arrays, cycles and nonfinite values without executing getters', () => {
  let read = false
  const getter = Object.defineProperty({}, 'value', { enumerable: true, get() { read = true; return 'unsafe' } })
  const cycle: unknown[] = []; cycle.push(cycle)
  for (const value of [getter, { [Symbol('hidden')]: true }, Object.defineProperty({}, 'hidden', { value: 1 }), [,,], Object.assign([1], { extra: 2 }), cycle, new Date(), { missing: undefined }, NaN, Infinity]) assert.throws(() => documentJson(value))
  assert.equal(read, false); documentJson({ valid: [true, null, 2, 'text'] })
})

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-proposals-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  let readGate: Promise<void> | undefined
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.create') return repo.create(String(args!.title), args!.document as NoteDocument | undefined)
    if (method === 'notes.list') return repo.list()
    if (method === 'notes.open') { await readGate; return repo.open(String(args!.path)) }
    if (method === 'notes.save') return repo.save(String(args!.path), args!.document as NoteDocument, String(args!.version))
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { name: 'writer', workspaceId: crypto.randomUUID(), root, maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
  const service = new EditorService(), editor = service.create(info, request), notes = editor.documents
  t.after(async () => { await service.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  await notes.create('Original', 'Notes', note())
  const id = service.list(info.workspaceId)[0]!.id
  const read = () => service.readDocument(id)
  const propose = (title = 'Suggested') => service.proposeDocumentEdit(id, { ...read(), summary: 'Review title and body', operations: [{ kind: 'title', title }, { kind: 'tags', tags: ['reviewed'] }, { kind: 'update', id: 'a', content: paragraph('a', 'Suggested body').content }] })
  return { root, repo, info, service, editor, notes, id, read, propose, gate(value?: Promise<void>) { readGate = value } }
}
test('public proposals leave disk untouched until acceptance, autosave through original storage and undo metadata/body completely', async t => {
  const f = await fixture(t), before = f.read(), diskBefore = await readFile(join(f.root, before.path), 'utf8')
  const proposed = f.propose(); proposed.after.title = 'Mutated public preview'
  assert.equal(f.read().document.title, 'Original'); assert.equal(await readFile(join(f.root, before.path), 'utf8'), diskBefore)
  assert.equal(f.service.listDocuments(f.info.workspaceId)[0]!.documentId, before.documentId)
  assert.equal(f.service.listDocumentProposals(f.id)[0]!.after.title, 'Suggested')
  const receipt = await f.service.acceptDocumentEdit(f.id, proposed.id)
  await new Promise(resolve => setTimeout(resolve, 800))
  const saved = await f.repo.open(before.path)
  assert.equal(saved.document.title, 'Suggested'); assert.match(documentText(saved.document.blocks), /Suggested body/)
  assert.deepEqual(saved.document.blocks.at(-1), before.document.blocks.at(-1)); assert.deepEqual(f.service.listDocumentProposals(f.id), [])
  await f.service.undoDocumentEdit(f.id, receipt); await f.notes.flush()
  const undone = await f.repo.open(before.path)
  assert.deepEqual({ ...undone.document, updatedAt: before.document.updatedAt }, before.document)
  assert.equal(f.notes.document(before.documentId)?.sourceUndo, undefined)
})
test('rejection, stale typing, source drafts and incoming schema failures cannot apply a proposal', async t => {
  const f = await fixture(t), proposal = f.propose()
  f.service.rejectDocumentEdit(f.id, proposal.id); await assert.rejects(f.service.acceptDocumentEdit(f.id, proposal.id), /no longer available/)
  const stale = f.propose(); f.notes.update({ title: 'Newer typing' }); await f.notes.flush()
  await assert.rejects(f.service.acceptDocumentEdit(f.id, stale.id), /document changed/)
  const draft = f.notes.sourceDraft(f.read().documentId); f.notes.keepSourceDraft(f.read().documentId, { ...draft, text: draft.text + ' ' })
  assert.throws(() => f.propose(), /source drafts/); f.notes.discardSourceDraft(f.read().documentId)
  const stop = f.notes.onIncoming(() => { throw new Error('Invalid maintained schema') })
  assert.throws(() => f.propose(), /invalid block data/); stop()
  assert.equal(f.read().document.title, 'Newer typing')
})
test('outside writes and edits made during acceptance are refused; rejected in-flight proposals stay rejected', async t => {
  const f = await fixture(t), first = f.propose(), state = f.read()
  await writeFile(join(f.root, state.path), JSON.stringify({ ...state.document, title: 'Outside writer' }))
  await assert.rejects(f.service.acceptDocumentEdit(f.id, first.id), /document changed/)
  assert.equal(f.read().document.title, 'Outside writer')
  let release!: () => void
  f.gate(new Promise<void>(resolve => { release = resolve }))
  const second = f.propose(), accepting = f.service.acceptDocumentEdit(f.id, second.id)
  await new Promise(resolve => setTimeout(resolve, 0)); f.service.rejectDocumentEdit(f.id, second.id); release()
  await assert.rejects(accepting, /no longer available/)
  f.gate(undefined)
  const third = f.propose(); f.gate(new Promise<void>(resolve => { release = resolve }))
  const competing = f.service.acceptDocumentEdit(f.id, third.id)
  await new Promise(resolve => setTimeout(resolve, 0)); f.notes.update({ title: 'Typing during review' }); release()
  await assert.rejects(competing, /document changed/); await f.notes.flush()
  assert.equal((await f.repo.open(state.path)).document.title, 'Typing during review')
})
test('module stop drains acceptance without applying it and never transfers live proposal identities', async t => {
  const f = await fixture(t), proposal = f.propose(), before = f.read()
  let release!: () => void
  f.gate(new Promise<void>(resolve => { release = resolve }))
  const accepting = f.service.acceptDocumentEdit(f.id, proposal.id)
  await new Promise(resolve => setTimeout(resolve, 0))
  const stopped = f.service.dispose(); release()
  await assert.rejects(accepting, /stopped/); await stopped
  assert.deepEqual(f.notes.proposals.list(), [])
  assert.equal((await f.repo.open(before.path)).document.title, 'Original')
  assert.throws(() => f.service.readDocument(f.id), /unavailable/)
})

test('ordinary autosave timestamps do not stale a pending proposal and a full undo refuses subsequent edits', async t => {
  const f = await fixture(t)
  f.notes.update({ title: 'Unsaved local title' })
  const proposal = f.propose('Combined document'), before = f.read()
  await f.notes.flush()
  assert.equal(f.read().revision, before.revision); assert.notEqual(f.read().version, before.version)
  const receipt = await f.service.acceptDocumentEdit(f.id, proposal.id); await f.notes.flush()
  assert.equal(f.read().document.title, 'Combined document')
  f.notes.update({ title: 'Typing after acceptance' }); await f.notes.flush()
  await assert.rejects(f.service.undoDocumentEdit(f.id, receipt), /document changed/)
  assert.equal((await f.repo.open(before.path)).document.title, 'Typing after acceptance')
})
test('pending proposal capacity is bounded and competing acceptance never applies twice', async t => {
  const f = await fixture(t), proposals = Array.from({ length: 8 }, (_, index) => f.propose('Suggestion ' + index))
  assert.throws(() => f.propose('Too many'), /pending document proposals/)
  const publicList = f.service.listDocumentProposals(f.id)
  publicList[0]!.after.title = 'Changed outside owner'; publicList[0]!.target.revision = 999
  const outcomes = await Promise.allSettled([f.service.acceptDocumentEdit(f.id, proposals[0]!.id), f.service.acceptDocumentEdit(f.id, proposals[0]!.id)])
  assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1)
  await f.notes.flush(); assert.equal(f.read().document.title, 'Suggestion 0')
  assert.equal(f.service.listDocumentProposals(f.id).length, 7)
})
